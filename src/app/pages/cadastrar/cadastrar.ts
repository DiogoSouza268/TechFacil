import { Component, inject, OnDestroy } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { Location } from '@angular/common';
import { Auth } from '../../services/auth';

type CampoFormulario = 'nome' | 'email' | 'senha' | 'confirmarSenha' | 'termos';

@Component({
  selector: 'app-cadastrar',
  standalone: true,
  imports: [FormsModule, RouterLink],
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
      this.exibirMensagem('Confira os campos destacados em vermelho.', 'erro');
      return;
    }

    this.cadastrando = true;
    let redirecionando = false;

    try {
      const resultado = await this.authService.cadastrar({
        nome: this.nome.trim(),
        email: this.email.trim(),
        senha: this.senha,
      });

      if (!resultado.sucesso) {
        this.exibirMensagem(resultado.erro || 'Não foi possível criar a conta.', 'erro');
        return;
      }

      redirecionando = true;

      this.exibirMensagem('Conta criada com sucesso! Seja bem-vindo(a).', 'sucesso');
      this.agendarRedirecionamento('/home', 1200);

    } catch (erro) {
      console.error('Erro inesperado ao cadastrar:', erro);
      this.exibirMensagem('Erro de conexão ao criar a conta. Tente novamente.', 'erro');
    } finally {
      if (!redirecionando) {
        this.cadastrando = false;
      }
    }
  }
}
