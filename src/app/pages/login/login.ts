import { Component, inject, OnInit, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink, ActivatedRoute } from '@angular/router';
import { Auth } from '../../services/auth';
import {
  FacilitoMascote,
  type ReacaoFacilito,
  type TomBalaoFacilito,
} from '../../componentes/facilito-mascote/facilito-mascote';
import { Subscription } from 'rxjs';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const FALA_ERRO_CONEXAO =
  'Ops! Não consegui conectar agora. Confira sua internet e tente novamente.';

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, FacilitoMascote],
  templateUrl: './login.html',
  styleUrl: './login.css',
})
export class Login implements OnInit, OnDestroy {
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

  falaFacilito: string = 'Oi! Entre na sua conta para salvar e acessar suas comparações.';
  reacaoFacilito: ReacaoFacilito = 'aceno';
  tomFacilito: TomBalaoFacilito = 'padrao';

  private timerRedirecionamento: ReturnType<typeof setTimeout> | null = null;
  private redirecionando = false;
  private urlRetorno: string | null = null;
  private inscricaoQueryParams: Subscription | null = null;

  ngOnInit(): void {
    this.inscricaoQueryParams = this.route.queryParams.subscribe((params) => {
      this.urlRetorno = this.validarUrlRetorno(params['retorno']);

      if (params['aviso'] === 'necessario-login') {
        this.mensagemAviso = 'Você precisa entrar ou criar uma conta para acessar essa página!';
        this.definirFalaFacilito(
          'Para acessar essa área, entre na sua conta ou crie uma rapidinho!',
          'alerta',
          'padrao',
        );
      } else {
        this.mensagemAviso = '';
      }
    });
  }

  ngOnDestroy(): void {
    this.inscricaoQueryParams?.unsubscribe();
    if (this.timerMensagem) clearTimeout(this.timerMensagem);
    if (this.timerRedirecionamento) clearTimeout(this.timerRedirecionamento);
  }

  private validarUrlRetorno(url: unknown): string | null {
    if (typeof url !== 'string') return null;

    const limpa = url.trim();
    if (!limpa.startsWith('/') || limpa.startsWith('//') || limpa.startsWith('/\\')) {
      return null;
    }

    if (limpa.startsWith('/login') || limpa.startsWith('/cadastro')) {
      return null;
    }

    return limpa;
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

  aoFocarCampo(campo: 'email' | 'senha'): void {
    if (this.carregando || this.redirecionando) return;

    if (campo === 'email') {
      this.definirFalaFacilito(
        'Digite o e-mail que você usou ao criar sua conta.',
        'dica',
        'padrao',
      );
      return;
    }

    this.definirFalaFacilito(
      'Agora digite sua senha. Se quiser conferir, clique no olhinho ao lado!',
      'dica',
      'padrao',
    );
  }

  entrarComoAnonimo(): void {
    if (this.carregando || this.redirecionando) return;
    this.router.navigate(['/home']);
  }

  emailValido(email: string): boolean {
    return EMAIL_REGEX.test(email.trim());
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
    if (this.carregando || this.redirecionando) return;

    this.erroEmail = '';
    this.erroSenha = '';
    this.mensagem = '';
    this.tipoMensagem = '';

    if (!this.email.trim() || !this.senha.trim()) {
      this.exibirMensagem('Por favor, preencha o e-mail e a senha.', 'erro');
      this.definirFalaFacilito(
        'Ops! Preencha seu e-mail e sua senha para entrar.',
        'alerta',
        'erro',
      );
      return;
    }

    if (!this.emailValido(this.email)) {
      this.erroEmail = 'Digite um e-mail válido (ex: nome@dominio.com).';
      this.definirFalaFacilito(
        'Esse e-mail não parece válido. Dá uma conferidinha nele!',
        'alerta',
        'erro',
      );
      return;
    }

    if (this.senha.length < 6 || this.senha.length > 12) {
      this.erroSenha = 'A senha deve ter entre 6 e 12 caracteres.';
      this.definirFalaFacilito(
        'Lembre que a senha deve ter entre 6 e 12 caracteres.',
        'alerta',
        'erro',
      );
      return;
    }

    this.carregando = true;
    this.redirecionando = false;
    this.definirFalaFacilito('Conferindo seus dados, só um segundinho...', 'curioso', 'padrao');

    try {
      const resultado = await this.authService.autenticar(this.email.trim(), this.senha);

      if (resultado.sucesso && resultado.usuario) {
        const destino = this.urlRetorno ?? '/home';
        const textoDestino = this.urlRetorno ? 'Te levando para a página...' : 'Abrindo a Home...';

        this.redirecionando = true;
        this.exibirMensagem(`Bem-vindo(a) de volta, ${resultado.usuario.nome}!`, 'sucesso');
        this.definirFalaFacilito(
          `Que bom te ver de volta, ${resultado.usuario.nome}! ${textoDestino}`,
          'aceno',
          'sucesso',
        );
        this.timerRedirecionamento = setTimeout(() => {
          this.router.navigateByUrl(destino, { replaceUrl: true });
        }, 1200);
      } else {
        this.exibirMensagem(resultado.erro || 'E-mail ou senha incorretos.', 'erro');
        this.definirFalaFacilito(
          resultado.erroConexao
            ? FALA_ERRO_CONEXAO
            : 'Hmm, não encontrei essa conta. Confira o e-mail e a senha e tente de novo!',
          resultado.erroConexao ? 'erro' : 'alerta',
          'erro',
        );
      }
    } catch (erro) {
      console.error('Erro inesperado ao fazer login:', erro);
      this.exibirMensagem('Erro de conexão ao tentar entrar. Tente novamente.', 'erro');
      this.definirFalaFacilito(
        FALA_ERRO_CONEXAO,
        'erro',
        'erro',
      );
    } finally {
      if (!this.redirecionando) {
        this.carregando = false;
      }
    }
  }
}
