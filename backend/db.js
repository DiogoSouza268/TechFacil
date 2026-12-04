import pg from 'pg';

const { Pool } = pg;

const connectionString = process.env.DATABASE_URL;

if (!connectionString) {
  console.warn('ATENÇÃO: configure DATABASE_URL no arquivo .env.');
}

const isLocalhost =
  typeof connectionString === 'string' &&
  /(?:localhost|127\.0\.0\.1)/i.test(connectionString);

const pool = new Pool({
  connectionString,
  ssl: isLocalhost ? false : { rejectUnauthorized: false },
  max: 10,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 10000,
});

pool.on('error', (err) => {
  console.error('[db] Erro inesperado em cliente ocioso do pool:', err.message);
});

export default pool;