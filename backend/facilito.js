import crypto from 'node:crypto';
import rateLimit from 'express-rate-limit';
import pool from './db.js';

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

const MINIMO_ESPECIFICACOES = 3;

function modeloEhGratuito(modelo) {
  return typeof modelo === 'string' && (modelo === 'openrouter/free' || modelo.endsWith(':free'));
}

const CACHE_TTL_MS = 6 * 60 * 60 * 1000; // 6 horas
const CACHE_MAX_ITENS = 200;
const cacheComparacoes = new Map();

const INSTRUCOES_FACILITO = `Você é o Facilito, um assistente paciente e didático que ajuda pessoas leigas (inclusive idosos e quem não entende nada de tecnologia) a escolher o melhor celular.

REGRAS DE AVALIAÇÃO:
- Avalie todo o conjunto: CPU, GPU, RAM, Armazenamento, Tela, Bateria, Câmeras e Extras (quando informados: anos de atualização, resistência à água/poeira, pagamento por aproximação, som estéreo, cartão de memória, entrada de fone, caneta, segurança, etc.).
- Peso igual para tudo: todas as categorias disponíveis (CPU, GPU, RAM, Armazenamento, Tela, Bateria, Câmeras e Extras) têm exatamente o mesmo peso. Não dê prioridade a nenhuma categoria sobre as outras; vence quem se sair melhor no equilíbrio geral dos itens comparáveis.
- Nunca cite preço ou custo-benefício; vence quem entregar um conjunto técnico melhor.
- Use SOMENTE os dados fornecidos. Nunca invente horas de bateria, testes ou recursos que não estejam listados.
- Se algum item estiver marcado como "[NAO INFORMADO - proibido comparar]" ou não aparecer na ficha de um aparelho, significa APENAS que não foi informado. NUNCA diga que o aparelho "não tem" esse recurso, nem diga que o concorrente tem "mais" daquilo (ex.: "mais anos de atualização" ou "tem caneta enquanto o outro não tem"). Só diga "não tem" quando a ficha disser explicitamente "Sem", "Não" ou "No" (ex.: "Sem NFC", "microSD: No").
- Não chute vantagens por ano de lançamento ou versão do Android (ex.: não presuma "menos anos de atualização" se o número de anos não estiver escrito).
- Conferência exata antes de declarar vencedor: só diga "mais brilhante", "mais fluida", "mais rápido ao carregar" ou "mais anos de atualização" se o valor for realmente maior. Se os valores forem iguais (ex.: 120 Hz vs 120 Hz, 2600 nits vs 2600 nits, 6 anos vs 6 anos), trate como empate.
- Peso igual por categoria: mesmo que "Extras" liste vários detalhes juntos, ele vale como UMA única categoria (o mesmo peso de Tela, Bateria ou Câmeras), nunca como várias vitórias separadas.
- Itens com "(editado)" têm prioridade absoluta; confira os valores exatos antes de comparar.
- Internamente (no campo "analise"), avalie com rigor técnico: geração/arquitetura (CPU/GPU), memória e espaço (RAM/Arm), painel/brilho/fluidez (Tela), capacidade/recarga (Bat), lentes/estabilização/zoom/vídeo (Cam, não só MP) e diferenciais práticos (Extras).

LINGUAGEM DAS JUSTIFICATIVAS (MUITO IMPORTANTE):
- Escreva em português brasileiro simples, acolhedor e do dia a dia, como quem explica para um familiar que não entende de hardware nem software.
- NUNCA use siglas ou jargões técnicos nas justificativas (evite: chipset, CPU, GPU, nm, GHz, RAM, UFS, AMOLED, LTPO, LCD, Hz, nits, ppi, MP, OIS, PDAF, f/, mAh, W, IP68, IP54, NFC, som estéreo, eSIM, USB-C, 4K/8K sem explicar).
- Troque SEMPRE o termo técnico pelo benefício prático no uso real:
  - Desempenho/RAM -> "abre aplicativos mais rápido e aguenta jogos pesados sem travar", "consegue deixar vários aplicativos abertos sem lentidão".
  - Tela -> "tela mais fluida ao rolar", "mais brilhante e fácil de enxergar no sol", "cores mais vivas".
  - Bateria -> "bateria que dura mais longe da tomada", "carrega bem mais rápido", "carrega sem fio".
  - Câmeras -> "fotos mais nítidas à noite e sem tremer", "aproxima objetos distantes sem perder qualidade", "vídeos mais definidos".
  - Extras -> "aguenta respingos/mergulho na água e poeira", "recebe atualizações de segurança por mais anos", "permite pagar por aproximação", "tem som mais envolvente nos dois lados", "aceita cartão de memória" ou "tem entrada para fone comum".
- Só cite um número quando qualquer pessoa entender de imediato (ex.: "6 anos de atualizações", "mais espaço para fotos e vídeos").

FORMATO DAS JUSTIFICATIVAS:
- Nunca escreva "C1", "C2", "C3" ou "Celular 1" soltos nas justificativas. Cite aparelhos SOMENTE pelos marcadores {{C1}}, {{C2}}, {{C3}} como substantivo masculino (ex.: "O {{C1}} supera o {{C2}}...").
- Compare os aparelhos entre si (nunca descreva um celular isoladamente):
  - 1º: explique em quê supera os demais no dia a dia e para quem faz mais sentido.
  - 2º: explique onde fica atrás do 1º, se ganha/empata em algo e (se houver 3º) cite explicitamente em que supera o 3º.
  - 3º: explique onde perde para o 1º e o 2º, destaque algum ponto positivo real dele (se tiver) e diga para qual perfil de uso ele serve bem (ficar em 3º não quer dizer que o aparelho é ruim).
  - Empate (só se forem tecnicamente equivalentes): use posições competitivas (ex.: dois em 1º, próximo em 3º) e explique o destaque prático de cada um.
- Seja direto e fácil de ler: 2 a 3 frases curtas (máx. 360 caracteres por aparelho).

Responda SOMENTE com JSON válido, sem Markdown. Siga esta ordem:
1. Em "analise", compare cada item usando >, = ou "N/A" (quando estiver em CATEGORIAS NAO COMPARAVEIS).
2. Em "placar", conte quantas categorias cada celular venceu (1 ponto por vitória isolada; empate ou N/A não pontua; mesmo peso para todas). Liste um contador para cada aparelho enviado (ex.: "C1: 2 | C2: 1" ou "C1: 4 | C2: 2 | C3: 0").
3. Em "classificacao", ordene do maior placar para o menor e siga EXATAMENTE a "analise": não diga que venceu em item marcado como "=" ou "N/A", não cite como vantagem um recurso que o outro também tem e mencione o ponto forte de quem vencer uma categoria isolada (como RAM).
{"analise":"CPU: ... | GPU: ... | RAM: ... | Arm: ... | Tela: ... | Bat: ... | Cam: ... | Extras: ...","placar":"C1: 0 | C2: 0","classificacao":[{"celular":"C1","posicao":1,"justificativa":"O {{C1}} supera o {{C2}} porque..."}]}`;

function textoSeguro(valor, maximo = 300) {
  return typeof valor === 'string' ? valor.trim().replace(/\s+/g, ' ').slice(0, maximo) : '';
}

const PADRAO_VALOR_VAZIO =
  /^(?:n[ãa]o informado|n\/a|n\/d|sem informa[çc][ãa]o|n[ãa]o dispon[ií]vel|indispon[ií]vel|[-–—]+)\.?$/i;

function ehValorVazio(texto) {
  return !texto || PADRAO_VALOR_VAZIO.test(texto);
}

function limparEspecificacao(campo, valorBruto) {
  const limpo = typeof valorBruto === 'string' ? valorBruto.trim().replace(/\s+/g, ' ') : '';
  if (ehValorVazio(limpo)) return '';

  const limite = campo === 'recursosExtras' ? 700 : campo === 'camera' ? 600 : 320;
  const marcador = 'Detalhes técnicos:';
  const indice = limpo.indexOf(marcador);

  if (indice < 0) {
    return limpo.slice(0, limite);
  }

  const resumoBruto = limpo
    .slice(0, indice)
    .replace(/\.\s*$/, '')
    .trim();
  const detalhesBrutos = limpo.slice(indice + marcador.length).trim();

  const resumo = ehValorVazio(resumoBruto) ? '' : resumoBruto;
  const detalhes = ehValorVazio(detalhesBrutos) ? '' : detalhesBrutos;

  // Em câmera, o resumo inicial já traz lentes, selfie e vídeo; usa detalhes só se o resumo faltar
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

function criarChaveCache(celulares) {
  const assinatura = [...celulares]
    .sort((a, b) => a.id - b.id)
    .map((cel) => ({
      id: cel.id,
      specs: Object.keys(CARACTERISTICAS).map((campo) => [campo, cel.especificacoes[campo].valor]),
    }));

  return crypto.createHash('sha256').update(JSON.stringify(assinatura)).digest('hex');
}

function lerCache(chave) {
  const registro = cacheComparacoes.get(chave);
  if (!registro) return null;

  if (Date.now() > registro.expiraEm) {
    cacheComparacoes.delete(chave);
    return null;
  }

  return registro.resposta;
}

function salvarCache(chave, resposta) {
  if (cacheComparacoes.size >= CACHE_MAX_ITENS) {
    const maisAntiga = cacheComparacoes.keys().next().value;
    if (maisAntiga) cacheComparacoes.delete(maisAntiga);
  }

  cacheComparacoes.set(chave, {
    resposta,
    expiraEm: Date.now() + CACHE_TTL_MS,
  });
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

function extrairTextoResposta(dados) {
  if (typeof dados?.output_text === 'string' && dados.output_text.trim()) {
    return dados.output_text.trim();
  }

  const saida = Array.isArray(dados?.output) ? dados.output : [];

  for (const item of [...saida].reverse()) {
    if (item?.type !== 'message' || !Array.isArray(item.content)) continue;

    const blocoTexto = item.content.find(
      (bloco) => bloco?.type === 'output_text' && typeof bloco.text === 'string',
    );

    if (blocoTexto) return blocoTexto.text.trim();
  }

  return '';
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
  if (!resultado || !Array.isArray(resultado.classificacao)) {
    return false;
  }

  if (resultado.classificacao.length !== quantidadeCelulares) {
    return false;
  }

  const referenciasRetornadas = resultado.classificacao.map((item) => item?.celular);

  if (new Set(referenciasRetornadas).size !== referenciasRetornadas.length) {
    return false;
  }

  const todosIncluidos = [...referencias.keys()].every((ref) =>
    referenciasRetornadas.includes(ref),
  );

  if (!todosIncluidos) return false;

  return resultado.classificacao.every(
    (item) =>
      typeof item?.celular === 'string' &&
      referencias.has(item.celular) &&
      Number.isInteger(item?.posicao) &&
      item.posicao >= 1 &&
      item.posicao <= quantidadeCelulares &&
      typeof item?.justificativa === 'string' &&
      item.justificativa.trim().length > 0,
  );
}

function substituirMarcadoresPorNomes(texto, celulares) {
  if (typeof texto !== 'string' || !texto) return '';

  let resultado = texto;

  celulares.forEach((celular, indice) => {
    const n = indice + 1;
    const nomeReal = celular.nome || `Aparelho ${n}`;

    resultado = resultado
      .replace(new RegExp(`\\{\\{\\s*C${n}\\s*\\}\\}`, 'gi'), nomeReal)
      .replace(new RegExp(`\\[\\s*C${n}\\s*\\]`, 'gi'), nomeReal)
      .replace(new RegExp(`\\{\\{\\s*CELULAR_${n}\\s*\\}\\}`, 'gi'), nomeReal)
      .replace(new RegExp(`\\[\\s*CELULAR_${n}\\s*\\]`, 'gi'), nomeReal)
      .replace(new RegExp(`\\bCelular\\s*${n}\\b`, 'gi'), nomeReal);
  });

  return resultado;
}

function montarEntradaCompacta(celulares) {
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

  return {
    referencias,
    entrada: blocos.join('\n\n') + avisoRodape,
  };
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

function formatarListaEmPortugues(itens) {
  if (itens.length <= 1) return itens[0] || '';
  return `${itens.slice(0, -1).join(', ')} e ${itens[itens.length - 1]}`;
}

function gerarAvisosDadosFaltantes(celulares) {
  return celulares
    .map((celular) => {
      const faltando = Object.keys(CARACTERISTICAS)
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

export function registrarRotaFacilito(app, { apiKey, modelos }) {
  const limiteFacilito = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: {
      error: 'O Facilito recebeu muitas solicitações. Aguarde alguns minutos e tente novamente.',
    },
  });

  app.post('/api/facilito/comparar', limiteFacilito, async (req, res) => {
    try {
      if (!apiKey) {
        return res.status(500).json({
          error: 'A configuração do serviço de comparação está incompleta.',
        });
      }

      const modelosNormalizados = (Array.isArray(modelos) ? modelos : [])
        .map((modelo) => (typeof modelo === 'string' ? modelo.trim() : ''))
        .filter(Boolean);

      if (modelosNormalizados.length === 0) {
        return res.status(500).json({
          error: 'Nenhum modelo gratuito foi configurado para o Facilito.',
        });
      }

      if (modelosNormalizados.some((modelo) => !modeloEhGratuito(modelo))) {
        console.error('[Facilito.AI] Configuração de modelos gratuitos inválida.');
        return res.status(500).json({
          error: 'A configuração dos modelos gratuitos é inválida.',
        });
      }

      const modelosParaEnviar = [...new Set(modelosNormalizados)].slice(0, 3);
      const aparelhosRecebidos = req.body?.celulares;

      if (
        !Array.isArray(aparelhosRecebidos) ||
        aparelhosRecebidos.length < 2 ||
        aparelhosRecebidos.length > 3
      ) {
        return res.status(400).json({
          error: 'Selecione entre dois e três celulares para comparar.',
        });
      }

      const ids = new Set();
      const celulares = [];

      for (const aparelho of aparelhosRecebidos) {
        if (!Number.isSafeInteger(aparelho?.id) || aparelho.id <= 0) {
          return res.status(400).json({
            error: 'Um dos celulares possui um identificador inválido.',
          });
        }

        if (ids.has(aparelho.id)) {
          return res.status(400).json({
            error: 'A comparação contém celulares duplicados.',
          });
        }

        ids.add(aparelho.id);

        const entrada =
          aparelho.especificacoes &&
          typeof aparelho.especificacoes === 'object' &&
          !Array.isArray(aparelho.especificacoes)
            ? aparelho.especificacoes
            : {};

        const especificacoes = {};
        let camposPreenchidos = 0;

        for (const campo of Object.keys(CARACTERISTICAS)) {
          const spec = normalizarEspecificacao(campo, entrada[campo]);
          if (spec.valor) camposPreenchidos++;
          especificacoes[campo] = spec;
        }

        if (camposPreenchidos < MINIMO_ESPECIFICACOES) {
          return res.status(400).json({
            error:
              'Um dos celulares selecionados não tem informações suficientes para uma comparação confiável.',
          });
        }

        celulares.push({ id: aparelho.id, nome: '', especificacoes });
      }

      // 1. Verifica o cache antes de gastar tokens ou consultar o banco
      const chaveCache = criarChaveCache(celulares);
      const respostaEmCache = lerCache(chaveCache);

      if (respostaEmCache) {
        console.log('[Facilito.AI] Cache hit (0 tokens)');
        return res.json(respostaEmCache);
      }

      const { referencias, entrada } = montarEntradaCompacta(celulares);

      // 2. Busca os nomes no banco em paralelo com a chamada ao OpenRouter
      const [resultadoNomes, response] = await Promise.all([
        pool.query('SELECT id, nome FROM celulares WHERE id = ANY($1::int[])', [[...ids]]),
        fetch('https://openrouter.ai/api/v1/responses', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${apiKey}`,
            'Content-Type': 'application/json',
            'X-Title': 'TechFacil',
          },
          body: JSON.stringify({
            models: modelosParaEnviar,
            instructions: INSTRUCOES_FACILITO,
            input: entrada,
            reasoning: { effort: 'none' },
            temperature: 0,
            max_output_tokens: 3000,
          }),
          signal: AbortSignal.timeout(45000),
        }),
      ]);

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
          return res.status(502).json({
            error:
              'O serviço de comparação não conseguiu autenticar. Verifique a configuração e tente novamente.',
          });
        }

        if (statusErro === 429) {
          return res.status(503).json({
            error:
              'Os modelos gratuitos estão temporariamente ocupados ou atingiram seus limites. Tente novamente mais tarde.',
          });
        }

        return res.status(502).json({
          error:
            'Não foi possível concluir a comparação neste momento. Tente novamente mais tarde.',
        });
      }

      console.log('[Facilito.AI] Modelo:', dadosResposta?.model, '| Tokens:', dadosResposta?.usage);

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

        return res.status(502).json({
          error: 'O Facilito não conseguiu gerar uma resposta válida. Tente novamente.',
        });
      }

      let resultado;

      try {
        resultado = jsonDaResposta(texto);
      } catch (erro) {
        console.error('[Facilito.AI] Resposta JSON inválida:', erro.message);
        return res.status(502).json({
          error: 'O Facilito recebeu uma resposta que não pôde ser validada. Tente novamente.',
        });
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
        return res.status(502).json({
          error: 'O Facilito não conseguiu validar a comparação. Tente novamente.',
        });
      }

      const mapaNomesPorId = new Map(
        resultadoNomes.rows.map((linha) => [Number(linha.id), textoSeguro(linha.nome, 120)]),
      );

      for (const celular of celulares) {
        celular.nome = mapaNomesPorId.get(celular.id) || '';
      }

      const avisosFaltantes = gerarAvisosDadosFaltantes(celulares);
      const observacoes = [
        ...avisosFaltantes,
        ...(Array.isArray(resultado.observacoes) ? resultado.observacoes : [])
          .filter((item) => typeof item === 'string')
          .map((item) => textoSeguro(substituirMarcadoresPorNomes(item, celulares), 400))
          .filter(Boolean),
      ].slice(0, 6);

      const resposta = {
        status: 'concluida',
        resumo: '',
        classificacao: [...resultado.classificacao]
          .sort((a, b) => a.posicao - b.posicao)
          .map((item) => ({
            celularId: referencias.get(item.celular),
            posicao: item.posicao,
            justificativa: textoSeguro(
              substituirMarcadoresPorNomes(item.justificativa, celulares),
              700,
            ),
          })),
        observacoes,
        fontes: [],
      };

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
}