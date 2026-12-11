import React, { useEffect, useState, useCallback } from 'react';
import axios from 'axios';
import {
  Plus, Search, FileCheck2, Clock, CheckCircle2, AlertTriangle, XCircle,
  Trash2, Eye, BarChart3, ListChecks, RefreshCw, Columns3, FileSpreadsheet,
  FolderOpen, Download, Upload, Scale, Flame, MessageSquare
} from 'lucide-react';
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Legend, Cell
} from 'recharts';
import ModalNovaRevisaoContratual from '../components/ModalNovaRevisaoContratual';
import ModalDetalheRevisaoContratual from '../components/ModalDetalheRevisaoContratual';
import { notify, confirmAction, downloadAuthBlob } from '../utils/notify';

function formatHoras(h) {
  if (h === null || h === undefined) return '-';
  if (h === 0) return '0h';
  if (h < 1) return `${Math.round(h * 60)} min`;
  if (h < 24) return `${Number(h).toFixed(1)} h`;
  const d = Math.floor(h / 24);
  const r = Math.round(h % 24);
  return r > 0 ? `${d}d ${r}h` : `${d}d`;
}

const STATUS_META = {
  SOLICITADO: { label: 'Solicitado (Gestor)', color: '#0ea5e9', bg: 'rgba(14,165,233,0.14)' },
  TRIAGEM: { label: 'Triagem', color: '#6366f1', bg: 'rgba(99,102,241,0.14)' },
  EM_ANALISE_SETORIAL: { label: 'Análise Setorial', color: '#3b82f6', bg: 'rgba(59,130,246,0.14)' },
  AGUARDANDO_AJUSTES: { label: 'Aguard. Ajustes', color: '#ef4444', bg: 'rgba(239,68,68,0.14)' },
  CONSOLIDACAO: { label: 'Consolidação (Etapa 4)', color: '#f59e0b', bg: 'rgba(245,158,11,0.14)' },
  PUBLICADO: { label: 'Publicado', color: '#10b981', bg: 'rgba(16,185,129,0.14)' },
  CANCELADO: { label: 'Cancelado', color: '#6b7280', bg: 'rgba(107,114,128,0.14)' }
};

const PRIORIDADE_META = {
  URGENTE: { label: 'Urgente', color: '#dc2626', bg: 'rgba(220,38,38,0.14)' },
  ALTA: { label: 'Alta', color: '#d97706', bg: 'rgba(217,119,6,0.14)' },
  NORMAL: { label: 'Normal', color: '#64748b', bg: 'rgba(100,116,139,0.12)' }
};

const KANBAN_COLS = ['SOLICITADO', 'TRIAGEM', 'EM_ANALISE_SETORIAL', 'AGUARDANDO_AJUSTES', 'CONSOLIDACAO', 'PUBLICADO'];

const PARECER_COLOR = {
  PENDENTE: '#9ca3af',
  APROVADO: '#10b981',
  APROVADO_COM_RESSALVAS: '#f59e0b',
  REPROVADO: '#ef4444'
};

const PARECER_LABEL = {
  PENDENTE: 'Pendente',
  APROVADO: 'Aprovado',
  APROVADO_COM_RESSALVAS: 'Aprovado c/ Ressalvas',
  REPROVADO: 'Reprovado'
};

const RevisaoContratual = ({ userRole, userSetores = [] }) => {
  const [viewMode, setViewMode] = useState('esteira'); // 'esteira' | 'kanban' | 'sla' | 'modelos'
  const [revisoes, setRevisoes] = useState([]);
  const [slaData, setSlaData] = useState(null);
  const [modelos, setModelos] = useState([]);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);

  const [search, setSearch] = useState('');
  const [filtroTipo, setFiltroTipo] = useState('');
  const [filtroStatus, setFiltroStatus] = useState('');
  const [filtroPrioridade, setFiltroPrioridade] = useState('');
  const [apenasMinhasPendencias, setApenasMinhasPendencias] = useState(false);

  // Novo modelo de minuta (Admin)
  const [novoModelo, setNovoModelo] = useState({ titulo: '', categoria: 'PRESTACAO_SERVICOS', descricao: '', arquivo: null });
  const [savingModelo, setSavingModelo] = useState(false);

  const [showNova, setShowNova] = useState(false);
  const [selectedId, setSelectedId] = useState(null);
  const [selectedInitialTab, setSelectedInitialTab] = useState(null);

  const fetchAll = useCallback(async () => {
    setLoading(true);
    try {
      const promises = [
        axios.get('/api/revisoes-contratuais'),
        axios.get('/api/revisoes-contratuais/modelos').catch(() => ({ data: [] }))
      ];
      if (userRole === 'ADMIN' || userRole === 'GESTOR') {
        promises.push(axios.get('/api/revisoes-contratuais/relatorio-sla').catch(() => ({ data: null })));
      }
      const [resList, resModelos, resSla] = await Promise.all(promises);
      setRevisoes(resList.data || []);
      setModelos(resModelos.data || []);
      if (resSla) setSlaData(resSla.data);
    } catch (err) {
      console.error('Erro ao carregar revisões contratuais:', err);
    } finally {
      setLoading(false);
    }
  }, [userRole]);

  useEffect(() => {
    fetchAll();
    const onUpdated = () => fetchAll();
    window.addEventListener('revisoes-updated', onUpdated);
    return () => window.removeEventListener('revisoes-updated', onUpdated);
  }, [fetchAll]);

  const handleDelete = async (rev) => {
    const ok = await confirmAction({
      title: 'Excluir Processo',
      message: `Tem certeza que deseja excluir o processo ${rev.numero_processo} (${rev.contraparte})?`,
      confirmText: 'Excluir',
      danger: true
    });
    if (!ok) return;
    try {
      await axios.delete(`/api/revisoes-contratuais/${rev.id}`);
      notify.success(`Processo ${rev.numero_processo} excluído.`);
      fetchAll();
      window.dispatchEvent(new Event('revisoes-updated'));
    } catch (err) {
      notify.error(err.response?.data?.error || 'Erro ao excluir processo.');
    }
  };

  const handleExportExcel = async (modulo) => {
    setExporting(true);
    try {
      const params = new URLSearchParams();
      if (modulo === 'revisoes') {
        if (filtroStatus) params.set('status', filtroStatus);
        if (filtroTipo) params.set('tipo', filtroTipo);
        if (search.trim()) params.set('search', search.trim());
      }
      await downloadAuthBlob(
        `/api/export/${modulo}?${params.toString()}`,
        `${modulo}_${new Date().toISOString().slice(0, 10)}.xlsx`
      );
      notify.success('Planilha Excel exportada com sucesso!');
    } catch (err) {
      notify.error(err.response?.data?.error || 'Erro ao exportar Excel.');
    } finally {
      setExporting(false);
    }
  };

  const handleUploadModelo = async (e) => {
    e.preventDefault();
    if (!novoModelo.titulo.trim() || !novoModelo.arquivo) {
      notify.warning('Informe o título e selecione o arquivo do modelo.');
      return;
    }
    setSavingModelo(true);
    try {
      const fd = new FormData();
      fd.append('titulo', novoModelo.titulo.trim());
      fd.append('categoria', novoModelo.categoria);
      if (novoModelo.descricao.trim()) fd.append('descricao', novoModelo.descricao.trim());
      fd.append('arquivo', novoModelo.arquivo);
      await axios.post('/api/revisoes-contratuais/modelos', fd);
      notify.success('Modelo de minuta adicionado à biblioteca!');
      setNovoModelo({ titulo: '', categoria: 'PRESTACAO_SERVICOS', descricao: '', arquivo: null });
      fetchAll();
    } catch (err) {
      notify.error(err.response?.data?.error || 'Erro ao salvar modelo de minuta.');
    } finally {
      setSavingModelo(false);
    }
  };

  const handleDeleteModelo = async (m) => {
    const ok = await confirmAction({
      title: 'Excluir Modelo de Minuta',
      message: `Remover o modelo "${m.titulo}" da biblioteca?`,
      confirmText: 'Excluir',
      danger: true
    });
    if (!ok) return;
    try {
      await axios.delete(`/api/revisoes-contratuais/modelos/${m.id}`);
      notify.success('Modelo removido.');
      fetchAll();
    } catch (err) {
      notify.error('Erro ao excluir modelo.');
    }
  };

  const filtradas = revisoes.filter(r => {
    if (filtroTipo && (r.tipo_processo || 'ELABORACAO') !== filtroTipo) return false;
    if (filtroStatus && r.status !== filtroStatus) return false;
    if (filtroPrioridade && (r.prioridade || 'NORMAL') !== filtroPrioridade) return false;
    if (apenasMinhasPendencias && userRole === 'GESTOR') {
      const temPend = (r.etapas || []).some(e => e.setorId && userSetores.includes(e.setorId) && e.status_parecer === 'PENDENTE' && ['EM_ANALISE_SETORIAL', 'AGUARDANDO_AJUSTES'].includes(r.status));
      if (!temPend) return false;
    }
    if (search.trim()) {
      const q = search.toLowerCase();
      const hay = `${r.numero_processo} ${r.contraparte} ${r.objeto_resumido} ${r.responsavel_contratos}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const openProcess = (rev, tab = null) => {
    setSelectedInitialTab(tab);
    setSelectedId(rev.id);
  };

  const renderAreaMiniBadge = (etapa, rev) => {
    const shortName = etapa.codigo_etapa === 'TECNICA' ? 'Téc' : (etapa.codigo_etapa === 'FINANCEIRO' ? 'Fin' : 'Jur');
    if (!etapa.setorId) {
      return (
        <span
          key={etapa.codigo_etapa}
          title={`${etapa.area_label}: Não atribuído`}
          style={{ padding: '3px 7px', borderRadius: '6px', fontSize: '0.73rem', background: 'rgba(107,114,128,0.1)', color: 'var(--text-muted)', opacity: 0.6 }}
        >
          {shortName}: —
        </span>
      );
    }
    const col = PARECER_COLOR[etapa.status_parecer] || '#9ca3af';
    const isMinhaPendencia = userRole === 'GESTOR' && userSetores.includes(etapa.setorId) && etapa.status_parecer === 'PENDENTE';
    return (
      <button
        key={etapa.codigo_etapa}
        type="button"
        onClick={() => openProcess(rev, etapa.codigo_etapa)}
        title={`${etapa.area_label} (${etapa.setor_nome}) — ${PARECER_LABEL[etapa.status_parecer]}${etapa.tempo_analise_horas !== null ? ` • SLA: ${formatHoras(etapa.tempo_analise_horas)}` : ''}`}
        style={{
          padding: '3px 8px',
          borderRadius: '6px',
          fontSize: '0.74rem',
          fontWeight: 700,
          cursor: 'pointer',
          border: isMinhaPendencia ? '1.5px solid #7c3aed' : `1px solid ${col}55`,
          background: `${col}1d`,
          color: col,
          display: 'inline-flex',
          alignItems: 'center',
          gap: '4px'
        }}
      >
        <span style={{ width: '6px', height: '6px', borderRadius: '50%', background: col }} />
        {shortName}
      </button>
    );
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
      <header className="flex-between" style={{ flexWrap: 'wrap', gap: '12px' }}>
        <div>
          <h1 style={{ fontSize: '1.8rem', fontWeight: 600 }}>Elaboração e Revisão Contratual (Pré-Assinatura)</h1>
          <p style={{ color: 'var(--text-muted)', marginTop: '6px' }}>
            Fluxo colaborativo em 4 etapas entre Setor de Contratos, Área Técnica e Financeiro/Compras antes da assinatura e publicação (Jurídico terceirizado segue por e-mail).
          </p>
        </div>

        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center' }}>
          <button
            type="button"
            onClick={() => handleExportExcel(viewMode === 'sla' ? 'revisoes-sla' : 'revisoes')}
            disabled={exporting}
            style={{ ...primaryBtnStyle, background: '#10b981' }}
          >
            <FileSpreadsheet size={16} /> {exporting ? 'Exportando...' : 'Exportar Excel'}
          </button>
          <button type="button" onClick={fetchAll} disabled={loading} style={secondaryBtnStyle}>
            <RefreshCw size={16} /> Atualizar
          </button>
          {(userRole === 'ADMIN' || userRole === 'GESTOR') && (
            <button type="button" onClick={() => setShowNova(true)} style={primaryBtnStyle}>
              <Plus size={18} /> {userRole === 'GESTOR' ? 'Solicitar Contrato / Revisão' : 'Nova Elaboração / Revisão'}
            </button>
          )}
        </div>
      </header>

      {/* Abas: Lista | Kanban | SLA | Modelos de Minuta */}
      <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
        <button
          type="button"
          onClick={() => setViewMode('esteira')}
          style={{
            ...tabStyle,
            background: viewMode === 'esteira' ? 'var(--primary)' : 'var(--panel-bg)',
            color: viewMode === 'esteira' ? '#fff' : 'var(--text-main)'
          }}
        >
          <ListChecks size={17} /> Lista ({revisoes.length})
        </button>
        <button
          type="button"
          onClick={() => setViewMode('kanban')}
          style={{
            ...tabStyle,
            background: viewMode === 'kanban' ? 'var(--primary)' : 'var(--panel-bg)',
            color: viewMode === 'kanban' ? '#fff' : 'var(--text-main)'
          }}
        >
          <Columns3 size={17} /> Quadro Kanban
        </button>
        {(userRole === 'ADMIN' || userRole === 'GESTOR') && (
          <button
            type="button"
            onClick={() => setViewMode('sla')}
            style={{
              ...tabStyle,
              background: viewMode === 'sla' ? 'var(--primary)' : 'var(--panel-bg)',
              color: viewMode === 'sla' ? '#fff' : 'var(--text-main)'
            }}
          >
            <BarChart3 size={17} /> Indicadores & SLA por Área
          </button>
        )}
        <button
          type="button"
          onClick={() => setViewMode('modelos')}
          style={{
            ...tabStyle,
            background: viewMode === 'modelos' ? 'var(--primary)' : 'var(--panel-bg)',
            color: viewMode === 'modelos' ? '#fff' : 'var(--text-main)'
          }}
        >
          <FolderOpen size={17} /> Modelos de Minuta ({modelos.length})
        </button>
      </div>

      {(viewMode === 'esteira' || viewMode === 'kanban') ? (
        <>
          {/* Cards de resumo rápido */}
          <section className="metrics-grid">
            <div className="glass-card metric-card">
              <div className="metric-title">Entrada / Triagem / Análise</div>
              <div className="metric-value" style={{ color: '#3b82f6' }}>
                {revisoes.filter(r => ['SOLICITADO', 'TRIAGEM', 'EM_ANALISE_SETORIAL'].includes(r.status)).length}
              </div>
              <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                {revisoes.filter(r => r.status === 'SOLICITADO').length} solicitados • {revisoes.filter(r => r.status === 'TRIAGEM').length} triagem • {revisoes.filter(r => r.status === 'EM_ANALISE_SETORIAL').length} análise
              </div>
            </div>

            <div className="glass-card metric-card">
              <div className="metric-title">Aguardando Ajustes / Ressalvas</div>
              <div className="metric-value danger">
                {revisoes.filter(r => r.status === 'AGUARDANDO_AJUSTES').length}
              </div>
              <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                Reprovados ou com ressalvas pendentes
              </div>
            </div>

            <div className="glass-card metric-card">
              <div className="metric-title">Etapa 4 (Consolidação / Assinatura)</div>
              <div className="metric-value warning">
                {revisoes.filter(r => r.status === 'CONSOLIDACAO').length}
              </div>
              <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                Prontos para assinatura e publicação
              </div>
            </div>

            <div className="glass-card metric-card">
              <div className="metric-title">Contratos Publicados</div>
              <div className="metric-value" style={{ color: 'var(--success)' }}>
                {revisoes.filter(r => r.status === 'PUBLICADO').length}
              </div>
              <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                {revisoes.filter(r => r.atrasado).length} processo(s) com prazo vencido
              </div>
            </div>
          </section>

          {/* Filtros */}
          <section className="glass-card" style={{ display: 'flex', gap: '12px', alignItems: 'center', flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flex: '1 1 260px' }}>
              <Search size={18} color="var(--text-muted)" />
              <input
                type="text"
                placeholder="Pesquisar por nº processo, contraparte ou objeto..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                style={{ background: 'transparent', border: 'none', color: 'var(--text-main)', outline: 'none', flex: 1, fontSize: '0.96rem', fontFamily: 'inherit' }}
              />
            </div>

            <select
              value={filtroTipo}
              onChange={(e) => setFiltroTipo(e.target.value)}
              style={inputStyle}
            >
              <option value="">Todos os Tipos</option>
              <option value="ELABORACAO">Elaboração (Novo)</option>
              <option value="REVISAO">Revisão Contratual</option>
            </select>

            <select
              value={filtroStatus}
              onChange={(e) => setFiltroStatus(e.target.value)}
              style={inputStyle}
            >
              <option value="">Todos os Status</option>
              <option value="SOLICITADO">Solicitado (Gestor)</option>
              <option value="TRIAGEM">Etapa 1: Triagem</option>
              <option value="EM_ANALISE_SETORIAL">Em Análise Setorial</option>
              <option value="AGUARDANDO_AJUSTES">Aguardando Ajustes</option>
              <option value="CONSOLIDACAO">Etapa 4: Consolidação</option>
              <option value="PUBLICADO">Publicado</option>
            </select>

            <select
              value={filtroPrioridade}
              onChange={(e) => setFiltroPrioridade(e.target.value)}
              style={inputStyle}
            >
              <option value="">Todas Prioridades</option>
              <option value="URGENTE">Urgente</option>
              <option value="ALTA">Alta</option>
              <option value="NORMAL">Normal</option>
            </select>

            {userRole === 'GESTOR' && (
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '0.88rem', cursor: 'pointer', fontWeight: 500 }}>
                <input
                  type="checkbox"
                  checked={apenasMinhasPendencias}
                  onChange={(e) => setApenasMinhasPendencias(e.target.checked)}
                />
                Apenas minhas pendências
              </label>
            )}
          </section>

          {viewMode === 'kanban' ? (
            /* QUADRO KANBAN DA ESTEIRA */
            <section style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))', gap: '14px', alignItems: 'start' }}>
              {KANBAN_COLS.map((colStatus) => {
                const colMeta = STATUS_META[colStatus];
                const colItems = filtradas.filter(r => r.status === colStatus);
                return (
                  <div
                    key={colStatus}
                    className="glass-card"
                    style={{ padding: '14px', display: 'flex', flexDirection: 'column', gap: '10px', borderTop: `3px solid ${colMeta.color}` }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ fontWeight: 700, fontSize: '0.88rem', color: colMeta.color }}>{colMeta.label}</span>
                      <span style={{ fontSize: '0.75rem', fontWeight: 700, padding: '2px 8px', borderRadius: '999px', background: colMeta.bg, color: colMeta.color }}>
                        {colItems.length}
                      </span>
                    </div>

                    {colItems.length === 0 ? (
                      <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', textAlign: 'center', padding: '18px 6px', border: '1px dashed var(--panel-border)', borderRadius: '8px' }}>
                        Sem processos
                      </div>
                    ) : colItems.map((r) => {
                      const pm = PRIORIDADE_META[r.prioridade || 'NORMAL'] || PRIORIDADE_META.NORMAL;
                      return (
                        <div
                          key={r.id}
                          onClick={() => openProcess(r)}
                          style={{
                            padding: '12px',
                            borderRadius: '10px',
                            border: '1px solid var(--panel-border)',
                            background: 'rgba(0,0,0,0.04)',
                            cursor: 'pointer',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: '6px'
                          }}
                        >
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                            <span style={{ fontWeight: 700, fontSize: '0.82rem', color: 'var(--primary)' }}>{r.numero_processo}</span>
                            {r.prioridade && r.prioridade !== 'NORMAL' && (
                              <span style={{ fontSize: '0.68rem', fontWeight: 700, padding: '2px 6px', borderRadius: '999px', background: pm.bg, color: pm.color, display: 'inline-flex', alignItems: 'center', gap: '3px' }}>
                                <Flame size={10} /> {pm.label}
                              </span>
                            )}
                          </div>
                          <div style={{ fontWeight: 600, fontSize: '0.88rem' }}>{r.contraparte}</div>
                          <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
                            {r.objeto_resumido}
                          </div>
                          <div style={{ display: 'flex', gap: '5px', flexWrap: 'wrap', marginTop: '2px' }} onClick={(e) => e.stopPropagation()}>
                            {(r.etapas || []).map(et => renderAreaMiniBadge(et, r))}
                            {r.aprovado_juridico && (
                              <span title={`Aprovado pelo Jurídico (${r.advogado_aprovador || '-'})`} style={{ fontSize: '0.7rem', fontWeight: 700, padding: '2px 6px', borderRadius: '6px', background: 'rgba(16,185,129,0.14)', color: '#10b981', display: 'inline-flex', alignItems: 'center', gap: '3px' }}>
                                <Scale size={10} /> Jur OK
                              </span>
                            )}
                          </div>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.73rem', color: r.atrasado ? 'var(--danger)' : 'var(--text-muted)', marginTop: '2px' }}>
                            <span>
                              {r.prazo_limite ? `Prazo: ${new Date(r.prazo_limite).toLocaleDateString('pt-BR', { timeZone: 'UTC' })}` : 'Sem prazo'}
                            </span>
                            {(r.comentarios || []).length > 0 && (
                              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '3px' }}>
                                <MessageSquare size={11} /> {r.comentarios.length}
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                );
              })}
            </section>
          ) : (
          /* Tabela da Esteira */
          <section className="glass-card table-container">
            <table>
              <thead>
                <tr>
                  <th>Processo</th>
                  <th>Contraparte & Objeto</th>
                  <th>Prazo Limite</th>
                  <th>Pareceres (Etapas 2 e 3)</th>
                  <th>Status Geral</th>
                  <th style={{ textAlign: 'right' }}>Ações</th>
                </tr>
              </thead>
              <tbody>
                {filtradas.map((r) => {
                  const sm = STATUS_META[r.status] || STATUS_META.TRIAGEM;
                  const minhaEtapaPendente = userRole === 'GESTOR'
                    ? (r.etapas || []).find(e => e.setorId && userSetores.includes(e.setorId) && e.status_parecer === 'PENDENTE' && ['EM_ANALISE_SETORIAL', 'AGUARDANDO_AJUSTES'].includes(r.status))
                    : null;

                  return (
                    <tr key={r.id}>
                      <td style={{ whiteSpace: 'nowrap' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                          <span style={{ fontWeight: 700, color: 'var(--primary)' }}>{r.numero_processo}</span>
                          {r.tipo_processo === 'REVISAO' ? (
                            <span style={{ fontSize: '0.7rem', fontWeight: 700, padding: '2px 6px', borderRadius: '999px', background: 'rgba(124,58,237,0.14)', color: '#8b5cf6' }}>
                              Revisão{r.contrato_origem_id ? ` #${r.contrato_origem_id}` : ''}
                            </span>
                          ) : (
                            <span style={{ fontSize: '0.7rem', fontWeight: 700, padding: '2px 6px', borderRadius: '999px', background: 'rgba(14,165,233,0.14)', color: '#0ea5e9' }}>
                              Elaboração
                            </span>
                          )}
                          {r.prioridade && r.prioridade !== 'NORMAL' && (
                            <span style={{
                              fontSize: '0.68rem',
                              fontWeight: 700,
                              padding: '2px 6px',
                              borderRadius: '999px',
                              background: (PRIORIDADE_META[r.prioridade] || PRIORIDADE_META.NORMAL).bg,
                              color: (PRIORIDADE_META[r.prioridade] || PRIORIDADE_META.NORMAL).color
                            }}>
                              {r.prioridade}
                            </span>
                          )}
                        </div>
                        <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)', marginTop: '2px' }}>
                          Minuta v{r.versao_minuta_atual} • {new Date(r.data_abertura).toLocaleDateString('pt-BR')}
                        </div>
                      </td>
                      <td>
                        <div style={{ fontWeight: 600 }}>{r.contraparte}</div>
                        <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', maxWidth: '320px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }} title={r.objeto_resumido}>
                          {r.objeto_resumido}
                        </div>
                      </td>
                      <td style={{ whiteSpace: 'nowrap', fontSize: '0.88rem' }}>
                        {r.prazo_limite ? (
                          <div>
                            <div style={{ fontWeight: 600, color: r.atrasado ? 'var(--danger)' : (r.dias_para_prazo !== null && r.dias_para_prazo <= 2 ? 'var(--warning)' : 'inherit') }}>
                              {new Date(r.prazo_limite).toLocaleDateString('pt-BR', { timeZone: 'UTC' })}
                            </div>
                            {r.dias_para_prazo !== null && !['PUBLICADO', 'CANCELADO'].includes(r.status) && (
                              <div style={{ fontSize: '0.74rem', color: r.atrasado ? 'var(--danger)' : 'var(--text-muted)' }}>
                                {r.atrasado ? `Vencido há ${Math.abs(r.dias_para_prazo)}d` : (r.dias_para_prazo === 0 ? 'Vence hoje' : `Faltam ${r.dias_para_prazo}d`)}
                              </div>
                            )}
                          </div>
                        ) : (
                          <span style={{ color: 'var(--text-muted)' }}>-</span>
                        )}
                      </td>
                      <td>
                        <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                          {(r.etapas || []).map(et => renderAreaMiniBadge(et, r))}
                        </div>
                      </td>
                      <td>
                        <span className="badge" style={{ background: sm.bg, color: sm.color, border: `1px solid ${sm.color}44` }}>
                          {sm.label}
                        </span>
                      </td>
                      <td style={{ textAlign: 'right' }}>
                        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', alignItems: 'center' }}>
                          {minhaEtapaPendente ? (
                            <button
                              type="button"
                              onClick={() => openProcess(r, minhaEtapaPendente.codigo_etapa)}
                              style={{
                                background: '#7c3aed',
                                color: '#fff',
                                border: 'none',
                                padding: '6px 12px',
                                borderRadius: '6px',
                                fontSize: '0.8rem',
                                fontWeight: 600,
                                cursor: 'pointer',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '5px'
                              }}
                            >
                              <FileCheck2 size={14} /> Dar Parecer
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => openProcess(r)}
                              style={{ ...secondaryBtnStyle, padding: '6px 10px', fontSize: '0.8rem' }}
                              title="Abrir Fluxo Completo"
                            >
                              <Eye size={14} /> Abrir
                            </button>
                          )}
                          {userRole === 'ADMIN' && (
                            <button
                              type="button"
                              onClick={() => handleDelete(r)}
                              style={{ background: 'transparent', border: 'none', color: 'var(--danger)', cursor: 'pointer', padding: '6px' }}
                              title="Excluir Processo"
                            >
                              <Trash2 size={17} />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {!loading && filtradas.length === 0 && (
                  <tr>
                    <td colSpan="6" style={{ textAlign: 'center', padding: '36px', color: 'var(--text-muted)' }}>
                      Nenhum processo de elaboração e revisão contratual encontrado.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </section>
          )}
        </>
      ) : viewMode === 'modelos' ? (
        /* BIBLIOTECA DE MODELOS DE MINUTA PADRÃO */
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          {userRole === 'ADMIN' && (
            <form onSubmit={handleUploadModelo} className="glass-card" style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <h3 style={{ margin: 0, fontSize: '1.1rem', display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Upload size={18} color="var(--primary)" /> Cadastrar Novo Modelo de Minuta Padrão
              </h3>
              <div className="grid-3-col">
                <input
                  type="text"
                  required
                  placeholder="Título do modelo (ex: Contrato de Prestação de Serviços)"
                  value={novoModelo.titulo}
                  onChange={(e) => setNovoModelo(p => ({ ...p, titulo: e.target.value }))}
                  style={inputStyle}
                />
                <select
                  value={novoModelo.categoria}
                  onChange={(e) => setNovoModelo(p => ({ ...p, categoria: e.target.value }))}
                  style={inputStyle}
                >
                  <option value="PRESTACAO_SERVICOS">Prestação de Serviços</option>
                  <option value="FORNECIMENTO">Fornecimento / Compras</option>
                  <option value="LOCACAO">Locação / Equipamentos</option>
                  <option value="ADITIVO">Termo Aditivo</option>
                  <option value="NDA">Sigilo / Confidencialidade</option>
                  <option value="GERAL">Geral / Outros</option>
                </select>
                <input
                  type="file"
                  required
                  accept=".pdf,.doc,.docx"
                  onChange={(e) => setNovoModelo(p => ({ ...p, arquivo: e.target.files[0] || null }))}
                  style={inputStyle}
                />
              </div>
              <div style={{ display: 'flex', gap: '12px', alignItems: 'center', flexWrap: 'wrap' }}>
                <input
                  type="text"
                  placeholder="Descrição / orientações de uso (opcional)"
                  value={novoModelo.descricao}
                  onChange={(e) => setNovoModelo(p => ({ ...p, descricao: e.target.value }))}
                  style={{ ...inputStyle, flex: 1 }}
                />
                <button type="submit" disabled={savingModelo} style={primaryBtnStyle}>
                  <Plus size={16} /> {savingModelo ? 'Salvando...' : 'Adicionar Modelo'}
                </button>
              </div>
            </form>
          )}

          <div className="glass-card table-container">
            <table>
              <thead>
                <tr>
                  <th>Modelo</th>
                  <th>Categoria</th>
                  <th>Arquivo</th>
                  <th>Cadastrado em</th>
                  <th style={{ textAlign: 'right' }}>Ações</th>
                </tr>
              </thead>
              <tbody>
                {modelos.map(m => (
                  <tr key={m.id}>
                    <td>
                      <div style={{ fontWeight: 600 }}>{m.titulo}</div>
                      {m.descricao && <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>{m.descricao}</div>}
                    </td>
                    <td><span className="badge" style={{ background: 'rgba(99,102,241,0.12)', color: '#6366f1' }}>{m.categoria}</span></td>
                    <td style={{ fontSize: '0.86rem' }}>{m.arquivo_nome}</td>
                    <td style={{ fontSize: '0.84rem', color: 'var(--text-muted)' }}>{new Date(m.criado_em).toLocaleDateString('pt-BR')}</td>
                    <td style={{ textAlign: 'right' }}>
                      <div style={{ display: 'inline-flex', gap: '8px' }}>
                        <button
                          type="button"
                          onClick={() => downloadAuthBlob(`/api/revisoes-contratuais/modelos/${m.id}/download`, m.arquivo_nome)}
                          style={{ ...secondaryBtnStyle, padding: '6px 10px', fontSize: '0.8rem', color: 'var(--primary)' }}
                        >
                          <Download size={14} /> Baixar
                        </button>
                        {userRole === 'ADMIN' && (
                          <button
                            type="button"
                            onClick={() => handleDeleteModelo(m)}
                            style={{ background: 'transparent', border: 'none', color: 'var(--danger)', cursor: 'pointer', padding: '6px' }}
                            title="Excluir modelo"
                          >
                            <Trash2 size={16} />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
                {modelos.length === 0 && (
                  <tr><td colSpan="5" style={{ textAlign: 'center', padding: '32px', color: 'var(--text-muted)' }}>Nenhum modelo de minuta cadastrado ainda.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        /* VISÃO DE INDICADORES & SLA POR ÁREA */
        slaData ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
            <section className="metrics-grid">
              <div className="glass-card metric-card">
                <div className="metric-title">Total de Processos</div>
                <div className="metric-value">{slaData.kpis.total}</div>
                <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                  {slaData.kpis.publicados} publicados • {slaData.kpis.emAnalise + slaData.kpis.aguardandoAjustes} em curso
                </div>
              </div>
              <div className="glass-card metric-card">
                <div className="metric-title">Processos Atrasados</div>
                <div className="metric-value danger">{slaData.kpis.atrasados}</div>
                <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>Prazo limite ultrapassado</div>
              </div>
              <div className="glass-card metric-card">
                <div className="metric-title">Tempo Médio até Publicação</div>
                <div className="metric-value" style={{ fontSize: '1.65rem', color: 'var(--primary)' }}>
                  {formatHoras(slaData.kpis.tempoMedioPublicacaoHoras)}
                </div>
                <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>Da abertura à assinatura/publicação</div>
              </div>
              <div className="glass-card metric-card">
                <div className="metric-title">Aguardando Etapa 4</div>
                <div className="metric-value warning">{slaData.kpis.consolidacao}</div>
                <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>Aprovados pelas áreas, aguardando publicação</div>
              </div>
            </section>

            <section className="grid-2-col">
              <div className="glass-card">
                <h3 style={{ fontSize: '1.05rem', marginBottom: '16px' }}>SLA Médio de Parecer por Área (Horas)</h3>
                <div style={{ width: '100%', height: '240px' }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={[...slaData.slaPorArea, ...(slaData.slaJuridicoTerceirizado ? [slaData.slaJuridicoTerceirizado] : [])]}>
                      <XAxis dataKey="nome" stroke="var(--text-muted)" fontSize={11} />
                      <YAxis stroke="var(--text-muted)" fontSize={12} />
                      <Tooltip formatter={(val) => [`${val} h`, 'Tempo Médio']} />
                      <Bar dataKey="tempoMedioHoras" name="Tempo Médio (h)" radius={[6, 6, 0, 0]}>
                        {[...slaData.slaPorArea, ...(slaData.slaJuridicoTerceirizado ? [slaData.slaJuridicoTerceirizado] : [])].map((_, i) => (
                          <Cell key={i} fill={['#4F46E5', '#F59E0B', '#0F766E'][i % 3]} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="glass-card">
                <h3 style={{ fontSize: '1.05rem', marginBottom: '16px' }}>Pareceres por Área (Aprovados vs. Ressalvas vs. Reprovados)</h3>
                <div style={{ width: '100%', height: '240px' }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={slaData.slaPorArea}>
                      <XAxis dataKey="nome" stroke="var(--text-muted)" fontSize={11} />
                      <YAxis allowDecimals={false} stroke="var(--text-muted)" fontSize={12} />
                      <Tooltip />
                      <Legend />
                      <Bar dataKey="aprovados" name="Aprovados" fill="#10B981" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="ressalvas" name="Com Ressalvas" fill="#F59E0B" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="reprovados" name="Reprovados" fill="#EF4444" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </section>

            <section className="glass-card table-container">
              <h3 style={{ fontSize: '1.05rem', marginBottom: '14px' }}>Detalhamento de Desempenho por Área Avaliadora</h3>
              <table>
                <thead>
                  <tr>
                    <th>Área</th>
                    <th>Total Atribuídas</th>
                    <th>Pendentes</th>
                    <th>Aprovadas</th>
                    <th>Com Ressalvas</th>
                    <th>Reprovadas</th>
                    <th>Reprovações Históricas</th>
                    <th>SLA Médio</th>
                  </tr>
                </thead>
                <tbody>
                  {[...slaData.slaPorArea, ...(slaData.slaJuridicoTerceirizado ? [slaData.slaJuridicoTerceirizado] : [])].map(area => (
                    <tr key={area.codigo}>
                      <td style={{ fontWeight: 600 }}>{area.nome}</td>
                      <td>{area.total}</td>
                      <td>{area.pendentes}</td>
                      <td style={{ color: 'var(--success)', fontWeight: 600 }}>{area.aprovados}</td>
                      <td style={{ color: 'var(--warning)', fontWeight: 600 }}>{area.ressalvas}</td>
                      <td style={{ color: 'var(--danger)', fontWeight: 600 }}>{area.reprovados}</td>
                      <td>{area.totalReprovacoesHistorico}</td>
                      <td style={{ fontWeight: 700 }}>{formatHoras(area.tempoMedioHoras)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          </div>
        ) : (
          <div style={{ textAlign: 'center', padding: '32px', color: 'var(--text-muted)' }}>
            Carregando indicadores...
          </div>
        )
      )}

      {showNova && (
        <ModalNovaRevisaoContratual
          isGestorSolicitacao={userRole === 'GESTOR'}
          onClose={() => setShowNova(false)}
          onCreated={(created) => {
            fetchAll();
            setSelectedInitialTab('ETAPA1');
            setSelectedId(created.id);
          }}
        />
      )}

      {selectedId && (
        <ModalDetalheRevisaoContratual
          revisaoId={selectedId}
          initialTab={selectedInitialTab}
          userRole={userRole}
          userSetores={userSetores}
          onClose={() => { setSelectedId(null); setSelectedInitialTab(null); }}
          onUpdated={() => fetchAll()}
        />
      )}
    </div>
  );
};

const primaryBtnStyle = {
  background: 'var(--primary)',
  color: '#fff',
  border: 'none',
  padding: '10px 18px',
  borderRadius: '8px',
  fontWeight: 600,
  cursor: 'pointer',
  display: 'inline-flex',
  alignItems: 'center',
  gap: '8px'
};

const secondaryBtnStyle = {
  background: 'transparent',
  color: 'var(--text-main)',
  border: '1px solid var(--panel-border)',
  padding: '9px 14px',
  borderRadius: '8px',
  fontWeight: 500,
  cursor: 'pointer',
  display: 'inline-flex',
  alignItems: 'center',
  gap: '6px'
};

const tabStyle = {
  padding: '10px 18px',
  borderRadius: '10px',
  border: '1px solid var(--panel-border)',
  fontWeight: 600,
  fontSize: '0.9rem',
  cursor: 'pointer',
  display: 'inline-flex',
  alignItems: 'center',
  gap: '8px'
};

const inputStyle = {
  background: 'rgba(0,0,0,0.1)',
  border: '1px solid var(--panel-border)',
  color: 'var(--text-main)',
  padding: '8px 12px',
  borderRadius: '8px',
  outline: 'none',
  fontFamily: 'inherit',
  fontSize: '0.9rem'
};

export default RevisaoContratual;
