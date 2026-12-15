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
  .map((origem) => origem.trim().replace(/\/+$/, ''))
  .filter(Boolean);

app.disable('x-powered-by');
app.set('trust proxy', 1);

app.use(express.json({ limit: '100kb' }));
app.use(cors({ origin: frontendOrigins }));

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

// Verifica se o backend está ativo.
app.get('/health', (_req, res) => {
  res.json({
    status: 'ok',
    service: 'techfacil-backend',
  });
});

function buscarRotulo(lista = [], ...rotulos) {
  if (!Array.isArray(lista)) return '';
  const alvos = rotulos.map((r) => r.toLowerCase());
  const item = lista.find((i) => alvos.includes(i?.rotulo?.toLowerCase()));
  return item?.valor != null ? String(item.valor) : '';
}

function resumirCameraTraseira(rotulo = '', valor = '') {
  const mp = String(valor)
    .split(/[|,]/)[0]
    .trim()
    .replace(/(\d)(MP)\b/i, '$1 $2');
  const extras = [];
  const tipo = String(rotulo).toLowerCase();

  if (tipo.includes('ultrawide')) extras.push('ultrawide');
  else if (tipo.includes('telefoto') || tipo.includes('telephoto')) extras.push('telefoto');
  else if (tipo.includes('macro')) extras.push('macro');
  else if (tipo.includes('profundidade') || tipo.includes('depth')) extras.push('profundidade');
  else if (tipo.includes('auxiliary')) extras.push('auxiliar');

  const zoom = String(valor).match(/(\d+(?:[.,]\d+)?x)\s*(?:optical\s*zoom|zoom\sóptico)/i);
  if (zoom) extras.push(`zoom ${zoom[1]}`);
  if (/\bOIS\b/i.test(valor)) extras.push('OIS');

  return extras.length ? `${mp} (${extras.join(', ')})` : mp;
}

function resumirCarregamento(valor = '', tipo = 'fio') {
  if (!valor) return '';

  const partes = String(valor)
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

function normalizarListaDetalhes(lista) {
  return Array.isArray(lista) ? lista : [];
}

function formatarCelular(celular) {
  const versoes = Array.isArray(celular.versoes) ? celular.versoes : [];
  const processador = normalizarListaDetalhes(celular.processador);
  const tela = normalizarListaDetalhes(celular.tela);
  const bateria = normalizarListaDetalhes(celular.bateria);
  const camera = normalizarListaDetalhes(celular.camera);
  const recursosExtras = normalizarListaDetalhes(celular.recursosExtras);
  const gpu =
    typeof celular.gpu === 'string' && celular.gpu.trim()
      ? celular.gpu.trim()
      : buscarRotulo(processador, 'GPU');
  const faixaPreco = typeof celular.faixaPreco === 'string' ? celular.faixaPreco.trim() : '';

  const versaoBase = versoes[0] || {};

  const cameras = camera;
  const ignorarCamera = new Set(['selfie', 'gravação de vídeo', 'aspectos']);
  const traseiras = cameras
    .filter((c) => !ignorarCamera.has(c?.rotulo?.toLowerCase() || ''))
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

  const tamanhoTela = buscarRotulo(tela, 'Tamanho').replace('polegadas', 'pol');
  const tipoTela = buscarRotulo(tela, 'Tipo e fluidez').replace(/\s*\|\s*/g, ' / ');
  const resolucaoBrilho = buscarRotulo(tela, 'Resolução e brilho', 'Resolução').replace(
    /\s*\|\s*/g,
    ' | ',
  );
  const resumoTela =
    [tamanhoTela, tipoTela, resolucaoBrilho].filter(Boolean).join(' | ') ||
    buscarRotulo(tela, 'Tela');

  const capacidadeBateria =
    buscarRotulo(bateria, 'Capacidade') || buscarRotulo(bateria, 'Tipo', 'Bateria');

  const cargaGeral = buscarRotulo(bateria, 'Carregamento');
  const cargaFioRaw = buscarRotulo(bateria, 'Carregamento com fio') || cargaGeral;
  const cargaSemFioRaw =
    buscarRotulo(bateria, 'Carregamento sem fio') ||
    cargaGeral.split(/[|,;]/).find((p) => /\bwireless\b/i.test(p) && !/\breverse\b/i.test(p)) ||
    '';

  const resumoBateria = [
    capacidadeBateria,
    resumirCarregamento(cargaFioRaw, 'fio'),
    resumirCarregamento(cargaSemFioRaw, 'sem-fio'),
  ]
    .filter(Boolean)
    .join(' | ');

  const specs = {
    armazenamento: versaoBase.armazenamento || '',
    ram: versaoBase.ram || '',
    bateria: resumoBateria,
    processador: buscarRotulo(processador, 'Chipset'),
    gpu,
    tela: resumoTela,
    camera: resumoCamera,
    faixaPreco,
    recursosExtras: recursosExtras.map((r) => `${r.rotulo}: ${r.valor}`).join(' | '),
  };

  return {
    id: celular.id,
    nome: celular.nome,
    imagem: celular.imagem,
    versoes,
    processador,
    gpu,
    tela,
    bateria,
    camera,
    recursosExtras,
    faixaPreco,
    specs,
  };
}

// Busca sugestões ou lista celulares cadastrados no PostgreSQL.
app.get('/api/celulares', async (req, res) => {
  try {
    const busca = typeof req.query.busca === 'string' ? req.query.busca.trim() : '';
    const limiteParam = Number.parseInt(String(req.query.limite ?? ''), 10);
    const limite =
      Number.isInteger(limiteParam) && limiteParam > 0 ? Math.min(limiteParam, 50) : null;

    if (req.query.resumo === '1') {
          const resultado = await pool.query(`
            SELECT id, nome, imagem
            FROM celulares
            ORDER BY nome ASC
          `);
          return res.json(resultado.rows);
        }

    if (busca) {
      const parametros = [`%${busca}%`];
      let sql = `
        SELECT id, nome, imagem
        FROM celulares
        WHERE nome ILIKE $1
        ORDER BY nome ASC
      `;

      if (limite !== null) {
        parametros.push(limite);
        sql += ` LIMIT $2`;
      }

      const resultado = await pool.query(sql, parametros);
      return res.json(resultado.rows);
    }

    const parametros = [];
    let sql = `
      SELECT
        id,
        nome,
        imagem,
        versoes,
        processador,
        gpu,
        tela,
        bateria,
        camera,
        recursos_extras AS "recursosExtras",
        faixa_preco AS "faixaPreco"
      FROM celulares
      ORDER BY id ASC
    `;

    if (limite !== null) {
      parametros.push(limite);
      sql += ` LIMIT $1`;
    }

    const resultado = await pool.query(sql, parametros);
    const celulares = resultado.rows.map((celular) => formatarCelular(celular));

    return res.json(celulares);
  } catch (erro) {
    console.error('Erro ao buscar celulares:', erro);
    return res.status(500).json({ error: 'Não foi possível carregar o catálogo.' });
  }
});

// Busca os detalhes completos de um celular específico pelo ID.
app.get('/api/celulares/:id', async (req, res) => {
  const id = Number.parseInt(req.params.id, 10);

  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: 'ID de celular inválido.' });
  }

  try {
    const resultado = await pool.query(
      `
      SELECT
        id,
        nome,
        imagem,
        versoes,
        processador,
        gpu,
        tela,
        bateria,
        camera,
        recursos_extras AS "recursosExtras",
        faixa_preco AS "faixaPreco"
      FROM celulares
      WHERE id = $1
      `,
      [id],
    );

    if (resultado.rows.length === 0) {
      return res.status(404).json({ error: 'Celular não encontrado.' });
    }

    return res.json(formatarCelular(resultado.rows[0]));
  } catch (erro) {
    console.error('Erro ao buscar detalhes do celular:', erro);
    return res.status(500).json({ error: 'Não foi possível carregar os detalhes do celular.' });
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

  const statusCode = Number.isInteger(error.statusCode)
    ? error.statusCode
    : Number.isInteger(error.status)
      ? error.status
      : 502;

  const message =
    error.type === 'entity.too.large'
      ? 'Os dados enviados excedem o tamanho máximo permitido.'
      : error.name === 'TimeoutError' || error.name === 'AbortError'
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
