import React, { useEffect, useState, useCallback } from 'react';
import axios from 'axios';
import {
  Filter, Download, Printer, Clock, Mail, AlertCircle,
  CheckCircle2, MessageSquareWarning, Eye, MessageSquare, RefreshCw,
  ShieldCheck, RotateCcw, Award
} from 'lucide-react';
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell
} from 'recharts';
import ModalHistoricoEsclarecimentos from '../components/ModalHistoricoEsclarecimentos';
import ModalResponderEsclarecimento from '../components/ModalResponderEsclarecimento';
import ModalAvaliarEsclarecimento from '../components/ModalAvaliarEsclarecimento';

function formatHoras(horas) {
  if (horas === null || horas === undefined) return '-';
  if (horas < 1) return `${Math.round(horas * 60)} min`;
  if (horas < 24) return `${Number(horas).toFixed(1)} h`;
  const dias = Math.floor(horas / 24);
  const resto = Math.round(horas % 24);
  return resto > 0 ? `${dias}d ${resto}h` : `${dias}d`;
}

const RelatorioEsclarecimentos = ({ userRole }) => {
  const [dataInicio, setDataInicio] = useState('');
  const [dataFim, setDataFim] = useState('');
  const [modulo, setModulo] = useState('');
  const [status, setStatus] = useState('');
  const [setorId, setSetorId] = useState('');
  const [busca, setBusca] = useState('');

  const [setores, setSetores] = useState([]);
  const [loading, setLoading] = useState(true);
  const [relatorio, setRelatorio] = useState({
    kpis: {
      totalPeriodo: 0,
      abertasAgora: 0,
      aguardandoAprovacaoAgora: 0,
      aprovadasPeriodo: 0,
      totalReprovacoes: 0,
      comReprovacao: 0,
      taxaAprovacaoPrimeiraTentativa: null,
      mediaRodadas: 0,
      distribuicaoPorModulo: { contrato: 0, itt: 0, cnd_documento: 0 },
      distribuicaoPorSituacao: { aberto: 0, aguardando_aprovacao: 0, aprovado_primeira: 0, aprovado_com_reprovacao: 0 },
      tempoMedioRespostaHoras: null,
      menorTempoRespostaHoras: null,
      maiorTempoRespostaHoras: null,
      tempoMedioCicloTotalHoras: null,
      menorTempoCicloTotalHoras: null,
      maiorTempoCicloTotalHoras: null,
      tempoMedioAnaliseAdminHoras: null,
      agingMedioAbertosHoras: 0,
      maiorAgingAbertoHoras: 0,
      agingMedioAguardandoAdminHoras: 0,
      totalCobrancasEnviadas: 0,
      mediaCobrancasPorSolicitacao: 0
    },
    itensMaisDiasCobranca: [],
    registros: []
  });

  const [historicoTarget, setHistoricoTarget] = useState(null);
  const [responderTarget, setResponderTarget] = useState(null);
  const [avaliarTarget, setAvaliarTarget] = useState(null);

  useEffect(() => {
    if (userRole === 'ADMIN') {
      axios.get('/api/setores').then(res => setSetores(res.data)).catch(() => {});
    }
  }, [userRole]);

  const fetchRelatorio = useCallback(async () => {
    setLoading(true);
    try {
      const params = {};
      if (dataInicio) params.dataInicio = dataInicio;
      if (dataFim) params.dataFim = dataFim;
      if (modulo) params.modulo = modulo;
      if (status) params.status = status;
      if (setorId) params.setorId = setorId;
      if (busca.trim()) params.busca = busca.trim();

      const res = await axios.get('/api/esclarecimentos/relatorio', { params });
      setRelatorio(res.data);
    } catch (err) {
      console.error('Erro ao carregar relatório de esclarecimentos:', err);
    } finally {
      setLoading(false);
    }
  }, [dataInicio, dataFim, modulo, status, setorId, busca]);

  useEffect(() => {
    fetchRelatorio();
  }, [fetchRelatorio]);

  useEffect(() => {
    const onUpdated = () => fetchRelatorio();
    window.addEventListener('esclarecimentos-updated', onUpdated);
    return () => window.removeEventListener('esclarecimentos-updated', onUpdated);
  }, [fetchRelatorio]);

  const getStatusLabel = (s) => {
    if (s === 'aberto') return 'Aberto (Pendência Gestor)';
    if (s === 'aguardando_aprovacao') return 'Aguardando Aprovação';
    return 'Aprovado / Encerrado';
  };

  const handleExportCsv = () => {
    const headers = [
      'ID',
      'Módulo',
      'Item',
      'Setor',
      'Status',
      'Rodadas',
      'Reprovações',
      'Solicitado Por',
      'Data Abertura',
      'Respondido Por',
      'Data Última Resposta',
      'Tempo Resposta Gestor (h)',
      'Tempo Análise Admin (h)',
      'Aprovado Por',
      'Data Aprovação/Encerramento',
      'Tempo Ciclo Total (h)',
      'Dias em Aberto',
      'Cobranças Enviadas',
      'Observação Aprovação'
    ];

    const escapeCsv = (val) => {
      const s = val === null || val === undefined ? '' : String(val);
      return `"${s.replace(/"/g, '""')}"`;
    };

    const rows = relatorio.registros.map((r) => [
      r.id,
      r.entidade_modulo_label,
      r.entidade_nome,
      r.setor_nome,
      getStatusLabel(r.status),
      r.total_rodadas || 1,
      r.total_reprovacoes || 0,
      r.solicitado_por,
      new Date(r.data_solicitacao).toLocaleString('pt-BR'),
      r.respondido_por || '',
      r.data_resposta ? new Date(r.data_resposta).toLocaleString('pt-BR') : '',
      r.tempo_resposta_horas !== null ? r.tempo_resposta_horas : '',
      r.tempo_analise_admin_horas !== null ? r.tempo_analise_admin_horas : '',
      r.aprovado_por || '',
      r.data_aprovacao
        ? new Date(r.data_aprovacao).toLocaleString('pt-BR')
        : (r.data_encerramento ? new Date(r.data_encerramento).toLocaleString('pt-BR') : ''),
      r.tempo_ciclo_total_horas !== null ? r.tempo_ciclo_total_horas : '',
      r.dias_em_aberto,
      r.total_cobrancas_enviadas,
      r.observacao_aprovacao || ''
    ]);

    const csvContent = '\uFEFF' + [
      headers.map(escapeCsv).join(';'),
      ...rows.map(row => row.map(escapeCsv).join(';'))
    ].join('\r\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `relatorio_esclarecimentos_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  if (userRole !== 'ADMIN' && userRole !== 'GESTOR') {
    return (
      <div style={{ textAlign: 'center', marginTop: '48px', color: 'var(--text-muted)' }}>
        Acesso disponível apenas para perfis Administrador e Gestor.
      </div>
    );
  }

  const { kpis, itensMaisDiasCobranca, registros } = relatorio;

  const moduloChartData = [
    { name: 'Contratos', total: kpis.distribuicaoPorModulo?.contrato || 0, color: '#4F46E5' },
    { name: 'Instruções ITT', total: kpis.distribuicaoPorModulo?.itt || 0, color: '#7C3AED' },
    { name: 'CND & Docs', total: kpis.distribuicaoPorModulo?.cnd_documento || 0, color: '#0EA5E9' }
  ];

  const situacaoChartData = [
    { name: 'Abertos', total: kpis.distribuicaoPorSituacao?.aberto || 0, color: '#7C3AED' },
    { name: 'Aguard. Aprov.', total: kpis.distribuicaoPorSituacao?.aguardando_aprovacao || 0, color: '#2563EB' },
    { name: 'Aprov. 1ª Tent.', total: kpis.distribuicaoPorSituacao?.aprovado_primeira || 0, color: '#10B981' },
    { name: 'Aprov. c/ Reprov.', total: kpis.distribuicaoPorSituacao?.aprovado_com_reprovacao || 0, color: '#F59E0B' }
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
      {/* Cabeçalho exclusivo de impressão */}
      <div className="print-only" style={{ display: 'none', marginBottom: '20px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '2px solid #ccc', paddingBottom: '12px' }}>
          <img src="/logo.png" alt="Logo" style={{ maxHeight: '55px' }} />
          <div style={{ textAlign: 'right' }}>
            <h2 style={{ margin: 0 }}>Relatório Gerencial de Esclarecimentos, Aprovações e Cobranças</h2>
            <p style={{ margin: 0, color: '#666' }}>Emitido em: {new Date().toLocaleString('pt-BR')}</p>
          </div>
        </div>
      </div>

      <header className="flex-between print-hide" style={{ flexWrap: 'wrap', gap: '12px' }}>
        <div>
          <h1 style={{ fontSize: '1.8rem', fontWeight: 600 }}>Relatórios de Esclarecimentos & Cobranças</h1>
          <p style={{ color: 'var(--text-muted)', marginTop: '6px' }}>
            Indicadores completos do trâmite: solicitações, aprovações, reprovações/rodadas, tempos (Gestor/Admin/Ciclo) e volume de cobranças.
          </p>
        </div>

        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
          <button type="button" onClick={fetchRelatorio} disabled={loading} style={secondaryBtnStyle}>
            <RefreshCw size={16} /> Atualizar
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={registros.length === 0}
            style={{ ...secondaryBtnStyle, color: 'var(--success)', borderColor: 'rgba(16,185,129,0.4)' }}
          >
            <Download size={16} /> Exportar CSV
          </button>
          <button type="button" onClick={() => window.print()} style={primaryBtnStyle}>
            <Printer size={16} /> Imprimir
          </button>
        </div>
      </header>

      {/* Filtros */}
      <section className="glass-card print-hide" style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: 'var(--primary)', fontWeight: 600 }}>
          <Filter size={18} /> Filtros Gerenciais
        </div>

        <div className="grid-4-col">
          <div style={filterColStyle}>
            <label style={filterLabelStyle}>Período (Data Inicial)</label>
            <input type="date" value={dataInicio} onChange={(e) => setDataInicio(e.target.value)} style={inputStyle} />
          </div>

          <div style={filterColStyle}>
            <label style={filterLabelStyle}>Período (Data Final)</label>
            <input type="date" value={dataFim} onChange={(e) => setDataFim(e.target.value)} style={inputStyle} />
          </div>

          <div style={filterColStyle}>
            <label style={filterLabelStyle}>Módulo</label>
            <select value={modulo} onChange={(e) => setModulo(e.target.value)} style={inputStyle}>
              <option value="">Todos os Módulos</option>
              <option value="contrato">Contratos</option>
              <option value="itt">Instruções ITT</option>
              <option value="cnd_documento">CND & Documentos</option>
            </select>
          </div>

          <div style={filterColStyle}>
            <label style={filterLabelStyle}>Status do Trâmite</label>
            <select value={status} onChange={(e) => setStatus(e.target.value)} style={inputStyle}>
              <option value="">Todos</option>
              <option value="aberto">Aberto (Pendência Gestor)</option>
              <option value="aguardando_aprovacao">Aguardando Aprovação (Admin)</option>
              <option value="aprovado">Aprovado / Encerrado</option>
            </select>
          </div>
        </div>

        <div className="grid-2-col">
          {userRole === 'ADMIN' && (
            <div style={filterColStyle}>
              <label style={filterLabelStyle}>Setor Responsável</label>
              <select value={setorId} onChange={(e) => setSetorId(e.target.value)} style={inputStyle}>
                <option value="">Todos os Setores</option>
                {setores.map(s => <option key={s.id} value={s.id}>{s.nome}</option>)}
              </select>
            </div>
          )}

          <div style={filterColStyle}>
            <label style={filterLabelStyle}>Buscar por Item, Solicitante, Gestor ou Aprovador</label>
            <input
              type="text"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              placeholder="Ex: empresa, título da ITT, CND, nome do gestor ou aprovador..."
              style={inputStyle}
            />
          </div>
        </div>
      </section>

      {/* Linha 1 de KPIs: Volume, Aguardando Aprovação, Qualidade/Retrabalho e Cobranças */}
      <section className="metrics-grid">
        <div className="glass-card metric-card">
          <div className="metric-title" style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <MessageSquareWarning size={16} color="#7c3aed" /> Solicitações no Período
          </div>
          <div className="metric-value">{kpis.totalPeriodo}</div>
          <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
            <span style={{ color: '#8b5cf6', fontWeight: 600 }}>{kpis.abertasAgora} aberto(s)</span>
            <span style={{ color: '#3b82f6', fontWeight: 600 }}>{kpis.aguardandoAprovacaoAgora} aguard. aprov.</span>
            <span style={{ color: 'var(--success)', fontWeight: 600 }}>{kpis.aprovadasPeriodo} aprovado(s)</span>
          </div>
        </div>

        <div className="glass-card metric-card">
          <div className="metric-title" style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <Award size={16} color="#10B981" /> Aprovação 1ª Tentativa
          </div>
          <div className="metric-value" style={{ color: 'var(--success)' }}>
            {kpis.taxaAprovacaoPrimeiraTentativa !== null ? `${kpis.taxaAprovacaoPrimeiraTentativa}%` : '-'}
          </div>
          <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
            Média de rodadas: <strong>{kpis.mediaRodadas}</strong> por pedido
          </div>
        </div>

        <div className="glass-card metric-card">
          <div className="metric-title" style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <RotateCcw size={16} color="var(--danger)" /> Reprovações / Devoluções
          </div>
          <div className="metric-value danger">{kpis.totalReprovacoes}</div>
          <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
            <strong>{kpis.comReprovacao}</strong> solicitação(ões) com retrabalho
          </div>
        </div>

        <div className="glass-card metric-card">
          <div className="metric-title" style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <Mail size={16} color="var(--primary)" /> Volume de Cobranças
          </div>
          <div className="metric-value">{kpis.totalCobrancasEnviadas}</div>
          <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
            Média: <strong>{kpis.mediaCobrancasPorSolicitacao}</strong> e-mail(s) / pedido
          </div>
        </div>
      </section>

      {/* Linha 2 de KPIs: Tempos do Trâmite (Resposta Gestor, Análise Admin, Ciclo Total e Aging) */}
      <section className="metrics-grid">
        <div className="glass-card metric-card">
          <div className="metric-title" style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <Clock size={16} color="var(--primary)" /> Tempo Médio Resposta (Gestor)
          </div>
          <div className="metric-value" style={{ fontSize: '1.65rem' }}>
            {formatHoras(kpis.tempoMedioRespostaHoras)}
          </div>
          <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
            Mín: <strong>{formatHoras(kpis.menorTempoRespostaHoras)}</strong> • Máx: <strong>{formatHoras(kpis.maiorTempoRespostaHoras)}</strong>
          </div>
        </div>

        <div className="glass-card metric-card">
          <div className="metric-title" style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <ShieldCheck size={16} color="#2563eb" /> Tempo Médio Análise (Admin)
          </div>
          <div className="metric-value" style={{ fontSize: '1.65rem', color: '#3b82f6' }}>
            {formatHoras(kpis.tempoMedioAnaliseAdminHoras)}
          </div>
          <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
            Aging aguardando Admin: <strong>{kpis.aguardandoAprovacaoAgora > 0 ? formatHoras(kpis.agingMedioAguardandoAdminHoras) : '0h'}</strong>
          </div>
        </div>

        <div className="glass-card metric-card">
          <div className="metric-title" style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <CheckCircle2 size={16} color="#10B981" /> Ciclo Total até Aprovação
          </div>
          <div className="metric-value" style={{ fontSize: '1.65rem' }}>
            {formatHoras(kpis.tempoMedioCicloTotalHoras)}
          </div>
          <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
            Mín: <strong>{formatHoras(kpis.menorTempoCicloTotalHoras)}</strong> • Máx: <strong>{formatHoras(kpis.maiorTempoCicloTotalHoras)}</strong>
          </div>
        </div>

        <div className="glass-card metric-card">
          <div className="metric-title" style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <AlertCircle size={16} color="var(--warning)" /> Aging Pendências c/ Gestor
          </div>
          <div className="metric-value warning" style={{ fontSize: '1.65rem' }}>
            {kpis.abertasAgora > 0 ? formatHoras(kpis.agingMedioAbertosHoras) : '0h'}
          </div>
          <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
            Maior tempo aberto: <strong>{kpis.abertasAgora > 0 ? formatHoras(kpis.maiorAgingAbertoHoras) : '-'}</strong>
          </div>
        </div>
      </section>

      {/* Gráficos: Distribuição por Módulo + Distribuição por Trâmite/Aprovação */}
      <section className="grid-2-col">
        <div className="glass-card">
          <h3 style={{ fontSize: '1.05rem', marginBottom: '16px' }}>Distribuição por Módulo</h3>
          <div style={{ width: '100%', height: '220px' }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={moduloChartData}>
                <XAxis dataKey="name" stroke="var(--text-muted)" fontSize={12} />
                <YAxis allowDecimals={false} stroke="var(--text-muted)" fontSize={12} />
                <Tooltip />
                <Bar dataKey="total" name="Solicitações" radius={[6, 6, 0, 0]}>
                  {moduloChartData.map((entry, index) => (
                    <Cell key={`mod-${index}`} fill={entry.color} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="glass-card">
          <h3 style={{ fontSize: '1.05rem', marginBottom: '16px' }}>Funil de Aprovação & Retrabalho</h3>
          <div style={{ width: '100%', height: '220px' }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={situacaoChartData}>
                <XAxis dataKey="name" stroke="var(--text-muted)" fontSize={12} />
                <YAxis allowDecimals={false} stroke="var(--text-muted)" fontSize={12} />
                <Tooltip />
                <Bar dataKey="total" name="Quantidade" radius={[6, 6, 0, 0]}>
                  {situacaoChartData.map((entry, index) => (
                    <Cell key={`sit-${index}`} fill={entry.color} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </section>

      {/* Ranking de Itens com Mais Dias / Reprovações / Cobranças */}
      <section className="glass-card">
        <h3 style={{ fontSize: '1.05rem', marginBottom: '14px' }}>Itens com Mais Dias, Reprovações e Cobranças Acumuladas</h3>
        {itensMaisDiasCobranca.length === 0 ? (
          <div style={{ color: 'var(--text-muted)', padding: '20px 0', textAlign: 'center', fontSize: '0.9rem' }}>
            Nenhum dado no período selecionado.
          </div>
        ) : (
          <div className="grid-2-col">
            {itensMaisDiasCobranca.map((item) => (
              <div
                key={item.id}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: '10px',
                  padding: '10px 12px',
                  borderRadius: '8px',
                  background: 'rgba(0,0,0,0.06)',
                  border: '1px solid var(--panel-border)'
                }}
              >
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 600, fontSize: '0.88rem', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {item.entidade_nome}
                  </div>
                  <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                    {item.entidade_modulo_label} • {item.setor_nome}
                  </div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0, fontSize: '0.78rem', flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                  <span style={{ color: 'var(--warning)', fontWeight: 700 }}>{item.dias_em_aberto}d</span>
                  <span style={{ color: 'var(--primary)', fontWeight: 600 }}>{item.total_cobrancas_enviadas} envios</span>
                  {item.total_reprovacoes > 0 && (
                    <span style={{ color: 'var(--danger)', fontWeight: 700 }}>{item.total_reprovacoes} reprov.</span>
                  )}
                  {item.status === 'aberto' ? (
                    <span className="badge badge-esclarecimento">Aberto</span>
                  ) : item.status === 'aguardando_aprovacao' ? (
                    <span className="badge badge-aguardando-aprovacao">Aguard. Aprov.</span>
                  ) : (
                    <span className="badge badge-vigente">Aprovado</span>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Tabela Analítica */}
      <section className="glass-card table-container">
        <div className="flex-between" style={{ marginBottom: '16px' }}>
          <h2 style={{ fontSize: '1.15rem' }}>Detalhamento Analítico ({registros.length})</h2>
        </div>

        <table>
          <thead>
            <tr>
              <th>Módulo</th>
              <th>Item / Setor</th>
              <th>Abertura</th>
              <th>Rodadas / Reprov.</th>
              <th>Tempos (Resp. / Admin / Ciclo)</th>
              <th>Aprovação</th>
              <th>Cobranças</th>
              <th>Status</th>
              <th className="print-hide" style={{ textAlign: 'right' }}>Ações</th>
            </tr>
          </thead>
          <tbody>
            {registros.map((r) => (
              <tr key={r.id}>
                <td>
                  <span style={{ fontSize: '0.78rem', fontWeight: 600, padding: '3px 8px', borderRadius: '6px', background: 'rgba(79,70,229,0.12)', color: 'var(--primary)' }}>
                    {r.entidade_modulo_label}
                  </span>
                </td>
                <td>
                  <div style={{ fontWeight: 600 }}>{r.entidade_nome}</div>
                  <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                    {r.setor_nome} • Solicitante: {r.solicitado_por}
                  </div>
                </td>
                <td style={{ whiteSpace: 'nowrap', fontSize: '0.84rem' }}>
                  {new Date(r.data_solicitacao).toLocaleString('pt-BR')}
                </td>
                <td style={{ fontSize: '0.84rem', whiteSpace: 'nowrap' }}>
                  <div><strong>{r.total_rodadas || 1}</strong> rodada(s)</div>
                  <div style={{ fontSize: '0.76rem', color: (r.total_reprovacoes || 0) > 0 ? 'var(--danger)' : 'var(--text-muted)', fontWeight: (r.total_reprovacoes || 0) > 0 ? 600 : 400 }}>
                    {r.total_reprovacoes || 0} reprovação(ões)
                  </div>
                </td>
                <td style={{ fontSize: '0.82rem', whiteSpace: 'nowrap' }}>
                  <div>Gestor: <strong>{r.tempo_resposta_horas !== null ? formatHoras(r.tempo_resposta_horas) : (r.aging_horas !== null ? `${formatHoras(r.aging_horas)} (aberto)` : '-')}</strong></div>
                  <div style={{ color: '#3b82f6' }}>Admin: <strong>{formatHoras(r.tempo_analise_admin_horas)}</strong></div>
                  {r.tempo_ciclo_total_horas !== null && (
                    <div style={{ color: 'var(--success)' }}>Ciclo: <strong>{formatHoras(r.tempo_ciclo_total_horas)}</strong></div>
                  )}
                </td>
                <td style={{ fontSize: '0.82rem' }}>
                  {r.data_aprovacao ? (
                    <>
                      <div>{new Date(r.data_aprovacao).toLocaleString('pt-BR')}</div>
                      <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>{r.aprovado_por}</div>
                    </>
                  ) : r.status === 'aguardando_aprovacao' ? (
                    <span style={{ color: '#3b82f6', fontWeight: 600 }}>Aguardando Admin</span>
                  ) : r.data_encerramento ? (
                    <div>{new Date(r.data_encerramento).toLocaleString('pt-BR')}</div>
                  ) : (
                    <span style={{ color: 'var(--text-muted)' }}>Pendente</span>
                  )}
                </td>
                <td style={{ textAlign: 'center', fontWeight: 700 }}>
                  {r.total_cobrancas_enviadas}
                </td>
                <td>
                  {r.status === 'aberto' ? (
                    <span className="badge badge-esclarecimento"><Clock size={12} /> Aberto</span>
                  ) : r.status === 'aguardando_aprovacao' ? (
                    <span className="badge badge-aguardando-aprovacao"><ShieldCheck size={12} /> Aguard. Aprov.</span>
                  ) : (
                    <span className="badge badge-vigente"><CheckCircle2 size={12} /> Aprovado</span>
                  )}
                </td>
                <td className="print-hide" style={{ textAlign: 'right' }}>
                  <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '6px', alignItems: 'center' }}>
                    {r.status === 'aguardando_aprovacao' && userRole === 'ADMIN' && (
                      <button
                        type="button"
                        onClick={() => setAvaliarTarget(r)}
                        title="Aprovar ou Reprovar Esclarecimento"
                        style={{
                          background: '#2563eb',
                          color: '#fff',
                          border: 'none',
                          padding: '5px 10px',
                          borderRadius: '6px',
                          fontSize: '0.76rem',
                          fontWeight: 600,
                          cursor: 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '4px'
                        }}
                      >
                        <ShieldCheck size={14} /> Avaliar
                      </button>
                    )}
                    {r.status === 'aberto' && userRole === 'GESTOR' && (
                      <button
                        type="button"
                        onClick={() => setResponderTarget(r)}
                        title="Responder Esclarecimento"
                        style={{ ...iconBtnStyle, color: '#7c3aed' }}
                      >
                        <MessageSquare size={17} />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setHistoricoTarget({
                        entidadeTipo: r.entidade_tipo,
                        entidade: { id: r.entidade_id, titulo: r.entidade_nome, empresa: r.entidade_nome }
                      })}
                      title="Ver Detalhes e Histórico Completo"
                      style={{ ...iconBtnStyle, color: 'var(--primary)' }}
                    >
                      <Eye size={17} />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
            {!loading && registros.length === 0 && (
              <tr>
                <td colSpan="9" style={{ textAlign: 'center', padding: '32px', color: 'var(--text-muted)' }}>
                  Nenhum esclarecimento encontrado para os filtros aplicados.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </section>

      {historicoTarget && (
        <ModalHistoricoEsclarecimentos
          entidadeTipo={historicoTarget.entidadeTipo}
          entidade={historicoTarget.entidade}
          userRole={userRole}
          onClose={() => setHistoricoTarget(null)}
          onResponder={(esc) => setResponderTarget(esc)}
          onAvaliar={(esc) => setAvaliarTarget(esc)}
        />
      )}

      {responderTarget && (
        <ModalResponderEsclarecimento
          esclarecimentoId={responderTarget.id}
          initialData={responderTarget}
          onClose={() => setResponderTarget(null)}
          onSuccess={() => fetchRelatorio()}
        />
      )}

      {avaliarTarget && (
        <ModalAvaliarEsclarecimento
          esclarecimentoId={avaliarTarget.id}
          initialData={avaliarTarget}
          onClose={() => setAvaliarTarget(null)}
          onSuccess={() => fetchRelatorio()}
        />
      )}

      <style>{`
        @media print {
          .print-only { display: block !important; }
        }
      `}</style>
    </div>
  );
};

const filterColStyle = {
  display: 'flex',
  flexDirection: 'column',
  gap: '6px'
};

const filterLabelStyle = {
  fontSize: '0.82rem',
  color: 'var(--text-muted)',
  fontWeight: 500
};

const inputStyle = {
  background: 'rgba(0,0,0,0.1)',
  border: '1px solid var(--panel-border)',
  color: 'var(--text-main)',
  padding: '9px 12px',
  borderRadius: '6px',
  outline: 'none',
  fontFamily: 'inherit',
  fontSize: '0.9rem'
};

const primaryBtnStyle = {
  background: 'var(--primary)',
  color: '#fff',
  border: 'none',
  padding: '9px 16px',
  borderRadius: '8px',
  fontWeight: 600,
  cursor: 'pointer',
  display: 'inline-flex',
  alignItems: 'center',
  gap: '6px'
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

const iconBtnStyle = {
  background: 'transparent',
  border: 'none',
  cursor: 'pointer',
  padding: '6px',
  borderRadius: '6px',
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center'
};

export default RelatorioEsclarecimentos;
