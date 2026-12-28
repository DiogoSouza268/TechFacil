import crypto from 'node:crypto';

const CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const CACHE_MAX_ITENS = 200;
const cacheComparacoes = new Map();

export function criarChaveCache(celulares, campos, filtrosUso = []) {
  const listaBruta = Array.isArray(filtrosUso) ? filtrosUso : filtrosUso ? [filtrosUso] : [];
  const conjunto = [...new Set(listaBruta.filter((f) => typeof f === 'string' && f))];
  const filtrosNormalizados = conjunto.includes('todas') ? ['todas'] : conjunto.sort();
  const assinatura = [...celulares]
    .sort((a, b) => a.id - b.id)
    .map((cel) => ({
      id: cel.id,
      specs: campos.map((campo) => [campo, cel.especificacoes[campo].valor, cel.especificacoes[campo].editado]),
    }));

  return crypto
    .createHash('sha256')
    .update(JSON.stringify({ filtrosUso: filtrosNormalizados, celulares: assinatura }))
    .digest('hex');
}

export function lerCache(chave) {
  const registro = cacheComparacoes.get(chave);
  if (!registro) return null;

  if (Date.now() > registro.expiraEm) {
    cacheComparacoes.delete(chave);
    return null;
  }

  cacheComparacoes.delete(chave);
  cacheComparacoes.set(chave, registro);

  return registro.resposta;
}

export function salvarCache(chave, resposta) {
  if (cacheComparacoes.has(chave)) {
    cacheComparacoes.delete(chave);
  } else if (cacheComparacoes.size >= CACHE_MAX_ITENS) {
    const menosUsada = cacheComparacoes.keys().next().value;
    if (menosUsada) cacheComparacoes.delete(menosUsada);
  }

  cacheComparacoes.set(chave, {
    resposta,
    expiraEm: Date.now() + CACHE_TTL_MS,
  });
}
