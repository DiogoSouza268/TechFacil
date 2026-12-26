const PADRAO_SEM_CARGA =
  /^(?:n[ãa]o(?:\s+(?:possui|tem|informado|dispon[ií]vel|suporta))?|no|sem(?:\s+informa[çc][ãa]o)?|n\/a|n\/d|[-–—]+)\.?$/i;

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
    .filter((p) => p && !/\breverse\b/i.test(p) && !PADRAO_SEM_CARGA.test(p));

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

export function formatarCelular(celular) {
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

  const ignorarCamera = new Set(['selfie', 'gravação de vídeo', 'aspectos']);
  const traseiras = camera
    .filter((c) => !ignorarCamera.has(c?.rotulo?.toLowerCase() || ''))
    .map((c) => resumirCameraTraseira(c.rotulo, c.valor))
    .filter(Boolean)
    .join(' + ');

  const selfie = (buscarRotulo(camera, 'Selfie').split(/[|,]/).shift() ?? '')
    .trim()
    .replace(/(\d)(MP)\b/i, '$1 $2');
  const video = buscarRotulo(camera, 'Gravação de vídeo').replace(/\s*\|\s*/g, ' / ');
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