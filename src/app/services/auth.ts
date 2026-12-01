import { Injectable, inject } from '@angular/core';
import type { User } from '@supabase/supabase-js';
import { SupabaseService } from './supabase.service';

export interface Usuario {
  id: string;
  nome: string;
  email: string;
}

export interface ResultadoAuth {
  sucesso: boolean;
  usuario?: Usuario | null;
  precisaConfirmarEmail?: boolean;
  erro?: string;
}

@Injectable({
  providedIn: 'root',
})
export class Auth {
  private supabase = inject(SupabaseService);
  private usuarioAtual: Usuario | null = null;
  private inicializacao: Promise<void>;

  constructor() {
    this.inicializacao = this.carregarSessaoInicial();

    this.supabase.client.auth.onAuthStateChange((_evento, session) => {
      this.usuarioAtual = session?.user
        ? this.mapearUsuario(session.user)
        : null;
    });
  }

  private async carregarSessaoInicial(): Promise<void> {
    const { data, error } = await this.supabase.client.auth.getSession();

    if (error) {
      console.error('Erro ao restaurar sessão:', error.message);
      this.usuarioAtual = null;
      return;
    }

    this.usuarioAtual = data.session?.user
      ? this.mapearUsuario(data.session.user)
      : null;
  }

  private mapearUsuario(user: User): Usuario {
    const nomeMeta =
      typeof user.user_metadata?.['nome'] === 'string'
        ? user.user_metadata['nome'].trim()
        : '';

    return {
      id: user.id,
      nome: nomeMeta || user.email?.split('@')[0] || 'Usuário',
      email: user.email ?? '',
    };
  }

  async esperarSessao(): Promise<Usuario | null> {
    await this.inicializacao;
    return this.usuarioAtual;
  }

  usuarioLogado(): boolean {
    return this.usuarioAtual !== null;
  }

  getUsuario(): Usuario | null {
    return this.usuarioAtual;
  }

  async cadastrar(novoUsuario: {
    nome: string;
    email: string;
    senha: string;
  }): Promise<ResultadoAuth> {
    const { data, error } = await this.supabase.client.auth.signUp({
      email: novoUsuario.email.trim(),
      password: novoUsuario.senha,
      options: {
        data: {
          nome: novoUsuario.nome.trim(),
        },
      },
    });

    if (error) {
      return {
        sucesso: false,
        erro: this.traduzirErroAuth(error.message),
      };
    }

    // Quando "Confirm email" está ativo e o e-mail já existe, o Supabase retorna identities vazio
    if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
      return {
        sucesso: false,
        erro: 'Este e-mail já está cadastrado.',
      };
    }

    const usuario = data.session?.user
      ? this.mapearUsuario(data.session.user)
      : null;

    if (usuario) {
      this.usuarioAtual = usuario;
    }

    return {
      sucesso: true,
      usuario,
      precisaConfirmarEmail: !data.session,
    };
  }

  async autenticar(email: string, senha: string): Promise<ResultadoAuth> {
    const { data, error } = await this.supabase.client.auth.signInWithPassword({
      email: email.trim(),
      password: senha,
    });

    if (error || !data.user) {
      return {
        sucesso: false,
        usuario: null,
        erro: this.traduzirErroAuth(error?.message),
      };
    }

    const usuario = this.mapearUsuario(data.user);
    this.usuarioAtual = usuario;

    return {
      sucesso: true,
      usuario,
    };
  }

  async logout(): Promise<void> {
    const { error } = await this.supabase.client.auth.signOut();
    if (error) {
      console.error('Erro ao sair:', error.message);
    }
    this.usuarioAtual = null;
  }

  async excluirConta(_id?: string): Promise<boolean> {
    const { error } = await this.supabase.client.rpc('excluir_minha_conta');

    if (error) {
      console.error('Erro ao excluir conta:', error.message);
      return false;
    }

    await this.logout();
    return true;
  }

  private traduzirErroAuth(mensagem?: string): string {
    if (!mensagem) {
      return 'Ocorreu um erro de autenticação. Tente novamente.';
    }

    const texto = mensagem.toLowerCase();

    if (texto.includes('invalid login credentials')) {
      return 'E-mail ou senha incorretos.';
    }
    if (texto.includes('email not confirmed')) {
      return 'Confirme seu e-mail antes de entrar.';
    }
    if (texto.includes('user already registered')) {
      return 'Este e-mail já está cadastrado.';
    }
    if (texto.includes('password should be at least')) {
      return 'A senha deve ter pelo menos 6 caracteres.';
    }

    return 'Não foi possível concluir a operação. Tente novamente.';
  }
}