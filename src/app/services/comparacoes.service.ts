import { Injectable, inject } from '@angular/core';
import { SupabaseService } from './supabase.service';
import { Auth, type Usuario } from './auth';
import type { Celular } from '../pages/home/home';
import type { ComparacaoSalva } from '../pages/salvos/salvos';
import type { ResultadoFacilito } from './facilito.service';

const COLUNAS_COMPARACAO = 'id, data, celulares, filtros, resultado_facilito';

interface LinhaComparacaoBanco {
  id: number;
  data: string;
  celulares: Celular[] | null;
  filtros: string[] | null;
  resultado_facilito: ResultadoFacilito | null;
}

@Injectable({
  providedIn: 'root',
})
export class ComparacoesService {
  private readonly supabase = inject(SupabaseService);
  private readonly authService = inject(Auth);

  private async exigirUsuario(): Promise<Usuario> {
    const usuario = await this.authService.esperarSessao();
    if (!usuario) {
      throw new Error('Usuário não autenticado.');
    }
    return usuario;
  }

  private mapearLinha(linha: LinhaComparacaoBanco): ComparacaoSalva {
    return {
      id: linha.id,
      data: linha.data,
      celulares: Array.isArray(linha.celulares) ? linha.celulares : [],
      filtros: Array.isArray(linha.filtros) ? linha.filtros : [],
      resultadoFacilito: linha.resultado_facilito ?? undefined,
    };
  }

  async listar(): Promise<ComparacaoSalva[]> {
    const usuario = await this.authService.esperarSessao();
    if (!usuario) return [];

    const { data, error } = await this.supabase.client
      .from('comparacoes_salvas')
      .select(COLUNAS_COMPARACAO)
      .eq('user_id', usuario.id)
      .order('data', { ascending: false });

    if (error) {
      console.error('Erro ao buscar comparações salvas:', error.message);
      throw error;
    }

    return ((data ?? []) as LinhaComparacaoBanco[]).map((linha) => this.mapearLinha(linha));
  }

  async salvar(
    celulares: Celular[],
    resultadoFacilito: ResultadoFacilito,
    filtros: string[] = [],
  ): Promise<ComparacaoSalva> {
    const usuario = await this.exigirUsuario();

    if (!Array.isArray(celulares) || celulares.length < 2) {
      throw new Error('Selecione pelo menos dois celulares para salvar a comparação.');
    }

    const { data, error } = await this.supabase.client
      .from('comparacoes_salvas')
      .insert({
        user_id: usuario.id,
        celulares: structuredClone(celulares),
        filtros: [...filtros],
        resultado_facilito: structuredClone(resultadoFacilito),
      })
      .select(COLUNAS_COMPARACAO)
      .single();

    if (error || !data) {
      console.error('Erro ao salvar comparação:', error?.message);
      throw error ?? new Error('Falha ao salvar comparação.');
    }

    return this.mapearLinha(data as LinhaComparacaoBanco);
  }

  async remover(id: number): Promise<void> {
    const usuario = await this.exigirUsuario();

    if (!Number.isInteger(id) || id <= 0) {
      throw new Error('Identificador de comparação inválido.');
    }

    const { error } = await this.supabase.client
      .from('comparacoes_salvas')
      .delete()
      .eq('id', id)
      .eq('user_id', usuario.id);

    if (error) {
      console.error('Erro ao remover comparação:', error.message);
      throw error;
    }
  }
}