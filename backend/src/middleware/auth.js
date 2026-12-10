const jwt = require('jsonwebtoken');
const prisma = require('../prisma');

const JWT_SECRET = process.env.JWT_SECRET || 'super-secret-jwt-key-2026';

async function authenticateToken(req, res, next) {
  try {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ')
      ? authHeader.slice(7).trim()
      : (req.query.token || '').trim();

    if (!token) {
      return res.status(401).json({ error: 'Token de autenticação não informado.' });
    }

    const decoded = jwt.verify(token, JWT_SECRET);

    // Busca usuário atualizado no banco para garantir perfil e setores atuais
    const dbUser = await prisma.usuario.findUnique({
      where: { id: decoded.id },
      include: { setores: { select: { id: true, nome: true } } }
    });

    if (!dbUser) {
      return res.status(401).json({ error: 'Usuário não encontrado ou sessão inválida.' });
    }

    req.user = {
      id: dbUser.id,
      nome: dbUser.nome,
      email: dbUser.email,
      perfil: dbUser.perfil,
      setores: dbUser.setores.map(s => s.id),
      setoresDetalhes: dbUser.setores
    };

    next();
  } catch (err) {
    return res.status(401).json({ error: 'Sessão expirada ou token inválido.' });
  }
}

function requireRoles(...roles) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Não autenticado.' });
    }
    if (!roles.includes(req.user.perfil)) {
      return res.status(403).json({ error: 'Você não tem permissão para executar esta ação.' });
    }
    next();
  };
}

module.exports = {
  JWT_SECRET,
  authenticateToken,
  requireRoles
};
