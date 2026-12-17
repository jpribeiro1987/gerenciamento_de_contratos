const express = require('express');
const ExcelJS = require('exceljs');
const prisma = require('../prisma');
const { authenticateToken } = require('../middleware/auth');
const { userHasAdminModule, userCanAccessOficios } = require('../constants/modules');
const { ensureInitialEmailsSnapshot, resolveEmailsCobranca } = require('../services/cobrancaHelper');
const { logAudit } = require('../services/auditService');
const {
  getOficioConfig,
  buildOficiosBaseWhere,
  matchesSearchQuery,
  maskOficioForUser
} = require('../services/oficioService');

const router = express.Router();
router.use(authenticateToken);

function fmtDate(d) {
  if (!d) return '';
  const dt = new Date(d);
  if (Number.isNaN(dt.getTime())) return '';
  return dt.toLocaleDateString('pt-BR', { timeZone: 'UTC' });
}

function fmtDateTime(d) {
  if (!d) return '';
  const dt = new Date(d);
  if (Number.isNaN(dt.getTime())) return '';
  return dt.toLocaleString('pt-BR');
}

function computeDynamicStatus(item, inactiveStatuses) {
  if (inactiveStatuses.includes(item.status) || !item.data_vigencia_fim) return item.status;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const diffDays = Math.ceil((new Date(item.data_vigencia_fim).getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
  if (diffDays < 0) return 'VENCIDO';
  if (diffDays <= (item.dias_alerta || 30)) return 'A_VENCER';
  return 'VIGENTE';
}

function styleHeaderRow(sheet) {
  const header = sheet.getRow(1);
  header.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  header.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
  header.alignment = { vertical: 'middle', horizontal: 'left' };
  header.height = 24;
  sheet.views = [{ state: 'frozen', ySplit: 1 }];
}

// GET /api/export/:modulo (.xlsx formatado com exceljs)
router.get('/:modulo', async (req, res) => {
  try {
    const modulo = String(req.params.modulo || '').toLowerCase();
    const { setorId, status, search, tipo } = req.query;

    const EXPORT_MODULE_ACCESS = {
      contratos: ['relatorios', 'contratos'],
      itts: ['relatorios', 'itts'],
      documentos: ['relatorios', 'documentos'],
      esclarecimentos: ['relatorios', 'esclarecimentos'],
      revisoes: ['relatorios', 'revisao_contratual'],
      'revisoes-sla': ['relatorios', 'revisao_contratual'],
      oficios: ['relatorios', 'oficios']
    };
    if (modulo === 'oficios') {
      if (!userCanAccessOficios(req.user)) {
        return res.status(403).json({ error: 'Seu usuário não possui permissão para exportar o módulo de Ofícios.' });
      }
    } else {
      const requiredMods = EXPORT_MODULE_ACCESS[modulo];
      if (requiredMods && !userHasAdminModule(req.user, ...requiredMods)) {
        return res.status(403).json({ error: 'Seu usuário não possui permissão para exportar este módulo.' });
      }
    }

    const workbook = new ExcelJS.Workbook();
    workbook.creator = 'Sistema de Gestão de Contratos e Documentos';
    workbook.created = new Date();

    const sectorMap = await ensureInitialEmailsSnapshot();
    const isGestor = req.user.perfil === 'GESTOR';
    const userSetores = req.user.setores || [];

    const buildSectorWhere = () => {
      if (isGestor) return { setorId: { in: userSetores } };
      if (setorId && setorId !== 'TODOS') return { setorId: parseInt(setorId, 10) };
      return {};
    };

    const stamp = new Date().toISOString().split('T')[0];
    let filename = `relatorio_${modulo}_${stamp}.xlsx`;

    if (modulo === 'contratos') {
      const sheet = workbook.addWorksheet('Contratos');
      sheet.columns = [
        { header: 'ID', key: 'id', width: 8 },
        { header: 'Empresa / Fornecedor', key: 'empresa', width: 34 },
        { header: 'Setor', key: 'setor', width: 22 },
        { header: 'Status', key: 'status', width: 18 },
        { header: 'Valor (R$)', key: 'valor', width: 16 },
        { header: 'Unidade / Periodicidade', key: 'unidade', width: 20 },
        { header: 'Contratação', key: 'contratacao', width: 14 },
        { header: 'Vigência Fim', key: 'vigencia', width: 14 },
        { header: 'Renovação Auto', key: 'renovacao', width: 16 },
        { header: 'Índice Reajuste', key: 'indice', width: 16 },
        { header: 'Próx. Reajuste', key: 'reajuste', width: 15 },
        { header: 'E-mails Cobrança', key: 'emails', width: 32 },
        { header: 'Observações', key: 'observacao', width: 40 }
      ];
      styleHeaderRow(sheet);

      const rows = await prisma.contrato.findMany({
        where: buildSectorWhere(),
        include: { setor: true },
        orderBy: { data_vigencia_fim: 'asc' }
      });

      let list = rows.map(c => ({
        ...c,
        status: computeDynamicStatus(c, ['ENCERRADO', 'RENOVADO', 'EM_ANALISE', 'EM_ESCLARECIMENTO']),
        emails_cobranca: resolveEmailsCobranca(c, sectorMap)
      }));

      if (status && status !== 'TODOS') list = list.filter(c => c.status === status);
      if (search && String(search).trim()) {
        const q = String(search).trim().toLowerCase();
        list = list.filter(c => (c.empresa || '').toLowerCase().includes(q) || (c.setor?.nome || '').toLowerCase().includes(q));
      }

      for (const c of list) {
        sheet.addRow({
          id: c.id,
          empresa: c.empresa,
          setor: c.setor?.nome || '-',
          status: c.status,
          valor: c.valor !== null && c.valor !== undefined ? Number(c.valor) : '',
          unidade: c.unidade_medida || '',
          contratacao: fmtDate(c.data_contratacao),
          vigencia: fmtDate(c.data_vigencia_fim),
          renovacao: c.renovacao_automatica ? 'Sim' : 'Não',
          indice: c.indice_reajuste || '',
          reajuste: fmtDate(c.data_proximo_reajuste),
          emails: c.emails_cobranca || '',
          observacao: c.observacao || ''
        });
      }
      sheet.getColumn('valor').numFmt = '#,##0.00';
    } else if (modulo === 'itts') {
      const sheet = workbook.addWorksheet('Instruções ITT');
      sheet.columns = [
        { header: 'ID', key: 'id', width: 8 },
        { header: 'Título / Código ITT', key: 'titulo', width: 38 },
        { header: 'Setor', key: 'setor', width: 22 },
        { header: 'Status', key: 'status', width: 18 },
        { header: 'Emissão', key: 'emissao', width: 14 },
        { header: 'Próxima Revisão / Fim', key: 'vigencia', width: 20 },
        { header: 'E-mails Cobrança', key: 'emails', width: 32 },
        { header: 'Observações', key: 'observacao', width: 40 }
      ];
      styleHeaderRow(sheet);

      const rows = await prisma.itt.findMany({
        where: buildSectorWhere(),
        include: { setor: true },
        orderBy: { data_vigencia_fim: 'asc' }
      });

      let list = rows.map(i => ({
        ...i,
        status: computeDynamicStatus(i, ['CANCELADO', 'REVISADO', 'EM_ANALISE', 'EM_ESCLARECIMENTO']),
        emails_cobranca: resolveEmailsCobranca(i, sectorMap)
      }));

      if (status && status !== 'TODOS') list = list.filter(i => i.status === status);
      if (search && String(search).trim()) {
        const q = String(search).trim().toLowerCase();
        list = list.filter(i => (i.titulo || '').toLowerCase().includes(q) || (i.setor?.nome || '').toLowerCase().includes(q));
      }

      for (const i of list) {
        sheet.addRow({
          id: i.id,
          titulo: i.titulo,
          setor: i.setor?.nome || '-',
          status: i.status,
          emissao: fmtDate(i.data_emissao),
          vigencia: fmtDate(i.data_vigencia_fim),
          emails: i.emails_cobranca || '',
          observacao: i.observacao || ''
        });
      }
    } else if (modulo === 'documentos') {
      const sheet = workbook.addWorksheet('CND e Documentos');
      sheet.columns = [
        { header: 'ID', key: 'id', width: 8 },
        { header: 'Tipo', key: 'tipo', width: 16 },
        { header: 'Título / Documento', key: 'titulo', width: 34 },
        { header: 'Órgão Emissor', key: 'orgao', width: 24 },
        { header: 'Setor', key: 'setor', width: 22 },
        { header: 'Status', key: 'status', width: 18 },
        { header: 'Emissão', key: 'emissao', width: 14 },
        { header: 'Validade', key: 'vigencia', width: 14 },
        { header: 'E-mails Cobrança', key: 'emails', width: 32 },
        { header: 'Observações', key: 'observacao', width: 40 }
      ];
      styleHeaderRow(sheet);

      const rows = await prisma.documento.findMany({
        where: buildSectorWhere(),
        include: { setor: true },
        orderBy: { data_vigencia_fim: 'asc' }
      });

      let list = rows.map(d => ({
        ...d,
        status: computeDynamicStatus(d, ['CANCELADO', 'RENOVADO', 'EM_ANALISE', 'EM_ESCLARECIMENTO']),
        emails_cobranca: resolveEmailsCobranca(d, sectorMap)
      }));

      if (status && status !== 'TODOS') list = list.filter(d => d.status === status);
      if (tipo && tipo !== 'TODOS') list = list.filter(d => d.tipo === tipo);
      if (search && String(search).trim()) {
        const q = String(search).trim().toLowerCase();
        list = list.filter(d =>
          (d.titulo || '').toLowerCase().includes(q) ||
          (d.orgao_emissor || '').toLowerCase().includes(q) ||
          (d.setor?.nome || '').toLowerCase().includes(q)
        );
      }

      for (const d of list) {
        sheet.addRow({
          id: d.id,
          tipo: d.tipo,
          titulo: d.titulo,
          orgao: d.orgao_emissor || '',
          setor: d.setor?.nome || '-',
          status: d.status,
          emissao: fmtDate(d.data_emissao),
          vigencia: fmtDate(d.data_vigencia_fim),
          emails: d.emails_cobranca || '',
          observacao: d.observacao || ''
        });
      }
    } else if (modulo === 'auditoria') {
      if (req.user.perfil !== 'ADMIN') {
        return res.status(403).json({ error: 'Somente administradores podem exportar logs de auditoria.' });
      }
      const sheet = workbook.addWorksheet('Trilha de Auditoria');
      sheet.columns = [
        { header: 'ID', key: 'id', width: 8 },
        { header: 'Data / Hora', key: 'data', width: 20 },
        { header: 'Usuário', key: 'usuario', width: 24 },
        { header: 'E-mail', key: 'email', width: 26 },
        { header: 'Ação', key: 'acao', width: 16 },
        { header: 'Entidade', key: 'entidade', width: 20 },
        { header: 'ID Registro', key: 'entidadeId', width: 14 },
        { header: 'Resumo', key: 'resumo', width: 52 },
        { header: 'IP', key: 'ip', width: 18 }
      ];
      styleHeaderRow(sheet);

      const logs = await prisma.auditLog.findMany({
        orderBy: { criado_em: 'desc' },
        take: 2000
      });

      for (const l of logs) {
        sheet.addRow({
          id: l.id,
          data: fmtDateTime(l.criado_em),
          usuario: l.usuario_nome,
          email: l.usuario_email || '',
          acao: l.acao,
          entidade: l.entidade,
          entidadeId: l.entidade_id || '',
          resumo: l.resumo,
          ip: l.ip || ''
        });
      }
    } else if (modulo === 'revisoes') {
      const sheet = workbook.addWorksheet('Elaboração e Revisão');
      sheet.columns = [
        { header: 'Processo', key: 'numero', width: 18 },
        { header: 'Tipo', key: 'tipo', width: 15 },
        { header: 'Prioridade', key: 'prioridade', width: 13 },
        { header: 'Contraparte', key: 'contraparte', width: 32 },
        { header: 'Objeto Resumido', key: 'objeto', width: 42 },
        { header: 'Status', key: 'status', width: 22 },
        { header: 'Valor Estimado (R$)', key: 'valor', width: 18 },
        { header: 'Abertura', key: 'abertura', width: 14 },
        { header: 'Prazo Limite', key: 'prazo', width: 14 },
        { header: 'Minuta', key: 'minuta', width: 10 },
        { header: 'Parecer Técnica', key: 'tec', width: 22 },
        { header: 'Parecer Financeiro', key: 'fin', width: 22 },
        { header: 'Jurídico Terceirizado', key: 'jur', width: 26 },
        { header: 'SLA Jurídico (h)', key: 'jurSla', width: 16 },
        { header: 'Status Assinatura', key: 'assinatura', width: 22 },
        { header: 'Responsável Contratos', key: 'resp', width: 28 }
      ];
      styleHeaderRow(sheet);

      const all = await prisma.revisaoContratual.findMany({ include: { etapas: true }, orderBy: { data_abertura: 'desc' } });
      let list = all.filter(r => {
        if (!isGestor) return true;
        if (r.solicitado_por_id === req.user.id) return true;
        if (userSetores.includes(r.setor_tecnico_id) || userSetores.includes(r.setor_financeiro_id)) return true;
        return (r.etapas || []).some(e => e.codigo_etapa !== 'JURIDICO' && userSetores.includes(e.setorId));
      });
      if (status && status !== 'TODOS') list = list.filter(r => r.status === status);
      if (tipo && tipo !== 'TODOS') list = list.filter(r => (r.tipo_processo || 'ELABORACAO') === tipo);
      if (search && String(search).trim()) {
        const q = String(search).trim().toLowerCase();
        list = list.filter(r =>
          (r.numero_processo || '').toLowerCase().includes(q) ||
          (r.contraparte || '').toLowerCase().includes(q) ||
          (r.objeto_resumido || '').toLowerCase().includes(q)
        );
      }

      for (const r of list) {
        const etTec = (r.etapas || []).find(e => e.codigo_etapa === 'TECNICA');
        const etFin = (r.etapas || []).find(e => e.codigo_etapa === 'FINANCEIRO');
        sheet.addRow({
          numero: r.numero_processo,
          tipo: r.tipo_processo === 'REVISAO' ? 'Revisão' : 'Elaboração',
          prioridade: r.prioridade || 'NORMAL',
          contraparte: r.contraparte,
          objeto: r.objeto_resumido,
          status: r.status,
          valor: r.valor_estimado ?? '',
          abertura: fmtDate(r.data_abertura),
          prazo: fmtDate(r.prazo_limite),
          minuta: `v${r.versao_minuta_atual || 1}`,
          tec: etTec?.setorId ? `${etTec.setor_nome || ''}: ${etTec.status_parecer}` : 'Não atribuído',
          fin: etFin?.setorId ? `${etFin.setor_nome || ''}: ${etFin.status_parecer}` : 'Não atribuído',
          jur: r.aprovado_juridico
            ? `Aprovado (${r.advogado_aprovador || '-'})`
            : (r.juridico_enviado_em ? `Enviado em ${fmtDate(r.juridico_enviado_em)}` : 'Pendente'),
          jurSla: r.juridico_tempo_horas ?? '',
          assinatura: r.status_assinatura || 'NAO_INICIADA',
          resp: r.responsavel_contratos || ''
        });
      }
      sheet.getColumn('valor').numFmt = '#,##0.00';
    } else if (modulo === 'revisoes-sla') {
      const sheet = workbook.addWorksheet('SLA por Área');
      sheet.columns = [
        { header: 'Área / Etapa', key: 'area', width: 32 },
        { header: 'Total Atribuídos', key: 'total', width: 18 },
        { header: 'Pendentes', key: 'pendentes', width: 14 },
        { header: 'Aprovados', key: 'aprovados', width: 14 },
        { header: 'Com Ressalvas', key: 'ressalvas', width: 16 },
        { header: 'Reprovados', key: 'reprovados', width: 14 },
        { header: 'Reprovações (Histórico)', key: 'histReprov', width: 22 },
        { header: 'Tempo Médio (horas)', key: 'tempoMedio', width: 20 }
      ];
      styleHeaderRow(sheet);

      const all = await prisma.revisaoContratual.findMany({ include: { etapas: true } });
      const visible = all.filter(r => {
        if (!isGestor) return true;
        if (r.solicitado_por_id === req.user.id) return true;
        return userSetores.includes(r.setor_tecnico_id) || userSetores.includes(r.setor_financeiro_id);
      });

      for (const [codigo, label] of [['TECNICA', 'Área Técnica / Solicitante'], ['FINANCEIRO', 'Financeiro / Compras']]) {
        const etapas = visible.flatMap(r => (r.etapas || []).filter(e => e.codigo_etapa === codigo && e.setorId));
        const resp = etapas.filter(e => e.tempo_analise_horas !== null && e.tempo_analise_horas !== undefined);
        const avg = resp.length > 0 ? Number((resp.reduce((a, b) => a + b.tempo_analise_horas, 0) / resp.length).toFixed(2)) : 0;
        sheet.addRow({
          area: label,
          total: etapas.length,
          pendentes: etapas.filter(e => e.status_parecer === 'PENDENTE').length,
          aprovados: etapas.filter(e => e.status_parecer === 'APROVADO').length,
          ressalvas: etapas.filter(e => e.status_parecer === 'APROVADO_COM_RESSALVAS').length,
          reprovados: etapas.filter(e => e.status_parecer === 'REPROVADO').length,
          histReprov: etapas.reduce((a, b) => a + (b.total_reprovacoes || 0), 0),
          tempoMedio: avg
        });
      }

      const envJur = visible.filter(r => r.juridico_enviado_em || r.aprovado_juridico);
      const tJur = visible.filter(r => r.juridico_tempo_horas !== null && r.juridico_tempo_horas !== undefined).map(r => r.juridico_tempo_horas);
      sheet.addRow({
        area: 'Jurídico Terceirizado (E-mail)',
        total: envJur.length,
        pendentes: envJur.filter(r => !r.aprovado_juridico).length,
        aprovados: envJur.filter(r => r.aprovado_juridico).length,
        ressalvas: 0,
        reprovados: 0,
        histReprov: 0,
        tempoMedio: tJur.length > 0 ? Number((tJur.reduce((a, b) => a + b, 0) / tJur.length).toFixed(2)) : 0
      });
    } else if (modulo === 'oficios') {
      const { ano, q, somenteMeus, tipoSigilo, dataInicio, dataFim } = req.query;
      const searchTerm = String(q || search || '').trim();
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

      const sheet = workbook.addWorksheet('Ofícios');
      sheet.columns = [
        { header: 'Número', key: 'numero', width: 18 },
        { header: 'Data Emissão', key: 'dataEmissao', width: 14 },
        { header: 'Setor', key: 'setor', width: 22 },
        { header: 'Destinatário', key: 'destinatario', width: 32 },
        { header: 'Descrição', key: 'descricao', width: 44 },
        { header: 'Status', key: 'status', width: 14 },
        { header: 'Sigilo', key: 'sigilo', width: 16 },
        { header: 'Emissor', key: 'emissor', width: 24 },
        { header: 'Data Envio', key: 'dataEnvio', width: 14 },
        { header: 'Protocolo Externo', key: 'protocoloExterno', width: 22 },
        { header: 'Motivo Cancelamento', key: 'motivoCancelamento', width: 34 }
      ];
      styleHeaderRow(sheet);

      const rawRows = await prisma.oficio.findMany({
        where,
        include: {
          setor: { select: { id: true, nome: true } },
          criadoPor: { select: { id: true, nome: true, email: true } },
          canceladoPor: { select: { id: true, nome: true, email: true } }
        },
        orderBy: [{ ano: 'desc' }, { numero: 'desc' }]
      });

      const filtered = searchTerm
        ? rawRows.filter(item => matchesSearchQuery(item, searchTerm, req.user))
        : rawRows;

      for (const raw of filtered) {
        const masked = maskOficioForUser(raw, req.user, config);
        sheet.addRow({
          numero: masked.numeroFormatado,
          dataEmissao: fmtDate(masked.dataEmissao),
          setor: masked.setor?.nome || '-',
          destinatario: masked.destinatario,
          descricao: masked.descricao,
          status: masked.status,
          sigilo: masked.anonimizado ? 'Anonimizado' : 'Comum',
          emissor: masked.criadoPor?.nome || '-',
          dataEnvio: fmtDate(masked.dataEnvio),
          protocoloExterno: masked.protocoloExterno || '',
          motivoCancelamento: masked.motivoCancelamento || ''
        });
      }
    } else {
      return res.status(400).json({ error: 'Módulo inválido para exportação. Use: contratos, itts, documentos, auditoria, revisoes, revisoes-sla ou oficios.' });
    }

    await logAudit({
      req,
      acao: 'EXPORT',
      entidade: modulo.toUpperCase(),
      resumo: `Planilha Excel (.xlsx) exportada do módulo ${modulo}`
    });

    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);

    await workbook.xlsx.write(res);
    res.end();
  } catch (err) {
    console.error('[Export] Erro ao gerar Excel:', err);
    if (!res.headersSent) {
      res.status(500).json({ error: 'Erro ao gerar planilha Excel.' });
    }
  }
});

module.exports = router;
