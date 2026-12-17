const express = require('express');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const multer = require('multer');

const prisma = require('../prisma');
const { authenticateToken, requireAdminModules } = require('../middleware/auth');
const { logAudit } = require('../services/auditService');
const {
  getOficioConfig,
  getProximoNumeroPrevisto,
  parseDateSafe,
  reservarOficio,
  podeVisualizarConteudoReal,
  podeEditarOficio,
  podeCancelarOficio,
  maskOficioForUser,
  buildOficiosBaseWhere,
  matchesSearchQuery,
  buildOficioAuditDetails,
  buildOficioAuditSummary
} = require('../services/oficioService');

const router = express.Router();

const OFICIOS_UPLOADS_DIR = path.resolve(__dirname, '../../uploads/oficios');
fs.mkdirSync(OFICIOS_UPLOADS_DIR, { recursive: true });

const ALLOWED_DOC_MIMES = new Set([
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
]);
const ALLOWED_DOC_EXTS = new Set(['.pdf', '.doc', '.docx']);
const VALID_EDIT_STATUSES = new Set(['RESERVADO', 'EMITIDO']);

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    fs.mkdirSync(OFICIOS_UPLOADS_DIR, { recursive: true });
    cb(null, OFICIOS_UPLOADS_DIR);
  },
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    const safeExt = ALLOWED_DOC_EXTS.has(ext) ? ext : '';
    const uniqueId = `${Date.now()}_${crypto.randomBytes(6).toString('hex')}`;
    cb(null, `oficio_${uniqueId}${safeExt}`);
  }
});

const upload = multer({
  storage,
  limits: { fileSize: 20 * 1024 * 1024 }, // 20MB (mesmo padrão de Contratos/ITTs)
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    if (ALLOWED_DOC_MIMES.has(file.mimetype) && ALLOWED_DOC_EXTS.has(ext)) {
      cb(null, true);
    } else {
      cb(new Error('Tipo de arquivo não permitido. Envie apenas PDF, DOC ou DOCX.'));
    }
  }
});

function handleSingleUpload(req, res, next) {
  upload.single('arquivo')(req, res, (err) => {
    if (err) {
      if (err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE') {
        return res.status(400).json({ error: 'Arquivo excede o limite máximo de 20MB.' });
      }
      return res.status(400).json({ error: err.message || 'Erro ao processar arquivo enviado.' });
    }
    next();
  });
}

function resolveSafeOficioAttachmentPath(storedPath) {
  if (!storedPath) return null;
  const baseName = path.basename(String(storedPath));
  if (!baseName || baseName.includes('..') || baseName.includes('/') || baseName.includes('\\')) {
    return null;
  }
  const fullPath = path.resolve(OFICIOS_UPLOADS_DIR, baseName);
  if (!fullPath.startsWith(OFICIOS_UPLOADS_DIR + path.sep)) {
    return null;
  }
  return fullPath;
}

function safeDeleteAttachmentFile(storedPath) {
  const fullPath = resolveSafeOficioAttachmentPath(storedPath);
  if (fullPath && fs.existsSync(fullPath)) {
    try {
      fs.unlinkSync(fullPath);
    } catch (err) {
      console.warn('[Oficios] Não foi possível remover anexo antigo:', err.message);
    }
  }
}

const OFICIO_INCLUDE = {
  setor: { select: { id: true, nome: true } },
  criadoPor: { select: { id: true, nome: true, email: true } },
  canceladoPor: { select: { id: true, nome: true, email: true } }
};

// Autenticação + verificação rigorosa de acesso ao módulo 'oficios' para GESTOR e ADMIN
router.use(authenticateToken, (req, res, next) => {
  if (req.user.perfil === 'GESTOR') {
    if (!req.user.podeAcessarOficios) {
      return res.status(403).json({ error: 'Seu usuário não possui permissão para acessar o módulo de Ofícios.' });
    }
    return next();
  }
  if (req.user.perfil === 'ADMIN') {
    if (req.method === 'GET' && req.path === '/resumo') {
      return requireAdminModules('oficios', 'configuracoes')(req, res, next);
    }
    return requireAdminModules('oficios')(req, res, next);
  }
  return next();
});

// 1. GET /api/oficios/resumo — KPIs do ano + próximo número previsto
router.get('/resumo', async (req, res) => {
  try {
    const ano = parseInt(req.query.ano, 10) || new Date().getFullYear();
    const [total, reservados, emitidos, cancelados, anonimizados, proximo] = await Promise.all([
      prisma.oficio.count({ where: { ano } }),
      prisma.oficio.count({ where: { ano, status: 'RESERVADO' } }),
      prisma.oficio.count({ where: { ano, status: 'EMITIDO' } }),
      prisma.oficio.count({ where: { ano, status: 'CANCELADO' } }),
      prisma.oficio.count({ where: { ano, anonimizado: true } }),
      getProximoNumeroPrevisto(ano)
    ]);

    res.json({
      ano,
      total,
      reservados,
      emitidos,
      cancelados,
      anonimizados,
      proximoNumero: proximo.numero,
      proximoNumeroPrevisto: proximo.numeroFormatado,
      maiorNumeroExistente: proximo.maiorNumeroExistente,
      sequenciaAtual: proximo.sequenciaAtual
    });
  } catch (error) {
    console.error('[Oficios] Erro ao obter resumo:', error);
    res.status(500).json({ error: 'Erro ao carregar resumo de ofícios.' });
  }
});

// 2. GET /api/oficios — Listagem paginada com mascaramento e busca anti-inferência
router.get('/', async (req, res) => {
  try {
    const {
      page = '1',
      limit = '20',
      ano,
      status,
      setorId,
      q,
      somenteMeus,
      tipoSigilo,
      dataInicio,
      dataFim
    } = req.query;

    const config = await getOficioConfig();
    const where = buildOficiosBaseWhere({
      ano,
      status,
      setorId,
      somenteMeus,
      tipoSigilo,
      dataInicio,
      dataFim,
      user: req.user,
      config
    });

    const isAll = String(limit).toUpperCase() === 'ALL';
    const pageNum = Math.max(1, parseInt(page, 10) || 1);
    const limitNum = isAll ? 10000 : Math.min(500, Math.max(1, parseInt(limit, 10) || 20));
    const searchTerm = String(q || '').trim();

    let rows;
    let total;

    if (searchTerm) {
      const allMatchingBase = await prisma.oficio.findMany({
        where,
        include: OFICIO_INCLUDE,
        orderBy: [{ ano: 'desc' }, { numero: 'desc' }]
      });
      const filtered = allMatchingBase.filter(item => matchesSearchQuery(item, searchTerm, req.user));
      total = filtered.length;
      rows = isAll
        ? filtered
        : filtered.slice((pageNum - 1) * limitNum, pageNum * limitNum);
    } else {
      [total, rows] = await Promise.all([
        prisma.oficio.count({ where }),
        prisma.oficio.findMany({
          where,
          include: OFICIO_INCLUDE,
          orderBy: [{ ano: 'desc' }, { numero: 'desc' }],
          ...(isAll ? {} : { skip: (pageNum - 1) * limitNum, take: limitNum })
        })
      ]);
    }

    const totalPages = isAll ? 1 : Math.max(1, Math.ceil(total / limitNum));
    const items = rows.map(oficio => maskOficioForUser(oficio, req.user, config));

    res.json({
      items,
      total,
      page: isAll ? 1 : pageNum,
      totalPages
    });
  } catch (error) {
    console.error('[Oficios] Erro ao listar ofícios:', error);
    res.status(500).json({ error: 'Erro ao listar ofícios.' });
  }
});

// 3. GET /api/oficios/:id — Detalhe de um ofício sanitizado
router.get('/:id', async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    if (Number.isNaN(id)) return res.status(400).json({ error: 'ID de ofício inválido.' });

    const [oficio, config] = await Promise.all([
      prisma.oficio.findUnique({ where: { id }, include: OFICIO_INCLUDE }),
      getOficioConfig()
    ]);

    if (!oficio) return res.status(404).json({ error: 'Ofício não encontrado.' });

    res.json(maskOficioForUser(oficio, req.user, config));
  } catch (error) {
    console.error('[Oficios] Erro ao buscar ofício:', error);
    res.status(500).json({ error: 'Erro ao buscar ofício.' });
  }
});

// 4. POST /api/oficios — Reservar nova numeração atômica
router.post('/', async (req, res) => {
  try {
    if (req.user.perfil === 'LEITURA') {
      return res.status(403).json({ error: 'Usuários com perfil Somente Leitura não podem reservar ofícios.' });
    }

    const destinatario = String(req.body?.destinatario || '').trim();
    const descricao = String(req.body?.descricao || '').trim();
    const observacoes = req.body?.observacoes !== undefined ? String(req.body.observacoes || '').trim() : null;
    const parsedSetorId = parseInt(req.body?.setorId, 10);
    const anonimizado = Boolean(req.body?.anonimizado);
    const dataEmissao = req.body?.dataEmissao || null;

    if (destinatario.length < 2) {
      return res.status(400).json({ error: 'Informe para onde será o ofício (destinatário com pelo menos 2 caracteres).' });
    }
    if (descricao.length < 5) {
      return res.status(400).json({ error: 'Informe uma breve descrição com pelo menos 5 caracteres.' });
    }
    if (Number.isNaN(parsedSetorId)) {
      return res.status(400).json({ error: 'Selecione o setor solicitante.' });
    }

    if (req.user.perfil === 'GESTOR' && !(req.user.setores || []).includes(parsedSetorId)) {
      return res.status(403).json({ error: 'Você só pode reservar ofícios para setores vinculados ao seu usuário.' });
    }

    if (anonimizado && !req.user.podeGerarOficioAnonimizado) {
      return res.status(403).json({ error: 'Seu usuário não possui permissão para gerar ofícios anonimizados (sigilosos).' });
    }

    const setorExists = await prisma.setor.findUnique({ where: { id: parsedSetorId }, select: { id: true } });
    if (!setorExists) {
      return res.status(400).json({ error: 'Setor solicitante não encontrado.' });
    }

    const { oficio, config } = await reservarOficio({
      destinatario,
      descricao,
      observacoes,
      setorId: parsedSetorId,
      dataEmissao,
      anonimizado,
      user: req.user
    });

    await logAudit({
      req,
      acao: 'CREATE',
      entidade: 'OFICIO',
      entidadeId: oficio.id,
      resumo: buildOficioAuditSummary(oficio, 'Ofício reservado'),
      detalhes: buildOficioAuditDetails(oficio)
    });

    res.status(201).json(maskOficioForUser(oficio, req.user, config));
  } catch (error) {
    console.error('[Oficios] Erro ao reservar ofício:', error);
    res.status(500).json({ error: 'Erro ao reservar numeração de ofício.' });
  }
});

// 5. PUT /api/oficios/:id — Editar / emitir ofício (nunca altera número/ano/numeroFormatado)
router.put('/:id', async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    if (Number.isNaN(id)) return res.status(400).json({ error: 'ID de ofício inválido.' });

    const existing = await prisma.oficio.findUnique({ where: { id }, include: OFICIO_INCLUDE });
    if (!existing) return res.status(404).json({ error: 'Ofício não encontrado.' });

    if (existing.status === 'CANCELADO') {
      return res.status(400).json({ error: 'Não é possível editar um ofício cancelado.' });
    }
    if (!podeEditarOficio(existing, req.user)) {
      return res.status(403).json({ error: 'Você não tem permissão para editar este ofício.' });
    }

    const dataToUpdate = {};

    if (req.body?.destinatario !== undefined) {
      const dest = String(req.body.destinatario || '').trim();
      if (dest.length < 2) {
        return res.status(400).json({ error: 'Destinatário deve ter pelo menos 2 caracteres.' });
      }
      dataToUpdate.destinatario = dest;
    }

    if (req.body?.descricao !== undefined) {
      const desc = String(req.body.descricao || '').trim();
      if (desc.length < 5) {
        return res.status(400).json({ error: 'Descrição deve ter pelo menos 5 caracteres.' });
      }
      dataToUpdate.descricao = desc;
    }

    if (req.body?.observacoes !== undefined) {
      const obs = String(req.body.observacoes || '').trim();
      dataToUpdate.observacoes = obs || null;
    }

    if (req.body?.setorId !== undefined) {
      const parsedSetorId = parseInt(req.body.setorId, 10);
      if (Number.isNaN(parsedSetorId)) {
        return res.status(400).json({ error: 'Setor inválido.' });
      }
      if (req.user.perfil === 'GESTOR' && !(req.user.setores || []).includes(parsedSetorId)) {
        return res.status(403).json({ error: 'Você só pode vincular o ofício a setores do seu usuário.' });
      }
      const setorExists = await prisma.setor.findUnique({ where: { id: parsedSetorId }, select: { id: true } });
      if (!setorExists) {
        return res.status(400).json({ error: 'Setor não encontrado.' });
      }
      dataToUpdate.setorId = parsedSetorId;
    }

    if (req.body?.dataEmissao !== undefined && req.body.dataEmissao) {
      dataToUpdate.dataEmissao = parseDateSafe(req.body.dataEmissao, existing.dataEmissao);
    }

    if (req.body?.dataEnvio !== undefined) {
      dataToUpdate.dataEnvio = req.body.dataEnvio ? parseDateSafe(req.body.dataEnvio, null) : null;
    }

    if (req.body?.protocoloExterno !== undefined) {
      const proto = String(req.body.protocoloExterno || '').trim();
      dataToUpdate.protocoloExterno = proto || null;
    }

    let changedToEmitido = false;
    if (req.body?.status !== undefined) {
      const nextStatus = String(req.body.status || '').toUpperCase().trim();
      if (!VALID_EDIT_STATUSES.has(nextStatus)) {
        return res.status(400).json({ error: 'Status inválido. Use RESERVADO ou EMITIDO (para cancelar utilize a ação de cancelamento).' });
      }
      if (nextStatus === 'EMITIDO' && existing.status !== 'EMITIDO') {
        changedToEmitido = true;
      }
      dataToUpdate.status = nextStatus;
    }

    if (req.body?.anonimizado !== undefined) {
      const nextAnon = Boolean(req.body.anonimizado);
      if (nextAnon !== Boolean(existing.anonimizado)) {
        if (existing.criadoPorId !== req.user.id || !req.user.podeGerarOficioAnonimizado) {
          return res.status(403).json({ error: 'Apenas o criador habilitado pode alterar a anonimização deste ofício.' });
        }
        dataToUpdate.anonimizado = nextAnon;
      }
    }

    const updated = await prisma.oficio.update({
      where: { id },
      data: dataToUpdate,
      include: OFICIO_INCLUDE
    });

    const config = await getOficioConfig();
    const auditTarget = {
      ...updated,
      // Se era ou passou a ser anonimizado, sanitiza auditoria para evitar vazamento retroativo
      anonimizado: Boolean(existing.anonimizado || updated.anonimizado)
    };

    await logAudit({
      req,
      acao: changedToEmitido ? 'STATUS' : 'UPDATE',
      entidade: 'OFICIO',
      entidadeId: updated.id,
      resumo: buildOficioAuditSummary(auditTarget, changedToEmitido ? 'Ofício marcado como EMITIDO' : 'Ofício atualizado'),
      detalhes: buildOficioAuditDetails(auditTarget)
    });

    res.json(maskOficioForUser(updated, req.user, config));
  } catch (error) {
    console.error('[Oficios] Erro ao atualizar ofício:', error);
    res.status(500).json({ error: 'Erro ao atualizar ofício.' });
  }
});

// 6. PATCH /api/oficios/:id/cancelar — Cancelamento lógico obrigatório com motivo
router.patch('/:id/cancelar', async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    if (Number.isNaN(id)) return res.status(400).json({ error: 'ID de ofício inválido.' });

    const motivo = String(req.body?.motivoCancelamento || '').trim();
    if (motivo.length < 5) {
      return res.status(400).json({ error: 'Informe uma justificativa de cancelamento com pelo menos 5 caracteres.' });
    }

    const existing = await prisma.oficio.findUnique({ where: { id }, include: OFICIO_INCLUDE });
    if (!existing) return res.status(404).json({ error: 'Ofício não encontrado.' });

    if (existing.status === 'CANCELADO') {
      return res.status(400).json({ error: 'Este ofício já está cancelado.' });
    }
    if (!podeCancelarOficio(existing, req.user)) {
      return res.status(403).json({ error: 'Você não tem permissão para cancelar este ofício.' });
    }

    const cancelled = await prisma.oficio.update({
      where: { id },
      data: {
        status: 'CANCELADO',
        canceladoEm: new Date(),
        canceladoPorId: req.user.id,
        motivoCancelamento: motivo
      },
      include: OFICIO_INCLUDE
    });

    const config = await getOficioConfig();
    await logAudit({
      req,
      acao: 'STATUS',
      entidade: 'OFICIO',
      entidadeId: cancelled.id,
      resumo: buildOficioAuditSummary(cancelled, 'Ofício cancelado'),
      detalhes: buildOficioAuditDetails(cancelled, { motivoCancelamento: motivo })
    });

    res.json(maskOficioForUser(cancelled, req.user, config));
  } catch (error) {
    console.error('[Oficios] Erro ao cancelar ofício:', error);
    res.status(500).json({ error: 'Erro ao cancelar ofício.' });
  }
});

// 7. POST /api/oficios/:id/anexo — Upload de PDF/DOC/DOCX em uploads/oficios/
router.post('/:id/anexo', handleSingleUpload, async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    if (Number.isNaN(id)) {
      if (req.file?.filename) safeDeleteAttachmentFile(req.file.filename);
      return res.status(400).json({ error: 'ID de ofício inválido.' });
    }
    if (!req.file) {
      return res.status(400).json({ error: 'Nenhum arquivo enviado.' });
    }

    const existing = await prisma.oficio.findUnique({ where: { id }, include: OFICIO_INCLUDE });
    if (!existing) {
      safeDeleteAttachmentFile(req.file.filename);
      return res.status(404).json({ error: 'Ofício não encontrado.' });
    }
    if (existing.status === 'CANCELADO') {
      safeDeleteAttachmentFile(req.file.filename);
      return res.status(400).json({ error: 'Não é possível anexar arquivo a um ofício cancelado.' });
    }
    if (!podeEditarOficio(existing, req.user)) {
      safeDeleteAttachmentFile(req.file.filename);
      return res.status(403).json({ error: 'Você não tem permissão para anexar arquivos neste ofício.' });
    }

    const oldPath = existing.anexoPath;
    const storedRelPath = `oficios/${req.file.filename}`;

    const updated = await prisma.oficio.update({
      where: { id },
      data: {
        anexoNome: req.file.originalname || req.file.filename,
        anexoPath: storedRelPath,
        anexoMime: req.file.mimetype || 'application/octet-stream',
        anexoTamanho: req.file.size || 0
      },
      include: OFICIO_INCLUDE
    });

    if (oldPath && oldPath !== storedRelPath) {
      safeDeleteAttachmentFile(oldPath);
    }

    const config = await getOficioConfig();
    await logAudit({
      req,
      acao: 'UPDATE',
      entidade: 'OFICIO',
      entidadeId: updated.id,
      resumo: buildOficioAuditSummary(updated, 'Anexo enviado ao ofício'),
      detalhes: buildOficioAuditDetails(updated, { anexoNome: updated.anexoNome })
    });

    res.json(maskOficioForUser(updated, req.user, config));
  } catch (error) {
    if (req.file?.filename) safeDeleteAttachmentFile(req.file.filename);
    console.error('[Oficios] Erro ao salvar anexo:', error);
    res.status(500).json({ error: 'Erro ao salvar anexo do ofício.' });
  }
});

// 8. GET /api/oficios/:id/anexo — Download autenticado com bloqueio 403 para sigilosos de terceiros
router.get('/:id/anexo', async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    if (Number.isNaN(id)) return res.status(400).json({ error: 'ID de ofício inválido.' });

    const oficio = await prisma.oficio.findUnique({ where: { id } });
    if (!oficio) return res.status(404).json({ error: 'Ofício não encontrado.' });

    if (!podeVisualizarConteudoReal(oficio, req.user)) {
      return res.status(403).json({ error: 'Acesso negado ao anexo de ofício anonimizado.' });
    }
    if (!oficio.anexoPath) {
      return res.status(404).json({ error: 'Este ofício não possui anexo.' });
    }

    const fullPath = resolveSafeOficioAttachmentPath(oficio.anexoPath);
    if (!fullPath || !fs.existsSync(fullPath)) {
      return res.status(404).json({ error: 'Arquivo de anexo não encontrado no servidor.' });
    }

    const safeDownloadName = String(oficio.anexoNome || path.basename(fullPath)).replace(/["\r\n]/g, '_');
    res.setHeader('Content-Type', oficio.anexoMime || 'application/octet-stream');
    res.setHeader('Content-Disposition', `inline; filename="${safeDownloadName}"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    return res.sendFile(fullPath);
  } catch (error) {
    console.error('[Oficios] Erro ao baixar anexo:', error);
    res.status(500).json({ error: 'Erro ao baixar anexo do ofício.' });
  }
});

// 9. DELETE /api/oficios/:id/anexo — Remoção segura do anexo (nunca exclui o ofício)
router.delete('/:id/anexo', async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    if (Number.isNaN(id)) return res.status(400).json({ error: 'ID de ofício inválido.' });

    const existing = await prisma.oficio.findUnique({ where: { id }, include: OFICIO_INCLUDE });
    if (!existing) return res.status(404).json({ error: 'Ofício não encontrado.' });

    if (existing.status === 'CANCELADO') {
      return res.status(400).json({ error: 'Não é possível remover anexo de um ofício cancelado.' });
    }
    if (!podeEditarOficio(existing, req.user)) {
      return res.status(403).json({ error: 'Você não tem permissão para remover o anexo deste ofício.' });
    }

    const oldPath = existing.anexoPath;
    const oldName = existing.anexoNome;

    const updated = await prisma.oficio.update({
      where: { id },
      data: {
        anexoNome: null,
        anexoPath: null,
        anexoMime: null,
        anexoTamanho: null
      },
      include: OFICIO_INCLUDE
    });

    if (oldPath) {
      safeDeleteAttachmentFile(oldPath);
    }

    const config = await getOficioConfig();
    await logAudit({
      req,
      acao: 'UPDATE',
      entidade: 'OFICIO',
      entidadeId: updated.id,
      resumo: buildOficioAuditSummary(updated, 'Anexo removido do ofício'),
      detalhes: buildOficioAuditDetails(updated, { anexoRemovido: oldName })
    });

    res.json(maskOficioForUser(updated, req.user, config));
  } catch (error) {
    console.error('[Oficios] Erro ao remover anexo:', error);
    res.status(500).json({ error: 'Erro ao remover anexo do ofício.' });
  }
});

module.exports = router;
