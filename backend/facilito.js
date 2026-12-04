import rateLimit from 'express-rate-limit';
import pool from './db.js';

const CARACTERISTICAS = {
  ram: 'Memória RAM',
  armazenamento: 'Armazenamento',
  gpu: 'Placa de vídeo (GPU)',
  tela: 'Tela',
  bateria: 'Bateria',
  processador: 'Processador (CPU)',
  camera: 'Câmeras'
};

const ORIGENS_ESPECIFICACAO = {
  catalogo: 'Catálogo do TechFácil',
  usuario: 'Informação corrigida pelo usuário'
};

const MODELOS_GRATUITOS = new Set([
  'nvidia/nemotron-3-ultra-550b-a55b:free',
  'nvidia/nemotron-3.5-super-vl:free',
  'nvidia/nemotron-3.5-lightning:free'
]);

function textoSeguro(valor, maximo = 1000) {
  return typeof valor === 'string'
    ? valor.trim().slice(0, maximo)
    : '';
}

function normalizarEspecificacao(entrada) {
  const dado =
    entrada &&
    typeof entrada === 'object' &&
    !Array.isArray(entrada)
      ? entrada
      : {};

  const valor = textoSeguro(dado.valor, 1000);

  const fonte = Object.hasOwn(ORIGENS_ESPECIFICACAO, dado.fonte)
    ? dado.fonte
    : 'catalogo';

  return {
    valor,
    fonte: ORIGENS_ESPECIFICACAO[fonte]
  };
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
  if (typeof dados?.output_text === 'string') {
    return dados.output_text.trim();
  }

  const saida = Array.isArray(dados?.output) ? dados.output : [];

  for (const item of [...saida].reverse()) {
    if (item?.type !== 'message' || !Array.isArray(item.content)) {
      continue;
    }

    const blocoTexto = item.content.find(
      bloco =>
        bloco?.type === 'output_text' && typeof bloco.text === 'string'
    );

    if (blocoTexto) {
      return blocoTexto.text.trim();
    }
  }

  return '';
}

function validarResultado(resultado, referencias, quantidadeCelulares) {
  if (
    !resultado ||
    resultado.status !== 'concluida' ||
    !Array.isArray(resultado.classificacao)
  ) {
    return false;
  }

  if (resultado.classificacao.length !== quantidadeCelulares) {
    return false;
  }

  const referenciasRetornadas = resultado.classificacao.map(
    item => item?.celular
  );

  if (new Set(referenciasRetornadas).size !== referenciasRetornadas.length) {
    return false;
  }

  const todosIncluidos = [...referencias.keys()].every(referencia =>
    referenciasRetornadas.includes(referencia)
  );

  if (!todosIncluidos) return false;

  return resultado.classificacao.every(
    item =>
      typeof item?.celular === 'string' &&
      referencias.has(item.celular) &&
      Number.isInteger(item?.posicao) &&
      item.posicao >= 1 &&
      item.posicao <= quantidadeCelulares &&
      typeof item?.justificativa === 'string' &&
      item.justificativa.trim().length > 0
  );
}

function substituirMarcadoresPorNomes(texto, celulares) {
  if (typeof texto !== 'string' || !texto) {
    return '';
  }

  let resultado = texto;

  celulares.forEach((celular, indice) => {
    const numero = indice + 1;
    const nomeReal = celular.nome || `Aparelho ${numero}`;

    resultado = resultado
      .replace(new RegExp(`\\{\\{\\s*CELULAR_${numero}\\s*\\}\\}`, 'gi'), nomeReal)
      .replace(new RegExp(`\\[\\s*CELULAR_${numero}\\s*\\]`, 'gi'), nomeReal)
      .replace(new RegExp(`\\bCelular\\s*${numero}\\b`, 'gi'), nomeReal);
  });

  return resultado;
}

function criarPrompt(dados) {
  return `Você é o Facilito, especialista do TechFácil. Sua missão é fazer uma comparação justa, criteriosa e imparcial entre os celulares enviados, explicando o resultado em português brasileiro simples, informal e amigável para pessoas sem conhecimento técnico.

DADOS DOS APARELHOS:
${JSON.stringify(dados)}

CRITÉRIOS DE AVALIAÇÃO:
1. Analise todo o conjunto técnico: Processador (CPU), Placa de vídeo (GPU), Memória RAM, Armazenamento, Tela, Bateria e Câmeras.
2. Nunca cite preço, valor financeiro ou custo-benefício. Um modelo com especificações superiores deve vencer sempre.
3. Use EXCLUSIVAMENTE os dados fornecidos. Nunca invente benchmarks ou informações externas.
4. Campos marcados com "(editado pelo usuário)" têm prioridade absoluta e devem ser considerados exatamente como informados.
5. Critérios específicos por peça:
   - Processador e GPU: avalie geração/arquitetura e folga para aplicativos pesados e jogos, traduzindo para fluidez no uso real.
   - RAM e Armazenamento: considere capacidade (GB) e velocidade/padrão (ex.: LPDDR5, UFS 3.1/4.0) quando informados.
   - Tela: considere tecnologia do painel (AMOLED/OLED vs IPS/LCD), resolução, brilho (nits) e taxa de atualização (Hz).
   - Bateria: compare capacidade (mAh) e potência/velocidade de carregamento (com e sem fio), sem inventar horas exatas de duração.
   - Câmeras: valorize estabilização óptica (OIS), zoom óptico, abertura e gravação de vídeo; megapixels sozinhos não definem qualidade.

COMO CITAR OS APARELHOS NA JUSTIFICATIVA:
- NUNCA escreva "Celular 1", "Celular 2" ou "Celular 3" dentro do texto da justificativa.
- Sempre que citar qualquer aparelho na justificativa, use exatamente os marcadores {{CELULAR_1}}, {{CELULAR_2}} e {{CELULAR_3}} (conforme o campo "marcador" de cada um), tratando-os como nomes próprios masculinos (ex.: "O {{CELULAR_1}} supera o {{CELULAR_2}} na tela...").

REGRAS DE CLASSIFICAÇÃO E COMPARAÇÃO DIRETA:
- Ordene do melhor conjunto para o menor. Permita empates apenas quando o equilíbrio técnico for realmente equivalente, usando posições competitivas (ex.: dois em 1º e o próximo em 3º).
- Inclua cada "referencia" ("Celular 1", "Celular 2", etc.) exatamente uma vez no campo "celular".
- NÃO descreva nenhum celular isoladamente. Compare-os explicitamente entre si seguindo a posição de cada um:
  * 1º colocado: explique em quais pontos na prática ele supera o 2º (e o 3º, se houver) e para qual perfil de pessoa ele é ideal.
  * 2º colocado: explique onde perde para o 1º, se ainda ganha ou empata com ele em algum quesito específico e, caso exista um 3º colocado, por que fica à frente dele.
  * 3º colocado (quando houver 3 aparelhos): explique onde perde tanto para o 1º quanto para o 2º colocado, e destaque se ainda leva vantagem sobre o 1º ou o 2º em algum ponto específico (ex.: bateria maior, mais espaço interno), indicando para quem ainda vale a pena.
  * Em caso de empate: explique o que cada aparelho empatado faz melhor que o outro e como se saem frente aos demais.
- Sempre traduza termos técnicos para benefícios do dia a dia (ex.: "tela de 120 Hz deixa a rolagem mais suave", "OIS evita fotos tremidas à noite").
- Tamanho da justificativa: 3 a 4 frases diretas (até 450 caracteres por aparelho). Não crie resumo geral.

Retorne SOMENTE JSON válido, sem Markdown e sem texto fora do objeto:
{
  "status": "concluida",
  "classificacao": [
    {
      "celular": "Celular 1",
      "posicao": 1,
      "justificativa": "O {{CELULAR_1}} supera o {{CELULAR_2}} porque..."
    }
  ],
  "observacoes": []
}`;
}

export function registrarRotaFacilito(app, { apiKey, modelos }) {
  const limiteFacilito = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: {
      error:
        'O Facilito recebeu muitas solicitações. Aguarde alguns minutos e tente novamente.'
    }
  });

  app.post('/api/facilito/comparar', limiteFacilito, async (req, res) => {
    try {
      if (!apiKey) {
        return res.status(500).json({
          error: 'A configuração do serviço de comparação está incompleta.'
        });
      }

      if (!Array.isArray(modelos) || modelos.length === 0) {
        return res.status(500).json({
          error: 'Nenhum modelo gratuito foi configurado para o Facilito.'
        });
      }

      const modelosNormalizados = modelos.map(modelo =>
        typeof modelo === 'string' ? modelo.trim() : ''
      );

      if (modelosNormalizados.some(modelo => !modelo)) {
        return res.status(500).json({
          error: 'A configuração dos modelos gratuitos é inválida.'
        });
      }

      const possuiModeloNaoPermitido = modelosNormalizados.some(
        modelo => !MODELOS_GRATUITOS.has(modelo)
      );

      if (possuiModeloNaoPermitido) {
        console.error(
          '[Facilito.AI] A lista contém um modelo não permitido.'
        );

        return res.status(500).json({
          error: 'A configuração dos modelos gratuitos é inválida.'
        });
      }

      const modelosParaEnviar = [...new Set(modelosNormalizados)].slice(0, 3);

      console.log(
        '[Facilito.AI] Modelos enviados ao OpenRouter:',
        modelosParaEnviar
      );

      const aparelhosRecebidos = req.body?.celulares;

      if (
        !Array.isArray(aparelhosRecebidos) ||
        aparelhosRecebidos.length < 2 ||
        aparelhosRecebidos.length > 3
      ) {
        return res.status(400).json({
          error: 'Selecione entre dois e três celulares para comparar.'
        });
      }

      const ids = new Set();
      const celulares = [];

      for (const aparelho of aparelhosRecebidos) {
        if (!Number.isSafeInteger(aparelho?.id) || aparelho.id <= 0) {
          return res.status(400).json({
            error: 'Um dos celulares possui um identificador inválido.'
          });
        }

        if (ids.has(aparelho.id)) {
          return res.status(400).json({
            error: 'A comparação contém celulares duplicados.'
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
          const spec = normalizarEspecificacao(entrada[campo]);

          if (!spec.valor) {
            console.warn(
              `[Facilito.AI] Celular ID ${aparelho.id} está sem o campo "${campo}" preenchido.`
            );
            return res.status(400).json({
              error: `O campo "${CARACTERISTICAS[campo]}" de um dos celulares não está preenchido.`
            });
          }

          especificacoes[campo] = spec;
        }

        celulares.push({
          id: aparelho.id,
          nome: '',
          especificacoes
        });
      }

      // Busca os nomes reais no banco apenas para substituir os marcadores após a resposta da IA.
      const resultadoNomes = await pool.query(
        'SELECT id, nome FROM celulares WHERE id = ANY($1::int[])',
        [[...ids]]
      );

      const mapaNomesPorId = new Map(
        resultadoNomes.rows.map(linha => [Number(linha.id), textoSeguro(linha.nome, 120)])
      );

      for (const celular of celulares) {
        celular.nome = mapaNomesPorId.get(celular.id) || '';
      }

      const referencias = new Map();

      // Nenhum nome real é enviado para a IA — apenas a referência, o marcador e as especificações.
      const celularesParaIA = celulares.map((celular, indice) => {
        const numero = indice + 1;
        const referencia = `Celular ${numero}`;
        const marcador = `{{CELULAR_${numero}}}`;

        referencias.set(referencia, celular.id);

        const caracteristicas = {};

        for (const [campo, rotulo] of Object.entries(CARACTERISTICAS)) {
          const dado = celular.especificacoes[campo];

          caracteristicas[rotulo] =
            dado.fonte === 'Informação corrigida pelo usuário'
              ? `${dado.valor} (editado pelo usuário)`
              : dado.valor;
        }

        return {
          referencia,
          marcador,
          dados: caracteristicas
        };
      });

      const prompt = criarPrompt(celularesParaIA);

      const response = await fetch('https://openrouter.ai/api/v1/responses', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
          'X-Title': 'TechFacil'
        },
        body: JSON.stringify({
          models: modelosParaEnviar,
          input: prompt,
          reasoning: { effort: 'low' },
          temperature: 0.2,
          max_output_tokens: 4500
        }),
        signal: AbortSignal.timeout(90000)
      });

      const dadosResposta = await response.json().catch(() => null);

      if (!response.ok || dadosResposta?.error) {
        const statusErro = !response.ok
          ? response.status
          : Number(dadosResposta?.error?.code) || 502;

        console.error('[OpenRouter]', {
          status: statusErro,
          erro: dadosResposta?.error || dadosResposta
        });

        if (statusErro === 401 || statusErro === 403) {
          return res.status(502).json({
            error:
              'O serviço de comparação não conseguiu autenticar. Verifique a configuração e tente novamente.'
          });
        }

        if (statusErro === 429) {
          return res.status(503).json({
            error:
              'Os modelos gratuitos estão temporariamente ocupados ou atingiram seus limites. Tente novamente mais tarde.'
          });
        }

        return res.status(502).json({
          error:
            'Não foi possível concluir a comparação neste momento. Tente novamente mais tarde.'
        });
      }

      console.log(
        '[Facilito.AI] Modelo usado:',
        dadosResposta?.model,
        '| Tokens:',
        dadosResposta?.usage
      );

      if (dadosResposta?.status === 'incomplete') {
        console.warn('[Facilito.AI] Resposta marcada como incompleta pelo OpenRouter.');
      }

      const texto = extrairTextoResposta(dadosResposta);

      if (!texto) {
        console.error(
          '[Facilito.AI] O OpenRouter devolveu uma resposta vazia.'
        );

        return res.status(502).json({
          error:
            'O Facilito não conseguiu gerar uma resposta válida. Tente novamente.'
        });
      }

      let resultado;

      try {
        resultado = jsonDaResposta(texto);
      } catch (erro) {
        console.error('[Facilito.AI] Resposta JSON inválida:', erro.message);

        return res.status(502).json({
          error:
            'O Facilito recebeu uma resposta que não pôde ser validada. Tente novamente.'
        });
      }

      if (!validarResultado(resultado, referencias, celulares.length)) {
        console.error(
          '[Facilito.AI] O resultado recebido não passou pela validação.'
        );

        return res.status(502).json({
          error: 'O Facilito não conseguiu validar a comparação. Tente novamente.'
        });
      }

      const observacoes = (Array.isArray(resultado.observacoes) ? resultado.observacoes : [])
        .filter(item => typeof item === 'string')
        .map(item => textoSeguro(substituirMarcadoresPorNomes(item, celulares), 500))
        .filter(Boolean)
        .slice(0, 8);

      const resposta = {
        status: 'concluida',
        resumo: '',
        classificacao: resultado.classificacao.map(item => ({
          celularId: referencias.get(item.celular),
          posicao: item.posicao,
          justificativa: textoSeguro(
            substituirMarcadoresPorNomes(item.justificativa, celulares),
            900
          )
        })),
        observacoes,
        fontes: []
      };

      return res.json(resposta);
    } catch (erro) {
      console.error(
        '[Facilito.AI] Falha na avaliação:',
        erro?.message || erro
      );

      if (erro?.name === 'TimeoutError' || erro?.name === 'AbortError') {
        return res.status(504).json({
          error: 'O Facilito demorou para responder. Tente novamente mais tarde.'
        });
      }

      return res.status(502).json({
        error:
          'Não foi possível concluir a avaliação do Facilito. Verifique a conexão e tente novamente.'
      });
    }
  });
}