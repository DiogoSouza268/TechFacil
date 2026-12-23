import crypto from 'node:crypto';

const CACHE_TTL_MS = 6 * 60 * 60 * 1000; // 6 horas
const CACHE_MAX_ITENS = 200;
const cacheComparacoes = new Map();

export function criarChaveCache(celulares, campos) {
  const assinatura = [...celulares]
    .sort((a, b) => a.id - b.id)
    .map((cel) => ({
      id: cel.id,
      specs: campos.map((campo) => [campo, cel.especificacoes[campo].valor, cel.especificacoes[campo].editado]),
    }));

  return crypto.createHash('sha256').update(JSON.stringify(assinatura)).digest('hex');
}

export function lerCache(chave) {
  const registro = cacheComparacoes.get(chave);
  if (!registro) return null;

  if (Date.now() > registro.expiraEm) {
    cacheComparacoes.delete(chave);
    return null;
  }

  // Atualiza a ordem para LRU (item usado agora vai para o final da fila)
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