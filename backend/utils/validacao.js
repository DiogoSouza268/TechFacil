export const MAX_PG_INT = 2147483647;

export function parseIdInteiroPositivo(valor) {
  if (typeof valor === 'string') {
    const limpo = valor.trim();
    if (!/^\d+$/.test(limpo)) return null;
    valor = Number(limpo);
  }

  if (!Number.isSafeInteger(valor) || valor <= 0 || valor > MAX_PG_INT) {
    return null;
  }

  return valor;
}

export function textoSeguro(valor, maximo = 300) {
  return typeof valor === 'string' ? valor.trim().replace(/\s+/g, ' ').slice(0, maximo) : '';
}

export function escaparLike(texto) {
  return texto.replace(/[%_\\]/g, '\\$&');
}