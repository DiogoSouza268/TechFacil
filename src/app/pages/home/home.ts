import { Component, inject, OnInit, OnDestroy, HostListener, isDevMode } from '@angular/core';
import { RouterLink, ActivatedRoute, Router } from '@angular/router';
import { Menu } from '../../componentes/menu/menu';
import { FormsModule } from '@angular/forms';
import { CarouselSlide, Carrosel } from '../../componentes/carrosel/carrosel';
import { Auth } from '../../services/auth';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';
import {
  FacilitoService,
  type PedidoFacilito,
  type ResultadoFacilito,
  type EspecificacaoFacilito,
  type OrigemEspecificacaoFacilito,
  type DadoEspecificacaoFacilito,
} from '../../services/facilito.service';
import {
  FacilitoMascote,
  type ReacaoFacilito,
} from '../../componentes/facilito-mascote/facilito-mascote';
import { ComparacoesService } from '../../services/comparacoes.service';

export interface Specs {
  armazenamento: string;
  ram: string;
  bateria: string;
  processador: string;
  gpu: string;
  tela: string;
  camera: string;
  imagem?: string;
  faixaPreco: string;
  recursosExtras: string;
}

export interface DetalheTecnico {
  rotulo: string;
  valor: string;
}

export interface DetalhesTecnicos {
  tela?: DetalheTecnico[];
  camera?: DetalheTecnico[];
  processador?: DetalheTecnico[];
  bateria?: DetalheTecnico[];
  recursosExtras?: DetalheTecnico[];
  faixaPreco?: string;
}

interface LinkLojaPesquisa {
  nome: string;
  url: string;
}

interface MensagemFacilito {
  texto: string;
  reacao: ReacaoFacilito;
}

interface SpecDetalhe {
  nome: string;
  explicacao: string;
}

interface TermoDicionario {
  titulo: string;
  resumo: string;
  specs: SpecDetalhe[];
}

export interface VersaoCelular {
  armazenamento: string;
  ram: string;
}

type SecaoTecnicaLista = 'bateria' | 'tela' | 'camera' | 'recursosExtras';

interface ConfigSecaoTecnica {
  chave: SecaoTecnicaLista;
  titulo: string;
  dicionarioKey: string;
  ariaLabel: string;
}

export interface Celular {
  id: number;
  nome: string;
  imagem: string;
  versoes?: VersaoCelular[];
  processador?: DetalheTecnico[];
  gpu?: string;
  tela?: DetalheTecnico[];
  bateria?: DetalheTecnico[];
  camera?: DetalheTecnico[];
  recursosExtras?: DetalheTecnico[];
  faixaPreco?: string;
  precoLoja?: number | null;
  specs: Specs;
  detalhesTecnicos?: DetalhesTecnicos;
  origemEspecificacoes?: Record<CampoEspecificacao, OrigemEspecificacaoFacilito>;
}

export interface SugestaoCelular {
  id: number;
  nome: string;
  imagem?: string;
}

type CampoEspecificacao = EspecificacaoFacilito;

@Component({
  selector: 'app-home',
  standalone: true,
  imports: [RouterLink, Menu, Carrosel, FormsModule, FacilitoMascote],
  templateUrl: './home.html',
  styleUrl: './home.css',
})
export class Home implements OnInit, OnDestroy {
  authService = inject(Auth);
  private facilitoService = inject(FacilitoService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);

  exibirAvisoModal = false;

  listaComparacao: Celular[] = [];

  private comparacoesService = inject(ComparacoesService);
  salvandoComparacao = false;

  termoBusca = '';
  celularSelecionado: Celular | null = null;
  mensagemBusca = '';
  tipoAvisoBusca: 'info' | 'erro' = 'info';
  private timerBusca: ReturnType<typeof setTimeout> | null = null;

  mensagemSalvar = '';
  tipoMensagemSalvar: 'sucesso' | 'erro' | '' = '';
  private timerSalvar: ReturnType<typeof setTimeout> | null = null;

  sugestoesBusca: SugestaoCelular[] = [];
  carregandoDetalhes = false;

  catalogoLeve: SugestaoCelular[] = [];
  carregandoCatalogo = false;
  mostrarSugestoes = false;

  private static cacheCatalogoLeve: SugestaoCelular[] | null = null;
  erroCatalogo = false;
  indiceSugestaoAtiva = -1;

  private readonly linksLojasCache = new Map<string, LinkLojaPesquisa[]>();

  private readonly camposEspecificacao: CampoEspecificacao[] = [
    'ram',
    'armazenamento',
    'gpu',
    'tela',
    'bateria',
    'processador',
    'camera',
    'faixaPreco',
    'recursosExtras',
  ];

  readonly secoesTecnicas: ConfigSecaoTecnica[] = [
    {
      chave: 'bateria',
      titulo: 'Bateria',
      dicionarioKey: 'bateria',
      ariaLabel: 'Entenda a bateria',
    },
    { chave: 'tela', titulo: 'Tela', dicionarioKey: 'tela', ariaLabel: 'Entenda a tela' },
    {
      chave: 'camera',
      titulo: 'Câmeras',
      dicionarioKey: 'camera',
      ariaLabel: 'Entenda as câmeras',
    },
    {
      chave: 'recursosExtras',
      titulo: 'Recursos Extras',
      dicionarioKey: 'recursosExtras',
      ariaLabel: 'Entenda os recursos extras',
    },
  ];

  @HostListener('document:click', ['$event'])
  aoClicarFora(event: MouseEvent): void {
    const alvo = event.target as HTMLElement | null;
    if (!alvo?.closest('.search-bar')) {
      this.mostrarSugestoes = false;
      this.indiceSugestaoAtiva = -1;
    }
  }

  @HostListener('document:keydown.escape')
  aoPressionarEsc(): void {
    this.mostrarSugestoes = false;
    this.indiceSugestaoAtiva = -1;
    if (this.termoExibido) this.fecharDicionario();
    if (this.exibirAvisoModal) this.fecharModal();
  }

  private abortDetalhes: AbortController | null = null;

  resultadoFacilito: ResultadoFacilito | null = null;

  facilitoCarregando = false;
  facilitoFalando = false;
  erroFacilito = '';
  mensagemFacilitoAtual = '';

  private intervaloDigitacao: ReturnType<typeof setInterval> | null = null;
  private timeoutProximaFala: ReturnType<typeof setTimeout> | null = null;
  private indiceMensagemFacilito = 0;

  private versaoComparacao = 0;

  private assinaturaUltimaComparacao: string | null = null;
  private assinaturasSalvas = new Set<string>();
  

  reacaoFacilitoAtual: ReacaoFacilito = 'nenhuma';

  private filaMensagensFacilito: MensagemFacilito[] = [];

  private readonly mensagensAberturaFacilito: MensagemFacilito[] = [
    { texto: 'Gostei da escolha dos celulares!', reacao: 'aceno' },
    {
      texto: 'Enquanto avalio seus aparelhos, te conto algumas dicas e curiosidades!',
      reacao: 'divertido',
    },
  ];

  private readonly curiosidadesFacilito: MensagemFacilito[] = [
    {
      texto: 'Celular molhado? Nunca coloque no arroz! Não seca e pode estragar o aparelho.',
      reacao: 'alerta',
    },
    {
      texto: 'Configure a tela para apagar após 15 ou 30 segundos de inatividade.',
      reacao: 'dica',
    },
    {
      texto:
        'Dormir com o celular carregando não faz ele explodir. Quando chega em 100%, ele mesmo para de puxar energia.',
      reacao: 'curioso',
    },
    {
      texto: 'Se a memória encher, o celular fica lento e cansado. Sempre deixe um espaço livre!',
      reacao: 'dica',
    },
    {
      texto:
        'Memória cheia deixa o celular lento. Deixe sempre um espacinho livre para ele respirar!',
      reacao: 'curioso',
    },
    {
      texto:
        'Carregador pirata é igual comida estragada: uma hora dá dor de barriga no seu aparelho!',
      reacao: 'alerta',
    },
    {
      texto: 'Deixar o brilho no máximo o dia inteiro acaba com a bateria rapidinho!',
      reacao: 'dica',
    },
    {
      texto: 'Não deixe a bateria chegar a 0%: plugar nos 20% aumenta a vida útil dela!',
      reacao: 'dica',
    },
    {
      texto:
        'Ganhou um prêmio sem participar de nada? Desconfie na hora e não clique em links estranhos!',
      reacao: 'alerta',
    },
    {
      texto:
        'Nada de senha "123456" ou data de aniversário. Capriche na criatividade para se proteger!',
      reacao: 'alerta',
    },
    {
      texto: 'Deixar o celular vibrando gasta mais bateria do que um toque baixinho. Fica a dica!',
      reacao: 'dica',
    },
    {
      texto:
        'Vai curtir o mar ou a piscina? Deixe o celular guardado longe da água salgada e da areia!',
      reacao: 'alerta',
    },
    {
      texto:
        'Deixar o celular carregando no sofá ou na cama esquenta o aparelho e danifica a bateria.',
      reacao: 'alerta',
    },
    {
      texto:
        'Esqueça aplicativos que prometem limpar memória ou esfriar o aparelho: quase todos só mostram anúncios!',
      reacao: 'curioso',
    },
  ];

  private embaralharMensagens<T>(lista: T[]): T[] {
    const copia = [...lista];
    for (let i = copia.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copia[i], copia[j]] = [copia[j], copia[i]];
    }
    return copia;
  }

  private iniciarMensagensFacilito(): void {
    this.pararMensagensFacilito();
    this.filaMensagensFacilito = [
      ...this.mensagensAberturaFacilito,
      ...this.embaralharMensagens(this.curiosidadesFacilito),
    ];
    this.indiceMensagemFacilito = 0;
    this.reproduzirProximaMensagemCarregamento();
  }

  private reproduzirProximaMensagemCarregamento(): void {
    if (!this.facilitoCarregando || this.filaMensagensFacilito.length === 0) {
      return;
    }

    const item = this.filaMensagensFacilito[this.indiceMensagemFacilito];
    this.reacaoFacilitoAtual = item.reacao;

    this.digitarFalaFacilito(item.texto, () => {
      if (!this.facilitoCarregando) {
        return;
      }

      this.timeoutProximaFala = setTimeout(() => {
        this.indiceMensagemFacilito++;

        if (this.indiceMensagemFacilito >= this.filaMensagensFacilito.length) {
          this.filaMensagensFacilito = this.embaralharMensagens(this.curiosidadesFacilito);
          this.indiceMensagemFacilito = 0;
        }

        this.reproduzirProximaMensagemCarregamento();
      }, 2200);
    });
  }

  dicionarioTermos: Record<string, TermoDicionario> = {
    ram: {
      titulo: 'Memória RAM',
      resumo: 'Guarda os aplicativos abertos no momento para você alternar entre eles sem travar.',
      specs: [
        {
          nome: 'Capacidade (GB)',
          explicacao:
            'Quanto maior (6 GB, 8 GB, 12 GB), mais apps ficam abertos ao mesmo tempo sem recarregar.',
        },
        {
          nome: 'Tipo (LPDDR4X / LPDDR5)',
          explicacao: 'Gerações mais novas são mais rápidas e consomem menos bateria.',
        },
      ],
    },
    armazenamento: {
      titulo: 'Armazenamento',
      resumo: 'Espaço interno onde ficam salvos o sistema, aplicativos, fotos e vídeos.',
      specs: [
        {
          nome: 'Capacidade (GB / TB)',
          explicacao:
            'Define quanto conteúdo cabe no aparelho (128 GB atende o básico; 256 GB ou mais dá folga).',
        },
        {
          nome: 'Tecnologia (UFS)',
          explicacao:
            'Mede a velocidade de leitura e gravação. Versões maiores (UFS 3.1, 4.0) abrem apps e salvam arquivos mais rápido.',
        },
      ],
    },
    processador: {
      titulo: 'Processador (CPU)',
      resumo:
        'É o cérebro do celular, responsável pela velocidade geral e pela economia de energia.',
      specs: [
        {
          nome: 'Modelo (Chipset)',
          explicacao:
            'Linhas como Snapdragon, Dimensity e Apple A indicam o nível de desempenho e recursos extras do aparelho.',
        },
        {
          nome: 'Velocidade (GHz)',
          explicacao:
            'Indica o ritmo de trabalho dos núcleos. Números maiores ajudam em tarefas pesadas, mas a geração do chip conta mais.',
        },
        {
          nome: 'Núcleos (Cores)',
          explicacao:
            'Dividem as tarefas simultâneas, equilibrando potência quando você exige muito e economia no uso leve.',
        },
      ],
    },
    gpu: {
      titulo: 'Placa de Vídeo (GPU)',
      resumo: 'Parte do chip dedicada aos gráficos, animações do sistema e jogos.',
      specs: [
        {
          nome: 'Desempenho gráfico',
          explicacao:
            'Determina se jogos pesados rodam com boa qualidade visual e sem quedas bruscas de quadros (FPS).',
        },
        {
          nome: 'Edição e vídeo',
          explicacao:
            'Acelera a renderização de vídeos, filtros e efeitos visuais em aplicativos de edição.',
        },
      ],
    },
    tela: {
      titulo: 'Tela',
      resumo: 'Define a nitidez, as cores e a fluidez de tudo o que aparece no aparelho.',
      specs: [
        {
          nome: 'Painel (AMOLED / IPS)',
          explicacao:
            'AMOLED entrega preto real e cores mais vivas; IPS costuma ser mais econômico e fiel em tons claros.',
        },
        {
          nome: 'Taxa de atualização (Hz)',
          explicacao:
            'Quantas vezes a imagem atualiza por segundo. 90 Hz ou 120 Hz deixam a rolagem bem mais suave que 60 Hz.',
        },
        {
          nome: 'Brilho (nits)',
          explicacao:
            'Quanto maior o valor em nits, mais fácil enxergar a tela sob luz forte do sol.',
        },
        {
          nome: 'Resolução (HD+ / FHD+)',
          explicacao:
            'Indica a quantidade de pixels. Quanto maior, mais nítidos ficam textos e detalhes.',
        },
        {
          nome: 'Proteção (Gorilla Glass)',
          explicacao:
            'Camada de vidro reforçado que reduz o risco de riscos e trincas em quedas leves.',
        },
      ],
    },
    bateria: {
      titulo: 'Bateria',
      resumo: 'Mostra a autonomia longe da tomada e a velocidade de recarga.',
      specs: [
        {
          nome: 'Capacidade (mAh)',
          explicacao:
            'Reserva total de energia. Aparelhos a partir de 5.000 mAh costumam aguentar um dia inteiro com tranquilidade.',
        },
        {
          nome: 'Carregamento (W)',
          explicacao:
            'Potência em watts. Quanto maior (33 W, 67 W, 120 W), menos tempo o celular leva para chegar a 100%.',
        },
      ],
    },
    camera: {
      titulo: 'Câmeras',
      resumo: 'Conjunto de lentes responsável pela qualidade das fotos e vídeos.',
      specs: [
        {
          nome: 'Megapixels (MP)',
          explicacao:
            'Define o tamanho e o nível de detalhe da imagem, mas sozinho não garante uma foto boa.',
        },
        {
          nome: 'Estabilização Óptica (OIS)',
          explicacao:
            'Compensa tremores da mão, gerando vídeos mais estáveis e fotos noturnas menos borradas.',
        },
        {
          nome: 'Abertura (f/)',
          explicacao:
            'Quanto menor o número (ex.: f/1.8 entra mais luz que f/2.2), melhor o resultado em ambientes escuros.',
        },
        {
          nome: 'Lentes extras',
          explicacao:
            'Ultrawide amplia o campo de visão; Telefoto aproxima objetos distantes sem perder tanta qualidade.',
        },
      ],
    },
    recursosExtras: {
      titulo: 'Recursos Extras',
      resumo:
        'Funcionalidades adicionais que melhoram a praticidade, conectividade e durabilidade no dia a dia.',
      specs: [
        {
          nome: 'Conectividade (5G / NFC)',
          explicacao:
            '5G oferece internet móvel mais rápida; NFC permite pagamentos por aproximação.',
        },
        {
          nome: 'Proteção (IP67 / IP68)',
          explicacao: 'Indica o nível de resistência contra poeira e contato com água.',
        },
        {
          nome: 'Áudio e sensores',
          explicacao:
            'Inclui itens como som estéreo, leitor de digitais na tela e entrada para fone ou cartão microSD.',
        },
      ],
    },
  };

  termoExibido: TermoDicionario | null = null;

  homeCarosel: CarouselSlide[] = [
    {
      image: '/img/projeto/comparacao.webp',
      title: 'O Facilito te ajuda a escolher o melhor ideal',
    },
    {
      image: '/img/projeto/dicas.webp',
      title: 'O facilito te da conselhos sobre o uso de celulares',
    },
    {
      image: '/img/projeto/dicionario.webp',
      title: 'Venha entender sobre o que cada peça faz',
    },
    {
      image: '/img/projeto/ondeComprar.webp',
      title: 'Te ajudamos a encontrar o celular para compra',
    },
  ];
  /*
O facilito compara os celulares
Te amostramos links de onde comprar o celular ideal
Você pode salvar as suas comparações e compartilha-las com outras pessoas
Te explicamos o que cada parte fisica do celular faz
O facilito te fala curiosidades sobre celulares
*/

  opcoesArmazenamento(celular: Celular): string[] {
    return [
      ...new Set((celular.versoes ?? []).map((versao) => versao.armazenamento).filter(Boolean)),
    ];
  }

  opcoesRam(celular: Celular): string[] {
    return [...new Set((celular.versoes ?? []).map((versao) => versao.ram).filter(Boolean))];
  }

  private aplicarVersaoCelular(celular: Celular, versao: VersaoCelular): void {
    if (celular.specs.armazenamento !== versao.armazenamento) {
      this.atualizarSpec(celular, 'armazenamento', versao.armazenamento);
    }

    if (celular.specs.ram !== versao.ram) {
      this.atualizarSpec(celular, 'ram', versao.ram);
    }
  }

  selecionarArmazenamento(celular: Celular, armazenamento: string): void {
    const versoes = celular.versoes ?? [];

    const versao =
      versoes.find(
        (item) => item.armazenamento === armazenamento && item.ram === celular.specs.ram,
      ) ?? versoes.find((item) => item.armazenamento === armazenamento);

    if (!versao) return;

    this.aplicarVersaoCelular(celular, versao);
  }

  selecionarRam(celular: Celular, ram: string): void {
    const versoes = celular.versoes ?? [];

    const versao =
      versoes.find(
        (item) => item.ram === ram && item.armazenamento === celular.specs.armazenamento,
      ) ?? versoes.find((item) => item.ram === ram);

    if (!versao) return;

    this.aplicarVersaoCelular(celular, versao);
  }

  private incluirVersaoInicial(celular: Celular): VersaoCelular[] {
    const versoes = (celular.versoes ?? [])
      .map((versao) => ({
        armazenamento: versao?.armazenamento?.trim() ?? '',
        ram: versao?.ram?.trim() ?? '',
      }))
      .filter((versao) => versao.armazenamento.length > 0 || versao.ram.length > 0);

    const armazenamento = celular.specs?.armazenamento?.trim() ?? '';
    const ram = celular.specs?.ram?.trim() ?? '';

    if (!armazenamento || !ram) {
      return versoes;
    }

    const jaExiste = versoes.some(
      (versao) => versao.armazenamento === armazenamento && versao.ram === ram,
    );

    if (!jaExiste) {
      versoes.unshift({ armazenamento, ram });
    }

    return versoes;
  }

  readonly imagemPadrao = '/img/projeto/celular-padrao.svg';

  obterDetalhesSecao(celular: Celular, secao: 'processador' | SecaoTecnicaLista): DetalheTecnico[] {
    const listaDireta = celular[secao];
    const lista = listaDireta?.length ? listaDireta : (celular.detalhesTecnicos?.[secao] ?? []);

    if (
      secao === 'processador' &&
      lista.some((item) => item?.rotulo?.trim().toLowerCase() === 'gpu')
    ) {
      return lista.filter((item) => item?.rotulo?.trim().toLowerCase() !== 'gpu');
    }
    return lista;
  }

  obterGpu(celular: Celular): string {
    return celular.gpu?.trim() || celular.specs?.gpu?.trim() || 'Não informado';
  }

  obterFaixaPreco(celular: Celular): string {
    return (
      celular.faixaPreco?.trim() ||
      celular.specs?.faixaPreco?.trim() ||
      celular.detalhesTecnicos?.faixaPreco?.trim() ||
      'Não informado'
    );
  }

  aoErrarImagem(event: Event): void {
    const img = event.target as HTMLImageElement;
    if (img.dataset['fallback']) return;
    img.dataset['fallback'] = 'true';
    img.src = this.imagemPadrao;
  }

  get apelidoUsuario(): string | null {
    return this.authService.getUsuario()?.nome?.trim() || null;
  }

  get quantidadeCelularesValida(): boolean {
    return this.listaComparacao.length >= 2 && this.listaComparacao.length <= 3;
  }

  get comparacaoJaAnalisada(): boolean {
    return (
      this.assinaturaUltimaComparacao !== null &&
      this.assinaturaUltimaComparacao === this.obterAssinaturaComparacao()
    );
  }

  get podeSolicitarComparacaoFacilito(): boolean {
    return (
      !this.facilitoCarregando && this.quantidadeCelularesValida && !this.comparacaoJaAnalisada
    );
  }

  get comparacaoJaSalva(): boolean {
    return (
      this.listaComparacao.length >= 2 &&
      this.assinaturasSalvas.has(this.obterAssinaturaComparacao())
    );
  }

  private gerarAssinatura(celulares: Celular[]): string {
    const normalizar = (valor?: string): string => (valor ?? '').trim().toLowerCase();

    return celulares
      .map(
        (celular) =>
          `${celular.id}:${normalizar(celular.specs?.armazenamento)}:${normalizar(celular.specs?.ram)}`,
      )
      .sort()
      .join('|');
  }

  private obterAssinaturaComparacao(): string {
    return this.gerarAssinatura(this.listaComparacao);
  }

  invalidarResultadoFacilito(): void {
    this.pararMensagensFacilito();
    this.versaoComparacao++;
    this.resultadoFacilito = null;
    this.assinaturaUltimaComparacao = null;
    this.erroFacilito = '';
    this.facilitoCarregando = false;
  }

  private digitarFalaFacilito(texto: string, aoTerminar?: () => void): void {
    this.pararDigitacao();

    this.mensagemFacilitoAtual = '';
    this.facilitoFalando = true;

    const caracteres = Array.from(texto);
    let indice = 0;

    this.intervaloDigitacao = setInterval(() => {
      if (indice < caracteres.length) {
        this.mensagemFacilitoAtual += caracteres[indice];
        indice++;
      } else {
        this.pararDigitacao();
        aoTerminar?.();
      }
    }, 35);
  }

  private pararDigitacao(): void {
    if (this.intervaloDigitacao !== null) {
      clearInterval(this.intervaloDigitacao);
      this.intervaloDigitacao = null;
    }
    this.facilitoFalando = false;
  }

  private pararRotacaoMensagens(): void {
    if (this.timeoutProximaFala !== null) {
      clearTimeout(this.timeoutProximaFala);
      this.timeoutProximaFala = null;
    }
  }

  private pararMensagensFacilito(limparTexto = true): void {
    this.pararDigitacao();
    this.pararRotacaoMensagens();

    if (limparTexto) {
      this.mensagemFacilitoAtual = '';
      this.reacaoFacilitoAtual = 'nenhuma';
    }

    this.indiceMensagemFacilito = 0;
  }

  ngOnDestroy(): void {
    this.versaoComparacao++;
    this.pararMensagensFacilito(false);
    if (this.timerBusca) clearTimeout(this.timerBusca);
    if (this.timerSalvar) clearTimeout(this.timerSalvar);
    this.abortDetalhes?.abort();

    this.facilitoService.salvarEstado<Celular>({
      listaComparacao: this.listaComparacao,
      resultadoFacilito: this.resultadoFacilito,
      assinaturaUltimaComparacao: this.assinaturaUltimaComparacao,
      assinaturaUltimaSalva: this.comparacaoJaSalva ? this.obterAssinaturaComparacao() : null,
      mensagemFacilitoAtual:
        this.resultadoFacilito?.status === 'concluida' ? 'Já fiz minha análise, aproveite!' : '',
    });
  }

ngOnInit(): void {
    const compartilhados = this.route.snapshot.queryParamMap.getAll('c');

    if (compartilhados.length > 0) {
      this.carregarComparacaoCompartilhada(compartilhados);
    } else {
      const estado = this.facilitoService.obterEstado<Celular>();
      if (estado) {
        this.listaComparacao = estado.listaComparacao.map((celular) => this.prepararCelular(celular));
        this.resultadoFacilito = estado.resultadoFacilito;
        this.assinaturaUltimaComparacao = estado.assinaturaUltimaComparacao;
        if (estado.assinaturaUltimaSalva) {
          this.assinaturasSalvas.add(estado.assinaturaUltimaSalva);
        }
        this.mensagemFacilitoAtual = estado.mensagemFacilitoAtual;
        this.reacaoFacilitoAtual =
          estado.resultadoFacilito?.status === 'concluida' ? 'aceno' : 'nenhuma';
      }
    }

    this.carregarCatalogoLeve();
    this.carregarAssinaturasSalvas();
  }

  private async carregarComparacaoCompartilhada(itensParam: string[]): Promise<void> {
    const normalizar = (valor?: string): string => (valor ?? '').trim().toLowerCase();
    const pedidos: { id: number; armazenamento: string; ram: string }[] = [];
    const idsVistos = new Set<number>();

    for (const item of itensParam) {
      const [idTexto, armazenamento = '', ram = ''] = item.split('~');
      const id = Number(idTexto);

      if (!Number.isInteger(id) || id <= 0 || idsVistos.has(id)) continue;

      idsVistos.add(id);
      pedidos.push({
        id,
        armazenamento: armazenamento.trim(),
        ram: ram.trim(),
      });

      if (pedidos.length === 3) break;
    }

    if (pedidos.length === 0) {
      return;
    }

    const versaoInicial = this.versaoComparacao;
    this.tipoAvisoBusca = 'info';
    this.mensagemBusca = 'Carregando comparação compartilhada...';

    const resultados = await Promise.all(
      pedidos.map(async (pedido) => {
        try {
          const resposta = await fetch(`${environment.apiUrl}/celulares/${pedido.id}`);
          if (!resposta.ok) return null;

          const completo: Celular = await resposta.json();
          const preparado = this.prepararCelular(completo);

          if (pedido.armazenamento || pedido.ram) {
            const versoes = preparado.versoes ?? [];
            const versaoExata = versoes.find(
              (v) =>
                (!pedido.armazenamento ||
                  normalizar(v.armazenamento) === normalizar(pedido.armazenamento)) &&
                (!pedido.ram || normalizar(v.ram) === normalizar(pedido.ram)),
            );

            if (versaoExata) {
              preparado.specs.armazenamento = versaoExata.armazenamento;
              preparado.specs.ram = versaoExata.ram;
            } else {
              if (pedido.armazenamento) preparado.specs.armazenamento = pedido.armazenamento;
              if (pedido.ram) preparado.specs.ram = pedido.ram;
              preparado.versoes = this.incluirVersaoInicial(preparado);
            }
          }

          return preparado;
        } catch {
          return null;
        }
      }),
    );

    if (versaoInicial !== this.versaoComparacao) {
      return;
    }

    const carregados = resultados.filter((celular): celular is Celular => celular !== null);

    if (carregados.length > 0) {
      this.listaComparacao = carregados;
      this.invalidarResultadoFacilito();
      this.exibirAvisoBusca(
        'Comparação compartilhada carregada! Clique em Analisar com Facilito.AI para ver o veredito.',
        'info',
      );
    } else {
      this.exibirAvisoBusca('Não foi possível carregar os celulares deste link.', 'erro');
    }

    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: {},
      replaceUrl: true,
    });
  }

  private async carregarAssinaturasSalvas(): Promise<void> {
    try {
      const usuario = await this.authService.esperarSessao();
      if (!usuario) {
        this.assinaturasSalvas.clear();
        return;
      }

      const salvas = await this.comparacoesService.listar();
      const lista = Array.isArray(salvas) ? salvas : [];

      this.assinaturasSalvas = new Set(
        lista
          .filter((item) => Array.isArray(item.celulares) && item.celulares.length >= 2)
          .map((item) => this.gerarAssinatura(item.celulares)),
      );
    } catch (erro) {
      console.error('Erro ao sincronizar comparações salvas:', erro);
    }
  }

  private async carregarCatalogoLeve(): Promise<void> {
    if (Home.cacheCatalogoLeve) {
      this.catalogoLeve = Home.cacheCatalogoLeve;
      this.erroCatalogo = false;
      return;
    }

    if (this.carregandoCatalogo) {
      return;
    }

    this.carregandoCatalogo = true;
    this.erroCatalogo = false;

    try {
      const resposta = await fetch(`${environment.apiUrl}/celulares?resumo=1`);
      if (!resposta.ok) throw new Error(`HTTP ${resposta.status}`);

      const dados = await resposta.json();
      this.catalogoLeve = Array.isArray(dados) ? dados : [];

      if (this.catalogoLeve.length > 0) {
        Home.cacheCatalogoLeve = this.catalogoLeve;
      }

      if (this.termoBusca.trim().length > 0 && !this.celularSelecionado) {
        this.filtrarCatalogoLocal(this.termoBusca.trim());
      }
    } catch (erro) {
      console.error('Erro ao pré-carregar catálogo:', erro);
      this.erroCatalogo = true;
    } finally {
      this.carregandoCatalogo = false;
    }
  }

  private prepararCelular(celular: Celular): Celular {
    const processador = this.obterDetalhesSecao(celular, 'processador');
    const bateria = this.obterDetalhesSecao(celular, 'bateria');
    const tela = this.obterDetalhesSecao(celular, 'tela');
    const camera = this.obterDetalhesSecao(celular, 'camera');
    const recursosExtras = this.obterDetalhesSecao(celular, 'recursosExtras');
    const gpu = this.obterGpu(celular);
    const faixaPreco = this.obterFaixaPreco(celular);

    const preparado: Celular = {
      ...celular,
      versoes: this.incluirVersaoInicial(celular),
      processador,
      gpu,
      tela,
      bateria,
      camera,
      recursosExtras,
      faixaPreco,
      specs: {
        armazenamento: celular.specs?.armazenamento ?? '',
        ram: celular.specs?.ram ?? '',
        bateria: celular.specs?.bateria ?? '',
        processador: celular.specs?.processador ?? '',
        gpu: celular.specs?.gpu || gpu,
        tela: celular.specs?.tela ?? '',
        camera: celular.specs?.camera ?? '',
        faixaPreco: celular.specs?.faixaPreco || faixaPreco,
        recursosExtras: celular.specs?.recursosExtras ?? '',
        imagem: celular.specs?.imagem,
      },
    };

    const origens = {} as Record<CampoEspecificacao, OrigemEspecificacaoFacilito>;

    for (const campo of this.camposEspecificacao) {
      origens[campo] = celular.origemEspecificacoes?.[campo] ?? 'catalogo';
    }

    preparado.origemEspecificacoes = origens;

    return preparado;
  }

  montarLinksLojas(celular: Celular): LinkLojaPesquisa[] {
    const chaveCache = `${celular.id}:${celular.specs?.armazenamento ?? ''}:${celular.specs?.ram ?? ''}`;
    const emCache = this.linksLojasCache.get(chaveCache);
    if (emCache) {
      return emCache;
    }

    const limparCampo = (valor?: string): string => {
      const texto = valor?.trim() ?? '';
      return /^(?:n[ãa]o informado|n\/a|-)$/i.test(texto) ? '' : texto;
    };

    const nome = limparCampo(celular.nome);
    const armazenamento = limparCampo(celular.specs?.armazenamento);
    const ramOriginal = limparCampo(celular.specs?.ram);

    const ram = ramOriginal
      ? /\bram\b/i.test(ramOriginal)
        ? ramOriginal
        : `${ramOriginal} RAM`
      : '';

    const termoPesquisa = [nome, armazenamento, ram]
      .filter((valor) => valor.length > 0)
      .join(' ')
      .trim();

    if (!termoPesquisa) {
      return [];
    }

    const pesquisaCodificada = encodeURIComponent(termoPesquisa);
    const pesquisaSlug = this.normalizarTexto(termoPesquisa)
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');

    const links: LinkLojaPesquisa[] = [
      {
        nome: 'Mercado Livre',
        url: `https://lista.mercadolivre.com.br/${pesquisaSlug}`,
      },
      {
        nome: 'Shopee',
        url: `https://shopee.com.br/search?keyword=${pesquisaCodificada}`,
      },
      {
        nome: 'Amazon',
        url: `https://www.amazon.com.br/s?k=${pesquisaCodificada}`,
      },
      {
        nome: 'Magazine Luiza',
        url: `https://www.magazineluiza.com.br/busca/${pesquisaCodificada.replace(/%20/g, '+')}/`,
      },
    ];

    this.linksLojasCache.set(chaveCache, links);
    return links;
  }

  private limparAvisoBusca(): void {
    if (this.timerBusca) {
      clearTimeout(this.timerBusca);
      this.timerBusca = null;
    }

    this.mensagemBusca = '';
    this.tipoAvisoBusca = 'info';
  }

  private exibirAvisoBusca(texto: string, tipo: 'info' | 'erro' = 'erro'): void {
    this.mensagemBusca = texto;
    this.tipoAvisoBusca = tipo;

    if (this.timerBusca) {
      clearTimeout(this.timerBusca);
    }

    this.timerBusca = setTimeout(() => {
      this.mensagemBusca = '';
      this.tipoAvisoBusca = 'info';
      this.timerBusca = null;
    }, 4000);
  }

  private exibirMensagemSalvar(texto: string, tipo: 'sucesso' | 'erro'): void {
    this.mensagemSalvar = texto;
    this.tipoMensagemSalvar = tipo;

    if (this.timerSalvar) {
      clearTimeout(this.timerSalvar);
    }

    this.timerSalvar = setTimeout(() => {
      this.mensagemSalvar = '';
      this.tipoMensagemSalvar = '';
      this.timerSalvar = null;
    }, 4000);
  }

  private normalizarTexto(texto: string): string {
    return texto
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase();
  }

  private filtrarCatalogoLocal(termo: string): void {
    const palavras = this.normalizarTexto(termo).split(/\s+/).filter(Boolean);
    this.sugestoesBusca = this.catalogoLeve
      .filter((item) => {
        const nomeNormalizado = this.normalizarTexto(item.nome);
        return palavras.every((palavra) => nomeNormalizado.includes(palavra));
      })
      .slice(0, 10);
    this.indiceSugestaoAtiva = -1;
  }

  aoAlterarBusca(): void {
    const termoAtual = this.termoBusca.trim();

    this.abortDetalhes?.abort();
    this.carregandoDetalhes = false;

    if (this.celularSelecionado && termoAtual !== this.celularSelecionado.nome) {
      this.celularSelecionado = null;
    }

    this.limparAvisoBusca();

    if (!termoAtual) {
      this.sugestoesBusca = [];
      this.indiceSugestaoAtiva = -1;
      this.mostrarSugestoes = false;
      return;
    }

    if (this.erroCatalogo) {
      this.carregarCatalogoLeve();
    }

    this.mostrarSugestoes = true;
    this.filtrarCatalogoLocal(termoAtual);
  }

  aoFocarBusca(): void {
    if (this.erroCatalogo) {
      this.carregarCatalogoLeve();
    }

    if (this.termoBusca.trim() && !this.celularSelecionado) {
      this.mostrarSugestoes = true;
    }
  }

  private rolarSugestaoAtiva(): void {
    document
      .getElementById(`sugestao-${this.indiceSugestaoAtiva}`)
      ?.scrollIntoView({ block: 'nearest' });
  }

  aoPressionarTeclaBusca(event: KeyboardEvent): void {
    const listaAberta = this.mostrarSugestoes && this.sugestoesBusca.length > 0;

    if (event.key === 'ArrowDown' && listaAberta) {
      event.preventDefault();
      this.indiceSugestaoAtiva = (this.indiceSugestaoAtiva + 1) % this.sugestoesBusca.length;
      this.rolarSugestaoAtiva();
      return;
    }

    if (event.key === 'ArrowUp' && listaAberta) {
      event.preventDefault();
      this.indiceSugestaoAtiva =
        this.indiceSugestaoAtiva <= 0
          ? this.sugestoesBusca.length - 1
          : this.indiceSugestaoAtiva - 1;
      this.rolarSugestaoAtiva();
      return;
    }

    if (event.key === 'Enter') {
      event.preventDefault();

      if (this.celularSelecionado) {
        this.adicionarAComparacao();
        return;
      }

      if (listaAberta) {
        const alvo =
          this.indiceSugestaoAtiva >= 0
            ? this.sugestoesBusca[this.indiceSugestaoAtiva]
            : this.sugestoesBusca.length === 1
              ? this.sugestoesBusca[0]
              : null;

        if (alvo) {
          this.selecionarSugestao(alvo);
          return;
        }
      }

      this.adicionarAComparacao();
    }
  }

  limparBusca(): void {
    this.abortDetalhes?.abort();
    this.carregandoDetalhes = false;
    this.termoBusca = '';
    this.celularSelecionado = null;
    this.sugestoesBusca = [];
    this.indiceSugestaoAtiva = -1;
    this.mostrarSugestoes = false;
    this.limparAvisoBusca();
  }

  limparComparacao(): void {
    this.listaComparacao = [];
    this.invalidarResultadoFacilito();
  }

  async selecionarSugestao(sugestao: SugestaoCelular): Promise<void> {
    this.mostrarSugestoes = false;
    this.limparAvisoBusca();
    this.termoBusca = sugestao.nome;
    this.sugestoesBusca = [];
    this.indiceSugestaoAtiva = -1;
    this.celularSelecionado = null;

    this.abortDetalhes?.abort();
    const controller = new AbortController();
    this.abortDetalhes = controller;
    this.carregandoDetalhes = true;
    this.tipoAvisoBusca = 'info';
    this.mensagemBusca = 'Carregando detalhes do celular...';

    try {
      const resposta = await fetch(`${environment.apiUrl}/celulares/${sugestao.id}`, {
        signal: controller.signal,
      });

      if (!resposta.ok) {
        throw new Error(`HTTP ${resposta.status}`);
      }

      const completo: Celular = await resposta.json();

      if (this.abortDetalhes !== controller) {
        return;
      }

      this.celularSelecionado = this.prepararCelular(completo);

      this.tipoAvisoBusca = 'info';
      this.mensagemBusca = 'Celular selecionado. Clique em Adicionar para incluí-lo na comparação.';
    } catch (erro: unknown) {
      if (erro instanceof DOMException && erro.name === 'AbortError') {
        return;
      }
      console.error('Erro ao carregar detalhes do celular:', erro);
      this.celularSelecionado = null;
      this.exibirAvisoBusca('Erro ao carregar os detalhes desse celular. Tente novamente.', 'erro');
    } finally {
      if (this.abortDetalhes === controller) {
        this.carregandoDetalhes = false;
      }
    }
  }

  adicionarAComparacao(): void {
    if (this.carregandoDetalhes) {
      return;
    }

    if (!this.celularSelecionado) {
      this.exibirAvisoBusca('Por favor, selecione um celular da lista de sugestões.', 'erro');
      return;
    }

    if (this.listaComparacao.length >= 3) {
      this.exibirAvisoBusca('Você já atingiu o limite de 3 celulares para comparar.', 'erro');
      return;
    }

    const jaExiste = this.listaComparacao.some(
      (celular) => celular.id === this.celularSelecionado?.id,
    );

    if (jaExiste) {
      this.exibirAvisoBusca('Este celular já está na sua lista de comparação.', 'erro');
      return;
    }

    const novoCelular = this.prepararCelular(structuredClone(this.celularSelecionado));

    this.listaComparacao.push(novoCelular);
    this.invalidarResultadoFacilito();

    this.termoBusca = '';
    this.celularSelecionado = null;
    this.limparAvisoBusca();
  }

  removerDaComparacao(index: number): void {
    if (index < 0 || index >= this.listaComparacao.length) {
      return;
    }

    this.listaComparacao.splice(index, 1);
    this.invalidarResultadoFacilito();
  }

  irParaCelular(index: number): void {
    if (!this.listaComparacao[index]) {
      this.exibirAvisoBusca(
        `O slot ${index + 1} ainda está vazio! Adicione um celular primeiro.`,
        'erro',
      );
      return;
    }

    const elemento = document.getElementById(`card-celular-${index}`);

    elemento?.scrollIntoView({
      behavior: 'smooth',
      block: 'nearest',
      inline: 'start',
    });
  }

  obterPosicaoFacilito(celularId: number): number | null {
    if (this.resultadoFacilito?.status !== 'concluida') {
      return null;
    }

    const resultado = this.resultadoFacilito.classificacao.find(
      (item) => item.celularId === celularId,
    );

    return resultado?.posicao ?? null;
  }

  celularEstaEmpatado(celularId: number): boolean {
    if (this.resultadoFacilito?.status !== 'concluida') {
      return false;
    }

    const posicao = this.obterPosicaoFacilito(celularId);

    if (posicao === null) {
      return false;
    }

    return (
      this.resultadoFacilito.classificacao.filter((item) => item.posicao === posicao).length > 1
    );
  }

  obterNomeCelular(celularId: number): string {
    const celular = this.listaComparacao.find((item) => item.id === celularId);

    return celular?.nome ?? 'Celular não identificado';
  }

  atualizarSpec(celular: Celular, chave: keyof Specs, novoValor: string | number): void {
    this.invalidarResultadoFacilito();

    celular.specs[chave] = String(novoValor);

    if (this.camposEspecificacao.includes(chave as CampoEspecificacao)) {
      celular.origemEspecificacoes ??= {} as Record<
        CampoEspecificacao,
        OrigemEspecificacaoFacilito
      >;

      celular.origemEspecificacoes[chave as CampoEspecificacao] = 'usuario';
    }
  }

  private montarTextoDetalhesFacilito(celular: Celular, campo: CampoEspecificacao): string {
    if (
      campo === 'tela' ||
      campo === 'processador' ||
      campo === 'bateria' ||
      campo === 'camera' ||
      campo === 'recursosExtras'
    ) {
      return this.obterDetalhesSecao(celular, campo)
        .map((detalhe) => `${detalhe.rotulo}: ${detalhe.valor}`)
        .join('; ');
    }

    return '';
  }

  private montarValorCompletoFacilito(
    celular: Celular,
    campo: CampoEspecificacao,
    valorOriginal: string,
  ): string {
    const detalhes = this.montarTextoDetalhesFacilito(celular, campo);

    if (!detalhes) {
      return valorOriginal;
    }

    return [valorOriginal.trim(), `Detalhes técnicos: ${detalhes}`]
      .filter((parte) => parte.length > 0)
      .join('. ');
  }

  private montarEspecificacoesFacilito(
    celular: Celular,
  ): Record<CampoEspecificacao, DadoEspecificacaoFacilito> {
    const especificacoes = {} as Record<CampoEspecificacao, DadoEspecificacaoFacilito>;

    for (const campo of this.camposEspecificacao) {
      const valorOriginal = celular.specs[campo] ?? '';
      const valor = this.montarValorCompletoFacilito(celular, campo, valorOriginal);

      especificacoes[campo] = {
        valor,
        fonte: celular.origemEspecificacoes?.[campo] ?? 'catalogo',
      };
    }

    return especificacoes;
  }

  private montarPedidoFacilito(): PedidoFacilito {
    return {
      celulares: this.listaComparacao.map((celular) => ({
        id: celular.id,
        especificacoes: this.montarEspecificacoesFacilito(celular),
      })),
    };
  }

  async analisarComFacilito(): Promise<void> {
    if (this.facilitoCarregando) {
      return;
    }

    if (this.listaComparacao.length < 2) {
      this.erroFacilito = 'Adicione pelo menos dois celulares para comparar.';
      return;
    }

    if (this.listaComparacao.length > 3) {
      this.erroFacilito = 'Você pode comparar no máximo três celulares por vez.';
      return;
    }

    const assinaturaSolicitacao = this.obterAssinaturaComparacao();

    if (assinaturaSolicitacao === this.assinaturaUltimaComparacao) {
      this.erroFacilito =
        'Você já analisou esses aparelhos. Adicione ou remova um celular para fazer uma nova comparação.';
      return;
    }

    this.invalidarResultadoFacilito();

    const versaoSolicitacao = this.versaoComparacao;

    this.facilitoCarregando = true;
    this.erroFacilito = '';
    this.iniciarMensagensFacilito();

    const pedido = this.montarPedidoFacilito();

    try {
      const resultado = await firstValueFrom(this.facilitoService.comparar(pedido));

      if (versaoSolicitacao !== this.versaoComparacao) {
        return;
      }

      if (
        !resultado ||
        resultado.status !== 'concluida' ||
        !Array.isArray(resultado.classificacao)
      ) {
        throw new Error('O resultado recebido não possui o formato esperado.');
      }

      resultado.observacoes = Array.isArray(resultado.observacoes) ? resultado.observacoes : [];
      resultado.fontes = Array.isArray(resultado.fontes) ? resultado.fontes : [];

      const idsSelecionados = this.listaComparacao.map((celular) => celular.id);
      const classificacao = resultado.classificacao;
      const idsRecebidos = classificacao.map((item) => item.celularId);

      const idsUnicos = new Set(idsRecebidos).size === idsRecebidos.length;

      const todosOsAparelhosIncluidos =
        idsSelecionados.length === classificacao.length &&
        idsSelecionados.every((id) => idsRecebidos.includes(id));

      const posicoesValidas = classificacao.every(
        (item) =>
          idsSelecionados.includes(item.celularId) &&
          Number.isInteger(item.posicao) &&
          item.posicao >= 1 &&
          item.posicao <= this.listaComparacao.length &&
          typeof item.justificativa === 'string' &&
          item.justificativa.trim().length > 0,
      );

      if (!idsUnicos || !todosOsAparelhosIncluidos || !posicoesValidas) {
        throw new Error('Não foi possível validar a classificação recebida.');
      }

      this.resultadoFacilito = resultado;
      this.assinaturaUltimaComparacao = assinaturaSolicitacao;

      this.facilitoCarregando = false;
      this.pararMensagensFacilito(false);
      this.reacaoFacilitoAtual = 'aceno';
      this.digitarFalaFacilito('Já fiz minha análise, aproveite!');
    } catch (erro: unknown) {
      if (versaoSolicitacao !== this.versaoComparacao) {
        return;
      }

      this.pararMensagensFacilito(true);

      const erroHttp = erro as {
        status?: number;
        error?: { error?: unknown; message?: unknown };
        message?: unknown;
      };

      const mensagemInterna =
        typeof erroHttp.message === 'string' && !/^Http failure response/i.test(erroHttp.message)
          ? erroHttp.message
          : '';

      const mensagemServidor =
        typeof erroHttp.error?.error === 'string'
          ? erroHttp.error.error
          : typeof erroHttp.error?.message === 'string'
            ? erroHttp.error.message
            : mensagemInterna;

      const status = erroHttp.status;
      const textoBase =
        status === 0
          ? 'Sem conexão com o servidor. Confira sua internet e tente novamente.'
          : mensagemServidor || 'Não consegui concluir a comparação.';

      const jaSugereTentar = /tente novamente/i.test(textoBase);

      this.erroFacilito =
        status === 400 || status === 429
          ? textoBase
          : jaSugereTentar
            ? `${textoBase} Se continuar falhando, reinicie a página.`
            : `${textoBase} Tente novamente ou reinicie a página.`;
    } finally {
      if (versaoSolicitacao === this.versaoComparacao) {
        this.facilitoCarregando = false;
        this.pararRotacaoMensagens();
      }
    }
  }

  recarregarPagina(): void {
    window.location.reload();
  }

  async salvarComparacao(): Promise<void> {
    if (this.comparacaoJaSalva) return;
    if (this.salvandoComparacao) return;

    if (!this.quantidadeCelularesValida) {
      this.exibirMensagemSalvar('Adicione dois ou três celulares antes de salvar.', 'erro');
      return;
    }

    if (this.resultadoFacilito?.status !== 'concluida') {
      this.exibirMensagemSalvar(
        'Faça uma comparação concluída com o Facilito.AI antes de salvar.',
        'erro',
      );
      return;
    }

    const assinaturaAtual = this.obterAssinaturaComparacao();

    if (this.assinaturasSalvas.has(assinaturaAtual)) {
      this.exibirMensagemSalvar('Esta comparação já foi salva.', 'erro');
      return;
    }

    const versaoAntes = this.versaoComparacao;
    this.salvandoComparacao = true;

    try {
      const usuario = await this.authService.esperarSessao();

      if (!usuario) {
        this.exibirAvisoModal = true;
        return;
      }

      if (versaoAntes !== this.versaoComparacao || !this.resultadoFacilito) {
        return;
      }

      await this.comparacoesService.salvar(this.listaComparacao, this.resultadoFacilito);
      this.assinaturasSalvas.add(assinaturaAtual);
      this.exibirMensagemSalvar('Comparação salva com sucesso!', 'sucesso');
    } catch (erro) {
      console.error('Erro ao salvar a comparação:', erro);
      this.exibirMensagemSalvar('Não foi possível salvar a comparação. Tente novamente.', 'erro');
    } finally {
      this.salvandoComparacao = false;
    }
  }

  fecharModal(): void {
    this.exibirAvisoModal = false;
  }

  fecharDicionario(): void {
    this.termoExibido = null;
  }

  abrirDicionario(termoKey: string): void {
    if (!this.dicionarioTermos[termoKey]) {
      return;
    }

    this.termoExibido = this.dicionarioTermos[termoKey];

    setTimeout(() => {
      document.getElementById('infoFacil')?.scrollIntoView({
        behavior: 'smooth',
        block: 'center',
      });
    }, 50);
  }

  /* ativar modo dev para ver animaçoes do facilito

  readonly modoDev = isDevMode();
  readonly reacoesPreview: ReacaoFacilito[] = [
    'nenhuma',
    'aceno',
    'dica',
    'alerta',
    'divertido',
    'curioso'
  ];

  testarReacao(reacao: ReacaoFacilito): void {
    this.pararMensagensFacilito(false);
    this.erroFacilito = '';
    this.facilitoCarregando = false;
    this.reacaoFacilitoAtual = reacao;

    const exemplo = this.curiosidadesFacilito.find((item) => item.reacao === reacao);
    const texto =
      reacao === 'aceno'
        ? 'Gostei da escolha dos celulares!'
        : (exemplo?.texto ?? '');

    if (texto) {
      this.digitarFalaFacilito(texto);
    } else {
      this.mensagemFacilitoAtual = '';
    }
  }

  testarErroPreview(): void {
    this.pararMensagensFacilito(true);
    this.facilitoCarregando = false;
    this.erroFacilito =
      'Pré-visualização do estado de erro. Tente novamente ou reinicie a página.';
  }

  simularFilaCuriosidades(): void {
    this.erroFacilito = '';
    this.facilitoCarregando = true;
    this.iniciarMensagensFacilito();
  }

  alternarFalandoPreview(): void {
    const proximoEstado = !this.facilitoFalando;
    this.pararDigitacao();
    this.facilitoFalando = proximoEstado;
  }

  alternarPensandoPreview(): void {
    this.facilitoCarregando = !this.facilitoCarregando;
  }

  limparPreviewFacilito(): void {
    this.pararMensagensFacilito(true);
    this.facilitoCarregando = false;
    this.erroFacilito = '';
  }
    */
}