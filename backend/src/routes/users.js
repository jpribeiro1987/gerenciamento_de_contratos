const express = require('express');
const bcrypt = require('bcrypt');
const router = express.Router();

const prisma = require('../prisma');
const { authenticateToken, requireRoles } = require('../middleware/auth');
const { logAudit } = require('../services/auditService');

const ALLOWED_ROLES = new Set(['ADMIN', 'GESTOR', 'LEITURA']);

router.use(authenticateToken, requireRoles('ADMIN'));

// Get all users
router.get('/', async (req, res) => {
  try {
    const users = await prisma.usuario.findMany({
      include: { setores: true },
      orderBy: { nome: 'asc' }
    });
    const safeUsers = users.map(u => {
      const { senha, ...rest } = u;
      return rest;
    });
    res.json(safeUsers);
  } catch (error) {
    res.status(500).json({ error: 'Erro ao buscar usuários' });
  }
});

// Create user
router.post('/', async (req, res) => {
  try {
    const { nome, email, perfil, setoresIds, senha, precisa_trocar_senha } = req.body;
    const cleanNome = String(nome || '').trim();
    const cleanEmail = String(email || '').trim().toLowerCase();
    const cleanPerfil = String(perfil || 'GESTOR').toUpperCase().trim();
    const cleanSenha = String(senha || '');

    if (!cleanNome || !cleanEmail) {
      return res.status(400).json({ error: 'Nome e e-mail são obrigatórios.' });
    }
    if (!ALLOWED_ROLES.has(cleanPerfil)) {
      return res.status(400).json({ error: 'Perfil inválido. Use ADMIN, GESTOR ou LEITURA.' });
    }
    if (cleanSenha.length < 6) {
      return res.status(400).json({ error: 'Informe uma senha com pelo menos 6 caracteres.' });
    }

    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(cleanSenha, salt);

    const user = await prisma.usuario.create({
      data: {
        nome: cleanNome,
        email: cleanEmail,
        perfil: cleanPerfil,
        senha: hashedPassword,
        precisa_trocar_senha: precisa_trocar_senha !== undefined ? Boolean(precisa_trocar_senha) : true,
        setores: {
          connect: Array.isArray(setoresIds)
            ? setoresIds.map(id => parseInt(id, 10)).filter(id => !Number.isNaN(id)).map(id => ({ id }))
            : []
        }
      },
      include: { setores: true }
    });

    await logAudit({
      req,
      acao: 'CREATE',
      entidade: 'USUARIO',
      entidadeId: user.id,
      resumo: `Usuário criado: ${user.nome} (${user.email} - ${user.perfil})`
    });

    const { senha: _, ...safeUser } = user;
    res.status(201).json(safeUser);
  } catch (error) {
    res.status(500).json({ error: 'Erro ao criar usuário. E-mail pode já estar em uso.' });
  }
});

// Update user
router.put('/:id', async (req, res) => {
  try {
    const parsedId = parseInt(req.params.id, 10);
    if (Number.isNaN(parsedId)) {
      return res.status(400).json({ error: 'ID de usuário inválido.' });
    }

    const { nome, email, perfil, setoresIds, senha, precisa_trocar_senha } = req.body;
    const cleanPerfil = String(perfil || 'GESTOR').toUpperCase().trim();
    if (!ALLOWED_ROLES.has(cleanPerfil)) {
      return res.status(400).json({ error: 'Perfil inválido. Use ADMIN, GESTOR ou LEITURA.' });
    }

    const dataToUpdate = {
      nome: String(nome || '').trim(),
      email: String(email || '').trim().toLowerCase(),
      perfil: cleanPerfil,
      setores: {
        set: Array.isArray(setoresIds)
          ? setoresIds.map(sid => parseInt(sid, 10)).filter(sid => !Number.isNaN(sid)).map(sid => ({ id: sid }))
          : []
      }
    };

    if (precisa_trocar_senha !== undefined) {
      dataToUpdate.precisa_trocar_senha = Boolean(precisa_trocar_senha);
    }

    if (senha) {
      if (String(senha).length < 6) {
        return res.status(400).json({ error: 'A nova senha deve ter pelo menos 6 caracteres.' });
      }
      const salt = await bcrypt.genSalt(10);
      dataToUpdate.senha = await bcrypt.hash(String(senha), salt);
      if (precisa_trocar_senha === undefined && parsedId !== req.user.id) {
        dataToUpdate.precisa_trocar_senha = true;
      }
    }

    const user = await prisma.usuario.update({
      where: { id: parsedId },
      data: dataToUpdate,
      include: { setores: true }
    });

    await logAudit({
      req,
      acao: 'UPDATE',
      entidade: 'USUARIO',
      entidadeId: user.id,
      resumo: `Usuário atualizado: ${user.nome} (${user.perfil})${senha ? ' [senha redefinida]' : ''}`
    });

    const { senha: _, ...safeUser } = user;
    res.json(safeUser);
  } catch (error) {
    res.status(500).json({ error: 'Erro ao atualizar usuário' });
  }
});

// Delete user
router.delete('/:id', async (req, res) => {
  try {
    const parsedId = parseInt(req.params.id, 10);
    if (Number.isNaN(parsedId)) {
      return res.status(400).json({ error: 'ID de usuário inválido.' });
    }
    if (parsedId === req.user.id) {
      return res.status(400).json({ error: 'Não é possível excluir o próprio usuário autenticado.' });
    }
    const target = await prisma.usuario.findUnique({ where: { id: parsedId }, select: { nome: true, email: true } });
    await prisma.usuario.delete({ where: { id: parsedId } });
    await logAudit({ req, acao: 'DELETE', entidade: 'USUARIO', entidadeId: parsedId, resumo: `Usuário excluído: ${target?.nome || parsedId} (${target?.email || ''})` });
    res.status(204).send();
  } catch (error) {
    res.status(500).json({ error: 'Erro ao excluir usuário' });
  }
});

module.exports = router;
