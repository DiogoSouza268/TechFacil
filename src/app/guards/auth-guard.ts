import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { Auth } from '../services/auth';

export const authGuard: CanActivateFn = async (_route, state) => {
  const authService = inject(Auth);
  const router = inject(Router);

  try {
    const usuario = await authService.esperarSessao();

    if (usuario) {
      return true;
    }
  } catch (erro) {
    console.error('[authGuard] Falha ao verificar sessão:', erro);
  }

  return router.createUrlTree(['/login'], {
    queryParams: {
      aviso: 'necessario-login',
      retorno: state.url,
    },
  });
};