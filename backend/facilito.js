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
};

const ROTULOS_ERRO = {
  ram: 'Memória RAM',
  armazenamento: 'Armazenamento',
  gpu: 'Placa de vídeo (GPU)',
  tela: 'Tela',
  bateria: 'Bateria',
  processador: 'Processador (CPU)',
  camera: 'Câmeras',
};

function modeloEhGratuito(modelo) {
  return (
    typeof modelo === 'string' &&
    (modelo === 'openrouter/free' || modelo.endsWith(':free'))
  );
}

const CACHE_TTL_MS = 6 * 60 * 60 * 1000; // 6 horas
const CACHE_MAX_ITENS = 200;
const cacheComparacoes = new Map();

const INSTRUCOES_FACILITO = `Você é o Facilito (TechFácil). Compare os celulares de forma justa e imparcial, em português brasileiro simples e amigável para leigos.

REGRAS:
- Avalie todo o conjunto: CPU, GPU, RAM, Armazenamento, Tela, Bateria e Câmeras.
- Nunca cite preço ou custo-benefício; vence quem tiver especificações melhores.
- Use SOMENTE os dados fornecidos. Nunca invente benchmarks ou horas de bateria.
- Itens com "(editado)" têm prioridade absoluta; confira os valores exatos antes de comparar.
- Traduza termos técnicos para benefícios reais (ex.: 120 Hz = rolagem mais suave; OIS = fotos menos tremidas).
- Considere geração/arquitetura (CPU/GPU), tipo/velocidade (RAM/Arm), painel/brilho/Hz (Tela), mAh/recarga (Bat) e OIS/zoom/vídeo (Cam, não só MP).

FORMATO DAS JUSTIFICATIVAS:
- Nunca escreva "C1", "C2", "C3" ou "Celular 1" soltos nas justificativas. Cite aparelhos SOMENTE pelos marcadores {{C1}}, {{C2}}, {{C3}} como substantivo masculino (ex.: "O {{C1}} supera o {{C2}}...").
- Compare explicitamente entre si (nunca descreva isoladamente):
  - 1º: onde vence os demais e para quem é ideal.
  - 2º: onde perde para o 1º, se ganha/empata em algo e (se houver 3º) por que fica à frente dele.
  - 3º: onde perde para 1º e 2º, onde ainda leva vantagem e qual o perfil real de uso (ficar em 3º não significa que o aparelho é fraco ou "de uso básico").
  - Empate (só se tecnicamente equivalentes): use posições competitivas (ex.: dois em 1º, próximo em 3º) e explique o destaque de cada um.
- Seja direto: 2 a 3 frases curtas (máx. 340 caracteres por aparelho).

Responda SOMENTE com JSON válido, sem Markdown. Preencha primeiro "analise" comparando quem vence ou empata em cada item (use > e =, ex.: "C1=C3>C2") e depois monte "classificacao":
{"analise":"CPU/GPU: ... | RAM: ... | Arm: ... | Brilho/Tela: ... | Bat/Recarga: ... | Cam: ...","classificacao":[{"celular":"C1","posicao":1,"justificativa":"O {{C1}} supera o {{C2}} porque..."}]}`;

function textoSeguro(valor, maximo = 300) {
  return typeof valor === 'string' ? valor.trim().replace(/\s+/g, ' ').slice(0, maximo) : '';
}

function limparEspecificacao(campo, valorBruto) {
  const limpo = typeof valorBruto === 'string' ? valorBruto.trim().replace(/\s+/g, ' ') : '';

  const marcador = '. Detalhes técnicos:';
  const indice = limpo.indexOf(marcador);

  if (indice < 0) return limpo.slice(0, 260);

  // Em câmera, o resumo inicial já tem todas as lentes, selfie e vídeo sem cortes
  if (campo === 'camera') {
    return limpo.slice(0, indice).trim().slice(0, 260);
  }

  // Em CPU, Tela e Bateria, os detalhes técnicos já contêm tudo sem repetir o início
  const detalhes = limpo.slice(indice + marcador.length).trim();
  return (detalhes || limpo.slice(0, indice)).slice(0, 320);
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
      specs: Object.keys(CARACTERISTICAS).map((campo) => [
        campo,
        cel.especificacoes[campo].valor,
      ]),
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

  const blocos = celulares.map((celular, indice) => {
    const n = indice + 1;
    const referencia = `C${n}`;
    referencias.set(referencia, celular.id);

    const specs = Object.entries(CARACTERISTICAS)
      .map(([campo, rotulo]) => {
        const dado = celular.especificacoes[campo];
        return `- ${rotulo}: ${dado.valor}${dado.editado ? ' (editado)' : ''}`;
      })
      .join('\n');

    return `${referencia} (marcador {{${referencia}}}):\n${specs}`;
  });

  return {
    referencias,
    entrada: blocos.join('\n\n'),
  };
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

        for (const campo of Object.keys(CARACTERISTICAS)) {
          const spec = normalizarEspecificacao(campo, entrada[campo]);

          if (!spec.valor) {
            return res.status(400).json({
              error: `O campo "${ROTULOS_ERRO[campo]}" de um dos celulares não está preenchido.`,
            });
          }

          especificacoes[campo] = spec;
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
            reasoning: { effort: 'low' },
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
      console.log('[Facilito.AI] Tentando modelos:', modelosParaEnviar);

      const texto = extrairTextoResposta(dadosResposta);

      if (!texto) {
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
        console.log('[Facilito.AI] Checagem:', resultado.analise);
      }

      if (!validarResultado(resultado, referencias, celulares.length)) {
        console.error('[Facilito.AI] Resultado não passou na validação.');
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

      const observacoes = (Array.isArray(resultado.observacoes) ? resultado.observacoes : [])
        .filter((item) => typeof item === 'string')
        .map((item) => textoSeguro(substituirMarcadoresPorNomes(item, celulares), 400))
        .filter(Boolean)
        .slice(0, 6);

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
