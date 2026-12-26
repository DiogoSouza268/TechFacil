import { Injectable, inject } from '@angular/core';
import { SupabaseService } from './supabase.service';
import { Auth, type Usuario } from './auth';
import type { Celular } from '../pages/home/home';
import type { ComparacaoSalva } from '../pages/salvos/salvos';
import type { ResultadoFacilito } from './facilito.service';

const COLUNAS_COMPARACAO =
  'id, data, celulares, filtros, resultado_facilito, token_compartilhamento';

interface LinhaComparacaoBanco {
  id: number;
  data: string;
  celulares: Celular[] | null;
  filtros: string[] | null;
  resultado_facilito: ResultadoFacilito | null;
  token_compartilhamento: string | null;
}

export interface ComparacaoCompartilhada {
  celulares: Celular[];
  filtros: string[];
  resultadoFacilito: ResultadoFacilito;
}

@Injectable({ providedIn: 'root' })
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
      tokenCompartilhamento: linha.token_compartilhamento ?? null,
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

  /**
   * Devolve o código do link compartilhado desta comparação.
   * Se ela já foi compartilhada antes, retorna o MESMO código
   * (o link antigo continua valendo). Senão, gera um código novo,
   * longo e aleatório, e grava na linha da comparação salva —
   * assim, se a comparação for excluída, o link morre junto.
   */
  async gerarTokenCompartilhamento(id: number): Promise<string> {
    const usuario = await this.exigirUsuario();

    const lerTokenAtual = async (): Promise<string | null> => {
      const { data, error } = await this.supabase.client
        .from('comparacoes_salvas')
        .select('token_compartilhamento')
        .eq('id', id)
        .eq('user_id', usuario.id)
        .maybeSingle();

      if (error) throw error;
      if (!data) throw new Error('Comparação salva não encontrada.');
      return data.token_compartilhamento ?? null;
    };

    const existente = await lerTokenAtual();
    if (existente) return existente;

    // 32 bytes aleatórios = 64 caracteres hexadecimais.
    // Impossível de adivinhar chutando códigos.
    const bytes = new Uint8Array(32);
    crypto.getRandomValues(bytes);
    const token = [...bytes]
      .map((byte) => byte.toString(16).padStart(2, '0'))
      .join('');

    // Grava só se ainda estiver vazio: se outra aba gerou um código
    // ao mesmo tempo, o dela vence e a gente relê o que ficou gravado.
    const { data, error } = await this.supabase.client
      .from('comparacoes_salvas')
      .update({ token_compartilhamento: token })
      .eq('id', id)
      .eq('user_id', usuario.id)
      .is('token_compartilhamento', null)
      .select('token_compartilhamento');

    if (error) throw error;
    if (data?.[0]?.token_compartilhamento) {
      return data[0].token_compartilhamento;
    }

    const gravado = await lerTokenAtual();
    if (!gravado) {
      throw new Error('Não foi possível gerar o link de compartilhamento.');
    }
    return gravado;
  }

  /**
   * Busca uma comparação pelo código do link compartilhado.
   * Não exige login: quem recebe o link abre direto.
   * Retorna null se o código for inválido ou se a comparação
   * tiver sido excluída (o link morre junto com ela).
   */
  async buscarCompartilhada(
    token: string,
  ): Promise<ComparacaoCompartilhada | null> {
    if (!/^[0-9a-f]{64}$/.test(token ?? '')) return null;

    const { data, error } = await this.supabase.client.rpc(
      'obter_comparacao_compartilhada',
      { p_token: token },
    );

    if (error || !data) return null;

    const linha = Array.isArray(data) ? data[0] : data;
    if (!linha?.resultado_facilito) return null;

    return {
      celulares: Array.isArray(linha.celulares) ? linha.celulares : [],
      filtros: Array.isArray(linha.filtros) ? linha.filtros : [],
      resultadoFacilito: linha.resultado_facilito,
    };
  }
}
