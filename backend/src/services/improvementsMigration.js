const prisma = require('../prisma');

async function addColumnIfNotExists(tableName, columnName, columnDef) {
  const columns = await prisma.$queryRawUnsafe(`PRAGMA table_info("${tableName}");`);
  const exists = Array.isArray(columns) && columns.some(col => col.name === columnName);
  if (!exists) {
    console.log(`[Migration] Adicionando coluna ${columnName} em ${tableName}...`);
    await prisma.$executeRawUnsafe(`ALTER TABLE "${tableName}" ADD COLUMN "${columnName}" ${columnDef};`);
  }
}

async function ensureImprovementsSchema() {
  try {
    // 1. Troca de senha obrigatória no primeiro acesso / reset e módulos permitidos para ADMIN
    await addColumnIfNotExists('Usuario', 'precisa_trocar_senha', 'BOOLEAN NOT NULL DEFAULT false');
    await addColumnIfNotExists('Usuario', 'modulos_permitidos', 'TEXT');

    // 2. Inteligência de reajuste de contratos
    await addColumnIfNotExists('Contrato', 'indice_reajuste', 'TEXT');
    await addColumnIfNotExists('Contrato', 'data_proximo_reajuste', 'DATETIME');

    // 3. Tabela de Trilha de Auditoria Geral (audit_logs)
    await prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS "audit_logs" (
        "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
        "usuario_id" INTEGER,
        "usuario_nome" TEXT NOT NULL,
        "usuario_email" TEXT,
        "acao" TEXT NOT NULL,
        "entidade" TEXT NOT NULL,
        "entidade_id" TEXT,
        "resumo" TEXT NOT NULL,
        "detalhes_json" TEXT,
        "ip" TEXT,
        "criado_em" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
    `);

    await prisma.$executeRawUnsafe(`
      CREATE INDEX IF NOT EXISTS "audit_logs_entidade_entidade_id_idx"
      ON "audit_logs"("entidade", "entidade_id");
    `);
    await prisma.$executeRawUnsafe(`
      CREATE INDEX IF NOT EXISTS "audit_logs_criado_em_idx"
      ON "audit_logs"("criado_em");
    `);
    await prisma.$executeRawUnsafe(`
      CREATE INDEX IF NOT EXISTS "audit_logs_usuario_id_idx"
      ON "audit_logs"("usuario_id");
    `);

    console.log('[Migration] Schema de Melhorias (Auditoria, Senha e Reajustes) verificado/pronto.');
  } catch (err) {
    console.error('[Migration] Erro ao preparar schema de melhorias:', err);
    throw err;
  }
}

module.exports = { ensureImprovementsSchema };
