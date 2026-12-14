const prisma = require('../prisma');
const { sendEmail, getAppBaseUrl } = require('./emailService');

function escapeHtml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

async function resolveEmailsSetor(setorId) {
  if (!setorId) return '';
  const setor = await prisma.setor.findUnique({
    where: { id: parseInt(setorId, 10) },
    include: { usuarios: { select: { email: true } } }
  });
  if (!setor) return '';

  const emails = [];
  for (const u of setor.usuarios || []) {
    if (u.email && u.email.toLowerCase() !== 'admin@hospital.com') {
      emails.push(u.email.trim());
    }
  }
  if (emails.length === 0) {
    for (const u of setor.usuarios || []) {
      if (u.email) emails.push(u.email.trim());
    }
  }
  if (setor.emails_cobranca) {
    for (const e of setor.emails_cobranca.split(',')) {
      if (e.trim()) emails.push(e.trim());
    }
  }
  return [...new Set(emails)].join(', ');
}

async function resolveEmailsAdmin(revisao) {
  let emails = [];
  if (revisao.responsavel_contratos_id) {
    const u = await prisma.usuario.findUnique({
      where: { id: revisao.responsavel_contratos_id },
      select: { email: true }
    });
    if (u?.email) emails.push(u.email.trim());
  }
  if (emails.length === 0) {
    const admins = await prisma.usuario.findMany({
      where: { perfil: 'ADMIN' },
      select: { email: true }
    });
    emails = admins.map(a => a.email).filter(Boolean);
  }
  return [...new Set(emails)].join(', ');
}

const PARECER_LABELS = {
  PENDENTE: 'Pendente',
  APROVADO: 'Aprovado',
  APROVADO_COM_RESSALVAS: 'Aprovado com Ressalvas',
  REPROVADO: 'Reprovado (Necessita Ajustes)'
};

async function enviarEmailDisparoSetorial(revisao, etapa, fallbackOrigin = null, isReenvio = false) {
  const destinatarios = await resolveEmailsSetor(etapa.setorId);
  if (!destinatarios) {
    return { success: false, error: `Nenhum e-mail cadastrado para o setor ${etapa.setor_nome || etapa.setorId}.`, destinatarios: '' };
  }

  const baseUrl = await getAppBaseUrl();
  const appUrl = `${baseUrl}/`;
  const link = `${baseUrl}/?revisaoId=${revisao.id}&etapa=${etapa.codigo_etapa}`;
  const prazoFmt = revisao.prazo_limite
    ? new Date(revisao.prazo_limite).toLocaleDateString('pt-BR', { timeZone: 'UTC' })
    : 'Não definido';

  const prefixo = isReenvio ? `[Nova Minuta v${revisao.versao_minuta_atual} — Reanálise]` : '[Elaboração e Revisão Contratual — Parecer Solicitado]';
  const subject = `${prefixo} ${revisao.numero_processo}: ${revisao.contraparte}`;

  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 640px; margin: 0 auto; color: #1f2937; border: 1px solid #e5e7eb; border-radius: 10px; overflow: hidden;">
      <div style="background: #4f46e5; color: #ffffff; padding: 18px 24px;">
        <h2 style="margin: 0; font-size: 18px;">${isReenvio ? `Nova Versão da Minuta (v${revisao.versao_minuta_atual}) para Reanálise` : 'Solicitação de Parecer — Elaboração e Revisão Contratual'}</h2>
        <p style="margin: 6px 0 0; font-size: 13px; opacity: 0.92;">
          Etapa: ${escapeHtml(etapa.nome_etapa)} • Setor: ${escapeHtml(etapa.setor_nome || '-')}
        </p>
      </div>
      <div style="padding: 24px; background: #ffffff;">
        <p style="margin-top: 0;">O Setor de Contratos encaminhou a minuta contratual abaixo para análise e emissão de parecer do seu setor.</p>
        <table style="width: 100%; border-collapse: collapse; margin-bottom: 16px; font-size: 14px;">
          <tr><td style="padding: 6px 0; color: #6b7280; width: 170px;"><b>Processo:</b></td><td><b>${escapeHtml(revisao.numero_processo)}</b></td></tr>
          <tr><td style="padding: 6px 0; color: #6b7280;"><b>Contraparte:</b></td><td><b>${escapeHtml(revisao.contraparte)}</b></td></tr>
          <tr><td style="padding: 6px 0; color: #6b7280;"><b>Objeto:</b></td><td>${escapeHtml(revisao.objeto_resumido)}</td></tr>
          <tr><td style="padding: 6px 0; color: #6b7280;"><b>Versão da Minuta:</b></td><td>v${revisao.versao_minuta_atual || 1} (Rodada ${etapa.rodada || 1})</td></tr>
          <tr><td style="padding: 6px 0; color: #6b7280;"><b>Prazo Limite:</b></td><td><b>${escapeHtml(prazoFmt)}</b></td></tr>
        </table>
        <div style="text-align: center; margin: 24px 0 8px;">
          <a href="${escapeHtml(link)}" style="display: inline-block; background: #4f46e5; color: #ffffff; text-decoration: none; padding: 12px 24px; border-radius: 8px; font-weight: bold; font-size: 14px;">
            Acessar Checklist e Emitir Parecer
          </a>
        </div>
        <p style="font-size: 12px; color: #6b7280; text-align: center; margin-top: 10px;">
          Acesse o sistema pelo endereço: <a href="${escapeHtml(appUrl)}" style="color: #4f46e5;">${escapeHtml(appUrl)}</a>
        </p>
      </div>
    </div>
  `;

  const result = await sendEmail(destinatarios, subject, html);
  return { ...result, destinatarios };
}

async function enviarEmailParecerEmitidoAdmin(revisao, etapa, todasAprovadas, fallbackOrigin = null) {
  const destinatarios = await resolveEmailsAdmin(revisao);
  if (!destinatarios) return { success: false, error: 'Nenhum e-mail de administrador encontrado.' };

  const baseUrl = await getAppBaseUrl();
  const appUrl = `${baseUrl}/`;
  const link = `${baseUrl}/?revisaoId=${revisao.id}`;
  const parecerLabel = PARECER_LABELS[etapa.status_parecer] || etapa.status_parecer;
  const headerColor = etapa.status_parecer === 'APROVADO'
    ? '#10b981'
    : (etapa.status_parecer === 'APROVADO_COM_RESSALVAS' ? '#f59e0b' : '#ef4444');

  const subject = `[Parecer: ${parecerLabel}] ${revisao.numero_processo} — ${etapa.nome_etapa}`;
  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 640px; margin: 0 auto; color: #1f2937; border: 1px solid #e5e7eb; border-radius: 10px; overflow: hidden;">
      <div style="background: ${headerColor}; color: #ffffff; padding: 18px 24px;">
        <h2 style="margin: 0; font-size: 18px;">Parecer Registrado: ${escapeHtml(parecerLabel)}</h2>
        <p style="margin: 6px 0 0; font-size: 13px; opacity: 0.92;">
          ${escapeHtml(etapa.nome_etapa)} (${escapeHtml(etapa.setor_nome || '-')}) • Processo ${escapeHtml(revisao.numero_processo)}
        </p>
      </div>
      <div style="padding: 24px; background: #ffffff;">
        <p style="margin-top: 0;"><b>${escapeHtml(etapa.responsavel_nome || 'Gestor')}</b> registrou o parecer para o contrato com <b>${escapeHtml(revisao.contraparte)}</b>.</p>
        ${todasAprovadas ? '<div style="background: #f0fdf4; border-left: 4px solid #10b981; padding: 12px 16px; margin-bottom: 16px;"><b>Todas as áreas aprovaram!</b> A Etapa de Consolidação, Assinatura e Publicação foi liberada.</div>' : ''}
        ${etapa.observacoes ? `<div style="background: #f9fafb; border: 1px solid #e5e7eb; border-radius: 8px; padding: 14px 16px; margin-bottom: 16px;"><div style="font-size: 12px; text-transform: uppercase; color: #6b7280; font-weight: bold; margin-bottom: 6px;">Observações / Ajustes Solicitados</div><div style="white-space: pre-wrap;">${escapeHtml(etapa.observacoes)}</div></div>` : ''}
        <div style="text-align: center; margin: 20px 0 6px;">
          <a href="${escapeHtml(link)}" style="display: inline-block; background: #4f46e5; color: #ffffff; text-decoration: none; padding: 12px 24px; border-radius: 8px; font-weight: bold; font-size: 14px;">
            Abrir Processo de Revisão
          </a>
        </div>
        <p style="font-size: 12px; color: #6b7280; text-align: center; margin-top: 10px;">
          Acesse o sistema pelo endereço: <a href="${escapeHtml(appUrl)}" style="color: #4f46e5;">${escapeHtml(appUrl)}</a>
        </p>
      </div>
    </div>
  `;

  return sendEmail(destinatarios, subject, html);
}

async function enviarEmailCobrancaPrazoRevisao(revisao, etapa, fallbackOrigin = null, escalarAdmin = false) {
  const destinatarios = await resolveEmailsSetor(etapa.setorId);
  if (!destinatarios) return { success: false, error: 'Nenhum e-mail configurado no setor.' };

  const baseUrl = await getAppBaseUrl();
  const appUrl = `${baseUrl}/`;
  const link = `${baseUrl}/?revisaoId=${revisao.id}&etapa=${etapa.codigo_etapa}`;
  const prazoFmt = revisao.prazo_limite
    ? new Date(revisao.prazo_limite).toLocaleDateString('pt-BR', { timeZone: 'UTC' })
    : 'Não definido';

  const cc = escalarAdmin ? await resolveEmailsAdmin(revisao) : undefined;
  const prefixo = escalarAdmin ? '[ESCALONAMENTO — Prazo Crítico]' : '[Lembrete de Prazo — Elaboração e Revisão Contratual]';
  const subject = `${prefixo} ${revisao.numero_processo}: ${revisao.contraparte}`;
  const headerBg = escalarAdmin ? '#dc2626' : '#f59e0b';
  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 640px; margin: 0 auto; color: #1f2937; border: 1px solid #e5e7eb; border-radius: 10px; overflow: hidden;">
      <div style="background: ${headerBg}; color: #ffffff; padding: 18px 24px;">
        <h2 style="margin: 0; font-size: 18px;">${escalarAdmin ? 'Escalonamento de Atraso — Parecer Pendente' : 'Cobrança de Parecer Pendente — Elaboração e Revisão Contratual'}</h2>
        <p style="margin: 6px 0 0; font-size: 13px; opacity: 0.92;">
          ${escapeHtml(etapa.nome_etapa)} • Prazo Limite: ${escapeHtml(prazoFmt)}
        </p>
      </div>
      <div style="padding: 24px; background: #ffffff;">
        <p style="margin-top: 0;">O parecer do setor <b>${escapeHtml(etapa.setor_nome || '-')}</b> continua pendente para o processo <b>${escapeHtml(revisao.numero_processo)}</b> (${escapeHtml(revisao.contraparte)}).</p>
        ${escalarAdmin ? '<p style="color:#b91c1c;font-weight:bold;">Atenção: Este processo ultrapassou 3 dias de atraso além do prazo limite e foi escalonado com cópia ao Setor de Contratos.</p>' : ''}
        <p><b>Objeto:</b> ${escapeHtml(revisao.objeto_resumido)}</p>
        <div style="text-align: center; margin: 22px 0 6px;">
          <a href="${escapeHtml(link)}" style="display: inline-block; background: ${headerBg}; color: #ffffff; text-decoration: none; padding: 12px 24px; border-radius: 8px; font-weight: bold; font-size: 14px;">
            Emitir Parecer Agora
          </a>
        </div>
        <p style="font-size: 12px; color: #6b7280; text-align: center; margin-top: 10px;">
          Acesse o sistema pelo endereço: <a href="${escapeHtml(appUrl)}" style="color: ${headerBg};">${escapeHtml(appUrl)}</a>
        </p>
      </div>
    </div>
  `;

  const result = await sendEmail(destinatarios, subject, html, cc ? { cc } : {});
  return { ...result, destinatarios, escalado: Boolean(escalarAdmin && cc) };
}

async function enviarEmailPublicacaoContrato(revisao, contratoId, fallbackOrigin = null) {
  const setorIds = [...new Set([revisao.setor_tecnico_id, revisao.setor_financeiro_id].filter(Boolean))];
  const allEmails = [];
  for (const sid of setorIds) {
    const str = await resolveEmailsSetor(sid);
    if (str) allEmails.push(...str.split(',').map(e => e.trim()).filter(Boolean));
  }
  const destinatarios = [...new Set(allEmails)].join(', ');
  if (!destinatarios) return { success: false, error: 'Nenhum e-mail de setor encontrado.' };

  const baseUrl = await getAppBaseUrl();
  const appLink = `${baseUrl}/`;
  const subject = `[Contrato Publicado] ${revisao.numero_processo}: ${revisao.contraparte}`;
  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 640px; margin: 0 auto; color: #1f2937; border: 1px solid #e5e7eb; border-radius: 10px; overflow: hidden;">
      <div style="background: #10b981; color: #ffffff; padding: 18px 24px;">
        <h2 style="margin: 0; font-size: 18px;">Contrato Assinado e Publicado Oficialmente</h2>
        <p style="margin: 6px 0 0; font-size: 13px; opacity: 0.92;">Processo ${escapeHtml(revisao.numero_processo)} • Contrato #${contratoId}</p>
      </div>
      <div style="padding: 24px; background: #ffffff;">
        <p style="margin-top: 0;">Informamos que o processo de elaboração e revisão contratual com <b>${escapeHtml(revisao.contraparte)}</b> foi concluído, assinado e publicado no Sistema de Gestão de Contratos.</p>
        <p><b>Objeto:</b> ${escapeHtml(revisao.objeto_resumido)}</p>
        ${revisao.link_arquivamento ? `<p><b>Local / Link de Arquivamento:</b> ${escapeHtml(revisao.link_arquivamento)}</p>` : ''}
        <div style="text-align: center; margin: 22px 0 6px;">
          <a href="${escapeHtml(appLink)}" style="display: inline-block; background: #10b981; color: #ffffff; text-decoration: none; padding: 12px 24px; border-radius: 8px; font-weight: bold; font-size: 14px;">
            Acessar Sistema de Contratos
          </a>
        </div>
        <p style="font-size: 12px; color: #6b7280; text-align: center; margin-top: 10px;">
          Acesse o sistema pelo endereço: <a href="${escapeHtml(appLink)}" style="color: #10b981;">${escapeHtml(appLink)}</a>
        </p>
      </div>
    </div>
  `;

  return sendEmail(destinatarios, subject, html);
}

async function enviarEmailNovaSolicitacaoGestor(revisao, fallbackOrigin = null) {
  const destinatarios = await resolveEmailsAdmin(revisao);
  if (!destinatarios) return { success: false, error: 'Nenhum e-mail de administrador configurado.' };

  const baseUrl = await getAppBaseUrl();
  const appUrl = `${baseUrl}/`;
  const link = `${baseUrl}/?revisaoId=${revisao.id}`;
  const tipoLabel = revisao.tipo_processo === 'REVISAO' ? 'Revisão Contratual' : 'Elaboração de Novo Contrato';
  const subject = `[Nova Solicitação — ${tipoLabel}] ${revisao.numero_processo}: ${revisao.contraparte}`;
  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 640px; margin: 0 auto; color: #1f2937; border: 1px solid #e5e7eb; border-radius: 10px; overflow: hidden;">
      <div style="background: #0ea5e9; color: #ffffff; padding: 18px 24px;">
        <h2 style="margin: 0; font-size: 18px;">Nova Demanda Solicitada por Gestor</h2>
        <p style="margin: 6px 0 0; font-size: 13px; opacity: 0.92;">${escapeHtml(tipoLabel)} • Prioridade: ${escapeHtml(revisao.prioridade || 'NORMAL')}</p>
      </div>
      <div style="padding: 24px; background: #ffffff;">
        <p style="margin-top: 0;"><b>${escapeHtml(revisao.solicitado_por_nome || 'Gestor')}</b> abriu uma solicitação de contratação/revisão aguardando triagem do Setor de Contratos.</p>
        <p><b>Processo:</b> ${escapeHtml(revisao.numero_processo)}<br/>
        <b>Contraparte:</b> ${escapeHtml(revisao.contraparte)}<br/>
        <b>Objeto:</b> ${escapeHtml(revisao.objeto_resumido)}</p>
        ${revisao.justificativa_demanda ? `<div style="background:#f8fafc;border:1px solid #e2e8f0;padding:12px;border-radius:8px;margin-bottom:16px;"><b>Justificativa:</b><br/>${escapeHtml(revisao.justificativa_demanda)}</div>` : ''}
        <div style="text-align: center; margin: 20px 0 6px;">
          <a href="${escapeHtml(link)}" style="display: inline-block; background: #0ea5e9; color: #ffffff; text-decoration: none; padding: 12px 24px; border-radius: 8px; font-weight: bold; font-size: 14px;">
            Abrir Triagem no Sistema
          </a>
        </div>
        <p style="font-size: 12px; color: #6b7280; text-align: center; margin-top: 10px;">
          Acesse o sistema pelo endereço: <a href="${escapeHtml(appUrl)}" style="color: #0ea5e9;">${escapeHtml(appUrl)}</a>
        </p>
      </div>
    </div>
  `;
  return sendEmail(destinatarios, subject, html);
}

async function enviarEmailParaJuridicoTerceirizado(revisao, emailDestino, mensagemExtra = '', attachments = [], fallbackOrigin = null) {
  const to = String(emailDestino || '').trim();
  if (!to) return { success: false, error: 'Informe o e-mail do Jurídico terceirizado.' };

  const tipoLabel = revisao.tipo_processo === 'REVISAO' ? 'Revisão Contratual' : 'Elaboração de Novo Contrato';
  const etapasResumo = (revisao.etapas || [])
    .filter(e => e.codigo_etapa !== 'JURIDICO' && e.setorId)
    .map(e => `<li><b>${escapeHtml(e.nome_etapa)} (${escapeHtml(e.setor_nome || '-')}):</b> ${escapeHtml(PARECER_LABELS[e.status_parecer] || e.status_parecer)}${e.observacoes ? ` — <i>${escapeHtml(e.observacoes)}</i>` : ''}</li>`)
    .join('');

  const subject = `[Análise Jurídica — ${tipoLabel}] ${revisao.numero_processo}: ${revisao.contraparte} (Minuta v${revisao.versao_minuta_atual || 1})`;
  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 660px; margin: 0 auto; color: #1f2937; border: 1px solid #e5e7eb; border-radius: 10px; overflow: hidden;">
      <div style="background: #1e293b; color: #ffffff; padding: 18px 24px;">
        <h2 style="margin: 0; font-size: 18px;">Encaminhamento para Análise Jurídica Terceirizada</h2>
        <p style="margin: 6px 0 0; font-size: 13px; opacity: 0.92;">Processo ${escapeHtml(revisao.numero_processo)} • Minuta v${revisao.versao_minuta_atual || 1}</p>
      </div>
      <div style="padding: 24px; background: #ffffff;">
        <p style="margin-top: 0;">Encaminhamos para análise e parecer jurídico o instrumento contratual abaixo:</p>
        <table style="width: 100%; border-collapse: collapse; margin-bottom: 16px; font-size: 14px;">
          <tr><td style="padding: 5px 0; color: #6b7280; width: 170px;"><b>Tipo:</b></td><td>${escapeHtml(tipoLabel)}</td></tr>
          <tr><td style="padding: 5px 0; color: #6b7280;"><b>Contraparte:</b></td><td><b>${escapeHtml(revisao.contraparte)}</b></td></tr>
          <tr><td style="padding: 5px 0; color: #6b7280;"><b>Objeto:</b></td><td>${escapeHtml(revisao.objeto_resumido)}</td></tr>
          ${revisao.valor_estimado ? `<tr><td style="padding: 5px 0; color: #6b7280;"><b>Valor Estimado:</b></td><td>R$ ${Number(revisao.valor_estimado).toLocaleString('pt-BR', { minimumFractionDigits: 2 })} (${escapeHtml(revisao.unidade_medida || '-')})</td></tr>` : ''}
        </table>
        ${etapasResumo ? `<div style="background:#f8fafc;border:1px solid #e2e8f0;padding:12px 16px;border-radius:8px;margin-bottom:16px;"><div style="font-weight:bold;margin-bottom:6px;">Resumo das Validações Internas:</div><ul style="margin:0;padding-left:18px;">${etapasResumo}</ul></div>` : ''}
        ${mensagemExtra ? `<div style="background:#fffbeb;border-left:4px solid #f59e0b;padding:12px 16px;margin-bottom:16px;"><b>Observações do Setor de Contratos:</b><br/><div style="white-space:pre-wrap;margin-top:4px;">${escapeHtml(mensagemExtra)}</div></div>` : ''}
        <p style="font-size: 13px; color: #475569;">${attachments.length > 0 ? `Em anexo segue(m) ${attachments.length} arquivo(s) da minuta atual.` : 'Favor responder este e-mail com o parecer jurídico e eventuais considerações.'}</p>
      </div>
    </div>
  `;

  return sendEmail(to, subject, html, attachments.length > 0 ? { attachments } : {});
}

async function enviarEmailComentarioRevisao(revisao, comentario, autorPerfil, fallbackOrigin = null) {
  const destinatariosList = [];
  if (autorPerfil !== 'ADMIN') {
    const adm = await resolveEmailsAdmin(revisao);
    if (adm) destinatariosList.push(...adm.split(',').map(e => e.trim()).filter(Boolean));
  }
  const setorIds = [...new Set([revisao.setor_tecnico_id, revisao.setor_financeiro_id].filter(Boolean))];
  for (const sid of setorIds) {
    const str = await resolveEmailsSetor(sid);
    if (str) destinatariosList.push(...str.split(',').map(e => e.trim()).filter(Boolean));
  }
  const unique = [...new Set(destinatariosList)].filter(e => e.toLowerCase() !== String(comentario.autor_email || '').toLowerCase());
  if (unique.length === 0) return { success: false, error: 'Sem destinatários.' };

  const baseUrl = await getAppBaseUrl();
  const appUrl = `${baseUrl}/`;
  const link = `${baseUrl}/?revisaoId=${revisao.id}&etapa=COMENTARIOS`;
  const subject = `[Comentário — ${revisao.numero_processo}] ${revisao.contraparte}`;
  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 640px; margin: 0 auto; color: #1f2937; border: 1px solid #e5e7eb; border-radius: 10px; overflow: hidden;">
      <div style="background: #334155; color: #ffffff; padding: 16px 22px;">
        <h2 style="margin: 0; font-size: 17px;">Novo Comentário no Processo ${escapeHtml(revisao.numero_processo)}</h2>
      </div>
      <div style="padding: 20px; background: #ffffff;">
        <p style="margin-top: 0;"><b>${escapeHtml(comentario.autor_nome)}</b> comentou no processo de <b>${escapeHtml(revisao.contraparte)}</b>:</p>
        <div style="background: #f8fafc; border-left: 4px solid #6366f1; padding: 12px 16px; white-space: pre-wrap; margin-bottom: 16px;">${escapeHtml(comentario.texto)}</div>
        <div style="text-align: center;">
          <a href="${escapeHtml(link)}" style="display: inline-block; background: #4f46e5; color: #ffffff; text-decoration: none; padding: 10px 20px; border-radius: 8px; font-weight: bold; font-size: 13px;">Responder no Sistema</a>
        </div>
        <p style="font-size: 12px; color: #6b7280; text-align: center; margin-top: 10px;">
          Acesse o sistema pelo endereço: <a href="${escapeHtml(appUrl)}" style="color: #4f46e5;">${escapeHtml(appUrl)}</a>
        </p>
      </div>
    </div>
  `;
  return sendEmail(unique.join(', '), subject, html);
}

module.exports = {
  resolveEmailsSetor,
  enviarEmailDisparoSetorial,
  enviarEmailParecerEmitidoAdmin,
  enviarEmailCobrancaPrazoRevisao,
  enviarEmailPublicacaoContrato,
  enviarEmailNovaSolicitacaoGestor,
  enviarEmailParaJuridicoTerceirizado,
  enviarEmailComentarioRevisao
};
