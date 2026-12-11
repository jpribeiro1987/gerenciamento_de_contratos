const fs = require('fs');
const path = require('path');
const archiver = require('archiver');
const cron = require('node-cron');
const prisma = require('../prisma');
const { sendEmail } = require('./emailService');
const { logAudit } = require('./auditService');

const BACKUPS_DIR = path.resolve(__dirname, '../../backups');
const DB_PATH = path.resolve(__dirname, '../../prisma/dev.db');
const UPLOADS_PATH = path.resolve(__dirname, '../../uploads');

let currentBackupCronTask = null;
let backupInProgress = false;

fs.mkdirSync(BACKUPS_DIR, { recursive: true });

function isSafeBackupFilename(name) {
  return /^auto_backup_[0-9]{4}-[0-9]{2}-[0-9]{2}_[0-9]{2}-[0-9]{2}-[0-9]{2}\.zip$/.test(String(name || ''));
}

async function getAutoBackupSettings() {
  const keys = ['BACKUP_AUTO_ENABLED', 'BACKUP_CRON_TIME', 'BACKUP_RETENTION_DAYS'];
  const rows = await prisma.configuracao.findMany({ where: { chave: { in: keys } } });
  const map = {};
  rows.forEach(r => { map[r.chave] = r.valor; });

  return {
    enabled: map.BACKUP_AUTO_ENABLED !== 'false', // ativo por padrão
    time: map.BACKUP_CRON_TIME || '03:00',
    retentionDays: Math.max(1, Math.min(365, parseInt(map.BACKUP_RETENTION_DAYS || '15', 10) || 15))
  };
}

function listAutoBackups() {
  fs.mkdirSync(BACKUPS_DIR, { recursive: true });
  const entries = fs.readdirSync(BACKUPS_DIR, { withFileTypes: true });
  return entries
    .filter(e => e.isFile() && e.name.endsWith('.zip'))
    .map(e => {
      const fullPath = path.join(BACKUPS_DIR, e.name);
      const stat = fs.statSync(fullPath);
      return {
        filename: e.name,
        sizeBytes: stat.size,
        createdAt: stat.mtime.toISOString()
      };
    })
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
}

function resolveAutoBackupPath(filename) {
  const clean = path.basename(String(filename || ''));
  if (!clean.endsWith('.zip') || clean.includes('..') || clean.includes('/') || clean.includes('\\')) {
    throw new Error('Nome de arquivo de backup inválido.');
  }
  const full = path.resolve(BACKUPS_DIR, clean);
  if (!full.startsWith(BACKUPS_DIR + path.sep)) {
    throw new Error('Caminho de backup inválido.');
  }
  return full;
}

async function applyRetention(retentionDays) {
  const cutoffMs = Date.now() - retentionDays * 24 * 60 * 60 * 1000;
  const files = listAutoBackups();
  let removed = 0;

  // Sempre preserva pelo menos o backup mais recente
  for (let i = 1; i < files.length; i++) {
    const f = files[i];
    if (new Date(f.createdAt).getTime() < cutoffMs) {
      try {
        fs.unlinkSync(resolveAutoBackupPath(f.filename));
        removed += 1;
      } catch (err) {
        console.warn('[AutoBackup] Falha ao remover backup antigo:', f.filename, err.message);
      }
    }
  }
  return removed;
}

async function notifyAdminBackupFailure(errorMessage) {
  try {
    const admins = await prisma.usuario.findMany({ where: { perfil: 'ADMIN' }, select: { email: true } });
    const emails = [...new Set(admins.map(a => a.email).filter(Boolean))].join(',');
    if (!emails) return;
    await sendEmail(
      emails,
      '[ALERTA] Falha no Backup Automático - Gestão de Contratos',
      `<h3>Falha ao executar o backup automático agendado</h3>
       <p>Data/Hora: ${new Date().toLocaleString('pt-BR')}</p>
       <p><b>Erro:</b> ${String(errorMessage || 'Erro desconhecido').replace(/</g, '&lt;')}</p>
       <p>Verifique o espaço em disco e os logs do servidor.</p>`
    );
  } catch (err) {
    console.warn('[AutoBackup] Não foi possível notificar Admin por e-mail:', err.message);
  }
}

async function runAutomaticBackup({ trigger = 'CRON', req = null } = {}) {
  if (backupInProgress) {
    throw new Error('Já existe um backup automático em andamento.');
  }
  backupInProgress = true;
  fs.mkdirSync(BACKUPS_DIR, { recursive: true });

  const now = new Date();
  const pad = n => String(n).padStart(2, '0');
  const stamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}_${pad(now.getHours())}-${pad(now.getMinutes())}-${pad(now.getSeconds())}`;
  const filename = `auto_backup_${stamp}.zip`;
  const targetPath = path.join(BACKUPS_DIR, filename);

  try {
    try {
      await prisma.$queryRawUnsafe('PRAGMA wal_checkpoint(TRUNCATE);');
    } catch (err) {
      console.warn('[AutoBackup] Aviso no wal_checkpoint:', err.message);
    }

    await new Promise((resolve, reject) => {
      const output = fs.createWriteStream(targetPath);
      const archive = archiver('zip', { zlib: { level: 6 } });

      output.on('close', resolve);
      output.on('error', reject);
      archive.on('error', reject);

      archive.pipe(output);

      if (fs.existsSync(DB_PATH)) {
        archive.file(DB_PATH, { name: 'dev.db' });
      }
      if (fs.existsSync(UPLOADS_PATH)) {
        archive.directory(UPLOADS_PATH, 'uploads');
      }

      archive.finalize();
    });

    const stat = fs.statSync(targetPath);
    const settings = await getAutoBackupSettings();
    const removedOld = await applyRetention(settings.retentionDays);

    await logAudit({
      req,
      acao: 'BACKUP',
      entidade: 'BACKUP',
      entidadeId: filename,
      resumo: `Backup automático (${trigger}) gerado: ${filename} (${(stat.size / (1024 * 1024)).toFixed(2)} MB)`,
      detalhes: { trigger, sizeBytes: stat.size, removedOld, retentionDays: settings.retentionDays }
    });

    console.log(`[AutoBackup] Concluído: ${filename} (${(stat.size / (1024 * 1024)).toFixed(2)} MB), removidos antigos: ${removedOld}`);
    return { filename, sizeBytes: stat.size, createdAt: stat.mtime.toISOString(), removedOld };
  } catch (err) {
    console.error('[AutoBackup] Erro ao gerar backup automático:', err);
    if (fs.existsSync(targetPath)) {
      try { fs.unlinkSync(targetPath); } catch { /* ignore */ }
    }
    await logAudit({
      req,
      acao: 'BACKUP_ERRO',
      entidade: 'BACKUP',
      resumo: `Falha no backup automático (${trigger}): ${err.message}`
    });
    if (trigger === 'CRON') {
      await notifyAdminBackupFailure(err.message);
    }
    throw err;
  } finally {
    backupInProgress = false;
  }
}

async function scheduleAutoBackupJob(timeString = null, enabledOverride = null) {
  if (currentBackupCronTask) {
    currentBackupCronTask.stop();
    currentBackupCronTask = null;
  }

  const settings = await getAutoBackupSettings();
  const enabled = enabledOverride !== null ? enabledOverride : settings.enabled;
  const time = timeString || settings.time || '03:00';

  if (!enabled) {
    console.log('[AutoBackup] Backup automático agendado está desativado.');
    return;
  }

  const [hourStr, minuteStr] = String(time).split(':');
  const hour = Math.max(0, Math.min(23, parseInt(hourStr, 10) || 3));
  const minute = Math.max(0, Math.min(59, parseInt(minuteStr, 10) || 0));
  const expr = `${minute} ${hour} * * *`;

  console.log(`[AutoBackup] Agendando backup automático diário para ${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')} (${expr})`);

  currentBackupCronTask = cron.schedule(expr, async () => {
    try {
      await runAutomaticBackup({ trigger: 'CRON' });
    } catch {
      // Erro já logado e notificado dentro de runAutomaticBackup
    }
  }, {
    timezone: 'America/Sao_Paulo'
  });
}

module.exports = {
  BACKUPS_DIR,
  isSafeBackupFilename,
  getAutoBackupSettings,
  listAutoBackups,
  resolveAutoBackupPath,
  runAutomaticBackup,
  scheduleAutoBackupJob
};
