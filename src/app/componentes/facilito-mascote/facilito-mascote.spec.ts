import { ComponentFixture, TestBed } from '@angular/core/testing';

import { FacilitoMascote } from './facilito-mascote';

describe('FacilitoMascote', () => {
  let component: FacilitoMascote;
  let fixture: ComponentFixture<FacilitoMascote>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [FacilitoMascote]
    })
    .compileComponents();

    fixture = TestBed.createComponent(FacilitoMascote);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
