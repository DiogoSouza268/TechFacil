import fs from 'node:fs';

// === CONFIGURAÇÃO DO SEU PROJETO ===
const API_URLS = [
  'http://localhost:3000/api/celulares',
  'http://localhost:3000/api',
];
const TABELA = 'celulares';
const COLUNA_ID = 'id';
const COLUNA_IMAGEM = 'imagens';
const TIPO_COLUNA_IMAGEM = 'text'; // Opções: 'text' | 'text[]' | 'jsonb'
const ARQUIVO_SAIDA = 'atualizar_imagens.sql';

// Controle de velocidade para evitar bloqueio do GSMArena
const CONCORRENCIA = 5;
const PAUSA_MS = 100;
const BASE_GSMA = 'https://fdn2.gsmarena.com/vv/bigpic/';

const dormir = (ms) => new Promise((r) => setTimeout(r, ms));

function paraSlug(texto) {
  return texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\+/g, ' plus ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function gerarCandidatos(nome) {
  const base = paraSlug(nome);
  if (!base) return [];

  const bases = new Set([base]);

  // Prefixos de marca que o GSMArena costuma exigir
  if (base.startsWith('poco-') || base.startsWith('redmi-')) bases.add(`xiaomi-${base}`);
  if (base.startsWith('galaxy-')) bases.add(`samsung-${base}`);
  if (base.startsWith('iphone-')) bases.add(`apple-${base}`);
  if (base.startsWith('moto-')) bases.add(`motorola-${base}`);

  // Variação sem texto entre parênteses, ex.: "Modelo (2024)"
  if (nome.includes('(')) {
    const semParenteses = paraSlug(nome.replace(/\([^)]*\)/g, ' '));
    if (semParenteses) bases.add(semParenteses);
  }

  // Variação sem sufixo -4g no final
  if (base.endsWith('-4g')) {
    bases.add(base.slice(0, -3));
  }

  const candidatos = new Set();

  for (const s of bases) {
    candidatos.add(`${BASE_GSMA}${s}.jpg`);
  }

  const principais = [...bases].slice(0, 2);
  for (const s of principais) {
    candidatos.add(`${BASE_GSMA}${s}-new.jpg`);
    if (!s.endsWith('-5g') && !s.endsWith('-4g')) {
      candidatos.add(`${BASE_GSMA}${s}-5g.jpg`);
    }
    candidatos.add(`${BASE_GSMA}${s}-r.jpg`);
    candidatos.add(`${BASE_GSMA}${s}-1.jpg`);
  }

  return [...candidatos].slice(0, 8);
}

async function imagemExiste(url) {
  for (let tentativa = 0; tentativa < 2; tentativa++) {
    try {
      const res = await fetch(url, {
        method: 'HEAD',
        headers: { 'User-Agent': 'Mozilla/5.0' },
        signal: AbortSignal.timeout(8000),
      });

      if (res.status === 429) {
        await dormir(4000);
        continue;
      }

      const tipo = (res.headers.get('content-type') || '').toLowerCase();
      return res.ok && tipo.startsWith('image/');
    } catch {
      return false;
    }
  }
  return false;
}

async function encontrarImagem(nome) {
  const urls = gerarCandidatos(nome);
  for (const url of urls) {
    const ok = await imagemExiste(url);
    await dormir(PAUSA_MS);
    if (ok) return url;
  }
  return null;
}

function temUrlExterna(celular) {
  const valor = celular.imagens ?? celular.imagem ?? celular.imagemUrl ?? celular.img;
  if (Array.isArray(valor)) {
    return valor.some((v) => /^https?:\/\//i.test(String(v ?? '').trim()));
  }
  return /^https?:\/\//i.test(String(valor ?? '').trim());
}

function formatarIdSql(id) {
  if (typeof id === 'number') return String(id);
  return `'${String(id).replace(/'/g, "''")}'`;
}

function formatarImagemSql(url) {
  const segura = url.replace(/'/g, "''");
  if (TIPO_COLUNA_IMAGEM === 'text[]') {
    return `ARRAY['${segura}']`;
  }
  if (TIPO_COLUNA_IMAGEM === 'jsonb') {
    return `'["${segura.replace(/"/g, '\\"')}"]'::jsonb`;
  }
  return `'${segura}'`;
}

async function buscarCelulares() {
  for (const url of API_URLS) {
    try {
      console.log(`Tentando ler celulares em ${url}...`);
      const resp = await fetch(url);
      if (!resp.ok) continue;

      const json = await resp.json();
      const lista = Array.isArray(json) ? json : (json.celulares ?? json.dados ?? null);

      if (Array.isArray(lista)) {
        console.log(`Conectado com sucesso em ${url}\n`);
        return lista;
      }
    } catch {
      // Tenta a próxima URL
    }
  }
  throw new Error(
    `Não foi possível ler a lista de celulares em: ${API_URLS.join(' ou ')}. Confira se o backend está rodando.`,
  );
}

async function main() {
  const celulares = await buscarCelulares();

  // Avisa caso o JSON retorne 'imagens' como array enquanto o script está em 'text'
  const exemploComArray = celulares.find((c) => Array.isArray(c.imagens));
  if (exemploComArray && TIPO_COLUNA_IMAGEM === 'text') {
    console.log(
      'AVISO: A API retornou "imagens" como array. Confira se no Supabase a coluna é text[] ou jsonb.\n',
    );
  }

  const pendentes = celulares.filter((c) => !temUrlExterna(c));

  console.log(
    `Total: ${celulares.length} | Já tinham URL: ${celulares.length - pendentes.length} | Para testar: ${pendentes.length}\n`,
  );

  const encontrados = [];
  let processados = 0;
  let indice = 0;

  async function worker() {
    while (indice < pendentes.length) {
      const atual = pendentes[indice++];
      const urlValida = await encontrarImagem(atual.nome || '');

      if (urlValida) {
        encontrados.push({ id: atual.id, nome: atual.nome, url: urlValida });
      }

      processados++;
      if (processados % 50 === 0 || processados === pendentes.length) {
        console.log(
          `[${processados}/${pendentes.length}] Encontradas: ${encontrados.length} | Sem foto: ${processados - encontrados.length}`,
        );
      }
    }
  }

  await Promise.all(Array.from({ length: CONCORRENCIA }, worker));

  const linhasSql = [
    'BEGIN;',
    ...encontrados.map(
      ({ id, url }) =>
        `UPDATE ${TABELA} SET ${COLUNA_IMAGEM} = ${formatarImagemSql(url)} WHERE ${COLUNA_ID} = ${formatarIdSql(id)};`,
    ),
    'COMMIT;',
    '',
  ];

  fs.writeFileSync(ARQUIVO_SAIDA, linhasSql.join('\n'), 'utf8');

  console.log(`\nConcluído! Arquivo gerado: ${ARQUIVO_SAIDA}`);
  console.log(`Total de UPDATEs prontos para o SQL Editor: ${encontrados.length}`);
}

main().catch((erro) => {
  console.error('Erro:', erro.message);
  process.exit(1);
});