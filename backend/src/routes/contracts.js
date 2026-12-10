const express = require('express');
const multer = require('multer');
const { sendEmail } = require('../services/emailService');
const { ensureInitialEmailsSnapshot, resolveEmailsCobranca } = require('../services/cobrancaHelper');

const router = express.Router();
const prisma = require('../prisma');

// Configuração do Multer para armazenamento em memória (para converter em Base64)
const upload = multer({ 
  storage: multer.memoryStorage(),
  limits: { fileSize: 20 * 1024 * 1024, fieldSize: 20 * 1024 * 1024 } // Limite de 20MB
});

// Get all contracts
router.get('/', async (req, res) => {
  const { setorId } = req.query;
  
  try {
    const sectorMap = await ensureInitialEmailsSnapshot();
    const whereClause = setorId ? { setorId: parseInt(setorId) } : {};
    
    const contracts = await prisma.contrato.findMany({
      where: whereClause,
      select: {
        id: true,
        empresa: true,
        setorId: true,
        prazo_rescisao_dias: true,
        valor: true,
        valor_tipo: true,
        unidade_medida: true,
        valor_observacao: true,
        data_contratacao: true,
        data_vigencia_fim: true,
        renovacao_automatica: true,
        dias_alerta: true,
        emails_cobranca: true,
        status: true,
        status_anterior: true,
        observacao: true,
        criado_por: true,
        atualizado_em: true,
        criado_em: true,
        setor: true,
        aditivos: {
          orderBy: { criado_em: 'desc' },
          take: 1,
          select: {
            id: true,
            contratoId: true,
            descricao: true,
            data_assinatura: true,
            nova_data_vigencia: true,
            novo_valor: true,
            criado_em: true
          }
        }
      },
      orderBy: { data_vigencia_fim: 'asc' }
    });

    const contratosAnexos = await prisma.$queryRaw`SELECT id, SUBSTR(anexos, 1, 50) as mime FROM Contrato WHERE anexos IS NOT NULL`;
    const aditivosAnexos = await prisma.$queryRaw`SELECT id, SUBSTR(anexos, 1, 50) as mime FROM Aditivo WHERE anexos IS NOT NULL`;

    const mapContratos = {};
    for (const row of contratosAnexos) mapContratos[row.id] = row.mime;

    const mapAditivos = {};
    for (const row of aditivosAnexos) mapAditivos[row.id] = row.mime;

    contracts.forEach(c => {
      c.emails_cobranca = resolveEmailsCobranca(c, sectorMap);
      if (mapContratos[c.id]) c.anexos = mapContratos[c.id];
      if (c.aditivos && c.aditivos.length > 0) {
        c.aditivos.forEach(ad => {
          if (mapAditivos[ad.id]) ad.anexos = mapAditivos[ad.id];
        });
      }
    });

    // Calcular o status dinamicamente baseado na data de hoje
    const today = new Date();
    today.setHours(0,0,0,0);

    const updatedContracts = contracts.map(contract => {
      if (contract.status === 'ENCERRADO' || contract.status === 'RENOVADO' || contract.status === 'EM_ANALISE' || contract.status === 'EM_ESCLARECIMENTO') {
        return contract;
      }
      
      if (!contract.data_vigencia_fim) {
        return contract;
      }

      const diffTime = new Date(contract.data_vigencia_fim).getTime() - today.getTime();
      const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));

      let calcStatus = 'VIGENTE';
      if (diffDays < 0) {
        calcStatus = 'VENCIDO';
      } else if (diffDays <= contract.dias_alerta) {
        calcStatus = 'A_VENCER';
      }

      return { ...contract, status: calcStatus };
    });

    res.json(updatedContracts);
  } catch (error) {
    res.status(500).json({ error: 'Erro ao buscar contratos' });
  }
});

// Create new contract
router.post('/', upload.single('pdf'), async (req, res) => {
  try {
    const data = req.body;
    
    let anexos = null;
    if (req.file) {
      anexos = req.file.mimetype + '|' + req.file.buffer.toString('base64');
    }

    const newContract = await prisma.contrato.create({
      data: {
        empresa: data.empresa,
        setorId: parseInt(data.setorId),
        valor: data.valor ? parseFloat(data.valor) : null,
        unidade_medida: data.unidade_medida || null,
        data_contratacao: data.data_contratacao ? new Date(data.data_contratacao) : null,
        data_vigencia_fim: data.data_vigencia_fim ? new Date(data.data_vigencia_fim) : null,
        renovacao_automatica: data.renovacao_automatica === 'true',
        dias_alerta: data.dias_alerta ? parseInt(data.dias_alerta) : 30,
        emails_cobranca: data.emails_cobranca || '',
        prazo_rescisao_dias: data.prazo_rescisao_dias ? parseInt(data.prazo_rescisao_dias) : null,
        status: data.status || 'VIGENTE',
        observacao: data.observacao,
        anexos: anexos
      }
    });
    res.status(201).json(newContract);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Erro ao criar contrato' });
  }
});

// Update contract
router.put('/:id', upload.single('pdf'), async (req, res) => {
  try {
    const { id } = req.params;
    const data = req.body;

    const updateData = {};
    
    if (data.empresa !== undefined) updateData.empresa = data.empresa;
    if (data.setorId !== undefined) updateData.setorId = parseInt(data.setorId);
    if (data.valor !== undefined) updateData.valor = data.valor ? parseFloat(data.valor) : null;
    if (data.unidade_medida !== undefined) updateData.unidade_medida = data.unidade_medida;
    if (data.data_contratacao !== undefined) updateData.data_contratacao = data.data_contratacao ? new Date(data.data_contratacao) : null;
    if (data.data_vigencia_fim !== undefined) updateData.data_vigencia_fim = data.data_vigencia_fim ? new Date(data.data_vigencia_fim) : null;
    if (data.renovacao_automatica !== undefined) updateData.renovacao_automatica = data.renovacao_automatica === 'true' || data.renovacao_automatica === true;
    if (data.dias_alerta !== undefined) updateData.dias_alerta = data.dias_alerta ? parseInt(data.dias_alerta) : 30;
    if (data.emails_cobranca !== undefined) updateData.emails_cobranca = data.emails_cobranca;
    if (data.prazo_rescisao_dias !== undefined) updateData.prazo_rescisao_dias = data.prazo_rescisao_dias ? parseInt(data.prazo_rescisao_dias) : null;
    if (data.observacao !== undefined) updateData.observacao = data.observacao;
    if (data.status !== undefined) updateData.status = data.status;

    if (req.file) {
      updateData.anexos = req.file.mimetype + '|' + req.file.buffer.toString('base64');
    }

    const updated = await prisma.contrato.update({
      where: { id: parseInt(id) },
      data: updateData
    });
    res.json(updated);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Erro ao atualizar contrato' });
  }
});

// Download/View PDF
router.get('/:id/anexo', async (req, res) => {
  try {
    const { id } = req.params;
    const contract = await prisma.contrato.findUnique({ where: { id: parseInt(id) } });

    if (!contract || !contract.anexos) {
      return res.status(404).json({ error: 'Anexo não encontrado' });
    }

    let mimeType = 'application/pdf';
    let base64Data = contract.anexos;
    let extension = 'pdf';

    if (contract.anexos.includes('|')) {
      const parts = contract.anexos.split('|');
      mimeType = parts[0];
      base64Data = parts[1];
      if (mimeType.includes('msword')) extension = 'doc';
      if (mimeType.includes('wordprocessingml')) extension = 'docx';
    }

    const fileBuffer = Buffer.from(base64Data, 'base64');
    res.setHeader('Content-Type', mimeType);
    res.setHeader('Content-Disposition', `inline; filename="contrato_${id}.${extension}"`);
    res.send(fileBuffer);
  } catch (error) {
    res.status(500).json({ error: 'Erro ao buscar anexo' });
  }
});

// Delete contract PDF
router.delete('/:id/anexo', async (req, res) => {
  try {
    const { id } = req.params;
    await prisma.contrato.update({
      where: { id: parseInt(id) },
      data: { anexos: null }
    });
    res.status(204).send();
  } catch (error) {
    res.status(500).json({ error: 'Erro ao remover anexo' });
  }
});

// Send manual alert email
router.post('/:id/alert-manual', async (req, res) => {
  try {
    const { id } = req.params;
    const contract = await prisma.contrato.findUnique({
      where: { id: parseInt(id) },
      include: {
        setor: {
          include: { usuarios: true }
        }
      }
    });

    if (!contract) return res.status(404).json({ error: 'Contrato não encontrado' });

    const sectorMap = await ensureInitialEmailsSnapshot();
    const effectiveEmails = resolveEmailsCobranca(contract, sectorMap);
    let emails = effectiveEmails ? effectiveEmails.split(',').map(e => e.trim()).filter(e => e) : [];
    const uniqueEmails = [...new Set(emails)].join(',');
    if (!uniqueEmails) {
      return res.status(400).json({ error: 'Nenhum e-mail de cobrança configurado para este contrato.' });
    }

    const configSubject = await prisma.configuracao.findUnique({ where: { chave: 'EMAIL_TEMPLATE_SUBJECT_CONTRATO' } });
    const configBody = await prisma.configuracao.findUnique({ where: { chave: 'EMAIL_TEMPLATE_BODY_CONTRATO' } });

    let subject = configSubject?.valor || `Alerta Manual de Contrato: {{empresa}}`;
    let html = configBody?.valor || `<p>Atenção ao contrato com a empresa <b>{{empresa}}</b> (Setor: {{setor}}).</p><p>Vencimento previsto para o dia {{data_vencimento}}.</p>`;

    const dataFormatada = contract.data_vigencia_fim 
      ? new Date(contract.data_vigencia_fim).toLocaleDateString('pt-BR') 
      : 'Indeterminado';

    // Calculate days left
    let diffDays = '-';
    if (contract.data_vigencia_fim) {
      const today = new Date();
      today.setHours(0,0,0,0);
      const diffTime = new Date(contract.data_vigencia_fim).getTime() - today.getTime();
      diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
    }

    const diasAbs = Math.abs(diffDays);
    const prazoTexto = diffDays > 0 ? `vencerá em ${diasAbs} dias` :
                       diffDays === 0 ? `vence hoje` :
                       `venceu há ${diasAbs} dias`;

    subject = subject
      .replace(/vencer[áa] em {{dias}} dias/gi, prazoTexto)
      .replace(/{{tipo}}/g, 'Contrato')
      .replace(/{{empresa}}/g, contract.empresa)
      .replace(/{{setor}}/g, contract.setor.nome)
      .replace(/{{dias}}/g, diasAbs)
      .replace(/{{prazo_texto}}/g, prazoTexto)
      .replace(/{{data_vencimento}}/g, dataFormatada)
            .replace(/{{status_vencimento}}/g, diffDays >= 0 ? 'VENCERÁ EM' : 'VENCEU HÁ');

    html = html
      .replace(/vencer[áa] em {{dias}} dias/gi, prazoTexto)
      .replace(/{{tipo}}/g, 'Contrato')
      .replace(/{{empresa}}/g, contract.empresa)
      .replace(/{{setor}}/g, contract.setor.nome)
      .replace(/{{dias}}/g, diasAbs)
      .replace(/{{prazo_texto}}/g, prazoTexto)
      .replace(/{{data_vencimento}}/g, dataFormatada)
            .replace(/{{status_vencimento}}/g, diffDays >= 0 ? 'VENCERÁ EM' : 'VENCEU HÁ');

    const { success, error } = await sendEmail(uniqueEmails, subject, html);

    // Record manual alert
    await prisma.historicoAlerta.create({
      data: {
        contratoId: contract.id,
        destinatarios: uniqueEmails,
        status_envio: success ? 'SUCESSO_MANUAL' : 'ERRO_MANUAL',
        erro: error
      }
    });

    if (success) {
      res.json({ message: 'Alerta enviado com sucesso' });
    } else {
      res.status(500).json({ error: 'Falha ao enviar e-mail' });
    }
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Erro ao enviar alerta manual' });
  }
});

// Delete contract
router.delete('/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const parsedId = parseInt(id);

    // Apagar manualmente os registros dependentes para evitar erro de Foreign Key do SQLite
    await prisma.historicoAlerta.deleteMany({
      where: { contratoId: parsedId }
    });
    
    await prisma.aditivo.deleteMany({
      where: { contratoId: parsedId }
    });

    await prisma.esclarecimento.deleteMany({
      where: { entidade_tipo: 'contrato', entidade_id: parsedId }
    });

    await prisma.contrato.delete({
      where: { id: parsedId }
    });
    
    res.status(204).send();
  } catch (error) {
    console.error("Erro ao excluir contrato:", error);
    res.status(500).json({ error: 'Erro ao excluir contrato' });
  }
});

// --- ADITIVOS ---

// Get all aditivos for a contract
router.get('/:id/aditivos', async (req, res) => {
  try {
    const { id } = req.params;
    const aditivos = await prisma.aditivo.findMany({
      where: { contratoId: parseInt(id) },
      orderBy: { criado_em: 'desc' }
    });
    res.json(aditivos);
  } catch (error) {
    res.status(500).json({ error: 'Erro ao buscar aditivos' });
  }
});

// Create new aditivo
router.post('/:id/aditivos', upload.single('pdf'), async (req, res) => {
  try {
    const { id } = req.params;
    const data = req.body;
    
    let anexos = null;
    if (req.file) {
      anexos = req.file.mimetype + '|' + req.file.buffer.toString('base64');
    }

    const nova_data = new Date(data.nova_data_vigencia);
    const data_assinatura = data.data_assinatura ? new Date(data.data_assinatura) : null;
    const novo_valor = data.novo_valor ? parseFloat(data.novo_valor) : null;

    // Create aditivo
    const aditivo = await prisma.aditivo.create({
      data: {
        contratoId: parseInt(id),
        descricao: data.descricao,
        data_assinatura: data_assinatura,
        nova_data_vigencia: nova_data,
        novo_valor: novo_valor,
        anexos: anexos
      }
    });

    // Update parent contract
    const updateData = { data_vigencia_fim: nova_data };
    if (novo_valor !== null) {
      updateData.valor = novo_valor;
    }
    // Also, update status to VIGENTE if it was VENCIDO or A_VENCER, depending on the new date
    const now = new Date();
    const diffTime = nova_data - now;
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
    
    let novoStatus = 'VIGENTE';
    // We don't have dias_alerta here easily, so we just set to VIGENTE if it's in the future
    if (diffDays < 0) {
      novoStatus = 'VENCIDO';
    } else if (diffDays <= 30) { // Defaulting to 30 as a fallback
      novoStatus = 'A_VENCER';
    }
    const contratoAtual = await prisma.contrato.findUnique({ where: { id: parseInt(id) }, select: { status: true } });
    if (contratoAtual?.status === 'EM_ESCLARECIMENTO') {
      updateData.status_anterior = novoStatus;
    } else {
      updateData.status = novoStatus;
    }

    await prisma.contrato.update({
      where: { id: parseInt(id) },
      data: updateData
    });

    res.status(201).json(aditivo);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Erro ao criar aditivo' });
  }
});

// Download/View Aditivo PDF
router.get('/aditivos/:idAditivo/anexo', async (req, res) => {
  try {
    const { idAditivo } = req.params;
    const aditivo = await prisma.aditivo.findUnique({ where: { id: parseInt(idAditivo) } });

    if (!aditivo || !aditivo.anexos) {
      return res.status(404).json({ error: 'Anexo não encontrado' });
    }

    let mimeType = 'application/pdf';
    let base64Data = aditivo.anexos;
    let extension = 'pdf';

    if (aditivo.anexos.includes('|')) {
      const parts = aditivo.anexos.split('|');
      mimeType = parts[0];
      base64Data = parts[1];
      if (mimeType.includes('msword')) extension = 'doc';
      if (mimeType.includes('wordprocessingml')) extension = 'docx';
    }

    const fileBuffer = Buffer.from(base64Data, 'base64');
    res.setHeader('Content-Type', mimeType);
    res.setHeader('Content-Disposition', `inline; filename="aditivo_${idAditivo}.${extension}"`);
    res.send(fileBuffer);
  } catch (error) {
    res.status(500).json({ error: 'Erro ao buscar anexo' });
  }
});

// Delete aditivo PDF
router.delete('/aditivos/:idAditivo/anexo', async (req, res) => {
  try {
    const { idAditivo } = req.params;
    await prisma.aditivo.update({
      where: { id: parseInt(idAditivo) },
      data: { anexos: null }
    });
    res.status(204).send();
  } catch (error) {
    res.status(500).json({ error: 'Erro ao remover anexo do aditivo' });
  }
});

// Delete aditivo
router.delete('/:id/aditivos/:aditivoId', async (req, res) => {
  try {
    const { id, aditivoId } = req.params;
    
    // Deleta o aditivo
    await prisma.aditivo.delete({
      where: { id: parseInt(aditivoId) }
    });

    // Busca o ultimo aditivo restante para tentar reverter a data/valor
    const ultimoAditivo = await prisma.aditivo.findFirst({
      where: { contratoId: parseInt(id) },
      orderBy: { criado_em: 'desc' }
    });

    const contrato = await prisma.contrato.findUnique({ where: { id: parseInt(id) } });
    if (contrato) {
      const updateData = {};
      if (ultimoAditivo) {
        updateData.data_vigencia_fim = ultimoAditivo.nova_data_vigencia;
        if (ultimoAditivo.novo_valor) updateData.valor = ultimoAditivo.novo_valor;
      }
      
      if (Object.keys(updateData).length > 0) {
        // Recalcular status baseado na nova data
        if (updateData.data_vigencia_fim) {
          const diffTime = updateData.data_vigencia_fim - new Date();
          const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
          const contratoAtual = await prisma.contrato.findUnique({ where: { id: parseInt(id) } });
          
          if (!['ENCERRADO', 'CANCELADO', 'RENOVADO', 'EM_ESCLARECIMENTO'].includes(contratoAtual.status)) {
             if (diffDays <= contratoAtual.dias_alerta && diffDays >= 0) {
               updateData.status = 'A_VENCER';
             } else if (diffDays < 0) {
               updateData.status = 'VENCIDO';
             } else {
               updateData.status = 'VIGENTE';
             }
          }
        }
        await prisma.contrato.update({
          where: { id: parseInt(id) },
          data: updateData
        });
      }
    }

    res.status(204).send();
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Erro ao excluir aditivo' });
  }
});

// Edit aditivo
router.put('/:id/aditivos/:aditivoId', upload.single('pdf'), async (req, res) => {
  try {
    const { id, aditivoId } = req.params;
    const data = req.body;
    
    let anexos = undefined;
    if (req.file) {
      anexos = req.file.mimetype + '|' + req.file.buffer.toString('base64');
    }

    const nova_data = new Date(data.nova_data_vigencia);
    const data_assinatura = data.data_assinatura ? new Date(data.data_assinatura) : null;
    const novo_valor = data.novo_valor ? parseFloat(data.novo_valor) : null;

    const updateDataAditivo = {
      descricao: data.descricao,
      data_assinatura: data_assinatura,
      nova_data_vigencia: nova_data,
      novo_valor: novo_valor
    };
    if (anexos !== undefined) updateDataAditivo.anexos = anexos;

    // Atualiza o aditivo
    await prisma.aditivo.update({
      where: { id: parseInt(aditivoId) },
      data: updateDataAditivo
    });

    // Busca o ultimo aditivo restante para tentar reverter/atualizar a data/valor do contrato
    const ultimoAditivo = await prisma.aditivo.findFirst({
      where: { contratoId: parseInt(id) },
      orderBy: { criado_em: 'desc' }
    });

    const contrato = await prisma.contrato.findUnique({ where: { id: parseInt(id) } });
    if (contrato) {
      const updateData = {};
      if (ultimoAditivo) {
        updateData.data_vigencia_fim = ultimoAditivo.nova_data_vigencia;
        if (ultimoAditivo.id === parseInt(aditivoId) && novo_valor !== null) {
            updateData.valor = novo_valor;
        } else if (ultimoAditivo.id !== parseInt(aditivoId)) {
            if (ultimoAditivo.novo_valor !== null) updateData.valor = ultimoAditivo.novo_valor;
        }
      }
      
      if (Object.keys(updateData).length > 0) {
        if (updateData.data_vigencia_fim) {
          const diffTime = updateData.data_vigencia_fim - new Date();
          const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
          
          if (!['ENCERRADO', 'CANCELADO', 'RENOVADO', 'EM_ESCLARECIMENTO'].includes(contrato.status)) {
             if (diffDays <= contrato.dias_alerta && diffDays >= 0) {
               updateData.status = 'A_VENCER';
             } else if (diffDays < 0) {
               updateData.status = 'VENCIDO';
             } else {
               updateData.status = 'VIGENTE';
             }
          }
        }
        await prisma.contrato.update({
          where: { id: parseInt(id) },
          data: updateData
        });
      }
    }

    res.status(200).json({ success: true });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Erro ao editar aditivo' });
  }
});

module.exports = router;
