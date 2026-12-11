const prisma = require('../prisma');

function getClientIp(req) {
  if (!req) return null;
  const fwd = req.headers?.['x-forwarded-for'];
  if (fwd) return String(fwd).split(',')[0].trim();
  return req.ip || req.socket?.remoteAddress || null;
}

function safeSerialize(details) {
  if (details === undefined || details === null) return null;
  try {
    const str = typeof details === 'string' ? details : JSON.stringify(details);
    return str.length > 8000 ? str.slice(0, 8000) + '...[truncado]' : str;
  } catch {
    return null;
  }
}

/**
 * Registra evento na tabela audit_logs de forma resiliente (nunca derruba a requisição principal).
 */
async function logAudit({
  req = null,
  usuario = null,
  acao,
  entidade,
  entidadeId = null,
  resumo,
  detalhes = null
}) {
  try {
    const actor = usuario || req?.user || null;
    await prisma.auditLog.create({
      data: {
        usuario_id: actor?.id ? Number(actor.id) : null,
        usuario_nome: actor?.nome || actor?.email || 'Sistema',
        usuario_email: actor?.email || null,
        acao: String(acao || 'EVENTO').toUpperCase(),
        entidade: String(entidade || 'SISTEMA').toUpperCase(),
        entidade_id: entidadeId !== null && entidadeId !== undefined ? String(entidadeId) : null,
        resumo: String(resumo || '').slice(0, 500),
        detalhes_json: safeSerialize(detalhes),
        ip: getClientIp(req)
      }
    });
  } catch (err) {
    console.warn('[Audit] Falha ao gravar log de auditoria:', err.message);
  }
}

module.exports = { logAudit, getClientIp };
