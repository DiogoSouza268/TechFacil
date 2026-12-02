import { Injectable, inject, signal } from '@angular/core';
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
  private usuarioAtual = signal<Usuario | null>(null);
  private inicializacao: Promise<void>;

  constructor() {
    this.inicializacao = this.carregarSessaoInicial();

    this.supabase.client.auth.onAuthStateChange((_evento, session) => {
      this.usuarioAtual.set(session?.user ? this.mapearUsuario(session.user) : null);
    });
  }

  private async carregarSessaoInicial(): Promise<void> {
    const { data, error } = await this.supabase.client.auth.getSession();

    if (error) {
      console.error('Erro ao restaurar sessão:', error.message);
      this.usuarioAtual.set(null);
      return;
    }

    this.usuarioAtual.set(data.session?.user ? this.mapearUsuario(data.session.user) : null);
  }

  private mapearUsuario(user: User): Usuario {
    const nomeMeta =
      typeof user.user_metadata?.['nome'] === 'string' ? user.user_metadata['nome'].trim() : '';

    return {
      id: user.id,
      nome: nomeMeta || user.email?.split('@')[0] || 'Usuário',
      email: user.email ?? '',
    };
  }

  async esperarSessao(): Promise<Usuario | null> {
    await this.inicializacao;
    return this.usuarioAtual();
  }

  usuarioLogado(): boolean {
    return this.usuarioAtual() !== null;
  }

  getUsuario(): Usuario | null {
    return this.usuarioAtual();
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
        erro: this.traduzirErroAuth(error),
      };
    }

    // Quando "Confirm email" está ativo e o e-mail já existe, o Supabase retorna identities vazio
    if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
      return {
        sucesso: false,
        erro: 'Este e-mail já está cadastrado.',
      };
    }

    const usuario = data.session?.user ? this.mapearUsuario(data.session.user) : null;

    if (usuario) {
      this.usuarioAtual.set(usuario);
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
        erro: this.traduzirErroAuth(error),
      };
    }

    const usuario = this.mapearUsuario(data.user);
    this.usuarioAtual.set(usuario);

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
    this.usuarioAtual.set(null);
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

  private traduzirErroAuth(
    erro?: { message?: string; status?: number; code?: string } | null,
  ): string {
    if (!erro) {
      return 'Ocorreu um erro de autenticação. Tente novamente.';
    }

    const texto = (erro.message ?? '').toLowerCase();

    // 1. Quando o Supabase informa o tempo exato (ex.: "you can only request this after 31 seconds")
    const esperaMatch = texto.match(/after (\d+) seconds?/);
    if (esperaMatch) {
      const segundos = esperaMatch[1];
      const unidade = segundos === '1' ? 'segundo' : 'segundos';
      return `Por segurança, aguarde ${segundos} ${unidade} antes de tentar novamente.`;
    }

    // 2. Quando atinge o limite geral de envios/requisições (status 429 ou rate limit)
    if (
      erro.status === 429 ||
      erro.code === 'over_email_send_rate_limit' ||
      erro.code === 'over_request_rate_limit' ||
      texto.includes('rate limit') ||
      texto.includes('too many requests') ||
      texto.includes('only request this after')
    ) {
      return 'Muitas tentativas em sequência. Aguarde alguns minutos antes de tentar novamente.';
    }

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
    if (texto.includes('new password should be different')) {
      return 'A nova senha deve ser diferente da senha atual.';
    }
    if (texto.includes('email address') && texto.includes('invalid')) {
      return 'Este endereço de e-mail não é válido. Use um e-mail real.';
    }

    return 'Não foi possível concluir a operação. Tente novamente.';
  }

  async atualizarPerfil(dados: {
    nome: string;
    email?: string;
    senhaAtual: string;
    novaSenha?: string;
  }): Promise<ResultadoAuth> {
    const usuarioAtual = await this.esperarSessao();

    if (!usuarioAtual) {
      return {
        sucesso: false,
        erro: 'Sessão expirada. Faça login novamente.',
      };
    }

    // 1. Valida a senha atual no servidor do Supabase
    const { error: erroSenha } = await this.supabase.client.auth.signInWithPassword({
      email: usuarioAtual.email,
      password: dados.senhaAtual,
    });

    if (erroSenha) {
      if (erroSenha.status === 429 || erroSenha.message.toLowerCase().includes('rate limit')) {
        return {
          sucesso: false,
          erro: this.traduzirErroAuth(erroSenha),
        };
      }

      return {
        sucesso: false,
        erro: 'Senha atual incorreta.',
      };
    }

    // 2. Monta apenas os campos que realmente mudaram
    const payload: {
      email?: string;
      password?: string;
      data: { nome: string };
    } = {
      data: { nome: dados.nome.trim() },
    };

    const novoEmail = dados.email?.trim();
    if (novoEmail && novoEmail.toLowerCase() !== usuarioAtual.email.toLowerCase()) {
      payload.email = novoEmail;
    }

    const novaSenha = dados.novaSenha?.trim();
    if (novaSenha) {
      payload.password = novaSenha;
    }

    // 3. Salva as alterações no Supabase Auth
    const { data, error } = await this.supabase.client.auth.updateUser(payload);

    if (error || !data.user) {
      return {
        sucesso: false,
        erro: this.traduzirErroAuth(error),
      };
    }

    // 4. Atualiza também a tabela public.perfis no banco
    await this.supabase.client
      .from('perfis')
      .update({
        nome: dados.nome.trim(),
        email: data.user.email ?? usuarioAtual.email,
      })
      .eq('id', data.user.id);

    const usuarioAtualizado = this.mapearUsuario(data.user);
    this.usuarioAtual.set(usuarioAtualizado);

    return {
      sucesso: true,
      usuario: usuarioAtualizado,
    };
  }
}
