import React, { useState, useEffect } from 'react';
import axios from 'axios';
import { GitBranch, CheckCircle2, Sparkles, Wrench, ShieldCheck, Plus, Trash2 } from 'lucide-react';

const DEFAULT_RELEASES = [
  {
    versao: 'v2.9.0',
    data: '17/12/2026',
    titulo: 'Módulo de Numeração Centralizada de Ofícios (com Anonimização) e Controle de Módulos para Administradores',
    tipo: 'NOVO RECURSO',
    itens: [
      'Novo módulo "Ofícios" para reserva atômica e sequencial de numeração corporativa (ex.: OF-001/2026), com cards de KPI, próximo número previsto, filtros avançados, paginação e cópia rápida.',
      'Suporte real a Ofícios Anonimizados (Zero Leakage no backend): usuários habilitados podem reservar ofícios sigilosos com mascaramento automático de destinatário, descrição, emissor, protocolo, anexo, busca textual anti-inferência, exportação Excel e sanitização na trilha de auditoria.',
      'Imutabilidade sequencial garantida: ofícios não podem ser excluídos fisicamente, apenas cancelados logicamente com justificativa obrigatória preservando o número na sequência.',
      'Anexos de ofícios salvos diretamente em disco (uploads/oficios/, incluídos automaticamente nos backups .zip) com bloqueio HTTP 403 para terceiros não autorizados.',
      'Nova aba "Numeração de Ofícios" em Configurações (prefixo, dígitos, reinício anual, número inicial e ocultação de setor em ofícios sigilosos) com prévia dinâmica em tempo real.',
      'Integração de Ofícios ao Dashboard (card resumo com atalho), Relatórios (impressão e exportação .xlsx mascarada) e controle granular de módulos permitidos para usuários ADMIN em Setores & Usuários.'
    ]
  },
  {
    versao: 'v2.8.0',
    data: '10/12/2026',
    titulo: 'Evolução Completa do Módulo Elaboração e Revisão Contratual (Kanban, Jurídico Terceirizado, Comparativo e Modelos)',
    tipo: 'NOVO RECURSO',
    itens: [
      'Atalho "Iniciar Revisão" direto na linha de cada contrato em Contratos, com badge "Em Revisão (REV-XXXX)" clicável e trava automática contra revisões duplicadas no mesmo contrato.',
      'Solicitação de Novo Contrato / Revisão pelo perfil Gestor (status "Solicitado" com justificativa da demanda e notificação por e-mail ao Setor de Contratos para triagem).',
      'Rastreabilidade completa do Jurídico Terceirizado na Etapa 4: disparo por e-mail anexando automaticamente a última versão da minuta + resumo das aprovações, cálculo de SLA externo no painel de indicadores e upload/print (Ctrl+V) do parecer do advogado.',
      'Quadro comparativo "Antes × Depois" nas Revisões Contratuais exibindo variação de valor em R$ e %, vigência e quantidade de aditivos anteriores, além de campos de Índice/Data de Próximo Reajuste e Status/Link de Assinatura Digital na publicação.',
      'Nova visualização em Quadro Kanban da esteira, classificação de Prioridade (Normal, Alta, Urgente), aba de Comentários Rápidos com anexos/prints e Dossiê/Ata imprimível completo.',
      'Biblioteca de Modelos de Minuta Padrão (com clonagem automática como v1 ao abrir nova Elaboração) e Checklists Customizáveis + E-mail Padrão do Jurídico em Configurações.',
      'Exportação em Excel (.xlsx) dos processos e do relatório de SLA por Área, registro completo na Trilha de Auditoria e escalonamento automático com cópia ao Admin após 3 dias de atraso.'
    ]
  },
  {
    versao: 'v2.7.0',
    data: '10/12/2026',
    titulo: 'Armazenamento em Disco, Backup Automático, Auditoria, Calendário, Projeção Financeira e Excel (.xlsx)',
    tipo: 'NOVO RECURSO',
    itens: [
      'Armazenamento de novos anexos (Contratos, Aditivos, ITTs, Documentos e Revisões) diretamente em disco (uploads/) com leitura retrocompatível e ferramenta segura em Configurações para migrar anexos Base64 legados do SQLite para o disco e compactar o dev.db.',
      'Backup Automático Agendado diário com política de retenção configurável (em dias), execução manual no servidor, download/exclusão pela interface, volume Docker dedicado e alerta por e-mail em caso de falha.',
      'Trilha de Auditoria Geral (audit_logs) registrando logins, falhas de acesso, trocas de senha, criações, edições, exclusões, backups, restaurações e exportações, com tela de consulta filtrável e exportação em Excel.',
      'Autoatendimento de Alteração de Senha no menu lateral e política opcional de troca obrigatória no primeiro acesso ou após redefinição pelo Administrador.',
      'Notificações Toast não-bloqueantes e Modal de Confirmação moderno substituindo alertas e confirmações nativas do navegador.',
      'Novo módulo de Calendário Unificado de Vencimentos (Contratos, Reajustes, ITTs, CNDs/Documentos e Prazos de Revisão Contratual).',
      'Inteligência financeira no Dashboard: filtro global por setor, gráfico de Projeção Financeira Recorrente (12 meses), campos de Índice/Data de Próximo Reajuste nos contratos e alertas automáticos de reajuste.',
      'Filtros combinados (Busca + Status + Setor + Tipo), paginação e exportação real para Excel (.xlsx) via ExcelJS (substituindo a biblioteca xlsx vulnerável).',
      'Otimização de performance com Code-Splitting no frontend (React.lazy + divisão de chunks no Vite), suíte oficial de testes automatizados (npm test), pipeline CI no GitHub Actions e modelo Caddyfile.example para publicação com HTTPS.'
    ]
  },
  {
    versao: 'v2.6.1',
    data: '10/12/2026',
    titulo: 'Endurecimento de Segurança, Reorganização do Menu e Validação Jurídica Terceirizada',
    tipo: 'MELHORIA',
    itens: [
      'Autenticação JWT obrigatória e controle de acesso por perfil (ADMIN/GESTOR/LEITURA) e setor aplicados em todas as rotas do backend (Contratos, ITTs, Documentos, Usuários, Setores, Configurações, Fila de E-mails, Backup e downloads de anexos).',
      'Proteção contra força bruta (rate limiting) no login, revalidação de sessão via /api/auth/me, mascaramento de senha SMTP na API, remoção de segredo JWT hardcoded no Docker e headers HTTP de segurança no Express e Nginx.',
      'Proteção contra Zip Slip e exaustão de memória (diskStorage) na restauração de backups, validação estrita de MIME + extensão em todos os uploads e escape HTML nos templates de e-mail.',
      'Reorganização do menu lateral: criação da aba "Sobre o Sistema" (reunindo Manual e Versionamento) e inclusão da "Fila de E-mails" dentro de Configurações.',
      'Inclusão dos campos de aprovação do Jurídico terceirizado (aprovado, data e advogado) na Etapa 4 de Consolidação e Publicação.'
    ]
  },
  {
    versao: 'v2.6.0',
    data: '10/12/2026',
    titulo: 'Módulo de Elaboração e Revisão Contratual (Pré-Assinatura) & SLA por Área',
    tipo: 'NOVO RECURSO',
    itens: [
      'Nova aba "Elaboração e Revisão Contratual" com esteira completa de pré-assinatura em 4 etapas no sistema (Triagem Inicial, Validação Técnica, Financeiro/Compras e Consolidação/Publicação — mantendo a análise do Jurídico terceirizado de forma manual por e-mail).',
      'Seleção entre "Elaboração de Novo Contrato" e "Revisão Contratual" vinculada a contratos já cadastrados, com preenchimento automático, visualizador do Contrato Original + Aditivos e atualização do contrato existente com registro de aditivo na publicação.',
      'Unificação do botão "+ Novo Contrato" dentro da aba Contratos (no mesmo padrão da aba de Instruções ITT), simplificando o menu lateral.',
      'Análise paralela multi-setor (Técnica e Financeiro/Compras) com controle de permissão por etapa, emissão de pareceres (Aprovado, Aprovado com Ressalvas, Reprovado), anexos/prints via Ctrl+V e disparo simultâneo de e-mails com link direto.',
      'Versionamento de minutas (v1, v2, v3...) permitindo reenviar ajustes seletivamente apenas para áreas que solicitaram revisão, sem perder aprovações já concluídas.',
      'Integração das pendências de parecer ao Pop-up Persistente do Gestor, cobrança automática diária quando o prazo limite estiver próximo ou vencido, geração de Dossiê/Ata imprimível e painel de Indicadores & SLA por Área.'
    ]
  },
  {
    versao: 'v2.5.0',
    data: '10/12/2026',
    titulo: 'Fluxo de Pedido de Esclarecimento com Aprovação/Reprovação e Cobrança Diária de ITTs',
    tipo: 'NOVO RECURSO',
    itens: [
      'Novo fluxo completo de Pedido de Esclarecimento nos módulos de Contratos, Instruções (ITT) e CNDs & Documentos, com status "Em Esclarecimento", restauração automática do status anterior e upload múltiplo com suporte a arrastar/soltar e colar prints (Ctrl+V).',
      'Pop-up flutuante persistente no canto inferior direito para o perfil Gestor enquanto houver pendências abertas, com opção de salvar resposta parcial ou enviar resposta para aprovação do Administrador.',
      'Fluxo de Aprovação e Reprovação pelo Administrador: ao aprovar, restaura o status anterior, encerra as cobranças e notifica o Gestor por e-mail e no sistema; ao reprovar, permite informar nova descrição detalhada com anexos/prints, devolvendo o item para pendência ativa e retomando cobranças diárias.',
      'Nova aba "Esclarecimentos" com Relatórios Gerenciais completos (KPIs de volume, taxa de aprovação na 1ª tentativa, reprovações/rodadas, tempos de resposta do Gestor, análise do Admin e ciclo total, aging, cobranças enviadas, gráficos, exportação CSV e impressão).',
      'Ajuste na regra de alertas automáticos das ITTs: notificações aos 90 e 60 dias antes do vencimento, passando a enviar cobranças diariamente a partir de 30 dias antes do vencimento (inclusive após expiradas) até a regularização.',
      'Atualização do Manual do Sistema documentando as novas regras de cobrança e o fluxo de esclarecimentos.'
    ]
  },
  {
    versao: 'v2.4.0',
    data: '20/10/2026',
    titulo: 'Destinatários de Cobrança por Registro & Controle de Versionamento',
    tipo: 'NOVO RECURSO',
    itens: [
      'Novo seletor de Destinatários de E-mail de Cobrança diretamente no cadastro e edição de Contratos, ITTs e CNDs/Documentos (seleção de usuários via checkboxes + campo para outros e-mails extras).',
      'Desvinculação do disparo de e-mails de cobrança do cadastro de acesso ao setor (o vínculo de setor agora atua exclusivamente para permissão de visualização no sistema).',
      'Rotina de migração inteligente única na primeira atualização do servidor, mantendo pré-selecionados os e-mails dos usuários nos registros já existentes.',
      'Nova aba de Versionamento e Histórico de Atualizações do sistema.'
    ]
  },
  {
    versao: 'v2.3.1',
    data: '19/10/2026',
    titulo: 'Filtro "Em Análise" nos Relatórios',
    tipo: 'MELHORIA',
    itens: [
      'Adicionada a opção de filtrar registros com o status "Em Análise" na tela de Emissão de Relatórios.',
      'Formatação visual da etiqueta "EM ANÁLISE" na prévia e na versão de impressão dos relatórios.'
    ]
  },
  {
    versao: 'v2.3.0',
    data: '09/10/2026',
    titulo: 'Responsividade Mobile, PWA (Instalação no Chrome) e Segurança no Login',
    tipo: 'NOVO RECURSO',
    itens: [
      'Layout 100% responsivo para acesso pelo navegador do celular e tablets, mantendo todas as funcionalidades.',
      'Suporte a PWA (Progressive Web App), permitindo instalar o sistema como aplicativo pelo navegador Google Chrome no computador ou celular.',
      'Implementação de verificação CAPTCHA matemático na tela de login para proteção contra acessos automatizados.',
      'Ajuste de proporção e centralização da logomarca institucional no menu lateral.'
    ]
  },
  {
    versao: 'v2.2.0',
    data: '08/10/2026',
    titulo: 'Unidades de Medida Dinâmicas e Métricas no Dashboard',
    tipo: 'NOVO RECURSO',
    itens: [
      'Campo de Unidade Contratada no cadastro e edição de contratos (Valor Mensal, Valor Semestral, Valor Anual, Unidade, Por Kilo, etc.).',
      'Gerenciamento dinâmico das Unidades de Medida na aba de Configurações.',
      'Soma separada dos valores contratados por unidade de medida nos cartões do Dashboard e nova coluna na listagem de Contratos.',
      'Inclusão do Manual do Sistema, redesign da tela de login e melhoria na exibição dos gráficos do Dashboard.'
    ]
  },
  {
    versao: 'v2.1.0',
    data: '23/09/2026',
    titulo: 'Otimização de Performance e Backup de Grandes Volumes',
    tipo: 'MELHORIA',
    itens: [
      'Otimização expressiva no carregamento das listagens de Contratos, ITTs e Documentos (carregamento sob demanda de anexos pesados).',
      'Melhoria no download e restauração de Backup Completo (.zip) para suportar grandes volumes de anexos sem sobrecarga de memória.'
    ]
  },
  {
    versao: 'v2.0.0',
    data: '20/08/2026',
    titulo: 'Gestão Completa de Aditivos, Fila Unificada e Status "Em Análise"',
    tipo: 'NOVO RECURSO',
    itens: [
      'Criação, edição e exclusão de Aditivos de Contratos com data de assinatura obrigatória e atualização automática de vigência.',
      'Unificação da Fila de E-mails para auditoria conjunta de alertas de Contratos, ITTs e Documentos.',
      'Adição do status "Em Análise", templates de e-mail independentes por módulo e perfil de acesso "Somente Leitura".',
      'Suporte a anexos em formatos DOC, DOCX e PDF com sanitização automática de nomes de arquivos.'
    ]
  },
  {
    versao: 'v1.0.0',
    data: '01/08/2026',
    titulo: 'Lançamento Inicial do Sistema',
    tipo: 'LANÇAMENTO',
    itens: [
      'Módulos de gestão de Contratos, Instruções Técnicas de Trabalho (ITT) e CNDs & Documentos.',
      'Controle de acesso por perfis (ADMIN e GESTOR) e vinculação por setores.',
      'Robô diário de verificação de vencimentos e envio automático de alertas por e-mail via SMTP.',
      'Emissão de relatórios para impressão e módulo de Backup/Restauração.'
    ]
  }
];

const Versionamento = ({ userRole }) => {
  const [customReleases, setCustomReleases] = useState([]);
  const [showForm, setShowForm] = useState(false);
  const [novaVersao, setNovaVersao] = useState({
    versao: '',
    data: new Date().toLocaleDateString('pt-BR'),
    titulo: '',
    tipo: 'MELHORIA',
    itensTexto: ''
  });

  useEffect(() => {
    axios.get('/api/config').then(res => {
      if (res.data.HISTORICO_VERSOES_CUSTOM) {
        try {
          setCustomReleases(JSON.parse(res.data.HISTORICO_VERSOES_CUSTOM));
        } catch (e) {
          console.error('Erro ao ler histórico customizado:', e);
        }
      }
    }).catch(err => console.error(err));
  }, []);

  const allReleases = [...customReleases, ...DEFAULT_RELEASES];
  const currentVersion = allReleases[0]?.versao || 'v2.6.1';

  const handleAddRelease = async (e) => {
    e.preventDefault();
    const itens = novaVersao.itensTexto
      .split('\n')
      .map(s => s.trim())
      .filter(Boolean);

    if (!novaVersao.versao || !novaVersao.titulo || itens.length === 0) {
      alert('Preencha a versão, o título e pelo menos um item de atualização.');
      return;
    }

    const novoRegistro = {
      id: Date.now(),
      versao: novaVersao.versao,
      data: novaVersao.data || new Date().toLocaleDateString('pt-BR'),
      titulo: novaVersao.titulo,
      tipo: novaVersao.tipo,
      itens
    };

    const atualizados = [novoRegistro, ...customReleases];
    try {
      await axios.post('/api/config', {
        HISTORICO_VERSOES_CUSTOM: JSON.stringify(atualizados)
      });
      setCustomReleases(atualizados);
      setShowForm(false);
      setNovaVersao({
        versao: '',
        data: new Date().toLocaleDateString('pt-BR'),
        titulo: '',
        tipo: 'MELHORIA',
        itensTexto: ''
      });
    } catch (err) {
      alert('Erro ao salvar registro de versão.');
    }
  };

  const handleDeleteCustom = async (id) => {
    if (!window.confirm('Deseja remover esta nota de versão personalizada?')) return;
    const atualizados = customReleases.filter(r => r.id !== id);
    try {
      await axios.post('/api/config', {
        HISTORICO_VERSOES_CUSTOM: JSON.stringify(atualizados)
      });
      setCustomReleases(atualizados);
    } catch (err) {
      alert('Erro ao remover registro de versão.');
    }
  };

  const getBadgeStyle = (tipo) => {
    if (tipo === 'NOVO RECURSO') {
      return { background: 'rgba(79, 70, 229, 0.15)', color: 'var(--primary)', border: '1px solid rgba(79, 70, 229, 0.3)' };
    }
    if (tipo === 'CORREÇÃO') {
      return { background: 'rgba(245, 158, 11, 0.15)', color: 'var(--warning)', border: '1px solid rgba(245, 158, 11, 0.3)' };
    }
    return { background: 'rgba(16, 185, 129, 0.15)', color: 'var(--success)', border: '1px solid rgba(16, 185, 129, 0.3)' };
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
      <header className="flex-between" style={{ flexWrap: 'wrap', gap: '16px' }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <h1 style={{ fontSize: '1.8rem', fontWeight: 600 }}>Versionamento do Sistema</h1>
            <span className="badge" style={{ background: 'var(--primary)', color: '#fff', fontSize: '0.85rem', padding: '4px 12px' }}>
              Versão Atual: {currentVersion}
            </span>
          </div>
          <p style={{ color: 'var(--text-muted)', marginTop: '8px' }}>
            Histórico completo de atualizações, melhorias e novos recursos implementados.
          </p>
        </div>

        {userRole === 'ADMIN' && (
          <button
            onClick={() => setShowForm(!showForm)}
            style={{
              background: 'var(--primary)',
              color: '#fff',
              border: 'none',
              padding: '10px 18px',
              borderRadius: '8px',
              fontWeight: 600,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '8px'
            }}
          >
            <Plus size={18} />
            {showForm ? 'Cancelar' : 'Registrar Atualização'}
          </button>
        )}
      </header>

      {showForm && userRole === 'ADMIN' && (
        <form onSubmit={handleAddRelease} className="glass-card" style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <h3 style={{ margin: 0, fontSize: '1.2rem' }}>Nova Nota de Atualização</h3>
          <div className="grid-3-col">
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
              <label style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>Versão *</label>
              <input
                type="text"
                placeholder="Ex: v2.5.0"
                value={novaVersao.versao}
                onChange={e => setNovaVersao({ ...novaVersao, versao: e.target.value })}
                style={inputStyle}
                required
              />
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
              <label style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>Data *</label>
              <input
                type="text"
                placeholder="DD/MM/AAAA"
                value={novaVersao.data}
                onChange={e => setNovaVersao({ ...novaVersao, data: e.target.value })}
                style={inputStyle}
                required
              />
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
              <label style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>Categoria</label>
              <select
                value={novaVersao.tipo}
                onChange={e => setNovaVersao({ ...novaVersao, tipo: e.target.value })}
                style={inputStyle}
              >
                <option value="NOVO RECURSO">Novo Recurso</option>
                <option value="MELHORIA">Melhoria</option>
                <option value="CORREÇÃO">Correção</option>
              </select>
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
            <label style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>Título da Atualização *</label>
            <input
              type="text"
              placeholder="Resumo principal da atualização"
              value={novaVersao.titulo}
              onChange={e => setNovaVersao({ ...novaVersao, titulo: e.target.value })}
              style={inputStyle}
              required
            />
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
            <label style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>Itens implementados (um por linha) *</label>
            <textarea
              rows={4}
              placeholder="Descreva cada mudança em uma linha..."
              value={novaVersao.itensTexto}
              onChange={e => setNovaVersao({ ...novaVersao, itensTexto: e.target.value })}
              style={{ ...inputStyle, resize: 'vertical' }}
              required
            />
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '12px' }}>
            <button type="submit" style={{
              background: 'var(--success)',
              color: '#fff',
              border: 'none',
              padding: '10px 20px',
              borderRadius: '8px',
              fontWeight: 600,
              cursor: 'pointer'
            }}>
              Salvar Versão
            </button>
          </div>
        </form>
      )}

      <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
        {allReleases.map((rel, index) => (
          <section
            key={rel.id || rel.versao}
            className="glass-card"
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: '14px',
              borderLeft: index === 0 ? '4px solid var(--primary)' : '4px solid var(--panel-border)',
              position: 'relative'
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
                <span style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  fontWeight: 700,
                  fontSize: '1.1rem',
                  color: index === 0 ? 'var(--primary)' : 'var(--text-main)'
                }}>
                  <GitBranch size={18} />
                  {rel.versao}
                </span>
                <span className="badge" style={getBadgeStyle(rel.tipo)}>
                  {rel.tipo}
                </span>
                {index === 0 && (
                  <span className="badge" style={{ background: 'rgba(16, 185, 129, 0.2)', color: 'var(--success)' }}>
                    ATUAL
                  </span>
                )}
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                <span style={{ fontSize: '0.85rem', color: 'var(--text-muted)', fontWeight: 500 }}>
                  Data: {rel.data}
                </span>
                {rel.id && userRole === 'ADMIN' && (
                  <button
                    onClick={() => handleDeleteCustom(rel.id)}
                    style={{ background: 'transparent', border: 'none', color: 'var(--danger)', cursor: 'pointer' }}
                    title="Excluir nota personalizada"
                  >
                    <Trash2 size={16} />
                  </button>
                )}
              </div>
            </div>

            <h3 style={{ fontSize: '1.15rem', fontWeight: 600, margin: 0, color: 'var(--text-main)' }}>
              {rel.titulo}
            </h3>

            <ul style={{ margin: 0, paddingLeft: '20px', display: 'flex', flexDirection: 'column', gap: '8px', color: 'var(--text-muted)', lineHeight: '1.5' }}>
              {rel.itens.map((item, idx) => (
                <li key={idx} style={{ color: 'var(--text-main)', fontSize: '0.95rem' }}>
                  {item}
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>

      <section className="glass-card" style={{ display: 'flex', flexDirection: 'column', gap: '8px', borderLeft: '4px solid var(--primary)', marginTop: '8px' }}>
        <h4 style={{ fontSize: '1.1rem', color: 'var(--text-main)', margin: 0, fontWeight: 600 }}>Responsável Técnico & Desenvolvimento</h4>
        <p style={{ margin: 0, color: 'var(--text-main)', fontSize: '1.05rem' }}><strong>João Paulo Ribeiro da Silveira</strong></p>
        <p style={{ margin: 0, color: 'var(--text-muted)' }}>Bacharel em Administração | Analista de Sistemas</p>
        <p style={{ margin: 0, color: 'var(--text-muted)' }}>Registro Técnico: CRT-MG 08683250660</p>
      </section>
    </div>
  );
};

const inputStyle = {
  background: 'rgba(0,0,0,0.2)',
  border: '1px solid var(--panel-border)',
  color: 'var(--text-main)',
  padding: '10px 12px',
  borderRadius: '8px',
  outline: 'none',
  fontFamily: 'inherit'
};

export default Versionamento;
