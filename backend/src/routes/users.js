const express = require('express');
const bcrypt = require('bcrypt');
const router = express.Router();

const prisma = require('../prisma');
const { authenticateToken, requireRoles, requireAdminModules } = require('../middleware/auth');
const { logAudit } = require('../services/auditService');
const {
  parseAllowedModules,
  normalizeModulesForPersistence,
  formatModulesSummary
} = require('../constants/modules');

const ALLOWED_ROLES = new Set(['ADMIN', 'GESTOR', 'LEITURA']);

router.use(authenticateToken, requireRoles('ADMIN'), requireAdminModules('setores'));

function serializeSafeUser(u) {
  const { senha, ...rest } = u;
  const parsedAdminMods = rest.perfil === 'ADMIN' ? parseAllowedModules(rest.modulos_permitidos) : null;
  const canAccessOficios = rest.perfil === 'ADMIN'
    ? (parsedAdminMods === null || parsedAdminMods.includes('oficios'))
    : (rest.perfil === 'GESTOR' ? Boolean(rest.podeAcessarOficios) : true);
  return {
    ...rest,
    modulos_permitidos: parsedAdminMods,
    podeAcessarOficios: canAccessOficios,
    podeGerarOficioAnonimizado: canAccessOficios && Boolean(rest.podeGerarOficioAnonimizado),
    podeVerOficiosAnonimizados: canAccessOficios && Boolean(rest.podeVerOficiosAnonimizados)
  };
}

// Get all users
router.get('/', async (req, res) => {
  try {
    const users = await prisma.usuario.findMany({
      include: { setores: true },
      orderBy: { nome: 'asc' }
    });
    res.json(users.map(serializeSafeUser));
  } catch (error) {
    res.status(500).json({ error: 'Erro ao buscar usuários' });
  }
});

// Create user
router.post('/', async (req, res) => {
  try {
    const {
      nome, email, perfil, setoresIds, senha, precisa_trocar_senha,
      modulos_permitidos, podeAcessarOficios, podeGerarOficioAnonimizado, podeVerOficiosAnonimizados
    } = req.body;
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

    const modResult = normalizeModulesForPersistence(cleanPerfil, modulos_permitidos);
    if (modResult.error) {
      return res.status(400).json({ error: modResult.error });
    }

    const adminAllowsOficios = cleanPerfil === 'ADMIN'
      ? (modResult.modules === null || modResult.modules.includes('oficios'))
      : false;
    const effectiveOficiosAccess = cleanPerfil === 'ADMIN'
      ? adminAllowsOficios
      : (cleanPerfil === 'GESTOR' ? Boolean(podeAcessarOficios) : false);

    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(cleanSenha, salt);

    const user = await prisma.usuario.create({
      data: {
        nome: cleanNome,
        email: cleanEmail,
        perfil: cleanPerfil,
        senha: hashedPassword,
        precisa_trocar_senha: precisa_trocar_senha !== undefined ? Boolean(precisa_trocar_senha) : true,
        modulos_permitidos: modResult.value,
        podeAcessarOficios: effectiveOficiosAccess,
        podeGerarOficioAnonimizado: effectiveOficiosAccess && cleanPerfil !== 'LEITURA' ? Boolean(podeGerarOficioAnonimizado) : false,
        podeVerOficiosAnonimizados: effectiveOficiosAccess && cleanPerfil !== 'LEITURA' ? Boolean(podeVerOficiosAnonimizados) : false,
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
      resumo: `Usuário criado: ${user.nome} (${user.email} - ${user.perfil}${user.perfil === 'ADMIN' ? ` | Módulos: ${formatModulesSummary(modResult.modules)}` : ''})`
    });

    res.status(201).json(serializeSafeUser(user));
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

    const {
      nome, email, perfil, setoresIds, senha, precisa_trocar_senha,
      modulos_permitidos, podeAcessarOficios, podeGerarOficioAnonimizado, podeVerOficiosAnonimizados
    } = req.body;
    const cleanPerfil = String(perfil || 'GESTOR').toUpperCase().trim();
    if (!ALLOWED_ROLES.has(cleanPerfil)) {
      return res.status(400).json({ error: 'Perfil inválido. Use ADMIN, GESTOR ou LEITURA.' });
    }

    const modResult = normalizeModulesForPersistence(cleanPerfil, modulos_permitidos);
    if (modResult.error) {
      return res.status(400).json({ error: modResult.error });
    }

    // Evita que o próprio administrador remova seu acesso ao módulo Setores & Usuários
    if (parsedId === req.user.id && cleanPerfil === 'ADMIN' && Array.isArray(modResult.modules) && !modResult.modules.includes('setores')) {
      return res.status(400).json({ error: 'Não é possível remover o próprio acesso ao módulo Setores & Usuários.' });
    }

    const dataToUpdate = {
      nome: String(nome || '').trim(),
      email: String(email || '').trim().toLowerCase(),
      perfil: cleanPerfil,
      modulos_permitidos: modResult.value,
      setores: {
        set: Array.isArray(setoresIds)
          ? setoresIds.map(sid => parseInt(sid, 10)).filter(sid => !Number.isNaN(sid)).map(sid => ({ id: sid }))
          : []
      }
    };

    if (precisa_trocar_senha !== undefined) {
      dataToUpdate.precisa_trocar_senha = Boolean(precisa_trocar_senha);
    }

    if (cleanPerfil === 'LEITURA') {
      dataToUpdate.podeAcessarOficios = false;
      dataToUpdate.podeGerarOficioAnonimizado = false;
      dataToUpdate.podeVerOficiosAnonimizados = false;
    } else if (cleanPerfil === 'ADMIN') {
      const adminAllowsOficios = modResult.modules === null || modResult.modules.includes('oficios');
      dataToUpdate.podeAcessarOficios = adminAllowsOficios;
      if (!adminAllowsOficios) {
        dataToUpdate.podeGerarOficioAnonimizado = false;
        dataToUpdate.podeVerOficiosAnonimizados = false;
      } else {
        if (podeGerarOficioAnonimizado !== undefined) {
          dataToUpdate.podeGerarOficioAnonimizado = Boolean(podeGerarOficioAnonimizado);
        }
        if (podeVerOficiosAnonimizados !== undefined) {
          dataToUpdate.podeVerOficiosAnonimizados = Boolean(podeVerOficiosAnonimizados);
        }
      }
    } else {
      // GESTOR
      const gestorAllowsOficios = podeAcessarOficios !== undefined ? Boolean(podeAcessarOficios) : undefined;
      if (gestorAllowsOficios !== undefined) {
        dataToUpdate.podeAcessarOficios = gestorAllowsOficios;
      }
      if (gestorAllowsOficios === false) {
        dataToUpdate.podeGerarOficioAnonimizado = false;
        dataToUpdate.podeVerOficiosAnonimizados = false;
      } else {
        if (podeGerarOficioAnonimizado !== undefined) {
          dataToUpdate.podeGerarOficioAnonimizado = Boolean(podeGerarOficioAnonimizado);
        }
        if (podeVerOficiosAnonimizados !== undefined) {
          dataToUpdate.podeVerOficiosAnonimizados = Boolean(podeVerOficiosAnonimizados);
        }
      }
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
      resumo: `Usuário atualizado: ${user.nome} (${user.perfil}${user.perfil === 'ADMIN' ? ` | Módulos: ${formatModulesSummary(modResult.modules)}` : ''})${senha ? ' [senha redefinida]' : ''}`
    });

    res.json(serializeSafeUser(user));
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
