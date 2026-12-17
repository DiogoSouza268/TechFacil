import { Component, Input } from '@angular/core';

export type ReacaoFacilito = 'nenhuma' | 'aceno' | 'dica' | 'alerta' | 'divertido';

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
    if (this.falando) return 'Facilito falando';
    if (this.pensando) return 'Facilito analisando os celulares';
    return 'Mascote Facilito';
  }
}