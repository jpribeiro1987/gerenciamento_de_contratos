const prisma = require('../prisma');

async function addColumnIfNotExists(tableName, columnName, columnDef) {
  const columns = await prisma.$queryRawUnsafe(`PRAGMA table_info("${tableName}");`);
  const exists = Array.isArray(columns) && columns.some(col => col.name === columnName);
  if (!exists) {
    console.log(`[Migration] Adicionando coluna ${columnName} em ${tableName}...`);
    await prisma.$executeRawUnsafe(`ALTER TABLE "${tableName}" ADD COLUMN "${columnName}" ${columnDef};`);
  }
}

async function ensureOficiosSchema() {
  try {
    await addColumnIfNotExists('Usuario', 'podeAcessarOficios', 'BOOLEAN NOT NULL DEFAULT false');
    await addColumnIfNotExists('Usuario', 'podeGerarOficioAnonimizado', 'BOOLEAN NOT NULL DEFAULT false');
    await addColumnIfNotExists('Usuario', 'podeVerOficiosAnonimizados', 'BOOLEAN NOT NULL DEFAULT false');

    await prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS "OficioSequencia" (
        "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
        "ano" INTEGER NOT NULL,
        "ultimoNumero" INTEGER NOT NULL DEFAULT 0,
        "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
    `);

    await prisma.$executeRawUnsafe(`
      CREATE UNIQUE INDEX IF NOT EXISTS "OficioSequencia_ano_key"
      ON "OficioSequencia"("ano");
    `);

    await prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS "Oficio" (
        "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
        "numero" INTEGER NOT NULL,
        "ano" INTEGER NOT NULL,
        "numeroFormatado" TEXT NOT NULL,
        "destinatario" TEXT NOT NULL,
        "descricao" TEXT NOT NULL,
        "observacoes" TEXT,
        "status" TEXT NOT NULL DEFAULT 'RESERVADO',
        "anonimizado" BOOLEAN NOT NULL DEFAULT false,
        "dataEmissao" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        "dataEnvio" DATETIME,
        "protocoloExterno" TEXT,
        "anexoNome" TEXT,
        "anexoPath" TEXT,
        "anexoMime" TEXT,
        "anexoTamanho" INTEGER,
        "canceladoEm" DATETIME,
        "canceladoPorId" INTEGER,
        "motivoCancelamento" TEXT,
        "setorId" INTEGER NOT NULL,
        "criadoPorId" INTEGER NOT NULL,
        "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        CONSTRAINT "Oficio_canceladoPorId_fkey" FOREIGN KEY ("canceladoPorId") REFERENCES "Usuario" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
        CONSTRAINT "Oficio_setorId_fkey" FOREIGN KEY ("setorId") REFERENCES "Setor" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
        CONSTRAINT "Oficio_criadoPorId_fkey" FOREIGN KEY ("criadoPorId") REFERENCES "Usuario" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
      );
    `);

    await prisma.$executeRawUnsafe(`
      CREATE UNIQUE INDEX IF NOT EXISTS "Oficio_numeroFormatado_key"
      ON "Oficio"("numeroFormatado");
    `);
    await prisma.$executeRawUnsafe(`
      CREATE UNIQUE INDEX IF NOT EXISTS "Oficio_ano_numero_key"
      ON "Oficio"("ano", "numero");
    `);
    await prisma.$executeRawUnsafe(`
      CREATE INDEX IF NOT EXISTS "Oficio_ano_status_idx"
      ON "Oficio"("ano", "status");
    `);
    await prisma.$executeRawUnsafe(`
      CREATE INDEX IF NOT EXISTS "Oficio_setorId_idx"
      ON "Oficio"("setorId");
    `);
    await prisma.$executeRawUnsafe(`
      CREATE INDEX IF NOT EXISTS "Oficio_criadoPorId_idx"
      ON "Oficio"("criadoPorId");
    `);

    console.log('[Migration] Schema de Ofícios verificado/pronto.');
  } catch (err) {
    console.error('[Migration] Erro ao preparar schema de Ofícios:', err);
    throw err;
  }
}

module.exports = { ensureOficiosSchema };
