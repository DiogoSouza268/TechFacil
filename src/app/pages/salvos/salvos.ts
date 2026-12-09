import { CommonModule } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import { Auth } from '../../services/auth';
import { ComparacoesService } from '../../services/comparacoes.service';
import { Menu } from '../../componentes/menu/menu';
import { Celular } from '../home/home';
import { ResultadoFacilito } from '../../services/facilito.service';
import { ChangeDetectorRef, Component, inject, OnInit } from '@angular/core';

export interface VencedorSalvo {
  nome: string;
  imagem: string;
  pontos: number;
  motivos: string[];
}

export interface ComparacaoSalva {
  id: number;
  data: string;
  celulares: Celular[];
  filtros: string[];
  resultadoFacilito?: ResultadoFacilito;
  vencedor?: VencedorSalvo | null;
  empatados?: VencedorSalvo[];
}

@Component({
  selector: 'app-salvos',
  standalone: true,
  imports: [CommonModule, RouterLink, Menu],
  templateUrl: './salvos.html',
  styleUrl: './salvos.css',
})
export class Salvos implements OnInit {
  authService = inject(Auth);
  private comparacoesService = inject(ComparacoesService);
  private cdr = inject(ChangeDetectorRef);
  router = inject(Router);

  comparacoesSalvas: ComparacaoSalva[] = [];
  carregando = true;
  erroCarregamento = '';
  removendoId: number | null = null;
  imagemPadrao = 'assets/celular-padrao.svg';

  async ngOnInit(): Promise<void> {
    await this.carregarComparacoes();
  }

  async carregarComparacoes(): Promise<void> {
    this.carregando = true;
    this.erroCarregamento = '';

    try {
      const usuario = await this.authService.esperarSessao();
      if (!usuario) {
        this.router.navigate(['/login'], {
          queryParams: { aviso: 'necessario-login' },
        });
        return;
      }

      this.comparacoesSalvas = await this.comparacoesService.listar();
    } catch {
      this.erroCarregamento = 'Não foi possível carregar suas comparações salvas.';
      this.comparacoesSalvas = [];
    } finally {
      this.carregando = false;
      this.cdr.markForCheck();
    }
  }

  obterPosicao(item: ComparacaoSalva, celularId: number): number | null {
    const classificacao = item.resultadoFacilito?.classificacao ?? [];
    const resultado = classificacao.find((celular) => celular.celularId === celularId);
    return resultado?.posicao ?? null;
  }

  obterJustificativa(item: ComparacaoSalva, celularId: number): string {
    const resultado = item.resultadoFacilito?.classificacao?.find(
      (celular) => celular.celularId === celularId,
    );
    return resultado?.justificativa ?? '';
  }

  celularEstaEmpatado(item: ComparacaoSalva, nomeCelular: string): boolean {
    if (item.resultadoFacilito) {
      const celular = item.celulares.find((aparelho) => aparelho.nome === nomeCelular);

      if (!celular) return false;

      const posicao = this.obterPosicao(item, celular.id);
      if (posicao === null) return false;

      const classificacao = item.resultadoFacilito.classificacao ?? [];
      const quantidadeNaPosicao = classificacao.filter(
        (resultado) => resultado.posicao === posicao,
      ).length;

      return quantidadeNaPosicao > 1;
    }

    return item.empatados?.some((celular) => celular.nome === nomeCelular) ?? false;
  }

  async removerComparacao(id: number): Promise<void> {
    if (this.removendoId !== null) return;

    this.removendoId = id;
    this.erroCarregamento = '';

    try {
      await this.comparacoesService.remover(id);
      this.comparacoesSalvas = this.comparacoesSalvas.filter(
        (comparacao) => comparacao.id !== id,
      );
    } catch {
      this.erroCarregamento = 'Não foi possível remover a comparação. Tente novamente.';
    } finally {
      this.removendoId = null;
      this.cdr.markForCheck();
    }
  }

  irParaHome(): void {
    this.router.navigate(['/home']);
  }

  get apelidoUsuario(): string | null {
    return this.authService.getUsuario()?.nome?.trim() || null;
  }

  aoErrarImagem(event: Event): void {
    const img = event.target as HTMLImageElement;
    if (img.dataset['fallback']) return;
    img.dataset['fallback'] = 'true';
    img.src = this.imagemPadrao;
  }
}