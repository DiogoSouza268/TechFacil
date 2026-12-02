import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import rateLimit from 'express-rate-limit';
import { registrarRotaFacilito } from './facilito.js';
import pool from './db.js';

const app = express();
const port = Number(process.env.PORT || 3000);

const openRouterApiKey = process.env.OPENROUTER_API_KEY;

const modelosFacilito = (process.env.OPENROUTER_MODELS || '')
  .split(',')
  .map((modelo) => modelo.trim())
  .filter(Boolean);

const frontendOrigins = (process.env.FRONTEND_ORIGIN || 'http://localhost:4200')
  .split(',')
  .map((origem) => origem.trim())
  .filter(Boolean);

app.disable('x-powered-by');

app.use(express.json({ limit: '20kb' }));
app.use(cors({ origin: frontendOrigins }));

// Limita as chamadas gerais ao backend.
app.use(
  '/api',
  rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 60,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: {
      error: 'Muitas requisições. Aguarde um pouco e tente novamente.',
    },
  }),
);

// Verifica se o backend está ativo.
app.get('/health', (_req, res) => {
  res.json({
    status: 'ok',
    service: 'techfacil-backend',
  });
});

function buscarRotulo(lista = [], ...rotulos) {
  const alvos = rotulos.map((r) => r.toLowerCase());
  const item = lista.find((i) => alvos.includes(i.rotulo?.toLowerCase()));
  return item ? item.valor : '';
}

function resumirCameraTraseira(rotulo = '', valor = '') {
  const mp = valor
    .split(/[|,]/)[0]
    .trim()
    .replace(/(\d)(MP)\b/i, '$1 $2');
  const extras = [];
  const tipo = rotulo.toLowerCase();

  if (tipo.includes('ultrawide')) extras.push('ultrawide');
  else if (tipo.includes('telefoto') || tipo.includes('telephoto')) extras.push('telefoto');
  else if (tipo.includes('macro')) extras.push('macro');
  else if (tipo.includes('profundidade') || tipo.includes('depth')) extras.push('profundidade');
  else if (tipo.includes('auxiliary')) extras.push('auxiliar');

  const zoom = valor.match(/(\d+(?:[.,]\d+)?x)\s*(?:optical\s*zoom|zoom\s*óptico)/i);
  if (zoom) extras.push(`zoom ${zoom[1]}`);
  if (/\bOIS\b/i.test(valor)) extras.push('OIS');

  return extras.length ? `${mp} (${extras.join(', ')})` : mp;
}

function resumirCarregamento(valor = '', tipo = 'fio') {
  if (!valor) return '';

  const partes = valor
    .split(/[|,;]/)
    .map((p) => p.trim())
    .filter((p) => p && !/\breverse\b/i.test(p));

  if (!partes.length) return '';

  const filtradas =
    tipo === 'sem-fio'
      ? partes.filter((p) => /\bwireless\b/i.test(p) || !/\bwired\b/i.test(p))
      : partes.filter((p) => !/\bwireless\b/i.test(p));

  if (!filtradas.length) return '';

  const potencia = filtradas.find((p) => /\d+(?:[.,]\d+)?\s*W\b/i.test(p));
  const tempo = filtradas.find((p) => /%/.test(p));

  const limpar = (txt) =>
    txt
      .replace(/\s*(?:wired|wireless)\b/gi, '')
      .replace(/\bin\b/gi, 'em')
      .replace(/\s+/g, ' ')
      .trim();

  const sufixo = tipo === 'fio' ? 'com fio' : 'sem fio';

  if (potencia) return `${limpar(potencia)} ${sufixo}`;
  if (tempo) return `${limpar(tempo)} (${sufixo})`;
  return `${limpar(filtradas[0])} ${sufixo}`;
}

function montarSpecs(celular) {
  const dt = celular.detalhesTecnicos || {};
  const versaoBase = (celular.versoes && celular.versoes[0]) || {};

  const cameras = dt.camera || [];
  const ignorarCamera = new Set(['selfie', 'gravação de vídeo', 'aspectos']);
  const traseiras = cameras
    .filter((c) => !ignorarCamera.has(c.rotulo?.toLowerCase() || ''))
    .map((c) => resumirCameraTraseira(c.rotulo, c.valor))
    .filter(Boolean)
    .join(' + ');

  const selfie = buscarRotulo(cameras, 'Selfie')
    .split(/[|,]/)
    .shift()
    .trim()
    .replace(/(\d)(MP)\b/i, '$1 $2');
  const video = buscarRotulo(cameras, 'Gravação de vídeo').replace(/\s*\|\s*/g, ' / ');
  const resumoCamera = traseiras
    ? `${traseiras} (traseiras)${selfie ? ` | ${selfie} (frontal)` : ''}${video ? ` | Vídeo: ${video}` : ''}`
    : '';

  const tamanhoTela = buscarRotulo(dt.tela, 'Tamanho').replace('polegadas', 'pol');
  const tipoTela = buscarRotulo(dt.tela, 'Tipo e fluidez').replace(/\s*\|\s*/g, ' / ');
  const resolucaoBrilho = buscarRotulo(dt.tela, 'Resolução e brilho', 'Resolução').replace(
    /\s*\|\s*/g,
    ' | ',
  );
  const resumoTela =
    [tamanhoTela, tipoTela, resolucaoBrilho].filter(Boolean).join(' | ') ||
    buscarRotulo(dt.tela, 'Tela');

  const capacidadeBateria =
    buscarRotulo(dt.bateria, 'Capacidade') || buscarRotulo(dt.bateria, 'Tipo', 'Bateria');

  const cargaGeral = buscarRotulo(dt.bateria, 'Carregamento');
  const cargaFioRaw = buscarRotulo(dt.bateria, 'Carregamento com fio') || cargaGeral;
  const cargaSemFioRaw =
    buscarRotulo(dt.bateria, 'Carregamento sem fio') ||
    cargaGeral.split(/[|,;]/).find((p) => /\bwireless\b/i.test(p) && !/\breverse\b/i.test(p)) ||
    '';

  const resumoBateria = [
    capacidadeBateria,
    resumirCarregamento(cargaFioRaw, 'fio'),
    resumirCarregamento(cargaSemFioRaw, 'sem-fio'),
  ]
    .filter(Boolean)
    .join(' | ');

  return {
    armazenamento: versaoBase.armazenamento || '',
    ram: versaoBase.ram || '',
    bateria: resumoBateria,
    processador: buscarRotulo(dt.processador, 'Chipset'),
    gpu: buscarRotulo(dt.processador, 'GPU'),
    tela: resumoTela,
    camera: resumoCamera,
  };
}

// Busca os celulares cadastrados no PostgreSQL.
app.get('/api/celulares', async (_req, res) => {
  try {
    const resultado = await pool.query(`
      SELECT
        id,
        nome,
        imagem,
        specs,
        detalhes_tecnicos AS "detalhesTecnicos",
        versoes
      FROM celulares
      ORDER BY id ASC
    `);

    const celulares = resultado.rows.map((celular) => ({
      ...celular,
      specs: montarSpecs(celular),
    }));

    res.json(celulares);
  } catch (erro) {
    console.error('Erro ao buscar celulares:', erro);
    res.status(500).json({ erro: 'Não foi possível carregar o catálogo.' });
  }
});

// Registra a rota do Facilito.AI com OpenRouter.
registrarRotaFacilito(app, {
  apiKey: openRouterApiKey,
  modelos: modelosFacilito,
});

// Tratamento geral de erros.
app.use((error, _req, res, _next) => {
  console.error('[backend]', error.message);

  const statusCode = Number.isInteger(error.statusCode) ? error.statusCode : 502;

  const message =
    error.name === 'TimeoutError' || error.name === 'AbortError'
      ? 'A consulta demorou para responder. Tente novamente mais tarde.'
      : error.message || 'Não foi possível concluir a solicitação.';

  res.status(statusCode).json({
    error: message,
  });
});

app.listen(port, () => {
  console.log(`TechFácil backend ativo em http://localhost:${port}`);

  console.log(`Origens Angular permitidas: ${frontendOrigins.join(', ')}`);

  if (!openRouterApiKey) {
    console.warn('ATENÇÃO: configure OPENROUTER_API_KEY no arquivo .env.');
  }

  if (modelosFacilito.length === 0) {
    console.warn('ATENÇÃO: configure OPENROUTER_MODELS no arquivo .env.');
  }
});
