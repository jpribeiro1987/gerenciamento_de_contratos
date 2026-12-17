const express = require('express');
const archiver = require('archiver');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const multer = require('multer');
const AdmZip = require('adm-zip');
const prisma = require('../prisma');
const ittsRouter = require('./itts');
const { authenticateToken, requireRoles, requireAdminModules } = require('../middleware/auth');
const { ensureEsclarecimentosSchema } = require('../services/esclarecimentoMigration');
const { ensureRevisaoContratualSchema } = require('../services/revisaoContratualMigration');
const { ensureImprovementsSchema } = require('../services/improvementsMigration');
const { ensureOficiosSchema } = require('../services/oficioMigration');
const { getStorageStats, migrateBase64AttachmentsToDisk } = require('../services/fileStorageService');
const { getAutoBackupSettings, listAutoBackups, resolveAutoBackupPath, runAutomaticBackup } = require('../services/autoBackupService');
const { logAudit } = require('../services/auditService');

const router = express.Router();

// Somente ADMIN pode gerar ou restaurar backups
router.use(authenticateToken, requireRoles('ADMIN'), requireAdminModules('configuracoes'));

const TEMP_UPLOADS_DIR = path.resolve(__dirname, '../../temp_uploads');
fs.mkdirSync(TEMP_UPLOADS_DIR, { recursive: true });

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function removeFileWithRetry(filePath, retries = 5, delayMs = 200) {
  for (let i = 0; i < retries; i++) {
    if (!fs.existsSync(filePath)) return;
    try {
      fs.unlinkSync(filePath);
      return;
    } catch (err) {
      if ((err.code === 'EBUSY' || err.code === 'EPERM') && i < retries - 1) {
        await sleep(delayMs);
      } else {
        throw err;
      }
    }
  }
}

async function copyFileWithRetry(src, dest, retries = 5, delayMs = 200) {
  for (let i = 0; i < retries; i++) {
    try {
      fs.copyFileSync(src, dest);
      return;
    } catch (err) {
      if ((err.code === 'EBUSY' || err.code === 'EPERM') && i < retries - 1) {
        await sleep(delayMs);
      } else {
        throw err;
      }
    }
  }
}

function safeExtractZip(zip, targetDir) {
  const resolvedTarget = path.resolve(targetDir);
  const targetPrefix = resolvedTarget.endsWith(path.sep) ? resolvedTarget : resolvedTarget + path.sep;

  const entries = zip.getEntries();
  for (const entry of entries) {
    const entryPath = path.resolve(resolvedTarget, entry.entryName);
    if (entryPath !== resolvedTarget && !entryPath.startsWith(targetPrefix)) {
      throw new Error(`Entrada maliciosa detectada no arquivo ZIP (Zip Slip bloqueado): ${entry.entryName}`);
    }
  }

  for (const entry of entries) {
    const entryPath = path.resolve(resolvedTarget, entry.entryName);
    if (entry.isDirectory) {
      fs.mkdirSync(entryPath, { recursive: true });
    } else {
      fs.mkdirSync(path.dirname(entryPath), { recursive: true });
      fs.writeFileSync(entryPath, entry.getData());
    }
  }
}

router.get('/', async (req, res) => {
  try {
    try {
      await prisma.$queryRawUnsafe('PRAGMA wal_checkpoint(TRUNCATE);');
    } catch (err) {
      console.warn('[Backup] Aviso ao executar wal_checkpoint:', err.message);
    }

    const date = new Date().toISOString().replace(/T/, '_').replace(/:/g, '-').split('.')[0];
    const filename = `backup_contratos_${date}.zip`;

    res.attachment(filename);
    res.setHeader('Content-Type', 'application/zip');

    const archive = archiver('zip', { zlib: { level: 9 } });

    archive.on('error', (err) => {
      console.error('Erro na compressão:', err);
      if (!res.headersSent) {
        res.status(500).json({ error: 'Erro ao gerar arquivo de backup.' });
      }
    });

    archive.pipe(res);

    const dbPath = path.join(__dirname, '../../prisma/dev.db');
    if (fs.existsSync(dbPath)) {
      archive.file(dbPath, { name: 'dev.db' });
    }

    const uploadsPath = path.join(__dirname, '../../uploads');
    if (fs.existsSync(uploadsPath)) {
      archive.directory(uploadsPath, 'uploads');
    }

    archive.finalize();
  } catch (error) {
    console.error('Erro ao gerar backup:', error);
    if (!res.headersSent) {
      res.status(500).json({ error: 'Erro ao gerar backup.' });
    }
  }
});

// Usa diskStorage em vez de memoryStorage para evitar exaustão de memória (OOM/DoS)
const upload = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => {
      fs.mkdirSync(TEMP_UPLOADS_DIR, { recursive: true });
      cb(null, TEMP_UPLOADS_DIR);
    },
    filename: (req, file, cb) => {
      cb(null, `restore_${Date.now()}_${crypto.randomBytes(6).toString('hex')}.zip`);
    }
  }),
  limits: { fileSize: 2 * 1024 * 1024 * 1024 }, // 2GB em disco
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    if (ext === '.zip' || file.mimetype === 'application/zip' || file.mimetype === 'application/x-zip-compressed') {
      cb(null, true);
    } else {
      cb(new Error('Apenas arquivos .zip são permitidos para restauração.'));
    }
  }
});

router.post('/restore', (req, res, next) => {
  upload.single('backup')(req, res, (err) => {
    if (err) return res.status(400).json({ error: err.message || 'Erro no upload do backup.' });
    next();
  });
}, async (req, res) => {
  const tempDir = path.join(__dirname, `../../temp_restore_${Date.now()}`);
  let disconnected = false;

  try {
    if (!req.file) {
      return res.status(400).json({ error: 'Nenhum arquivo de backup enviado.' });
    }

    const zip = new AdmZip(req.file.path);

    fs.mkdirSync(tempDir, { recursive: true });
    safeExtractZip(zip, tempDir);

    const dbSource = path.join(tempDir, 'dev.db');
    const uploadsSource = path.join(tempDir, 'uploads');

    if (!fs.existsSync(dbSource)) {
      return res.status(400).json({ error: 'Arquivo dev.db não encontrado no backup.' });
    }

    // Valida assinatura básica do arquivo SQLite ("SQLite format 3\0")
    const headerBuf = Buffer.alloc(16);
    const fd = fs.openSync(dbSource, 'r');
    fs.readSync(fd, headerBuf, 0, 16, 0);
    fs.closeSync(fd);
    if (headerBuf.toString('utf8', 0, 15) !== 'SQLite format 3') {
      return res.status(400).json({ error: 'Arquivo dev.db inválido no pacote de backup.' });
    }

    try {
      await prisma.$queryRawUnsafe('PRAGMA wal_checkpoint(TRUNCATE);');
      await prisma.$queryRawUnsafe('PRAGMA journal_mode = DELETE;');
    } catch (err) {
      console.warn('[Restore] Aviso ao encerrar WAL antes da restauração:', err.message);
    }

    await prisma.$disconnect();
    disconnected = true;
    await sleep(150);

    const dbTarget = path.join(__dirname, '../../prisma/dev.db');
    const dbWal = path.join(__dirname, '../../prisma/dev.db-wal');
    const dbShm = path.join(__dirname, '../../prisma/dev.db-shm');
    await removeFileWithRetry(dbWal);
    await removeFileWithRetry(dbShm);
    await copyFileWithRetry(dbSource, dbTarget);

    const uploadsTarget = path.join(__dirname, '../../uploads');
    if (fs.existsSync(uploadsSource)) {
      fs.mkdirSync(uploadsTarget, { recursive: true });
      fs.cpSync(uploadsSource, uploadsTarget, { recursive: true, force: true });
    }

    await prisma.$connect();
    disconnected = false;
    if (typeof prisma.initPragma === 'function') {
      await prisma.initPragma();
    }
    await ensureEsclarecimentosSchema();
    await ensureRevisaoContratualSchema();
    await ensureImprovementsSchema();
    await ensureOficiosSchema();
    if (typeof ittsRouter.consolidateIttAttachments === 'function') {
      await ittsRouter.consolidateIttAttachments();
    }

    await logAudit({ req, acao: 'RESTORE', entidade: 'BACKUP', resumo: 'Backup restaurado manualmente via arquivo .zip' });

    res.json({ message: 'Backup restaurado com sucesso!' });
  } catch (error) {
    console.error('Erro na restauração:', error);
    if (disconnected) {
      try {
        await prisma.$connect();
        if (typeof prisma.initPragma === 'function') {
          await prisma.initPragma();
        }
      } catch (reconnectErr) {
        console.error('Erro ao reconectar Prisma após falha na restauração:', reconnectErr);
      }
    }
    res.status(500).json({ error: error.message || 'Erro ao restaurar backup.' });
  } finally {
    if (req.file?.path && fs.existsSync(req.file.path)) {
      try { fs.unlinkSync(req.file.path); } catch { /* ignore */ }
    }
    if (fs.existsSync(tempDir)) {
      try { fs.rmSync(tempDir, { recursive: true, force: true }); } catch { /* ignore */ }
    }
  }
});

// --- BACKUPS AUTOMÁTICOS & RETENÇÃO ---

router.get('/auto-list', async (req, res) => {
  try {
    const [settings, files] = await Promise.all([
      getAutoBackupSettings(),
      Promise.resolve(listAutoBackups())
    ]);
    res.json({ settings, files });
  } catch (err) {
    console.error('[Backup] Erro ao listar backups automáticos:', err);
    res.status(500).json({ error: 'Erro ao listar backups automáticos.' });
  }
});

router.post('/auto-run', async (req, res) => {
  try {
    const result = await runAutomaticBackup({ trigger: 'MANUAL_AUTO', req });
    res.json({ message: 'Backup gerado e armazenado no servidor com sucesso!', backup: result });
  } catch (err) {
    res.status(500).json({ error: err.message || 'Erro ao executar backup automático.' });
  }
});

router.get('/auto/:filename', (req, res) => {
  try {
    const fullPath = resolveAutoBackupPath(req.params.filename);
    if (!fs.existsSync(fullPath)) {
      return res.status(404).json({ error: 'Arquivo de backup não encontrado.' });
    }
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.download(fullPath, path.basename(fullPath));
  } catch (err) {
    res.status(400).json({ error: err.message || 'Nome de arquivo inválido.' });
  }
});

router.delete('/auto/:filename', async (req, res) => {
  try {
    const fullPath = resolveAutoBackupPath(req.params.filename);
    if (!fs.existsSync(fullPath)) {
      return res.status(404).json({ error: 'Arquivo de backup não encontrado.' });
    }
    fs.unlinkSync(fullPath);
    await logAudit({ req, acao: 'DELETE', entidade: 'BACKUP', entidadeId: path.basename(fullPath), resumo: `Backup automático removido: ${path.basename(fullPath)}` });
    res.status(204).send();
  } catch (err) {
    res.status(400).json({ error: err.message || 'Erro ao remover backup.' });
  }
});

// --- ARMAZENAMENTO & MIGRAÇÃO BASE64 -> DISCO ---

router.get('/storage-stats', async (req, res) => {
  try {
    const stats = await getStorageStats();
    res.json(stats);
  } catch (err) {
    console.error('[Backup] Erro ao calcular estatísticas de armazenamento:', err);
    res.status(500).json({ error: 'Erro ao calcular estatísticas de armazenamento.' });
  }
});

router.post('/migrar-anexos-disco', async (req, res) => {
  try {
    const result = await migrateBase64AttachmentsToDisk();
    await logAudit({
      req,
      acao: 'MIGRATE',
      entidade: 'BACKUP',
      resumo: `Migração Base64 -> Disco: ${result.migratedCount} anexos migrados, ${(result.savedBytes / (1024 * 1024)).toFixed(2)} MB liberados no SQLite`,
      detalhes: result
    });
    res.json({
      message: result.migratedCount > 0
        ? `Migração concluída! ${result.migratedCount} anexo(s) movido(s) para o disco.`
        : 'Todos os anexos já estão armazenados em disco!',
      result
    });
  } catch (err) {
    console.error('[Backup] Erro na migração Base64 -> Disco:', err);
    res.status(500).json({ error: err.message || 'Erro ao migrar anexos para disco.' });
  }
});

module.exports = router;
