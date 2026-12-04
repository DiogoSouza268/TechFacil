import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { Auth } from '../services/auth';

export const authGuard: CanActivateFn = async (_route, _state) => {
  const authService = inject(Auth);
  const router = inject(Router);

  const usuario = await authService.esperarSessao();

  if (usuario) {
    return true;
  }

  return router.createUrlTree(['/login'], {
    queryParams: { aviso: 'necessario-login' },
  });
};