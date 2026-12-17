const express = require('express');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');

const prisma = require('../prisma');
const { authenticateToken, requireRoles, requireAdminModules } = require('../middleware/auth');
const { saveBufferToDisk } = require('../services/fileStorageService');
const { logAudit } = require('../services/auditService');
const {
  CHECKLIST_ETAPA_1,
  CHECKLIST_ETAPA_2_TECNICA,
  CHECKLIST_ETAPA_3_FINANCEIRO,
  CHECKLIST_ETAPA_5,
  ETAPAS_PARALELAS_CONFIG,
  CUSTOM_CHECKLIST_KEYS,
  buildChecklistState,
  getChecklistTemplates,
  sanitizeChecklistTemplate
} = require('../services/revisaoContratualTemplates');
const {
  resolveEmailsSetor,
  enviarEmailDisparoSetorial,
  enviarEmailParecerEmitidoAdmin,
  enviarEmailCobrancaPrazoRevisao,
  enviarEmailPublicacaoContrato,
  enviarEmailNovaSolicitacaoGestor,
  enviarEmailParaJuridicoTerceirizado,
  enviarEmailComentarioRevisao
} = require('../services/revisaoContratualEmailService');

const router = express.Router();

const UPLOADS_DIR = path.resolve(__dirname, '../../uploads/revisoes_contratuais');
fs.mkdirSync(UPLOADS_DIR, { recursive: true });

const ALLOWED_MIMES = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'image/gif',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'text/plain',
  'text/csv'
]);

const ALLOWED_EXTENSIONS = new Set([
  '.pdf', '.png', '.jpg', '.jpeg', '.webp', '.gif',
  '.doc', '.docx', '.xls', '.xlsx', '.txt', '.csv'
]);

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    fs.mkdirSync(UPLOADS_DIR, { recursive: true });
    cb(null, UPLOADS_DIR);
  },
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase() || (file.mimetype === 'image/png' ? '.png' : '');
    const safeExt = ALLOWED_EXTENSIONS.has(ext) ? ext : '';
    const uniqueId = `${Date.now()}-${crypto.randomBytes(6).toString('hex')}`;
    cb(null, `rev_${uniqueId}${safeExt}`);
  }
});

const upload = multer({
  storage,
  limits: { fileSize: 20 * 1024 * 1024, files: 10 },
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    const isClipboardPng = !ext && file.mimetype === 'image/png';
    if (ALLOWED_MIMES.has(file.mimetype) && (ALLOWED_EXTENSIONS.has(ext) || isClipboardPng)) {
      cb(null, true);
    } else {
      cb(new Error(`Tipo de arquivo não permitido: ${file.originalname}`));
    }
  }
});

function handleUpload(fieldName = 'anexos') {
  return (req, res, next) => {
    upload.array(fieldName, 10)(req, res, (err) => {
      if (err) {
        return res.status(400).json({ error: err.message || 'Erro no upload de arquivos.' });
      }
      next();
    });
  };
}

function safeParseJson(str, fallback = []) {
  if (!str) return fallback;
  if (typeof str !== 'string') return str;
  try {
    return JSON.parse(str);
  } catch {
    return fallback;
  }
}

function mapUploadedFiles(files = []) {
  return files.map(file => ({
    filename: file.filename,
    originalName: file.originalname || file.filename,
    mimeType: file.mimetype || 'application/octet-stream',
    size: file.size || 0,
    url: `/api/revisoes-contratuais/anexo/${encodeURIComponent(file.filename)}`,
    uploadedAt: new Date().toISOString()
  }));
}

function formatEtapa(etapa) {
  const cfg = ETAPAS_PARALELAS_CONFIG.find(c => c.codigo === etapa.codigo_etapa);
  return {
    id: etapa.id,
    revisaoId: etapa.revisaoId,
    codigo_etapa: etapa.codigo_etapa,
    numero_etapa: cfg?.numero || 2,
    nome_etapa: etapa.nome_etapa,
    area_label: cfg?.areaLabel || etapa.nome_etapa,
    foco: cfg?.foco || '',
    setorId: etapa.setorId,
    setor_nome: etapa.setor_nome,
    status_parecer: etapa.status_parecer,
    checklist_itens: safeParseJson(etapa.checklist_itens, []),
    observacoes: etapa.observacoes || '',
    anexos: safeParseJson(etapa.anexos, []),
    responsavel_id: etapa.responsavel_id,
    responsavel_nome: etapa.responsavel_nome,
    data_disparo: etapa.data_disparo,
    data_parecer: etapa.data_parecer,
    tempo_analise_horas: etapa.tempo_analise_horas,
    rodada: etapa.rodada || 1,
    total_reprovacoes: etapa.total_reprovacoes || 0,
    historico_pareceres: safeParseJson(etapa.historico_pareceres, [])
  };
}

function formatRevisao(rev) {
  const ordem = { TECNICA: 1, FINANCEIRO: 2 };
  const etapas = (rev.etapas || [])
    .filter(e => e.codigo_etapa !== 'JURIDICO')
    .map(formatEtapa)
    .sort((a, b) => (ordem[a.codigo_etapa] || 9) - (ordem[b.codigo_etapa] || 9));

  const checklist1 = safeParseJson(rev.checklist_etapa1, buildChecklistState(CHECKLIST_ETAPA_1));
  const checklist5 = safeParseJson(rev.checklist_etapa5, buildChecklistState(CHECKLIST_ETAPA_5));

  const etapasConfiguradas = etapas.filter(e => e.setorId);
  const etapasAprovadas = etapasConfiguradas.filter(e => e.status_parecer === 'APROVADO').length;

  let atrasado = false;
  let diasParaPrazo = null;
  if (rev.prazo_limite && !['PUBLICADO', 'CANCELADO'].includes(rev.status)) {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const diffMs = new Date(rev.prazo_limite).getTime() - today.getTime();
    diasParaPrazo = Math.ceil(diffMs / (1000 * 60 * 60 * 24));
    atrasado = diasParaPrazo < 0;
  }

  return {
    id: rev.id,
    tipo_processo: rev.tipo_processo || 'ELABORACAO',
    prioridade: rev.prioridade || 'NORMAL',
    contrato_origem_id: rev.contrato_origem_id || null,
    numero_processo: rev.numero_processo,
    objeto_resumido: rev.objeto_resumido,
    contraparte: rev.contraparte,
    responsavel_contratos_id: rev.responsavel_contratos_id,
    responsavel_contratos: rev.responsavel_contratos,
    solicitado_por_id: rev.solicitado_por_id || null,
    solicitado_por_nome: rev.solicitado_por_nome || null,
    justificativa_demanda: rev.justificativa_demanda || '',
    data_abertura: rev.data_abertura,
    prazo_limite: rev.prazo_limite,
    dias_para_prazo: diasParaPrazo,
    atrasado,
    valor_estimado: rev.valor_estimado,
    unidade_medida: rev.unidade_medida,
    data_vigencia_prevista: rev.data_vigencia_prevista,
    indice_reajuste: rev.indice_reajuste || '',
    data_proximo_reajuste: rev.data_proximo_reajuste || null,
    status: rev.status,
    setor_tecnico_id: rev.setor_tecnico_id,
    setor_financeiro_id: rev.setor_financeiro_id,
    setor_juridico_id: rev.setor_juridico_id,
    checklist_etapa1: checklist1,
    checklist_etapa5: checklist5,
    versao_minuta_atual: rev.versao_minuta_atual || 1,
    minutas_historico: safeParseJson(rev.minutas_historico, []),
    anexos_gerais: safeParseJson(rev.anexos_gerais, []),
    data_assinatura: rev.data_assinatura,
    data_publicacao: rev.data_publicacao,
    link_arquivamento: rev.link_arquivamento,
    status_assinatura: rev.status_assinatura || 'NAO_INICIADA',
    link_assinatura: rev.link_assinatura || '',
    aprovado_juridico: Boolean(rev.aprovado_juridico),
    data_aprovacao_juridico: rev.data_aprovacao_juridico || null,
    advogado_aprovador: rev.advogado_aprovador || '',
    juridico_email_destino: rev.juridico_email_destino || '',
    juridico_enviado_em: rev.juridico_enviado_em || null,
    juridico_anexos: safeParseJson(rev.juridico_anexos, []),
    juridico_tempo_horas: rev.juridico_tempo_horas ?? null,
    comentarios: safeParseJson(rev.comentarios, []),
    contrato_publicado_id: rev.contrato_publicado_id,
    disparado_em: rev.disparado_em,
    total_cobrancas_enviadas: rev.total_cobrancas_enviadas || 0,
    ultimo_envio_cobranca_em: rev.ultimo_envio_cobranca_em,
    historico_eventos: safeParseJson(rev.historico_eventos, []),
    atualizado_em: rev.atualizado_em,
    etapas,
    resumo_aprovacoes: {
      total: etapasConfiguradas.length,
      aprovadas: etapasAprovadas
    }
  };
}

function gestorParticipaRevisao(user, revisao) {
  if (!user) return false;
  if (user.perfil === 'ADMIN' || user.perfil === 'LEITURA') return true;
  if (user.perfil === 'GESTOR') {
    if (revisao.solicitado_por_id && revisao.solicitado_por_id === user.id) return true;
    const setores = user.setores || [];
    if (setores.includes(revisao.setor_tecnico_id)) return true;
    if (setores.includes(revisao.setor_financeiro_id)) return true;
    if ((revisao.etapas || []).some(e => e.codigo_etapa !== 'JURIDICO' && setores.includes(e.setorId))) return true;
  }
  return false;
}

async function generateNextNumeroProcesso(tipoProcesso = 'ELABORACAO') {
  const year = new Date().getFullYear();
  const prefix = tipoProcesso === 'REVISAO' ? `REV-${year}-` : `ELB-${year}-`;
  const count = await prisma.revisaoContratual.count({
    where: { numero_processo: { startsWith: prefix } }
  });
  let seq = count + 1;
  while (true) {
    const candidate = `${prefix}${String(seq).padStart(4, '0')}`;
    const exists = await prisma.revisaoContratual.findUnique({ where: { numero_processo: candidate } });
    if (!exists) return candidate;
    seq += 1;
  }
}

router.use(authenticateToken, (req, res, next) => {
  if (req.path === '/checklists-config') {
    return requireAdminModules('revisao_contratual', 'configuracoes')(req, res, next);
  }
  if (req.method === 'GET') {
    return requireAdminModules('revisao_contratual', 'calendario', 'relatorios', 'contratos')(req, res, next);
  }
  return requireAdminModules('revisao_contratual')(req, res, next);
});

// Download/visualização de anexo (autenticado)
router.get('/anexo/:filename', (req, res) => {
  try {
    const safeName = path.basename(req.params.filename || '');
    if (!safeName || safeName !== req.params.filename) {
      return res.status(400).json({ error: 'Arquivo inválido.' });
    }
    const fullPath = path.join(UPLOADS_DIR, safeName);
    if (!fs.existsSync(fullPath)) {
      return res.status(404).json({ error: 'Arquivo não encontrado.' });
    }
    const ext = path.extname(safeName).toLowerCase();
    const inlineSafe = new Set(['.pdf', '.png', '.jpg', '.jpeg', '.webp', '.gif']).has(ext);
    const download = req.query.download === '1' || req.query.download === 'true' || !inlineSafe;
    const originalName = req.query.name ? path.basename(String(req.query.name)) : safeName;
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (download) {
      return res.download(fullPath, originalName);
    }
    res.setHeader('Content-Disposition', `inline; filename="${originalName.replace(/"/g, '')}"`);
    return res.sendFile(fullPath);
  } catch (err) {
    console.error('[RevisaoContratual] Erro ao servir anexo:', err);
    return res.status(500).json({ error: 'Erro ao carregar anexo.' });
  }
});

// Pendências de parecer de Revisão Contratual para o Gestor (pop-up persistente + badge sidebar)
router.get('/pendentes-gestor', async (req, res) => {
  try {
    if (req.user.perfil !== 'GESTOR' || !req.user.setores || req.user.setores.length === 0) {
      return res.json([]);
    }

    const etapasPendentes = await prisma.revisaoContratualEtapa.findMany({
      where: {
        setorId: { in: req.user.setores },
        codigo_etapa: { in: ['TECNICA', 'FINANCEIRO'] },
        status_parecer: 'PENDENTE',
        revisao: {
          status: { in: ['EM_ANALISE_SETORIAL', 'AGUARDANDO_AJUSTES'] }
        }
      },
      include: {
        revisao: true
      },
      orderBy: { data_disparo: 'asc' }
    });

    const result = etapasPendentes.map(e => {
      const prazo = e.revisao.prazo_limite ? new Date(e.revisao.prazo_limite) : null;
      let diasParaPrazo = null;
      if (prazo) {
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        diasParaPrazo = Math.ceil((prazo.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
      }
      return {
        etapaId: e.id,
        revisaoId: e.revisaoId,
        tipo_processo: e.revisao.tipo_processo || 'ELABORACAO',
        contrato_origem_id: e.revisao.contrato_origem_id || null,
        numero_processo: e.revisao.numero_processo,
        contraparte: e.revisao.contraparte,
        objeto_resumido: e.revisao.objeto_resumido,
        codigo_etapa: e.codigo_etapa,
        nome_etapa: e.nome_etapa,
        setor_nome: e.setor_nome,
        rodada: e.rodada || 1,
        versao_minuta_atual: e.revisao.versao_minuta_atual || 1,
        prazo_limite: e.revisao.prazo_limite,
        dias_para_prazo: diasParaPrazo,
        data_disparo: e.data_disparo
      };
    });

    res.json(result);
  } catch (err) {
    console.error('[RevisaoContratual] Erro ao buscar pendentes do gestor:', err);
    res.status(500).json({ error: 'Erro ao buscar revisões pendentes.' });
  }
});

// Mapa de revisões ativas por contrato_origem_id (para badge e trava de duplicidade na aba Contratos)
router.get('/ativas-por-contrato', async (req, res) => {
  try {
    const ativas = await prisma.revisaoContratual.findMany({
      where: {
        tipo_processo: 'REVISAO',
        contrato_origem_id: { not: null },
        status: { notIn: ['PUBLICADO', 'CANCELADO'] }
      },
      select: { id: true, contrato_origem_id: true, numero_processo: true, status: true, prioridade: true }
    });
    const map = {};
    for (const r of ativas) {
      map[String(r.contrato_origem_id)] = {
        id: r.id,
        numero_processo: r.numero_processo,
        status: r.status,
        prioridade: r.prioridade || 'NORMAL'
      };
    }
    res.json(map);
  } catch (err) {
    console.error('[RevisaoContratual] Erro em ativas-por-contrato:', err);
    res.status(500).json({ error: 'Erro ao consultar revisões ativas.' });
  }
});

// Checklists customizáveis (leitura e atualização pelo Admin)
router.get('/checklists-config', async (req, res) => {
  try {
    const templates = await getChecklistTemplates();
    res.json({
      templates,
      defaults: {
        etapa1: CHECKLIST_ETAPA_1,
        tecnica: CHECKLIST_ETAPA_2_TECNICA,
        financeiro: CHECKLIST_ETAPA_3_FINANCEIRO,
        etapa5: CHECKLIST_ETAPA_5
      }
    });
  } catch (err) {
    res.status(500).json({ error: 'Erro ao carregar templates de checklist.' });
  }
});

router.put('/checklists-config', requireRoles('ADMIN'), async (req, res) => {
  try {
    const body = req.body || {};
    const pairs = [
      [CUSTOM_CHECKLIST_KEYS.etapa1, sanitizeChecklistTemplate(body.etapa1, CHECKLIST_ETAPA_1)],
      [CUSTOM_CHECKLIST_KEYS.tecnica, sanitizeChecklistTemplate(body.tecnica, CHECKLIST_ETAPA_2_TECNICA)],
      [CUSTOM_CHECKLIST_KEYS.financeiro, sanitizeChecklistTemplate(body.financeiro, CHECKLIST_ETAPA_3_FINANCEIRO)],
      [CUSTOM_CHECKLIST_KEYS.etapa5, sanitizeChecklistTemplate(body.etapa5, CHECKLIST_ETAPA_5)]
    ];
    for (const [chave, lista] of pairs) {
      await prisma.configuracao.upsert({
        where: { chave },
        update: { valor: JSON.stringify(lista) },
        create: { chave, valor: JSON.stringify(lista) }
      });
    }
    await logAudit({ req, acao: 'UPDATE', entidade: 'CONFIG', resumo: 'Checklists customizados de Elaboração e Revisão Contratual atualizados' });
    const templates = await getChecklistTemplates();
    res.json({ message: 'Checklists atualizados com sucesso!', templates });
  } catch (err) {
    console.error('[RevisaoContratual] Erro ao salvar checklists custom:', err);
    res.status(500).json({ error: 'Erro ao salvar checklists.' });
  }
});

// Biblioteca de Modelos de Minuta Padrão
router.get('/modelos', async (req, res) => {
  try {
    const modelos = await prisma.modeloMinuta.findMany({ orderBy: { criado_em: 'desc' } });
    res.json(modelos);
  } catch (err) {
    res.status(500).json({ error: 'Erro ao listar modelos de minuta.' });
  }
});

router.post('/modelos', requireRoles('ADMIN'), handleUpload('arquivo'), async (req, res) => {
  try {
    const titulo = String(req.body?.titulo || '').trim();
    const categoria = String(req.body?.categoria || 'GERAL').trim().toUpperCase();
    const descricao = String(req.body?.descricao || '').trim() || null;
    if (!titulo) return res.status(400).json({ error: 'Informe o título do modelo de minuta.' });
    if (!req.files || req.files.length === 0) return res.status(400).json({ error: 'Anexe o arquivo do modelo (PDF, DOC ou DOCX).' });

    const f = req.files[0];
    const created = await prisma.modeloMinuta.create({
      data: {
        titulo,
        categoria,
        descricao,
        arquivo_nome: f.originalname || f.filename,
        arquivo_caminho: f.filename,
        mime_type: f.mimetype || 'application/octet-stream',
        tamanho: f.size || 0,
        criado_por: req.user.nome
      }
    });
    await logAudit({ req, acao: 'CREATE', entidade: 'REVISAO_CONTRATUAL', entidadeId: `modelo-${created.id}`, resumo: `Modelo de minuta cadastrado: ${created.titulo}` });
    res.status(201).json(created);
  } catch (err) {
    console.error('[RevisaoContratual] Erro ao criar modelo:', err);
    res.status(500).json({ error: 'Erro ao cadastrar modelo de minuta.' });
  }
});

router.get('/modelos/:modeloId/download', async (req, res) => {
  try {
    const mid = parseInt(req.params.modeloId, 10);
    const modelo = await prisma.modeloMinuta.findUnique({ where: { id: mid } });
    if (!modelo) return res.status(404).json({ error: 'Modelo não encontrado.' });
    const safeName = path.basename(modelo.arquivo_caminho || '');
    const fullPath = path.join(UPLOADS_DIR, safeName);
    if (!fs.existsSync(fullPath)) return res.status(404).json({ error: 'Arquivo do modelo não encontrado no disco.' });
    res.setHeader('X-Content-Type-Options', 'nosniff');
    return res.download(fullPath, modelo.arquivo_nome || safeName);
  } catch (err) {
    res.status(500).json({ error: 'Erro ao baixar modelo de minuta.' });
  }
});

router.delete('/modelos/:modeloId', requireRoles('ADMIN'), async (req, res) => {
  try {
    const mid = parseInt(req.params.modeloId, 10);
    const modelo = await prisma.modeloMinuta.findUnique({ where: { id: mid } });
    if (!modelo) return res.status(404).json({ error: 'Modelo não encontrado.' });
    const fullPath = path.join(UPLOADS_DIR, path.basename(modelo.arquivo_caminho || ''));
    if (fs.existsSync(fullPath)) {
      try { fs.unlinkSync(fullPath); } catch { /* ignore */ }
    }
    await prisma.modeloMinuta.delete({ where: { id: mid } });
    await logAudit({ req, acao: 'DELETE', entidade: 'REVISAO_CONTRATUAL', entidadeId: `modelo-${mid}`, resumo: `Modelo de minuta excluído: ${modelo.titulo}` });
    res.status(204).send();
  } catch (err) {
    res.status(500).json({ error: 'Erro ao excluir modelo de minuta.' });
  }
});

// Relatório Gerencial & SLA por Área (Admin e Gestor)
router.get('/relatorio-sla', requireRoles('ADMIN', 'GESTOR'), async (req, res) => {
  try {
    const all = await prisma.revisaoContratual.findMany({
      include: { etapas: true },
      orderBy: { data_abertura: 'desc' }
    });

    const visible = all.filter(r => gestorParticipaRevisao(req.user, r)).map(formatRevisao);

    const kpis = {
      total: visible.length,
      solicitados: visible.filter(r => r.status === 'SOLICITADO').length,
      triagem: visible.filter(r => r.status === 'TRIAGEM').length,
      emAnalise: visible.filter(r => r.status === 'EM_ANALISE_SETORIAL').length,
      aguardandoAjustes: visible.filter(r => r.status === 'AGUARDANDO_AJUSTES').length,
      consolidacao: visible.filter(r => r.status === 'CONSOLIDACAO').length,
      publicados: visible.filter(r => r.status === 'PUBLICADO').length,
      atrasados: visible.filter(r => r.atrasado).length,
      tempoMedioPublicacaoHoras: null
    };

    const temposPub = visible
      .filter(r => r.status === 'PUBLICADO' && r.data_publicacao)
      .map(r => Math.max(0, (new Date(r.data_publicacao).getTime() - new Date(r.data_abertura).getTime()) / (1000 * 60 * 60)));

    if (temposPub.length > 0) {
      kpis.tempoMedioPublicacaoHoras = Number((temposPub.reduce((a, b) => a + b, 0) / temposPub.length).toFixed(2));
    }

    const slaPorArea = ETAPAS_PARALELAS_CONFIG.map(cfg => {
      const etapasArea = visible.flatMap(r => r.etapas.filter(e => e.codigo_etapa === cfg.codigo && e.setorId));
      const respondidas = etapasArea.filter(e => e.tempo_analise_horas !== null && e.tempo_analise_horas !== undefined);
      const tempoMedioHoras = respondidas.length > 0
        ? Number((respondidas.reduce((acc, e) => acc + e.tempo_analise_horas, 0) / respondidas.length).toFixed(2))
        : 0;

      return {
        codigo: cfg.codigo,
        nome: cfg.areaLabel,
        total: etapasArea.length,
        pendentes: etapasArea.filter(e => e.status_parecer === 'PENDENTE').length,
        aprovados: etapasArea.filter(e => e.status_parecer === 'APROVADO').length,
        ressalvas: etapasArea.filter(e => e.status_parecer === 'APROVADO_COM_RESSALVAS').length,
        reprovados: etapasArea.filter(e => e.status_parecer === 'REPROVADO').length,
        totalReprovacoesHistorico: etapasArea.reduce((acc, e) => acc + (e.total_reprovacoes || 0), 0),
        tempoMedioHoras
      };
    });

    // SLA do Jurídico Terceirizado (via envio por e-mail / aprovação externa)
    const enviadosJur = visible.filter(r => r.juridico_enviado_em || r.aprovado_juridico);
    const temposJur = visible.filter(r => r.juridico_tempo_horas !== null && r.juridico_tempo_horas !== undefined).map(r => r.juridico_tempo_horas);
    const slaJuridicoTerceirizado = {
      codigo: 'JURIDICO_TERCEIRIZADO',
      nome: 'Jurídico Terceirizado (E-mail)',
      total: enviadosJur.length,
      pendentes: enviadosJur.filter(r => !r.aprovado_juridico).length,
      aprovados: enviadosJur.filter(r => r.aprovado_juridico).length,
      ressalvas: 0,
      reprovados: 0,
      totalReprovacoesHistorico: 0,
      tempoMedioHoras: temposJur.length > 0 ? Number((temposJur.reduce((a, b) => a + b, 0) / temposJur.length).toFixed(2)) : 0
    };

    res.json({ kpis, slaPorArea, slaJuridicoTerceirizado });
  } catch (err) {
    console.error('[RevisaoContratual] Erro no relatório SLA:', err);
    res.status(500).json({ error: 'Erro ao calcular indicadores de SLA.' });
  }
});

// Listar processos de revisão contratual
router.get('/', async (req, res) => {
  try {
    const list = await prisma.revisaoContratual.findMany({
      include: { etapas: true },
      orderBy: { data_abertura: 'desc' }
    });

    const filtered = list.filter(r => gestorParticipaRevisao(req.user, r));
    res.json(filtered.map(formatRevisao));
  } catch (err) {
    console.error('[RevisaoContratual] Erro ao listar revisões:', err);
    res.status(500).json({ error: 'Erro ao buscar processos de revisão contratual.' });
  }
});

// Detalhe de um processo específico
router.get('/:id', async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    if (Number.isNaN(id)) return res.status(400).json({ error: 'ID inválido.' });

    const rev = await prisma.revisaoContratual.findUnique({
      where: { id },
      include: { etapas: true }
    });
    if (!rev) return res.status(404).json({ error: 'Processo de revisão não encontrado.' });

    if (!gestorParticipaRevisao(req.user, rev)) {
      return res.status(403).json({ error: 'Sem permissão para visualizar este processo.' });
    }

    const formatted = formatRevisao(rev);

    // Se for Revisão Contratual vinculada a um contrato existente, inclui metadados do contrato original (Antes x Depois + anexos)
    if (rev.contrato_origem_id) {
      const contratoId = rev.contrato_origem_id;
      const [contratoRows, aditivoRows, contratoInfo] = await Promise.all([
        prisma.$queryRaw`SELECT id, empresa, SUBSTR(anexos, 1, 80) as mime FROM Contrato WHERE id = ${contratoId}`,
        prisma.$queryRaw`SELECT id, descricao, data_assinatura, criado_em, SUBSTR(anexos, 1, 80) as mime FROM Aditivo WHERE contratoId = ${contratoId} ORDER BY criado_em DESC`,
        prisma.contrato.findUnique({
          where: { id: contratoId },
          select: {
            id: true,
            empresa: true,
            valor: true,
            unidade_medida: true,
            data_contratacao: true,
            data_vigencia_fim: true,
            indice_reajuste: true,
            data_proximo_reajuste: true,
            status: true,
            setor: { select: { id: true, nome: true } }
          }
        })
      ]);

      if (contratoInfo) {
        formatted.contrato_origem = {
          ...contratoInfo,
          aditivosCount: (aditivoRows || []).length
        };
      }

      const cRow = contratoRows && contratoRows[0];
      if (cRow) {
        const docs = [];
        for (const ad of aditivoRows || []) {
          if (ad.mime) {
            const dt = ad.criado_em ? new Date(ad.criado_em).toLocaleDateString('pt-BR', { timeZone: 'UTC' }) : '';
            docs.push({
              id: `aditivo-${ad.id}`,
              title: `Aditivo - ${dt} (${ad.descricao || 'Sem descrição'})`,
              url: `/api/contratos/aditivos/${ad.id}/anexo`,
              isWord: ad.mime.includes('msword') || ad.mime.includes('wordprocessingml')
            });
          }
        }
        if (cRow.mime) {
          docs.push({
            id: `original-${cRow.id}`,
            title: 'Contrato Original',
            url: `/api/contratos/${cRow.id}/anexo`,
            isWord: cRow.mime.includes('msword') || cRow.mime.includes('wordprocessingml')
          });
        }
        formatted.contrato_origem_docs = {
          id: cRow.id,
          empresa: cRow.empresa,
          documents: docs
        };
      }
    }

    res.json(formatted);
  } catch (err) {
    console.error('[RevisaoContratual] Erro ao buscar detalhe:', err);
    res.status(500).json({ error: 'Erro ao buscar processo de revisão.' });
  }
});

// Criar novo processo de elaboração/revisão (ADMIN inicia em TRIAGEM; GESTOR abre solicitação em SOLICITADO)
router.post('/', requireRoles('ADMIN', 'GESTOR'), handleUpload('anexos'), async (req, res) => {
  try {
    const data = req.body;
    const isGestorSolicitacao = req.user.perfil === 'GESTOR';
    const tipoProcesso = String(data.tipo_processo || 'ELABORACAO').toUpperCase() === 'REVISAO' ? 'REVISAO' : 'ELABORACAO';
    const prioridadeRaw = String(data.prioridade || 'NORMAL').toUpperCase();
    const prioridade = ['NORMAL', 'ALTA', 'URGENTE'].includes(prioridadeRaw) ? prioridadeRaw : 'NORMAL';
    const contratoOrigemId = data.contrato_origem_id ? parseInt(data.contrato_origem_id, 10) : null;
    const objeto = (data.objeto_resumido || '').trim();
    const contraparte = (data.contraparte || '').trim();
    const justificativa = (data.justificativa_demanda || '').trim() || null;

    if (!objeto || !contraparte) {
      return res.status(400).json({ error: 'Contraparte e Objeto Resumido são obrigatórios.' });
    }
    if (tipoProcesso === 'REVISAO') {
      if (!contratoOrigemId || Number.isNaN(contratoOrigemId)) {
        return res.status(400).json({ error: 'Selecione o contrato existente cadastrado no sistema para iniciar uma Revisão Contratual.' });
      }
      const existsContrato = await prisma.contrato.findUnique({ where: { id: contratoOrigemId }, select: { id: true, setorId: true } });
      if (!existsContrato) {
        return res.status(404).json({ error: 'Contrato de origem selecionado não foi encontrado no sistema.' });
      }
      if (isGestorSolicitacao && !(req.user.setores || []).includes(existsContrato.setorId)) {
        return res.status(403).json({ error: 'Você só pode solicitar revisão de contratos vinculados ao seu setor.' });
      }
      // Trava de duplicidade: bloqueia segunda revisão ativa para o mesmo contrato
      const revisaoDuplicada = await prisma.revisaoContratual.findFirst({
        where: {
          tipo_processo: 'REVISAO',
          contrato_origem_id: contratoOrigemId,
          status: { notIn: ['PUBLICADO', 'CANCELADO'] }
        },
        select: { id: true, numero_processo: true, status: true }
      });
      if (revisaoDuplicada) {
        return res.status(409).json({
          error: `Já existe uma revisão contratual ativa (${revisaoDuplicada.numero_processo}) em andamento para este contrato.`,
          revisaoExistente: revisaoDuplicada
        });
      }
    }

    const numeroProcesso = (!isGestorSolicitacao && (data.numero_processo || '').trim())
      ? (data.numero_processo || '').trim()
      : await generateNextNumeroProcesso(tipoProcesso);

    const setorTecnicoId = data.setor_tecnico_id
      ? parseInt(data.setor_tecnico_id, 10)
      : (isGestorSolicitacao && req.user.setores?.length > 0 ? req.user.setores[0] : null);
    const setorFinanceiroId = data.setor_financeiro_id ? parseInt(data.setor_financeiro_id, 10) : null;
    const setorJuridicoId = null;

    const setorIds = [setorTecnicoId, setorFinanceiroId].filter(Boolean);
    const setoresRows = setorIds.length > 0
      ? await prisma.setor.findMany({ where: { id: { in: setorIds } } })
      : [];
    const setorNameMap = Object.fromEntries(setoresRows.map(s => [s.id, s.nome]));

    const uploadedFiles = mapUploadedFiles(req.files || []);

    // Se o usuário selecionou um Modelo de Minuta Padrão, clona o arquivo como anexo inicial da v1
    if (data.modelo_minuta_id) {
      const modelo = await prisma.modeloMinuta.findUnique({ where: { id: parseInt(data.modelo_minuta_id, 10) } });
      if (modelo) {
        const srcPath = path.join(UPLOADS_DIR, path.basename(modelo.arquivo_caminho));
        if (fs.existsSync(srcPath)) {
          const ext = path.extname(modelo.arquivo_caminho) || '.docx';
          const clonedName = `${Date.now()}-${crypto.randomBytes(6).toString('hex')}${ext}`;
          fs.copyFileSync(srcPath, path.join(UPLOADS_DIR, clonedName));
          uploadedFiles.unshift({
            filename: clonedName,
            originalName: `[Modelo] ${modelo.arquivo_nome}`,
            mimeType: modelo.mime_type || 'application/octet-stream',
            size: modelo.tamanho || 0,
            url: `/api/revisoes-contratuais/anexo/${encodeURIComponent(clonedName)}`,
            uploadedAt: new Date().toISOString()
          });
        }
      }
    }

    const now = new Date();
    const templates = await getChecklistTemplates();

    const minutasHistorico = uploadedFiles.length > 0
      ? [{
          versao: 1,
          descricao: isGestorSolicitacao
            ? 'Documentos e proposta anexados na solicitação do Gestor'
            : 'Minuta base e documentos iniciais da abertura do processo',
          autor: `${req.user.nome} (${req.user.email})`,
          data: now.toISOString(),
          arquivos: uploadedFiles
        }]
      : [];

    const initialStatus = isGestorSolicitacao ? 'SOLICITADO' : 'TRIAGEM';
    const historicoEventos = [{
      tipo: isGestorSolicitacao ? 'SOLICITACAO_GESTOR' : 'ABERTURA',
      autor: `${req.user.nome} (${req.user.email})`,
      data: now.toISOString(),
      descricao: isGestorSolicitacao
        ? `Demanda ${numeroProcesso} solicitada pelo Gestor ${req.user.nome} (Prioridade: ${prioridade}). Aguardando triagem do Setor de Contratos.`
        : (tipoProcesso === 'REVISAO'
          ? `Processo de Revisão Contratual ${numeroProcesso} aberto para o Contrato #${contratoOrigemId} na Etapa 1 (Triagem Inicial).`
          : `Processo de Elaboração Contratual ${numeroProcesso} aberto na Etapa 1 (Triagem Inicial).`)
    }];

    const sectorMapByCode = {
      TECNICA: setorTecnicoId,
      FINANCEIRO: setorFinanceiroId,
      JURIDICO: setorJuridicoId
    };
    const templateByCode = {
      TECNICA: templates.tecnica,
      FINANCEIRO: templates.financeiro
    };

    const created = await prisma.revisaoContratual.create({
      data: {
        tipo_processo: tipoProcesso,
        prioridade,
        contrato_origem_id: tipoProcesso === 'REVISAO' ? contratoOrigemId : null,
        numero_processo: numeroProcesso,
        objeto_resumido: objeto,
        contraparte,
        responsavel_contratos_id: isGestorSolicitacao ? null : req.user.id,
        responsavel_contratos: isGestorSolicitacao ? 'Aguardando Triagem (Contratos)' : `${req.user.nome} (${req.user.email})`,
        solicitado_por_id: isGestorSolicitacao ? req.user.id : null,
        solicitado_por_nome: isGestorSolicitacao ? `${req.user.nome} (${req.user.email})` : null,
        justificativa_demanda: justificativa,
        data_abertura: now,
        prazo_limite: data.prazo_limite ? new Date(data.prazo_limite) : null,
        valor_estimado: data.valor_estimado ? parseFloat(data.valor_estimado) : null,
        unidade_medida: data.unidade_medida || null,
        data_vigencia_prevista: data.data_vigencia_prevista ? new Date(data.data_vigencia_prevista) : null,
        indice_reajuste: data.indice_reajuste || null,
        data_proximo_reajuste: data.data_proximo_reajuste ? new Date(data.data_proximo_reajuste) : null,
        status: initialStatus,
        setor_tecnico_id: setorTecnicoId,
        setor_financeiro_id: setorFinanceiroId,
        setor_juridico_id: setorJuridicoId,
        checklist_etapa1: JSON.stringify(buildChecklistState(templates.etapa1)),
        checklist_etapa5: JSON.stringify(buildChecklistState(templates.etapa5)),
        versao_minuta_atual: 1,
        minutas_historico: JSON.stringify(minutasHistorico),
        anexos_gerais: JSON.stringify(uploadedFiles),
        historico_eventos: JSON.stringify(historicoEventos),
        etapas: {
          create: ETAPAS_PARALELAS_CONFIG.map(cfg => {
            const sid = sectorMapByCode[cfg.codigo] || null;
            return {
              codigo_etapa: cfg.codigo,
              nome_etapa: cfg.nome,
              setorId: sid,
              setor_nome: sid ? (setorNameMap[sid] || null) : null,
              status_parecer: 'PENDENTE',
              checklist_itens: JSON.stringify(buildChecklistState(templateByCode[cfg.codigo] || cfg.template)),
              anexos: '[]',
              historico_pareceres: '[]',
              rodada: 1
            };
          })
        }
      },
      include: { etapas: true }
    });

    if (isGestorSolicitacao) {
      await enviarEmailNovaSolicitacaoGestor(created, req.headers.origin || null);
    }

    await logAudit({
      req,
      acao: 'CREATE',
      entidade: 'REVISAO_CONTRATUAL',
      entidadeId: created.id,
      resumo: `${isGestorSolicitacao ? 'Solicitação' : 'Processo'} ${created.numero_processo} (${tipoProcesso}/${prioridade}) — ${created.contraparte}`
    });

    res.status(201).json(formatRevisao(created));
  } catch (err) {
    console.error('[RevisaoContratual] Erro ao criar processo:', err);
    if (err.code === 'P2002') {
      return res.status(409).json({ error: 'Já existe um processo com este número.' });
    }
    res.status(500).json({ error: 'Erro ao criar processo de revisão contratual.' });
  }
});

// Atualizar dados de controle, checklists Etapa 1 / Etapa 5 e setores (Admin)
router.put('/:id', requireRoles('ADMIN'), async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const data = req.body;
    const rev = await prisma.revisaoContratual.findUnique({
      where: { id },
      include: { etapas: true }
    });
    if (!rev) return res.status(404).json({ error: 'Processo não encontrado.' });

    const updateData = {};
    if (data.objeto_resumido !== undefined) updateData.objeto_resumido = data.objeto_resumido;
    if (data.contraparte !== undefined) updateData.contraparte = data.contraparte;
    if (data.prioridade !== undefined && ['NORMAL', 'ALTA', 'URGENTE'].includes(String(data.prioridade).toUpperCase())) {
      updateData.prioridade = String(data.prioridade).toUpperCase();
    }
    if (data.prazo_limite !== undefined) updateData.prazo_limite = data.prazo_limite ? new Date(data.prazo_limite) : null;
    if (data.valor_estimado !== undefined) updateData.valor_estimado = data.valor_estimado ? parseFloat(data.valor_estimado) : null;
    if (data.unidade_medida !== undefined) updateData.unidade_medida = data.unidade_medida || null;
    if (data.data_vigencia_prevista !== undefined) updateData.data_vigencia_prevista = data.data_vigencia_prevista ? new Date(data.data_vigencia_prevista) : null;
    if (data.indice_reajuste !== undefined) updateData.indice_reajuste = data.indice_reajuste || null;
    if (data.data_proximo_reajuste !== undefined) updateData.data_proximo_reajuste = data.data_proximo_reajuste ? new Date(data.data_proximo_reajuste) : null;
    if (data.data_assinatura !== undefined) updateData.data_assinatura = data.data_assinatura ? new Date(data.data_assinatura) : null;
    if (data.data_publicacao !== undefined) updateData.data_publicacao = data.data_publicacao ? new Date(data.data_publicacao) : null;
    if (data.link_arquivamento !== undefined) updateData.link_arquivamento = data.link_arquivamento || null;
    if (data.status_assinatura !== undefined && ['NAO_INICIADA', 'AGUARDANDO_CONTRAPARTE', 'AGUARDANDO_DIRETORIA', 'ASSINADO'].includes(data.status_assinatura)) {
      updateData.status_assinatura = data.status_assinatura;
    }
    if (data.link_assinatura !== undefined) updateData.link_assinatura = (data.link_assinatura || '').trim() || null;
    if (data.aprovado_juridico !== undefined) updateData.aprovado_juridico = data.aprovado_juridico === true || data.aprovado_juridico === 'true';
    if (data.data_aprovacao_juridico !== undefined) updateData.data_aprovacao_juridico = data.data_aprovacao_juridico ? new Date(data.data_aprovacao_juridico) : null;
    if (data.advogado_aprovador !== undefined) updateData.advogado_aprovador = (data.advogado_aprovador || '').trim() || null;
    if (data.checklist_etapa1 !== undefined) updateData.checklist_etapa1 = JSON.stringify(data.checklist_etapa1);
    if (data.checklist_etapa5 !== undefined) updateData.checklist_etapa5 = JSON.stringify(data.checklist_etapa5);
    if (rev.status === 'SOLICITADO' && (data.assumir_triagem || data.status === 'TRIAGEM')) {
      updateData.status = 'TRIAGEM';
      updateData.responsavel_contratos_id = req.user.id;
      updateData.responsavel_contratos = `${req.user.nome} (${req.user.email})`;
    } else if (data.status === 'CANCELADO') {
      updateData.status = 'CANCELADO';
    }

    const sectorUpdates = {};
    if (data.setor_tecnico_id !== undefined) {
      updateData.setor_tecnico_id = data.setor_tecnico_id ? parseInt(data.setor_tecnico_id, 10) : null;
      sectorUpdates.TECNICA = updateData.setor_tecnico_id;
    }
    if (data.setor_financeiro_id !== undefined) {
      updateData.setor_financeiro_id = data.setor_financeiro_id ? parseInt(data.setor_financeiro_id, 10) : null;
      sectorUpdates.FINANCEIRO = updateData.setor_financeiro_id;
    }
    if (data.setor_juridico_id !== undefined) {
      updateData.setor_juridico_id = data.setor_juridico_id ? parseInt(data.setor_juridico_id, 10) : null;
      sectorUpdates.JURIDICO = updateData.setor_juridico_id;
    }

    if (Object.keys(sectorUpdates).length > 0) {
      const ids = Object.values(sectorUpdates).filter(Boolean);
      const rows = ids.length > 0 ? await prisma.setor.findMany({ where: { id: { in: ids } } }) : [];
      const nameMap = Object.fromEntries(rows.map(s => [s.id, s.nome]));
      for (const [codigo, sid] of Object.entries(sectorUpdates)) {
        await prisma.revisaoContratualEtapa.updateMany({
          where: { revisaoId: id, codigo_etapa: codigo },
          data: { setorId: sid, setor_nome: sid ? (nameMap[sid] || null) : null }
        });
      }
    }

    const updated = await prisma.revisaoContratual.update({
      where: { id },
      data: updateData,
      include: { etapas: true }
    });

    await logAudit({ req, acao: 'UPDATE', entidade: 'REVISAO_CONTRATUAL', entidadeId: updated.id, resumo: `Processo ${updated.numero_processo} atualizado` });
    res.json(formatRevisao(updated));
  } catch (err) {
    console.error('[RevisaoContratual] Erro ao atualizar processo:', err);
    res.status(500).json({ error: 'Erro ao atualizar processo.' });
  }
});

// Disparar Etapa 1 -> Etapas 2, 3 e 4 simultaneamente (Admin)
router.post('/:id/disparar', requireRoles('ADMIN'), async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const rev = await prisma.revisaoContratual.findUnique({
      where: { id },
      include: { etapas: true }
    });
    if (!rev) return res.status(404).json({ error: 'Processo não encontrado.' });

    const etapasComSetor = rev.etapas.filter(e => e.codigo_etapa !== 'JURIDICO' && e.setorId);
    if (etapasComSetor.length === 0) {
      return res.status(400).json({ error: 'Vincule pelo menos um setor avaliador (Técnico ou Financeiro) antes de disparar.' });
    }

    const now = new Date();
    const checklist1 = safeParseJson(rev.checklist_etapa1, buildChecklistState(CHECKLIST_ETAPA_1)).map(item => {
      if (item.key === 'disparo_analise_setorial') {
        return { ...item, marcado: true, atualizadoPor: req.user.nome, atualizadoEm: now.toISOString() };
      }
      return item;
    });

    const eventos = safeParseJson(rev.historico_eventos, []);
    eventos.push({
      tipo: 'DISPARO_SETORIAL',
      autor: `${req.user.nome} (${req.user.email})`,
      data: now.toISOString(),
      descricao: `Minuta v${rev.versao_minuta_atual} disparada simultaneamente para: ${etapasComSetor.map(e => `${e.nome_etapa} (${e.setor_nome})`).join(', ')}.`
    });

    const updated = await prisma.$transaction(async (tx) => {
      await tx.revisaoContratualEtapa.updateMany({
        where: { revisaoId: id, codigo_etapa: { in: ['TECNICA', 'FINANCEIRO'] }, setorId: { not: null } },
        data: { data_disparo: now, status_parecer: 'PENDENTE' }
      });

      return tx.revisaoContratual.update({
        where: { id },
        data: {
          status: 'EM_ANALISE_SETORIAL',
          disparado_em: now,
          checklist_etapa1: JSON.stringify(checklist1),
          historico_eventos: JSON.stringify(eventos)
        },
        include: { etapas: true }
      });
    });

    const origin = req.headers.origin || null;
    const emailResults = [];
    for (const etapa of updated.etapas.filter(e => e.codigo_etapa !== 'JURIDICO' && e.setorId)) {
      const r = await enviarEmailDisparoSetorial(updated, etapa, origin, false);
      emailResults.push({ etapa: etapa.codigo_etapa, ...r });
    }

    const enviados = emailResults.filter(r => r.success).length;
    if (enviados > 0) {
      await prisma.revisaoContratual.update({
        where: { id },
        data: {
          total_cobrancas_enviadas: { increment: enviados },
          ultimo_envio_cobranca_em: new Date()
        }
      });
    }

    const refreshed = await prisma.revisaoContratual.findUnique({
      where: { id },
      include: { etapas: true }
    });

    res.json({
      revisao: formatRevisao(refreshed),
      emailsEnviados: enviados,
      emailDetalhes: emailResults
    });
  } catch (err) {
    console.error('[RevisaoContratual] Erro ao disparar análise setorial:', err);
    res.status(500).json({ error: 'Erro ao disparar análise setorial.' });
  }
});

// Emitir parecer ou salvar progresso da etapa (Gestor do setor da etapa OU Admin)
router.post('/:id/etapas/:codigo/parecer', requireRoles('GESTOR', 'ADMIN'), handleUpload('anexos'), async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const codigo = String(req.params.codigo || '').toUpperCase().trim();
    const statusParecer = String(req.body.status_parecer || 'PENDENTE').toUpperCase().trim();
    const observacoes = (req.body.observacoes || '').trim();
    const checklistItensRaw = req.body.checklist_itens ? safeParseJson(req.body.checklist_itens, null) : null;

    if (!['PENDENTE', 'APROVADO', 'APROVADO_COM_RESSALVAS', 'REPROVADO'].includes(statusParecer)) {
      return res.status(400).json({ error: 'Status de parecer inválido.' });
    }
    if ((statusParecer === 'APROVADO_COM_RESSALVAS' || statusParecer === 'REPROVADO') && !observacoes) {
      return res.status(400).json({ error: 'Informe as observações/ajustes solicitados ao aprovar com ressalvas ou reprovar.' });
    }

    const rev = await prisma.revisaoContratual.findUnique({
      where: { id },
      include: { etapas: true }
    });
    if (!rev) return res.status(404).json({ error: 'Processo não encontrado.' });

    const etapa = rev.etapas.find(e => e.codigo_etapa === codigo);
    if (!etapa) return res.status(404).json({ error: 'Etapa não encontrada.' });

    // Controle estrito por setor para Gestor
    if (req.user.perfil === 'GESTOR') {
      if (!etapa.setorId || !(req.user.setores || []).includes(etapa.setorId)) {
        return res.status(403).json({ error: 'Você só pode editar/emitir parecer da etapa vinculada ao seu setor.' });
      }
    }

    const newFiles = mapUploadedFiles(req.files || []);
    const existingFiles = safeParseJson(etapa.anexos, []);
    const mergedFiles = [...existingFiles, ...newFiles];

    const now = new Date();
    const isParecerFinal = statusParecer !== 'PENDENTE';
    let tempoAnaliseHoras = etapa.tempo_analise_horas;
    if (isParecerFinal && etapa.data_disparo) {
      const diffMs = Math.max(0, now.getTime() - new Date(etapa.data_disparo).getTime());
      tempoAnaliseHoras = Number((diffMs / (1000 * 60 * 60)).toFixed(2));
    }

    const histPareceres = safeParseJson(etapa.historico_pareceres, []);
    if (isParecerFinal) {
      histPareceres.push({
        rodada: etapa.rodada || 1,
        versao_minuta: rev.versao_minuta_atual || 1,
        status_parecer: statusParecer,
        observacoes,
        anexos: newFiles,
        responsavel: `${req.user.nome} (${req.user.email})`,
        data: now.toISOString(),
        tempo_analise_horas: tempoAnaliseHoras
      });
    }

    const eventos = safeParseJson(rev.historico_eventos, []);
    if (isParecerFinal) {
      eventos.push({
        tipo: `PARECER_${statusParecer}`,
        autor: `${req.user.nome} (${req.user.email})`,
        data: now.toISOString(),
        descricao: `${etapa.nome_etapa} (${etapa.setor_nome || '-'}) emitiu parecer: ${statusParecer.replace(/_/g, ' ')}${observacoes ? ` — "${observacoes}"` : ''}`
      });
    }

    let todasAprovadas = false;

    const updated = await prisma.$transaction(async (tx) => {
      await tx.revisaoContratualEtapa.update({
        where: { id: etapa.id },
        data: {
          status_parecer: statusParecer,
          checklist_itens: checklistItensRaw ? JSON.stringify(checklistItensRaw) : etapa.checklist_itens,
          observacoes: observacoes || null,
          anexos: JSON.stringify(mergedFiles),
          responsavel_id: req.user.id,
          responsavel_nome: `${req.user.nome} (${req.user.email})`,
          data_parecer: isParecerFinal ? now : etapa.data_parecer,
          tempo_analise_horas: tempoAnaliseHoras,
          total_reprovacoes: statusParecer === 'REPROVADO' ? { increment: 1 } : undefined,
          historico_pareceres: JSON.stringify(histPareceres)
        }
      });

      const etapasAtualizadas = await tx.revisaoContratualEtapa.findMany({
        where: { revisaoId: id, codigo_etapa: { in: ['TECNICA', 'FINANCEIRO'] } }
      });
      const ativas = etapasAtualizadas.filter(e => e.setorId);

      let novoStatus = rev.status;
      if (isParecerFinal && ativas.length > 0 && !['PUBLICADO', 'CANCELADO'].includes(rev.status)) {
        const allApproved = ativas.every(e => e.status_parecer === 'APROVADO');
        const hasRejected = ativas.some(e => e.status_parecer === 'REPROVADO');
        const hasPending = ativas.some(e => e.status_parecer === 'PENDENTE');
        const hasRessalvas = ativas.some(e => e.status_parecer === 'APROVADO_COM_RESSALVAS');

        if (allApproved) {
          novoStatus = 'CONSOLIDACAO';
          todasAprovadas = true;
          eventos.push({
            tipo: 'LIBERADO_ETAPA_5',
            autor: 'Sistema',
            data: now.toISOString(),
            descricao: 'Todas as áreas aprovaram a minuta! Etapa de Consolidação, Assinatura e Publicação liberada.'
          });
        } else if (hasRejected || (!hasPending && hasRessalvas)) {
          novoStatus = 'AGUARDANDO_AJUSTES';
        } else {
          novoStatus = 'EM_ANALISE_SETORIAL';
        }
      }

      return tx.revisaoContratual.update({
        where: { id },
        data: {
          status: novoStatus,
          historico_eventos: JSON.stringify(eventos)
        },
        include: { etapas: true }
      });
    });

    if (isParecerFinal) {
      const updatedEtapa = updated.etapas.find(e => e.codigo_etapa === codigo);
      await enviarEmailParecerEmitidoAdmin(updated, updatedEtapa, todasAprovadas, req.headers.origin || null);
    }

    res.json({
      revisao: formatRevisao(updated),
      todasAprovadas
    });
  } catch (err) {
    console.error('[RevisaoContratual] Erro ao salvar parecer:', err);
    res.status(500).json({ error: 'Erro ao salvar parecer da etapa.' });
  }
});

// Admin sobe nova versão da minuta (v2, v3...) e reenvia apenas para áreas selecionadas
router.post('/:id/nova-minuta', requireRoles('ADMIN'), handleUpload('anexos'), async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const descricao = (req.body.descricao || '').trim();
    const etapasReenviar = safeParseJson(req.body.etapas_reenviar, []);

    if (!descricao) {
      return res.status(400).json({ error: 'Descreva os ajustes incorporados na nova versão da minuta.' });
    }

    const rev = await prisma.revisaoContratual.findUnique({
      where: { id },
      include: { etapas: true }
    });
    if (!rev) return res.status(404).json({ error: 'Processo não encontrado.' });

    const newFiles = mapUploadedFiles(req.files || []);
    const novaVersao = (rev.versao_minuta_atual || 1) + 1;
    const now = new Date();

    const minutas = safeParseJson(rev.minutas_historico, []);
    minutas.push({
      versao: novaVersao,
      descricao,
      autor: `${req.user.nome} (${req.user.email})`,
      data: now.toISOString(),
      arquivos: newFiles
    });

    const anexosGerais = [...safeParseJson(rev.anexos_gerais, []), ...newFiles];

    const codigosAlvo = Array.isArray(etapasReenviar) && etapasReenviar.length > 0
      ? etapasReenviar.filter(c => c !== 'JURIDICO')
      : rev.etapas.filter(e => e.codigo_etapa !== 'JURIDICO' && e.setorId && e.status_parecer !== 'APROVADO').map(e => e.codigo_etapa);

    const eventos = safeParseJson(rev.historico_eventos, []);
    eventos.push({
      tipo: 'NOVA_MINUTA',
      autor: `${req.user.nome} (${req.user.email})`,
      data: now.toISOString(),
      descricao: `Minuta v${novaVersao} publicada (${descricao}). Reenviada para: ${codigosAlvo.join(', ') || 'nenhuma etapa'}.`
    });

    const updated = await prisma.$transaction(async (tx) => {
      for (const cod of codigosAlvo) {
        const et = rev.etapas.find(e => e.codigo_etapa === cod);
        if (et && et.setorId) {
          await tx.revisaoContratualEtapa.update({
            where: { id: et.id },
            data: {
              status_parecer: 'PENDENTE',
              data_disparo: now,
              rodada: (et.rodada || 1) + 1
            }
          });
        }
      }

      return tx.revisaoContratual.update({
        where: { id },
        data: {
          versao_minuta_atual: novaVersao,
          minutas_historico: JSON.stringify(minutas),
          anexos_gerais: JSON.stringify(anexosGerais),
          status: codigosAlvo.length > 0 ? 'EM_ANALISE_SETORIAL' : rev.status,
          historico_eventos: JSON.stringify(eventos)
        },
        include: { etapas: true }
      });
    });

    const origin = req.headers.origin || null;
    let enviados = 0;
    for (const cod of codigosAlvo) {
      const et = updated.etapas.find(e => e.codigo_etapa === cod);
      if (et && et.setorId) {
        const r = await enviarEmailDisparoSetorial(updated, et, origin, true);
        if (r.success) enviados += 1;
      }
    }

    if (enviados > 0) {
      await prisma.revisaoContratual.update({
        where: { id },
        data: {
          total_cobrancas_enviadas: { increment: enviados },
          ultimo_envio_cobranca_em: new Date()
        }
      });
    }

    res.json({
      revisao: formatRevisao(updated),
      novaVersao,
      emailsEnviados: enviados
    });
  } catch (err) {
    console.error('[RevisaoContratual] Erro ao publicar nova minuta:', err);
    res.status(500).json({ error: 'Erro ao subir nova versão da minuta.' });
  }
});

// Admin confirma incorporação de ressalvas e libera Etapa 5 (Consolidação)
router.post('/:id/aceitar-ressalvas', requireRoles('ADMIN'), async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const rev = await prisma.revisaoContratual.findUnique({
      where: { id },
      include: { etapas: true }
    });
    if (!rev) return res.status(404).json({ error: 'Processo não encontrado.' });

    const ativas = rev.etapas.filter(e => e.codigo_etapa !== 'JURIDICO' && e.setorId);
    const hasBlocked = ativas.some(e => e.status_parecer === 'PENDENTE' || e.status_parecer === 'REPROVADO');
    if (hasBlocked) {
      return res.status(400).json({ error: 'Ainda existem áreas Pendentes ou Reprovadas. Resolva-as antes de avançar para Consolidação.' });
    }

    const now = new Date();
    const eventos = safeParseJson(rev.historico_eventos, []);
    eventos.push({
      tipo: 'RESSALVAS_CONSOLIDADAS',
      autor: `${req.user.nome} (${req.user.email})`,
      data: now.toISOString(),
      descricao: 'Setor de Contratos confirmou a incorporação das ressalvas e liberou a etapa de Consolidação, Assinatura e Publicação.'
    });

    const updated = await prisma.revisaoContratual.update({
      where: { id },
      data: {
        status: 'CONSOLIDACAO',
        historico_eventos: JSON.stringify(eventos)
      },
      include: { etapas: true }
    });

    await logAudit({ req, acao: 'UPDATE', entidade: 'REVISAO_CONTRATUAL', entidadeId: updated.id, resumo: `Processo ${updated.numero_processo} atualizado` });
    res.json(formatRevisao(updated));
  } catch (err) {
    console.error('[RevisaoContratual] Erro ao aceitar ressalvas:', err);
    res.status(500).json({ error: 'Erro ao avançar para Etapa 5.' });
  }
});

// Admin cobra manualmente as áreas ainda pendentes
router.post('/:id/cobrar-pendentes', requireRoles('ADMIN'), async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const rev = await prisma.revisaoContratual.findUnique({
      where: { id },
      include: { etapas: true }
    });
    if (!rev) return res.status(404).json({ error: 'Processo não encontrado.' });

    const pendentes = rev.etapas.filter(e => e.codigo_etapa !== 'JURIDICO' && e.setorId && e.status_parecer === 'PENDENTE');
    if (pendentes.length === 0) {
      return res.status(400).json({ error: 'Não há áreas com parecer pendente neste processo.' });
    }

    let enviados = 0;
    const detalhes = [];
    for (const et of pendentes) {
      const r = await enviarEmailCobrancaPrazoRevisao(rev, et, req.headers.origin || null);
      if (r.success) enviados += 1;
      detalhes.push({ etapa: et.codigo_etapa, ...r });
    }

    if (enviados > 0) {
      await prisma.revisaoContratual.update({
        where: { id },
        data: {
          total_cobrancas_enviadas: { increment: enviados },
          ultimo_envio_cobranca_em: new Date()
        }
      });
    }

    res.json({
      message: enviados > 0 ? `${enviados} cobrança(s) enviada(s) com sucesso!` : 'Não foi possível enviar os e-mails (verifique SMTP/e-mails dos setores).',
      enviados,
      detalhes
    });
  } catch (err) {
    console.error('[RevisaoContratual] Erro ao cobrar pendentes:', err);
    res.status(500).json({ error: 'Erro ao cobrar áreas pendentes.' });
  }
});

// Enviar minuta atual por e-mail ao Jurídico Terceirizado e iniciar contagem de SLA externo (Admin)
router.post('/:id/enviar-juridico', requireRoles('ADMIN'), async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const rev = await prisma.revisaoContratual.findUnique({ where: { id }, include: { etapas: true } });
    if (!rev) return res.status(404).json({ error: 'Processo não encontrado.' });

    let emailDestino = String(req.body?.email_destino || '').trim();
    if (!emailDestino) {
      const cfg = await prisma.configuracao.findUnique({ where: { chave: 'EMAIL_JURIDICO_PADRAO' } });
      emailDestino = (cfg?.valor || '').trim();
    }
    if (!emailDestino) {
      return res.status(400).json({ error: 'Informe o e-mail do Jurídico terceirizado (ou configure o padrão em Configurações).' });
    }

    const mensagem = String(req.body?.mensagem || '').trim();
    const minutas = safeParseJson(rev.minutas_historico, []);
    const ultimaMinuta = minutas.length > 0 ? minutas[minutas.length - 1] : null;
    const attachments = [];
    if (ultimaMinuta && Array.isArray(ultimaMinuta.arquivos)) {
      for (const arq of ultimaMinuta.arquivos) {
        const full = path.join(UPLOADS_DIR, path.basename(arq.filename || ''));
        if (fs.existsSync(full)) {
          attachments.push({ filename: arq.originalName || arq.filename, path: full });
        }
      }
    }

    const emailRes = await enviarEmailParaJuridicoTerceirizado(rev, emailDestino, mensagem, attachments, req.headers.origin || null);
    const now = new Date();
    const eventos = safeParseJson(rev.historico_eventos, []);
    eventos.push({
      tipo: 'ENVIO_JURIDICO',
      autor: `${req.user.nome} (${req.user.email})`,
      data: now.toISOString(),
      descricao: `Minuta v${rev.versao_minuta_atual} encaminhada ao Jurídico terceirizado (${emailDestino})${attachments.length > 0 ? ` com ${attachments.length} anexo(s)` : ''}${emailRes.success ? '.' : ` [Aviso envio: ${emailRes.error}]`}`
    });

    const updated = await prisma.revisaoContratual.update({
      where: { id },
      data: {
        juridico_email_destino: emailDestino,
        juridico_enviado_em: rev.juridico_enviado_em || now,
        historico_eventos: JSON.stringify(eventos)
      },
      include: { etapas: true }
    });

    await logAudit({ req, acao: 'UPDATE', entidade: 'REVISAO_CONTRATUAL', entidadeId: id, resumo: `Minuta ${rev.numero_processo} enviada ao Jurídico terceirizado (${emailDestino})` });

    res.json({
      revisao: formatRevisao(updated),
      emailEnviado: emailRes.success,
      emailErro: emailRes.error || null
    });
  } catch (err) {
    console.error('[RevisaoContratual] Erro ao enviar ao Jurídico:', err);
    res.status(500).json({ error: 'Erro ao encaminhar ao Jurídico terceirizado.' });
  }
});

// Registrar parecer/aprovação do Jurídico Terceirizado com anexos (PDF ou print Ctrl+V) e calcular SLA externo
router.post('/:id/juridico-parecer', requireRoles('ADMIN'), handleUpload('anexos'), async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const rev = await prisma.revisaoContratual.findUnique({ where: { id }, include: { etapas: true } });
    if (!rev) return res.status(404).json({ error: 'Processo não encontrado.' });

    const aprovado = req.body.aprovado_juridico === 'true' || req.body.aprovado_juridico === true;
    const dataAprov = req.body.data_aprovacao_juridico ? new Date(req.body.data_aprovacao_juridico) : (aprovado ? new Date() : null);
    const advogado = String(req.body.advogado_aprovador || '').trim() || null;

    const newFiles = mapUploadedFiles(req.files || []);
    const existingFiles = safeParseJson(rev.juridico_anexos, []);
    const mergedFiles = [...existingFiles, ...newFiles];

    let tempoHoras = rev.juridico_tempo_horas;
    if (aprovado && rev.juridico_enviado_em) {
      const refEnd = dataAprov && dataAprov.getTime() >= new Date(rev.juridico_enviado_em).getTime() ? dataAprov : new Date();
      tempoHoras = Number((Math.max(0, refEnd.getTime() - new Date(rev.juridico_enviado_em).getTime()) / (1000 * 60 * 60)).toFixed(2));
    }

    const eventos = safeParseJson(rev.historico_eventos, []);
    eventos.push({
      tipo: 'RETORNO_JURIDICO',
      autor: `${req.user.nome} (${req.user.email})`,
      data: new Date().toISOString(),
      descricao: `Retorno do Jurídico terceirizado registrado: ${aprovado ? 'Aprovado' : 'Em aberto'}${advogado ? ` — Advogado: ${advogado}` : ''}${newFiles.length > 0 ? ` (${newFiles.length} anexo(s) salvo(s))` : ''}.`
    });

    const updated = await prisma.revisaoContratual.update({
      where: { id },
      data: {
        aprovado_juridico: aprovado,
        data_aprovacao_juridico: dataAprov,
        advogado_aprovador: advogado,
        juridico_anexos: JSON.stringify(mergedFiles),
        juridico_tempo_horas: tempoHoras,
        historico_eventos: JSON.stringify(eventos)
      },
      include: { etapas: true }
    });

    await logAudit({ req, acao: 'UPDATE', entidade: 'REVISAO_CONTRATUAL', entidadeId: id, resumo: `Parecer do Jurídico registrado em ${rev.numero_processo} (${aprovado ? 'Aprovado' : 'Pendente'})` });
    res.json(formatRevisao(updated));
  } catch (err) {
    console.error('[RevisaoContratual] Erro ao salvar parecer jurídico:', err);
    res.status(500).json({ error: 'Erro ao salvar retorno do Jurídico terceirizado.' });
  }
});

// Comentários rápidos / dúvidas dentro do processo (Admin + Gestores participantes)
router.post('/:id/comentarios', requireRoles('ADMIN', 'GESTOR'), handleUpload('anexos'), async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const texto = String(req.body?.texto || '').trim();
    if (!texto) return res.status(400).json({ error: 'Digite o comentário antes de enviar.' });

    const rev = await prisma.revisaoContratual.findUnique({ where: { id }, include: { etapas: true } });
    if (!rev) return res.status(404).json({ error: 'Processo não encontrado.' });
    if (!gestorParticipaRevisao(req.user, rev)) {
      return res.status(403).json({ error: 'Sem permissão para comentar neste processo.' });
    }

    const newFiles = mapUploadedFiles(req.files || []);
    const now = new Date();
    const novoComentario = {
      id: `${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      autor_id: req.user.id,
      autor_nome: req.user.nome,
      autor_email: req.user.email,
      autor_perfil: req.user.perfil,
      texto,
      anexos: newFiles,
      data: now.toISOString()
    };

    const comentarios = [...safeParseJson(rev.comentarios, []), novoComentario];
    const eventos = [...safeParseJson(rev.historico_eventos, []), {
      tipo: 'COMENTARIO',
      autor: `${req.user.nome} (${req.user.email})`,
      data: now.toISOString(),
      descricao: `Comentou: "${texto.slice(0, 180)}${texto.length > 180 ? '...' : ''}"`
    }];

    const updated = await prisma.revisaoContratual.update({
      where: { id },
      data: {
        comentarios: JSON.stringify(comentarios),
        historico_eventos: JSON.stringify(eventos)
      },
      include: { etapas: true }
    });

    await enviarEmailComentarioRevisao(updated, novoComentario, req.user.perfil, req.headers.origin || null);
    await logAudit({ req, acao: 'UPDATE', entidade: 'REVISAO_CONTRATUAL', entidadeId: id, resumo: `Comentário adicionado em ${rev.numero_processo}` });

    res.status(201).json(formatRevisao(updated));
  } catch (err) {
    console.error('[RevisaoContratual] Erro ao salvar comentário:', err);
    res.status(500).json({ error: 'Erro ao salvar comentário.' });
  }
});

// Etapa 5: Publicar como Contrato Vigente oficial na tabela Contrato (Admin)
router.post('/:id/publicar', requireRoles('ADMIN'), handleUpload('contrato_assinado'), async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const data = req.body;

    const rev = await prisma.revisaoContratual.findUnique({
      where: { id },
      include: { etapas: true }
    });
    if (!rev) return res.status(404).json({ error: 'Processo não encontrado.' });
    if (rev.status === 'PUBLICADO') {
      return res.status(400).json({ error: 'Este processo já foi publicado como contrato.' });
    }

    const setorContratoId = data.setorId
      ? parseInt(data.setorId, 10)
      : (rev.setor_tecnico_id || rev.setor_financeiro_id || rev.setor_juridico_id);

    if (!setorContratoId) {
      return res.status(400).json({ error: 'Informe o Setor Responsável pelo contrato publicado.' });
    }

    // Se veio arquivo do contrato assinado, salva em disco no padrão file:mime|relPath do módulo Contratos e também guarda no dossiê
    let contratoAnexoBase64 = null;
    const uploadedSigned = mapUploadedFiles(req.files || []);
    if (req.files && req.files.length > 0) {
      const f = req.files[0];
      const buf = fs.readFileSync(f.path);
      contratoAnexoBase64 = saveBufferToDisk('contratos', f.originalname, f.mimetype, buf);
    }

    const now = new Date();
    const dataAssinatura = data.data_assinatura ? new Date(data.data_assinatura) : (rev.data_assinatura || now);
    const dataPublicacao = data.data_publicacao ? new Date(data.data_publicacao) : now;
    const dataVigenciaFim = data.data_vigencia_fim
      ? new Date(data.data_vigencia_fim)
      : (rev.data_vigencia_prevista || null);

    const aprovadoJuridico = data.aprovado_juridico !== undefined
      ? (data.aprovado_juridico === 'true' || data.aprovado_juridico === true)
      : Boolean(rev.aprovado_juridico);
    const dataAprovacaoJuridico = data.data_aprovacao_juridico !== undefined
      ? (data.data_aprovacao_juridico ? new Date(data.data_aprovacao_juridico) : null)
      : (rev.data_aprovacao_juridico || null);
    const advogadoAprovador = data.advogado_aprovador !== undefined
      ? ((data.advogado_aprovador || '').trim() || null)
      : (rev.advogado_aprovador || null);

    const juridicoObs = aprovadoJuridico
      ? `\nAprovação Jurídica: Sim${dataAprovacaoJuridico ? ` em ${new Date(dataAprovacaoJuridico).toLocaleDateString('pt-BR', { timeZone: 'UTC' })}` : ''}${advogadoAprovador ? ` — Advogado: ${advogadoAprovador}` : ''}`
      : '';

    let emailsCobranca = (data.emails_cobranca || '').trim();
    if (!emailsCobranca) {
      emailsCobranca = await resolveEmailsSetor(setorContratoId);
    }

    const checklist5 = safeParseJson(rev.checklist_etapa5, buildChecklistState(CHECKLIST_ETAPA_5)).map(item => {
      if (item.key === 'publicacao_arquivamento') {
        return { ...item, marcado: true, atualizadoPor: req.user.nome, atualizadoEm: now.toISOString() };
      }
      return item;
    });

    const eventos = safeParseJson(rev.historico_eventos, []);
    const anexosGerais = [...safeParseJson(rev.anexos_gerais, []), ...uploadedSigned];

    const modoPublicacao = data.modo_publicacao || (rev.tipo_processo === 'REVISAO' && rev.contrato_origem_id ? 'atualizar_existente' : 'criar_novo');

    const { novoContrato, revisaoAtualizada, atualizadoExistente } = await prisma.$transaction(async (tx) => {
      let targetContract = null;
      let updatedExisting = false;

      if (modoPublicacao === 'atualizar_existente' && rev.contrato_origem_id) {
        const existing = await tx.contrato.findUnique({ where: { id: rev.contrato_origem_id } });
        if (existing) {
          const updatePayload = {
            empresa: (data.empresa || rev.contraparte).trim(),
            setorId: setorContratoId,
            valor: data.valor ? parseFloat(data.valor) : (rev.valor_estimado ?? existing.valor),
            unidade_medida: data.unidade_medida || rev.unidade_medida || existing.unidade_medida,
            data_vigencia_fim: dataVigenciaFim || existing.data_vigencia_fim,
            dias_alerta: data.dias_alerta ? parseInt(data.dias_alerta, 10) : existing.dias_alerta,
            prazo_rescisao_dias: data.prazo_rescisao_dias ? parseInt(data.prazo_rescisao_dias, 10) : existing.prazo_rescisao_dias,
            renovacao_automatica: data.renovacao_automatica !== undefined
              ? (data.renovacao_automatica === 'true' || data.renovacao_automatica === true)
              : existing.renovacao_automatica,
            indice_reajuste: data.indice_reajuste !== undefined ? (data.indice_reajuste || null) : (rev.indice_reajuste || existing.indice_reajuste),
            data_proximo_reajuste: data.data_proximo_reajuste !== undefined
              ? (data.data_proximo_reajuste ? new Date(data.data_proximo_reajuste) : null)
              : (rev.data_proximo_reajuste || existing.data_proximo_reajuste),
            emails_cobranca: emailsCobranca || existing.emails_cobranca,
            status: 'VIGENTE',
            observacao: `${existing.observacao ? `${existing.observacao}\n\n` : ''}[Revisão Contratual ${rev.numero_processo} publicada em ${dataPublicacao.toLocaleDateString('pt-BR')}]: ${rev.objeto_resumido}${juridicoObs}${data.link_arquivamento || rev.link_arquivamento ? `\nArquivamento: ${data.link_arquivamento || rev.link_arquivamento}` : ''}`
          };
          if (contratoAnexoBase64) {
            updatePayload.anexos = contratoAnexoBase64;
          }

          targetContract = await tx.contrato.update({
            where: { id: existing.id },
            data: updatePayload
          });

          // Registra também como Aditivo/Revisão no histórico do contrato existente
          if (dataVigenciaFim || existing.data_vigencia_fim) {
            await tx.aditivo.create({
              data: {
                contratoId: existing.id,
                descricao: `Revisão Contratual ${rev.numero_processo} — ${rev.objeto_resumido}`,
                data_assinatura: dataAssinatura,
                nova_data_vigencia: dataVigenciaFim || existing.data_vigencia_fim,
                novo_valor: data.valor ? parseFloat(data.valor) : (rev.valor_estimado || null),
                anexos: contratoAnexoBase64
              }
            });
          }

          updatedExisting = true;
        }
      }

      if (!targetContract) {
        targetContract = await tx.contrato.create({
          data: {
            empresa: (data.empresa || rev.contraparte).trim(),
            setorId: setorContratoId,
            valor: data.valor ? parseFloat(data.valor) : (rev.valor_estimado || null),
            unidade_medida: data.unidade_medida || rev.unidade_medida || 'Valor Mensal',
            data_contratacao: dataAssinatura,
            data_vigencia_fim: dataVigenciaFim,
            renovacao_automatica: data.renovacao_automatica === 'true' || data.renovacao_automatica === true,
            indice_reajuste: data.indice_reajuste || rev.indice_reajuste || null,
            data_proximo_reajuste: data.data_proximo_reajuste
              ? new Date(data.data_proximo_reajuste)
              : (rev.data_proximo_reajuste || null),
            dias_alerta: data.dias_alerta ? parseInt(data.dias_alerta, 10) : 30,
            prazo_rescisao_dias: data.prazo_rescisao_dias ? parseInt(data.prazo_rescisao_dias, 10) : 30,
            emails_cobranca: emailsCobranca,
            status: 'VIGENTE',
            observacao: `${rev.objeto_resumido}\n\n[Originado do Processo de Elaboração e Revisão Contratual ${rev.numero_processo}]${juridicoObs}${data.link_arquivamento || rev.link_arquivamento ? `\nArquivamento: ${data.link_arquivamento || rev.link_arquivamento}` : ''}`,
            anexos: contratoAnexoBase64,
            criado_por: req.user.nome
          }
        });
      }

      eventos.push({
        tipo: 'PUBLICADO',
        autor: `${req.user.nome} (${req.user.email})`,
        data: now.toISOString(),
        descricao: updatedExisting
          ? `Revisão publicada e aplicada ao Contrato existente #${targetContract.id} (com registro de aditivo/revisão).`
          : `Contrato publicado oficialmente na aba Contratos (Contrato #${targetContract.id}).`
      });

      const updatedRev = await tx.revisaoContratual.update({
        where: { id },
        data: {
          status: 'PUBLICADO',
          data_assinatura: dataAssinatura,
          data_publicacao: dataPublicacao,
          link_arquivamento: data.link_arquivamento || rev.link_arquivamento || null,
          status_assinatura: data.status_assinatura || 'ASSINADO',
          link_assinatura: data.link_assinatura || rev.link_assinatura || null,
          indice_reajuste: data.indice_reajuste || rev.indice_reajuste || null,
          data_proximo_reajuste: data.data_proximo_reajuste ? new Date(data.data_proximo_reajuste) : (rev.data_proximo_reajuste || null),
          aprovado_juridico: aprovadoJuridico,
          data_aprovacao_juridico: dataAprovacaoJuridico,
          advogado_aprovador: advogadoAprovador,
          contrato_publicado_id: targetContract.id,
          checklist_etapa5: JSON.stringify(checklist5),
          anexos_gerais: JSON.stringify(anexosGerais),
          historico_eventos: JSON.stringify(eventos)
        },
        include: { etapas: true }
      });

      return { novoContrato: targetContract, revisaoAtualizada: updatedRev, atualizadoExistente: updatedExisting };
    });

    await enviarEmailPublicacaoContrato(revisaoAtualizada, novoContrato.id, req.headers.origin || null);
    await logAudit({
      req,
      acao: 'UPDATE',
      entidade: 'REVISAO_CONTRATUAL',
      entidadeId: id,
      resumo: `Processo ${rev.numero_processo} publicado (${atualizadoExistente ? `atualizou Contrato #${novoContrato.id}` : `criou Contrato #${novoContrato.id}`})`
    });

    res.status(201).json({
      revisao: formatRevisao(revisaoAtualizada),
      contrato: novoContrato,
      atualizadoExistente
    });
  } catch (err) {
    console.error('[RevisaoContratual] Erro ao publicar contrato:', err);
    res.status(500).json({ error: 'Erro ao publicar contrato.' });
  }
});

// Excluir processo (Admin)
router.delete('/:id', requireRoles('ADMIN'), async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const existing = await prisma.revisaoContratual.findUnique({ where: { id }, select: { numero_processo: true, contraparte: true } });
    await prisma.revisaoContratual.delete({ where: { id } });
    await logAudit({ req, acao: 'DELETE', entidade: 'REVISAO_CONTRATUAL', entidadeId: id, resumo: `Processo excluído: ${existing?.numero_processo || id} (${existing?.contraparte || ''})` });
    res.status(204).send();
  } catch (err) {
    console.error('[RevisaoContratual] Erro ao excluir processo:', err);
    res.status(500).json({ error: 'Erro ao excluir processo de revisão.' });
  }
});

module.exports = router;
