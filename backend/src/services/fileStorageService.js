const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const prisma = require('../prisma');

const UPLOADS_ROOT = path.resolve(__dirname, '../../uploads');
const DOCS_SUBDIR = 'docs';
const DB_PATH = path.resolve(__dirname, '../../prisma/dev.db');

const MIME_TO_EXT = {
  'application/pdf': '.pdf',
  'application/msword': '.doc',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': '.docx',
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/webp': '.webp'
};

let migrationRunning = false;

function safeExtFrom(originalName, mimeType) {
  const extFromName = path.extname(originalName || '').toLowerCase();
  if (['.pdf', '.doc', '.docx', '.png', '.jpg', '.jpeg', '.webp'].includes(extFromName)) {
    return extFromName;
  }
  return MIME_TO_EXT[mimeType] || '.pdf';
}

function resolveSafeUploadPath(relPath) {
  const cleaned = String(relPath || '').replace(/\\/g, '/').replace(/^\/+/, '');
  const fullPath = path.resolve(UPLOADS_ROOT, cleaned);
  const rootPrefix = UPLOADS_ROOT.endsWith(path.sep) ? UPLOADS_ROOT : UPLOADS_ROOT + path.sep;
  if (fullPath !== UPLOADS_ROOT && !fullPath.startsWith(rootPrefix)) {
    throw new Error('Caminho de anexo inválido.');
  }
  return fullPath;
}

/**
 * Salva um Buffer no disco em uploads/docs/<category>/ e retorna o ponteiro:
 * "file:<mimeType>|docs/<category>/<filename>"
 */
function saveBufferToDisk(category, originalName, mimeType, buffer) {
  const safeCategory = String(category || 'geral').replace(/[^a-z0-9_-]/gi, '').toLowerCase() || 'geral';
  const dir = path.join(UPLOADS_ROOT, DOCS_SUBDIR, safeCategory);
  fs.mkdirSync(dir, { recursive: true });

  const ext = safeExtFrom(originalName, mimeType);
  const filename = `${Date.now()}_${crypto.randomBytes(6).toString('hex')}${ext}`;
  const fullPath = path.join(dir, filename);
  fs.writeFileSync(fullPath, buffer);

  const relPath = `${DOCS_SUBDIR}/${safeCategory}/${filename}`;
  return `file:${mimeType || 'application/pdf'}|${relPath}`;
}

/**
 * Lê um anexo tanto no novo formato em disco ("file:<mime>|<relPath>")
 * quanto no formato legado Base64 ("<mime>|<base64>" ou raw base64).
 */
function readAttachment(anexosField, allowedMimes = null) {
  if (!anexosField || typeof anexosField !== 'string') return null;

  let rawMime = 'application/pdf';
  let buffer = null;

  if (anexosField.startsWith('file:')) {
    const withoutPrefix = anexosField.slice(5);
    const sepIdx = withoutPrefix.indexOf('|');
    if (sepIdx === -1) return null;
    rawMime = withoutPrefix.slice(0, sepIdx) || 'application/pdf';
    const relPath = withoutPrefix.slice(sepIdx + 1);
    const fullPath = resolveSafeUploadPath(relPath);
    if (!fs.existsSync(fullPath)) return null;
    buffer = fs.readFileSync(fullPath);
  } else {
    let base64Data = anexosField;
    if (anexosField.includes('|')) {
      const parts = anexosField.split('|');
      rawMime = parts[0] || 'application/pdf';
      base64Data = parts[1] || '';
    }
    if (!base64Data) return null;
    buffer = Buffer.from(base64Data, 'base64');
  }

  let mimeType = rawMime;
  if (allowedMimes && allowedMimes.size > 0 && !allowedMimes.has(rawMime)) {
    mimeType = 'application/octet-stream';
  }

  let extension = 'pdf';
  if (mimeType.includes('msword')) extension = 'doc';
  else if (mimeType.includes('wordprocessingml')) extension = 'docx';
  else if (mimeType === 'image/png') extension = 'png';
  else if (mimeType === 'image/jpeg') extension = 'jpg';

  return { buffer, mimeType, extension };
}

/**
 * Remove o arquivo físico do disco caso o ponteiro seja "file:..."
 */
function deleteAttachmentIfDisk(anexosField) {
  if (!anexosField || typeof anexosField !== 'string' || !anexosField.startsWith('file:')) {
    return;
  }
  try {
    const withoutPrefix = anexosField.slice(5);
    const sepIdx = withoutPrefix.indexOf('|');
    if (sepIdx === -1) return;
    const relPath = withoutPrefix.slice(sepIdx + 1);
    const fullPath = resolveSafeUploadPath(relPath);
    if (fs.existsSync(fullPath)) {
      fs.unlinkSync(fullPath);
    }
  } catch (err) {
    console.warn('[FileStorage] Erro ao remover anexo antigo do disco:', err.message);
  }
}

/**
 * Normaliza preview do campo anexos para listagens (compatível com checagens do frontend)
 */
function normalizeAttachmentPreview(rawSubstr) {
  if (!rawSubstr) return null;
  const s = String(rawSubstr);
  if (s.startsWith('file:')) {
    const clean = s.slice(5);
    const sepIdx = clean.indexOf('|');
    return sepIdx !== -1 ? `${clean.slice(0, sepIdx)}|disk` : 'application/pdf|disk';
  }
  return s;
}

function getDirStats(dirPath) {
  let bytes = 0;
  let files = 0;
  if (!fs.existsSync(dirPath)) return { bytes, files };
  const stack = [dirPath];
  while (stack.length > 0) {
    const current = stack.pop();
    let entries = [];
    try {
      entries = fs.readdirSync(current, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) {
        stack.push(full);
      } else if (entry.isFile()) {
        try {
          bytes += fs.statSync(full).size;
          files += 1;
        } catch {
          // ignore
        }
      }
    }
  }
  return { bytes, files };
}

const LEGACY_TABLES = [
  { table: 'Contrato', category: 'contratos' },
  { table: 'Aditivo', category: 'aditivos' },
  { table: 'Itt', category: 'itts' },
  { table: 'Documento', category: 'documentos' },
  { table: 'RenovacaoDocumento', category: 'renovacoes' }
];

async function getStorageStats() {
  const dbSizeBytes = fs.existsSync(DB_PATH) ? fs.statSync(DB_PATH).size : 0;
  const walPath = `${DB_PATH}-wal`;
  const walSizeBytes = fs.existsSync(walPath) ? fs.statSync(walPath).size : 0;
  const uploadsStats = getDirStats(UPLOADS_ROOT);

  let legacyBase64Count = 0;
  let diskAttachmentCount = 0;
  const byTable = {};

  for (const item of LEGACY_TABLES) {
    const [legacyRow] = await prisma.$queryRawUnsafe(
      `SELECT COUNT(*) as total FROM "${item.table}" WHERE anexos IS NOT NULL AND anexos != '' AND anexos NOT LIKE 'file:%';`
    );
    const [diskRow] = await prisma.$queryRawUnsafe(
      `SELECT COUNT(*) as total FROM "${item.table}" WHERE anexos LIKE 'file:%';`
    );
    const legacy = Number(legacyRow?.total || 0);
    const disk = Number(diskRow?.total || 0);
    legacyBase64Count += legacy;
    diskAttachmentCount += disk;
    byTable[item.table] = { legacyBase64: legacy, disk };
  }

  return {
    dbSizeBytes,
    walSizeBytes,
    totalDbBytes: dbSizeBytes + walSizeBytes,
    uploadsBytes: uploadsStats.bytes,
    uploadsFiles: uploadsStats.files,
    legacyBase64Count,
    diskAttachmentCount,
    byTable,
    migrationRunning
  };
}

/**
 * Migra com segurança (registro por registro, sem estourar memória) todos os anexos Base64 legados
 * do SQLite para o disco em uploads/docs/migrated/ e executa VACUUM para recuperar espaço do dev.db.
 */
async function migrateBase64AttachmentsToDisk() {
  if (migrationRunning) {
    throw new Error('Uma migração de anexos para disco já está em andamento.');
  }

  migrationRunning = true;
  const dbSizeBefore = fs.existsSync(DB_PATH) ? fs.statSync(DB_PATH).size : 0;
  let migratedCount = 0;
  let skippedCount = 0;
  let errorsCount = 0;
  const details = {};

  try {
    for (const item of LEGACY_TABLES) {
      const idRows = await prisma.$queryRawUnsafe(
        `SELECT id FROM "${item.table}" WHERE anexos IS NOT NULL AND anexos != '' AND anexos NOT LIKE 'file:%';`
      );
      let tableMigrated = 0;
      let tableErrors = 0;

      for (const row of idRows) {
        const id = Number(row.id);
        try {
          const [fullRow] = await prisma.$queryRawUnsafe(
            `SELECT anexos FROM "${item.table}" WHERE id = ?;`,
            id
          );
          const raw = fullRow?.anexos;
          if (!raw || typeof raw !== 'string' || raw.startsWith('file:')) {
            skippedCount += 1;
            continue;
          }

          let mimeType = 'application/pdf';
          let base64Data = raw;
          if (raw.includes('|')) {
            const sepIdx = raw.indexOf('|');
            mimeType = raw.slice(0, sepIdx) || 'application/pdf';
            base64Data = raw.slice(sepIdx + 1);
          }

          if (!base64Data) {
            skippedCount += 1;
            continue;
          }

          const buffer = Buffer.from(base64Data, 'base64');
          if (!buffer || buffer.length === 0) {
            skippedCount += 1;
            continue;
          }

          const pointer = saveBufferToDisk(`migrated_${item.category}`, `legacy_${id}`, mimeType, buffer);

          // Verifica que o arquivo existe no disco com o tamanho exato antes de atualizar o banco
          const relPath = pointer.slice(pointer.indexOf('|') + 1);
          const fullPath = resolveSafeUploadPath(relPath);
          const stat = fs.statSync(fullPath);
          if (stat.size !== buffer.length) {
            throw new Error(`Tamanho divergente ao gravar anexo #${id} em disco.`);
          }

          await prisma.$executeRawUnsafe(
            `UPDATE "${item.table}" SET anexos = ? WHERE id = ?;`,
            pointer,
            id
          );

          migratedCount += 1;
          tableMigrated += 1;
        } catch (err) {
          console.error(`[FileStorage] Falha ao migrar ${item.table}#${id}:`, err.message);
          errorsCount += 1;
          tableErrors += 1;
        }
      }

      details[item.table] = { found: idRows.length, migrated: tableMigrated, errors: tableErrors };
    }

    if (migratedCount > 0) {
      try {
        await prisma.$queryRawUnsafe('PRAGMA wal_checkpoint(TRUNCATE);');
        await prisma.$executeRawUnsafe('VACUUM;');
        await prisma.$queryRawUnsafe('PRAGMA wal_checkpoint(TRUNCATE);');
      } catch (vacErr) {
        console.warn('[FileStorage] Aviso durante VACUUM pós-migração:', vacErr.message);
      }
    }

    const dbSizeAfter = fs.existsSync(DB_PATH) ? fs.statSync(DB_PATH).size : 0;

    return {
      migratedCount,
      skippedCount,
      errorsCount,
      dbSizeBefore,
      dbSizeAfter,
      savedBytes: Math.max(0, dbSizeBefore - dbSizeAfter),
      details
    };
  } finally {
    migrationRunning = false;
  }
}

module.exports = {
  UPLOADS_ROOT,
  saveBufferToDisk,
  readAttachment,
  deleteAttachmentIfDisk,
  normalizeAttachmentPreview,
  getStorageStats,
  migrateBase64AttachmentsToDisk
};
