import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import pool from '../db.js';
import { config } from '../config.js';
import { parseIdInteiroPositivo, textoSeguro } from '../utils/validacao.js';
import { INSTRUCOES_FACILITO } from './prompt.js';
import { criarChaveCache, lerCache, salvarCache } from './cache.js';

const router = Router();

const CARACTERISTICAS = {
  processador: 'CPU',
  gpu: 'GPU',
  ram: 'RAM',
  armazenamento: 'Arm',
  tela: 'Tela',
  bateria: 'Bat',
  camera: 'Cam',
  recursosExtras: 'Extras',
};

const CAMPOS_CARACTERISTICAS = Object.keys(CARACTERISTICAS);
const MINIMO_ESPECIFICACOES = 3;

// Filtros de uso escolhidos nos botões da Home (pode marcar mais de um).
// Cada filtro leva a frase do usuário e a regra de prioridade em palavras
// (sem pontos nem pesos numéricos). "todas" é exclusiva e é o único caso
// de peso igual. A ordem das chaves é a ordem estável dos conjuntos.
const FILTROS_USO = {
  jogos: {
    rotulo: 'Para jogos',
    frase: 'Quero um celular voltado para jogos',
    principal:
      'desempenho para jogos: placa de vídeo (GPU) e processador (CPU), julgados juntos.',
    importante:
      'memória RAM e fluidez da tela (Hz e resposta ao toque). Na categoria Tela, olhe principalmente a fluidez, não o tamanho.',
  },
  fotos: {
    rotulo: 'Para fotos e vídeos',
    frase: 'Quero um celular voltado para tirar fotos e gravar vídeos',
    principal:
      'qualidade de fotos e vídeos considerando TODAS as câmeras juntas: principal, ultra-wide, telefoto/zoom, macro, frontal/selfie e a gravação de vídeo. Nunca julgue só pela câmera frontal nem só pelos megapixels; considere também sensor, abertura, estabilização e zoom.',
    importante:
      'armazenamento, para guardar muitas fotos e vídeos sem precisar apagar.',
  },
  espaco: {
    rotulo: 'Muito espaço para guardar',
    frase: 'Quero um celular com bastante espaço para guardar minhas coisas',
    principal:
      'armazenamento interno (categoria Arm), para guardar fotos, vídeos e aplicativos sem precisar apagar.',
    importante:
      'cartão de memória microSD, quando informado em Extras, como bônus/desempate — ele não substitui o espaço interno.',
  },
  bateria: {
    rotulo: 'Bateria que dura o dia todo',
    frase: 'Quero um celular com bateria que dure o dia todo',
    principal:
      'capacidade da bateria (mAh), para passar o dia longe da tomada. Nunca invente horas de uso.',
    importante:
      'velocidade de carregamento, com ou sem fio, como secundário/desempate — carregamento rápido não compensa uma bateria claramente menor.',
  },
  tela: {
    rotulo: 'Tela grande e fácil de ler',
    frase: 'Quero um celular com tela grande e fácil de ler',
    principal:
      'tamanho da tela em polegadas e brilho/legibilidade, inclusive sob o sol (categoria Tela).',
    importante:
      'fluidez (Hz) e tipo de painel, como secundários neste filtro.',
  },
  todas: {
    rotulo: 'Quero todas as opções',
    frase: 'Quero todas as opções, um celular bom no conjunto',
  },
};

// Aceita a lista nova (filtrosUso: ['fotos', 'bateria']) e também o
// formato antigo de string única (filtroUso: 'fotos'), que vira lista de 1.
// Só valores conhecidos, sem duplicados, em ordem estável; se "todas"
// vier junto de específicas, "todas" vence e vai sozinha.
function validarFiltrosUso(valor) {
  const listaBruta = Array.isArray(valor) ? valor : typeof valor === 'string' ? [valor] : [];
  const conjunto = new Set(
    listaBruta.filter((item) => typeof item === 'string' && Object.hasOwn(FILTROS_USO, item)),
  );

  if (conjunto.has('todas')) return ['todas'];

  return Object.keys(FILTROS_USO).filter((chave) => conjunto.has(chave));
}

const ROTULOS_AVISO = {
  processador: 'desempenho principal (processador)',
  gpu: 'desempenho gráfico',
  ram: 'memória para aplicativos',
  armazenamento: 'espaço interno',
  tela: 'tela',
  bateria: 'bateria',
  camera: 'câmeras',
  recursosExtras: 'recursos extras',
};

const PADRAO_VALOR_VAZIO =
  /^(?:n[ãa]o informado|n\/a|n\/d|sem informa[çc][ãa]o|n[ãa]o dispon[ií]vel|indispon[ií]vel|[-–—]+)\.?$/i;

const limiteFacilito = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: {
    error: 'O Facilito recebeu muitas solicitações. Aguarde alguns minutos e tente novamente.',
  },
});

function ehValorVazio(texto) {
  return !texto || PADRAO_VALOR_VAZIO.test(texto);
}

function limparEspecificacao(campo, valorBruto) {
  const limpo = typeof valorBruto === 'string' ? valorBruto.trim().replace(/\s+/g, ' ') : '';
  if (ehValorVazio(limpo)) return '';

  const limite = campo === 'recursosExtras' ? 700 : campo === 'camera' ? 600 : 320;
  const marcador = 'Detalhes técnicos:';
  const indice = limpo.indexOf(marcador);

  if (indice < 0) return limpo.slice(0, limite);

  const resumoBruto = limpo.slice(0, indice).replace(/\.\s*$/, '').trim();
  const detalhesBrutos = limpo.slice(indice + marcador.length).trim();

  const resumo = ehValorVazio(resumoBruto) ? '' : resumoBruto;
  const detalhes = ehValorVazio(detalhesBrutos) ? '' : detalhesBrutos;

  const escolhido = campo === 'camera' ? resumo || detalhes : detalhes || resumo;
  return escolhido.slice(0, limite);
}

function normalizarEspecificacao(campo, entrada) {
  const dado = entrada && typeof entrada === 'object' && !Array.isArray(entrada) ? entrada : {};
  return {
    valor: limparEspecificacao(campo, dado.valor),
    editado: dado.fonte === 'usuario',
  };
}

function validarCelularesRecebidos(aparelhosRecebidos) {
  if (
    !Array.isArray(aparelhosRecebidos) ||
    aparelhosRecebidos.length < 2 ||
    aparelhosRecebidos.length > 3
  ) {
    return { erro: 'Selecione entre dois e três celulares para comparar.' };
  }

  const ids = new Set();
  const celulares = [];

  for (const aparelho of aparelhosRecebidos) {
    const id = parseIdInteiroPositivo(aparelho?.id);

    if (!id) {
      return { erro: 'Um dos celulares possui um identificador inválido.' };
    }

    if (ids.has(id)) {
      return { erro: 'A comparação contém celulares duplicados.' };
    }

    ids.add(id);

    const entrada =
      aparelho.especificacoes &&
      typeof aparelho.especificacoes === 'object' &&
      !Array.isArray(aparelho.especificacoes)
        ? aparelho.especificacoes
        : {};

    const especificacoes = {};
    let camposPreenchidos = 0;

    for (const campo of CAMPOS_CARACTERISTICAS) {
      const spec = normalizarEspecificacao(campo, entrada[campo]);
      if (spec.valor) camposPreenchidos++;
      especificacoes[campo] = spec;
    }

    if (camposPreenchidos < MINIMO_ESPECIFICACOES) {
      return {
        erro: 'Um dos celulares selecionados não tem informações suficientes para uma comparação confiável.',
      };
    }

    celulares.push({ id, nome: '', especificacoes });
  }

  return { celulares, ids };
}

function montarInstrucaoFiltro(filtrosUso) {
  if (!Array.isArray(filtrosUso) || filtrosUso.length === 0) return '';

  if (filtrosUso.includes('todas')) {
    const config = FILTROS_USO.todas;
    return [
      'FILTRO DE USO ESCOLHIDO PELO USUÁRIO.',
      `O usuário disse: "${config.frase}".`,
      'Neste caso, todas as categorias têm exatamente o mesmo peso: recomende pelo equilíbrio geral do conjunto, sem dar prioridade a nenhuma categoria.',
      'O "placar" continua sendo só o registro da contagem de vitórias por categoria (1 por categoria vencida; empate ou N/A vale 0), e a classificacao segue esse equilíbrio.',
    ].join('\n');
  }

  const configs = filtrosUso.map((filtro) => FILTROS_USO[filtro]);
  const frases = configs.map((config) => `"${config.frase}"`).join(' e também ');
  const prioridades = configs.flatMap((config) => [
    `Prioridade principal (${config.rotulo}): ${config.principal}`,
    `Importante também (${config.rotulo}): ${config.importante}`,
  ]);

  return [
    'FILTROS DE USO ESCOLHIDOS PELO USUÁRIO.',
    `O usuário disse: ${frases}.`,
    ...prioridades,
    'Todos os focos escolhidos mandam juntos nesta análise: julgue o aparelho pelo conjunto desses focos, sem ignorar nenhum deles.',
    'As demais categorias só desempatam quando os focos estiverem parecidos entre os aparelhos.',
    'Considere o tamanho da diferença nos focos: muito melhor nos focos pesa mais que um pouquinho melhor. Nunca recomende um aparelho claramente pior nos focos escolhidos só porque ele venceu categorias secundárias.',
    'O "placar" é apenas o registro da contagem de vitórias por categoria (1 por categoria vencida; empate ou N/A vale 0; categoria em CATEGORIAS NAO COMPARAVEIS não pontua para ninguém). A classificacao segue esta prioridade dos filtros, e não necessariamente o total do placar.',
    'Nas justificativas, mencione esses focos em linguagem simples (sem siglas), explicando o benefício prático para esses usos. Não cite preço nem invente dados.',
  ].join('\n');
}

function montarEntradaCompacta(celulares, filtrosUso = []) {
  const referencias = new Map();

  const naoComparaveis = Object.entries(CARACTERISTICAS)
    .filter(([campo]) => celulares.some((cel) => !cel.especificacoes[campo]?.valor))
    .map(([, rotulo]) => rotulo);

  const blocos = celulares.map((celular, indice) => {
    const n = indice + 1;
    const referencia = `C${n}`;
    referencias.set(referencia, celular.id);

    const specs = Object.entries(CARACTERISTICAS)
      .map(([campo, rotulo]) => {
        const dado = celular.especificacoes[campo];
        if (!dado?.valor) return `- ${rotulo}: [NAO INFORMADO - proibido comparar]`;
        return `- ${rotulo}: ${dado.valor}${dado.editado ? ' (editado)' : ''}`;
      })
      .join('\n');

    return `${referencia} (marcador {{${referencia}}}):\n${specs}`;
  });

  const avisoRodape =
    naoComparaveis.length > 0
      ? `\n\nCATEGORIAS NAO COMPARAVEIS (marque "N/A" na analise e NAO cite como vantagem ou desvantagem nas justificativas): ${naoComparaveis.join(', ')}`
      : '';

  const instrucaoFiltro = montarInstrucaoFiltro(filtrosUso);
  const cabecalhoFiltro = instrucaoFiltro ? `${instrucaoFiltro}\n\n` : '';

  const marcadores = celulares.map((_, indice) => `C${indice + 1}`).join(' e ');
  const cabecalhoQuantidade =
    `São exatamente ${celulares.length} aparelhos nesta comparação: ${marcadores}. ` +
    `A "classificacao" deve ter exatamente ${celulares.length} itens, um para cada aparelho. ` +
    `É proibido inventar outro aparelho ou citar marcador que não seja ${marcadores}.\n\n`;

  return {
    referencias,
    entrada: cabecalhoQuantidade + cabecalhoFiltro + blocos.join('\n\n') + avisoRodape,
  };
}

async function consultarOpenRouter(entrada) {
  const response = await fetch('https://openrouter.ai/api/v1/responses', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${config.openRouterApiKey}`,
      'Content-Type': 'application/json',
      'X-Title': 'TechFacil',
    },
    body: JSON.stringify({
      models: config.modelosFacilito,
      instructions: INSTRUCOES_FACILITO,
      input: entrada,
      reasoning: { effort: 'none' },
      temperature: 0,
      max_output_tokens: 3000,
    }),
    signal: AbortSignal.timeout(45000),
  });

  const dadosResposta = await response.json().catch(() => null);

  if (!response.ok || dadosResposta?.error) {
    const statusErro = !response.ok
      ? response.status
      : Number(dadosResposta?.error?.code) || 502;

    console.error('[OpenRouter]', {
      status: statusErro,
      erro: dadosResposta?.error || dadosResposta,
    });

    if (statusErro === 401 || statusErro === 403) {
      return {
        status: 502,
        erro: 'O serviço de comparação não conseguiu autenticar. Verifique a configuração e tente novamente.',
      };
    }

    if (statusErro === 429) {
      return {
        status: 503,
        erro: 'Os modelos gratuitos estão temporariamente ocupados ou atingiram seus limites. Tente novamente mais tarde.',
      };
    }

    return {
      status: 502,
      erro: 'Não foi possível concluir a comparação neste momento. Tente novamente mais tarde.',
    };
  }

  return { dadosResposta };
}

function extrairTextoResposta(dados) {
  if (typeof dados?.output_text === 'string' && dados.output_text.trim()) {
    return dados.output_text.trim();
  }

  const saida = Array.isArray(dados?.output) ? dados.output : [];

  for (const item of [...saida].reverse()) {
    if (item?.type !== 'message' || !Array.isArray(item.content)) continue;

    const textoBloco = item.content
      .filter((bloco) => bloco?.type === 'output_text' && typeof bloco.text === 'string')
      .map((bloco) => bloco.text)
      .join('')
      .trim();

    if (textoBloco) return textoBloco;
  }

  return '';
}

function jsonDaResposta(texto) {
  if (typeof texto !== 'string' || !texto.trim()) {
    throw new Error('A resposta recebida está vazia.');
  }

  const textoLimpo = texto
    .replace(/```json/gi, '')
    .replace(/```/g, '')
    .trim();

  const inicio = textoLimpo.indexOf('{');
  const fim = textoLimpo.lastIndexOf('}');

  if (inicio < 0 || fim <= inicio) {
    throw new Error('A resposta não contém um objeto JSON válido.');
  }

  return JSON.parse(textoLimpo.slice(inicio, fim + 1));
}

function normalizarReferencia(valor) {
  if (typeof valor !== 'string') return '';
  const limpo = valor.replace(/[{}\[\]]/g, '').trim();
  const match = limpo.match(/^(?:C|CELULAR[_\s]*)(\d+)$/i);
  return match ? `C${match[1]}` : limpo.toUpperCase();
}

function normalizarClassificacao(resultado) {
  if (!resultado || !Array.isArray(resultado.classificacao)) return;

  resultado.classificacao = resultado.classificacao.map((item) => {
    if (!item || typeof item !== 'object') return item;

    const posicaoNum =
      typeof item.posicao === 'string'
        ? Number(item.posicao.replace(/[º°]/g, '').trim())
        : item.posicao;

    return {
      ...item,
      celular: normalizarReferencia(item.celular),
      posicao: Number.isInteger(posicaoNum) ? posicaoNum : item.posicao,
    };
  });
}

function validarResultado(resultado, referencias, quantidadeCelulares) {
  if (!resultado || !Array.isArray(resultado.classificacao)) return false;
  if (resultado.classificacao.length !== quantidadeCelulares) return false;

  const referenciasRetornadas = resultado.classificacao.map((item) => item?.celular);
  if (new Set(referenciasRetornadas).size !== referenciasRetornadas.length) return false;

  const todosIncluidos = [...referencias.keys()].every((ref) =>
    referenciasRetornadas.includes(ref),
  );
  if (!todosIncluidos) return false;

  const itensValidos = resultado.classificacao.every(
    (item) =>
      typeof item?.celular === 'string' &&
      referencias.has(item.celular) &&
      Number.isInteger(item?.posicao) &&
      item.posicao >= 1 &&
      item.posicao <= quantidadeCelulares &&
      typeof item?.justificativa === 'string' &&
      item.justificativa.trim().length > 0,
  );
  if (!itensValidos) return false;

  const posicoesOrdenadas = resultado.classificacao
    .map((item) => item.posicao)
    .sort((a, b) => a - b);

  if (posicoesOrdenadas[0] !== 1) return false;

  for (let i = 1; i < posicoesOrdenadas.length; i++) {
    const atual = posicoesOrdenadas[i];
    const anterior = posicoesOrdenadas[i - 1];
    if (atual !== anterior && atual !== anterior + 1 && atual !== i + 1) {
      return false;
    }
  }

  return true;
}

function substituirMarcadoresPorNomes(texto, celulares) {
  if (typeof texto !== 'string' || !texto) return '';

  let resultado = texto;

  celulares.forEach((celular, indice) => {
    const n = indice + 1;
    const nomeReal = celular.nome || `Aparelho ${n}`;

    resultado = resultado
      .replace(new RegExp(`\\{\\{\\s*C${n}\\s*\\}\\}`, 'gi'), () => nomeReal)
      .replace(new RegExp(`\\[\\s*C${n}\\s*\\]`, 'gi'), () => nomeReal)
      .replace(new RegExp(`\\{\\{\\s*CELULAR_${n}\\s*\\}\\}`, 'gi'), () => nomeReal)
      .replace(new RegExp(`\\[\\s*CELULAR_${n}\\s*\\]`, 'gi'), () => nomeReal)
      .replace(new RegExp(`\\bCelular\\s*${n}\\b`, 'gi'), () => nomeReal);
  });

  return resultado
  .replace(/\{\{\s*(?:C|CELULAR_)\d+\s*\}\}/gi, 'outro aparelho')
  .replace(/\[\s*(?:C|CELULAR_)\d+\s*\]/gi, 'outro aparelho');
}

function formatarListaEmPortugues(itens) {
  if (itens.length <= 1) return itens[0] || '';
  return `${itens.slice(0, -1).join(', ')} e ${itens[itens.length - 1]}`;
}

function gerarAvisosDadosFaltantes(celulares) {
  return celulares
    .map((celular) => {
      const faltando = CAMPOS_CARACTERISTICAS
        .filter((campo) => !celular.especificacoes[campo]?.valor)
        .map((campo) => ROTULOS_AVISO[campo]);

      if (faltando.length === 0) return '';

      const nome = celular.nome || 'Um dos aparelhos';
      const lista = formatarListaEmPortugues(faltando);
      const termo = faltando.length > 1 ? 'informações de' : 'informação de';
      const complemento =
        faltando.length > 1 ? 'esses detalhes não entraram' : 'esse detalhe não entrou';

      return `${nome} não tinha ${termo} ${lista}; por isso, ${complemento} na avaliação dele.`;
    })
    .filter(Boolean);
}

function montarRespostaComparacao(dadosResposta, referencias, celulares) {
  const texto = extrairTextoResposta(dadosResposta);

  if (!texto) {
    console.error('[Facilito.AI] Resposta vazia do OpenRouter:', {
      modelo: dadosResposta?.model,
      status: dadosResposta?.status,
      incompleto: dadosResposta?.incomplete_details,
      tiposSaida: Array.isArray(dadosResposta?.output)
        ? dadosResposta.output.map((item) => item?.type)
        : null,
    });
    return { erro: 'O Facilito não conseguiu gerar uma resposta válida. Tente novamente.' };
  }

  let resultado;
  try {
    resultado = jsonDaResposta(texto);
  } catch (erro) {
    console.error('[Facilito.AI] Resposta JSON inválida:', erro.message);
    return { erro: 'O Facilito recebeu uma resposta que não pôde ser validada. Tente novamente.' };
  }

  if (resultado?.analise) {
    console.log(
      '[Facilito.AI] Checagem:',
      resultado.analise,
      resultado?.placar ? `| Placar: ${resultado.placar}` : '',
    );
  }

  normalizarClassificacao(resultado);

  if (!validarResultado(resultado, referencias, celulares.length)) {
    console.error('[Facilito.AI] Resultado não passou na validação:', resultado?.classificacao);
    return { erro: 'O Facilito não conseguiu validar a comparação. Tente novamente.' };
  }

  const avisosFaltantes = gerarAvisosDadosFaltantes(celulares);
  const observacoes = [
    ...avisosFaltantes,
    ...(Array.isArray(resultado.observacoes) ? resultado.observacoes : [])
      .filter((item) => typeof item === 'string')
      .map((item) => textoSeguro(substituirMarcadoresPorNomes(item, celulares), 400))
      .filter(Boolean),
  ].slice(0, 6);

  return {
    resposta: {
      status: 'concluida',
      resumo: '',
      classificacao: [...resultado.classificacao]
        .sort((a, b) => a.posicao - b.posicao)
        .map((item) => ({
          celularId: referencias.get(item.celular),
          posicao: item.posicao,
          justificativa: textoSeguro(
            substituirMarcadoresPorNomes(item.justificativa, celulares),
            1200,
          ),
        })),
      observacoes,
      fontes: [],
    },
  };
}

router.post('/comparar', limiteFacilito, async (req, res) => {
  try {
    if (!config.openRouterApiKey) {
      return res.status(500).json({
        error: 'A configuração do serviço de comparação está incompleta.',
      });
    }

    if (config.modelosFacilito.length === 0) {
      return res.status(500).json({
        error: 'Nenhum modelo gratuito foi configurado para o Facilito.',
      });
    }

    if (config.modelosTemPago) {
      console.error('[Facilito.AI] Configuração de modelos gratuitos inválida.');
      return res.status(500).json({
        error: 'A configuração dos modelos gratuitos é inválida.',
      });
    }

    const validacao = validarCelularesRecebidos(req.body?.celulares);
    if (validacao.erro) {
      return res.status(400).json({ error: validacao.erro });
    }

    const { celulares, ids } = validacao;
    const filtrosUso = validarFiltrosUso(req.body?.filtrosUso ?? req.body?.filtroUso);

    // 1. Verifica o cache antes de consultar o banco ou gastar tokens
    const chaveCache = criarChaveCache(celulares, CAMPOS_CARACTERISTICAS, filtrosUso);
    const respostaEmCache = lerCache(chaveCache);

    if (respostaEmCache) {
      console.log('[Facilito.AI] Cache hit (0 tokens)');
      return res.json(respostaEmCache);
    }

    // 2. Valida e busca os nomes no banco antes de chamar o OpenRouter
    const resultadoNomes = await pool.query(
      'SELECT id, nome FROM celulares WHERE id = ANY($1::int[])',
      [[...ids]],
    );

    if (resultadoNomes.rows.length !== ids.size) {
      return res.status(404).json({
        error: 'Um ou mais celulares selecionados não foram encontrados.',
      });
    }

    const mapaNomesPorId = new Map(
      resultadoNomes.rows.map((linha) => [Number(linha.id), textoSeguro(linha.nome, 120)]),
    );

    for (const celular of celulares) {
      celular.nome = mapaNomesPorId.get(celular.id) || '';
    }

    // 3. Chama o OpenRouter e valida o retorno. Se a resposta não passar
    // na validação (ex.: modelo inventou um aparelho que não existe),
    // tenta uma segunda vez com um aviso de correção antes de dar erro.
    const { referencias, entrada } = montarEntradaCompacta(celulares, filtrosUso);

    let resposta = null;
    let erroMontagem = null;

    for (let tentativa = 1; tentativa <= 2; tentativa++) {
      const entradaTentativa =
        tentativa === 1
          ? entrada
          : `${entrada}\n\nCORREÇÃO: a resposta anterior não passou na validação. ` +
            `Responda de novo, somente o JSON, com exatamente ${celulares.length} itens em "classificacao", ` +
            `um para cada aparelho enviado, sem inventar nenhum outro aparelho.`;

      const { dadosResposta, erro: erroOpenRouter, status: statusOpenRouter } =
        await consultarOpenRouter(entradaTentativa);

      if (erroOpenRouter) {
        return res.status(statusOpenRouter).json({ error: erroOpenRouter });
      }

      console.log(
        '[Facilito.AI] Modelo:',
        dadosResposta?.model,
        '| Tentativa:',
        tentativa,
        '| Tokens:',
        dadosResposta?.usage,
      );

      ({ resposta, erro: erroMontagem } = montarRespostaComparacao(
        dadosResposta,
        referencias,
        celulares,
      ));

      if (!erroMontagem) break;

      if (tentativa === 1) {
        console.log('[Facilito.AI] Tentando de novo após resposta inválida...');
      }
    }

    if (erroMontagem) {
      return res.status(502).json({ error: erroMontagem });
    }

    salvarCache(chaveCache, resposta);
    return res.json(resposta);
  } catch (erro) {
    console.error('[Facilito.AI] Falha na avaliação:', erro?.message || erro);

    if (erro?.name === 'TimeoutError' || erro?.name === 'AbortError') {
      return res.status(504).json({
        error: 'O Facilito demorou para responder. Tente novamente mais tarde.',
      });
    }

    return res.status(502).json({
      error:
        'Não foi possível concluir a avaliação do Facilito. Verifique a conexão e tente novamente.',
    });
  }
});

export default router;
