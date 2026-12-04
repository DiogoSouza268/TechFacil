import { Component, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { Menu } from '../../componentes/menu/menu';
import { Auth } from '../../services/auth';

@Component({
  selector: 'app-perfil',
  standalone: true,
  imports: [CommonModule, FormsModule, Menu],
  templateUrl: './perfil.html',
  styleUrl: './perfil.css'
})
export class Perfil implements OnInit {
  authService = inject(Auth);
  router = inject(Router);

  nome: string = '';
  email: string = '';
  novaSenha: string = '';

  mostrarNovaSenha: boolean = false;
  mostrarSenhaModal: boolean = false;

  erroEmail: string = '';
  mensagem: string = '';
  tipoMensagem: 'sucesso' | 'erro' | '' = '';
  private timerMensagem: ReturnType<typeof setTimeout> | null = null;

  mostrarModalSenha: boolean = false;
  senhaAtualDigitada: string = '';
  erroSenhaModal: string = '';
  salvando: boolean = false;

  mostrarModalExcluir: boolean = false;
  excluindo: boolean = false;

  get estaLogado(): boolean {
    return this.authService.usuarioLogado();
  }

  async ngOnInit(): Promise<void> {
    const usuario = await this.authService.esperarSessao();
    if (!usuario) {
      this.router.navigate(['/home']);
      return;
    }

    this.nome = usuario.nome || '';
    this.email = usuario.email || '';
  }

  emailValido(email: string): boolean {
    const regex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    return regex.test(email.trim());
  }

  private exibirMensagem(
    texto: string,
    tipo: 'sucesso' | 'erro',
    duracao: number = 4000
  ): void {
    this.mensagem = texto;
    this.tipoMensagem = tipo;

    if (this.timerMensagem) {
      clearTimeout(this.timerMensagem);
    }

    this.timerMensagem = setTimeout(() => {
      this.mensagem = '';
      this.tipoMensagem = '';
    }, duracao);
  }

  abrirModalConfirmacao(): void {
    this.erroEmail = '';
    this.mensagem = '';
    this.tipoMensagem = '';

    if (!this.nome.trim() || !this.email.trim()) {
      this.exibirMensagem('Por favor, preencha o apelido e o e-mail.', 'erro');
      return;
    }

    if (this.novaSenha.trim() && this.novaSenha.trim().length < 6 || this.novaSenha.trim().length > 10) {
      this.exibirMensagem('A nova senha deve ter entre 6 e 10 caracteres.', 'erro');
      return;
    }

    if (!this.emailValido(this.email)) {
      this.erroEmail = 'Digite um e-mail válido (ex: nome@dominio.com).';
      return;
    }

    this.senhaAtualDigitada = '';
    this.erroSenhaModal = '';
    this.mostrarSenhaModal = false;
    this.mostrarModalSenha = true;
  }

  fecharModalSenha(): void {
    if (this.salvando) return;

    this.mostrarModalSenha = false;
    this.mostrarSenhaModal = false;
    this.senhaAtualDigitada = '';
    this.erroSenhaModal = '';
  }

  async confirmarAtualizacao(): Promise<void> {
    if (this.salvando) return;

    this.erroSenhaModal = '';

    if (!this.senhaAtualDigitada.trim()) {
      this.erroSenhaModal = 'Digite sua senha atual para confirmar.';
      return;
    }

    this.salvando = true;

    try {
      const resultado = await this.authService.atualizarPerfil({
        nome: this.nome.trim(),
        email: this.email.trim(),
        senhaAtual: this.senhaAtualDigitada,
        novaSenha: this.novaSenha.trim() || undefined
      });

      if (!resultado.sucesso) {
        this.erroSenhaModal = resultado.erro || 'Não foi possível atualizar os dados.';
        return;
      }

      if (resultado.usuario) {
        this.nome = resultado.usuario.nome;
        this.email = resultado.usuario.email;
      }

      this.novaSenha = '';
      this.salvando = false;
      this.fecharModalSenha();

      if (resultado.precisaConfirmarEmail) {
        this.exibirMensagem(
          'Dados atualizados! Confirme o link enviado ao novo e-mail para concluir a troca de endereço.',
          'sucesso',
          8000
        );
      } else {
        this.exibirMensagem('Dados do perfil atualizados com sucesso!', 'sucesso');
      }
    } catch (erro) {
      console.error('Erro inesperado ao atualizar perfil:', erro);
      this.erroSenhaModal = 'Erro de conexão ao atualizar os dados. Tente novamente.';
    } finally {
      this.salvando = false;
    }
  }

  irParaHome(): void {
    this.router.navigate(['/home']);
  }

  abrirModalExcluir(): void {
    this.mostrarModalExcluir = true;
  }

  fecharModalExcluir(): void {
    if (this.excluindo) return;

    this.mostrarModalExcluir = false;
  }

  async confirmarExclusao(): Promise<void> {
    if (this.excluindo) return;

    const usuario = await this.authService.esperarSessao();
    if (!usuario) {
      this.mostrarModalExcluir = false;
      this.exibirMensagem('Sessão expirada. Faça login novamente.', 'erro');
      return;
    }

    this.excluindo = true;

    try {
      const excluido = await this.authService.excluirConta(usuario.id);
      this.excluindo = false;
      this.mostrarModalExcluir = false;

      if (!excluido) {
        this.exibirMensagem('Não foi possível excluir sua conta. Tente novamente.', 'erro');
        return;
      }

      this.exibirMensagem('Sua conta foi excluída. Redirecionando...', 'sucesso');

      setTimeout(() => {
        this.router.navigate(['/home']);
      }, 1500);
    } catch (erro) {
      console.error('Erro inesperado ao excluir conta:', erro);
      this.excluindo = false;
      this.mostrarModalExcluir = false;
      this.exibirMensagem('Erro de conexão ao excluir a conta. Tente novamente.', 'erro');
    } finally {
      this.excluindo = false;
    }
  }

  async logout(): Promise<void> {
    await this.authService.logout();
    this.router.navigate(['/home']);
  }
}