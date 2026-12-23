import express from 'express';
import cors from 'cors';
import rateLimit from 'express-rate-limit';
import { config } from './config.js';
import { fecharPool } from './db.js';
import celularesRoutes from './routes/celulares.routes.js';
import facilitoRoutes from './facilito/facilito.routes.js';

const app = express();

app.disable('x-powered-by');
app.set('trust proxy', 1);

app.use(cors({ origin: config.frontendOrigins }));
app.use(express.json({ limit: '100kb' }));

// Limita as chamadas gerais ao backend.
app.use(
  '/api',
  rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 200,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: {
      error: 'Muitas requisições. Aguarde um pouco e tente novamente.',
    },
  }),
);

app.get('/health', (_req, res) => {
  res.json({
    status: 'ok',
    service: 'techfacil-backend',
  });
});

app.use('/api/celulares', celularesRoutes);
app.use('/api/facilito', facilitoRoutes);

// Tratamento geral de erros.
app.use((error, _req, res, next) => {
  if (res.headersSent) {
    return next(error);
  }

  console.error('[backend]', error.message);

  const statusBruto = Number.isInteger(error.statusCode)
    ? error.statusCode
    : Number.isInteger(error.status)
      ? error.status
      : 500;

  const statusCode = statusBruto >= 400 && statusBruto <= 599 ? statusBruto : 500;

  const message =
    error.type === 'entity.too.large'
      ? 'Os dados enviados excedem o tamanho máximo permitido.'
      : error.type === 'entity.parse.failed'
        ? 'O formato dos dados enviados é inválido.'
        : error.name === 'TimeoutError' || error.name === 'AbortError'
          ? 'A consulta demorou para responder. Tente novamente mais tarde.'
          : statusCode < 500 && error.message
            ? error.message
            : 'Não foi possível concluir a solicitação.';

  res.status(statusCode).json({ error: message });
});

const server = app.listen(config.port, () => {
  console.log(`TechFácil backend ativo em http://localhost:${config.port}`);
  console.log(`Origens Angular permitidas: ${config.frontendOrigins.join(', ')}`);

  if (!config.openRouterApiKey) {
    console.warn('ATENÇÃO: configure OPENROUTER_API_KEY no arquivo .env.');
  }

  if (config.modelosFacilito.length === 0) {
    console.warn('ATENÇÃO: configure OPENROUTER_MODELS no arquivo .env.');
  }

  if (config.modelosTemPago) {
    console.warn('ATENÇÃO: há modelo não gratuito em OPENROUTER_MODELS.');
  }
});

let encerrando = false;

function encerrarServidor(sinal) {
  if (encerrando) return;
  encerrando = true;

  console.log(`[backend] Sinal ${sinal} recebido. Encerrando servidor...`);

  const forcarSaida = setTimeout(() => {
    console.error('[backend] Tempo limite de encerramento atingido. Forçando saída.');
    process.exit(1);
  }, 10000);
  forcarSaida.unref();

  server.close(async () => {
    try {
      await fecharPool();
      console.log('[backend] Pool do PostgreSQL encerrado.');
      process.exit(0);
    } catch (erro) {
      console.error('[backend] Erro ao fechar pool:', erro.message);
      process.exit(1);
    }
  });

  server.closeIdleConnections?.();
}

process.on('SIGINT', () => encerrarServidor('SIGINT'));
process.on('SIGTERM', () => encerrarServidor('SIGTERM'));