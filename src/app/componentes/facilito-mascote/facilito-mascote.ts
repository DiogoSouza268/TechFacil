import { Component, Input } from '@angular/core';

@Component({
  selector: 'app-facilito-mascote',
  standalone: true,
  templateUrl: './facilito-mascote.html',
  styleUrl: './facilito-mascote.css',
})
export class FacilitoMascote {
  @Input() falando = false;
  @Input() pensando = false;
}