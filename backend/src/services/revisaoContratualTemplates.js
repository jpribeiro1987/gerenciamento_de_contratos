// Templates oficiais baseados em checklist_de_revis_o_contratual.md

const CHECKLIST_ETAPA_1 = [
  {
    key: 'recebimento_demanda',
    titulo: 'Recebimento da demanda e minuta',
    descricao: 'Conferir se a solicitação contém justificativa, proposta comercial e minuta base.'
  },
  {
    key: 'qualificacao_partes',
    titulo: 'Qualificação das partes',
    descricao: 'Validar razão social, CNPJ/CPF e endereços atualizados no preâmbulo.'
  },
  {
    key: 'poderes_representacao',
    titulo: 'Poderes de representação',
    descricao: 'Conferir contrato social, estatuto ou procuração vigente dos signatários.'
  },
  {
    key: 'regularidade_cadastral',
    titulo: 'Regularidade cadastral',
    descricao: 'Consultar certidões negativas e situação fiscal da contraparte.'
  },
  {
    key: 'disparo_analise_setorial',
    titulo: 'Disparo para análise setorial',
    descricao: 'Encaminhar a minuta e anexos técnicos simultaneamente para as áreas avaliadoras.'
  }
];

const CHECKLIST_ETAPA_2_TECNICA = [
  {
    key: 'clareza_objeto',
    titulo: 'Clareza do Objeto',
    descricao: 'O escopo descreve exatamente o que será entregue ou prestado, sem ambiguidades?'
  },
  {
    key: 'anexo_tecnico',
    titulo: 'Anexo Técnico / Memorial Descritivo',
    descricao: 'As especificações técnicas estão completas e anexadas ao contrato?'
  },
  {
    key: 'obrigacoes_operacionais',
    titulo: 'Obrigações Operacionais',
    descricao: 'Estão claros os entregáveis do contratado e os insumos/acessos que nossa equipe precisará fornecer?'
  },
  {
    key: 'niveis_servico_sla',
    titulo: 'Níveis de Serviço (SLA)',
    descricao: 'Os indicadores de desempenho, metas e prazos de atendimento estão adequados à operação?'
  },
  {
    key: 'cronograma_vigencia',
    titulo: 'Cronograma e Vigência',
    descricao: 'Os prazos de entrega, marcos intermediários e vigência atendem à necessidade do projeto?'
  }
];

const CHECKLIST_ETAPA_3_FINANCEIRO = [
  {
    key: 'precos_condicoes',
    titulo: 'Preços e Condições',
    descricao: 'Os valores (unitário/total) conferem com a proposta comercial aprovada e o orçamento disponível?'
  },
  {
    key: 'forma_prazo_pagamento',
    titulo: 'Forma e Prazo de Pagamento',
    descricao: 'As datas de vencimento, marcos de faturamento e exigência de Nota Fiscal seguem a política da empresa?'
  },
  {
    key: 'reajuste_contratual',
    titulo: 'Reajuste Contratual',
    descricao: 'O índice (IPCA, IGP-M, etc.) e a periodicidade (anual) estão adequados?'
  },
  {
    key: 'tributacao_retencoes',
    titulo: 'Tributação e Retenções',
    descricao: 'A responsabilidade pelos impostos incidentes e retenções na fonte está devidamente especificada?'
  }
];

const CHECKLIST_ETAPA_4_JURIDICO = [
  {
    key: 'penalidades_rescisao',
    titulo: 'Penalidades e Rescisão',
    descricao: 'As multas por atraso/descumprimento são proporcionais e as regras de rescisão/aviso prévio protegem a organização?'
  },
  {
    key: 'limitacao_responsabilidade',
    titulo: 'Limitação de Responsabilidade e Garantias',
    descricao: 'Há teto de indenização e garantias adequadas (caução, fiança, garantia técnica)?'
  },
  {
    key: 'sigilo_lgpd',
    titulo: 'Sigilo (NDA) e LGPD',
    descricao: 'As cláusulas de confidencialidade e os papéis no tratamento de dados pessoais (Controlador/Operador) estão em conformidade?'
  },
  {
    key: 'propriedade_intelectual',
    titulo: 'Propriedade Intelectual e Vínculo',
    descricao: 'Está definida a titularidade sobre criações/códigos e a inexistência de vínculo empregatício?'
  },
  {
    key: 'foro_arbitragem',
    titulo: 'Foro / Arbitragem',
    descricao: 'A cláusula de resolução de conflitos e eleição de foro é favorável?'
  }
];

const CHECKLIST_ETAPA_5 = [
  {
    key: 'consolidacao_minuta_final',
    titulo: 'Consolidação da Minuta Final',
    descricao: 'Todas as alterações solicitadas pelas áreas foram incorporadas e validadas pela contraparte?'
  },
  {
    key: 'aprovacao_alcada_executiva',
    titulo: 'Aprovação da Alçada Executiva / Diretoria',
    descricao: 'Autorização formal obtida conforme a matriz de alçadas da empresa.'
  },
  {
    key: 'coleta_assinaturas',
    titulo: 'Coleta de Assinaturas',
    descricao: 'Envio para assinatura digital/física de todas as partes e testemunhas.'
  },
  {
    key: 'conferencia_pos_assinatura',
    titulo: 'Conferência Pós-Assinatura',
    descricao: 'Verificação da integridade das assinaturas e certificados digitais.'
  },
  {
    key: 'publicacao_arquivamento',
    titulo: 'Publicação e Arquivamento',
    descricao: 'Registro no sistema de gestão de contratos, publicação e comunicação oficial às áreas envolvidas.'
  }
];

function buildChecklistState(template) {
  return template.map(item => ({
    key: item.key,
    titulo: item.titulo,
    descricao: item.descricao,
    marcado: false,
    atualizadoPor: null,
    atualizadoEm: null
  }));
}

const ETAPAS_PARALELAS_CONFIG = [
  {
    codigo: 'TECNICA',
    numero: 2,
    nome: 'Validação Técnica e de Escopo',
    areaLabel: 'Área Solicitante / Técnica',
    foco: 'Foco na execução operacional, entregas e métricas de qualidade.',
    template: CHECKLIST_ETAPA_2_TECNICA
  },
  {
    codigo: 'FINANCEIRO',
    numero: 3,
    nome: 'Validação Orçamentária e Fiscal',
    areaLabel: 'Financeiro / Compras',
    foco: 'Foco na viabilidade econômica, fluxo de caixa e conformidade tributária.',
    template: CHECKLIST_ETAPA_3_FINANCEIRO
  }
];

const prisma = require('../prisma');

const CUSTOM_CHECKLIST_KEYS = {
  etapa1: 'CHECKLIST_CUSTOM_ETAPA1',
  tecnica: 'CHECKLIST_CUSTOM_TECNICA',
  financeiro: 'CHECKLIST_CUSTOM_FINANCEIRO',
  etapa5: 'CHECKLIST_CUSTOM_ETAPA5'
};

function sanitizeChecklistTemplate(rawList, fallback) {
  if (!Array.isArray(rawList) || rawList.length === 0) return fallback;
  const cleaned = rawList
    .map((item, idx) => ({
      key: String(item?.key || `custom_${idx + 1}`).trim(),
      titulo: String(item?.titulo || '').trim(),
      descricao: String(item?.descricao || '').trim()
    }))
    .filter(item => item.titulo.length > 0);
  return cleaned.length > 0 ? cleaned : fallback;
}

async function getChecklistTemplates() {
  try {
    const rows = await prisma.configuracao.findMany({
      where: { chave: { in: Object.values(CUSTOM_CHECKLIST_KEYS) } }
    });
    const map = {};
    rows.forEach(r => {
      try { map[r.chave] = JSON.parse(r.valor); } catch { /* ignore */ }
    });

    return {
      etapa1: sanitizeChecklistTemplate(map[CUSTOM_CHECKLIST_KEYS.etapa1], CHECKLIST_ETAPA_1),
      tecnica: sanitizeChecklistTemplate(map[CUSTOM_CHECKLIST_KEYS.tecnica], CHECKLIST_ETAPA_2_TECNICA),
      financeiro: sanitizeChecklistTemplate(map[CUSTOM_CHECKLIST_KEYS.financeiro], CHECKLIST_ETAPA_3_FINANCEIRO),
      etapa5: sanitizeChecklistTemplate(map[CUSTOM_CHECKLIST_KEYS.etapa5], CHECKLIST_ETAPA_5)
    };
  } catch {
    return {
      etapa1: CHECKLIST_ETAPA_1,
      tecnica: CHECKLIST_ETAPA_2_TECNICA,
      financeiro: CHECKLIST_ETAPA_3_FINANCEIRO,
      etapa5: CHECKLIST_ETAPA_5
    };
  }
}

module.exports = {
  CHECKLIST_ETAPA_1,
  CHECKLIST_ETAPA_2_TECNICA,
  CHECKLIST_ETAPA_3_FINANCEIRO,
  CHECKLIST_ETAPA_4_JURIDICO,
  CHECKLIST_ETAPA_5,
  ETAPAS_PARALELAS_CONFIG,
  CUSTOM_CHECKLIST_KEYS,
  buildChecklistState,
  getChecklistTemplates,
  sanitizeChecklistTemplate
};
