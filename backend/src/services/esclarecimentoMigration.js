const prisma = require('../prisma');

async function addColumnIfNotExists(tableName, columnName, columnDef) {
  const columns = await prisma.$queryRawUnsafe(`PRAGMA table_info("${tableName}");`);
  const exists = Array.isArray(columns) && columns.some(col => col.name === columnName);
  if (!exists) {
    console.log(`[Migration] Adicionando coluna ${columnName} em ${tableName}...`);
    await prisma.$executeRawUnsafe(`ALTER TABLE "${tableName}" ADD COLUMN "${columnName}" ${columnDef};`);
  }
}

async function ensureEsclarecimentosSchema() {
  try {
    // 1. Coluna status_anterior nas entidades principais (idempotente)
    await addColumnIfNotExists('Contrato', 'status_anterior', 'TEXT');
    await addColumnIfNotExists('Itt', 'status_anterior', 'TEXT');
    await addColumnIfNotExists('Documento', 'status_anterior', 'TEXT');

    // 2. Tabela esclarecimentos (idempotente)
    await prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS "esclarecimentos" (
        "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
        "entidade_tipo" TEXT NOT NULL,
        "entidade_id" INTEGER NOT NULL,
        "status" TEXT NOT NULL DEFAULT 'aberto',
        "descricao_solicitacao" TEXT NOT NULL,
        "anexos_solicitacao" TEXT NOT NULL DEFAULT '[]',
        "solicitado_por_id" INTEGER,
        "solicitado_por" TEXT NOT NULL,
        "data_solicitacao" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        "resposta_gestor" TEXT,
        "anexos_resposta" TEXT NOT NULL DEFAULT '[]',
        "respondido_por_id" INTEGER,
        "respondido_por" TEXT,
        "data_resposta" DATETIME,
        "aceito_encerrado" BOOLEAN NOT NULL DEFAULT false,
        "data_encerramento" DATETIME,
        "total_cobrancas_enviadas" INTEGER NOT NULL DEFAULT 0,
        "ultimo_envio_em" DATETIME,
        "historico_interacoes" TEXT NOT NULL DEFAULT '[]'
      );
    `);

    // Garantir colunas caso a tabela já exista de alguma execução parcial ou versão anterior
    await addColumnIfNotExists('esclarecimentos', 'solicitado_por_id', 'INTEGER');
    await addColumnIfNotExists('esclarecimentos', 'respondido_por_id', 'INTEGER');
    await addColumnIfNotExists('esclarecimentos', 'total_cobrancas_enviadas', 'INTEGER NOT NULL DEFAULT 0');
    await addColumnIfNotExists('esclarecimentos', 'ultimo_envio_em', 'DATETIME');
    await addColumnIfNotExists('esclarecimentos', 'historico_interacoes', "TEXT NOT NULL DEFAULT '[]'");
    await addColumnIfNotExists('esclarecimentos', 'aprovado_por_id', 'INTEGER');
    await addColumnIfNotExists('esclarecimentos', 'aprovado_por', 'TEXT');
    await addColumnIfNotExists('esclarecimentos', 'data_aprovacao', 'DATETIME');
    await addColumnIfNotExists('esclarecimentos', 'observacao_aprovacao', 'TEXT');
    await addColumnIfNotExists('esclarecimentos', 'total_reprovacoes', 'INTEGER NOT NULL DEFAULT 0');
    await addColumnIfNotExists('esclarecimentos', 'total_rodadas', 'INTEGER NOT NULL DEFAULT 1');
    await addColumnIfNotExists('esclarecimentos', 'data_ultima_reprovacao', 'DATETIME');
    await addColumnIfNotExists('esclarecimentos', 'data_envio_aprovacao', 'DATETIME');
    await addColumnIfNotExists('esclarecimentos', 'tempo_analise_admin_horas', 'REAL NOT NULL DEFAULT 0');
    await addColumnIfNotExists('esclarecimentos', 'notificacao_aprovacao_lida', 'BOOLEAN NOT NULL DEFAULT false');

    // 3. Tabela esclarecimento_cobrancas_log (idempotente)
    await prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS "esclarecimento_cobrancas_log" (
        "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
        "esclarecimentoId" INTEGER NOT NULL,
        "tipo_envio" TEXT NOT NULL DEFAULT 'COBRANCA_DIARIA',
        "destinatarios" TEXT NOT NULL,
        "status_envio" TEXT NOT NULL,
        "erro" TEXT,
        "enviado_em" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        CONSTRAINT "esclarecimento_cobrancas_log_esclarecimentoId_fkey"
          FOREIGN KEY ("esclarecimentoId") REFERENCES "esclarecimentos" ("id")
          ON DELETE CASCADE ON UPDATE CASCADE
      );
    `);

    // 4. Índices idempotentes
    await prisma.$executeRawUnsafe(`
      CREATE INDEX IF NOT EXISTS "esclarecimentos_entidade_tipo_entidade_id_idx"
      ON "esclarecimentos"("entidade_tipo", "entidade_id");
    `);
    await prisma.$executeRawUnsafe(`
      CREATE INDEX IF NOT EXISTS "esclarecimentos_status_idx"
      ON "esclarecimentos"("status");
    `);
    await prisma.$executeRawUnsafe(`
      CREATE INDEX IF NOT EXISTS "esclarecimentos_data_solicitacao_idx"
      ON "esclarecimentos"("data_solicitacao");
    `);
    await prisma.$executeRawUnsafe(`
      CREATE INDEX IF NOT EXISTS "esclarecimento_cobrancas_log_esclarecimentoId_enviado_em_idx"
      ON "esclarecimento_cobrancas_log"("esclarecimentoId", "enviado_em");
    `);

    console.log('[Migration] Schema de Esclarecimentos verificado/pronto.');
  } catch (err) {
    console.error('[Migration] Erro ao preparar schema de esclarecimentos:', err);
    throw err;
  }
}

module.exports = { ensureEsclarecimentosSchema };
