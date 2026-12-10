const cron = require('node-cron');
const prisma = require('../prisma');
const { sendEmail } = require('./emailService');
const { ensureInitialEmailsSnapshot, resolveEmailsCobranca } = require('./cobrancaHelper');
const { getEntityInfo, enviarEmailCobrancaEsclarecimento } = require('./esclarecimentoEmailService');

let currentCronTask = null;

async function scheduleAlertJob(timeString = "06:00") {
  if (currentCronTask) {
    currentCronTask.stop();
  }

  const [hour, minute] = timeString.split(':');
  const cronExpression = `${parseInt(minute, 10)} ${parseInt(hour, 10)} * * *`;

  console.log(`[AlertJob] Agendando verificação diária para as ${timeString} (${cronExpression})`);
  
  currentCronTask = cron.schedule(cronExpression, async () => {
    console.log(`[AlertJob] Executando verificação diária... (${new Date().toLocaleString()})`);
    await checkContractsAndAlert();
    await checkIttsAndAlert();
    await checkDocumentosAndAlert();
    await checkEsclarecimentosAndAlert();
  }, {
    timezone: "America/Sao_Paulo"
  });
}

async function checkContractsAndAlert() {
  try {
    const sectorMap = await ensureInitialEmailsSnapshot();
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const activeContracts = await prisma.contrato.findMany({
      where: {
        status: { in: ['VIGENTE', 'A_VENCER', 'VENCIDO'] },
        data_vigencia_fim: { not: null }
      },
      select: {
        id: true,
        empresa: true,
        setorId: true,
        status: true,
        data_vigencia_fim: true,
        dias_alerta: true,
        emails_cobranca: true,
        setor: { select: { id: true, nome: true } }
      }
    });

    for (const contract of activeContracts) {
      if (!contract.data_vigencia_fim) continue;

      const diffTime = contract.data_vigencia_fim.getTime() - today.getTime();
      const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));

      if (diffDays <= contract.dias_alerta) {
        if (contract.status === 'VIGENTE' && diffDays >= 0) {
          await prisma.contrato.update({
            where: { id: contract.id },
            data: { status: 'A_VENCER' }
          });
        } else if (contract.status !== 'VENCIDO' && diffDays < 0) {
          await prisma.contrato.update({
            where: { id: contract.id },
            data: { status: 'VENCIDO' }
          });
        }

        const lastAlert = await prisma.historicoAlerta.findFirst({
          where: { 
            contratoId: contract.id,
            status_envio: 'SUCESSO'
          },
          orderBy: { data_envio: 'desc' }
        });

        let shouldSend = !lastAlert || (new Date().getTime() - lastAlert.data_envio.getTime()) > (23 * 60 * 60 * 1000);

        if (shouldSend) {
          console.log(`[AlertJob] Enviando alerta para o contrato ${contract.id} (${contract.empresa})`);
          const effectiveEmails = resolveEmailsCobranca(contract, sectorMap);
          const emails = effectiveEmails ? effectiveEmails.split(',').map(e => e.trim()).filter(e => e) : [];
          
          const uniqueEmails = [...new Set(emails)].join(',');
          if (!uniqueEmails) {
            console.log(`[AlertJob] Nenhum e-mail de cobrança configurado para o contrato ${contract.id}. Pulando envio.`);
            continue;
          }
          
          const configSubject = await prisma.configuracao.findUnique({ where: { chave: 'EMAIL_TEMPLATE_SUBJECT_CONTRATO' } });
          const configBody = await prisma.configuracao.findUnique({ where: { chave: 'EMAIL_TEMPLATE_BODY_CONTRATO' } });

          let subject = configSubject?.valor || `Alerta de Vencimento: Contrato {{empresa}}`;
          let html = configBody?.valor || `<p>O contrato com a empresa <b>{{empresa}}</b> (Setor: {{setor}}) vencerá em {{dias}} dias, no dia {{data_vencimento}}.</p><p>Por favor, providencie a renovação.</p>`;

          const dataFormatada = contract.data_vigencia_fim.toLocaleDateString('pt-BR');
          
          const diasAbs = Math.abs(diffDays);
          const prazoTexto = diffDays > 0 ? `vencerá em ${diasAbs} dias` :
                             diffDays === 0 ? `vence hoje` :
                             `venceu há ${diasAbs} dias`;

          subject = subject
            .replace(/vencer[áa] em {{dias}} dias/gi, prazoTexto)
            .replace(/{{tipo}}/g, 'Contrato')
            .replace(/{{empresa}}/g, contract.empresa)
            .replace(/{{setor}}/g, contract.setor.nome)
            .replace(/{{dias}}/g, diasAbs)
            .replace(/{{prazo_texto}}/g, prazoTexto)
            .replace(/{{data_vencimento}}/g, dataFormatada)
            .replace(/{{status_vencimento}}/g, diffDays >= 0 ? 'VENCERÁ EM' : 'VENCEU HÁ');

          html = html
            .replace(/vencer[áa] em {{dias}} dias/gi, prazoTexto)
            .replace(/{{tipo}}/g, 'Contrato')
            .replace(/{{empresa}}/g, contract.empresa)
            .replace(/{{setor}}/g, contract.setor.nome)
            .replace(/{{dias}}/g, diasAbs)
            .replace(/{{prazo_texto}}/g, prazoTexto)
            .replace(/{{data_vencimento}}/g, dataFormatada)
            .replace(/{{status_vencimento}}/g, diffDays >= 0 ? 'VENCERÁ EM' : 'VENCEU HÁ');

          const { success, error } = await sendEmail(uniqueEmails, subject, html);

          await prisma.historicoAlerta.create({
            data: {
              contratoId: contract.id,
              destinatarios: uniqueEmails,
              status_envio: success ? 'SUCESSO' : 'ERRO',
              erro: error
            }
          });
        } else {
          console.log(`[AlertJob] Pulando contrato ${contract.id} (${contract.empresa}) - Alerta diário já enviado hoje.`);
        }
      }
    }
  } catch (err) {
    console.error('Error running alert job:', err);
  }
}

async function checkIttsAndAlert() {
  try {
    const sectorMap = await ensureInitialEmailsSnapshot();
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const activeItts = await prisma.itt.findMany({
      where: {
        status: { in: ['VIGENTE', 'A_VENCER', 'VENCIDO'] },
        data_vigencia_fim: { not: null }
      },
      select: {
        id: true,
        titulo: true,
        setorId: true,
        status: true,
        data_vigencia_fim: true,
        dias_alerta: true,
        emails_cobranca: true,
        setor: { select: { id: true, nome: true } }
      }
    });

    for (const itt of activeItts) {
      if (!itt.data_vigencia_fim) continue;

      const diffTime = itt.data_vigencia_fim.getTime() - today.getTime();
      const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));

      if (diffDays <= 90) {
        if (itt.status === 'VIGENTE' && diffDays >= 0) {
          await prisma.itt.update({
            where: { id: itt.id },
            data: { status: 'A_VENCER' }
          });
        } else if (itt.status !== 'VENCIDO' && diffDays < 0) {
          await prisma.itt.update({
            where: { id: itt.id },
            data: { status: 'VENCIDO' }
          });
        }

        const lastAlert = await prisma.historicoAlertaItt.findFirst({
          where: { 
            ittId: itt.id,
            status_envio: 'SUCESSO'
          },
          orderBy: { data_envio: 'desc' }
        });

        let shouldSend = false;
        const nowMs = Date.now();
        const oneDayMs = 23 * 60 * 60 * 1000;

        if (diffDays > 30) {
          // Entre 90 e 31 dias antes: dispara nos marcos de 90 e 60 dias (ou a cada 30 dias / primeira vez)
          const isMarker = (diffDays === 90 || diffDays === 60);
          if (isMarker) {
            shouldSend = !lastAlert || (nowMs - lastAlert.data_envio.getTime()) > oneDayMs;
          } else if (!lastAlert) {
            shouldSend = true;
          } else {
            shouldSend = (nowMs - lastAlert.data_envio.getTime()) > (30 * 24 * 60 * 60 * 1000);
          }
        } else {
          // A partir dos 30 dias antes do vencimento (diffDays <= 30, inclusive após vencida): cobrança diária contínua até regularização
          shouldSend = !lastAlert || (nowMs - lastAlert.data_envio.getTime()) > oneDayMs;
        }

        if (shouldSend) {
          console.log(`[AlertJob] Enviando alerta para ITT ${itt.id} (${itt.titulo})`);
          const effectiveEmails = resolveEmailsCobranca(itt, sectorMap);
          const emails = effectiveEmails ? effectiveEmails.split(',').map(e => e.trim()).filter(e => e) : [];
          const uniqueEmails = [...new Set(emails)].join(',');
          if (!uniqueEmails) {
            console.log(`[AlertJob] Nenhum e-mail de cobrança configurado para a ITT ${itt.id}. Pulando envio.`);
            continue;
          }
          
          const configSubject = await prisma.configuracao.findUnique({ where: { chave: 'EMAIL_TEMPLATE_SUBJECT_ITT' } });
          const configBody = await prisma.configuracao.findUnique({ where: { chave: 'EMAIL_TEMPLATE_BODY_ITT' } });

          let subject = configSubject?.valor || `Alerta de Vencimento: ITT {{empresa}}`;
          let html = configBody?.valor || `<p>A Instrução Técnica <b>{{empresa}}</b> (Setor: {{setor}}) tem revisão/vencimento em {{dias}} dias, no dia {{data_vencimento}}.</p><p>Por favor, providencie a revisão.</p>`;

          const dataFormatada = itt.data_vigencia_fim.toLocaleDateString('pt-BR', { timeZone: 'UTC' });
          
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
            .replace(/{{status_vencimento}}/g, diffDays >= 0 ? 'VENCERÁ EM' : 'VENCEU HÁ');

          html = html
            .replace(/tem revisão\/vencimento em {{dias}} dias/gi, prazoTexto)
            .replace(/vencer[áa] em {{dias}} dias/gi, prazoTexto)
            .replace(/{{tipo}}/g, 'Instrução Técnica (ITT)')
            .replace(/{{empresa}}/g, itt.titulo)
            .replace(/{{setor}}/g, itt.setor.nome)
            .replace(/{{dias}}/g, diasAbs)
            .replace(/{{prazo_texto}}/g, prazoTexto)
            .replace(/{{data_vencimento}}/g, dataFormatada)
            .replace(/{{status_vencimento}}/g, diffDays >= 0 ? 'VENCERÁ EM' : 'VENCEU HÁ');

          const { success, error } = await sendEmail(uniqueEmails, subject, html);

          await prisma.historicoAlertaItt.create({
            data: {
              ittId: itt.id,
              destinatarios: uniqueEmails,
              status_envio: success ? 'SUCESSO' : 'ERRO',
              erro: error
            }
          });
        } else {
          console.log(`[AlertJob] Pulando ITT ${itt.id} (${itt.titulo}) - E-mail já enviado recentemente ou fora da data alvo.`);
        }
      }
    }
  } catch (err) {
    console.error('Error running ITT alert job:', err);
  }
}

async function checkDocumentosAndAlert() {
  try {
    const sectorMap = await ensureInitialEmailsSnapshot();
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const activeDocs = await prisma.documento.findMany({
      where: {
        status: { in: ['VIGENTE', 'A_VENCER', 'VENCIDO'] },
        data_vigencia_fim: { not: null }
      },
      select: {
        id: true,
        titulo: true,
        setorId: true,
        status: true,
        data_vigencia_fim: true,
        dias_alerta: true,
        emails_cobranca: true,
        setor: { select: { id: true, nome: true } }
      }
    });

    for (const doc of activeDocs) {
      if (!doc.data_vigencia_fim) continue;

      const diffTime = doc.data_vigencia_fim.getTime() - today.getTime();
      const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));

      if (diffDays <= doc.dias_alerta) {
        if (doc.status === 'VIGENTE' && diffDays >= 0) {
          await prisma.documento.update({
            where: { id: doc.id },
            data: { status: 'A_VENCER' }
          });
        } else if (doc.status !== 'VENCIDO' && diffDays < 0) {
          await prisma.documento.update({
            where: { id: doc.id },
            data: { status: 'VENCIDO' }
          });
        }

        const lastAlert = await prisma.historicoAlertaDocumento.findFirst({
          where: { 
            documentoId: doc.id,
            status_envio: 'SUCESSO'
          },
          orderBy: { data_envio: 'desc' }
        });

        let shouldSend = !lastAlert || (new Date().getTime() - lastAlert.data_envio.getTime()) > (23 * 60 * 60 * 1000);

        if (shouldSend) {
          console.log(`[AlertJob] Enviando alerta para Documento ${doc.id} (${doc.titulo})`);
          const effectiveEmails = resolveEmailsCobranca(doc, sectorMap);
          const emails = effectiveEmails ? effectiveEmails.split(',').map(e => e.trim()).filter(e => e) : [];
          const uniqueEmails = [...new Set(emails)].join(',');
          if (!uniqueEmails) {
            console.log(`[AlertJob] Nenhum e-mail de cobrança configurado para o documento ${doc.id}. Pulando envio.`);
            continue;
          }
          
          const configSubject = await prisma.configuracao.findUnique({ where: { chave: 'EMAIL_TEMPLATE_SUBJECT_DOC' } });
          const configBody = await prisma.configuracao.findUnique({ where: { chave: 'EMAIL_TEMPLATE_BODY_DOC' } });

          let subject = configSubject?.valor || `Alerta de Vencimento: Documento {{empresa}}`;
          let html = configBody?.valor || `<p>O Documento <b>{{empresa}}</b> (Setor: {{setor}}) vencerá em {{dias}} dias, no dia {{data_vencimento}}.</p><p>Por favor, providencie a renovação.</p>`;

          const dataFormatada = doc.data_vigencia_fim.toLocaleDateString('pt-BR', { timeZone: 'UTC' });
          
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
            .replace(/{{status_vencimento}}/g, diffDays >= 0 ? 'VENCERÁ EM' : 'VENCEU HÁ');

          html = html
            .replace(/vencer[áa] em {{dias}} dias/gi, prazoTexto)
            .replace(/{{tipo}}/g, 'Documento/CND')
            .replace(/{{empresa}}/g, doc.titulo)
            .replace(/{{setor}}/g, doc.setor.nome)
            .replace(/{{dias}}/g, diasAbs)
            .replace(/{{prazo_texto}}/g, prazoTexto)
            .replace(/{{data_vencimento}}/g, dataFormatada)
            .replace(/{{status_vencimento}}/g, diffDays >= 0 ? 'VENCERÁ EM' : 'VENCEU HÁ');

          const { success, error } = await sendEmail(uniqueEmails, subject, html);

          await prisma.historicoAlertaDocumento.create({
            data: {
              documentoId: doc.id,
              destinatarios: uniqueEmails,
              status_envio: success ? 'SUCESSO' : 'ERRO',
              erro: error
            }
          });
        } else {
          console.log(`[AlertJob] Pulando Documento ${doc.id} (${doc.titulo}) - Alerta diário já enviado hoje.`);
        }
      }
    }
  } catch (err) {
    console.error('Error running Documento alert job:', err);
  }
}

async function checkEsclarecimentosAndAlert() {
  try {
    const abertos = await prisma.esclarecimento.findMany({
      where: { status: 'aberto' },
      orderBy: { data_solicitacao: 'asc' }
    });

    if (abertos.length === 0) return;

    const sectorMap = await ensureInitialEmailsSnapshot();
    const nowMs = Date.now();
    const minIntervalMs = 23 * 60 * 60 * 1000; // 23h para evitar duplicidade no mesmo dia

    for (const esc of abertos) {
      const entityInfo = await getEntityInfo(esc.entidade_tipo, esc.entidade_id, sectorMap);
      if (!entityInfo || entityInfo.status !== 'EM_ESCLARECIMENTO') {
        continue;
      }

      const lastSuccessLog = await prisma.esclarecimentoCobrancaLog.findFirst({
        where: {
          esclarecimentoId: esc.id,
          status_envio: 'SUCESSO',
          tipo_envio: { in: ['ABERTURA', 'COBRANCA_DIARIA', 'COBRANCA_MANUAL'] }
        },
        orderBy: { enviado_em: 'desc' }
      });

      const lastSentRef = lastSuccessLog?.enviado_em || esc.ultimo_envio_em || null;
      const shouldSend = !lastSentRef || (nowMs - new Date(lastSentRef).getTime()) > minIntervalMs;

      if (shouldSend) {
        console.log(`[AlertJob] Enviando cobrança diária de esclarecimento #${esc.id} (${entityInfo.moduloLabel}: ${entityInfo.nome})`);
        await enviarEmailCobrancaEsclarecimento(esc, 'COBRANCA_DIARIA');
      } else {
        console.log(`[AlertJob] Pulando esclarecimento #${esc.id} - Cobrança já enviada nas últimas 23h.`);
      }
    }
  } catch (err) {
    console.error('[AlertJob] Erro ao executar cobrança diária de esclarecimentos:', err);
  }
}

async function initJobs() {
  try {
    await ensureInitialEmailsSnapshot();
    const config = await prisma.configuracao.findUnique({ where: { chave: 'ALERT_CRON_TIME' } });
    const timeString = config?.valor || '06:00';
    await scheduleAlertJob(timeString);
  } catch (err) {
    console.error('Failed to init alert job:', err);
  }
}

module.exports = { checkContractsAndAlert, checkIttsAndAlert, checkDocumentosAndAlert, checkEsclarecimentosAndAlert, scheduleAlertJob, initJobs };
