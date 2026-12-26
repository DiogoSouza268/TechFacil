import pg from 'pg';
import { config } from './config.js';

const { Pool } = pg;

if (!config.databaseUrl) {
  console.warn('ATENÇÃO: configure DATABASE_URL no arquivo .env.');
}

const isLocalhost = /@(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?(?:\/|$)/i.test(
  config.databaseUrl,
);

const pool = new Pool({
  connectionString: config.databaseUrl,
  ssl: isLocalhost || config.dbSslDesativado ? false : { rejectUnauthorized: false },
  max: 10,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 10000,
});

pool.on('error', (err) => {
  console.error('[db] Erro inesperado em cliente ocioso do pool:', err.message);
});

export async function fecharPool() {
  await pool.end();
}

export default pool;