const prisma = require('../prisma');

async function addColumnIfNotExists(tableName, columnName, columnDef) {
  const columns = await prisma.$queryRawUnsafe(`PRAGMA table_info("${tableName}");`);
  const exists = Array.isArray(columns) && columns.some(col => col.name === columnName);
  if (!exists) {
    console.log(`[Migration] Adicionando coluna ${columnName} em ${tableName}...`);
    await prisma.$executeRawUnsafe(`ALTER TABLE "${tableName}" ADD COLUMN "${columnName}" ${columnDef};`);
  }
}

async function ensureRevisaoContratualSchema() {
  try {
    await prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS "revisoes_contratuais" (
        "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
        "tipo_processo" TEXT NOT NULL DEFAULT 'ELABORACAO',
        "contrato_origem_id" INTEGER,
        "numero_processo" TEXT NOT NULL,
        "objeto_resumido" TEXT NOT NULL,
        "contraparte" TEXT NOT NULL,
        "responsavel_contratos_id" INTEGER,
        "responsavel_contratos" TEXT NOT NULL,
        "data_abertura" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        "prazo_limite" DATETIME,
        "valor_estimado" REAL,
        "unidade_medida" TEXT,
        "data_vigencia_prevista" DATETIME,
        "status" TEXT NOT NULL DEFAULT 'TRIAGEM',
        "setor_tecnico_id" INTEGER,
        "setor_financeiro_id" INTEGER,
        "setor_juridico_id" INTEGER,
        "checklist_etapa1" TEXT NOT NULL DEFAULT '[]',
        "checklist_etapa5" TEXT NOT NULL DEFAULT '[]',
        "versao_minuta_atual" INTEGER NOT NULL DEFAULT 1,
        "minutas_historico" TEXT NOT NULL DEFAULT '[]',
        "anexos_gerais" TEXT NOT NULL DEFAULT '[]',
        "data_assinatura" DATETIME,
        "data_publicacao" DATETIME,
        "link_arquivamento" TEXT,
        "contrato_publicado_id" INTEGER,
        "disparado_em" DATETIME,
        "total_cobrancas_enviadas" INTEGER NOT NULL DEFAULT 0,
        "ultimo_envio_cobranca_em" DATETIME,
        "historico_eventos" TEXT NOT NULL DEFAULT '[]',
        "atualizado_em" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
    `);

    await addColumnIfNotExists('revisoes_contratuais', 'tipo_processo', "TEXT NOT NULL DEFAULT 'ELABORACAO'");
    await addColumnIfNotExists('revisoes_contratuais', 'prioridade', "TEXT NOT NULL DEFAULT 'NORMAL'");
    await addColumnIfNotExists('revisoes_contratuais', 'contrato_origem_id', 'INTEGER');
    await addColumnIfNotExists('revisoes_contratuais', 'solicitado_por_id', 'INTEGER');
    await addColumnIfNotExists('revisoes_contratuais', 'solicitado_por_nome', 'TEXT');
    await addColumnIfNotExists('revisoes_contratuais', 'justificativa_demanda', 'TEXT');
    await addColumnIfNotExists('revisoes_contratuais', 'indice_reajuste', 'TEXT');
    await addColumnIfNotExists('revisoes_contratuais', 'data_proximo_reajuste', 'DATETIME');
    await addColumnIfNotExists('revisoes_contratuais', 'status_assinatura', "TEXT NOT NULL DEFAULT 'NAO_INICIADA'");
    await addColumnIfNotExists('revisoes_contratuais', 'link_assinatura', 'TEXT');
    await addColumnIfNotExists('revisoes_contratuais', 'aprovado_juridico', 'BOOLEAN NOT NULL DEFAULT false');
    await addColumnIfNotExists('revisoes_contratuais', 'data_aprovacao_juridico', 'DATETIME');
    await addColumnIfNotExists('revisoes_contratuais', 'advogado_aprovador', 'TEXT');
    await addColumnIfNotExists('revisoes_contratuais', 'juridico_email_destino', 'TEXT');
    await addColumnIfNotExists('revisoes_contratuais', 'juridico_enviado_em', 'DATETIME');
    await addColumnIfNotExists('revisoes_contratuais', 'juridico_anexos', "TEXT NOT NULL DEFAULT '[]'");
    await addColumnIfNotExists('revisoes_contratuais', 'juridico_tempo_horas', 'REAL');
    await addColumnIfNotExists('revisoes_contratuais', 'comentarios', "TEXT NOT NULL DEFAULT '[]'");

    await prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS "modelos_minuta" (
        "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
        "titulo" TEXT NOT NULL,
        "categoria" TEXT NOT NULL DEFAULT 'GERAL',
        "descricao" TEXT,
        "arquivo_nome" TEXT NOT NULL,
        "arquivo_caminho" TEXT NOT NULL,
        "mime_type" TEXT,
        "tamanho" INTEGER NOT NULL DEFAULT 0,
        "criado_por" TEXT,
        "criado_em" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
    `);

    await prisma.$executeRawUnsafe(`
      CREATE UNIQUE INDEX IF NOT EXISTS "revisoes_contratuais_numero_processo_key"
      ON "revisoes_contratuais"("numero_processo");
    `);
    await prisma.$executeRawUnsafe(`
      CREATE INDEX IF NOT EXISTS "revisoes_contratuais_status_idx"
      ON "revisoes_contratuais"("status");
    `);
    await prisma.$executeRawUnsafe(`
      CREATE INDEX IF NOT EXISTS "revisoes_contratuais_prazo_limite_idx"
      ON "revisoes_contratuais"("prazo_limite");
    `);

    await prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS "revisao_contratual_etapas" (
        "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
        "revisaoId" INTEGER NOT NULL,
        "codigo_etapa" TEXT NOT NULL,
        "nome_etapa" TEXT NOT NULL,
        "setorId" INTEGER,
        "setor_nome" TEXT,
        "status_parecer" TEXT NOT NULL DEFAULT 'PENDENTE',
        "checklist_itens" TEXT NOT NULL DEFAULT '[]',
        "observacoes" TEXT,
        "anexos" TEXT NOT NULL DEFAULT '[]',
        "responsavel_id" INTEGER,
        "responsavel_nome" TEXT,
        "data_disparo" DATETIME,
        "data_parecer" DATETIME,
        "tempo_analise_horas" REAL,
        "rodada" INTEGER NOT NULL DEFAULT 1,
        "total_reprovacoes" INTEGER NOT NULL DEFAULT 0,
        "historico_pareceres" TEXT NOT NULL DEFAULT '[]',
        CONSTRAINT "revisao_contratual_etapas_revisaoId_fkey"
          FOREIGN KEY ("revisaoId") REFERENCES "revisoes_contratuais" ("id")
          ON DELETE CASCADE ON UPDATE CASCADE
      );
    `);

    await prisma.$executeRawUnsafe(`
      CREATE UNIQUE INDEX IF NOT EXISTS "revisao_contratual_etapas_revisaoId_codigo_etapa_key"
      ON "revisao_contratual_etapas"("revisaoId", "codigo_etapa");
    `);
    await prisma.$executeRawUnsafe(`
      CREATE INDEX IF NOT EXISTS "revisao_contratual_etapas_setorId_status_parecer_idx"
      ON "revisao_contratual_etapas"("setorId", "status_parecer");
    `);

    console.log('[Migration] Schema de Revisão Contratual verificado/pronto.');
  } catch (err) {
    console.error('[Migration] Erro ao preparar schema de Revisão Contratual:', err);
    throw err;
  }
}

module.exports = { ensureRevisaoContratualSchema };
