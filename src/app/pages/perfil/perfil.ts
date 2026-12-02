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

  get estaLogado(): boolean {
    return this.authService.usuarioLogado();
  }

  async ngOnInit(): Promise<void> {
    if (this.estaLogado) {
      const usuario = await this.authService.esperarSessao();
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
      this.fecharModalSenha();
      this.exibirMensagem('Dados do perfil atualizados com sucesso!', 'sucesso');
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
    this.mostrarModalExcluir = false;
  }

  async confirmarExclusao(): Promise<void>{
    const usuario = this.authService.getUsuario();

    if (usuario) {
      await this.authService.excluirConta(usuario.id);
      this.mostrarModalExcluir = false;
      this.exibirMensagem('Sua conta foi excluída. Redirecionando...', 'sucesso');

      setTimeout(() => {
        this.router.navigate(['/home']);
      }, 1500);
    }
  }

  async logout(): Promise<void>{
    await this.authService.logout();
    this.router.navigate(['/home']);
  }
}