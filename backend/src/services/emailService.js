const nodemailer = require('nodemailer');
const prisma = require('../prisma');

const DEFAULT_APP_BASE_URL = 'http://sg.hsa';

function normalizeBaseUrl(rawUrl) {
  if (!rawUrl || !String(rawUrl).trim()) return DEFAULT_APP_BASE_URL;
  let trimmed = String(rawUrl).trim().replace(/\/+$/, '');
  if (!/^https?:\/\//i.test(trimmed)) {
    trimmed = `http://${trimmed}`;
  }
  return trimmed;
}

const getAppBaseUrl = async () => {
  try {
    const cfg = await prisma.configuracao.findUnique({ where: { chave: 'APP_BASE_URL' } });
    if (cfg?.valor && cfg.valor.trim()) {
      return normalizeBaseUrl(cfg.valor);
    }
  } catch {
    // ignore
  }
  if (process.env.APP_BASE_URL && process.env.APP_BASE_URL.trim()) {
    return normalizeBaseUrl(process.env.APP_BASE_URL);
  }
  return DEFAULT_APP_BASE_URL;
};

const sendEmail = async (to, subject, html, options = {}) => {
  // Buscar configs SMTP no banco de dados (ignorando o .env)
  const configs = await prisma.configuracao.findMany({
    where: { chave: { in: ['SMTP_HOST', 'SMTP_PORT', 'SMTP_USER', 'SMTP_PASS', 'SMTP_FROM'] } }
  });
  
  const smtp = {};
  configs.forEach(c => { smtp[c.chave] = c.valor; });

  const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, SMTP_FROM } = smtp;

  // Se o SMTP_HOST estiver vazio, falhar o envio para não registrar falso positivo
  if (!SMTP_HOST) {
    console.log(`\n--- [TESTE] Tentativa de envio de E-MAIL abortada (SMTP não configurado) ---`);
    return { success: false, error: 'Configurações SMTP ausentes no banco de dados' };
  }

  try {
    const transporter = nodemailer.createTransport({
      host: SMTP_HOST,
      port: parseInt(SMTP_PORT || '587', 10),
      secure: SMTP_PORT === '465',
      auth: {
        user: SMTP_USER,
        pass: SMTP_PASS,
      },
    });

    const mailOptions = {
      from: SMTP_FROM || '"Controle de Contratos" <nao-responda@hospital.com>',
      to,
      subject,
      html,
    };
    if (options.cc) mailOptions.cc = options.cc;
    if (Array.isArray(options.attachments) && options.attachments.length > 0) {
      mailOptions.attachments = options.attachments;
    }

    const info = await transporter.sendMail(mailOptions);

    console.log(`E-mail enviado: ${info.messageId}`);
    return { success: true, error: null };
  } catch (error) {
    console.error('Erro ao enviar e-mail SMTP:', error);
    return { success: false, error: error.message || 'Erro desconhecido ao enviar e-mail' };
  }
};

module.exports = {
  DEFAULT_APP_BASE_URL,
  normalizeBaseUrl,
  getAppBaseUrl,
  sendEmail
};
