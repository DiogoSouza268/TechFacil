import { Router } from 'express';
import pool from '../db.js';
import { formatarCelular } from '../services/celularFormatter.js';
import { escaparLike, parseIdInteiroPositivo } from '../utils/validacao.js';

const router = Router();

const COLUNAS_CELULAR = `
  id,
  nome,
  imagem,
  versoes,
  processador,
  gpu,
  tela,
  bateria,
  camera,
  recursos_extras AS "recursosExtras",
  faixa_preco AS "faixaPreco"
`;

router.get('/', async (req, res) => {
  try {
    const busca = typeof req.query.busca === 'string' ? req.query.busca.trim() : '';
    const resumo = req.query.resumo === '1';
    const limiteParam = Number.parseInt(String(req.query.limite ?? ''), 10);
    const limite =
      Number.isInteger(limiteParam) && limiteParam > 0 ? Math.min(limiteParam, 50) : null;

    if (resumo || busca) {
      const parametros = [];
      let sql = 'SELECT id, nome, imagem FROM celulares';

      if (busca) {
        parametros.push(`%${escaparLike(busca)}%`);
        sql += ` WHERE nome ILIKE $${parametros.length} ESCAPE '\\'`;
      }

      sql += ' ORDER BY nome ASC';

      if (limite !== null) {
        parametros.push(limite);
        sql += ` LIMIT $${parametros.length}`;
      }

      const resultado = await pool.query(sql, parametros);
      return res.json(resultado.rows);
    }

    const parametros = [];
    let sql = `SELECT ${COLUNAS_CELULAR} FROM celulares ORDER BY id ASC`;

    if (limite !== null) {
      parametros.push(limite);
      sql += ` LIMIT $1`;
    }

    const resultado = await pool.query(sql, parametros);
    return res.json(resultado.rows.map(formatarCelular));
  } catch (erro) {
    console.error('Erro ao buscar celulares:', erro);
    return res.status(500).json({ error: 'Não foi possível carregar o catálogo.' });
  }
});

router.get('/:id', async (req, res) => {
  const id = parseIdInteiroPositivo(req.params.id);

  if (!id) {
    return res.status(400).json({ error: 'ID de celular inválido.' });
  }

  try {
    const resultado = await pool.query(
      `SELECT ${COLUNAS_CELULAR} FROM celulares WHERE id = $1`,
      [id],
    );

    if (resultado.rows.length === 0) {
      return res.status(404).json({ error: 'Celular não encontrado.' });
    }

    return res.json(formatarCelular(resultado.rows[0]));
  } catch (erro) {
    console.error('Erro ao buscar detalhes do celular:', erro);
    return res.status(500).json({ error: 'Não foi possível carregar os detalhes do celular.' });
  }
});

export default router;