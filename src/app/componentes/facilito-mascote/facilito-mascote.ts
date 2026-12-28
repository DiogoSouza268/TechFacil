import {
  Component,
  EventEmitter,
  Input,
  OnChanges,
  OnDestroy,
  Output,
  SimpleChanges,
} from '@angular/core';

export type ReacaoFacilito =
  | 'nenhuma'   // Apenas pisca os olhos
  | 'aceno'     // Fica feliz e acena com 2 estrelas no canto
  | 'dica'      // Lâmpada no canto superior direito
  | 'alerta'    // Sobrancelhas atentas com triângulo de alerta
  | 'divertido' // Piscadinha no olho direito com estrela
  | 'curioso'   // Lupa no canto superior direito
  | 'pergunta'  // Ponto de interrogação no canto, esperando a escolha da pessoa
  | 'erro';

export type TomBalaoFacilito = 'padrao' | 'erro' | 'sucesso';

@Component({
  selector: 'app-facilito-mascote',
  standalone: true,
  templateUrl: './facilito-mascote.html',
  styleUrl: './facilito-mascote.css',
  host: {
    '[class.modo-balao]': 'temFala',
  },
})
export class FacilitoMascote implements OnChanges, OnDestroy {
  @Input() falando = false;
  @Input() pensando = false;
  @Input() reacao: ReacaoFacilito = 'nenhuma';

  // Inputs opcionais (usados na Home, Cadastro, Login, etc.)
  @Input() fala = '';
  @Input() tom: TomBalaoFacilito = 'padrao';
  @Input() textoPensando = 'Facilito pensando';
  @Input() velocidadeDigitacao = 25;

  @Output() terminouFala = new EventEmitter<void>();

  textoExibido = '';
  private digitando = false;
  private intervaloDigitacao: ReturnType<typeof setInterval> | null = null;
  private timeoutConclusao: ReturnType<typeof setTimeout> | null = null;

  get temFala(): boolean {
    return this.fala.trim().length > 0;
  }

  get estaFalando(): boolean {
    return this.falando || this.digitando;
  }

  get ariaLabel(): string {
    if (this.reacao === 'alerta') return 'Facilito dando um aviso importante';
    if (this.reacao === 'dica') return 'Facilito compartilhando uma dica';
    if (this.reacao === 'divertido') return 'Facilito contando uma curiosidade divertida';
    if (this.reacao === 'aceno') return 'Facilito acenando';
    if (this.reacao === 'curioso') return 'Facilito desvendando um mito ou curiosidade';
    if (this.reacao === 'pergunta') return 'Facilito fazendo uma pergunta';
    if (this.reacao === 'erro') return 'Facilito com expressão de erro';
    if (this.estaFalando) return 'Facilito falando';
    if (this.pensando) return this.textoPensando;
    return 'Mascote Facilito';
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['fala']) {
      this.iniciarDigitacao(this.fala);
    }
  }

  ngOnDestroy(): void {
    this.pararDigitacao();
  }

  private iniciarDigitacao(texto: string): void {
    this.pararDigitacao();

    const textoLimpo = texto.trim();
    if (!textoLimpo) {
      this.textoExibido = '';
      return;
    }

    const reduzirMovimento =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (reduzirMovimento || this.velocidadeDigitacao <= 0) {
      this.textoExibido = textoLimpo;
      this.timeoutConclusao = setTimeout(() => {
        this.timeoutConclusao = null;
        this.terminouFala.emit();
      }, 0);
      return;
    }

    const caracteres = Array.from(textoLimpo);
    let indice = 0;

    this.textoExibido = '';
    this.digitando = true;

    this.intervaloDigitacao = setInterval(() => {
      if (indice < caracteres.length) {
        this.textoExibido += caracteres[indice];
        indice++;
      } else {
        this.pararDigitacao();
        this.terminouFala.emit();
      }
    }, this.velocidadeDigitacao);
  }

  private pararDigitacao(): void {
    if (this.intervaloDigitacao !== null) {
      clearInterval(this.intervaloDigitacao);
      this.intervaloDigitacao = null;
    }
    if (this.timeoutConclusao !== null) {
      clearTimeout(this.timeoutConclusao);
      this.timeoutConclusao = null;
    }
    this.digitando = false;
  }
}
