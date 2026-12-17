const express = require('express');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');

const router = express.Router();
const prisma = require('../prisma');
const { JWT_SECRET, authenticateToken } = require('../middleware/auth');
const { createRateLimiter } = require('../middleware/security');
const { logAudit } = require('../services/auditService');
const { parseAllowedModules } = require('../constants/modules');

const loginLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000, // 15 minutos
  max: 15,
  message: 'Muitas tentativas de login. Aguarde 15 minutos antes de tentar novamente.',
  keyGenerator: (req, ip) => `${ip}:${String(req.body?.email || '').toLowerCase().trim()}`
});

router.post('/login', loginLimiter, async (req, res) => {
  try {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const senha = String(req.body?.senha || '');

    if (!email || !senha) {
      return res.status(400).json({ error: 'E-mail e senha são obrigatórios.' });
    }

    const user = await prisma.usuario.findFirst({
      where: { email: { equals: email } },
      include: { setores: true }
    }) || await prisma.usuario.findUnique({
      where: { email: String(req.body?.email || '').trim() },
      include: { setores: true }
    });

    if (!user) {
      await logAudit({ req, acao: 'LOGIN_FALHA', entidade: 'AUTH', resumo: `Tentativa de login falhou (e-mail não encontrado): ${email}` });
      return res.status(401).json({ error: 'E-mail ou senha incorretos' });
    }

    const isValidPassword = await bcrypt.compare(senha, user.senha);
    if (!isValidPassword) {
      await logAudit({ req, usuario: user, acao: 'LOGIN_FALHA', entidade: 'AUTH', entidadeId: user.id, resumo: `Senha incorreta para ${user.email}` });
      return res.status(401).json({ error: 'E-mail ou senha incorretos' });
    }

    const token = jwt.sign(
      {
        id: user.id,
        nome: user.nome,
        email: user.email,
        perfil: user.perfil,
        setores: user.setores.map(s => s.id)
      },
      JWT_SECRET,
      { expiresIn: '12h' }
    );

    await logAudit({ req, usuario: user, acao: 'LOGIN', entidade: 'AUTH', entidadeId: user.id, resumo: `Login realizado por ${user.nome} (${user.perfil})` });

    const parsedAdminMods = user.perfil === 'ADMIN' ? parseAllowedModules(user.modulos_permitidos) : null;
    const canAccessOficios = user.perfil === 'ADMIN'
      ? (parsedAdminMods === null || parsedAdminMods.includes('oficios'))
      : (user.perfil === 'GESTOR' ? Boolean(user.podeAcessarOficios) : true);

    res.json({
      token,
      user: {
        id: user.id,
        nome: user.nome,
        email: user.email,
        perfil: user.perfil,
        precisa_trocar_senha: Boolean(user.precisa_trocar_senha),
        modulos_permitidos: parsedAdminMods,
        podeAcessarOficios: canAccessOficios,
        podeGerarOficioAnonimizado: canAccessOficios && Boolean(user.podeGerarOficioAnonimizado),
        podeVerOficiosAnonimizados: canAccessOficios && Boolean(user.podeVerOficiosAnonimizados),
        setores: user.setores
      }
    });
  } catch (error) {
    console.error('[Auth] Erro no login:', error);
    res.status(500).json({ error: 'Erro interno no servidor' });
  }
});

// Revalidação segura da sessão atual no carregamento da aplicação
router.get('/me', authenticateToken, (req, res) => {
  res.json({
    user: {
      id: req.user.id,
      nome: req.user.nome,
      email: req.user.email,
      perfil: req.user.perfil,
      precisa_trocar_senha: Boolean(req.user.precisa_trocar_senha),
      modulos_permitidos: req.user.modulos_permitidos,
      podeAcessarOficios: Boolean(req.user.podeAcessarOficios),
      podeGerarOficioAnonimizado: Boolean(req.user.podeGerarOficioAnonimizado),
      podeVerOficiosAnonimizados: Boolean(req.user.podeVerOficiosAnonimizados),
      setores: req.user.setoresDetalhes
    }
  });
});

// Autoatendimento: alteração de senha pelo próprio usuário autenticado
router.post('/alterar-senha', authenticateToken, async (req, res) => {
  try {
    const senhaAtual = String(req.body?.senhaAtual || '');
    const novaSenha = String(req.body?.novaSenha || '');

    if (!senhaAtual || !novaSenha) {
      return res.status(400).json({ error: 'Informe a senha atual e a nova senha.' });
    }
    if (novaSenha.length < 6) {
      return res.status(400).json({ error: 'A nova senha deve ter pelo menos 6 caracteres.' });
    }
    if (novaSenha === senhaAtual) {
      return res.status(400).json({ error: 'A nova senha deve ser diferente da senha atual.' });
    }

    const dbUser = await prisma.usuario.findUnique({ where: { id: req.user.id } });
    if (!dbUser) {
      return res.status(404).json({ error: 'Usuário não encontrado.' });
    }

    const valid = await bcrypt.compare(senhaAtual, dbUser.senha);
    if (!valid) {
      return res.status(401).json({ error: 'Senha atual incorreta.' });
    }

    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(novaSenha, salt);

    await prisma.usuario.update({
      where: { id: req.user.id },
      data: {
        senha: hashedPassword,
        precisa_trocar_senha: false
      }
    });

    await logAudit({
      req,
      acao: 'ALTERAR_SENHA',
      entidade: 'AUTH',
      entidadeId: req.user.id,
      resumo: `Senha alterada pelo usuário ${req.user.nome}`
    });

    res.json({ message: 'Senha alterada com sucesso!' });
  } catch (error) {
    console.error('[Auth] Erro ao alterar senha:', error);
    res.status(500).json({ error: 'Erro ao alterar senha.' });
  }
});

module.exports = router;
