const path = require('path');
const prisma = require('../prisma');

const OFICIO_CONFIG_KEYS = [
  'oficioPrefixo',
  'oficioDigitos',
  'oficioReiniciarAnualmente',
  'oficioNumeroInicial',
  'oficioAnonimizadoOcultarSetor'
];

// Serializa reservas concorrentes em memória + transação Prisma para eliminar colisão no SQLite
let reserveMutex = Promise.resolve();
function withReserveLock(fn) {
  const next = reserveMutex.then(fn, fn);
  reserveMutex = next.catch(() => {});
  return next;
}

function parseBool(value, defaultVal) {
  if (value === undefined || value === null || value === '') return defaultVal;
  if (typeof value === 'boolean') return value;
  const s = String(value).trim().toLowerCase();
  if (s === 'true' || s === '1' || s === 'sim') return true;
  if (s === 'false' || s === '0' || s === 'nao' || s === 'não') return false;
  return defaultVal;
}

function parseIntClamped(value, defaultVal, min, max) {
  const n = parseInt(value, 10);
  if (Number.isNaN(n)) return defaultVal;
  return Math.max(min, Math.min(max, n));
}

function parseDateSafe(input, fallback = new Date()) {
  if (!input) return fallback;
  if (input instanceof Date) return Number.isNaN(input.getTime()) ? fallback : input;
  const str = String(input).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) {
    // Usa meio-dia UTC para evitar deslocamento de dia/ano por fuso horário local
    const dt = new Date(`${str}T12:00:00.000Z`);
    return Number.isNaN(dt.getTime()) ? fallback : dt;
  }
  const dt = new Date(str);
  return Number.isNaN(dt.getTime()) ? fallback : dt;
}

async function getOficioConfig(client = prisma) {
  const rows = await client.configuracao.findMany({
    where: { chave: { in: OFICIO_CONFIG_KEYS } }
  });
  const map = {};
  for (const row of rows) {
    map[row.chave] = row.valor;
  }

  return {
    oficioPrefixo: map.oficioPrefixo !== undefined ? String(map.oficioPrefixo) : 'OF-',
    oficioDigitos: parseIntClamped(map.oficioDigitos, 3, 2, 6),
    oficioReiniciarAnualmente: parseBool(map.oficioReiniciarAnualmente, true),
    oficioNumeroInicial: parseIntClamped(map.oficioNumeroInicial, 0, 0, 999999),
    oficioAnonimizadoOcultarSetor: parseBool(map.oficioAnonimizadoOcultarSetor, false)
  };
}

function formatOficioNumero(numero, anoCalendario, config) {
  const prefixo = config?.oficioPrefixo !== undefined ? String(config.oficioPrefixo) : 'OF-';
  const digitos = parseIntClamped(config?.oficioDigitos, 3, 2, 6);
  const numeroPadded = String(numero).padStart(digitos, '0');
  return `${prefixo}${numeroPadded}/${anoCalendario}`;
}

async function getProximoNumeroPrevisto(anoRef = new Date().getFullYear(), client = prisma) {
  const config = await getOficioConfig(client);
  const anoCalendario = parseInt(anoRef, 10) || new Date().getFullYear();
  const chaveAno = config.oficioReiniciarAnualmente ? anoCalendario : 0;

  const [seq, agg] = await Promise.all([
    client.oficioSequencia.findUnique({ where: { ano: chaveAno } }),
    client.oficio.aggregate({
      where: config.oficioReiniciarAnualmente ? { ano: anoCalendario } : {},
      _max: { numero: true }
    })
  ]);

  const maiorNumeroExistente = agg._max?.numero || 0;
  const sequenciaAtual = seq ? seq.ultimoNumero : Math.max(0, config.oficioNumeroInicial);
  const proximoNumero = Math.max(sequenciaAtual, maiorNumeroExistente) + 1;

  return {
    numero: proximoNumero,
    ano: anoCalendario,
    numeroFormatado: formatOficioNumero(proximoNumero, anoCalendario, config),
    maiorNumeroExistente,
    sequenciaAtual
  };
}

/**
 * Define o próximo número inicial de ofícios para implantação (ex.: informar 154 faz o próximo ofício ser 154).
 * Valida contra o maior número já emitido no período para impedir colisões e sincroniza OficioSequencia + Configuracao.
 */
async function syncOficioImplantationNumber({
  proximoNumeroInicial,
  oficioReiniciarAnualmente = null,
  anoRef = new Date().getFullYear()
}) {
  return withReserveLock(async () => {
    const proximo = parseInt(proximoNumeroInicial, 10);
    if (Number.isNaN(proximo) || proximo < 1 || proximo > 999999) {
      return { error: 'Informe um número inicial válido entre 1 e 999999.' };
    }

    const config = await getOficioConfig();
    const reiniciarAnualmente = oficioReiniciarAnualmente !== null && oficioReiniciarAnualmente !== undefined
      ? parseBool(oficioReiniciarAnualmente, config.oficioReiniciarAnualmente)
      : config.oficioReiniciarAnualmente;

    const anoCalendario = parseInt(anoRef, 10) || new Date().getFullYear();
    const chaveAno = reiniciarAnualmente ? anoCalendario : 0;
    const targetUltimoNumero = proximo - 1;

    const agg = await prisma.oficio.aggregate({
      where: reiniciarAnualmente ? { ano: anoCalendario } : {},
      _max: { numero: true }
    });
    const maiorExistente = agg._max?.numero || 0;

    if (targetUltimoNumero < maiorExistente) {
      return {
        error: `Não é possível definir o próximo número inicial como ${proximo}, pois já existe o ofício nº ${maiorExistente} registrado${reiniciarAnualmente ? ` em ${anoCalendario}` : ''}. Informe um número maior que ${maiorExistente}.`
      };
    }

    await prisma.$transaction(async (tx) => {
      await tx.configuracao.upsert({
        where: { chave: 'oficioNumeroInicial' },
        update: { valor: String(targetUltimoNumero) },
        create: { chave: 'oficioNumeroInicial', valor: String(targetUltimoNumero) }
      });

      await tx.oficioSequencia.upsert({
        where: { ano: chaveAno },
        update: { ultimoNumero: targetUltimoNumero },
        create: { ano: chaveAno, ultimoNumero: targetUltimoNumero }
      });
    });

    const updatedConfig = await getOficioConfig();
    return {
      proximoNumero: proximo,
      ultimoNumero: targetUltimoNumero,
      maiorNumeroExistente: maiorExistente,
      numeroFormatado: formatOficioNumero(proximo, anoCalendario, updatedConfig)
    };
  });
}

async function reservarOficio({
  destinatario,
  descricao,
  observacoes = null,
  setorId,
  dataEmissao = null,
  anonimizado = false,
  user
}) {
  return withReserveLock(async () => {
    const dtEmissao = parseDateSafe(dataEmissao, new Date());
    const anoCalendario = dtEmissao.getUTCFullYear();

    for (let attempt = 0; attempt < 5; attempt++) {
      try {
        return await prisma.$transaction(async (tx) => {
          const config = await getOficioConfig(tx);
          const chaveAno = config.oficioReiniciarAnualmente ? anoCalendario : 0;

          const existingSeq = await tx.oficioSequencia.findUnique({
            where: { ano: chaveAno }
          });

          let seqRow;
          if (!existingSeq) {
            const initialNext = Math.max(0, config.oficioNumeroInicial) + 1;
            seqRow = await tx.oficioSequencia.create({
              data: {
                ano: chaveAno,
                ultimoNumero: initialNext
              }
            });
          } else {
            seqRow = await tx.oficioSequencia.update({
              where: { ano: chaveAno },
              data: { ultimoNumero: { increment: 1 } }
            });
          }

          const numero = seqRow.ultimoNumero;
          const numeroFormatado = formatOficioNumero(numero, anoCalendario, config);

          const created = await tx.oficio.create({
            data: {
              numero,
              ano: anoCalendario,
              numeroFormatado,
              destinatario: String(destinatario).trim(),
              descricao: String(descricao).trim(),
              observacoes: observacoes !== null && observacoes !== undefined && String(observacoes).trim() !== ''
                ? String(observacoes).trim()
                : null,
              status: 'RESERVADO',
              anonimizado: Boolean(anonimizado),
              dataEmissao: dtEmissao,
              setorId: parseInt(setorId, 10),
              criadoPorId: user.id
            },
            include: {
              setor: { select: { id: true, nome: true } },
              criadoPor: { select: { id: true, nome: true, email: true } },
              canceladoPor: { select: { id: true, nome: true, email: true } }
            }
          });

          return { oficio: created, config };
        });
      } catch (err) {
        // Retry apenas em caso de colisão transitória de concorrência
        if ((err?.code === 'P2002' || err?.code === 'P2034') && attempt < 4) {
          continue;
        }
        throw err;
      }
    }
    throw new Error('Não foi possível gerar a numeração sequencial após múltiplas tentativas.');
  });
}

function podeVisualizarConteudoReal(oficio, user) {
  if (!oficio) return false;
  if (!oficio.anonimizado) return true;
  if (!user) return false;
  return oficio.criadoPorId === user.id || Boolean(user.podeVerOficiosAnonimizados);
}

function podeEditarOficio(oficio, user) {
  if (!oficio || !user) return false;
  if (oficio.status === 'CANCELADO') return false;
  if (user.perfil === 'LEITURA') return false;
  if (user.perfil === 'ADMIN') {
    if (!oficio.anonimizado) return true;
    return oficio.criadoPorId === user.id || Boolean(user.podeVerOficiosAnonimizados);
  }
  if (user.perfil === 'GESTOR') {
    return oficio.criadoPorId === user.id;
  }
  return false;
}

function podeCancelarOficio(oficio, user) {
  return podeEditarOficio(oficio, user);
}

function maskOficioForUser(oficio, user, config = {}) {
  const canViewReal = podeVisualizarConteudoReal(oficio, user);

  if (!canViewReal) {
    const ocultarSetor = Boolean(config?.oficioAnonimizadoOcultarSetor);
    return {
      id: oficio.id,
      numero: oficio.numero,
      ano: oficio.ano,
      numeroFormatado: oficio.numeroFormatado,
      destinatario: 'Ofício Anonimizado',
      descricao: 'Conteúdo restrito ao emissor',
      observacoes: null,
      status: oficio.status,
      anonimizado: true,
      dataEmissao: oficio.dataEmissao,
      dataEnvio: oficio.dataEnvio,
      protocoloExterno: null,
      anexoNome: null,
      anexoPath: null,
      anexoMime: null,
      anexoTamanho: null,
      canceladoEm: oficio.canceladoEm,
      canceladoPorId: null,
      canceladoPor: oficio.canceladoPorId ? { id: null, nome: 'Emissor Sigiloso' } : null,
      motivoCancelamento: oficio.status === 'CANCELADO' ? 'Motivo restrito' : null,
      setorId: ocultarSetor ? null : oficio.setorId,
      setor: ocultarSetor
        ? { id: null, nome: 'Setor Sigiloso' }
        : (oficio.setor ? { id: oficio.setor.id, nome: oficio.setor.nome } : null),
      criadoPorId: null,
      criadoPor: { id: null, nome: 'Emissor Sigiloso' },
      createdAt: oficio.createdAt,
      updatedAt: oficio.updatedAt,
      conteudoRestrito: true,
      temAnexo: false,
      podeEditar: false,
      podeCancelar: false
    };
  }

  return {
    id: oficio.id,
    numero: oficio.numero,
    ano: oficio.ano,
    numeroFormatado: oficio.numeroFormatado,
    destinatario: oficio.destinatario,
    descricao: oficio.descricao,
    observacoes: oficio.observacoes,
    status: oficio.status,
    anonimizado: Boolean(oficio.anonimizado),
    dataEmissao: oficio.dataEmissao,
    dataEnvio: oficio.dataEnvio,
    protocoloExterno: oficio.protocoloExterno,
    anexoNome: oficio.anexoNome,
    anexoPath: oficio.anexoPath ? path.basename(oficio.anexoPath) : null,
    anexoMime: oficio.anexoMime,
    anexoTamanho: oficio.anexoTamanho,
    canceladoEm: oficio.canceladoEm,
    canceladoPorId: oficio.canceladoPorId,
    canceladoPor: oficio.canceladoPor
      ? { id: oficio.canceladoPor.id, nome: oficio.canceladoPor.nome }
      : null,
    motivoCancelamento: oficio.motivoCancelamento,
    setorId: oficio.setorId,
    setor: oficio.setor ? { id: oficio.setor.id, nome: oficio.setor.nome } : null,
    criadoPorId: oficio.criadoPorId,
    criadoPor: oficio.criadoPor
      ? { id: oficio.criadoPor.id, nome: oficio.criadoPor.nome }
      : null,
    createdAt: oficio.createdAt,
    updatedAt: oficio.updatedAt,
    conteudoRestrito: false,
    temAnexo: Boolean(oficio.anexoPath),
    podeEditar: podeEditarOficio(oficio, user),
    podeCancelar: podeCancelarOficio(oficio, user)
  };
}

/**
 * Monta cláusula WHERE base para listagem/exportação com proteção contra inferência
 * de campos sigilosos (incluindo setor quando oficioAnonimizadoOcultarSetor=true).
 */
function buildOficiosBaseWhere({
  ano,
  status,
  setorId,
  somenteMeus,
  tipoSigilo,
  dataInicio,
  dataFim,
  user,
  config
}) {
  const andClauses = [];

  if (ano && String(ano).toUpperCase() !== 'TODOS') {
    const parsedAno = parseInt(ano, 10);
    if (!Number.isNaN(parsedAno)) {
      andClauses.push({ ano: parsedAno });
    }
  }

  if (status && String(status).toUpperCase() !== 'TODOS') {
    andClauses.push({ status: String(status).toUpperCase().trim() });
  }

  if (setorId && String(setorId).toUpperCase() !== 'TODOS') {
    const parsedSetorId = parseInt(setorId, 10);
    if (!Number.isNaN(parsedSetorId)) {
      andClauses.push({ setorId: parsedSetorId });
      // Evita inferir o setor de ofícios anonimizados de terceiros quando o setor estiver oculto
      if (config?.oficioAnonimizadoOcultarSetor && !user?.podeVerOficiosAnonimizados) {
        andClauses.push({
          OR: [
            { anonimizado: false },
            { criadoPorId: user.id }
          ]
        });
      }
    }
  }

  if (String(somenteMeus).toLowerCase() === 'true') {
    andClauses.push({ criadoPorId: user.id });
  }

  const sig = String(tipoSigilo || 'TODOS').toUpperCase().trim();
  if (sig === 'COMUNS') {
    andClauses.push({ anonimizado: false });
  } else if (sig === 'ANONIMIZADOS') {
    andClauses.push({ anonimizado: true });
  }

  if (dataInicio || dataFim) {
    const range = {};
    if (dataInicio) {
      const start = new Date(`${String(dataInicio).trim()}T00:00:00.000Z`);
      if (!Number.isNaN(start.getTime())) range.gte = start;
    }
    if (dataFim) {
      const end = new Date(`${String(dataFim).trim()}T23:59:59.999Z`);
      if (!Number.isNaN(end.getTime())) range.lte = end;
    }
    if (Object.keys(range).length > 0) {
      andClauses.push({ dataEmissao: range });
    }
  }

  return andClauses.length > 0 ? { AND: andClauses } : {};
}

/**
 * Filtro textual anti-inferência:
 * - numeroFormatado pode ser buscado em todos os registros;
 * - destinatario, descricao, observacoes e protocoloExterno SÓ casam quando o usuário
 *   tem permissão de ver o conteúdo real daquele ofício.
 */
function matchesSearchQuery(oficio, q, user) {
  const term = String(q || '').trim().toLowerCase();
  if (!term) return true;

  if (String(oficio.numeroFormatado || '').toLowerCase().includes(term)) {
    return true;
  }

  if (!podeVisualizarConteudoReal(oficio, user)) {
    return false;
  }

  return (
    String(oficio.destinatario || '').toLowerCase().includes(term) ||
    String(oficio.descricao || '').toLowerCase().includes(term) ||
    String(oficio.observacoes || '').toLowerCase().includes(term) ||
    String(oficio.protocoloExterno || '').toLowerCase().includes(term)
  );
}

/**
 * Sanitização obrigatória para Trilha de Auditoria (AuditLog):
 * Para ofícios anonimizados, NUNCA grava destinatario, descricao, observacoes,
 * anexoNome ou motivoCancelamento no log de auditoria.
 */
function buildOficioAuditDetails(oficio, extra = {}) {
  if (oficio.anonimizado) {
    return {
      oficioId: oficio.id,
      numeroFormatado: oficio.numeroFormatado,
      anonimizado: true,
      status: oficio.status
    };
  }
  return {
    oficioId: oficio.id,
    numeroFormatado: oficio.numeroFormatado,
    anonimizado: false,
    status: oficio.status,
    setorId: oficio.setorId,
    destinatario: oficio.destinatario,
    ...extra
  };
}

function buildOficioAuditSummary(oficio, acaoLabel) {
  if (oficio.anonimizado) {
    return `${acaoLabel}: ${oficio.numeroFormatado} [Anonimizado]`;
  }
  return `${acaoLabel}: ${oficio.numeroFormatado} — ${oficio.destinatario}`;
}

module.exports = {
  OFICIO_CONFIG_KEYS,
  parseBool,
  parseIntClamped,
  parseDateSafe,
  getOficioConfig,
  formatOficioNumero,
  getProximoNumeroPrevisto,
  syncOficioImplantationNumber,
  reservarOficio,
  podeVisualizarConteudoReal,
  podeEditarOficio,
  podeCancelarOficio,
  maskOficioForUser,
  buildOficiosBaseWhere,
  matchesSearchQuery,
  buildOficioAuditDetails,
  buildOficioAuditSummary
};
