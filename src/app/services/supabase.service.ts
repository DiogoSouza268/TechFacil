import { Injectable } from '@angular/core';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { environment } from '../../environments/environment';

@Injectable({
  providedIn: 'root',
})
export class SupabaseService {
  readonly client: SupabaseClient;

  constructor() {
    const url = environment.supabaseUrl?.trim();
    const anonKey = environment.supabaseAnonKey?.trim();

    if (!url || !anonKey) {
      throw new Error('Configuração do Supabase ausente em environment.');
    }

    this.client = createClient(url, anonKey);
  }
}