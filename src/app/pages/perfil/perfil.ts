import { Component, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { Menu } from '../../componentes/menu/menu';
import { Auth, Usuario } from '../../services/auth';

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

  mostrarModalExcluir: boolean = false;

  get estaLogado(): boolean {
    return this.authService.usuarioLogado();
  }

  ngOnInit(): void {
    if (this.estaLogado) {
      const usuario = this.authService.getUsuario();
      if (usuario) {
        this.nome = usuario.nome || '';
        this.email = usuario.email || '';
      }
    }
  }

  emailValido(email: string): boolean {
    const regex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    return regex.test(email.trim());
  }

  private exibirMensagem(texto: string, tipo: 'sucesso' | 'erro'): void {
    this.mensagem = texto;
    this.tipoMensagem = tipo;

    if (this.timerMensagem) {
      clearTimeout(this.timerMensagem);
    }

    this.timerMensagem = setTimeout(() => {
      this.mensagem = '';
      this.tipoMensagem = '';
    }, 4000);
  }

  abrirModalConfirmacao(): void {
    this.erroEmail = '';
    this.mensagem = '';
    this.tipoMensagem = '';

    if (!this.nome.trim() || !this.email.trim()) {
      this.exibirMensagem('Por favor, preencha o apelido e o e-mail.', 'erro');
      return;
    }

    if (this.novaSenha.trim() && this.novaSenha.trim().length < 6) {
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
    this.mostrarModalSenha = false;
    this.mostrarSenhaModal = false;
    this.senhaAtualDigitada = '';
    this.erroSenhaModal = '';
  }

  confirmarAtualizacao(): void {
    if (!this.senhaAtualDigitada.trim()) {
      this.erroSenhaModal = 'Digite sua senha atual para confirmar.';
      return;
    }

    const usuarioAtual = this.authService.getUsuario();
    if (!usuarioAtual) {
      this.erroSenhaModal = 'Usuário não encontrado. Faça login novamente.';
      return;
    }

    if (this.senhaAtualDigitada !== usuarioAtual.senha) {
      this.erroSenhaModal = 'Senha atual incorreta.';
      return;
    }

    const usuarioAtualizado: Usuario = {
      ...usuarioAtual,
      nome: this.nome.trim(),
      email: this.email.trim(),
      senha: this.novaSenha.trim() ? this.novaSenha.trim() : usuarioAtual.senha
    };

    this.authService.login(usuarioAtualizado);
    this.novaSenha = '';
    this.fecharModalSenha();
    this.exibirMensagem('Dados do perfil atualizados com sucesso!', 'sucesso');
  }

  irParaHome(): void {
    this.router.navigate(['/home']);
  }

  abrirModalExcluir(): void {
    this.mostrarModalExcluir = true;
  }

  fecharModalExcluir(): void {
    this.mostrarModalExcluir = false;
  }

  confirmarExclusao(): void {
    const usuario = this.authService.getUsuario();

    if (usuario) {
      this.authService.excluirConta(usuario.id);
      this.mostrarModalExcluir = false;
      this.exibirMensagem('Sua conta foi excluída. Redirecionando...', 'sucesso');

      setTimeout(() => {
        this.router.navigate(['/home']);
      }, 1500);
    }
  }

  logout(): void {
    this.authService.logout();
    this.router.navigate(['/home']);
  }
}