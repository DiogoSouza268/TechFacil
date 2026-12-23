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
  erroConexao?: boolean;
}

@Injectable({
  providedIn: 'root',
})
export class Auth {
  private supabase = inject(SupabaseService);
  private usuarioAtual = signal<Usuario | null>(null);
  private inicializacao: Promise<void>;
  private sessaoAtualizada = false;

  readonly usuario = this.usuarioAtual.asReadonly();

  constructor() {
    this.inicializacao = this.carregarSessaoInicial();

    this.supabase.client.auth.onAuthStateChange((_evento, session) => {
      this.definirUsuario(session?.user ? this.mapearUsuario(session.user) : null);
    });
  }

  private definirUsuario(usuario: Usuario | null): void {
    this.sessaoAtualizada = true;
    this.usuarioAtual.set(usuario);
  }

  private async carregarSessaoInicial(): Promise<void> {
    try {
      const { data, error } = await this.supabase.client.auth.getSession();

      if (this.sessaoAtualizada) return;

      if (error) {
        console.error('Erro ao restaurar sessão:', error.message);
        this.usuarioAtual.set(null);
        return;
      }

      this.usuarioAtual.set(data.session?.user ? this.mapearUsuario(data.session.user) : null);
    } catch (erro) {
      console.error('Erro de conexão ao restaurar sessão:', erro);
      if (!this.sessaoAtualizada) {
        this.usuarioAtual.set(null);
      }
    }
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

  private tratarErroInesperado(erro: unknown, contexto: string): ResultadoAuth {
    console.error(`Erro inesperado ao ${contexto}:`, erro);
    const erroObj =
      erro && typeof erro === 'object'
        ? (erro as { message?: string; status?: number; code?: string; name?: string })
        : null;

    return {
      sucesso: false,
      usuario: null,
      erro: this.traduzirErroAuth(erroObj),
      erroConexao: this.ehErroDeConexao(erroObj),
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
    try {
      const { data, error } = await this.supabase.client.auth.signUp({
        email: novoUsuario.email.trim().toLowerCase(),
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
          erroConexao: this.ehErroDeConexao(error),
        };
      }

      if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
        return {
          sucesso: false,
          erro: 'Este e-mail já está cadastrado.',
        };
      }

      const usuario = data.session?.user ? this.mapearUsuario(data.session.user) : null;

      if (!usuario) {
        console.warn(
          'Cadastro concluído sem sessão ativa. Verifique se "Confirm email" está desativado no Supabase.',
        );
        return {
          sucesso: false,
          erro: 'Conta criada, mas não foi possível entrar automaticamente. Tente fazer login.',
        };
      }

      this.definirUsuario(usuario);

      return {
        sucesso: true,
        usuario,
      };
    } catch (erro) {
      return this.tratarErroInesperado(erro, 'cadastrar usuário');
    }
  }

  async autenticar(email: string, senha: string): Promise<ResultadoAuth> {
    try {
      const { data, error } = await this.supabase.client.auth.signInWithPassword({
        email: email.trim().toLowerCase(),
        password: senha,
      });

      if (error || !data.user || !data.session) {
        return {
          sucesso: false,
          usuario: null,
          erro: this.traduzirErroAuth(error),
          erroConexao: this.ehErroDeConexao(error),
        };
      }

      const usuario = this.mapearUsuario(data.user);
      this.definirUsuario(usuario);

      return {
        sucesso: true,
        usuario,
      };
    } catch (erro) {
      return this.tratarErroInesperado(erro, 'autenticar usuário');
    }
  }

  async logout(): Promise<void> {
    try {
      const { error } = await this.supabase.client.auth.signOut();
      if (error) {
        console.error('Erro ao sair:', error.message);
      }
    } catch (erro) {
      console.error('Erro inesperado ao sair:', erro);
    } finally {
      this.definirUsuario(null);
    }
  }

  async excluirConta(_id?: string): Promise<boolean> {
    try {
      const { error } = await this.supabase.client.rpc('excluir_minha_conta');

      if (error) {
        console.error('Erro ao excluir conta:', error.message);
        return false;
      }

      try {
        await this.supabase.client.auth.signOut({ scope: 'local' });
      } catch (erroSignOut) {
        console.error('Erro ao encerrar sessão local após exclusão:', erroSignOut);
      } finally {
        this.definirUsuario(null);
      }

      return true;
    } catch (erro) {
      console.error('Erro inesperado ao excluir conta:', erro);
      return false;
    }
  }

  private ehErroDeConexao(
    erro?: { message?: string; status?: number; name?: string } | null,
  ): boolean {
    if (!erro) return false;

    const texto = (erro.message ?? '').toLowerCase();

    return (
      erro.name === 'AuthRetryableFetchError' ||
      (typeof erro.status === 'number' && erro.status >= 500) ||
      texto.includes('failed to fetch') ||
      texto.includes('network') ||
      texto.includes('load failed') ||
      texto.includes('timeout')
    );
  }

  private traduzirErroAuth(
    erro?: { message?: string; status?: number; code?: string; name?: string } | null,
  ): string {
    if (!erro) {
      return 'Ocorreu um erro de autenticação. Tente novamente.';
    }

    const texto = (erro.message ?? '').toLowerCase();

    const esperaMatch = texto.match(/after (\d+) seconds?/);
    if (esperaMatch) {
      const segundos = esperaMatch[1];
      const unidade = segundos === '1' ? 'segundo' : 'segundos';
      return `Por segurança, aguarde ${segundos} ${unidade} antes de tentar novamente.`;
    }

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

    if (erro.code === 'invalid_credentials' || texto.includes('invalid login credentials')) {
      return 'E-mail ou senha incorretos.';
    }
    if (erro.code === 'email_not_confirmed' || texto.includes('email not confirmed')) {
      return 'Confirme seu e-mail antes de entrar.';
    }
    if (erro.code === 'user_already_exists' || texto.includes('user already registered')) {
      return 'Este e-mail já está cadastrado.';
    }
    if (erro.code === 'weak_password' || texto.includes('password should be at least')) {
      return 'A senha deve ter pelo menos 6 caracteres.';
    }
    if (erro.code === 'same_password' || texto.includes('new password should be different')) {
      return 'A nova senha deve ser diferente da senha atual.';
    }
    if (texto.includes('email address') && texto.includes('invalid')) {
      return 'Este endereço de e-mail não é válido. Use um e-mail real.';
    }
    if (this.ehErroDeConexao(erro)) {
      return 'Sem conexão com a internet. Verifique sua rede e tente novamente.';
    }

    return 'Não foi possível concluir a operação. Tente novamente.';
  }

  async atualizarPerfil(dados: {
    nome: string;
    email?: string;
    senhaAtual: string;
    novaSenha?: string;
  }): Promise<ResultadoAuth> {
    try {
      const usuarioAtual = await this.esperarSessao();

      if (!usuarioAtual) {
        return {
          sucesso: false,
          erro: 'Sessão expirada. Faça login novamente.',
        };
      }

      const { error: erroSenha } = await this.supabase.client.auth.signInWithPassword({
        email: usuarioAtual.email,
        password: dados.senhaAtual,
      });

      if (erroSenha) {
        if (
          erroSenha.code === 'invalid_credentials' ||
          (erroSenha.message ?? '').toLowerCase().includes('invalid login credentials')
        ) {
          return {
            sucesso: false,
            erro: 'Senha atual incorreta.',
          };
        }

        return {
          sucesso: false,
          erro: this.traduzirErroAuth(erroSenha),
          erroConexao: this.ehErroDeConexao(erroSenha),
        };
      }

      const nomeLimpo = dados.nome.trim();
      const payload: {
        email?: string;
        password?: string;
        data: { nome: string };
      } = {
        data: { nome: nomeLimpo },
      };

      const novoEmail = dados.email?.trim().toLowerCase();
      const solicitouTrocaEmail = Boolean(
        novoEmail && novoEmail !== usuarioAtual.email.toLowerCase(),
      );

      if (solicitouTrocaEmail && novoEmail) {
        payload.email = novoEmail;
      }

      if (dados.novaSenha && dados.novaSenha.trim().length > 0) {
        payload.password = dados.novaSenha;
      }

      const { data, error } = await this.supabase.client.auth.updateUser(payload);

      if (error || !data.user) {
        return {
          sucesso: false,
          erro: this.traduzirErroAuth(error),
          erroConexao: this.ehErroDeConexao(error),
        };
      }

      const precisaConfirmarEmail =
        solicitouTrocaEmail &&
        (Boolean(data.user.new_email) ||
          data.user.email?.toLowerCase() !== payload.email?.toLowerCase());

      const usuarioAtualizado = this.mapearUsuario(data.user);
      this.definirUsuario(usuarioAtualizado);

      const { error: erroPerfil } = await this.supabase.client
        .from('perfis')
        .update({
          nome: nomeLimpo,
          email: data.user.email ?? usuarioAtual.email,
        })
        .eq('id', data.user.id);

      if (erroPerfil) {
        console.error('Erro ao atualizar tabela perfis:', erroPerfil.message);
        return {
          sucesso: false,
          usuario: usuarioAtualizado,
          precisaConfirmarEmail,
          erro: 'Os dados de acesso foram atualizados, mas houve erro ao salvar o perfil. Tente novamente.',
          erroConexao: this.ehErroDeConexao(erroPerfil),
        };
      }

      return {
        sucesso: true,
        usuario: usuarioAtualizado,
        precisaConfirmarEmail,
      };
    } catch (erro) {
      return this.tratarErroInesperado(erro, 'atualizar perfil');
    }
  }
}