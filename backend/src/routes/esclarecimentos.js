const express = require('express');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');

const prisma = require('../prisma');
const { authenticateToken, requireRoles, requireAdminModules } = require('../middleware/auth');
const { ensureInitialEmailsSnapshot } = require('../services/cobrancaHelper');
const {
  MODULO_LABELS,
  normalizeEntidadeTipo,
  safeParseJsonArray,
  getEntityInfo,
  calcDiasEmAberto,
  enviarEmailCobrancaEsclarecimento,
  enviarEmailEnvioAprovacaoAdmin,
  enviarEmailAprovacaoEsclarecimento,
  enviarEmailReprovacaoEsclarecimento
} = require('../services/esclarecimentoEmailService');

const router = express.Router();

// Diretório organizado de uploads de esclarecimentos
const UPLOADS_DIR = path.resolve(__dirname, '../../uploads/esclarecimentos');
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
    cb(null, `esc_${uniqueId}${safeExt}`);
  }
});

const upload = multer({
  storage,
  limits: {
    fileSize: 15 * 1024 * 1024, // 15MB por arquivo
    files: 10
  },
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    const isClipboardPng = !ext && file.mimetype === 'image/png';
    if (ALLOWED_MIMES.has(file.mimetype) && (ALLOWED_EXTENSIONS.has(ext) || isClipboardPng)) {
      cb(null, true);
    } else {
      cb(new Error(`Tipo de arquivo não permitido: ${file.originalname} (${file.mimetype})`));
    }
  }
});

function handleMulterUpload(req, res, next) {
  upload.array('anexos', 10)(req, res, (err) => {
    if (err) {
      if (err instanceof multer.MulterError) {
        if (err.code === 'LIMIT_FILE_SIZE') {
          return res.status(400).json({ error: 'Um ou mais arquivos excedem o limite máximo de 15MB.' });
        }
        if (err.code === 'LIMIT_FILE_COUNT') {
          return res.status(400).json({ error: 'Máximo de 10 anexos permitidos por envio.' });
        }
      }
      return res.status(400).json({ error: err.message || 'Erro no upload de arquivos.' });
    }
    next();
  });
}

function mapUploadedFiles(files = []) {
  return files.map(file => ({
    filename: file.filename,
    originalName: file.originalname || file.filename,
    mimeType: file.mimetype || 'application/octet-stream',
    size: file.size || 0,
    url: `/api/esclarecimentos/anexo/${encodeURIComponent(file.filename)}`,
    uploadedAt: new Date().toISOString()
  }));
}

function isStatusConcluido(status) {
  return status === 'aprovado' || status === 'encerrado_pelo_gestor';
}

function computeLiveStatusForRestore(entityInfo) {
  const prev = entityInfo.statusAnterior;
  if (prev && prev !== 'EM_ESCLARECIMENTO') {
    if (['ENCERRADO', 'CANCELADO', 'RENOVADO', 'REVISADO', 'EM_ANALISE'].includes(prev)) {
      return prev;
    }
    if (!entityInfo.dataVigenciaFim) {
      return prev;
    }
  }
  if (!entityInfo.dataVigenciaFim) {
    return 'VIGENTE';
  }
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const diffTime = new Date(entityInfo.dataVigenciaFim).getTime() - today.getTime();
  const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
  if (diffDays < 0) return 'VENCIDO';
  if (diffDays <= (entityInfo.diasAlerta || 30)) return 'A_VENCER';
  return 'VIGENTE';
}

function userCanAccessEntity(user, entityInfo) {
  if (!user || !entityInfo) return false;
  if (user.perfil === 'ADMIN' || user.perfil === 'LEITURA') return true;
  if (user.perfil === 'GESTOR') {
    if (Array.isArray(user.setores) && user.setores.includes(entityInfo.setorId)) {
      return true;
    }
    const userEmailLower = (user.email || '').toLowerCase().trim();
    if (userEmailLower && entityInfo.emailsList.some(e => e.toLowerCase() === userEmailLower)) {
      return true;
    }
  }
  return false;
}

function formatEsclarecimento(esc, entityInfo) {
  const anexosSolicitacao = safeParseJsonArray(esc.anexos_solicitacao);
  const anexosResposta = safeParseJsonArray(esc.anexos_resposta);
  const historicoInteracoes = safeParseJsonArray(esc.historico_interacoes);
  const fimRef = esc.data_aprovacao || esc.data_encerramento || null;
  const diasEmAberto = calcDiasEmAberto(esc.data_solicitacao, fimRef);

  const startMs = new Date(esc.data_solicitacao).getTime();

  let tempoRespostaHoras = null;
  if (esc.data_resposta) {
    const diffMs = Math.max(0, new Date(esc.data_resposta).getTime() - startMs);
    tempoRespostaHoras = Number((diffMs / (1000 * 60 * 60)).toFixed(2));
  }

  let tempoCicloTotalHoras = null;
  if (fimRef) {
    const diffMs = Math.max(0, new Date(fimRef).getTime() - startMs);
    tempoCicloTotalHoras = Number((diffMs / (1000 * 60 * 60)).toFixed(2));
  }

  let tempoAnaliseAdminHoras = Number((esc.tempo_analise_admin_horas || 0).toFixed(2));
  let agingAguardandoAdminHoras = null;
  if (esc.status === 'aguardando_aprovacao' && esc.data_envio_aprovacao) {
    const waitMs = Math.max(0, Date.now() - new Date(esc.data_envio_aprovacao).getTime());
    agingAguardandoAdminHoras = Number((waitMs / (1000 * 60 * 60)).toFixed(2));
  }

  return {
    id: esc.id,
    entidade_tipo: esc.entidade_tipo,
    entidade_modulo_label: MODULO_LABELS[esc.entidade_tipo] || esc.entidade_tipo,
    entidade_id: esc.entidade_id,
    entidade_nome: entityInfo?.nome || `Registro #${esc.entidade_id}`,
    entidade_subtitulo: entityInfo?.subtitulo || '',
    setor_id: entityInfo?.setorId || null,
    setor_nome: entityInfo?.setorNome || '-',
    emails_cobranca: entityInfo?.emailsCobranca || '',
    status: esc.status,
    descricao_solicitacao: esc.descricao_solicitacao,
    anexos_solicitacao: anexosSolicitacao,
    solicitado_por_id: esc.solicitado_por_id,
    solicitado_por: esc.solicitado_por,
    data_solicitacao: esc.data_solicitacao,
    resposta_gestor: esc.resposta_gestor,
    anexos_resposta: anexosResposta,
    respondido_por_id: esc.respondido_por_id,
    respondido_por: esc.respondido_por,
    data_resposta: esc.data_resposta,
    aceito_encerrado: Boolean(esc.aceito_encerrado),
    data_encerramento: esc.data_encerramento,
    aprovado_por_id: esc.aprovado_por_id || null,
    aprovado_por: esc.aprovado_por || null,
    data_aprovacao: esc.data_aprovacao || null,
    observacao_aprovacao: esc.observacao_aprovacao || null,
    total_reprovacoes: esc.total_reprovacoes || 0,
    total_rodadas: esc.total_rodadas || 1,
    data_ultima_reprovacao: esc.data_ultima_reprovacao || null,
    data_envio_aprovacao: esc.data_envio_aprovacao || null,
    tempo_analise_admin_horas: tempoAnaliseAdminHoras,
    aging_aguardando_admin_horas: agingAguardandoAdminHoras,
    notificacao_aprovacao_lida: Boolean(esc.notificacao_aprovacao_lida),
    total_cobrancas_enviadas: esc.total_cobrancas_enviadas || 0,
    ultimo_envio_em: esc.ultimo_envio_em,
    historico_interacoes: historicoInteracoes,
    dias_em_aberto: diasEmAberto,
    tempo_resposta_horas: tempoRespostaHoras,
    tempo_ciclo_total_horas: tempoCicloTotalHoras,
    cobrancas: esc.cobrancas || []
  };
}

// Todas as rotas de esclarecimentos (incluindo anexos) exigem autenticação JWT
router.use(authenticateToken, (req, res, next) => {
  if (req.method === 'GET' && (req.path === '/resumo-entidades' || req.path.startsWith('/entidade/') || req.path.startsWith('/anexo/'))) {
    return requireAdminModules('esclarecimentos', 'contratos', 'itts', 'documentos')(req, res, next);
  }
  return requireAdminModules('esclarecimentos')(req, res, next);
});

// Download/visualização de anexo de esclarecimento (autenticado via Header ou ?token=...)
router.get('/anexo/:filename', (req, res) => {
  try {
    const safeName = path.basename(req.params.filename || '');
    if (!safeName || safeName !== req.params.filename) {
      return res.status(400).json({ error: 'Nome de arquivo inválido.' });
    }
    const fullPath = path.join(UPLOADS_DIR, safeName);
    if (!fs.existsSync(fullPath)) {
      return res.status(404).json({ error: 'Anexo não encontrado.' });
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
    console.error('[Esclarecimento] Erro ao servir anexo:', err);
    return res.status(500).json({ error: 'Erro ao carregar anexo.' });
  }
});

// Resumo rápido por módulo para exibir badges e ações nas listagens (Contratos, ITTs, Documentos)
router.get('/resumo-entidades', async (req, res) => {
  try {
    const tipoParam = req.query.tipo ? normalizeEntidadeTipo(req.query.tipo) : null;
    const where = tipoParam ? { entidade_tipo: tipoParam } : {};

    const rows = await prisma.esclarecimento.findMany({
      where,
      select: {
        id: true,
        entidade_tipo: true,
        entidade_id: true,
        status: true,
        data_solicitacao: true,
        total_cobrancas_enviadas: true,
        total_reprovacoes: true,
        total_rodadas: true
      },
      orderBy: { data_solicitacao: 'desc' }
    });

    const resumo = {};
    for (const r of rows) {
      const key = tipoParam ? String(r.entidade_id) : `${r.entidade_tipo}:${r.entidade_id}`;
      if (!resumo[key]) {
        resumo[key] = {
          abertoId: null,
          aguardandoAprovacaoId: null,
          ativoId: null,
          ativoStatus: null,
          totalHistorico: 0,
          totalEncerrados: 0,
          totalReprovacoes: 0,
          totalCobrancasAberto: 0,
          dataSolicitacaoAberto: null
        };
      }
      resumo[key].totalHistorico += 1;
      resumo[key].totalReprovacoes += (r.total_reprovacoes || 0);

      if (r.status === 'aberto' && !resumo[key].abertoId) {
        resumo[key].abertoId = r.id;
        resumo[key].ativoId = r.id;
        resumo[key].ativoStatus = 'aberto';
        resumo[key].totalCobrancasAberto = r.total_cobrancas_enviadas || 0;
        resumo[key].dataSolicitacaoAberto = r.data_solicitacao;
      } else if (r.status === 'aguardando_aprovacao' && !resumo[key].aguardandoAprovacaoId) {
        resumo[key].aguardandoAprovacaoId = r.id;
        if (!resumo[key].ativoId) {
          resumo[key].ativoId = r.id;
          resumo[key].ativoStatus = 'aguardando_aprovacao';
        }
      } else if (isStatusConcluido(r.status)) {
        resumo[key].totalEncerrados += 1;
      }
    }

    res.json(resumo);
  } catch (err) {
    console.error('[Esclarecimento] Erro ao buscar resumo:', err);
    res.status(500).json({ error: 'Erro ao buscar resumo de esclarecimentos.' });
  }
});

// Pendências abertas vinculadas ao Gestor logado (compatibilidade)
router.get('/pendentes', async (req, res) => {
  try {
    const sectorMap = await ensureInitialEmailsSnapshot();
    const abertos = await prisma.esclarecimento.findMany({
      where: { status: 'aberto' },
      include: {
        cobrancas: {
          orderBy: { enviado_em: 'desc' },
          take: 10
        }
      },
      orderBy: { data_solicitacao: 'asc' }
    });

    const result = [];
    for (const esc of abertos) {
      const entityInfo = await getEntityInfo(esc.entidade_tipo, esc.entidade_id, sectorMap);
      if (!entityInfo) continue;

      if (req.user.perfil === 'GESTOR') {
        if (!userCanAccessEntity(req.user, entityInfo)) continue;
      } else if (req.user.perfil === 'LEITURA') {
        continue;
      }

      result.push(formatEsclarecimento(esc, entityInfo));
    }

    res.json(result);
  } catch (err) {
    console.error('[Esclarecimento] Erro ao buscar pendentes:', err);
    res.status(500).json({ error: 'Erro ao buscar esclarecimentos pendentes.' });
  }
});

// Feed completo de notificações para o pop-up do Gestor: pendências abertas + avisos de aprovação não lidos
router.get('/notificacoes-gestor', async (req, res) => {
  try {
    if (req.user.perfil !== 'GESTOR') {
      return res.json({ pendentes: [], aprovacoesRecentes: [] });
    }

    const sectorMap = await ensureInitialEmailsSnapshot();
    const [abertos, aprovadosNaoLidos] = await Promise.all([
      prisma.esclarecimento.findMany({
        where: { status: 'aberto' },
        include: { cobrancas: { orderBy: { enviado_em: 'desc' }, take: 10 } },
        orderBy: { data_solicitacao: 'asc' }
      }),
      prisma.esclarecimento.findMany({
        where: {
          status: 'aprovado',
          notificacao_aprovacao_lida: false
        },
        orderBy: { data_aprovacao: 'desc' },
        take: 10
      })
    ]);

    const pendentes = [];
    for (const esc of abertos) {
      const entityInfo = await getEntityInfo(esc.entidade_tipo, esc.entidade_id, sectorMap);
      if (!entityInfo || !userCanAccessEntity(req.user, entityInfo)) continue;
      pendentes.push(formatEsclarecimento(esc, entityInfo));
    }

    const aprovacoesRecentes = [];
    for (const esc of aprovadosNaoLidos) {
      const entityInfo = await getEntityInfo(esc.entidade_tipo, esc.entidade_id, sectorMap);
      if (!entityInfo || !userCanAccessEntity(req.user, entityInfo)) continue;
      aprovacoesRecentes.push(formatEsclarecimento(esc, entityInfo));
    }

    res.json({ pendentes, aprovacoesRecentes });
  } catch (err) {
    console.error('[Esclarecimento] Erro ao buscar notificações do gestor:', err);
    res.status(500).json({ error: 'Erro ao buscar notificações do gestor.' });
  }
});

// Gestor confirma leitura do aviso de aprovação
router.post('/:id/confirmar-leitura-aprovacao', requireRoles('GESTOR', 'ADMIN'), async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    if (Number.isNaN(id)) return res.status(400).json({ error: 'ID inválido.' });

    const esc = await prisma.esclarecimento.findUnique({ where: { id } });
    if (!esc) return res.status(404).json({ error: 'Esclarecimento não encontrado.' });

    const entityInfo = await getEntityInfo(esc.entidade_tipo, esc.entidade_id);
    if (entityInfo && !userCanAccessEntity(req.user, entityInfo)) {
      return res.status(403).json({ error: 'Sem permissão.' });
    }

    await prisma.esclarecimento.update({
      where: { id },
      data: { notificacao_aprovacao_lida: true }
    });

    res.json({ ok: true });
  } catch (err) {
    console.error('[Esclarecimento] Erro ao confirmar leitura de aprovação:', err);
    res.status(500).json({ error: 'Erro ao confirmar leitura.' });
  }
});

// Lista de esclarecimentos aguardando aprovação (para badge/aviso do Admin)
router.get('/aguardando-aprovacao', requireRoles('ADMIN'), async (req, res) => {
  try {
    const sectorMap = await ensureInitialEmailsSnapshot();
    const list = await prisma.esclarecimento.findMany({
      where: { status: 'aguardando_aprovacao' },
      include: { cobrancas: { orderBy: { enviado_em: 'desc' }, take: 5 } },
      orderBy: { data_envio_aprovacao: 'asc' }
    });

    const result = [];
    for (const esc of list) {
      const entityInfo = await getEntityInfo(esc.entidade_tipo, esc.entidade_id, sectorMap);
      if (!entityInfo) continue;
      result.push(formatEsclarecimento(esc, entityInfo));
    }

    res.json(result);
  } catch (err) {
    console.error('[Esclarecimento] Erro ao buscar aguardando aprovação:', err);
    res.status(500).json({ error: 'Erro ao buscar esclarecimentos aguardando aprovação.' });
  }
});

// Relatórios Gerenciais e Indicadores de Cobrança + Trâmite de Aprovação/Reprovação (Admin e Gestor)
router.get('/relatorio', requireRoles('ADMIN', 'GESTOR'), async (req, res) => {
  try {
    const { dataInicio, dataFim, modulo, status, setorId, busca } = req.query;
    const sectorMap = await ensureInitialEmailsSnapshot();

    const where = {};
    const normalizedModulo = modulo ? normalizeEntidadeTipo(modulo) : null;
    if (normalizedModulo) {
      where.entidade_tipo = normalizedModulo;
    }
    if (status === 'aberto') {
      where.status = 'aberto';
    } else if (status === 'aguardando_aprovacao') {
      where.status = 'aguardando_aprovacao';
    } else if (status === 'aprovado' || status === 'encerrado_pelo_gestor') {
      where.status = { in: ['aprovado', 'encerrado_pelo_gestor'] };
    }
    if (dataInicio || dataFim) {
      where.data_solicitacao = {};
      if (dataInicio) {
        where.data_solicitacao.gte = new Date(`${dataInicio}T00:00:00.000Z`);
      }
      if (dataFim) {
        where.data_solicitacao.lte = new Date(`${dataFim}T23:59:59.999Z`);
      }
    }

    // Consulta SQL otimizada no SQLite para cálculo preciso de tempos via julianday
    const sqlDurations = await prisma.$queryRawUnsafe(`
      SELECT
        id,
        ROUND((julianday(data_resposta) - julianday(data_solicitacao)) * 24.0, 2) AS tempo_resposta_horas_sql,
        ROUND((julianday(COALESCE(data_aprovacao, data_encerramento)) - julianday(data_solicitacao)) * 24.0, 2) AS tempo_ciclo_horas_sql,
        ROUND((julianday('now') - julianday(data_solicitacao)) * 24.0, 2) AS aging_horas_sql,
        ROUND((julianday('now') - julianday(data_envio_aprovacao)) * 24.0, 2) AS aging_admin_horas_sql
      FROM esclarecimentos
    `);
    const durationMap = new Map();
    for (const row of sqlDurations) {
      durationMap.set(Number(row.id), {
        tempoRespostaHorasSql: row.tempo_resposta_horas_sql !== null ? Math.max(0, Number(row.tempo_resposta_horas_sql)) : null,
        tempoCicloHorasSql: row.tempo_ciclo_horas_sql !== null ? Math.max(0, Number(row.tempo_ciclo_horas_sql)) : null,
        agingHorasSql: row.aging_horas_sql !== null ? Math.max(0, Number(row.aging_horas_sql)) : 0,
        agingAdminHorasSql: row.aging_admin_horas_sql !== null ? Math.max(0, Number(row.aging_admin_horas_sql)) : null
      });
    }

    const list = await prisma.esclarecimento.findMany({
      where,
      include: {
        cobrancas: {
          orderBy: { enviado_em: 'desc' }
        }
      },
      orderBy: { data_solicitacao: 'desc' }
    });

    const entityCache = new Map();
    const registros = [];
    const buscaLower = (busca || '').trim().toLowerCase();
    const parsedSetorId = setorId ? parseInt(setorId, 10) : null;

    for (const esc of list) {
      const cacheKey = `${esc.entidade_tipo}:${esc.entidade_id}`;
      let entityInfo = entityCache.get(cacheKey);
      if (entityInfo === undefined) {
        entityInfo = await getEntityInfo(esc.entidade_tipo, esc.entidade_id, sectorMap);
        entityCache.set(cacheKey, entityInfo);
      }
      if (!entityInfo) continue;

      if (req.user.perfil === 'GESTOR' && !userCanAccessEntity(req.user, entityInfo)) {
        continue;
      }

      if (parsedSetorId && entityInfo.setorId !== parsedSetorId) {
        continue;
      }

      const formatted = formatEsclarecimento(esc, entityInfo);
      const sqlDur = durationMap.get(esc.id);
      if (sqlDur) {
        if (formatted.tempo_resposta_horas === null && sqlDur.tempoRespostaHorasSql !== null) {
          formatted.tempo_resposta_horas = sqlDur.tempoRespostaHorasSql;
        }
        if (formatted.tempo_ciclo_total_horas === null && sqlDur.tempoCicloHorasSql !== null) {
          formatted.tempo_ciclo_total_horas = sqlDur.tempoCicloHorasSql;
        }
        formatted.aging_horas = formatted.status === 'aberto' ? sqlDur.agingHorasSql : null;
        if (formatted.status === 'aguardando_aprovacao' && formatted.aging_aguardando_admin_horas === null) {
          formatted.aging_aguardando_admin_horas = sqlDur.agingAdminHorasSql;
        }
      } else {
        formatted.aging_horas = formatted.status === 'aberto'
          ? Number(((Date.now() - new Date(esc.data_solicitacao).getTime()) / (1000 * 60 * 60)).toFixed(2))
          : null;
      }

      if (buscaLower) {
        const hay = [
          formatted.entidade_nome,
          formatted.setor_nome,
          formatted.solicitado_por,
          formatted.respondido_por,
          formatted.aprovado_por,
          formatted.descricao_solicitacao,
          formatted.entidade_modulo_label
        ].filter(Boolean).join(' ').toLowerCase();
        if (!hay.includes(buscaLower)) continue;
      }

      registros.push(formatted);
    }

    // Cálculo de KPIs gerenciais completos (incluindo trâmite de aprovação/reprovação)
    const totalPeriodo = registros.length;
    const abertas = registros.filter(r => r.status === 'aberto');
    const aguardandoAprovacao = registros.filter(r => r.status === 'aguardando_aprovacao');
    const aprovadas = registros.filter(r => isStatusConcluido(r.status));
    const aprovadasPrimeiraTentativa = aprovadas.filter(r => (r.total_reprovacoes || 0) === 0);
    const aprovadasComReprovacao = aprovadas.filter(r => (r.total_reprovacoes || 0) > 0);

    const totalReprovacoes = registros.reduce((acc, r) => acc + (r.total_reprovacoes || 0), 0);
    const comReprovacao = registros.filter(r => (r.total_reprovacoes || 0) > 0).length;
    const taxaAprovacaoPrimeiraTentativa = aprovadas.length > 0
      ? Number(((aprovadasPrimeiraTentativa.length / aprovadas.length) * 100).toFixed(1))
      : null;
    const mediaRodadas = totalPeriodo > 0
      ? Number((registros.reduce((acc, r) => acc + (r.total_rodadas || 1), 0) / totalPeriodo).toFixed(2))
      : 0;

    const distribuicaoPorModulo = {
      contrato: registros.filter(r => r.entidade_tipo === 'contrato').length,
      itt: registros.filter(r => r.entidade_tipo === 'itt').length,
      cnd_documento: registros.filter(r => r.entidade_tipo === 'cnd_documento').length
    };

    const distribuicaoPorSituacao = {
      aberto: abertas.length,
      aguardando_aprovacao: aguardandoAprovacao.length,
      aprovado_primeira: aprovadasPrimeiraTentativa.length,
      aprovado_com_reprovacao: aprovadasComReprovacao.length
    };

    const temposResposta = registros
      .filter(r => r.tempo_resposta_horas !== null && r.tempo_resposta_horas >= 0)
      .map(r => r.tempo_resposta_horas);

    const tempoMedioRespostaHoras = temposResposta.length > 0
      ? Number((temposResposta.reduce((a, b) => a + b, 0) / temposResposta.length).toFixed(2))
      : null;
    const menorTempoRespostaHoras = temposResposta.length > 0
      ? Number(Math.min(...temposResposta).toFixed(2))
      : null;
    const maiorTempoRespostaHoras = temposResposta.length > 0
      ? Number(Math.max(...temposResposta).toFixed(2))
      : null;

    const temposCiclo = registros
      .filter(r => r.tempo_ciclo_total_horas !== null && r.tempo_ciclo_total_horas >= 0)
      .map(r => r.tempo_ciclo_total_horas);
    const tempoMedioCicloTotalHoras = temposCiclo.length > 0
      ? Number((temposCiclo.reduce((a, b) => a + b, 0) / temposCiclo.length).toFixed(2))
      : null;
    const menorTempoCicloTotalHoras = temposCiclo.length > 0
      ? Number(Math.min(...temposCiclo).toFixed(2))
      : null;
    const maiorTempoCicloTotalHoras = temposCiclo.length > 0
      ? Number(Math.max(...temposCiclo).toFixed(2))
      : null;

    const temposAnaliseAdmin = registros
      .filter(r => (r.tempo_analise_admin_horas || 0) > 0 || isStatusConcluido(r.status) || (r.total_reprovacoes || 0) > 0)
      .map(r => r.tempo_analise_admin_horas || 0);
    const tempoMedioAnaliseAdminHoras = temposAnaliseAdmin.length > 0
      ? Number((temposAnaliseAdmin.reduce((a, b) => a + b, 0) / temposAnaliseAdmin.length).toFixed(2))
      : null;

    const agingsAbertos = abertas.map(r => r.aging_horas || 0);
    const agingMedioAbertosHoras = agingsAbertos.length > 0
      ? Number((agingsAbertos.reduce((a, b) => a + b, 0) / agingsAbertos.length).toFixed(2))
      : 0;
    const maiorAgingAbertoHoras = agingsAbertos.length > 0
      ? Number(Math.max(...agingsAbertos).toFixed(2))
      : 0;

    const agingsAdmin = aguardandoAprovacao.map(r => r.aging_aguardando_admin_horas || 0);
    const agingMedioAguardandoAdminHoras = agingsAdmin.length > 0
      ? Number((agingsAdmin.reduce((a, b) => a + b, 0) / agingsAdmin.length).toFixed(2))
      : 0;

    const totalCobrancasEnviadas = registros.reduce((acc, r) => acc + (r.total_cobrancas_enviadas || 0), 0);
    const mediaCobrancasPorSolicitacao = totalPeriodo > 0
      ? Number((totalCobrancasEnviadas / totalPeriodo).toFixed(2))
      : 0;

    const itensMaisDiasCobranca = [...registros]
      .sort((a, b) => {
        if (b.dias_em_aberto !== a.dias_em_aberto) return b.dias_em_aberto - a.dias_em_aberto;
        if ((b.total_reprovacoes || 0) !== (a.total_reprovacoes || 0)) return (b.total_reprovacoes || 0) - (a.total_reprovacoes || 0);
        return (b.total_cobrancas_enviadas || 0) - (a.total_cobrancas_enviadas || 0);
      })
      .slice(0, 8)
      .map(r => ({
        id: r.id,
        entidade_tipo: r.entidade_tipo,
        entidade_modulo_label: r.entidade_modulo_label,
        entidade_nome: r.entidade_nome,
        setor_nome: r.setor_nome,
        dias_em_aberto: r.dias_em_aberto,
        total_cobrancas_enviadas: r.total_cobrancas_enviadas,
        total_reprovacoes: r.total_reprovacoes || 0,
        total_rodadas: r.total_rodadas || 1,
        status: r.status
      }));

    res.json({
      kpis: {
        totalPeriodo,
        abertasAgora: abertas.length,
        aguardandoAprovacaoAgora: aguardandoAprovacao.length,
        encerradasPeriodo: aprovadas.length,
        aprovadasPeriodo: aprovadas.length,
        totalReprovacoes,
        comReprovacao,
        taxaAprovacaoPrimeiraTentativa,
        mediaRodadas,
        distribuicaoPorModulo,
        distribuicaoPorSituacao,
        tempoMedioRespostaHoras,
        menorTempoRespostaHoras,
        maiorTempoRespostaHoras,
        tempoMedioCicloTotalHoras,
        menorTempoCicloTotalHoras,
        maiorTempoCicloTotalHoras,
        tempoMedioAnaliseAdminHoras,
        agingMedioAbertosHoras,
        maiorAgingAbertoHoras,
        agingMedioAguardandoAdminHoras,
        totalCobrancasEnviadas,
        mediaCobrancasPorSolicitacao
      },
      itensMaisDiasCobranca,
      registros
    });
  } catch (err) {
    console.error('[Esclarecimento] Erro ao gerar relatório gerencial:', err);
    res.status(500).json({ error: 'Erro ao gerar relatório gerencial de esclarecimentos.' });
  }
});

// Histórico de esclarecimentos por entidade (Contrato, ITT ou CND/Documento)
router.get('/entidade/:tipo/:id', async (req, res) => {
  try {
    const tipo = normalizeEntidadeTipo(req.params.tipo);
    const entidadeId = parseInt(req.params.id, 10);
    if (!tipo || Number.isNaN(entidadeId)) {
      return res.status(400).json({ error: 'Tipo ou ID de entidade inválido.' });
    }

    const entityInfo = await getEntityInfo(tipo, entidadeId);
    if (!entityInfo) {
      return res.status(404).json({ error: 'Registro não encontrado.' });
    }

    if (!userCanAccessEntity(req.user, entityInfo)) {
      return res.status(403).json({ error: 'Sem permissão para acessar este registro.' });
    }

    const list = await prisma.esclarecimento.findMany({
      where: {
        entidade_tipo: tipo,
        entidade_id: entidadeId
      },
      include: {
        cobrancas: {
          orderBy: { enviado_em: 'desc' }
        }
      },
      orderBy: { data_solicitacao: 'desc' }
    });

    res.json({
      entidade: entityInfo,
      esclarecimentos: list.map(e => formatEsclarecimento(e, entityInfo))
    });
  } catch (err) {
    console.error('[Esclarecimento] Erro ao buscar histórico da entidade:', err);
    res.status(500).json({ error: 'Erro ao buscar histórico de esclarecimentos.' });
  }
});

// Detalhe de um esclarecimento específico pelo ID
router.get('/:id', async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    if (Number.isNaN(id)) {
      return res.status(400).json({ error: 'ID inválido.' });
    }

    const esc = await prisma.esclarecimento.findUnique({
      where: { id },
      include: {
        cobrancas: { orderBy: { enviado_em: 'desc' } }
      }
    });

    if (!esc) {
      return res.status(404).json({ error: 'Esclarecimento não encontrado.' });
    }

    const entityInfo = await getEntityInfo(esc.entidade_tipo, esc.entidade_id);
    if (!entityInfo) {
      return res.status(404).json({ error: 'Registro vinculado não encontrado.' });
    }

    if (!userCanAccessEntity(req.user, entityInfo)) {
      return res.status(403).json({ error: 'Sem permissão para visualizar este esclarecimento.' });
    }

    res.json(formatEsclarecimento(esc, entityInfo));
  } catch (err) {
    console.error('[Esclarecimento] Erro ao buscar esclarecimento:', err);
    res.status(500).json({ error: 'Erro ao buscar esclarecimento.' });
  }
});

// Admin abre um novo pedido de esclarecimento
router.post('/', requireRoles('ADMIN'), handleMulterUpload, async (req, res) => {
  try {
    const tipo = normalizeEntidadeTipo(req.body.entidade_tipo);
    const entidadeId = parseInt(req.body.entidade_id, 10);
    const descricao = (req.body.descricao_solicitacao || '').trim();

    if (!tipo || Number.isNaN(entidadeId)) {
      return res.status(400).json({ error: 'Tipo de módulo e ID do registro são obrigatórios.' });
    }
    if (!descricao) {
      return res.status(400).json({ error: 'A descrição do pedido de esclarecimento é obrigatória.' });
    }

    const entityInfo = await getEntityInfo(tipo, entidadeId);
    if (!entityInfo) {
      return res.status(404).json({ error: 'Registro não encontrado.' });
    }

    const existingActive = await prisma.esclarecimento.findFirst({
      where: {
        entidade_tipo: tipo,
        entidade_id: entidadeId,
        status: { in: ['aberto', 'aguardando_aprovacao'] }
      }
    });

    if (existingActive) {
      return res.status(409).json({
        error: 'Este registro já possui um pedido de esclarecimento em andamento.',
        esclarecimentoId: existingActive.id
      });
    }

    const uploadedFiles = mapUploadedFiles(req.files || []);
    const statusParaGuardar = entityInfo.status && entityInfo.status !== 'EM_ESCLARECIMENTO'
      ? entityInfo.status
      : (entityInfo.statusAnterior || 'VIGENTE');

    const now = new Date();
    const initialHistory = [
      {
        tipo: 'SOLICITACAO_INICIAL',
        rodada: 1,
        autor: `${req.user.nome} (${req.user.email})`,
        autorId: req.user.id,
        texto: descricao,
        anexos: uploadedFiles,
        data: now.toISOString()
      }
    ];

    const created = await prisma.$transaction(async (tx) => {
      if (tipo === 'contrato') {
        await tx.contrato.update({
          where: { id: entidadeId },
          data: { status_anterior: statusParaGuardar, status: 'EM_ESCLARECIMENTO' }
        });
      } else if (tipo === 'itt') {
        await tx.itt.update({
          where: { id: entidadeId },
          data: { status_anterior: statusParaGuardar, status: 'EM_ESCLARECIMENTO' }
        });
      } else if (tipo === 'cnd_documento') {
        await tx.documento.update({
          where: { id: entidadeId },
          data: { status_anterior: statusParaGuardar, status: 'EM_ESCLARECIMENTO' }
        });
      }

      return tx.esclarecimento.create({
        data: {
          entidade_tipo: tipo,
          entidade_id: entidadeId,
          status: 'aberto',
          descricao_solicitacao: descricao,
          anexos_solicitacao: JSON.stringify(uploadedFiles),
          solicitado_por_id: req.user.id,
          solicitado_por: `${req.user.nome} (${req.user.email})`,
          data_solicitacao: now,
          anexos_resposta: '[]',
          historico_interacoes: JSON.stringify(initialHistory),
          total_reprovacoes: 0,
          total_rodadas: 1,
          tempo_analise_admin_horas: 0,
          notificacao_aprovacao_lida: false
        }
      });
    });

    const origin = req.headers.origin || null;
    const emailResult = await enviarEmailCobrancaEsclarecimento(created, 'ABERTURA', origin);

    const refreshed = await prisma.esclarecimento.findUnique({
      where: { id: created.id },
      include: { cobrancas: { orderBy: { enviado_em: 'desc' } } }
    });
    const updatedEntityInfo = await getEntityInfo(tipo, entidadeId);

    res.status(201).json({
      esclarecimento: formatEsclarecimento(refreshed, updatedEntityInfo),
      emailEnviado: emailResult.success,
      emailAviso: emailResult.success ? null : emailResult.error
    });
  } catch (err) {
    console.error('[Esclarecimento] Erro ao criar esclarecimento:', err);
    res.status(500).json({ error: 'Erro ao abrir pedido de esclarecimento.' });
  }
});

// Admin pode reenviar cobrança manual de um esclarecimento em aberto
router.post('/:id/cobrar-manual', requireRoles('ADMIN'), async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const esc = await prisma.esclarecimento.findUnique({ where: { id } });
    if (!esc) {
      return res.status(404).json({ error: 'Esclarecimento não encontrado.' });
    }
    if (esc.status !== 'aberto') {
      return res.status(400).json({ error: 'Só é possível cobrar manualmente esclarecimentos com pendência aberta junto ao Gestor.' });
    }

    const origin = req.headers.origin || null;
    const emailResult = await enviarEmailCobrancaEsclarecimento(esc, 'COBRANCA_MANUAL', origin);

    if (emailResult.success) {
      return res.json({ message: 'E-mail de cobrança enviado com sucesso!', destinatarios: emailResult.destinatarios });
    }
    return res.status(500).json({ error: emailResult.error || 'Falha ao enviar e-mail de cobrança.' });
  } catch (err) {
    console.error('[Esclarecimento] Erro ao enviar cobrança manual:', err);
    res.status(500).json({ error: 'Erro ao enviar cobrança manual.' });
  }
});

// Gestor responde parcial (mantém aberto) ou envia resposta final para aprovação do Admin
router.post('/:id/responder', requireRoles('GESTOR', 'ADMIN'), handleMulterUpload, async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const resposta = (req.body.resposta_gestor || '').trim();
    const enviarParaAprovacao = req.body.encerrar === true || req.body.encerrar === 'true'
      || req.body.enviar_aprovacao === true || req.body.enviar_aprovacao === 'true';

    if (Number.isNaN(id)) {
      return res.status(400).json({ error: 'ID inválido.' });
    }
    if (!resposta) {
      return res.status(400).json({ error: 'O texto da resposta é obrigatório.' });
    }

    const esc = await prisma.esclarecimento.findUnique({ where: { id } });
    if (!esc) {
      return res.status(404).json({ error: 'Esclarecimento não encontrado.' });
    }
    if (esc.status !== 'aberto') {
      return res.status(400).json({
        error: esc.status === 'aguardando_aprovacao'
          ? 'Este esclarecimento já foi enviado e está aguardando aprovação do administrador.'
          : 'Este esclarecimento já foi aprovado/encerrado.'
      });
    }

    const entityInfo = await getEntityInfo(esc.entidade_tipo, esc.entidade_id);
    if (!entityInfo) {
      return res.status(404).json({ error: 'Registro vinculado não encontrado.' });
    }

    if (!userCanAccessEntity(req.user, entityInfo)) {
      return res.status(403).json({ error: 'Você não tem permissão para responder a este esclarecimento.' });
    }

    const newFiles = mapUploadedFiles(req.files || []);
    const existingRespFiles = safeParseJsonArray(esc.anexos_resposta);
    const mergedRespFiles = [...existingRespFiles, ...newFiles];

    const existingHistorico = safeParseJsonArray(esc.historico_interacoes);
    const now = new Date();
    const rodadaAtual = esc.total_rodadas || 1;

    existingHistorico.push({
      tipo: enviarParaAprovacao ? 'ENVIO_APROVACAO' : 'RESPOSTA_PARCIAL',
      rodada: rodadaAtual,
      autor: `${req.user.nome} (${req.user.email})`,
      autorId: req.user.id,
      texto: resposta,
      anexos: newFiles,
      data: now.toISOString()
    });

    const dataToUpdate = {
      resposta_gestor: resposta,
      anexos_resposta: JSON.stringify(mergedRespFiles),
      respondido_por_id: req.user.id,
      respondido_por: `${req.user.nome} (${req.user.email})`,
      data_resposta: now,
      historico_interacoes: JSON.stringify(existingHistorico)
    };

    if (enviarParaAprovacao) {
      dataToUpdate.status = 'aguardando_aprovacao';
      dataToUpdate.data_envio_aprovacao = now;
    }

    const updatedEsc = await prisma.esclarecimento.update({
      where: { id },
      data: dataToUpdate,
      include: { cobrancas: { orderBy: { enviado_em: 'desc' } } }
    });

    let notificacaoAdmin = null;
    if (enviarParaAprovacao) {
      const origin = req.headers.origin || null;
      notificacaoAdmin = await enviarEmailEnvioAprovacaoAdmin(updatedEsc, entityInfo, origin);
    }

    const updatedEntityInfo = await getEntityInfo(esc.entidade_tipo, esc.entidade_id);

    res.json({
      esclarecimento: formatEsclarecimento(updatedEsc, updatedEntityInfo),
      aguardandoAprovacao: enviarParaAprovacao,
      notificacaoAdminEnviada: notificacaoAdmin ? notificacaoAdmin.success : false
    });
  } catch (err) {
    console.error('[Esclarecimento] Erro ao responder esclarecimento:', err);
    res.status(500).json({ error: 'Erro ao salvar resposta do esclarecimento.' });
  }
});

// Admin avalia resposta do Gestor: APROVAR (encerra, restaura status e avisa gestor) ou REPROVAR (nova descrição + anexos, volta para pendência)
router.post('/:id/avaliar', requireRoles('ADMIN'), handleMulterUpload, async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const decisao = String(req.body.decisao || '').toLowerCase().trim();
    const observacao = (req.body.observacao_aprovacao || '').trim();
    const novaDescricao = (req.body.nova_descricao || '').trim();

    if (Number.isNaN(id)) {
      return res.status(400).json({ error: 'ID inválido.' });
    }
    if (decisao !== 'aprovar' && decisao !== 'reprovar') {
      return res.status(400).json({ error: 'Decisão inválida. Informe "aprovar" ou "reprovar".' });
    }

    const esc = await prisma.esclarecimento.findUnique({ where: { id } });
    if (!esc) {
      return res.status(404).json({ error: 'Esclarecimento não encontrado.' });
    }
    if (esc.status !== 'aguardando_aprovacao' && esc.status !== 'encerrado_pelo_gestor') {
      return res.status(400).json({ error: 'Este esclarecimento não está aguardando aprovação.' });
    }

    const entityInfo = await getEntityInfo(esc.entidade_tipo, esc.entidade_id);
    if (!entityInfo) {
      return res.status(404).json({ error: 'Registro vinculado não encontrado.' });
    }

    const now = new Date();
    const waitStart = esc.data_envio_aprovacao || esc.data_resposta || null;
    const roundAdminHours = waitStart
      ? Math.max(0, (now.getTime() - new Date(waitStart).getTime()) / (1000 * 60 * 60))
      : 0;
    const totalAdminHours = Number(((esc.tempo_analise_admin_horas || 0) + roundAdminHours).toFixed(2));
    const existingHistorico = safeParseJsonArray(esc.historico_interacoes);
    const origin = req.headers.origin || null;

    if (decisao === 'aprovar') {
      const restoredStatus = computeLiveStatusForRestore(entityInfo);

      existingHistorico.push({
        tipo: 'APROVACAO',
        rodada: esc.total_rodadas || 1,
        autor: `${req.user.nome} (${req.user.email})`,
        autorId: req.user.id,
        texto: observacao || 'Esclarecimento aprovado e encerrado pelo administrador.',
        anexos: [],
        data: now.toISOString()
      });

      const updatedEsc = await prisma.$transaction(async (tx) => {
        if (esc.entidade_tipo === 'contrato') {
          await tx.contrato.update({
            where: { id: esc.entidade_id },
            data: { status: restoredStatus, status_anterior: null }
          });
        } else if (esc.entidade_tipo === 'itt') {
          await tx.itt.update({
            where: { id: esc.entidade_id },
            data: { status: restoredStatus, status_anterior: null }
          });
        } else if (esc.entidade_tipo === 'cnd_documento') {
          await tx.documento.update({
            where: { id: esc.entidade_id },
            data: { status: restoredStatus, status_anterior: null }
          });
        }

        return tx.esclarecimento.update({
          where: { id },
          data: {
            status: 'aprovado',
            aceito_encerrado: true,
            data_encerramento: now,
            data_aprovacao: now,
            aprovado_por_id: req.user.id,
            aprovado_por: `${req.user.nome} (${req.user.email})`,
            observacao_aprovacao: observacao || null,
            tempo_analise_admin_horas: totalAdminHours,
            notificacao_aprovacao_lida: false,
            historico_interacoes: JSON.stringify(existingHistorico)
          },
          include: { cobrancas: { orderBy: { enviado_em: 'desc' } } }
        });
      });

      const emailResult = await enviarEmailAprovacaoEsclarecimento(updatedEsc, entityInfo, origin);
      const updatedEntityInfo = await getEntityInfo(esc.entidade_tipo, esc.entidade_id);

      return res.json({
        decisao: 'aprovar',
        statusRestaurado: restoredStatus,
        emailEnviado: emailResult.success,
        emailAviso: emailResult.success ? null : emailResult.error,
        esclarecimento: formatEsclarecimento(updatedEsc, updatedEntityInfo)
      });
    }

    // decisao === 'reprovar'
    if (!novaDescricao) {
      return res.status(400).json({ error: 'Ao reprovar, informe a nova descrição detalhada do pedido de esclarecimento.' });
    }

    const newFiles = mapUploadedFiles(req.files || []);
    const existingSolicFiles = safeParseJsonArray(esc.anexos_solicitacao);
    const mergedSolicFiles = [...existingSolicFiles, ...newFiles];
    const novaRodada = (esc.total_rodadas || 1) + 1;

    existingHistorico.push({
      tipo: 'REPROVACAO',
      rodada: novaRodada,
      autor: `${req.user.nome} (${req.user.email})`,
      autorId: req.user.id,
      texto: novaDescricao,
      anexos: newFiles,
      data: now.toISOString()
    });

    const updatedEsc = await prisma.$transaction(async (tx) => {
      // Garante que a entidade permanece em EM_ESCLARECIMENTO
      if (esc.entidade_tipo === 'contrato') {
        await tx.contrato.update({
          where: { id: esc.entidade_id },
          data: { status: 'EM_ESCLARECIMENTO' }
        });
      } else if (esc.entidade_tipo === 'itt') {
        await tx.itt.update({
          where: { id: esc.entidade_id },
          data: { status: 'EM_ESCLARECIMENTO' }
        });
      } else if (esc.entidade_tipo === 'cnd_documento') {
        await tx.documento.update({
          where: { id: esc.entidade_id },
          data: { status: 'EM_ESCLARECIMENTO' }
        });
      }

      return tx.esclarecimento.update({
        where: { id },
        data: {
          status: 'aberto',
          aceito_encerrado: false,
          data_encerramento: null,
          data_envio_aprovacao: null,
          descricao_solicitacao: novaDescricao,
          anexos_solicitacao: JSON.stringify(mergedSolicFiles),
          total_reprovacoes: { increment: 1 },
          total_rodadas: novaRodada,
          data_ultima_reprovacao: now,
          tempo_analise_admin_horas: totalAdminHours,
          historico_interacoes: JSON.stringify(existingHistorico)
        },
        include: { cobrancas: { orderBy: { enviado_em: 'desc' } } }
      });
    });

    const emailResult = await enviarEmailReprovacaoEsclarecimento(updatedEsc, entityInfo, novaDescricao, newFiles, origin);

    const refreshed = await prisma.esclarecimento.findUnique({
      where: { id },
      include: { cobrancas: { orderBy: { enviado_em: 'desc' } } }
    });
    const updatedEntityInfo = await getEntityInfo(esc.entidade_tipo, esc.entidade_id);

    return res.json({
      decisao: 'reprovar',
      novaRodada,
      emailEnviado: emailResult.success,
      emailAviso: emailResult.success ? null : emailResult.error,
      esclarecimento: formatEsclarecimento(refreshed, updatedEntityInfo)
    });
  } catch (err) {
    console.error('[Esclarecimento] Erro ao avaliar esclarecimento:', err);
    res.status(500).json({ error: 'Erro ao avaliar esclarecimento.' });
  }
});

module.exports = router;
