import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, timeout } from 'rxjs';
import { environment } from '../../environments/environment';

// Folga para cobrir o "acordar" do Render gratuito + limite de 45s do OpenRouter
const TIMEOUT_COMPARACAO_MS = 90000;

export type EspecificacaoFacilito =
  | 'ram'
  | 'armazenamento'
  | 'gpu'
  | 'tela'
  | 'bateria'
  | 'processador'
  | 'camera'
  | 'recursosExtras';

export type OrigemEspecificacaoFacilito = 'catalogo' | 'usuario';

// Filtros de uso escolhidos nos botões da Home ("Para jogos", "Para fotos
// e vídeos" etc.). Pode marcar mais de um; "todas" ("Quero todas as
// opções") é exclusiva e vai sozinha na lista. Lista vazia/ausente =
// análise equilibrada, como antes.
export type FiltroUsoFacilito =
  | 'jogos'
  | 'fotos'
  | 'espaco'
  | 'bateria'
  | 'tela'
  | 'todas';

export interface DadoEspecificacaoFacilito {
  valor: string;
  fonte: OrigemEspecificacaoFacilito;
}

export interface CelularFacilito {
  id: number;
  especificacoes: Record<EspecificacaoFacilito, DadoEspecificacaoFacilito>;
}

export interface PedidoFacilito {
  celulares: CelularFacilito[];
  filtrosUso?: FiltroUsoFacilito[];
}

export interface PosicaoFacilito {
  celularId: number;
  posicao: 1 | 2 | 3;
  justificativa: string;
}

export interface FonteFacilito {
  titulo: string;
  url: string;
}

export interface ResultadoFacilito {
  status: 'concluida';
  resumo: string;
  classificacao: PosicaoFacilito[];
  observacoes: string[];
  fontes: FonteFacilito[];
}

export interface EstadoComparacaoHome<TCelular = unknown> {
  listaComparacao: TCelular[];
  resultadoFacilito: ResultadoFacilito | null;
  assinaturaUltimaComparacao: string | null;
  assinaturaUltimaSalva?: string | null;
  mensagemFacilitoAtual: string;
  filtrosUso?: FiltroUsoFacilito[];
}

@Injectable({ providedIn: 'root' })
export class FacilitoService {
  private readonly http = inject(HttpClient);
  private readonly url = `${environment.apiUrl.replace(/\/+$/, '')}/facilito/comparar`;

  private estadoAtual: EstadoComparacaoHome | null = null;

  comparar(pedido: PedidoFacilito): Observable<ResultadoFacilito> {
    return this.http
      .post<ResultadoFacilito>(this.url, pedido)
      .pipe(timeout(TIMEOUT_COMPARACAO_MS));
  }

  salvarEstado<TCelular>(estado: EstadoComparacaoHome<TCelular>): void {
    this.estadoAtual = structuredClone(estado);
  }

  obterEstado<TCelular>(): EstadoComparacaoHome<TCelular> | null {
    return this.estadoAtual
      ? structuredClone(this.estadoAtual as EstadoComparacaoHome<TCelular>)
      : null;
  }

  limparEstado(): void {
    this.estadoAtual = null;
  }
}
