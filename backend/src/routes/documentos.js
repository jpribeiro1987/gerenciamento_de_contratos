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
    ? ['documentos', 'dashboard', 'calendario', 'relatorios', 'esclarecimentos']
    : ['documentos'];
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

// Get all Documentos (suporta filtros opcionais e paginação retrocompatível via ?page=&limit=)
router.get('/', async (req, res) => {
  const { setorId, status, search, tipo, page, limit } = req.query;
  
  try {
    const sectorMap = await ensureInitialEmailsSnapshot();
    let whereClause = {};
    if (req.user.perfil === 'GESTOR') {
      whereClause = { setorId: { in: req.user.setores || [] } };
    } else if (setorId && setorId !== 'TODOS') {
      whereClause = { setorId: parseInt(setorId, 10) };
    }
    
    const documentos = await prisma.documento.findMany({
      where: whereClause,
      select: {
        id: true,
        tipo: true,
        orgao_emissor: true,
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
        setor: true,
        renovacoes: {
          orderBy: { criado_em: 'desc' },
          take: 1,
          select: {
            id: true,
            documentoId: true,
            descricao: true,
            nova_data_vigencia: true,
            criado_em: true
          }
        }
      },
      orderBy: { data_vigencia_fim: 'asc' }
    });

    const documentosAnexos = await prisma.$queryRaw`SELECT id, SUBSTR(anexos, 1, 80) as mime FROM Documento WHERE anexos IS NOT NULL`;
    const renovacoesAnexos = await prisma.$queryRaw`SELECT id, SUBSTR(anexos, 1, 80) as mime FROM RenovacaoDocumento WHERE anexos IS NOT NULL`;

    const mapDocumentos = {};
    for (const row of documentosAnexos) mapDocumentos[row.id] = normalizeAttachmentPreview(row.mime);

    const mapRenovacoes = {};
    for (const row of renovacoesAnexos) mapRenovacoes[row.id] = normalizeAttachmentPreview(row.mime);

    documentos.forEach(d => {
      d.emails_cobranca = resolveEmailsCobranca(d, sectorMap);
      if (mapDocumentos[d.id]) d.anexos = mapDocumentos[d.id];
      if (d.renovacoes && d.renovacoes.length > 0) {
        d.renovacoes.forEach(r => {
          if (mapRenovacoes[r.id]) r.anexos = mapRenovacoes[r.id];
        });
      }
    });

    const today = new Date();
    today.setHours(0,0,0,0);

    let updatedDocs = documentos.map(doc => {
      if (doc.status === 'CANCELADO' || doc.status === 'RENOVADO' || doc.status === 'EM_ANALISE' || doc.status === 'EM_ESCLARECIMENTO') {
        return doc;
      }
      
      if (!doc.data_vigencia_fim) {
        return doc;
      }

      const diffTime = new Date(doc.data_vigencia_fim).getTime() - today.getTime();
      const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));

      let calcStatus = 'VIGENTE';
      if (diffDays < 0) {
        calcStatus = 'VENCIDO';
      } else if (diffDays <= doc.dias_alerta) {
        calcStatus = 'A_VENCER';
      }

      return { ...doc, status: calcStatus };
    });

    if (status && status !== 'TODOS') {
      updatedDocs = updatedDocs.filter(d => d.status === status);
    }
    if (tipo && tipo !== 'TODOS') {
      updatedDocs = updatedDocs.filter(d => d.tipo === tipo);
    }
    if (search && String(search).trim()) {
      const q = String(search).trim().toLowerCase();
      updatedDocs = updatedDocs.filter(d =>
        (d.titulo || '').toLowerCase().includes(q) ||
        (d.orgao_emissor || '').toLowerCase().includes(q) ||
        (d.setor?.nome || '').toLowerCase().includes(q) ||
        (d.observacao || '').toLowerCase().includes(q)
      );
    }

    if (page !== undefined) {
      const pageNum = Math.max(1, parseInt(page, 10) || 1);
      const limitNum = Math.min(200, Math.max(1, parseInt(limit, 10) || 20));
      const total = updatedDocs.length;
      const start = (pageNum - 1) * limitNum;
      return res.json({
        data: updatedDocs.slice(start, start + limitNum),
        pagination: { page: pageNum, limit: limitNum, total, totalPages: Math.max(1, Math.ceil(total / limitNum)) }
      });
    }

    res.json(updatedDocs);
  } catch (error) {
    res.status(500).json({ error: 'Erro ao buscar Documentos' });
  }
});

// Create new Documento
router.post('/', requireRoles('ADMIN'), upload.single('pdf'), async (req, res) => {
  try {
    const data = req.body;
    
    let anexos = null;
    if (req.file) {
      anexos = saveBufferToDisk('documentos', req.file.originalname, req.file.mimetype, req.file.buffer);
    }

    const newDoc = await prisma.documento.create({
      data: {
        tipo: data.tipo || 'CND',
        orgao_emissor: data.orgao_emissor,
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
    await logAudit({ req, acao: 'CREATE', entidade: 'DOCUMENTO', entidadeId: newDoc.id, resumo: `Documento criado: ${newDoc.titulo}` });
    res.status(201).json(newDoc);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Erro ao criar Documento' });
  }
});

// Update Documento
router.put('/:id', requireRoles('ADMIN'), upload.single('pdf'), async (req, res) => {
  try {
    const parsedId = parseInt(req.params.id, 10);
    const data = req.body;
    const existing = await prisma.documento.findUnique({ where: { id: parsedId }, select: { anexos: true } });

    const updateData = {};
    
    if (data.tipo !== undefined) updateData.tipo = data.tipo;
    if (data.orgao_emissor !== undefined) updateData.orgao_emissor = data.orgao_emissor;
    if (data.titulo !== undefined) updateData.titulo = data.titulo;
    if (data.setorId !== undefined) updateData.setorId = parseInt(data.setorId);
    if (data.data_emissao !== undefined) updateData.data_emissao = data.data_emissao ? new Date(data.data_emissao) : null;
    if (data.data_vigencia_fim !== undefined) updateData.data_vigencia_fim = data.data_vigencia_fim ? new Date(data.data_vigencia_fim) : null;
    if (data.dias_alerta !== undefined) updateData.dias_alerta = data.dias_alerta ? parseInt(data.dias_alerta) : 30;
    if (data.emails_cobranca !== undefined) updateData.emails_cobranca = data.emails_cobranca;
    if (data.observacao !== undefined) updateData.observacao = data.observacao;
    if (data.status !== undefined) updateData.status = data.status;

    if (req.file) {
      updateData.anexos = saveBufferToDisk('documentos', req.file.originalname, req.file.mimetype, req.file.buffer);
      if (existing?.anexos) deleteAttachmentIfDisk(existing.anexos);
    }

    const updated = await prisma.documento.update({
      where: { id: parsedId },
      data: updateData
    });
    await logAudit({ req, acao: 'UPDATE', entidade: 'DOCUMENTO', entidadeId: updated.id, resumo: `Documento atualizado: ${updated.titulo}` });
    res.json(updated);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Erro ao atualizar Documento' });
  }
});

// Download/View PDF
router.get('/:id/anexo', async (req, res) => {
  try {
    const parsedId = parseInt(req.params.id, 10);
    const doc = await prisma.documento.findUnique({ where: { id: parsedId } });

    if (!doc || !doc.anexos) {
      return res.status(404).json({ error: 'Anexo não encontrado' });
    }
    if (req.user.perfil === 'GESTOR' && !(req.user.setores || []).includes(doc.setorId)) {
      return res.status(403).json({ error: 'Sem permissão para acessar este anexo.' });
    }

    const parsed = readAttachment(doc.anexos, ALLOWED_DOC_MIMES);
    if (!parsed) {
      return res.status(404).json({ error: 'Arquivo do anexo não encontrado.' });
    }

    const disposition = parsed.mimeType === 'application/pdf' ? 'inline' : 'attachment';
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Type', parsed.mimeType);
    res.setHeader('Content-Disposition', `${disposition}; filename="doc_${parsedId}.${parsed.extension}"`);
    res.send(parsed.buffer);
  } catch (error) {
    res.status(500).json({ error: 'Erro ao buscar anexo' });
  }
});

// Delete Documento PDF
router.delete('/:id/anexo', requireRoles('ADMIN'), async (req, res) => {
  try {
    const parsedId = parseInt(req.params.id, 10);
    const existing = await prisma.documento.findUnique({ where: { id: parsedId }, select: { anexos: true, titulo: true } });
    if (existing?.anexos) deleteAttachmentIfDisk(existing.anexos);
    await prisma.documento.update({
      where: { id: parsedId },
      data: { anexos: null }
    });
    await logAudit({ req, acao: 'DELETE', entidade: 'DOCUMENTO', entidadeId: parsedId, resumo: `Anexo removido do documento ${existing?.titulo || parsedId}` });
    res.status(204).send();
  } catch (error) {
    res.status(500).json({ error: 'Erro ao remover anexo' });
  }
});

// Send manual alert email
router.post('/:id/alert-manual', requireRoles('ADMIN'), async (req, res) => {
  try {
    const { id } = req.params;
    const doc = await prisma.documento.findUnique({
      where: { id: parseInt(id) },
      include: {
        setor: {
          include: { usuarios: true }
        }
      }
    });

    if (!doc) return res.status(404).json({ error: 'Documento não encontrado' });

    const sectorMap = await ensureInitialEmailsSnapshot();
    const effectiveEmails = resolveEmailsCobranca(doc, sectorMap);
    let emails = effectiveEmails ? effectiveEmails.split(',').map(e => e.trim()).filter(e => e) : [];
    const uniqueEmails = [...new Set(emails)].join(',');
    if (!uniqueEmails) {
      return res.status(400).json({ error: 'Nenhum e-mail de cobrança configurado para este documento.' });
    }

    const configSubject = await prisma.configuracao.findUnique({ where: { chave: 'EMAIL_TEMPLATE_SUBJECT_DOC' } });
    const configBody = await prisma.configuracao.findUnique({ where: { chave: 'EMAIL_TEMPLATE_BODY_DOC' } });
    const appUrl = `${await getAppBaseUrl()}/`;

    let subject = configSubject?.valor || `Alerta Manual: {{empresa}}`;
    let html = configBody?.valor || `<p>Atenção ao Documento <b>{{empresa}}</b> (Setor: {{setor}}).</p><p>Vencimento previsto para o dia {{data_vencimento}}.</p><p>Acesse o sistema pelo endereço <a href="${escapeHtml(appUrl)}">${escapeHtml(appUrl)}</a>.</p>`;

    const dataFormatada = doc.data_vigencia_fim 
      ? new Date(doc.data_vigencia_fim).toLocaleDateString('pt-BR', { timeZone: 'UTC' }) 
      : 'Indeterminado';

    // Calculate days left
    let diffDays = '-';
    if (doc.data_vigencia_fim) {
      const today = new Date();
      today.setHours(0,0,0,0);
      const diffTime = new Date(doc.data_vigencia_fim).getTime() - today.getTime();
      diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
    }

    const diasAbs = Math.abs(diffDays);
    const prazoTexto = diffDays > 0 ? `vencerá em ${diasAbs} dias` :
                       diffDays === 0 ? `vence hoje` :
                       `venceu há ${diasAbs} dias`;

    subject = subject
      .replace(/vencer[áa] em {{dias}} dias/gi, prazoTexto)
      .replace(/{{tipo}}/g, 'Documento/CND')
      .replace(/{{empresa}}/g, doc.titulo)
      .replace(/{{setor}}/g, doc.setor.nome)
      .replace(/{{dias}}/g, diasAbs)
      .replace(/{{prazo_texto}}/g, prazoTexto)
      .replace(/{{data_vencimento}}/g, dataFormatada)
      .replace(/{{status_vencimento}}/g, diffDays >= 0 ? 'VENCERÁ EM' : 'VENCEU HÁ')
      .replace(/{{link}}/g, appUrl);

    html = html
      .replace(/vencer[áa] em {{dias}} dias/gi, prazoTexto)
      .replace(/{{tipo}}/g, 'Documento/CND')
      .replace(/{{empresa}}/g, escapeHtml(doc.titulo))
      .replace(/{{setor}}/g, escapeHtml(doc.setor.nome))
      .replace(/{{dias}}/g, diasAbs)
      .replace(/{{prazo_texto}}/g, prazoTexto)
      .replace(/{{data_vencimento}}/g, dataFormatada)
      .replace(/{{status_vencimento}}/g, diffDays >= 0 ? 'VENCERÁ EM' : 'VENCEU HÁ')
      .replace(/{{link}}/g, escapeHtml(appUrl));

    const { success, error } = await sendEmail(uniqueEmails, subject, html);

    // Record manual alert
    await prisma.historicoAlertaDocumento.create({
      data: {
        documentoId: doc.id,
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

// Delete Documento
router.delete('/:id', requireRoles('ADMIN'), async (req, res) => {
  try {
    const parsedId = parseInt(req.params.id, 10);
    const existing = await prisma.documento.findUnique({ where: { id: parsedId }, include: { renovacoes: true } });
    if (existing?.anexos) deleteAttachmentIfDisk(existing.anexos);
    for (const r of (existing?.renovacoes || [])) {
      if (r.anexos) deleteAttachmentIfDisk(r.anexos);
    }

    await prisma.historicoAlertaDocumento.deleteMany({
      where: { documentoId: parsedId }
    });
    
    await prisma.renovacaoDocumento.deleteMany({
      where: { documentoId: parsedId }
    });

    await prisma.esclarecimento.deleteMany({
      where: { entidade_tipo: 'cnd_documento', entidade_id: parsedId }
    });

    await prisma.documento.delete({
      where: { id: parsedId }
    });

    await logAudit({ req, acao: 'DELETE', entidade: 'DOCUMENTO', entidadeId: parsedId, resumo: `Documento excluído: ${existing?.titulo || parsedId}` });
    
    res.status(204).send();
  } catch (error) {
    console.error("Erro ao excluir Documento:", error);
    res.status(500).json({ error: 'Erro ao excluir Documento' });
  }
});

// --- RENOVACOES ---

// Get all renovacoes for a Documento
router.get('/:id/renovacoes', async (req, res) => {
  try {
    const parsedId = parseInt(req.params.id, 10);
    const doc = await prisma.documento.findUnique({ where: { id: parsedId }, select: { id: true, setorId: true } });
    if (!doc) return res.status(404).json({ error: 'Documento não encontrado' });
    if (req.user.perfil === 'GESTOR' && !(req.user.setores || []).includes(doc.setorId)) {
      return res.status(403).json({ error: 'Sem permissão para visualizar renovações deste documento.' });
    }
    const renovacoes = await prisma.renovacaoDocumento.findMany({
      where: { documentoId: parsedId },
      orderBy: { criado_em: 'desc' }
    });
    res.json(renovacoes);
  } catch (error) {
    res.status(500).json({ error: 'Erro ao buscar renovações' });
  }
});

// Create new renovacao
router.post('/:id/renovacoes', requireRoles('ADMIN'), upload.single('pdf'), async (req, res) => {
  try {
    const { id } = req.params;
    const data = req.body;
    
    let anexos = null;
    if (req.file) {
      anexos = saveBufferToDisk('renovacoes', req.file.originalname, req.file.mimetype, req.file.buffer);
    }

    const nova_data = new Date(data.nova_data_vigencia);

    // Create renovacao
    const renovacao = await prisma.renovacaoDocumento.create({
      data: {
        documentoId: parseInt(id),
        descricao: data.descricao,
        nova_data_vigencia: nova_data,
        anexos: anexos
      }
    });

    // Update parent Documento
    const updateData = { data_vigencia_fim: nova_data };
    
    const now = new Date();
    const diffTime = nova_data - now;
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
    
    let novoStatus = 'VIGENTE';
    if (diffDays < 0) {
      novoStatus = 'VENCIDO';
    } else if (diffDays <= 30) {
      novoStatus = 'A_VENCER';
    }
    const docAtual = await prisma.documento.findUnique({ where: { id: parseInt(id) }, select: { status: true } });
    if (docAtual?.status === 'EM_ESCLARECIMENTO') {
      updateData.status_anterior = novoStatus;
    } else {
      updateData.status = novoStatus;
    }

    await prisma.documento.update({
      where: { id: parseInt(id) },
      data: updateData
    });

    res.status(201).json(renovacao);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Erro ao criar renovação' });
  }
});

// Download/View Renovacao PDF
router.get('/renovacoes/:idRenovacao/anexo', async (req, res) => {
  try {
    const parsedRenId = parseInt(req.params.idRenovacao, 10);
    const renovacao = await prisma.renovacaoDocumento.findUnique({
      where: { id: parsedRenId },
      include: { documento: { select: { id: true, setorId: true } } }
    });

    if (!renovacao || !renovacao.anexos) {
      return res.status(404).json({ error: 'Anexo não encontrado' });
    }
    if (req.user.perfil === 'GESTOR' && !(req.user.setores || []).includes(renovacao.documento?.setorId)) {
      return res.status(403).json({ error: 'Sem permissão para acessar este anexo.' });
    }

    const parsed = readAttachment(renovacao.anexos, ALLOWED_DOC_MIMES);
    if (!parsed) {
      return res.status(404).json({ error: 'Arquivo do anexo não encontrado.' });
    }

    const disposition = parsed.mimeType === 'application/pdf' ? 'inline' : 'attachment';
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Type', parsed.mimeType);
    res.setHeader('Content-Disposition', `${disposition}; filename="renovacao_${parsedRenId}.${parsed.extension}"`);
    res.send(parsed.buffer);
  } catch (error) {
    res.status(500).json({ error: 'Erro ao buscar anexo' });
  }
});

// Delete renovacao PDF
router.delete('/renovacoes/:idRenovacao/anexo', requireRoles('ADMIN'), async (req, res) => {
  try {
    const parsedId = parseInt(req.params.idRenovacao, 10);
    const existing = await prisma.renovacaoDocumento.findUnique({ where: { id: parsedId }, select: { anexos: true } });
    if (existing?.anexos) deleteAttachmentIfDisk(existing.anexos);
    await prisma.renovacaoDocumento.update({
      where: { id: parsedId },
      data: { anexos: null }
    });
    res.status(204).send();
  } catch (error) {
    res.status(500).json({ error: 'Erro ao remover anexo da renovação' });
  }
});

// Update renovacao
router.put('/renovacoes/:idRenovacao', requireRoles('ADMIN'), upload.single('pdf'), async (req, res) => {
  try {
    const parsedId = parseInt(req.params.idRenovacao, 10);
    const data = req.body;
    
    const updateData = {};
    if (data.descricao !== undefined) updateData.descricao = data.descricao;
    if (data.nova_data_vigencia !== undefined) updateData.nova_data_vigencia = new Date(data.nova_data_vigencia);
    
    if (req.file) {
      const existing = await prisma.renovacaoDocumento.findUnique({ where: { id: parsedId }, select: { anexos: true } });
      if (existing?.anexos) deleteAttachmentIfDisk(existing.anexos);
      updateData.anexos = saveBufferToDisk('renovacoes', req.file.originalname, req.file.mimetype, req.file.buffer);
    }

    const updated = await prisma.renovacaoDocumento.update({
      where: { id: parsedId },
      data: updateData
    });
    
    res.json(updated);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Erro ao atualizar renovação' });
  }
});

// Delete renovacao
router.delete('/renovacoes/:idRenovacao', requireRoles('ADMIN'), async (req, res) => {
  try {
    const parsedId = parseInt(req.params.idRenovacao, 10);
    const existing = await prisma.renovacaoDocumento.findUnique({ where: { id: parsedId }, select: { anexos: true } });
    if (existing?.anexos) deleteAttachmentIfDisk(existing.anexos);
    await prisma.renovacaoDocumento.delete({
      where: { id: parsedId }
    });
    res.status(204).send();
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Erro ao excluir renovação' });
  }
});

module.exports = router;
