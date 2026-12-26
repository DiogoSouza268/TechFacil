import { Component, inject, OnInit, OnDestroy, HostListener, isDevMode } from '@angular/core';
import { CommonModule } from '@angular/common';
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
  type FiltroUsoFacilito,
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
  pacoteAndroid: string;
}

interface MensagemFacilito {
  texto: string;
  reacao: ReacaoFacilito;
}

interface OpcaoFiltroUso {
  valor: FiltroUsoFacilito;
  rotulo: string;
  icone: string;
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
  imports: [CommonModule, RouterLink, Menu, Carrosel, FormsModule, FacilitoMascote],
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

  readonly ehAndroid = typeof navigator !== 'undefined' && /Android/i.test(navigator.userAgent);

  readonly ehIos =
    typeof navigator !== 'undefined' &&
    (/iPhone|iPad|iPod/i.test(navigator.userAgent) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));

  readonly ehMobile = this.ehAndroid || this.ehIos;

  private readonly camposEspecificacao: CampoEspecificacao[] = [
    'ram',
    'armazenamento',
    'gpu',
    'tela',
    'bateria',
    'processador',
    'camera',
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
  erroFacilito = '';
  mensagemFacilitoAtual = '';

  private timeoutProximaFala: ReturnType<typeof setTimeout> | null = null;
  private indiceMensagemFacilito = 0;

  private versaoComparacao = 0;

  private assinaturaUltimaComparacao: string | null = null;
  private assinaturasSalvas = new Set<string>();

  reacaoFacilitoAtual: ReacaoFacilito = 'nenhuma';

  filtrosUsoSelecionados: FiltroUsoFacilito[] = [];

  readonly opcoesFiltroUso: OpcaoFiltroUso[] = [
    { valor: 'jogos', rotulo: 'Para jogos', icone: '/img/projeto/filtro-jogos.svg' },
    { valor: 'fotos', rotulo: 'Para fotos e vídeos', icone: '/img/projeto/filtro-fotos.svg' },
    { valor: 'espaco', rotulo: 'Muito espaço para guardar', icone: '/img/projeto/filtro-espaco.svg' },
    { valor: 'bateria', rotulo: 'Bateria que dura o dia todo', icone: '/img/projeto/filtro-bateria.svg' },
    { valor: 'tela', rotulo: 'Tela grande e fácil de ler', icone: '/img/projeto/filtro-tela.svg' },
    { valor: 'todas', rotulo: 'Quero todas as opções', icone: '/img/projeto/filtro-todas.svg' },
  ];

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
    this.mensagemFacilitoAtual = item.texto;
  }

  aoTerminarFalaFacilito(): void {
    if (!this.facilitoCarregando) {
      return;
    }

    this.pararRotacaoMensagens();
    this.timeoutProximaFala = setTimeout(() => {
      this.indiceMensagemFacilito++;

      if (this.indiceMensagemFacilito >= this.filaMensagensFacilito.length) {
        const ultimaFala = this.mensagemFacilitoAtual;
        this.filaMensagensFacilito = this.embaralharMensagens(this.curiosidadesFacilito);

        if (
          this.filaMensagensFacilito.length > 1 &&
          this.filaMensagensFacilito[0].texto === ultimaFala
        ) {
          this.filaMensagensFacilito.push(this.filaMensagensFacilito.shift()!);
        }

        this.indiceMensagemFacilito = 0;
      }

      this.reproduzirProximaMensagemCarregamento();
    }, 2200);
  }

  // Dicionário atualizado para a base v8 (celulares + tablets, 2010-2026),
  // em linguagem simples para pessoas idosas e leigas em hardware mobile.
  dicionarioTermos: Record<string, TermoDicionario> = {
    ram: {
      titulo: 'Memória RAM',
      resumo:
        'É a “mesa de trabalho” do celular: guarda os aplicativos abertos no momento. Mesa maior = mais coisas abertas ao mesmo tempo sem travar nem recarregar.',
      specs: [
        {
          nome: 'Capacidade (de 512 MB a 24 GB)',
          explicacao:
            'Nos aparelhos de hoje: 4 GB dá conta do básico (ligações, WhatsApp, fotos); 6 GB a 8 GB é o ideal para o dia a dia sem engasgos; 12 GB ou mais é folga para jogos e muitos aplicativos abertos. Modelos antigos podem ter 1 GB, 2 GB ou até 512 MB — na época era normal, mas hoje eles sofrem para abrir os aplicativos atuais.',
        },
        {
          nome: 'RAM virtual / RAM expansível',
          explicacao:
            'Alguns aparelhos “emprestam” um pedaço do armazenamento para ajudar a RAM (ex.: “4 GB + 4 GB virtual”). Ajuda um pouco, mas não substitui RAM de verdade: o que conta mesmo é o primeiro número.',
        },
        {
          nome: 'Versões do aparelho',
          explicacao:
            'Muitos celulares e tablets são vendidos em mais de uma combinação de RAM e armazenamento. Trocar a opção no card atualiza a comparação para a versão exata que você pretende comprar — confira antes de decidir, porque o preço muda junto.',
        },
      ],
    },
    armazenamento: {
      titulo: 'Armazenamento',
      resumo:
        'É o “armário” do aparelho: o espaço onde ficam guardados o sistema, os aplicativos, as fotos, os vídeos e os arquivos. Armário maior = mais coisas guardadas sem precisar apagar.',
      specs: [
        {
          nome: 'Capacidade (de 4 GB a 2 TB)',
          explicacao:
            'Nos aparelhos de hoje: 64 GB serve para uso leve; 128 GB atende bem a maioria das pessoas; 256 GB é o mais equilibrado; 512 GB, 1 TB ou 2 TB (1 TB = 1.024 GB) é para quem grava muitos vídeos e guarda tudo no aparelho. Modelos antigos podem ter 8 GB, 16 GB ou 32 GB — enchem rápido com fotos e aplicativos de hoje.',
        },
        {
          nome: 'Espaço livre real',
          explicacao:
            'Parte do armário já vem ocupada pelo sistema (Android ou iOS) e pelos aplicativos de fábrica. Por isso, um aparelho de 128 GB não tem os 128 GB livres para você — sobra um pouco menos.',
        },
        {
          nome: 'Cartão microSD',
          explicacao:
            'É um cartãozinho de memória que aumenta o espaço, como uma gaveta extra. Se o aparelho aceita microSD (veja em Recursos Extras), dá para guardar fotos e vídeos nele. iPhones e iPads nunca aceitaram esse cartão.',
        },
      ],
    },
    processador: {
      titulo: 'Processador (CPU)',
      resumo:
        'É o “cérebro” do aparelho: é ele que faz tudo funcionar — abrir aplicativos, carregar páginas, rodar jogos. Cérebro mais novo = aparelho mais rápido e que dura mais anos sem ficar lento.',
      specs: [
        {
          nome: 'Chipset (Snapdragon, Dimensity, Exynos, Helio, Apple A, Unisoc)',
          explicacao:
            'É o nome do cérebro e da sua família. Não precisa decorar: em geral, números maiores e gerações mais novas são mais rápidos. Se dois aparelhos têm o mesmo chipset, o desempenho deles é parecido.',
        },
        {
          nome: 'Litografia (2 nm, 3 nm, 4 nm, 6 nm, 28 nm...)',
          explicacao:
            'É o tamanho das pecinhas dentro do cérebro, medido em nanômetros (nm). Aqui, número MENOR é melhor: 3 nm ou 4 nm é tecnologia nova, rápida e que gasta pouca bateria. Modelos antigos têm 28 nm, 45 nm ou mais — gastam mais bateria e esquentam mais.',
        },
        {
          nome: 'CPU — núcleos e velocidade (GHz)',
          explicacao:
            'Pense nos núcleos como ajudantes trabalhando juntos: 8 ajudantes (octa-core) dividem o serviço melhor que 4 (quad-core) ou 2 (dual-core, comum nos antigos). O GHz é a velocidade de cada ajudante. Mas atenção: um cérebro novo com GHz menor pode ser mais rápido que um antigo com GHz maior.',
        },
      ],
    },
    gpu: {
      titulo: 'Placa de Vídeo (GPU)',
      resumo:
        'É a parte do cérebro que cuida das imagens: jogos, vídeos e as animações da tela. Para WhatsApp, fotos e vídeos, qualquer uma serve; ela pesa mesmo é nos jogos.',
      specs: [
        {
          nome: 'Famílias (Adreno, Mali, PowerVR, Xclipse, Apple GPU)',
          explicacao:
            'Cada fabricante dá um nome para a sua placa de vídeo. Dentro da mesma família, número maior costuma significar jogos mais bonitos e suaves. PowerVR aparece muito nos aparelhos antigos.',
        },
        {
          nome: 'Frequência (MHz / GHz) e núcleos (cores / MP / MC)',
          explicacao:
            'Quando aparecem ao lado do nome (como “1,3 GHz”, “7-core” ou “MP2”), mostram a velocidade e quantos blocos de imagem trabalham juntos. É detalhe para quem joga — para o uso comum, pode ignorar.',
        },
      ],
    },
    tela: {
      titulo: 'Tela',
      resumo:
        'É onde você lê, assiste e toca. O tamanho, a nitidez, o brilho e a resistência da tela fazem muita diferença no conforto — principalmente para quem enxerga com dificuldade.',
      specs: [
        {
          nome: 'Tamanho (polegadas)',
          explicacao:
            'É a medida da diagonal da tela, de um canto ao outro. Celulares de hoje têm de 6,1" a 6,9" (tela grande, boa para ler, mas o aparelho fica maior na mão). Modelos antigos têm 3,5" a 5" — cabem melhor no bolso, mas as letras ficam pequenas. Tablets vão de 7" a 14,6": ótimos para leitura e vídeo em casa.',
        },
        {
          nome: 'Tipo e fluidez (AMOLED, OLED, LCD, TFT, Hz)',
          explicacao:
            'AMOLED e OLED mostram cores mais vivas e o preto de verdade; LCD (IPS, PLS) é mais simples e comum nos aparelhos baratos e antigos; TFT é a mais básica de todas. Os Hz (90 Hz, 120 Hz) indicam a suavidade ao rolar a tela: quanto maior, mais “macio” o movimento parece. Telas LTPO ajustam os Hz sozinhas para economizar bateria.',
        },
        {
          nome: 'Resolução e brilho (pixels, ppi e nits)',
          explicacao:
            'Resolução é a quantidade de pontinhos que formam a imagem: mais pontinhos = letras e fotos mais nítidas (HD é o básico, Full HD é o padrão de hoje, Quad HD é ainda mais nítido). O ppi mede essa nitidez. Já os nits medem o brilho: número maior ajuda a enxergar a tela na rua, sob o sol.',
        },
        {
          nome: 'Proteção e recursos (Gorilla Glass, Ceramic Shield, HDR)',
          explicacao:
            'São vidros reforçados que protegem a tela contra riscos e quedas leves — ajudam, mas não fazem milagre: capinha e película continuam valendo a pena. HDR10+ e Dolby Vision deixam filmes e séries com cores e contraste melhores.',
        },
      ],
    },
    bateria: {
      titulo: 'Bateria',
      resumo:
        'Mostra quanto tempo o aparelho aguenta longe da tomada e quanto tempo leva para recarregar. É um dos itens que mais pesam no dia a dia.',
      specs: [
        {
          nome: 'Tipo (Li-Ion / Li-Po, removível ou não)',
          explicacao:
            'Li-Ion e Li-Po são os dois tipos padrão — ambos seguros e comuns. “Removível” significa que dá para tirar a bateria e trocar por outra (comum nos antigos); “não removível” é o padrão de hoje: a troca só é feita em assistência técnica.',
        },
        {
          nome: 'Capacidade (mAh)',
          explicacao:
            'É o tamanho do “tanque de energia”. Celulares de hoje têm de 4.500 a 6.000 mAh, o que costuma durar o dia todo. Tablets têm tanques bem maiores (7.000 a 12.000 mAh ou mais). iPhones têm números menores, mas gastam com mais eficiência. Atenção: bateria de aparelho usado já não segura a carga como quando era nova.',
        },
        {
          nome: 'Carregamento com fio (W)',
          explicacao:
            'O W (watts) é a velocidade da recarga: quanto maior (25 W, 45 W, 65 W), menos tempo na tomada. Aparelhos antigos carregam devagar (5 W a 10 W). Use sempre carregador e cabo de boa qualidade — os muito baratos podem danificar a bateria.',
        },
        {
          nome: 'Carregamento sem fio (MagSafe, Qi, Qi2) e reverso',
          explicacao:
            'Sem fio: basta encostar o aparelho numa base de recarga, sem plugar cabo — prático para quem tem dificuldade com conectores pequenos. MagSafe e Qi2 usam ímãs para encaixar na posição certa. Carregamento reverso é o contrário: o celular empresta energia para carregar fones ou outro aparelho.',
        },
      ],
    },
    camera: {
      titulo: 'Câmeras',
      resumo:
        'São os “olhos” do aparelho. Não é só o número de megapixels que importa: o tamanho do sensor, a abertura e a estabilização pesam tanto quanto — ou mais.',
      specs: [
        {
          nome: 'Tipos de lente (Principal, Ultra-wide, Telefoto, Macro, Profundidade)',
          explicacao:
            'Principal (Wide) é a câmera do dia a dia. Ultra-wide “abre o olho”: cabe mais gente e paisagem na foto. Telefoto aproxima objetos distantes com zoom de verdade (2x, 3x, 5x) sem borrar — ótima para fotografar netos no palco, por exemplo. Macro fotografa bem de pertinho. Profundidade ajuda no efeito de fundo desfocado. Aparelhos antigos costumam ter uma câmera só — e tudo bem para fotos simples.',
        },
        {
          nome: 'Megapixels (MP) e tamanho do sensor',
          explicacao:
            'MP é o tamanho da foto: mais MP permite ampliar e cortar a imagem sem perder qualidade, mas não garante foto bonita. O sensor é a parte que capta a luz: quanto maior ele for (ex.: 1/1,3" é bem maior que 1/2,76"), melhores as fotos, principalmente à noite.',
        },
        {
          nome: 'Abertura (f/)',
          explicacao:
            'É o tamanho da “pupila” da câmera. Número menor = pupila mais aberta = entra mais luz = foto melhor no escuro e fundo mais desfocado. Exemplo: f/1,8 enxerga melhor à noite que f/2,4.',
        },
        {
          nome: 'Foco e estabilização (autofoco, PDAF, OIS, EIS)',
          explicacao:
            'Autofoco é o aparelho focando sozinho no assunto; PDAF e Dual Pixel focam mais rápido. OIS é uma estabilização que compensa o tremor da mão — ajuda muito quem tem a mão trêmula e melhora fotos à noite e vídeos. EIS faz o mesmo por programa, com resultado um pouco inferior.',
        },
        {
          nome: 'Selfie (câmera frontal)',
          explicacao:
            'É a câmera virada para você, usada em videochamadas e autorretratos. Alguns aparelhos bem antigos não têm câmera frontal — nesses casos, não dá para fazer videochamada vendo o próprio rosto.',
        },
        {
          nome: 'Aspectos e gravação de vídeo (HDR, Full HD, 4K, fps)',
          explicacao:
            'HDR equilibra partes claras e escuras da foto (céu e sombra ao mesmo tempo). Em vídeo: Full HD já é nítido o bastante para a TV; 4K é ainda mais detalhado, mas ocupa muito espaço. Os fps indicam a fluidez: 30 fps é o normal, 60 fps deixa o movimento bem suave.',
        },
      ],
    },
    recursosExtras: {
      titulo: 'Recursos Extras',
      resumo:
        'Detalhes do dia a dia: conexões, resistência a água e poeira, som, segurança e por quanto tempo o aparelho continua recebendo atualizações.',
      specs: [
        {
          nome: 'Tipo (celular ou tablet)',
          explicacao:
            'Tablet é o aparelho de tela grande, feito para ler, assistir e navegar em casa; nem todos fazem ligações ou aceitam chip de operadora — confira a conectividade. Celular é o aparelho de bolso, feito para levar para todo lugar.',
        },
        {
          nome: 'Ano de lançamento',
          explicacao:
            'Mostra a idade do modelo. Aparelho muito antigo pode não rodar os aplicativos de hoje (banco, WhatsApp) e não receber mais correções de segurança — para uso principal, prefira modelos mais novos. Os antigos servem bem como aparelho reserva ou para tarefas simples.',
        },
        {
          nome: 'Sistema e atualizações (Android, iOS)',
          explicacao:
            'É o “programa principal” do aparelho. Quanto mais anos de atualizações o fabricante promete, mais tempo ele fica seguro e compatível com os aplicativos novos. É um dos itens mais importantes para quem quer ficar muitos anos com o mesmo aparelho.',
        },
        {
          nome: 'Conectividade (5G, 4G, 3G, Wi-Fi, Bluetooth, NFC, eSIM)',
          explicacao:
            '5G e 4G são a internet do chip da operadora (5G é a mais rápida; 3G e 2G são antigas e estão sendo desligadas no Brasil — evite aparelho só com 3G). Wi-Fi é a internet de casa. Bluetooth liga fones e caixinhas sem fio. NFC permite pagar encostando o celular na maquininha. eSIM é o chip virtual, sem precisar do cartãozinho de plástico.',
        },
        {
          nome: 'Resistência e corpo (IP54, IP67, IP68, materiais)',
          explicacao:
            'A sigla IP mede a proteção: o primeiro número é contra poeira e o segundo, contra água. IP54 aguenta respingos; IP67/IP68 aguenta cair na água por alguns minutos. Sem sigla IP, qualquer água é risco. O material (plástico, alumínio, vidro, titânio) muda o peso e a sensação na mão — plástico é mais leve e não quebra como vidro.',
        },
        {
          nome: 'Áudio e entradas (estéreo/mono, USB-C, microUSB, P2, microSD)',
          explicacao:
            'Som estéreo usa dois alto-falantes e soa melhor que o mono (um só) para vídeos e chamadas no viva-voz. USB-C é o conector atual, que encaixa dos dois lados — bem mais fácil que o microUSB antigo, que só encaixa de um jeito. P2 (3,5 mm) é a entradinha do fone com fio. microSD é o cartão que expande a memória.',
        },
        {
          nome: 'Segurança e sensores (digital, Face ID, reconhecimento facial)',
          explicacao:
            'São as formas de desbloquear sem digitar senha: leitor de digitais (no botão, na lateral ou sob a tela) e reconhecimento do rosto. Face ID, do iPhone, é o mais seguro dos faciais. Para quem esquece senhas, a digital costuma ser a forma mais prática.',
        },
        {
          nome: 'Diferenciais (UFS, caneta, teclado, extras)',
          explicacao:
            'UFS mede a velocidade da memória interna: número maior (3.1, 4.0) = aplicativos abrem mais rápido. Alguns tablets acompanham caneta para escrever e desenhar na tela, e outros aceitam teclado — úteis para quem prefere escrever à mão ou digitar com teclas de verdade.',
        },
      ],
    },
    preco: {
      titulo: 'Faixa de Preço',
      resumo:
        'Mostra quanto o aparelho custa ou custava, já com o símbolo da moeda depois do número, por exemplo: 1.499R$ - 1.899R$.',
      specs: [
        {
          nome: 'Como ler a faixa',
          explicacao:
            'O primeiro valor é o menor preço encontrado e o segundo, o maior — a diferença geralmente vem das versões (mais memória custa mais) ou de lojas diferentes. Quando os dois valores são iguais, só foi encontrado um preço.',
        },
        {
          nome: 'Símbolos das moedas',
          explicacao:
            'R$ é real (Brasil), $ é dólar americano, € é euro e ¥ pode ser iene (Japão) ou yuan (China). Preço em outra moeda significa que o aparelho não é vendido oficialmente no Brasil ou que o valor é o do lançamento lá fora.',
        },
        {
          nome: 'Preço de lançamento x preço de hoje',
          explicacao:
            'Em modelos antigos, o valor mostrado é o preço da época do lançamento, não o de hoje — serve como referência de quanto ele valia quando era novo. Antes de comprar, confira sempre o preço atual na loja.',
        },
      ],
    },
  };

  // ---------------------------------------------------------------------------
  // Explicações dos rótulos que aparecem dentro de cada ficha.
  // Chave = rótulo exatamente como está na base v8.
  // Texto curto e simples, para mostrar ao tocar/clicar no rótulo.
  // ---------------------------------------------------------------------------

  dicionarioRotulos: Record<string, string> = {
    // Processador
    Chipset:
      'É o nome do “cérebro” do aparelho. Gerações mais novas são mais rápidas e gastam menos bateria.',
    CPU: 'É a parte do cérebro que faz as contas e abre os aplicativos. Mais núcleos = mais ajudantes trabalhando juntos.',
    'Chipset/CPU':
      'Nome do cérebro do aparelho e dos seus ajudantes (núcleos). Cérebro mais novo = aparelho mais rápido.',

    // Tela
    Tamanho:
      'Medida da tela de um canto ao outro, na diagonal. Número maior = tela maior e letras maiores, mas o aparelho fica maior na mão.',
    'Tipo e fluidez':
      'Tipo da tela e suavidade do movimento. AMOLED/OLED têm cores mais vivas; LCD é mais simples. Mais Hz = rolagem mais macia.',
    Resolução:
      'Quantidade de pontinhos que formam a imagem. Mais pontinhos = letras e fotos mais nítidas.',
    'Resolução e brilho':
      'Nitidez da imagem e força da luz da tela. Brilho maior ajuda a enxergar na rua, sob o sol.',
    'Proteção e recursos':
      'Vidro reforçado contra riscos e quedas leves, e recursos de imagem para filmes. Capinha e película continuam ajudando.',

    // Bateria
    Tipo: 'Tipo da peça ou da bateria. Na bateria, “removível” quer dizer que dá para tirar e trocar; “não removível” só troca na assistência.',
    Capacidade:
      'Tamanho do “tanque de energia” (mAh). Número maior costuma durar mais tempo longe da tomada.',
    Carregamento:
      'Velocidade para recarregar. Número maior em W (watts) = menos tempo na tomada.',
    'Carregamento com fio':
      'Recarga pelo cabo. Quanto maior o número em W, mais rápido carrega.',
    'Carregamento sem fio':
      'Recarga só encostando o aparelho numa base, sem plugar cabo. Prático para quem tem dificuldade com conectores pequenos.',
    'Carregamento reverso':
      'O aparelho empresta a própria bateria para carregar fones ou outro celular.',

    // Câmeras
    'Principal (Wide)':
      'É a câmera principal, a do dia a dia: fotos de pessoas, paisagens e documentos.',
    Principal: 'É a câmera principal, a do dia a dia.',
    'Ultra-wide':
      'Câmera que “abre o olho”: cabe mais gente e mais paisagem na mesma foto.',
    Telefoto:
      'Câmera que aproxima objetos distantes com zoom de verdade, sem borrar a foto.',
    'Telefoto periscópio':
      'Zoom bem forte, para fotografar de longe — palco, jogo, passarinho — mantendo a qualidade.',
    Teleobjetiva: 'Câmera de zoom: aproxima objetos distantes sem borrar.',
    Macro: 'Câmera para fotografar bem de pertinho: flor, inseto, texto pequeno.',
    Profundidade:
      'Câmera ajudante que desfoca o fundo da foto, destacando a pessoa.',
    'Lente auxiliar':
      'Câmera ajudante, usada para efeitos como fundo desfocado.',
    Monocromática:
      'Câmera que enxerga em preto e branco para melhorar fotos à noite.',
    'Câmera 2': 'Segunda câmera traseira, com função própria (zoom, macro ou desfoque).',
    'Câmera 3': 'Terceira câmera traseira, com função própria.',
    'Câmera 4': 'Quarta câmera traseira, com função própria.',
    Traseira: 'Câmera de trás, a principal para fotografar.',
    Frontal: 'Câmera da frente, para videochamadas e autorretratos (selfies).',
    Selfie: 'Câmera da frente, para videochamadas e autorretratos.',
    'Selfie dupla': 'Duas câmeras na frente, para selfies com mais ângulo ou desfoque.',
    Aspectos:
      'Recursos extras da câmera, como HDR (equilibra claro e escuro) e flash.',
    'Gravação de vídeo':
      'Qualidade máxima do vídeo. Full HD já é nítido; 4K é ainda mais detalhado, mas ocupa mais espaço.',
    Vídeo: 'Qualidade máxima de gravação de vídeo.',

    // Recursos extras
    Sistema:
      'É o “programa principal” do aparelho (Android ou iOS) e a versão dele.',
    'Sistema e atualizações':
      'Programa principal do aparelho e por quantos anos ele recebe novidades e correções de segurança. Mais anos = aparelho seguro por mais tempo.',
    'Sistema e recursos': 'Programa principal do aparelho e recursos que vêm com ele.',
    'Sistema operacional': 'É o “programa principal” do aparelho: Android, iOS ou outro.',
    Lançamento: 'Data em que o modelo foi lançado. Modelo muito antigo pode não rodar os aplicativos de hoje.',
    'Ano de lançamento':
      'Ano em que o modelo saiu. Quanto mais antigo, maior a chance de aplicativos novos não funcionarem nele.',
    Conectividade:
      'Conexões do aparelho: internet do chip (5G, 4G), Wi-Fi de casa, Bluetooth para fones sem fio e NFC para pagar por aproximação.',
    'Construção e peso':
      'Material do aparelho e quanto ele pesa. Plástico é mais leve; vidro é bonito, mas quebra mais fácil.',
    'Resistência e corpo':
      'Proteção contra água e poeira (sigla IP) e material do aparelho. IP68 aguenta cair na água; sem IP, qualquer água é risco.',
    'Áudio e entradas':
      'Som (um ou dois alto-falantes) e entradas: USB-C para carregar, P2 para fone com fio e microSD para cartão de memória.',
    Sensores:
      'Peças que percebem movimento e ambiente: virar a tela ao deitar o aparelho, contar passos, ajustar o brilho sozinho.',
    Segurança:
      'Formas de desbloquear sem senha: impressão digital ou reconhecimento do rosto.',
    Diferenciais:
      'Extras que só alguns modelos têm, como caneta para escrever na tela ou memória interna mais rápida.',
    Observação: 'Informação adicional sobre este modelo.',
    Recurso: 'Recurso extra deste modelo.',
    Detalhes: 'Detalhes adicionais deste modelo.',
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
      !this.facilitoCarregando &&
      this.quantidadeCelularesValida &&
      this.filtrosUsoSelecionados.length > 0 &&
      !this.comparacaoJaAnalisada
    );
  }

  get comparacaoJaSalva(): boolean {
    return (
      this.listaComparacao.length >= 2 &&
      this.assinaturasSalvas.has(this.obterAssinaturaComparacao())
    );
  }

  get mostrarPerguntaFiltro(): boolean {
    return (
      this.quantidadeCelularesValida &&
      !this.resultadoFacilito &&
      !this.facilitoCarregando
    );
  }

  get mensagemFacilitoExibida(): string {
    if (!this.mostrarPerguntaFiltro) {
      return this.mensagemFacilitoAtual;
    }

    if (this.filtrosUsoSelecionados.length === 0) {
      return 'Antes de eu analisar, você queria um celular voltado para alguma coisa? Toque em uma ou mais opções nos botões para liberar a análise. Se quiser que eu olhe tudo, toque em "Quero todas as opções".';
    }

    if (this.filtrosUsoSelecionados.includes('todas')) {
      return 'Combinado! Vou olhar tudo com o mesmo peso, sem dar mais importância para nada. Quando estiver pronto, toque em "Analisar com Facilito.AI".';
    }

    const focos: Record<string, string> = {
      jogos: 'o desempenho nos jogos',
      fotos: 'as fotos e os vídeos, olhando todas as câmeras',
      espaco: 'o espaço para guardar suas coisas sem apagar',
      bateria: 'a bateria durar o dia todo longe da tomada',
      tela: 'a tela grande e fácil de ler',
    };

    const lista = this.filtrosUsoSelecionados.map((filtro) => focos[filtro]);
    const textoFocos =
      lista.length === 1
        ? lista[0]
        : `${lista.slice(0, -1).join(', ')} e ${lista[lista.length - 1]}`;

    return `Entendi! Vou dar mais importância para ${textoFocos}. Quando estiver pronto, toque em "Analisar com Facilito.AI".`;
  }

  get reacaoFacilitoExibida(): ReacaoFacilito {
    if (!this.mostrarPerguntaFiltro) {
      return this.reacaoFacilitoAtual;
    }

    return this.filtrosUsoSelecionados.length > 0 ? 'dica' : 'pergunta';
  }

  get rotulosFiltrosUsoSelecionados(): string[] {
    return this.opcoesFiltroUso
      .filter((opcao) => this.filtrosUsoSelecionados.includes(opcao.valor))
      .map((opcao) => opcao.rotulo);
  }

  // A cada nova comparação (adicionar, remover ou trocar a versão de um
  // aparelho), o Facilito pergunta de novo: os focos anteriores são desmarcados.
  private reiniciarFiltroUso(): void {
    this.filtrosUsoSelecionados = [];
  }

  selecionarFiltroUso(valor: FiltroUsoFacilito): void {
    if (this.facilitoCarregando) return;

    if (valor === 'todas') {
      // "Todas" é exclusiva: marcar desmarca as específicas; tocar de novo desmarca.
      this.filtrosUsoSelecionados = this.filtrosUsoSelecionados.includes('todas')
        ? []
        : ['todas'];
    } else {
      // Específicas marcam/desmarcam independentemente; marcar uma desmarca "todas".
      const semTodas: FiltroUsoFacilito[] = this.filtrosUsoSelecionados.filter(
        (filtro) => filtro !== 'todas',
      );
      const conjunto = semTodas.includes(valor)
        ? semTodas.filter((filtro) => filtro !== valor)
        : [...semTodas, valor];

      // Ordem estável = ordem dos botões, para assinatura/cache não mudarem
      // conforme a ordem em que a pessoa tocou.
      this.filtrosUsoSelecionados = this.opcoesFiltroUso
        .map((opcao) => opcao.valor)
        .filter((opcaoValor) => conjunto.includes(opcaoValor));
    }

    // Trocar os focos depois de um resultado apaga o veredito anterior,
    // para a pessoa analisar de novo já com os novos focos. Depois de um
    // erro, trocar os focos limpa o aviso para tentar de outro jeito.
    if (this.resultadoFacilito || this.assinaturaUltimaComparacao || this.erroFacilito) {
      this.invalidarResultadoFacilito();
    }
  }

  private filtrosUsoAPartirDosRotulos(filtros?: string[]): FiltroUsoFacilito[] {
    if (!Array.isArray(filtros)) return [];

    const conjunto = this.opcoesFiltroUso
      .filter((opcao) => filtros.includes(opcao.rotulo))
      .map((opcao) => opcao.valor);

    // Salva antiga com "todas" junto de outra etiqueta: "todas" vence sozinha.
    return conjunto.includes('todas') ? ['todas'] : conjunto;
  }

  private gerarAssinatura(
    celulares: Celular[],
    filtrosUso: FiltroUsoFacilito[] = this.filtrosUsoSelecionados,
  ): string {
    const normalizar = (valor?: string): string => (valor ?? '').trim().toLowerCase();

    const aparelhos = celulares
      .map(
        (celular) =>
          `${celular.id}:${normalizar(celular.specs?.armazenamento)}:${normalizar(celular.specs?.ram)}`,
      )
      .sort()
      .join('|');

    const conjunto = this.opcoesFiltroUso
      .map((opcao) => opcao.valor)
      .filter((valor) => filtrosUso.includes(valor));
    const parteFiltro = conjunto.includes('todas')
      ? 'todas'
      : conjunto.length > 0
        ? conjunto.join('+')
        : 'sem-filtro';

    return `${aparelhos}|filtro:${parteFiltro}`;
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

  private pararRotacaoMensagens(): void {
    if (this.timeoutProximaFala !== null) {
      clearTimeout(this.timeoutProximaFala);
      this.timeoutProximaFala = null;
    }
  }

  private pararMensagensFacilito(limparTexto = true): void {
    this.pararRotacaoMensagens();

    if (limparTexto) {
      this.mensagemFacilitoAtual = '';
      this.reacaoFacilitoAtual = 'nenhuma';
    }

    this.indiceMensagemFacilito = 0;
  }

  ngOnDestroy(): void {
    this.travarScrollPagina(false);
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
      filtrosUso: this.filtrosUsoSelecionados,
    });
  }

  ngOnInit(): void {
    const tokenResultado = this.route.snapshot.queryParamMap.get('resultado');
    const compartilhados = this.route.snapshot.queryParamMap.getAll('c');

    if (tokenResultado) {
      // Link com o resultado pronto tem prioridade sobre o link antigo.
      this.carregarResultadoCompartilhado(tokenResultado);
    } else if (compartilhados.length > 0) {
      this.carregarComparacaoCompartilhada(compartilhados);
    } else {
      const estado = this.facilitoService.obterEstado<Celular>();
      if (estado) {
        this.listaComparacao = estado.listaComparacao.map((celular) =>
          this.prepararCelular(celular),
        );
        this.resultadoFacilito = estado.resultadoFacilito;
        this.assinaturaUltimaComparacao = estado.assinaturaUltimaComparacao;
        if (estado.assinaturaUltimaSalva) {
          this.assinaturasSalvas.add(estado.assinaturaUltimaSalva);
        }
        this.mensagemFacilitoAtual = estado.mensagemFacilitoAtual;
        this.filtrosUsoSelecionados = Array.isArray(estado.filtrosUso) ? estado.filtrosUso : [];
        this.reacaoFacilitoAtual =
          estado.resultadoFacilito?.status === 'concluida' ? 'aceno' : 'nenhuma';
      }
    }

    this.carregarCatalogoLeve();
    this.carregarAssinaturasSalvas();
  }

  // Abre um link compartilhado com o resultado do Facilito já pronto
  // (gerado no "Copiar link" da página de Salvos). Quem recebe não
  // precisa de conta nem analisar de novo. Se a comparação tiver sido
  // excluída, o link não encontra nada e a Home abre normal, com aviso.
  private async carregarResultadoCompartilhado(token: string): Promise<void> {
    const versaoInicial = this.versaoComparacao;

    try {
      const compartilhada = await this.comparacoesService.buscarCompartilhada(token);

      if (versaoInicial !== this.versaoComparacao) return;

      if (
        !compartilhada ||
        compartilhada.resultadoFacilito?.status !== 'concluida' ||
        !Array.isArray(compartilhada.celulares) ||
        compartilhada.celulares.length < 2
      ) {
        this.exibirAvisoBusca(
          'Este link não está mais disponível. A comparação pode ter sido excluída.',
          'erro',
        );
        return;
      }

      this.listaComparacao = (compartilhada.celulares as Celular[])
        .slice(0, 3)
        .map((celular) => this.prepararCelular(structuredClone(celular)));
      this.filtrosUsoSelecionados = this.filtrosUsoAPartirDosRotulos(
        compartilhada.filtros,
      );
      this.resultadoFacilito = compartilhada.resultadoFacilito;
      this.assinaturaUltimaComparacao = this.obterAssinaturaComparacao();
      this.erroFacilito = '';
      this.mensagemFacilitoAtual = 'Já fiz minha análise, aproveite!';
      this.reacaoFacilitoAtual = 'aceno';

      // Leva a pessoa direto para a análise: ela abriu o link
      // justamente para ver o resultado do Facilito.
      this.rolarParaFacilito();
      // Não marca como "já salva": quem recebeu pode salvar uma cópia
      // na própria conta, se quiser.
    } catch (erro) {
      console.error('Erro ao abrir link compartilhado:', erro);
      if (versaoInicial === this.versaoComparacao) {
        this.exibirAvisoBusca(
          'Este link não está mais disponível. A comparação pode ter sido excluída.',
          'erro',
        );
      }
    } finally {
      this.router.navigate([], {
        relativeTo: this.route,
        queryParams: {},
        replaceUrl: true,
      });
    }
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
      this.reiniciarFiltroUso();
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
          .map((item) =>
            this.gerarAssinatura(item.celulares, this.filtrosUsoAPartirDosRotulos(item.filtros)),
          ),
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
        pacoteAndroid: 'com.mercadolibre',
      },
      {
        nome: 'Shopee',
        url: `https://shopee.com.br/search?keyword=${pesquisaCodificada}`,
        pacoteAndroid: 'com.shopee.br',
      },
      {
        nome: 'Amazon',
        url: `https://www.amazon.com.br/s?k=${pesquisaCodificada}`,
        pacoteAndroid: 'com.amazon.mShop.android.shopping',
      },
      {
        nome: 'Magazine Luiza',
        url: `https://www.magazineluiza.com.br/busca/${pesquisaCodificada.replace(/%20/g, '+')}/`,
        pacoteAndroid: 'com.luizalabs.mlapp',
      },
    ];

    this.linksLojasCache.set(chaveCache, links);
    return links;
  }

  aoClicarLoja(event: MouseEvent, loja: LinkLojaPesquisa): void {
    if (!this.ehAndroid) {
      return;
    }

    // Mantém o comportamento padrão se o usuário usar botão do meio ou Ctrl/Shift+clique
    if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey) {
      return;
    }

    event.preventDefault();

    const semProtocolo = loja.url.replace(/^https?:\/\//i, '');
    const fallback = encodeURIComponent(loja.url);
    const intentUrl = `intent://${semProtocolo}#Intent;scheme=https;package=${loja.pacoteAndroid};S.browser_fallback_url=${fallback};end`;

    window.location.href = intentUrl;
  }

  private rolarParaFacilito(): void {
    // Espera a tela desenhar os celulares e o resultado antes de rolar.
    setTimeout(() => {
      document
        .querySelector('.secao-facilito')
        ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 400);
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
    }, 8000);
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
    this.reiniciarFiltroUso();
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
    this.reiniciarFiltroUso();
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
    this.reiniciarFiltroUso();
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
    this.reiniciarFiltroUso();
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
      filtrosUso: this.filtrosUsoSelecionados,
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

    if (this.filtrosUsoSelecionados.length === 0) {
      this.erroFacilito =
        'Escolha pelo menos uma opção nos botões para o Facilito saber o que é mais importante para você. Se quiser olhar tudo, toque em "Quero todas as opções".';
      return;
    }

    const assinaturaSolicitacao = this.obterAssinaturaComparacao();

    if (assinaturaSolicitacao === this.assinaturaUltimaComparacao) {
      this.erroFacilito =
        'Você já analisou esses aparelhos com esses focos. Troque as opções de uso ou adicione/remova um celular para fazer uma nova comparação.';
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
      this.mensagemFacilitoAtual = 'Já fiz minha análise, aproveite!';
    } catch (erro: unknown) {
      if (versaoSolicitacao !== this.versaoComparacao) {
        return;
      }

      this.pararMensagensFacilito(true);

      const erroHttp = erro as {
        name?: string;
        status?: number;
        error?: { error?: unknown; message?: unknown };
        message?: unknown;
      };

      const ehTimeout = erroHttp.name === 'TimeoutError';

      const mensagemInterna =
        !ehTimeout &&
        typeof erroHttp.message === 'string' &&
        !/^Http failure response/i.test(erroHttp.message)
          ? erroHttp.message
          : '';

      const mensagemServidor =
        typeof erroHttp.error?.error === 'string'
          ? erroHttp.error.error
          : typeof erroHttp.error?.message === 'string'
            ? erroHttp.error.message
            : mensagemInterna;

      const status = erroHttp.status;
      const textoBase = ehTimeout
        ? 'A análise demorou mais do que o esperado.'
        : status === 0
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

      await this.comparacoesService.salvar(
        this.listaComparacao,
        this.resultadoFacilito,
        this.rotulosFiltrosUsoSelecionados,
      );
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

  private travarScrollPagina(travar: boolean): void {
    if (typeof document === 'undefined') return;
    document.body.style.overflow = travar ? 'hidden' : '';
  }

  fecharDicionario(): void {
    this.termoExibido = null;
    this.travarScrollPagina(false);
  }

  abrirDicionario(termoKey: string): void {
    if (!this.dicionarioTermos[termoKey]) {
      return;
    }

    this.termoExibido = this.dicionarioTermos[termoKey];
    this.travarScrollPagina(true);
  }

  obterExplicacaoRotulo(rotulo: string): string {
    return this.dicionarioRotulos[rotulo?.trim()] ?? '';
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