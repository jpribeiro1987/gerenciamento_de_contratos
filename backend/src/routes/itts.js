const express = require('express');
const path = require('path');
const multer = require('multer');
const { sendEmail, getAppBaseUrl } = require('../services/emailService');
const { ensureInitialEmailsSnapshot, resolveEmailsCobranca } = require('../services/cobrancaHelper');
const { authenticateToken, requireRoles, requireAdminModules } = require('../middleware/auth');
const { saveBufferToDisk, readAttachment, deleteAttachmentIfDisk, normalizeAttachmentPreview } = require('../services/fileStorageService');
const { logAudit } = require('../services/auditService');

const router = express.Router();
const prisma = require('../prisma');

router.use(authenticateToken, (req, res, next) => {
  const allowed = req.method === 'GET'
    ? ['itts', 'dashboard', 'calendario', 'relatorios', 'esclarecimentos']
    : ['itts'];
  return requireAdminModules(...allowed)(req, res, next);
});

const ALLOWED_DOC_MIMES = new Set([
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
]);
const ALLOWED_DOC_EXTS = new Set(['.pdf', '.doc', '.docx']);

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#039;');
}

// Configuração do Multer com validação estrita de tipo (PDF/DOC/DOCX)
const upload = multer({ 
  storage: multer.memoryStorage(),
  limits: { fileSize: 20 * 1024 * 1024, fieldSize: 20 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    if (ALLOWED_DOC_MIMES.has(file.mimetype) && ALLOWED_DOC_EXTS.has(ext)) {
      cb(null, true);
    } else {
      cb(new Error('Tipo de arquivo não permitido. Envie apenas PDF, DOC ou DOCX.'));
    }
  }
});

// Consolida revisões legadas (caso existam em bancos antigos) promovendo o último anexo para a ITT e removendo o histórico de revisões
async function consolidateIttAttachments() {
  try {
    const revisoes = await prisma.revisaoItt.findMany({
      orderBy: [{ criado_em: 'desc' }, { id: 'desc' }]
    });
    if (revisoes.length === 0) return;

    console.log(`[Migration] Consolidando ${revisoes.length} revisões antigas de ITT para manter apenas a última versão...`);
    const latestWithAnexoByItt = new Map();
    for (const r of revisoes) {
      if (r.anexos && !latestWithAnexoByItt.has(r.ittId)) {
        latestWithAnexoByItt.set(r.ittId, r.anexos);
      }
    }

    for (const [ittId, latestAnexo] of latestWithAnexoByItt.entries()) {
      await prisma.itt.update({
        where: { id: ittId },
        data: { anexos: latestAnexo }
      });
    }

    await prisma.revisaoItt.deleteMany();
    console.log('[Migration] Consolidação de anexos das ITTs concluída!');
  } catch (err) {
    console.error('[Migration] Erro ao consolidar revisões de ITT:', err);
  }
}

// Get all ITTs (suporta filtros opcionais e paginação retrocompatível via ?page=&limit=)
router.get('/', async (req, res) => {
  const { setorId, status, search, page, limit } = req.query;
  
  try {
    const sectorMap = await ensureInitialEmailsSnapshot();
    let whereClause = {};
    if (req.user.perfil === 'GESTOR') {
      whereClause = { setorId: { in: req.user.setores || [] } };
    } else if (setorId && setorId !== 'TODOS') {
      whereClause = { setorId: parseInt(setorId, 10) };
    }
    
    const itts = await prisma.itt.findMany({
      where: whereClause,
      select: {
        id: true,
        titulo: true,
        setorId: true,
        data_emissao: true,
        data_vigencia_fim: true,
        dias_alerta: true,
        emails_cobranca: true,
        status: true,
        status_anterior: true,
        observacao: true,
        criado_por: true,
        atualizado_em: true,
        criado_em: true,
        setor: true
      },
      orderBy: { data_vigencia_fim: 'asc' }
    });

    const ittsAnexos = await prisma.$queryRaw`SELECT id, SUBSTR(anexos, 1, 80) as mime FROM Itt WHERE anexos IS NOT NULL`;

    const mapItts = {};
    for (const row of ittsAnexos) mapItts[row.id] = normalizeAttachmentPreview(row.mime);

    itts.forEach(i => {
      i.emails_cobranca = resolveEmailsCobranca(i, sectorMap);
      if (mapItts[i.id]) i.anexos = mapItts[i.id];
    });

    // Calcular o status dinamicamente baseado na data de hoje
    const today = new Date();
    today.setHours(0,0,0,0);

    let updatedItts = itts.map(itt => {
      if (itt.status === 'CANCELADO' || itt.status === 'REVISADO' || itt.status === 'EM_ANALISE' || itt.status === 'EM_ESCLARECIMENTO') {
        return itt;
      }
      
      if (!itt.data_vigencia_fim) {
        return itt;
      }

      const diffTime = new Date(itt.data_vigencia_fim).getTime() - today.getTime();
      const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));

      let calcStatus = 'VIGENTE';
      if (diffDays < 0) {
        calcStatus = 'VENCIDO';
      } else if (diffDays <= itt.dias_alerta) {
        calcStatus = 'A_VENCER';
      }

      return { ...itt, status: calcStatus };
    });

    if (status && status !== 'TODOS') {
      updatedItts = updatedItts.filter(i => i.status === status);
    }
    if (search && String(search).trim()) {
      const q = String(search).trim().toLowerCase();
      updatedItts = updatedItts.filter(i =>
        (i.titulo || '').toLowerCase().includes(q) ||
        (i.setor?.nome || '').toLowerCase().includes(q) ||
        (i.observacao || '').toLowerCase().includes(q)
      );
    }

    if (page !== undefined) {
      const pageNum = Math.max(1, parseInt(page, 10) || 1);
      const limitNum = Math.min(200, Math.max(1, parseInt(limit, 10) || 20));
      const total = updatedItts.length;
      const start = (pageNum - 1) * limitNum;
      return res.json({
        data: updatedItts.slice(start, start + limitNum),
        pagination: { page: pageNum, limit: limitNum, total, totalPages: Math.max(1, Math.ceil(total / limitNum)) }
      });
    }

    res.json(updatedItts);
  } catch (error) {
    res.status(500).json({ error: 'Erro ao buscar ITTs' });
  }
});

// Create new ITT
router.post('/', requireRoles('ADMIN'), upload.single('pdf'), async (req, res) => {
  try {
    const data = req.body;
    
    let anexos = null;
    if (req.file) {
      anexos = saveBufferToDisk('itts', req.file.originalname, req.file.mimetype, req.file.buffer);
    }

    const newItt = await prisma.itt.create({
      data: {
        titulo: data.titulo,
        setorId: parseInt(data.setorId),
        data_emissao: data.data_emissao ? new Date(data.data_emissao) : null,
        data_vigencia_fim: data.data_vigencia_fim ? new Date(data.data_vigencia_fim) : null,
        dias_alerta: data.dias_alerta ? parseInt(data.dias_alerta) : 30,
        emails_cobranca: data.emails_cobranca || '',
        status: data.status || 'VIGENTE',
        observacao: data.observacao,
        anexos: anexos
      }
    });
    await logAudit({ req, acao: 'CREATE', entidade: 'ITT', entidadeId: newItt.id, resumo: `ITT criada: ${newItt.titulo}` });
    res.status(201).json(newItt);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Erro ao criar ITT' });
  }
});

// Update ITT
router.put('/:id', requireRoles('ADMIN'), upload.single('pdf'), async (req, res) => {
  try {
    const parsedId = parseInt(req.params.id, 10);
    const data = req.body;
    const existing = await prisma.itt.findUnique({ where: { id: parsedId }, select: { anexos: true } });

    const updateData = {};
    
    if (data.titulo !== undefined) updateData.titulo = data.titulo;
    if (data.setorId !== undefined) updateData.setorId = parseInt(data.setorId);
    if (data.data_emissao !== undefined) updateData.data_emissao = data.data_emissao ? new Date(data.data_emissao) : null;
    if (data.data_vigencia_fim !== undefined) updateData.data_vigencia_fim = data.data_vigencia_fim ? new Date(data.data_vigencia_fim) : null;
    if (data.dias_alerta !== undefined) updateData.dias_alerta = data.dias_alerta ? parseInt(data.dias_alerta) : 30;
    if (data.emails_cobranca !== undefined) updateData.emails_cobranca = data.emails_cobranca;
    if (data.observacao !== undefined) updateData.observacao = data.observacao;
    if (data.status !== undefined) updateData.status = data.status;

    if (req.file) {
      updateData.anexos = saveBufferToDisk('itts', req.file.originalname, req.file.mimetype, req.file.buffer);
      if (existing?.anexos) deleteAttachmentIfDisk(existing.anexos);
    }

    const updated = await prisma.itt.update({
      where: { id: parsedId },
      data: updateData
    });

    // Garante que não existam revisões antigas vinculadas (mantém apenas a última versão na ITT)
    await prisma.revisaoItt.deleteMany({
      where: { ittId: parsedId }
    });

    await logAudit({ req, acao: 'UPDATE', entidade: 'ITT', entidadeId: updated.id, resumo: `ITT atualizada: ${updated.titulo}` });
    res.json(updated);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Erro ao atualizar ITT' });
  }
});

// Download/View PDF
router.get('/:id/anexo', async (req, res) => {
  try {
    const parsedId = parseInt(req.params.id, 10);
    const itt = await prisma.itt.findUnique({ where: { id: parsedId } });

    if (!itt || !itt.anexos) {
      return res.status(404).json({ error: 'Anexo não encontrado' });
    }
    if (req.user.perfil === 'GESTOR' && !(req.user.setores || []).includes(itt.setorId)) {
      return res.status(403).json({ error: 'Sem permissão para acessar este anexo.' });
    }

    const parsed = readAttachment(itt.anexos, ALLOWED_DOC_MIMES);
    if (!parsed) {
      return res.status(404).json({ error: 'Arquivo do anexo não encontrado.' });
    }

    const disposition = parsed.mimeType === 'application/pdf' ? 'inline' : 'attachment';
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Type', parsed.mimeType);
    res.setHeader('Content-Disposition', `${disposition}; filename="itt_${parsedId}.${parsed.extension}"`);
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.send(parsed.buffer);
  } catch (error) {
    res.status(500).json({ error: 'Erro ao buscar anexo' });
  }
});

// Delete ITT PDF
router.delete('/:id/anexo', requireRoles('ADMIN'), async (req, res) => {
  try {
    const parsedId = parseInt(req.params.id, 10);
    const existing = await prisma.itt.findUnique({ where: { id: parsedId }, select: { anexos: true, titulo: true } });
    if (existing?.anexos) deleteAttachmentIfDisk(existing.anexos);
    await prisma.itt.update({
      where: { id: parsedId },
      data: { anexos: null }
    });
    await logAudit({ req, acao: 'DELETE', entidade: 'ITT', entidadeId: parsedId, resumo: `Anexo removido da ITT ${existing?.titulo || parsedId}` });
    res.status(204).send();
  } catch (error) {
    res.status(500).json({ error: 'Erro ao remover anexo' });
  }
});

// Send manual alert email
router.post('/:id/alert-manual', requireRoles('ADMIN'), async (req, res) => {
  try {
    const { id } = req.params;
    const itt = await prisma.itt.findUnique({
      where: { id: parseInt(id) },
      include: {
        setor: {
          include: { usuarios: true }
        }
      }
    });

    if (!itt) return res.status(404).json({ error: 'ITT não encontrada' });

    const sectorMap = await ensureInitialEmailsSnapshot();
    const effectiveEmails = resolveEmailsCobranca(itt, sectorMap);
    let emails = effectiveEmails ? effectiveEmails.split(',').map(e => e.trim()).filter(e => e) : [];
    const uniqueEmails = [...new Set(emails)].join(',');
    if (!uniqueEmails) {
      return res.status(400).json({ error: 'Nenhum e-mail de cobrança configurado para esta ITT.' });
    }

    const configSubject = await prisma.configuracao.findUnique({ where: { chave: 'EMAIL_TEMPLATE_SUBJECT_ITT' } });
    const configBody = await prisma.configuracao.findUnique({ where: { chave: 'EMAIL_TEMPLATE_BODY_ITT' } });
    const appUrl = `${await getAppBaseUrl()}/`;

    let subject = configSubject?.valor || `Alerta Manual: {{empresa}}`;
    let html = configBody?.valor || `<p>Atenção à Instrução Técnica <b>{{empresa}}</b> (Setor: {{setor}}).</p><p>Revisão prevista para o dia {{data_vencimento}}.</p><p>Acesse o sistema pelo endereço <a href="${escapeHtml(appUrl)}">${escapeHtml(appUrl)}</a>.</p>`;

    const dataFormatada = itt.data_vigencia_fim 
      ? new Date(itt.data_vigencia_fim).toLocaleDateString('pt-BR', { timeZone: 'UTC' }) 
      : 'Indeterminado';

    // Calculate days left
    let diffDays = '-';
    if (itt.data_vigencia_fim) {
      const today = new Date();
      today.setHours(0,0,0,0);
      const diffTime = new Date(itt.data_vigencia_fim).getTime() - today.getTime();
      diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
    }

    const diasAbs = Math.abs(diffDays);
    const prazoTexto = diffDays > 0 ? `tem revisão/vencimento em ${diasAbs} dias` :
                       diffDays === 0 ? `tem revisão/vencimento hoje` :
                       `já venceu/passou da revisão há ${diasAbs} dias`;

    subject = subject
      .replace(/tem revisão\/vencimento em {{dias}} dias/gi, prazoTexto)
      .replace(/vencer[áa] em {{dias}} dias/gi, prazoTexto)
      .replace(/{{tipo}}/g, 'Instrução Técnica (ITT)')
      .replace(/{{empresa}}/g, itt.titulo)
      .replace(/{{setor}}/g, itt.setor.nome)
      .replace(/{{dias}}/g, diasAbs)
      .replace(/{{prazo_texto}}/g, prazoTexto)
      .replace(/{{data_vencimento}}/g, dataFormatada)
      .replace(/{{status_vencimento}}/g, diffDays >= 0 ? 'VENCERÁ EM' : 'VENCEU HÁ')
      .replace(/{{link}}/g, appUrl);

    html = html
      .replace(/tem revisão\/vencimento em {{dias}} dias/gi, prazoTexto)
      .replace(/vencer[áa] em {{dias}} dias/gi, prazoTexto)
      .replace(/{{tipo}}/g, 'Instrução Técnica (ITT)')
      .replace(/{{empresa}}/g, escapeHtml(itt.titulo))
      .replace(/{{setor}}/g, escapeHtml(itt.setor.nome))
      .replace(/{{dias}}/g, diasAbs)
      .replace(/{{prazo_texto}}/g, prazoTexto)
      .replace(/{{data_vencimento}}/g, dataFormatada)
      .replace(/{{status_vencimento}}/g, diffDays >= 0 ? 'VENCERÁ EM' : 'VENCEU HÁ')
      .replace(/{{link}}/g, escapeHtml(appUrl));

    const { success, error } = await sendEmail(uniqueEmails, subject, html);

    // Record manual alert
    await prisma.historicoAlertaItt.create({
      data: {
        ittId: itt.id,
        destinatarios: uniqueEmails,
        status_envio: success ? 'SUCESSO_MANUAL' : 'ERRO_MANUAL',
        erro: error
      }
    });

    if (success) {
      res.json({ message: 'Alerta enviado com sucesso' });
    } else {
      res.status(500).json({ error: 'Falha ao enviar e-mail' });
    }
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Erro ao enviar alerta manual' });
  }
});

// Delete ITT
router.delete('/:id', requireRoles('ADMIN'), async (req, res) => {
  try {
    const parsedId = parseInt(req.params.id, 10);
    const existing = await prisma.itt.findUnique({ where: { id: parsedId }, select: { anexos: true, titulo: true } });
    if (existing?.anexos) deleteAttachmentIfDisk(existing.anexos);

    await prisma.historicoAlertaItt.deleteMany({
      where: { ittId: parsedId }
    });
    
    await prisma.revisaoItt.deleteMany({
      where: { ittId: parsedId }
    });

    await prisma.esclarecimento.deleteMany({
      where: { entidade_tipo: 'itt', entidade_id: parsedId }
    });

    await prisma.itt.delete({
      where: { id: parsedId }
    });

    await logAudit({ req, acao: 'DELETE', entidade: 'ITT', entidadeId: parsedId, resumo: `ITT excluída: ${existing?.titulo || parsedId}` });
    
    res.status(204).send();
  } catch (error) {
    console.error("Erro ao excluir ITT:", error);
    res.status(500).json({ error: 'Erro ao excluir ITT' });
  }
});

router.consolidateIttAttachments = consolidateIttAttachments;

module.exports = router;
