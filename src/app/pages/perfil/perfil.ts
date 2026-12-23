import { Component, OnInit, inject, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { Menu } from '../../componentes/menu/menu';
import { Auth } from '../../services/auth';
import {
  FacilitoMascote,
  type ReacaoFacilito,
  type TomBalaoFacilito,
} from '../../componentes/facilito-mascote/facilito-mascote';

type CampoPerfil = 'nome' | 'email' | 'novaSenha';

@Component({
  selector: 'app-perfil',
  standalone: true,
  imports: [CommonModule, FormsModule, Menu, FacilitoMascote],
  templateUrl: './perfil.html',
  styleUrl: './perfil.css'
})
export class Perfil implements OnInit, OnDestroy {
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

  private timerRedirecionamento: ReturnType<typeof setTimeout> | null = null;

  falaFacilito: string = 'Oi! Aqui você pode atualizar seus dados sempre que precisar.';
  reacaoFacilito: ReacaoFacilito = 'aceno';
  tomFacilito: TomBalaoFacilito = 'padrao';

  get textoPensandoFacilito(): string {
    return this.excluindo
      ? 'Facilito encerrando sua conta'
      : 'Facilito salvando seus dados';
  }

  private get primeiroNome(): string {
    return this.nome.trim().split(/\s+/)[0] || '';
  }

  private definirFalaFacilito(
    texto: string,
    reacao: ReacaoFacilito = 'nenhuma',
    tom: TomBalaoFacilito = 'padrao',
  ): void {
    this.falaFacilito = texto;
    this.reacaoFacilito = reacao;
    this.tomFacilito = tom;
  }

  ngOnDestroy(): void {
    if (this.timerMensagem) clearTimeout(this.timerMensagem);
    if (this.timerRedirecionamento) clearTimeout(this.timerRedirecionamento);
  }

  falarAoFocar(campo: CampoPerfil): void {
    if (this.salvando || this.excluindo) return;

    if (campo === 'nome') {
      this.definirFalaFacilito('Digite o novo e-mail que você quer usar para entrar na sua conta.', 'divertido', 'padrao');
      return;
    }

    if (campo === 'email') {
      this.definirFalaFacilito('Se trocar o e-mail, enviaremos um link de confirmação para o novo endereço.', 'dica', 'padrao');
      return;
    }

    this.definirFalaFacilito('Só preencha se quiser trocar sua senha (entre 6 e 12 caracteres).', 'dica', 'padrao');
  }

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

    this.definirFalaFacilito(
      this.primeiroNome
        ? `Oi, ${this.primeiroNome}! Aqui você pode atualizar seus dados sempre que precisar.`
        : 'Oi! Aqui você pode atualizar seus dados sempre que precisar.',
      'aceno',
      'padrao',
    );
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
      this.definirFalaFacilito('Ops! Seu apelido e e-mail não podem ficar em branco.', 'alerta', 'erro');
      return;
    }

    const novaSenhaLimpa = this.novaSenha.trim();
    if (novaSenhaLimpa && (novaSenhaLimpa.length < 6 || novaSenhaLimpa.length > 12)) {
      this.exibirMensagem('A nova senha deve ter entre 6 e 12 caracteres.', 'erro');
      this.definirFalaFacilito('A nova senha precisa ter entre 6 e 12 caracteres.', 'alerta', 'erro');
      return;
    }

    if (!this.emailValido(this.email)) {
      this.erroEmail = 'Digite um e-mail válido (ex: nome@dominio.com).';
      this.definirFalaFacilito('Esse e-mail não parece válido. Dá uma conferidinha nele!', 'alerta', 'erro');
      return;
    }

    this.senhaAtualDigitada = '';
    this.erroSenhaModal = '';
    this.mostrarSenhaModal = false;
    this.mostrarModalSenha = true;

    this.definirFalaFacilito('Por segurança, confirme sua senha atual para salvar as mudanças.', 'dica', 'padrao');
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
      this.definirFalaFacilito('Preciso da sua senha atual para confirmar as alterações.', 'alerta', 'erro');
      return;
    }

    this.salvando = true;
    this.definirFalaFacilito('Salvando suas alterações...', 'curioso', 'padrao');

    try {
      const resultado = await this.authService.atualizarPerfil({
        nome: this.nome.trim(),
        email: this.email.trim(),
        senhaAtual: this.senhaAtualDigitada,
        novaSenha: this.novaSenha.trim() || undefined
      });

      if (!resultado.sucesso) {
        this.erroSenhaModal = resultado.erro || 'Não foi possível atualizar os dados.';
        this.definirFalaFacilito(
          resultado.erroConexao
            ? 'Ops! Parece que faltou conexão. Confira sua internet e tente novamente.'
            : 'Algo não bateu. Dá uma olhadinha no aviso e tente de novo!',
          resultado.erroConexao ? 'erro' : 'alerta',
          'erro',
        );
        return;
      }

      if (resultado.usuario) {
        this.nome = resultado.usuario.nome;
        this.email = resultado.usuario.email;
      }

      this.novaSenha = '';
      this.salvando = false;
      this.fecharModalSenha();

      this.exibirMensagem('Dados do perfil atualizados com sucesso!', 'sucesso');
      this.definirFalaFacilito(
        this.primeiroNome
          ? `Prontinho, ${this.primeiroNome}! Seus dados foram atualizados!`
          : 'Prontinho! Seus dados foram atualizados!',
        'aceno',
        'sucesso',
      );
    } catch (erro) {
      console.error('Erro inesperado ao atualizar perfil:', erro);
      this.erroSenhaModal = 'Erro de conexão ao atualizar os dados. Tente novamente.';
      this.definirFalaFacilito('Ops! Parece que faltou conexão. Tente novamente.', 'erro', 'erro');
    } finally {
      this.salvando = false;
    }
  }

  irParaHome(): void {
    this.router.navigate(['/home']);
  }

  abrirModalExcluir(): void {
    this.mostrarModalExcluir = true;
    this.definirFalaFacilito('Calma lá! Se excluir sua conta, suas comparações salvas somem para sempre.', 'alerta', 'erro');
  }

  fecharModalExcluir(): void {
    if (this.excluindo) return;
    this.mostrarModalExcluir = false;
    this.definirFalaFacilito('Ufa! Que bom que você decidiu continuar comigo.', 'aceno', 'padrao')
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
    this.definirFalaFacilito('Encerrando sua conta...', 'curioso', 'padrao');

    try {
      const excluido = await this.authService.excluirConta(usuario.id);
      this.excluindo = false;
      this.mostrarModalExcluir = false;

      if (!excluido) {
        this.exibirMensagem('Não foi possível excluir sua conta. Tente novamente.', 'erro');
        this.definirFalaFacilito('Ops! Não consegui excluir a conta agora. Confira sua conexão e tente novamente.', 'erro', 'erro');
        return;
      }

      this.definirFalaFacilito('Sua conta foi encerrada. Até logo!', 'aceno', 'padrao');

      this.timerRedirecionamento = setTimeout(() => {
        this.router.navigate(['/home']);
      }, 1500);
    } catch (erro) {
      console.error('Erro inesperado ao excluir conta:', erro);
      this.excluindo = false;
      this.mostrarModalExcluir = false;
      this.definirFalaFacilito('Ops! Parece que faltou conexão ao excluir sua conta. Tente novamente.', 'erro', 'erro');
    } finally {
      this.excluindo = false;
    }
  }

  async logout(): Promise<void> {
    await this.authService.logout();
    this.router.navigate(['/home']);
  }
}