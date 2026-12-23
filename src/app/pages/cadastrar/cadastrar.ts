import { Component, inject, OnDestroy } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { Location } from '@angular/common';
import { Auth } from '../../services/auth';
import {
  FacilitoMascote,
  type ReacaoFacilito,
  type TomBalaoFacilito,
} from '../../componentes/facilito-mascote/facilito-mascote';

type CampoFormulario = 'nome' | 'email' | 'senha' | 'confirmarSenha' | 'termos';

@Component({
  selector: 'app-cadastrar',
  standalone: true,
  imports: [FormsModule, RouterLink, FacilitoMascote],
  templateUrl: './cadastrar.html',
  styleUrl: './cadastrar.css',
})
export class Cadastrar implements OnDestroy {
  private router = inject(Router);
  private location = inject(Location);
  private authService = inject(Auth);

  nome: string = '';
  email: string = '';
  senha: string = '';
  confirmarSenha: string = '';
  aceitouTermos: boolean = false;
  mostrarSenha: boolean = false;
  mostrarConfirmarSenha: boolean = false;
  erroEmail: string = '';
  erroSenha: string = '';
  erroConfirmarSenha: string = '';
  mensagem: string = '';
  tipoMensagem: 'sucesso' | 'erro' | '' = '';
  cadastrando: boolean = false;

  readonly LIMITE_NOME = 60;
  readonly SENHA_MIN = 6;
  readonly SENHA_MAX = 12;

  erroNome = '';
  erroTermos = '';

  private timerRedirecionamento: ReturnType<typeof setTimeout> | null = null;

  ngOnDestroy(): void {
    if (this.timerRedirecionamento) {
      clearTimeout(this.timerRedirecionamento);
    }
  }

  voltar(): void {
    if (window.history.length > 1) {
      this.location.back();
      return;
    }

    this.router.navigate(['/login']);
  }

  emailValido(email: string): boolean {
    const regex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    return regex.test(email.trim());
  }

  limparErro(campo: CampoFormulario): void {
    if (campo === 'nome') this.erroNome = '';
    if (campo === 'email') this.erroEmail = '';
    if (campo === 'senha') this.erroSenha = '';
    if (campo === 'confirmarSenha') this.erroConfirmarSenha = '';
    if (campo === 'termos') this.erroTermos = '';

    if (this.tipoMensagem === 'erro') {
      this.mensagem = '';
      this.tipoMensagem = '';
    }
  }

  private exibirMensagem(texto: string, tipo: 'sucesso' | 'erro'): void {
    this.mensagem = texto;
    this.tipoMensagem = tipo;
  }

  private agendarRedirecionamento(rota: string, atrasoMs: number): void {
    if (this.timerRedirecionamento) {
      clearTimeout(this.timerRedirecionamento);
    }

    this.timerRedirecionamento = setTimeout(() => {
      this.router.navigate([rota]);
    }, atrasoMs);
  }

  private validarCampos(): boolean {
    this.erroNome = '';
    this.erroEmail = '';
    this.erroSenha = '';
    this.erroConfirmarSenha = '';
    this.erroTermos = '';

    let valido = true;

    if (!this.nome.trim()) {
      this.erroNome = 'Digite como você quer ser chamado.';
      valido = false;
    }

    if (!this.email.trim()) {
      this.erroEmail = 'Digite seu e-mail.';
      valido = false;
    } else if (!this.emailValido(this.email)) {
      this.erroEmail = 'Digite um e-mail válido (ex.: nome@email.com).';
      valido = false;
    }

    if (!this.senha.trim()) {
      this.erroSenha = 'Crie uma senha.';
      valido = false;
    } else if (this.senha.length < this.SENHA_MIN || this.senha.length > this.SENHA_MAX) {
      this.erroSenha = `A senha deve ter entre ${this.SENHA_MIN} e ${this.SENHA_MAX} caracteres.`;
      valido = false;
    }

    if (!this.confirmarSenha.trim()) {
      this.erroConfirmarSenha = 'Repita a senha para confirmar.';
      valido = false;
    } else if (this.senha !== this.confirmarSenha) {
      this.erroConfirmarSenha = 'As senhas não estão iguais.';
      valido = false;
    }

    if (!this.aceitouTermos) {
      this.erroTermos = 'Marque a caixinha acima para aceitar os termos e continuar.';
      valido = false;
    }

    return valido;
  }

  async cadastrar(): Promise<void> {
    if (this.cadastrando) return;

    this.mensagem = '';
    this.tipoMensagem = '';

    if (!this.validarCampos()) {
      this.reacaoFacilito = 'alerta';
      this.tomFacilito = 'erro';
      this.falaFacilito = 'Opa! Dá uma olhadinha nos campos destacados em vermelho.';
      this.exibirMensagem('Confira os campos destacados em vermelho.', 'erro');
      return;
    }

    this.cadastrando = true;
    this.reacaoFacilito = 'nenhuma';
    this.tomFacilito = 'padrao';
    this.falaFacilito = 'Estou criando sua conta...';
    let redirecionando = false;

    try {
      const resultado = await this.authService.cadastrar({
        nome: this.nome.trim(),
        email: this.email.trim(),
        senha: this.senha,
      });

      if (!resultado.sucesso) {
        this.reacaoFacilito = resultado.erroConexao ? 'erro' : 'alerta';
        this.tomFacilito = 'erro';
        this.falaFacilito = resultado.erroConexao
          ? 'Ops! Parece que faltou conexão. Tente novamente.'
          : 'Algo não deu certo dessa vez. Veja o aviso logo abaixo!';
        this.exibirMensagem(resultado.erro || 'Não foi possível criar a conta.', 'erro');
        return;
      }

      redirecionando = true;
      this.reacaoFacilito = 'aceno';
      this.tomFacilito = 'sucesso';
      this.falaFacilito = this.primeiroNome
        ? `Prontinho, ${this.primeiroNome}! Bem-vindo ao TechFácil!`
        : 'Prontinho! Bem-vindo ao TechFácil!';

      this.exibirMensagem('Conta criada com sucesso! Seja bem-vindo(a).', 'sucesso');
      this.agendarRedirecionamento('/home', 1200);
    } catch (erro) {
      console.error('Erro inesperado ao cadastrar:', erro);
      this.reacaoFacilito = 'erro';
      this.tomFacilito = 'erro';
      this.falaFacilito = 'Ops! Parece que faltou conexão. Tente novamente.';
      this.exibirMensagem('Erro de conexão ao criar a conta. Tente novamente.', 'erro');
    } finally {
      if (!redirecionando) {
        this.cadastrando = false;
      }
    }
  }

  falaFacilito = 'Oi! Eu sou o Facilito. Em menos de 1 minuto você cria sua conta!';
  reacaoFacilito: ReacaoFacilito = 'aceno';
  tomFacilito: TomBalaoFacilito = 'padrao';

  private get primeiroNome(): string {
    return this.nome.trim().split(/\s+/)[0] || '';
  }

  falarAoFocar(campo: CampoFormulario): void {
    if (this.cadastrando) return;
    this.tomFacilito = 'padrao';
    const nome = this.primeiroNome;

    if (campo === 'nome') {
      this.reacaoFacilito = 'nenhuma';
      this.falaFacilito = 'Como você gosta de ser chamado? Pode ser só seu primeiro nome!';
      return;
    }

    if (campo === 'email') {
      this.reacaoFacilito = 'divertido';
      this.falaFacilito = nome
        ? `Prazer, ${nome}! Agora digite o e-mail que você mais usa.`
        : 'Agora digite o e-mail que você mais usa.';
      return;
    }

    if (campo === 'senha') {
      this.reacaoFacilito = 'dica';
      this.falaFacilito = `Crie uma senha fácil de lembrar, entre ${this.SENHA_MIN} e ${this.SENHA_MAX} caracteres.`;
      return;
    }

    if (campo === 'confirmarSenha') {
      this.reacaoFacilito = 'nenhuma';
      this.falaFacilito = 'Digite a mesma senha de novo só para garantir que está certinha.';
      return;
    }

    if (campo === 'termos') {
      this.reacaoFacilito = 'aceno';
      this.falaFacilito = 'Quase lá! Marque os termos e clique em Criar Conta.';
    }
  }

}