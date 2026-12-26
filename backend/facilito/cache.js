import crypto from 'node:crypto';

const CACHE_TTL_MS = 6 * 60 * 60 * 1000; // 6 horas
const CACHE_MAX_ITENS = 200;
const cacheComparacoes = new Map();

export function criarChaveCache(celulares, campos, filtrosUso = []) {
  // Normaliza o conjunto de filtros: ordem não importa, sem duplicados e
  // "todas" sozinha vence as específicas. Aceita também string única/null
  // (formato antigo) por compatibilidade.
  const listaBruta = Array.isArray(filtrosUso) ? filtrosUso : filtrosUso ? [filtrosUso] : [];
  const conjunto = [...new Set(listaBruta.filter((f) => typeof f === 'string' && f))];
  const filtrosNormalizados = conjunto.includes('todas') ? ['todas'] : conjunto.sort();
  const assinatura = [...celulares]
    .sort((a, b) => a.id - b.id)
    .map((cel) => ({
      id: cel.id,
      specs: campos.map((campo) => [campo, cel.especificacoes[campo].valor, cel.especificacoes[campo].editado]),
    }));

  // Os filtros de uso fazem parte da chave: os mesmos celulares analisados
  // "para fotos" e depois "para fotos + bateria" geram resultados
  // separados. Sem filtro (lista vazia) também é diferente de "todas".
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
