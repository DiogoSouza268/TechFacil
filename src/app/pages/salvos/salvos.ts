import { DatePipe } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import { Auth } from '../../services/auth';
import { ComparacoesService } from '../../services/comparacoes.service';
import { Menu } from '../../componentes/menu/menu';
import { Celular } from '../home/home';
import {
  FacilitoService,
  ResultadoFacilito,
  type FiltroUsoFacilito,
} from '../../services/facilito.service';
import {
  ChangeDetectorRef,
  Component,
  inject,
  OnInit,
  OnDestroy,
  HostListener,
} from '@angular/core';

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
  tokenCompartilhamento?: string | null;
  vencedor?: VencedorSalvo | null;
  empatados?: VencedorSalvo[];
}

@Component({
  selector: 'app-salvos',
  standalone: true,
  imports: [DatePipe, RouterLink, Menu],
  templateUrl: './salvos.html',
  styleUrl: './salvos.css',
})
export class Salvos implements OnInit, OnDestroy {
  private readonly authService = inject(Auth);
  private readonly comparacoesService = inject(ComparacoesService);
  private readonly facilitoService = inject(FacilitoService);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly router = inject(Router);

  comparacoesSalvas: ComparacaoSalva[] = [];
  carregando = true;
  erroCarregamento = '';
  erroAcao = '';
  removendoId: number | null = null;
  confirmandoExclusaoId: number | null = null;

  readonly imagemPadrao = '/img/projeto/celular-padrao.svg';

  copiadoId: number | null = null;
  private timerCopiado: ReturnType<typeof setTimeout> | null = null;
  private timerErroAcao: ReturnType<typeof setTimeout> | null = null;
  private destruido = false;

  async ngOnInit(): Promise<void> {
    await this.carregarComparacoes();
  }

  ngOnDestroy(): void {
    this.destruido = true;
    this.limparErroAcao();
    if (this.timerCopiado) {
      clearTimeout(this.timerCopiado);
      this.timerCopiado = null;
    }
  }

  @HostListener('document:keydown.escape')
  aoPressionarEsc(): void {
    if (this.confirmandoExclusaoId !== null) {
      this.cancelarExclusao();
    }
  }

  async carregarComparacoes(): Promise<void> {
    this.carregando = true;
    this.erroCarregamento = '';
    this.limparErroAcao();

    try {
      const usuario = await this.authService.esperarSessao();
      if (this.destruido) return;

      if (!usuario) {
        this.router.navigate(['/login'], {
          queryParams: { aviso: 'necessario-login' },
        });
        return;
      }

      const dados = await this.comparacoesService.listar();
      if (this.destruido) return;

      this.comparacoesSalvas = (Array.isArray(dados) ? dados : [])
        .map((item) => ({
          ...item,
          celulares: Array.isArray(item.celulares) ? item.celulares : [],
          filtros: Array.isArray(item.filtros) ? item.filtros : [],
        }))
        .sort((a, b) => new Date(b.data).getTime() - new Date(a.data).getTime());
    } catch (erro: unknown) {
      if (this.destruido) return;
      console.error('Erro ao carregar comparações salvas:', erro);

      const status = (erro as { status?: number })?.status;
      this.erroCarregamento =
        status === 0
          ? 'Sem conexão com o servidor. Confira sua internet e tente novamente.'
          : 'Não foi possível carregar suas comparações salvas.';
      this.comparacoesSalvas = [];
    } finally {
      if (this.destruido) return;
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

  celularEstaEmpatado(item: ComparacaoSalva, celular: Celular): boolean {
    if (item.resultadoFacilito) {
      const posicao = this.obterPosicao(item, celular.id);
      if (posicao === null) return false;

      const classificacao = item.resultadoFacilito.classificacao ?? [];
      return classificacao.filter((resultado) => resultado.posicao === posicao).length > 1;
    }

    return item.empatados?.some((aparelho) => aparelho.nome === celular.nome) ?? false;
  }

  obterCelularesOrdenados(item: ComparacaoSalva): Celular[] {
    if (item.resultadoFacilito?.status !== 'concluida') {
      return item.celulares;
    }

    return [...item.celulares].sort((a, b) => {
      const posA = this.obterPosicao(item, a.id) ?? Number.MAX_SAFE_INTEGER;
      const posB = this.obterPosicao(item, b.id) ?? Number.MAX_SAFE_INTEGER;
      return posA - posB;
    });
  }

  private filtrosUsoAPartirDosRotulos(filtros?: string[]): FiltroUsoFacilito[] {
    // Ordem estável = ordem dos botões na Home, para a assinatura bater
    // com a que a Home gera para o mesmo conjunto de focos.
    const ordem: [string, FiltroUsoFacilito][] = [
      ['Para jogos', 'jogos'],
      ['Para fotos e vídeos', 'fotos'],
      ['Muito espaço para guardar', 'espaco'],
      ['Bateria que dura o dia todo', 'bateria'],
      ['Tela grande e fácil de ler', 'tela'],
      ['Quero todas as opções', 'todas'],
    ];

    if (!Array.isArray(filtros)) return [];

    const conjunto = ordem
      .filter(([rotulo]) => filtros.includes(rotulo))
      .map(([, valor]) => valor);

    // Salva antiga com "todas" junto de outra etiqueta: "todas" vence sozinha.
    return conjunto.includes('todas') ? ['todas'] : conjunto;
  }

  abrirNaHome(item: ComparacaoSalva): void {
    const concluida = item.resultadoFacilito?.status === 'concluida';
    const normalizar = (valor?: string): string => (valor ?? '').trim().toLowerCase();

    const filtrosUso = this.filtrosUsoAPartirDosRotulos(item.filtros);

    const aparelhos = item.celulares
      .map((c) => `${c.id}:${normalizar(c.specs?.armazenamento)}:${normalizar(c.specs?.ram)}`)
      .sort()
      .join('|');

    const parteFiltro =
      filtrosUso.length > 0 ? filtrosUso.join('+') : 'sem-filtro';
    const assinatura = `${aparelhos}|filtro:${parteFiltro}`;

    this.facilitoService.salvarEstado<Celular>({
      listaComparacao: structuredClone(item.celulares),
      resultadoFacilito: concluida ? structuredClone(item.resultadoFacilito!) : null,
      assinaturaUltimaComparacao: concluida ? assinatura : null,
      assinaturaUltimaSalva: assinatura,
      mensagemFacilitoAtual: concluida ? 'Já fiz minha análise, aproveite!' : '',
      filtrosUso,
    });

    this.router.navigate(['/home']);
  }

  private montarLinkComparacao(item: ComparacaoSalva): string {
    const params = new URLSearchParams();
    const celulares = this.obterCelularesOrdenados(item).slice(0, 3);

    for (const celular of celulares) {
      const arm = (celular.specs?.armazenamento ?? '').trim();
      const ram = (celular.specs?.ram ?? '').trim();
      params.append('c', `${celular.id}~${arm}~${ram}`);
    }

    return `${window.location.origin}/home?${params.toString()}`;
  }

async copiarLink(item: ComparacaoSalva): Promise<void> {
    // Limpa qualquer aviso de erro anterior, para não parecer que
    // este clique também falhou.
    this.limparErroAcao();

    try {
      // Com resultado do Facilito, o link leva a comparação completa:
      // celulares, focos e o veredito pronto. O código mora na linha
      // da comparação salva, então excluir a comparação mata o link.
      // Sem resultado, mantém o link antigo, só com os celulares.
      let link: string;

      if (item.resultadoFacilito?.status === 'concluida') {
        const token = await this.comparacoesService.gerarTokenCompartilhamento(item.id);
        if (this.destruido) return;
        item.tokenCompartilhamento = token;
        link = `${window.location.origin}/home?resultado=${token}`;
      } else {
        link = this.montarLinkComparacao(item);
      }

      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(link);
      } else {
        const campo = document.createElement('textarea');
        campo.value = link;
        campo.style.position = 'fixed';
        campo.style.opacity = '0';
        document.body.appendChild(campo);
        campo.select();
        document.execCommand('copy');
        document.body.removeChild(campo);
      }

      if (this.destruido) return;

      this.copiadoId = item.id;
      if (this.timerCopiado) clearTimeout(this.timerCopiado);
      this.timerCopiado = setTimeout(() => {
        if (this.destruido) return;
        this.copiadoId = null;
        this.timerCopiado = null;
        this.cdr.markForCheck();
      }, 2500);

      this.cdr.markForCheck();
    } catch (erro) {
      console.error('Erro ao copiar link:', erro);
      this.exibirErroAcao('Não foi possível copiar o link. Tente novamente.');
    }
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

  obterVersaoCelular(celular: Celular): string {
    const limpar = (valor?: string): string => {
      const texto = valor?.trim() ?? '';
      return /^(?:n[ãa]o informado|n\/a|-)$/i.test(texto) ? '' : texto;
    };

    const armazenamento = limpar(celular.specs?.armazenamento);
    const ram = limpar(celular.specs?.ram);
    const ramFormatada = ram ? (/\bram\b/i.test(ram) ? ram : `${ram} RAM`) : '';

    return [armazenamento, ramFormatada].filter(Boolean).join(' • ');
  }

  solicitarConfirmacaoExclusao(id: number): void {
    if (this.removendoId !== null) return;
    this.confirmandoExclusaoId = this.confirmandoExclusaoId === id ? null : id;
  }

  cancelarExclusao(): void {
    this.confirmandoExclusaoId = null;
  }

  async removerComparacao(id: number): Promise<void> {
    if (this.removendoId !== null) return;

    this.removendoId = id;
    this.confirmandoExclusaoId = null;
    this.limparErroAcao();

    try {
      await this.comparacoesService.remover(id);
      if (this.destruido) return;
      this.comparacoesSalvas = this.comparacoesSalvas.filter((comparacao) => comparacao.id !== id);
    } catch (erro: unknown) {
      if (this.destruido) return;
      console.error('Erro ao remover comparação:', erro);
      this.exibirErroAcao('Não foi possível remover a comparação. Tente novamente.');
    } finally {
      if (this.destruido) return;
      this.removendoId = null;
      this.cdr.markForCheck();
    }
  }

  limparErroAcao(): void {
    if (this.timerErroAcao) {
      clearTimeout(this.timerErroAcao);
      this.timerErroAcao = null;
    }
    this.erroAcao = '';
  }

  private exibirErroAcao(mensagem: string): void {
    this.limparErroAcao();
    this.erroAcao = mensagem;
    this.timerErroAcao = setTimeout(() => {
      this.erroAcao = '';
      this.timerErroAcao = null;
      this.cdr.markForCheck();
    }, 5000);
  }
}
