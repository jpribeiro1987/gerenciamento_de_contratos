const express = require('express');
const router = express.Router();
const prisma = require('../prisma');
const { authenticateToken, requireRoles, requireAdminModules } = require('../middleware/auth');

router.use(authenticateToken, requireRoles('ADMIN'), requireAdminModules('configuracoes'));

// GET /api/auditoria — Listagem paginada e filtrável de logs de auditoria
router.get('/', async (req, res) => {
  try {
    const {
      page = '1',
      limit = '50',
      entidade,
      acao,
      usuario,
      busca,
      dataInicio,
      dataFim
    } = req.query;

    const pageNum = Math.max(1, parseInt(page, 10) || 1);
    const limitNum = Math.min(200, Math.max(1, parseInt(limit, 10) || 50));
    const where = {};

    if (entidade && entidade !== 'TODAS') {
      where.entidade = String(entidade).toUpperCase();
    }
    if (acao && acao !== 'TODAS') {
      where.acao = String(acao).toUpperCase();
    }
    if (usuario && String(usuario).trim()) {
      const u = String(usuario).trim();
      where.OR = [
        { usuario_nome: { contains: u } },
        { usuario_email: { contains: u } }
      ];
    }
    if (busca && String(busca).trim()) {
      const q = String(busca).trim();
      where.AND = [
        ...(where.AND || []),
        {
          OR: [
            { resumo: { contains: q } },
            { detalhes_json: { contains: q } },
            { entidade_id: { contains: q } },
            { usuario_nome: { contains: q } }
          ]
        }
      ];
    }
    if (dataInicio || dataFim) {
      where.criado_em = {};
      if (dataInicio) {
        const d = new Date(dataInicio);
        if (!Number.isNaN(d.getTime())) where.criado_em.gte = d;
      }
      if (dataFim) {
        const d = new Date(dataFim);
        if (!Number.isNaN(d.getTime())) {
          d.setHours(23, 59, 59, 999);
          where.criado_em.lte = d;
        }
      }
    }

    const [total, items] = await Promise.all([
      prisma.auditLog.count({ where }),
      prisma.auditLog.findMany({
        where,
        orderBy: { criado_em: 'desc' },
        skip: (pageNum - 1) * limitNum,
        take: limitNum
      })
    ]);

    res.json({
      data: items.map(item => ({
        ...item,
        detalhes: (() => {
          if (!item.detalhes_json) return null;
          try { return JSON.parse(item.detalhes_json); } catch { return item.detalhes_json; }
        })()
      })),
      pagination: {
        page: pageNum,
        limit: limitNum,
        total,
        totalPages: Math.max(1, Math.ceil(total / limitNum))
      }
    });
  } catch (err) {
    console.error('[Auditoria] Erro ao listar logs:', err);
    res.status(500).json({ error: 'Erro ao listar trilha de auditoria.' });
  }
});

module.exports = router;
