const express = require('express');

const router = express.Router();
const prisma = require('../prisma');
const { authenticateToken, requireRoles, requireAdminModules } = require('../middleware/auth');

router.use(authenticateToken, requireRoles('ADMIN'), requireAdminModules('configuracoes'));

// Obter todos os alertas unificados
router.get('/', async (req, res) => {
  try {
    const historicoContratos = await prisma.historicoAlerta.findMany({
      include: { contrato: { select: { empresa: true } } },
    });
    const historicoItts = await prisma.historicoAlertaItt.findMany({
      include: { itt: { select: { titulo: true } } },
    });
    const historicoDocumentos = await prisma.historicoAlertaDocumento.findMany({
      include: { documento: { select: { titulo: true } } },
    });
    const historicoEsclarecimentos = await prisma.esclarecimentoCobrancaLog.findMany({
      include: { esclarecimento: true }
    });

    const unified = [
      ...historicoContratos.map(a => ({ ...a, tipo: 'Contrato', nome: a.contrato?.empresa || `ID: ${a.contratoId}` })),
      ...historicoItts.map(a => ({ ...a, tipo: 'ITT', nome: a.itt?.titulo || `ID: ${a.ittId}` })),
      ...historicoDocumentos.map(a => ({ ...a, tipo: 'Documento', nome: a.documento?.titulo || `ID: ${a.documentoId}` })),
      ...historicoEsclarecimentos.map(a => ({
        id: a.id,
        data_envio: a.enviado_em,
        destinatarios: a.destinatarios,
        status_envio: a.tipo_envio === 'COBRANCA_MANUAL'
          ? (a.status_envio === 'SUCESSO' ? 'SUCESSO_MANUAL' : 'ERRO_MANUAL')
          : a.status_envio,
        erro: a.erro,
        tipo: `Esclarecimento (${a.tipo_envio})`,
        nome: `Esclarecimento #${a.esclarecimentoId} (${a.esclarecimento?.entidade_tipo || ''})`
      }))
    ];

    unified.sort((a, b) => new Date(b.data_envio) - new Date(a.data_envio));

    res.json(unified);
  } catch (error) {
    console.error("Erro no alertas:", error);
    res.status(500).json({ error: 'Erro ao buscar histórico de e-mails' });
  }
});

// Limpar todos os alertas
router.delete('/', async (req, res) => {
  try {
    await prisma.historicoAlerta.deleteMany();
    await prisma.historicoAlertaItt.deleteMany();
    await prisma.historicoAlertaDocumento.deleteMany();
    res.status(204).send();
  } catch (error) {
    res.status(500).json({ error: 'Erro ao limpar histórico de e-mails' });
  }
});

module.exports = router;
