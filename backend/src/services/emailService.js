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

function extractDomainFromEmail(addr) {
  if (!addr) return null;
  const match = String(addr).match(/@([a-z0-9.-]+\.[a-z]{2,})/i);
  return match ? match[1].toLowerCase() : null;
}

function wrapHtmlDocument(html) {
  const raw = String(html || '');
  if (/<!doctype\s+html/i.test(raw) || /<html[\s>]/i.test(raw)) {
    return raw;
  }
  return `<!DOCTYPE html>\n<html lang="pt-BR">\n<head><meta charset="UTF-8"></head>\n<body style="margin:0;padding:16px;background-color:#f8fafc;">\n${raw}\n</body>\n</html>`;
}

function htmlToPlainText(html) {
  return String(html || '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|tr|li|h[1-6])>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#0?39;/gi, "'")
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

function isPolicyRejectionError(error) {
  const msg = String(error?.message || error || '');
  const code = Number(error?.responseCode || 0);
  return code === 554 || /554\s+5\.7\.1|rejected for policy reason/i.test(msg);
}

function escapeRegex(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function buildPolicySafeHtmlVariants(html, baseUrl) {
  const normalizedBase = normalizeBaseUrl(baseUrl);
  const hostOnly = normalizedBase.replace(/^https?:\/\//i, '');
  const baseEsc = escapeRegex(normalizedBase);
  const variants = [];

  // Variante 1: remove query strings (?esclarecimentoId=..., ?revisaoId=...) e barra final dos links do domínio interno,
  // mantendo o formato exato (<a href="http://sg.hsa">sg.hsa</a>) aceito por filtros SMTP rígidos (ex.: UHServer/UOL Host).
  const variant1 = String(html || '')
    .replace(new RegExp(`href=(["'])${baseEsc}(?:\\/[^"']*)?\\1`, 'gi'), `href=$1${normalizedBase}$1`)
    .replace(new RegExp(`${baseEsc}\\/\\?[^\\s<"']+`, 'gi'), hostOnly)
    .replace(new RegExp(`${baseEsc}\\/?(?=[\\s<]|$)`, 'gi'), hostOnly);

  if (variant1 !== html) {
    variants.push({ label: 'root-link-sem-querystring', html: variant1 });
  }

  // Variante 2: remove tags <a href="..."> do domínio interno mantendo http://sg.hsa/ em texto limpo
  const variant2 = String(html || '')
    .replace(
      new RegExp(`<a\\b[^>]*href=(["'])${baseEsc}(?:\\/[^"']*)?\\1[^>]*>([\\s\\S]*?)<\\/a>`, 'gi'),
      (_full, _q, innerText) => {
        const cleanInner = String(innerText || '').replace(/<[^>]+>/g, '').trim();
        if (!cleanInner || new RegExp(`^${baseEsc}\\/?`, 'i').test(cleanInner) || cleanInner.toLowerCase() === hostOnly.toLowerCase()) {
          return `<b>${normalizedBase}/</b>`;
        }
        return `<b>${cleanInner}</b> (acesse: <b>${normalizedBase}/</b>)`;
      }
    )
    .replace(new RegExp(`${baseEsc}\\/\\?[^\\s<"']+`, 'gi'), `${normalizedBase}/`);

  if (variant2 !== html && variant2 !== variant1) {
    variants.push({ label: 'endereco-texto-limpo', html: variant2 });
  }

  // Variante 3: último recurso sem esquema http:// caso o filtro bloqueie qualquer URL literal com TLD privado
  const variant3 = variant2
    .replace(new RegExp(`${baseEsc}\\/?`, 'gi'), hostOnly);

  if (variant3 !== html && variant3 !== variant1 && variant3 !== variant2) {
    variants.push({ label: 'dominio-sem-esquema', html: variant3 });
  }

  return variants;
}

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

  const fromAddress = (SMTP_FROM && SMTP_FROM.trim()) || (SMTP_USER && SMTP_USER.trim()) || '"Controle de Contratos" <nao-responda@hospital.com>';
  const senderDomain = extractDomainFromEmail(fromAddress) || extractDomainFromEmail(SMTP_USER);

  const transportConfig = {
    host: SMTP_HOST,
    port: parseInt(SMTP_PORT || '587', 10),
    secure: SMTP_PORT === '465',
    auth: {
      user: SMTP_USER,
      pass: SMTP_PASS,
    },
  };
  if (senderDomain) {
    transportConfig.name = senderDomain;
  }

  const buildMailOptions = (rawHtml) => {
    const wrappedHtml = wrapHtmlDocument(rawHtml);
    const mailOptions = {
      from: fromAddress,
      to,
      subject,
      html: wrappedHtml,
      text: options.text || htmlToPlainText(wrappedHtml),
    };
    if (options.cc) mailOptions.cc = options.cc;
    if (Array.isArray(options.attachments) && options.attachments.length > 0) {
      mailOptions.attachments = options.attachments;
    }
    return mailOptions;
  };

  try {
    const transporter = nodemailer.createTransport(transportConfig);

    try {
      const info = await transporter.sendMail(buildMailOptions(html));
      console.log(`E-mail enviado: ${info.messageId}`);
      return { success: true, error: null };
    } catch (firstError) {
      if (!isPolicyRejectionError(firstError)) {
        throw firstError;
      }

      console.warn(`[SMTP] Mensagem recusada por política (${firstError.message}). Tentando fallback compatível com antispam...`);
      const baseUrl = await getAppBaseUrl();
      const variants = buildPolicySafeHtmlVariants(html, baseUrl);
      let lastError = firstError;

      for (const variant of variants) {
        try {
          const info = await transporter.sendMail(buildMailOptions(variant.html));
          console.log(`E-mail enviado via fallback (${variant.label}): ${info.messageId}`);
          return { success: true, error: null };
        } catch (retryError) {
          lastError = retryError;
          if (!isPolicyRejectionError(retryError)) {
            throw retryError;
          }
          console.warn(`[SMTP] Fallback (${variant.label}) também recusado por política: ${retryError.message}`);
        }
      }

      throw lastError;
    }
  } catch (error) {
    console.error('Erro ao enviar e-mail SMTP:', error);
    return { success: false, error: error.message || 'Erro desconhecido ao enviar e-mail' };
  }
};

module.exports = {
  DEFAULT_APP_BASE_URL,
  normalizeBaseUrl,
  getAppBaseUrl,
  wrapHtmlDocument,
  htmlToPlainText,
  isPolicyRejectionError,
  buildPolicySafeHtmlVariants,
  sendEmail
};
