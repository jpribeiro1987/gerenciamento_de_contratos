const express = require('express');
const archiver = require('archiver');
const path = require('path');
const fs = require('fs');
const multer = require('multer');
const AdmZip = require('adm-zip');
const prisma = require('../prisma');
const ittsRouter = require('./itts');
const { ensureEsclarecimentosSchema } = require('../services/esclarecimentoMigration');

const router = express.Router();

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

router.get('/', async (req, res) => {
  try {
    // Garantir que alterações pendentes no WAL sejam gravadas em dev.db antes de compactar
    try {
      await prisma.$queryRawUnsafe('PRAGMA wal_checkpoint(TRUNCATE);');
    } catch (err) {
      console.warn('[Backup] Aviso ao executar wal_checkpoint:', err.message);
    }

    // Definir nome do arquivo baseado na data atual
    const date = new Date().toISOString().replace(/T/, '_').replace(/:/g, '-').split('.')[0];
    const filename = `backup_contratos_${date}.zip`;

    // Configurar os headers para forçar o download
    res.attachment(filename);
    res.setHeader('Content-Type', 'application/zip');

    const archive = archiver('zip', {
      zlib: { level: 9 } // Nível máximo de compressão
    });

    // Se houver erro no processo de compressão, encerra a resposta
    archive.on('error', (err) => {
      console.error('Erro na compressão:', err);
      // Se headers já foram enviados, não dá pra mandar status(500) json
      if (!res.headersSent) {
        res.status(500).json({ error: err.message });
      }
    });

    // Enviar o zip diretamente como resposta (stream)
    archive.pipe(res);

    // 1. Adicionar o banco de dados
    const dbPath = path.join(__dirname, '../../prisma/dev.db');
    if (fs.existsSync(dbPath)) {
      archive.file(dbPath, { name: 'dev.db' });
    }

    // 2. Adicionar os uploads (se existirem)
    const uploadsPath = path.join(__dirname, '../../uploads');
    if (fs.existsSync(uploadsPath)) {
      archive.directory(uploadsPath, 'uploads');
    }

    // Finalizar o pacote
    archive.finalize();

  } catch (error) {
    console.error('Erro ao gerar backup:', error);
    if (!res.headersSent) {
      res.status(500).json({ error: 'Erro ao gerar backup', details: error.message, stack: error.stack });
    }
  }
});

const upload = multer({ 
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 * 1024, fieldSize: 5 * 1024 * 1024 * 1024 } // 5GB
});

router.post('/restore', upload.single('backup'), async (req, res) => {
  const tempDir = path.join(__dirname, '../../temp_restore');
  let disconnected = false;

  try {
    if (!req.file) {
      return res.status(400).json({ error: 'Nenhum arquivo de backup enviado.' });
    }

    const zip = new AdmZip(req.file.buffer);
    
    // Limpar diretório temporário se existir
    if (fs.existsSync(tempDir)) {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
    fs.mkdirSync(tempDir, { recursive: true });

    // Extrair tudo para o tempDir
    zip.extractAllTo(tempDir, true);

    const dbSource = path.join(tempDir, 'dev.db');
    const uploadsSource = path.join(tempDir, 'uploads');
    
    if (!fs.existsSync(dbSource)) {
      return res.status(400).json({ error: 'Arquivo dev.db não encontrado no backup.' });
    }

    // 1. Fechar conexão do Prisma e sair do modo WAL para liberar locks no arquivo SQLite (essencial no Windows)
    try {
      await prisma.$queryRawUnsafe('PRAGMA wal_checkpoint(TRUNCATE);');
      await prisma.$queryRawUnsafe('PRAGMA journal_mode = DELETE;');
    } catch (err) {
      console.warn('[Restore] Aviso ao encerrar WAL antes da restauração:', err.message);
    }

    await prisma.$disconnect();
    disconnected = true;
    await sleep(150);

    // 2. Substituir o banco de dados
    const dbTarget = path.join(__dirname, '../../prisma/dev.db');
    
    // Deletar os arquivos temporários do SQLite (WAL e SHM) para evitar corrupção
    const dbWal = path.join(__dirname, '../../prisma/dev.db-wal');
    const dbShm = path.join(__dirname, '../../prisma/dev.db-shm');
    await removeFileWithRetry(dbWal);
    await removeFileWithRetry(dbShm);

    await copyFileWithRetry(dbSource, dbTarget);

    // 3. Substituir a pasta de uploads
    const uploadsTarget = path.join(__dirname, '../../uploads');
    if (fs.existsSync(uploadsSource)) {
      if (!fs.existsSync(uploadsTarget)) {
        fs.mkdirSync(uploadsTarget, { recursive: true });
      }
      fs.cpSync(uploadsSource, uploadsTarget, { recursive: true, force: true });
    }

    // 4. Reconectar Prisma no novo banco, restaurar PRAGMAs e consolidar anexos legados de ITT (se houver)
    await prisma.$connect();
    disconnected = false;
    if (typeof prisma.initPragma === 'function') {
      await prisma.initPragma();
    }
    await ensureEsclarecimentosSchema();
    if (typeof ittsRouter.consolidateIttAttachments === 'function') {
      await ittsRouter.consolidateIttAttachments();
    }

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
    res.status(500).json({ error: 'Erro ao restaurar backup', details: error.message });
  } finally {
    if (fs.existsSync(tempDir)) {
      try {
        fs.rmSync(tempDir, { recursive: true, force: true });
      } catch (cleanupErr) {
        console.warn('Aviso ao limpar temp_restore:', cleanupErr.message);
      }
    }
  }
});

module.exports = router;
