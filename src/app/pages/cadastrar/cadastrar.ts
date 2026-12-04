import { Component, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { Location } from '@angular/common';
import { Auth } from '../../services/auth';

@Component({
  selector: 'app-cadastrar',
  standalone: true,
  imports: [FormsModule, RouterLink],
  templateUrl: './cadastrar.html',
  styleUrl: './cadastrar.css'
})
export class Cadastrar {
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
  private timerMensagem: ReturnType<typeof setTimeout> | null = null;

  voltar(): void {
    this.location.back();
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

  async cadastrar(): Promise<void> {
    if (this.cadastrando) return;

    this.erroEmail = '';
    this.erroSenha = '';
    this.erroConfirmarSenha = '';
    this.mensagem = '';
    this.tipoMensagem = '';

    if (
      !this.nome.trim() ||
      !this.email.trim() ||
      !this.senha.trim() ||
      !this.confirmarSenha.trim()
    ) {
      this.exibirMensagem('Por favor, preencha todos os campos.', 'erro');
      return;
    }

    if (!this.emailValido(this.email)) {
      this.erroEmail = 'Digite um e-mail válido.';
      return;
    }

    if (this.senha.length < 6 || this.senha.length > 10) {
      this.erroSenha = 'A senha deve ter entre 6 e 10 caracteres.';
      return;
    }

    if (this.senha !== this.confirmarSenha) {
      this.erroConfirmarSenha = 'As senhas não coincidem.';
      return;
    }

    if (!this.aceitouTermos) {
      this.exibirMensagem(
        'Você precisa aceitar os Termos e Condições para criar sua conta.',
        'erro'
      );
      return;
    }

    this.cadastrando = true;
    let redirecionando = false;

    try {
      const resultado = await this.authService.cadastrar({
        nome: this.nome.trim(),
        email: this.email.trim(),
        senha: this.senha
      });

      if (!resultado.sucesso) {
        this.exibirMensagem(
          resultado.erro || 'Não foi possível criar a conta.',
          'erro'
        );
        return;
      }

      redirecionando = true;

      if (resultado.precisaConfirmarEmail) {
        this.exibirMensagem(
          'Conta criada! Confirme seu e-mail antes de fazer login.',
          'sucesso'
        );
        setTimeout(() => {
          this.router.navigate(['/login']);
        }, 2500);
        return;
      }

      this.exibirMensagem(
        'Conta criada com sucesso! Seja bem-vindo(a).',
        'sucesso'
      );
      setTimeout(() => {
        this.router.navigate(['/home']);
      }, 1000);
    } catch (erro) {
      console.error('Erro inesperado ao cadastrar:', erro);
      this.exibirMensagem(
        'Erro de conexão ao criar a conta. Tente novamente.',
        'erro'
      );
    } finally {
      if (!redirecionando) {
        this.cadastrando = false;
      }
    }
  }
}