import { TestBed } from '@angular/core/testing';
import { Auth } from './auth';
import { SupabaseService } from './supabase.service';

describe('Auth', () => {
  let service: Auth;

  const supabaseMock = {
    client: {
      auth: {
        getSession: async () => ({ data: { session: null }, error: null }),
        onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
      },
    },
  };

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [{ provide: SupabaseService, useValue: supabaseMock }],
    });
    service = TestBed.inject(Auth);
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });
});