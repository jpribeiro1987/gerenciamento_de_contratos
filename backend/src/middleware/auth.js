const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const prisma = require('../prisma');
const { parseAllowedModules, userHasAdminModule } = require('../constants/modules');

let resolvedJwtSecret = (process.env.JWT_SECRET || '').trim();
const WEAK_SECRETS = new Set([
  'chave_segura_producao',
  'chave_segura_local_dev',
  'super-secret-jwt-key-2026',
  'secret',
  '123456'
]);

if (!resolvedJwtSecret) {
  resolvedJwtSecret = crypto.randomBytes(48).toString('hex');
  console.warn('[SECURITY WARNING] JWT_SECRET não definido no ambiente. Foi gerado um segredo aleatório efêmero (defina JWT_SECRET forte no .env para persistir sessões entre reinícios).');
} else if (WEAK_SECRETS.has(resolvedJwtSecret) || resolvedJwtSecret.length < 24) {
  console.warn('[SECURITY WARNING] JWT_SECRET configurado é fraco ou padrão. Recomenda-se gerar uma chave aleatória de 64 caracteres no .env.');
}

const JWT_SECRET = resolvedJwtSecret;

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

    const dbUser = await prisma.usuario.findUnique({
      where: { id: decoded.id },
      include: { setores: { select: { id: true, nome: true } } }
    });

    if (!dbUser) {
      return res.status(401).json({ error: 'Usuário não encontrado ou sessão inválida.' });
    }

    const parsedAdminMods = dbUser.perfil === 'ADMIN' ? parseAllowedModules(dbUser.modulos_permitidos) : null;
    const canAccessOficios = dbUser.perfil === 'ADMIN'
      ? (parsedAdminMods === null || parsedAdminMods.includes('oficios'))
      : (dbUser.perfil === 'GESTOR' ? Boolean(dbUser.podeAcessarOficios) : true);

    req.user = {
      id: dbUser.id,
      nome: dbUser.nome,
      email: dbUser.email,
      perfil: dbUser.perfil,
      precisa_trocar_senha: Boolean(dbUser.precisa_trocar_senha),
      modulos_permitidos: parsedAdminMods,
      podeAcessarOficios: canAccessOficios,
      podeGerarOficioAnonimizado: canAccessOficios && Boolean(dbUser.podeGerarOficioAnonimizado),
      podeVerOficiosAnonimizados: canAccessOficios && Boolean(dbUser.podeVerOficiosAnonimizados),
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

function requireAdminModules(...moduleIds) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Não autenticado.' });
    }
    if (!userHasAdminModule(req.user, ...moduleIds)) {
      return res.status(403).json({ error: 'Seu usuário não possui permissão para acessar este módulo.' });
    }
    next();
  };
}

module.exports = {
  JWT_SECRET,
  authenticateToken,
  requireRoles,
  requireAdminModules
};
