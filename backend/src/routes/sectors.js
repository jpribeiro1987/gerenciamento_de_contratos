const express = require('express');
const router = express.Router();

const prisma = require('../prisma');
const { authenticateToken, requireRoles, requireAdminModules } = require('../middleware/auth');
const { logAudit } = require('../services/auditService');

router.use(authenticateToken);

// Get all sectors (authenticated users)
router.get('/', async (req, res) => {
  try {
    const sectors = await prisma.setor.findMany({
      orderBy: { nome: 'asc' }
    });
    res.json(sectors);
  } catch (error) {
    res.status(500).json({ error: 'Erro ao buscar setores' });
  }
});

router.post('/', requireRoles('ADMIN'), requireAdminModules('setores'), async (req, res) => {
  try {
    const nome = String(req.body?.nome || '').trim();
    const emails_cobranca = req.body?.emails_cobranca ? String(req.body.emails_cobranca).trim() : null;
    if (!nome) return res.status(400).json({ error: 'Nome do setor é obrigatório.' });
    const setor = await prisma.setor.create({ data: { nome, emails_cobranca } });
    await logAudit({ req, acao: 'CREATE', entidade: 'SETOR', entidadeId: setor.id, resumo: `Setor criado: ${setor.nome}` });
    res.status(201).json(setor);
  } catch (error) {
    res.status(500).json({ error: 'Erro ao criar setor' });
  }
});

router.put('/:id', requireRoles('ADMIN'), requireAdminModules('setores'), async (req, res) => {
  try {
    const parsedId = parseInt(req.params.id, 10);
    if (Number.isNaN(parsedId)) return res.status(400).json({ error: 'ID inválido.' });
    const { nome, emails_cobranca } = req.body;
    const setor = await prisma.setor.update({
      where: { id: parsedId },
      data: { nome: String(nome || '').trim(), emails_cobranca }
    });
    await logAudit({ req, acao: 'UPDATE', entidade: 'SETOR', entidadeId: setor.id, resumo: `Setor atualizado: ${setor.nome}` });
    res.json(setor);
  } catch (error) {
    res.status(500).json({ error: 'Erro ao atualizar setor' });
  }
});

router.delete('/:id', requireRoles('ADMIN'), requireAdminModules('setores'), async (req, res) => {
  try {
    const parsedId = parseInt(req.params.id, 10);
    if (Number.isNaN(parsedId)) return res.status(400).json({ error: 'ID inválido.' });
    const count = await prisma.contrato.count({ where: { setorId: parsedId } });
    if (count > 0) {
      return res.status(400).json({ error: 'Não é possível excluir um setor que possui contratos vinculados.' });
    }
    const target = await prisma.setor.findUnique({ where: { id: parsedId }, select: { nome: true } });
    await prisma.setor.delete({ where: { id: parsedId } });
    await logAudit({ req, acao: 'DELETE', entidade: 'SETOR', entidadeId: parsedId, resumo: `Setor excluído: ${target?.nome || parsedId}` });
    res.status(204).send();
  } catch (error) {
    res.status(500).json({ error: 'Erro ao excluir setor' });
  }
});

module.exports = router;
