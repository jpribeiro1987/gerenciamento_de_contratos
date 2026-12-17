const express = require('express');
const router = express.Router();
const { sendEmail } = require('../services/emailService');
const { scheduleAlertJob } = require('../services/alertJob');
const { scheduleAutoBackupJob } = require('../services/autoBackupService');
const { authenticateToken, requireRoles, requireAdminModules } = require('../middleware/auth');
const { logAudit } = require('../services/auditService');
const { syncOficioImplantationNumber } = require('../services/oficioService');

const prisma = require('../prisma');

const SENSITIVE_CONFIG_KEYS = new Set(['SMTP_HOST', 'SMTP_PORT', 'SMTP_USER', 'SMTP_PASS', 'SMTP_FROM']);
const MASKED_PASSWORD = '********';

router.use(authenticateToken);

// Get SMTP config (ADMIN only, password masked)
router.get('/smtp', requireRoles('ADMIN'), requireAdminModules('configuracoes'), async (req, res) => {
  try {
    const configs = await prisma.configuracao.findMany({
      where: { chave: { in: ['SMTP_HOST', 'SMTP_PORT', 'SMTP_USER', 'SMTP_PASS', 'SMTP_FROM'] } }
    });
    const smtp = {};
    configs.forEach(c => { smtp[c.chave] = c.valor; });

    res.json({
      SMTP_HOST: smtp.SMTP_HOST || '',
      SMTP_PORT: smtp.SMTP_PORT || '587',
      SMTP_USER: smtp.SMTP_USER || '',
      SMTP_PASS: smtp.SMTP_PASS ? MASKED_PASSWORD : '',
      SMTP_PASS_CONFIGURED: Boolean(smtp.SMTP_PASS),
      SMTP_FROM: smtp.SMTP_FROM || ''
    });
  } catch (error) {
    res.status(500).json({ error: 'Erro ao buscar configurações SMTP do banco' });
  }
});

// Save SMTP config (ADMIN only; keeps stored SMTP_PASS if masked placeholder is sent)
router.post('/smtp', requireRoles('ADMIN'), requireAdminModules('configuracoes'), async (req, res) => {
  const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, SMTP_FROM } = req.body;

  try {
    const data = { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_FROM };
    if (SMTP_PASS !== undefined && SMTP_PASS !== MASKED_PASSWORD && SMTP_PASS !== '') {
      data.SMTP_PASS = SMTP_PASS;
    }

    for (const key of Object.keys(data)) {
      if (data[key] !== undefined) {
        await prisma.configuracao.upsert({
          where: { chave: key },
          update: { valor: String(data[key]) },
          create: { chave: key, valor: String(data[key]) }
        });
      }
    }
    await logAudit({ req, acao: 'UPDATE', entidade: 'CONFIG', resumo: 'Configurações SMTP atualizadas' });
    res.json({ success: true, message: 'Configurações SMTP salvas com sucesso' });
  } catch (error) {
    console.error('[Config] Erro ao salvar SMTP:', error);
    res.status(500).json({ error: 'Erro ao salvar configurações SMTP no banco' });
  }
});

// Test SMTP config (ADMIN only)
router.post('/smtp/test', requireRoles('ADMIN'), requireAdminModules('configuracoes'), async (req, res) => {
  const { email } = req.body;
  if (!email) {
    return res.status(400).json({ error: 'E-mail de destino não fornecido' });
  }

  try {
    const result = await sendEmail(
      email,
      'Teste de Configuração SMTP - Controle de Contratos',
      '<h2>Sucesso!</h2><p>Sua configuração de SMTP está funcionando corretamente.</p>'
    );

    if (result?.success) {
      res.json({ success: true, message: 'E-mail de teste enviado com sucesso!' });
    } else {
      res.status(500).json({ error: result?.error || 'Falha ao enviar e-mail. Verifique o console do servidor.' });
    }
  } catch (error) {
    res.status(500).json({ error: 'Erro de conexão SMTP: ' + error.message });
  }
});

// Get general non-sensitive configurations (authenticated users; strips SMTP secrets)
router.get('/', async (req, res) => {
  try {
    const configs = await prisma.configuracao.findMany();
    const configMap = {};
    configs.forEach(c => {
      if (!SENSITIVE_CONFIG_KEYS.has(c.chave)) {
        configMap[c.chave] = c.valor;
      }
    });
    res.json(configMap);
  } catch (error) {
    res.status(500).json({ error: 'Erro ao buscar configurações' });
  }
});

async function handleSaveGeneralConfig(req, res) {
  try {
    const data = req.body || {};
    const keys = Object.keys(data);

    const hasImplantationNumber = data.oficioProximoNumeroImplantacao !== undefined
      && data.oficioProximoNumeroImplantacao !== null
      && String(data.oficioProximoNumeroImplantacao).trim() !== '';

    for (const key of keys) {
      if (SENSITIVE_CONFIG_KEYS.has(key)) continue; // SMTP só via /api/config/smtp
      if (key === 'oficioProximoNumeroImplantacao') continue;
      let valToSave = String(data[key]);
      if (key === 'oficioDigitos') {
        const n = parseInt(data[key], 10);
        valToSave = String(Number.isNaN(n) ? 3 : Math.max(2, Math.min(6, n)));
      } else if (key === 'oficioNumeroInicial') {
        const n = parseInt(data[key], 10);
        valToSave = String(Number.isNaN(n) ? 0 : Math.max(0, Math.min(999999, n)));
      }
      await prisma.configuracao.upsert({
        where: { chave: key },
        update: { valor: valToSave },
        create: { chave: key, valor: valToSave }
      });
    }

    let oficioSyncResult = null;
    if (hasImplantationNumber) {
      oficioSyncResult = await syncOficioImplantationNumber({
        proximoNumeroInicial: data.oficioProximoNumeroImplantacao,
        oficioReiniciarAnualmente: data.oficioReiniciarAnualmente
      });
      if (oficioSyncResult.error) {
        return res.status(400).json({ error: oficioSyncResult.error });
      }
    }

    if (data.ALERT_CRON_TIME) {
      await scheduleAlertJob(data.ALERT_CRON_TIME);
    }
    if (data.BACKUP_CRON_TIME !== undefined || data.BACKUP_AUTO_ENABLED !== undefined) {
      await scheduleAutoBackupJob(
        data.BACKUP_CRON_TIME || null,
        data.BACKUP_AUTO_ENABLED !== undefined ? data.BACKUP_AUTO_ENABLED !== 'false' && data.BACKUP_AUTO_ENABLED !== false : null
      );
    }

    await logAudit({ req, acao: 'UPDATE', entidade: 'CONFIG', resumo: `Configurações atualizadas: ${keys.filter(k => !SENSITIVE_CONFIG_KEYS.has(k)).join(', ')}` });

    res.json({
      message: 'Configurações atualizadas',
      ...(oficioSyncResult ? { oficioSequencia: oficioSyncResult } : {})
    });
  } catch (error) {
    console.error('[Config] Erro ao atualizar configurações:', error);
    res.status(500).json({ error: 'Erro ao atualizar configurações' });
  }
}

// Update general configurations (ADMIN only — aceita PUT e POST para compatibilidade)
router.put('/', requireRoles('ADMIN'), requireAdminModules('configuracoes'), handleSaveGeneralConfig);
router.post('/', requireRoles('ADMIN'), requireAdminModules('configuracoes'), handleSaveGeneralConfig);

module.exports = router;
