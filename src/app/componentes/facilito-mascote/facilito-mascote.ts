import { Component, Input } from '@angular/core';

export type ReacaoFacilito = 
'nenhuma' // Apenas pisca os olhos
| 'aceno' // fica feliz e acena para o usuario com 2 estrelas no canto
| 'dica' // Fala e tem uma lampada no canto superior direito
| 'alerta' // Cara de malvado com um sinal de alerta no canto
| 'divertido' // Pisca o olho direito com 1 estrela no canto superior direito
| 'curioso'; // Lupa no canto superior direito 


@Component({
  selector: 'app-facilito-mascote',
  standalone: true,
  templateUrl: './facilito-mascote.html',
  styleUrl: './facilito-mascote.css',
})
export class FacilitoMascote {
  @Input() falando = false;
  @Input() pensando = false;
  @Input() reacao: ReacaoFacilito = 'nenhuma';

  get ariaLabel(): string {
    if (this.reacao === 'alerta') return 'Facilito dando um aviso importante';
    if (this.reacao === 'dica') return 'Facilito compartilhando uma dica';
    if (this.reacao === 'divertido') return 'Facilito contando uma curiosidade divertida';
    if (this.reacao === 'aceno') return 'Facilito acenando';
    if (this.reacao === 'curioso') return 'Facilito desvendando um mito ou curiosidade';
    if (this.falando) return 'Facilito falando';
    if (this.pensando) return 'Facilito analisando os celulares';
    return 'Mascote Facilito';
  }
}