const prisma = require('../prisma');
const { sendEmail, getAppBaseUrl } = require('./emailService');
const { ensureInitialEmailsSnapshot, resolveEmailsCobranca } = require('./cobrancaHelper');

const MODULO_LABELS = {
  contrato: 'Contrato',
  itt: 'Instrução Técnica (ITT)',
  cnd_documento: 'CND & Documento'
};

function normalizeEntidadeTipo(tipo) {
  if (!tipo) return null;
  const t = String(tipo).toLowerCase().trim();
  if (t === 'contrato' || t === 'contratos') return 'contrato';
  if (t === 'itt' || t === 'itts') return 'itt';
  if (t === 'cnd_documento' || t === 'documento' || t === 'documentos' || t === 'cnd') return 'cnd_documento';
  return null;
}

function safeParseJsonArray(str) {
  if (!str) return [];
  if (Array.isArray(str)) return str;
  try {
    const parsed = JSON.parse(str);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function escapeHtml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

async function getEntityInfo(entidadeTipo, entidadeId, existingSectorMap = null) {
  const tipo = normalizeEntidadeTipo(entidadeTipo);
  const id = parseInt(entidadeId, 10);
  if (!tipo || Number.isNaN(id)) return null;

  const sectorMap = existingSectorMap || await ensureInitialEmailsSnapshot();

  if (tipo === 'contrato') {
    const item = await prisma.contrato.findUnique({
      where: { id },
      select: {
        id: true,
        empresa: true,
        setorId: true,
        status: true,
        status_anterior: true,
        emails_cobranca: true,
        data_vigencia_fim: true,
        dias_alerta: true,
        setor: { select: { id: true, nome: true, emails_cobranca: true } }
      }
    });
    if (!item) return null;
    const emailsStr = resolveEmailsCobranca(item, sectorMap);
    const emailsList = [...new Set((emailsStr || '').split(',').map(e => e.trim()).filter(Boolean))];
    return {
      id: item.id,
      tipo,
      moduloLabel: MODULO_LABELS[tipo],
      nome: item.empresa,
      subtitulo: `Contrato #${item.id}`,
      setorId: item.setorId,
      setorNome: item.setor?.nome || '-',
      status: item.status,
      statusAnterior: item.status_anterior,
      emailsCobranca: emailsList.join(', '),
      emailsList,
      dataVigenciaFim: item.data_vigencia_fim,
      diasAlerta: item.dias_alerta
    };
  }

  if (tipo === 'itt') {
    const item = await prisma.itt.findUnique({
      where: { id },
      select: {
        id: true,
        titulo: true,
        setorId: true,
        status: true,
        status_anterior: true,
        emails_cobranca: true,
        data_vigencia_fim: true,
        dias_alerta: true,
        setor: { select: { id: true, nome: true, emails_cobranca: true } }
      }
    });
    if (!item) return null;
    const emailsStr = resolveEmailsCobranca(item, sectorMap);
    const emailsList = [...new Set((emailsStr || '').split(',').map(e => e.trim()).filter(Boolean))];
    return {
      id: item.id,
      tipo,
      moduloLabel: MODULO_LABELS[tipo],
      nome: item.titulo,
      subtitulo: `ITT #${item.id}`,
      setorId: item.setorId,
      setorNome: item.setor?.nome || '-',
      status: item.status,
      statusAnterior: item.status_anterior,
      emailsCobranca: emailsList.join(', '),
      emailsList,
      dataVigenciaFim: item.data_vigencia_fim,
      diasAlerta: item.dias_alerta
    };
  }

  if (tipo === 'cnd_documento') {
    const item = await prisma.documento.findUnique({
      where: { id },
      select: {
        id: true,
        tipo: true,
        titulo: true,
        orgao_emissor: true,
        setorId: true,
        status: true,
        status_anterior: true,
        emails_cobranca: true,
        data_vigencia_fim: true,
        dias_alerta: true,
        setor: { select: { id: true, nome: true, emails_cobranca: true } }
      }
    });
    if (!item) return null;
    const emailsStr = resolveEmailsCobranca(item, sectorMap);
    const emailsList = [...new Set((emailsStr || '').split(',').map(e => e.trim()).filter(Boolean))];
    return {
      id: item.id,
      tipo,
      moduloLabel: MODULO_LABELS[tipo],
      nome: item.titulo,
      subtitulo: `${item.tipo || 'Documento'} #${item.id}${item.orgao_emissor ? ` (${item.orgao_emissor})` : ''}`,
      setorId: item.setorId,
      setorNome: item.setor?.nome || '-',
      status: item.status,
      statusAnterior: item.status_anterior,
      emailsCobranca: emailsList.join(', '),
      emailsList,
      dataVigenciaFim: item.data_vigencia_fim,
      diasAlerta: item.dias_alerta
    };
  }

  return null;
}

function calcDiasEmAberto(dataSolicitacao, dataFim = null) {
  const start = new Date(dataSolicitacao).getTime();
  const end = dataFim ? new Date(dataFim).getTime() : Date.now();
  const diffMs = Math.max(0, end - start);
  return Math.floor(diffMs / (1000 * 60 * 60 * 24));
}

async function enviarEmailCobrancaEsclarecimento(esclarecimento, tipoEnvio = 'COBRANCA_DIARIA', fallbackOrigin = null) {
  const entityInfo = await getEntityInfo(esclarecimento.entidade_tipo, esclarecimento.entidade_id);
  if (!entityInfo) {
    return { success: false, error: 'Entidade vinculada não encontrada.', destinatarios: '' };
  }

  const destinatarios = entityInfo.emailsList.join(', ');
  if (!destinatarios) {
    const errMsg = 'Nenhum e-mail de cobrança/alerta configurado para este registro ou setor.';
    await prisma.esclarecimentoCobrancaLog.create({
      data: {
        esclarecimentoId: esclarecimento.id,
        tipo_envio: tipoEnvio,
        destinatarios: '-',
        status_envio: 'ERRO',
        erro: errMsg
      }
    });
    return { success: false, error: errMsg, destinatarios: '' };
  }

  const baseUrl = await getAppBaseUrl();
  const appUrl = `${baseUrl}/`;
  const directLink = `${baseUrl}/?esclarecimentoId=${esclarecimento.id}`;
  const diasAberto = calcDiasEmAberto(esclarecimento.data_solicitacao);
  const anexos = safeParseJsonArray(esclarecimento.anexos_solicitacao);
  const dataAberturaFmt = new Date(esclarecimento.data_solicitacao).toLocaleString('pt-BR');

  const isAbertura = tipoEnvio === 'ABERTURA';
  const subjectPrefix = isAbertura ? '[Pedido de Esclarecimento]' : '[Cobrança Diária - Pendência de Esclarecimento]';
  const subject = `${subjectPrefix} ${entityInfo.moduloLabel}: ${entityInfo.nome}`;

  const anexosHtml = anexos.length > 0
    ? `<p style="margin: 12px 0 4px;"><b>Anexos enviados na solicitação (${anexos.length}):</b></p>
       <ul style="margin: 4px 0 12px; padding-left: 20px;">
         ${anexos.map(a => `<li>${escapeHtml(a.originalName || a.filename)}</li>`).join('')}
       </ul>`
    : '';

  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 640px; margin: 0 auto; color: #1f2937; border: 1px solid #e5e7eb; border-radius: 10px; overflow: hidden;">
      <div style="background: #7c3aed; color: #ffffff; padding: 18px 24px;">
        <h2 style="margin: 0; font-size: 18px;">
          ${isAbertura ? 'Novo Pedido de Esclarecimento' : 'Lembrete Diário: Pedido de Esclarecimento Pendente'}
        </h2>
        <p style="margin: 6px 0 0; font-size: 13px; opacity: 0.92;">
          ${escapeHtml(entityInfo.moduloLabel)} • Setor: ${escapeHtml(entityInfo.setorNome)}
        </p>
      </div>
      <div style="padding: 24px; background: #ffffff;">
        <div style="background: #fef3c7; border-left: 4px solid #f59e0b; padding: 12px 16px; border-radius: 4px; margin-bottom: 18px;">
          <strong>Pendência ativa:</strong> Este item está com o status <b>Em Esclarecimento</b>${diasAberto > 0 ? ` há <b>${diasAberto} dia(s)</b>` : ' (aberto hoje)'}.
          As cobranças automáticas continuarão diariamente até que o gestor responda e encerre o esclarecimento no sistema.
        </div>

        <table style="width: 100%; border-collapse: collapse; margin-bottom: 16px; font-size: 14px;">
          <tr>
            <td style="padding: 6px 0; color: #6b7280; width: 160px;"><b>Módulo:</b></td>
            <td style="padding: 6px 0;">${escapeHtml(entityInfo.moduloLabel)}</td>
          </tr>
          <tr>
            <td style="padding: 6px 0; color: #6b7280;"><b>Item:</b></td>
            <td style="padding: 6px 0;"><b>${escapeHtml(entityInfo.nome)}</b> (${escapeHtml(entityInfo.subtitulo)})</td>
          </tr>
          <tr>
            <td style="padding: 6px 0; color: #6b7280;"><b>Setor Responsável:</b></td>
            <td style="padding: 6px 0;">${escapeHtml(entityInfo.setorNome)}</td>
          </tr>
          <tr>
            <td style="padding: 6px 0; color: #6b7280;"><b>Solicitado por:</b></td>
            <td style="padding: 6px 0;">${escapeHtml(esclarecimento.solicitado_por)} em ${escapeHtml(dataAberturaFmt)}</td>
          </tr>
        </table>

        <div style="background: #f9fafb; border: 1px solid #e5e7eb; border-radius: 8px; padding: 14px 16px; margin-bottom: 16px;">
          <div style="font-size: 12px; text-transform: uppercase; color: #6b7280; font-weight: bold; margin-bottom: 6px;">
            Descrição do Pedido de Esclarecimento
          </div>
          <div style="white-space: pre-wrap; font-size: 14px; line-height: 1.5; color: #111827;">${escapeHtml(esclarecimento.descricao_solicitacao)}</div>
        </div>

        ${anexosHtml}

        <div style="text-align: center; margin: 24px 0 8px;">
          <a href="${escapeHtml(directLink)}" style="display: inline-block; background: #4f46e5; color: #ffffff; text-decoration: none; padding: 12px 24px; border-radius: 8px; font-weight: bold; font-size: 14px;">
            Acessar Sistema e Responder Esclarecimento
          </a>
        </div>
        <p style="font-size: 12px; color: #6b7280; text-align: center; margin-top: 10px;">
          Acesse o sistema pelo endereço: <a href="${escapeHtml(appUrl)}" style="color: #4f46e5;">${escapeHtml(appUrl)}</a>
        </p>
      </div>
    </div>
  `;

  const { success, error } = await sendEmail(destinatarios, subject, html);

  await prisma.esclarecimentoCobrancaLog.create({
    data: {
      esclarecimentoId: esclarecimento.id,
      tipo_envio: tipoEnvio,
      destinatarios,
      status_envio: success ? 'SUCESSO' : 'ERRO',
      erro: error || null
    }
  });

  if (success) {
    await prisma.esclarecimento.update({
      where: { id: esclarecimento.id },
      data: {
        total_cobrancas_enviadas: { increment: 1 },
        ultimo_envio_em: new Date()
      }
    });
  }

  return { success, error, destinatarios };
}

async function resolveDestinatariosGestor(esclarecimento, entityInfo) {
  const emails = [...(entityInfo?.emailsList || [])];
  if (esclarecimento.respondido_por_id) {
    try {
      const respUser = await prisma.usuario.findUnique({
        where: { id: esclarecimento.respondido_por_id },
        select: { email: true }
      });
      if (respUser?.email) emails.push(respUser.email.trim());
    } catch {
      // ignore
    }
  }
  return [...new Set(emails.filter(Boolean))].join(', ');
}

async function resolveDestinatariosAdmin(esclarecimento) {
  let adminEmails = [];
  if (esclarecimento.solicitado_por_id) {
    const solicitante = await prisma.usuario.findUnique({
      where: { id: esclarecimento.solicitado_por_id },
      select: { email: true }
    });
    if (solicitante?.email) adminEmails.push(solicitante.email);
  }
  if (adminEmails.length === 0) {
    const admins = await prisma.usuario.findMany({
      where: { perfil: 'ADMIN' },
      select: { email: true }
    });
    adminEmails = admins.map(a => a.email).filter(Boolean);
  }
  return [...new Set(adminEmails.filter(Boolean))].join(', ');
}

async function enviarEmailEnvioAprovacaoAdmin(esclarecimento, entityInfo, fallbackOrigin = null) {
  try {
    const destinatarios = await resolveDestinatariosAdmin(esclarecimento);
    if (!destinatarios) {
      return { success: false, error: 'Nenhum e-mail de administrador encontrado.' };
    }

    const baseUrl = await getAppBaseUrl();
    const appUrl = `${baseUrl}/`;
    const directLink = `${baseUrl}/?esclarecimentoId=${esclarecimento.id}`;
    const anexosResp = safeParseJsonArray(esclarecimento.anexos_resposta);
    const dataRespFmt = esclarecimento.data_resposta
      ? new Date(esclarecimento.data_resposta).toLocaleString('pt-BR')
      : new Date().toLocaleString('pt-BR');

    const subject = `[Aguardando Aprovação] Esclarecimento respondido — ${entityInfo.moduloLabel}: ${entityInfo.nome}`;

    const anexosHtml = anexosResp.length > 0
      ? `<p style="margin: 12px 0 4px;"><b>Anexos enviados pelo gestor (${anexosResp.length}):</b></p>
         <ul style="margin: 4px 0 12px; padding-left: 20px;">
           ${anexosResp.map(a => `<li>${escapeHtml(a.originalName || a.filename)}</li>`).join('')}
         </ul>`
      : '';

    const html = `
      <div style="font-family: Arial, sans-serif; max-width: 640px; margin: 0 auto; color: #1f2937; border: 1px solid #e5e7eb; border-radius: 10px; overflow: hidden;">
        <div style="background: #2563eb; color: #ffffff; padding: 18px 24px;">
          <h2 style="margin: 0; font-size: 18px;">Resposta Enviada — Aguardando Sua Aprovação</h2>
          <p style="margin: 6px 0 0; font-size: 13px; opacity: 0.92;">
            ${escapeHtml(entityInfo.moduloLabel)} • Setor: ${escapeHtml(entityInfo.setorNome)} • Rodada ${esclarecimento.total_rodadas || 1}
          </p>
        </div>
        <div style="padding: 24px; background: #ffffff;">
          <p style="margin-top: 0;">O gestor <b>${escapeHtml(esclarecimento.respondido_por || 'Gestor')}</b> respondeu ao pedido de esclarecimento em <b>${escapeHtml(dataRespFmt)}</b> e enviou para sua avaliação (aprovação ou reprovação).</p>

          <table style="width: 100%; border-collapse: collapse; margin-bottom: 16px; font-size: 14px;">
            <tr>
              <td style="padding: 6px 0; color: #6b7280; width: 160px;"><b>Item:</b></td>
              <td style="padding: 6px 0;"><b>${escapeHtml(entityInfo.nome)}</b> (${escapeHtml(entityInfo.subtitulo)})</td>
            </tr>
            <tr>
              <td style="padding: 6px 0; color: #6b7280;"><b>Setor:</b></td>
              <td style="padding: 6px 0;">${escapeHtml(entityInfo.setorNome)}</td>
            </tr>
          </table>

          <div style="background: #eff6ff; border: 1px solid #bfdbfe; border-radius: 8px; padding: 14px 16px; margin-bottom: 16px;">
            <div style="font-size: 12px; text-transform: uppercase; color: #1d4ed8; font-weight: bold; margin-bottom: 6px;">
              Resposta do Gestor
            </div>
            <div style="white-space: pre-wrap; font-size: 14px; line-height: 1.5; color: #111827;">${escapeHtml(esclarecimento.resposta_gestor || '')}</div>
          </div>

          ${anexosHtml}

          <div style="text-align: center; margin: 24px 0 8px;">
            <a href="${escapeHtml(directLink)}" style="display: inline-block; background: #2563eb; color: #ffffff; text-decoration: none; padding: 12px 24px; border-radius: 8px; font-weight: bold; font-size: 14px;">
              Avaliar (Aprovar ou Reprovar) no Sistema
            </a>
          </div>
          <p style="font-size: 12px; color: #6b7280; text-align: center; margin-top: 10px;">
            Acesse o sistema pelo endereço: <a href="${escapeHtml(appUrl)}" style="color: #2563eb;">${escapeHtml(appUrl)}</a>
          </p>
        </div>
      </div>
    `;

    const { success, error } = await sendEmail(destinatarios, subject, html);

    await prisma.esclarecimentoCobrancaLog.create({
      data: {
        esclarecimentoId: esclarecimento.id,
        tipo_envio: 'ENVIO_APROVACAO_ADMIN',
        destinatarios,
        status_envio: success ? 'SUCESSO' : 'ERRO',
        erro: error || null
      }
    });

    return { success, error, destinatarios };
  } catch (err) {
    console.error('[Esclarecimento] Erro ao notificar admin para aprovação:', err);
    return { success: false, error: err.message };
  }
}

async function enviarEmailAprovacaoEsclarecimento(esclarecimento, entityInfo, fallbackOrigin = null) {
  try {
    const destinatarios = await resolveDestinatariosGestor(esclarecimento, entityInfo);
    if (!destinatarios) {
      return { success: false, error: 'Nenhum e-mail do gestor/setor configurado.' };
    }

    const baseUrl = await getAppBaseUrl();
    const appUrl = `${baseUrl}/`;
    const directLink = `${baseUrl}/?esclarecimentoId=${esclarecimento.id}`;
    const dataAprovFmt = esclarecimento.data_aprovacao
      ? new Date(esclarecimento.data_aprovacao).toLocaleString('pt-BR')
      : new Date().toLocaleString('pt-BR');

    const subject = `[Esclarecimento Aprovado] ${entityInfo.moduloLabel}: ${entityInfo.nome}`;

    const obsHtml = esclarecimento.observacao_aprovacao
      ? `<div style="background: #f0fdf4; border: 1px solid #bbf7d0; border-radius: 8px; padding: 14px 16px; margin-bottom: 16px;">
           <div style="font-size: 12px; text-transform: uppercase; color: #15803d; font-weight: bold; margin-bottom: 6px;">Observação da Aprovação</div>
           <div style="white-space: pre-wrap; font-size: 14px; line-height: 1.5; color: #111827;">${escapeHtml(esclarecimento.observacao_aprovacao)}</div>
         </div>`
      : '';

    const html = `
      <div style="font-family: Arial, sans-serif; max-width: 640px; margin: 0 auto; color: #1f2937; border: 1px solid #e5e7eb; border-radius: 10px; overflow: hidden;">
        <div style="background: #10b981; color: #ffffff; padding: 18px 24px;">
          <h2 style="margin: 0; font-size: 18px;">Esclarecimento Aprovado e Encerrado!</h2>
          <p style="margin: 6px 0 0; font-size: 13px; opacity: 0.92;">
            ${escapeHtml(entityInfo.moduloLabel)} • Setor: ${escapeHtml(entityInfo.setorNome)}
          </p>
        </div>
        <div style="padding: 24px; background: #ffffff;">
          <p style="margin-top: 0;">Sua resposta ao pedido de esclarecimento foi <b>APROVADA</b> por <b>${escapeHtml(esclarecimento.aprovado_por || 'Administrador')}</b> em <b>${escapeHtml(dataAprovFmt)}</b>.</p>
          <p>O status <b>Em Esclarecimento</b> foi retirado do registro e as cobranças diárias foram encerradas definitivamente.</p>

          <table style="width: 100%; border-collapse: collapse; margin-bottom: 16px; font-size: 14px;">
            <tr>
              <td style="padding: 6px 0; color: #6b7280; width: 160px;"><b>Item:</b></td>
              <td style="padding: 6px 0;"><b>${escapeHtml(entityInfo.nome)}</b> (${escapeHtml(entityInfo.subtitulo)})</td>
            </tr>
            <tr>
              <td style="padding: 6px 0; color: #6b7280;"><b>Setor:</b></td>
              <td style="padding: 6px 0;">${escapeHtml(entityInfo.setorNome)}</td>
            </tr>
          </table>

          ${obsHtml}

          <div style="text-align: center; margin: 24px 0 8px;">
            <a href="${escapeHtml(directLink)}" style="display: inline-block; background: #10b981; color: #ffffff; text-decoration: none; padding: 12px 24px; border-radius: 8px; font-weight: bold; font-size: 14px;">
              Visualizar Histórico no Sistema
            </a>
          </div>
          <p style="font-size: 12px; color: #6b7280; text-align: center; margin-top: 10px;">
            Acesse o sistema pelo endereço: <a href="${escapeHtml(appUrl)}" style="color: #10b981;">${escapeHtml(appUrl)}</a>
          </p>
        </div>
      </div>
    `;

    const { success, error } = await sendEmail(destinatarios, subject, html);

    await prisma.esclarecimentoCobrancaLog.create({
      data: {
        esclarecimentoId: esclarecimento.id,
        tipo_envio: 'APROVACAO_GESTOR',
        destinatarios,
        status_envio: success ? 'SUCESSO' : 'ERRO',
        erro: error || null
      }
    });

    return { success, error, destinatarios };
  } catch (err) {
    console.error('[Esclarecimento] Erro ao enviar e-mail de aprovação ao gestor:', err);
    return { success: false, error: err.message };
  }
}

async function enviarEmailReprovacaoEsclarecimento(esclarecimento, entityInfo, novaDescricao, novosAnexos = [], fallbackOrigin = null) {
  try {
    const destinatarios = await resolveDestinatariosGestor(esclarecimento, entityInfo);
    if (!destinatarios) {
      const errMsg = 'Nenhum e-mail do gestor/setor configurado.';
      await prisma.esclarecimentoCobrancaLog.create({
        data: {
          esclarecimentoId: esclarecimento.id,
          tipo_envio: 'REPROVACAO_NOVA_PENDENCIA',
          destinatarios: '-',
          status_envio: 'ERRO',
          erro: errMsg
        }
      });
      return { success: false, error: errMsg, destinatarios: '' };
    }

    const baseUrl = await getAppBaseUrl();
    const appUrl = `${baseUrl}/`;
    const directLink = `${baseUrl}/?esclarecimentoId=${esclarecimento.id}`;
    const rodada = esclarecimento.total_rodadas || 2;
    const subject = `[Esclarecimento Reprovado — Nova Pendência (Rodada ${rodada})] ${entityInfo.moduloLabel}: ${entityInfo.nome}`;

    const anexosHtml = novosAnexos.length > 0
      ? `<p style="margin: 12px 0 4px;"><b>Novos anexos/prints adicionados nesta devolução (${novosAnexos.length}):</b></p>
         <ul style="margin: 4px 0 12px; padding-left: 20px;">
           ${novosAnexos.map(a => `<li>${escapeHtml(a.originalName || a.filename)}</li>`).join('')}
         </ul>`
      : '';

    const html = `
      <div style="font-family: Arial, sans-serif; max-width: 640px; margin: 0 auto; color: #1f2937; border: 1px solid #e5e7eb; border-radius: 10px; overflow: hidden;">
        <div style="background: #dc2626; color: #ffffff; padding: 18px 24px;">
          <h2 style="margin: 0; font-size: 18px;">Esclarecimento Não Aprovado — Retornou para Pendência</h2>
          <p style="margin: 6px 0 0; font-size: 13px; opacity: 0.92;">
            ${escapeHtml(entityInfo.moduloLabel)} • Setor: ${escapeHtml(entityInfo.setorNome)} • Rodada ${rodada}
          </p>
        </div>
        <div style="padding: 24px; background: #ffffff;">
          <div style="background: #fef2f2; border-left: 4px solid #dc2626; padding: 12px 16px; border-radius: 4px; margin-bottom: 18px;">
            <strong>Atenção:</strong> A resposta anterior não foi aprovada pelo administrador. O item retornou para <b>pendência ativa</b> no seu painel e as cobranças diárias por e-mail foram retomadas até que o novo esclarecimento seja enviado e aprovado.
          </div>

          <table style="width: 100%; border-collapse: collapse; margin-bottom: 16px; font-size: 14px;">
            <tr>
              <td style="padding: 6px 0; color: #6b7280; width: 160px;"><b>Item:</b></td>
              <td style="padding: 6px 0;"><b>${escapeHtml(entityInfo.nome)}</b> (${escapeHtml(entityInfo.subtitulo)})</td>
            </tr>
            <tr>
              <td style="padding: 6px 0; color: #6b7280;"><b>Setor:</b></td>
              <td style="padding: 6px 0;">${escapeHtml(entityInfo.setorNome)}</td>
            </tr>
          </table>

          <div style="background: #fff7ed; border: 1px solid #fed7aa; border-radius: 8px; padding: 14px 16px; margin-bottom: 16px;">
            <div style="font-size: 12px; text-transform: uppercase; color: #c2410c; font-weight: bold; margin-bottom: 6px;">
              Nova Descrição Detalhada do Pedido de Esclarecimento
            </div>
            <div style="white-space: pre-wrap; font-size: 14px; line-height: 1.5; color: #111827;">${escapeHtml(novaDescricao)}</div>
          </div>

          ${anexosHtml}

          <div style="text-align: center; margin: 24px 0 8px;">
            <a href="${escapeHtml(directLink)}" style="display: inline-block; background: #dc2626; color: #ffffff; text-decoration: none; padding: 12px 24px; border-radius: 8px; font-weight: bold; font-size: 14px;">
              Acessar Sistema e Responder Nova Pendência
            </a>
          </div>
          <p style="font-size: 12px; color: #6b7280; text-align: center; margin-top: 10px;">
            Acesse o sistema pelo endereço: <a href="${escapeHtml(appUrl)}" style="color: #dc2626;">${escapeHtml(appUrl)}</a>
          </p>
        </div>
      </div>
    `;

    const { success, error } = await sendEmail(destinatarios, subject, html);

    await prisma.esclarecimentoCobrancaLog.create({
      data: {
        esclarecimentoId: esclarecimento.id,
        tipo_envio: 'REPROVACAO_NOVA_PENDENCIA',
        destinatarios,
        status_envio: success ? 'SUCESSO' : 'ERRO',
        erro: error || null
      }
    });

    if (success) {
      await prisma.esclarecimento.update({
        where: { id: esclarecimento.id },
        data: {
          total_cobrancas_enviadas: { increment: 1 },
          ultimo_envio_em: new Date()
        }
      });
    }

    return { success, error, destinatarios };
  } catch (err) {
    console.error('[Esclarecimento] Erro ao enviar e-mail de reprovação ao gestor:', err);
    return { success: false, error: err.message };
  }
}

async function enviarEmailNotificacaoEncerramento(esclarecimento, entityInfo, fallbackOrigin = null) {
  return enviarEmailEnvioAprovacaoAdmin(esclarecimento, entityInfo, fallbackOrigin);
}

module.exports = {
  MODULO_LABELS,
  normalizeEntidadeTipo,
  safeParseJsonArray,
  getEntityInfo,
  calcDiasEmAberto,
  enviarEmailCobrancaEsclarecimento,
  enviarEmailNotificacaoEncerramento,
  enviarEmailEnvioAprovacaoAdmin,
  enviarEmailAprovacaoEsclarecimento,
  enviarEmailReprovacaoEsclarecimento
};
