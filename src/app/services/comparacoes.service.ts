import { Injectable, inject } from '@angular/core';
import { SupabaseService } from './supabase.service';
import { Auth } from './auth';
import type { Celular } from '../pages/home/home'; // ajuste o caminho se a pasta não for "pages"
import type { ComparacaoSalva } from '../pages/salvos/salvos';
import type { ResultadoFacilito } from './facilito.service';

interface LinhaComparacaoBanco {
  id: number;
  data: string;
  celulares: Celular[];
  filtros: string[] | null;
  resultado_facilito: ResultadoFacilito | null;
}

@Injectable({
  providedIn: 'root',
})
export class ComparacoesService {
  private supabase = inject(SupabaseService);
  private authService = inject(Auth);

  async listar(): Promise<ComparacaoSalva[]> {
    const usuario = await this.authService.esperarSessao();
    if (!usuario) return [];

    const { data, error } = await this.supabase.client
      .from('comparacoes_salvas')
      .select('id, data, celulares, filtros, resultado_facilito')
      .eq('user_id', usuario.id)
      .order('data', { ascending: false });

    if (error) {
      console.error('Erro ao buscar comparações salvas:', error.message);
      throw error;
    }

    return ((data ?? []) as LinhaComparacaoBanco[]).map((linha) => ({
      id: linha.id,
      data: linha.data,
      celulares: linha.celulares ?? [],
      filtros: linha.filtros ?? [],
      resultadoFacilito: linha.resultado_facilito ?? undefined,
    }));
  }

  async salvar(
    celulares: Celular[],
    resultadoFacilito: ResultadoFacilito,
    filtros: string[] = [],
  ): Promise<ComparacaoSalva> {
    const usuario = await this.authService.esperarSessao();
    if (!usuario) {
      throw new Error('Usuário não autenticado.');
    }

    const { data, error } = await this.supabase.client
      .from('comparacoes_salvas')
      .insert({
        user_id: usuario.id,
        celulares: structuredClone(celulares),
        filtros,
        resultado_facilito: structuredClone(resultadoFacilito),
      })
      .select('id, data, celulares, filtros, resultado_facilito')
      .single();

    if (error || !data) {
      console.error('Erro ao salvar comparação:', error?.message);
      throw error ?? new Error('Falha ao salvar comparação.');
    }

    const linha = data as LinhaComparacaoBanco;

    return {
      id: linha.id,
      data: linha.data,
      celulares: linha.celulares ?? [],
      filtros: linha.filtros ?? [],
      resultadoFacilito: linha.resultado_facilito ?? undefined,
    };
  }

  async remover(id: number): Promise<void> {
    const usuario = await this.authService.esperarSessao();
    if (!usuario) {
      throw new Error('Usuário não autenticado.');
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
