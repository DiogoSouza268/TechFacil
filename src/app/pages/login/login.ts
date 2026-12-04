import { Component, inject, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink, ActivatedRoute } from '@angular/router';
import { Auth } from '../../services/auth';

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  templateUrl: './login.html',
  styleUrl: './login.css'
})
export class Login implements OnInit {
  authService = inject(Auth);
  router = inject(Router);
  route = inject(ActivatedRoute);

  email: string = '';
  senha: string = '';
  mensagemAviso: string = '';
  mostrarSenha: boolean = false;
  erroEmail: string = '';
  erroSenha: string = '';
  mensagem: string = '';
  tipoMensagem: 'sucesso' | 'erro' | '' = '';
  carregando: boolean = false;
  private timerMensagem: ReturnType<typeof setTimeout> | null = null;

  ngOnInit(): void {
    this.route.queryParams.subscribe(params => {
      this.mensagemAviso =
        params['aviso'] === 'necessario-login'
          ? 'Você precisa entrar ou criar uma conta para acessar essa página!'
          : '';
    });
  }

  entrarComoAnonimo(): void {
    this.router.navigate(['/home']);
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

  async fazerLogin(): Promise<void> {
    if (this.carregando) return;

    this.erroEmail = '';
    this.erroSenha = '';
    this.mensagem = '';
    this.tipoMensagem = '';

    if (!this.email.trim() || !this.senha.trim()) {
      this.exibirMensagem('Por favor, preencha o e-mail e a senha.', 'erro');
      return;
    }

    if (!this.emailValido(this.email)) {
      this.erroEmail = 'Digite um e-mail válido (ex: nome@dominio.com).';
      return;
    }

    if (this.senha.length < 6 || this.senha.length > 10) {
      this.erroSenha = 'A senha deve ter entre 6 e 10 caracteres.';
      return;
    }

    this.carregando = true;
    let redirecionando = false;

    try {
      const resultado = await this.authService.autenticar(
        this.email.trim(),
        this.senha
      );

      if (resultado.sucesso && resultado.usuario) {
        redirecionando = true;
        this.exibirMensagem(
          `Bem-vindo(a) de volta, ${resultado.usuario.nome}!`,
          'sucesso'
        );
        setTimeout(() => {
          this.router.navigate(['/home']);
        }, 1000);
      } else {
        this.exibirMensagem(
          resultado.erro || 'E-mail ou senha incorretos.',
          'erro'
        );
      }
    } catch (erro) {
      console.error('Erro inesperado ao fazer login:', erro);
      this.exibirMensagem(
        'Erro de conexão ao tentar entrar. Tente novamente.',
        'erro'
      );
    } finally {
      if (!redirecionando) {
        this.carregando = false;
      }
    }
  }
}