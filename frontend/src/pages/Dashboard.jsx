import React, { useEffect, useState, useMemo } from 'react';
import axios from 'axios';
import { AlertCircle, CheckCircle, Clock, ChevronUp, ChevronDown, MessageSquareWarning, TrendingUp, Filter, Hash, ArrowRight } from 'lucide-react';
import { PieChart, Pie, Cell, BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from 'recharts';
import ModalObservacao from '../components/ModalObservacao';

const Dashboard = ({ userRole, userSector, canAccessOficios = false, onNavigate = null }) => {
  const [contracts, setContracts] = useState([]);
  const [itts, setItts] = useState([]);
  const [documentos, setDocumentos] = useState([]);
  const [oficiosResumo, setOficiosResumo] = useState(null);
  const [setores, setSetores] = useState([]);
  const [selectedSetorId, setSelectedSetorId] = useState('TODOS');
  
  const [metrics, setMetrics] = useState({ total: 0, vencendo: 0, vencidos: 0, valorTotal: 0 });
  const [ittMetrics, setIttMetrics] = useState({ total: 0, vencendo: 0, vencidos: 0 });
  const [docMetrics, setDocMetrics] = useState({ total: 0, vencendo: 0, vencidos: 0 });

  const [selectedContract, setSelectedContract] = useState(null);
  
  const [sortConfig, setSortConfig] = useState({ key: null, direction: 'asc' });
  const [ittSortConfig, setIttSortConfig] = useState({ key: null, direction: 'asc' });

  const sortedContracts = React.useMemo(() => {
    let sortableItems = [...contracts];
    if (sortConfig.key) {
      sortableItems.sort((a, b) => {
        let aValue, bValue;
        switch (sortConfig.key) {
          case 'empresa':
            aValue = (a.empresa || '').toLowerCase(); 
            bValue = (b.empresa || '').toLowerCase(); 
            break;
          case 'setor':
            aValue = (a.setor?.nome || '').toLowerCase(); 
            bValue = (b.setor?.nome || '').toLowerCase(); 
            break;
          case 'valor':
            aValue = a.valor || 0; 
            bValue = b.valor || 0; 
            break;
          case 'vencimento':
            aValue = a.data_vigencia_fim ? new Date(a.data_vigencia_fim).getTime() : 9999999999999;
            bValue = b.data_vigencia_fim ? new Date(b.data_vigencia_fim).getTime() : 9999999999999;
            break;
          case 'status':
            aValue = (a.status || '').toLowerCase(); 
            bValue = (b.status || '').toLowerCase(); 
            break;
          default:
            return 0;
        }
        if (aValue < bValue) return sortConfig.direction === 'asc' ? -1 : 1;
        if (aValue > bValue) return sortConfig.direction === 'asc' ? 1 : -1;
        return 0;
      });
    }
    return sortableItems;
  }, [contracts, sortConfig]);

  const sortedItts = React.useMemo(() => {
    let sortableItems = [...itts];
    if (ittSortConfig.key) {
      sortableItems.sort((a, b) => {
        let aValue, bValue;
        switch (ittSortConfig.key) {
          case 'titulo':
            aValue = (a.titulo || '').toLowerCase(); 
            bValue = (b.titulo || '').toLowerCase(); 
            break;
          case 'setor':
            aValue = (a.setor?.nome || '').toLowerCase(); 
            bValue = (b.setor?.nome || '').toLowerCase(); 
            break;
          case 'emissao':
            aValue = a.data_emissao ? new Date(a.data_emissao).getTime() : 0;
            bValue = b.data_emissao ? new Date(b.data_emissao).getTime() : 0;
            break;
          case 'vencimento':
            aValue = a.data_vigencia_fim ? new Date(a.data_vigencia_fim).getTime() : 9999999999999;
            bValue = b.data_vigencia_fim ? new Date(b.data_vigencia_fim).getTime() : 9999999999999;
            break;
          case 'status':
            aValue = (a.status || '').toLowerCase(); 
            bValue = (b.status || '').toLowerCase(); 
            break;
          default:
            return 0;
        }
        if (aValue < bValue) return ittSortConfig.direction === 'asc' ? -1 : 1;
        if (aValue > bValue) return ittSortConfig.direction === 'asc' ? 1 : -1;
        return 0;
      });
    }
    return sortableItems;
  }, [itts, ittSortConfig]);

  const requestSort = (key) => {
    let direction = 'asc';
    if (sortConfig.key === key && sortConfig.direction === 'asc') {
      direction = 'desc';
    }
    setSortConfig({ key, direction });
  };

  const requestIttSort = (key) => {
    let direction = 'asc';
    if (ittSortConfig.key === key && ittSortConfig.direction === 'asc') {
      direction = 'desc';
    }
    setIttSortConfig({ key, direction });
  };

  const renderSortIcon = (columnKey, isItt = false) => {
    const config = isItt ? ittSortConfig : sortConfig;
    if (config.key === columnKey) {
      return config.direction === 'asc' 
        ? <ChevronUp size={14} style={{ display: 'inline', verticalAlign: 'middle', marginLeft: '4px' }} /> 
        : <ChevronDown size={14} style={{ display: 'inline', verticalAlign: 'middle', marginLeft: '4px' }} />;
    }
    return <span style={{ display: 'inline-block', width: '18px' }}></span>;
  };

  useEffect(() => {
    if (!canAccessOficios) {
      setOficiosResumo(null);
      return;
    }
    axios.get('/api/oficios/resumo')
      .then(res => setOficiosResumo(res.data || null))
      .catch(() => setOficiosResumo(null));
  }, [canAccessOficios]);

  useEffect(() => {
    if (userRole === 'ADMIN' || userRole === 'LEITURA') {
      axios.get('/api/setores').then(res => setSetores(res.data || [])).catch(() => {});
    }
  }, [userRole]);

  useEffect(() => {
    const fetchData = async () => {
      try {
        const setorQuery = (userRole === 'ADMIN' || userRole === 'LEITURA')
          ? (selectedSetorId !== 'TODOS' ? `?setorId=${selectedSetorId}` : '')
          : `?setorId=${userSector}`;
        const urlContratos = `/api/contratos${setorQuery}`;
        const urlItts = `/api/itts${setorQuery}`;
        const urlDocs = `/api/documentos${setorQuery}`;
        
        const [resContratos, resItts, resDocs] = await Promise.all([
          axios.get(urlContratos).catch(() => ({ data: [] })),
          axios.get(urlItts).catch(() => ({ data: [] })),
          axios.get(urlDocs).catch(() => ({ data: [] }))
        ]);
        
        const dataContratos = resContratos.data;
        const dataItts = resItts.data;
        const dataDocs = resDocs.data;
        
        setContracts(dataContratos);
        setItts(dataItts);
        setDocumentos(dataDocs);
        
        const valoresAgrupados = {};
        dataContratos.forEach(c => {
          const unidade = c.unidade_medida || 'Valor Mensal';
          if (!valoresAgrupados[unidade]) valoresAgrupados[unidade] = 0;
          valoresAgrupados[unidade] += (c.valor || 0);
        });

        // Compute metrics for Contratos
        setMetrics({
          total: dataContratos.length,
          vencendo: dataContratos.filter(c => c.status === 'A_VENCER').length,
          vencidos: dataContratos.filter(c => c.status === 'VENCIDO').length,
          valoresAgrupados
        });

        // Compute metrics for ITTs
        setIttMetrics({
          total: dataItts.length,
          vencendo: dataItts.filter(i => i.status === 'A_VENCER').length,
          vencidos: dataItts.filter(i => i.status === 'VENCIDO').length,
        });

        // Compute metrics for Documentos
        setDocMetrics({
          total: dataDocs.length,
          vencendo: dataDocs.filter(d => d.status === 'A_VENCER').length,
          vencidos: dataDocs.filter(d => d.status === 'VENCIDO').length,
        });

      } catch (err) {
        console.error(err);
      }
    };
    fetchData();
    const onUpdated = () => fetchData();
    window.addEventListener('esclarecimentos-updated', onUpdated);
    return () => window.removeEventListener('esclarecimentos-updated', onUpdated);
  }, [userRole, userSector, selectedSetorId]);

  const formatCurrency = (val) => {
    return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(val);
  };

  const getStatusBadge = (status) => {
    switch(status) {
      case 'VIGENTE': return <span className="badge badge-vigente"><CheckCircle size={12}/> Vigente</span>;
      case 'A_VENCER': return <span className="badge badge-a_vencer"><Clock size={12}/> A Vencer</span>;
      case 'VENCIDO': return <span className="badge badge-vencido"><AlertCircle size={12}/> Vencido</span>;
      case 'REVISADO': return <span className="badge badge-renovado"><CheckCircle size={12}/> Revisado</span>;
      case 'CANCELADO': return <span className="badge badge-vencido"><AlertCircle size={12}/> Cancelado</span>;
      case 'RENOVADO': return <span className="badge badge-renovado"><CheckCircle size={12}/> Renovado</span>;
      case 'EM_ESCLARECIMENTO': return <span className="badge badge-esclarecimento"><MessageSquareWarning size={12}/> Em Esclarecimento</span>;
      default: return <span className="badge">{status}</span>;
    }
  };

  const STATUS_COLORS = { 
    'VIGENTE': '#10B981', 
    'A VENCER': '#F59E0B', 
    'VENCIDO': '#EF4444',
    'RENOVADO': '#3B82F6',
    'REVISADO': '#3B82F6',
    'EM ESCLARECIMENTO': '#7C3AED',
    'ENCERRADO': '#6B7280',
    'CANCELADO': '#6B7280'
  };

  const getStatusData = (dataArray) => {
    const counts = {};
    dataArray.forEach(item => {
      const status = item.status === 'A_VENCER' ? 'A VENCER' : item.status;
      counts[status] = (counts[status] || 0) + 1;
    });
    return Object.keys(counts).map(key => ({ name: key, value: counts[key] })).filter(d => d.value > 0);
  };

  const contratoStatusData = getStatusData(contracts);
  const ittStatusData = getStatusData(itts);

  let sectorData = [];
  if (userRole === 'ADMIN' || userRole === 'LEITURA') {
    const sectorMap = {};
    contracts.forEach(c => {
      const setorNome = c.setor?.nome || 'Sem Setor';
      if (!sectorMap[setorNome]) sectorMap[setorNome] = 0;
      sectorMap[setorNome] += (c.valor || 0);
    });
    sectorData = Object.keys(sectorMap).map(key => ({
      name: key,
      Valor: sectorMap[key]
    })).sort((a,b) => b.Valor - a.Valor).slice(0, 5);
  }

  const ittsAVencer = itts.filter(i => i.status === 'A_VENCER' || i.status === 'VENCIDO');
  const docsAVencer = documentos.filter(d => d.status === 'A_VENCER' || d.status === 'VENCIDO');

  // Projeção Financeira dos próximos 12 meses (contratos ativos com valor recorrente)
  const projection12m = useMemo(() => {
    const months = [];
    const base = new Date();
    base.setDate(1);
    base.setHours(0, 0, 0, 0);

    for (let i = 0; i < 12; i++) {
      const mStart = new Date(base.getFullYear(), base.getMonth() + i, 1);
      const mEnd = new Date(base.getFullYear(), base.getMonth() + i + 1, 0);
      const label = mStart.toLocaleDateString('pt-BR', { month: 'short', year: '2-digit' }).replace('.', '');

      let estimado = 0;
      let vencendoNoMes = 0;
      for (const c of contracts) {
        if (['ENCERRADO', 'CANCELADO'].includes(c.status)) continue;
        const fim = c.data_vigencia_fim ? new Date(c.data_vigencia_fim) : null;
        if (fim && fim >= mStart && fim <= mEnd) vencendoNoMes += 1;
        if (!c.valor || c.valor <= 0) continue;
        // Considera ativo no mês se não tem fim, ou fim >= mStart, ou renovação automática
        if (fim && fim < mStart && !c.renovacao_automatica) continue;

        const u = (c.unidade_medida || 'Valor Mensal').toLowerCase();
        if (u.includes('mensal')) estimado += Number(c.valor);
        else if (u.includes('semestral')) estimado += Number(c.valor) / 6;
        else if (u.includes('anual')) estimado += Number(c.valor) / 12;
      }

      months.push({
        mes: label,
        Valor: Math.round(estimado * 100) / 100,
        vencendoNoMes
      });
    }
    return months;
  }, [contracts]);

  const proximosReajustes = useMemo(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    return contracts
      .filter(c => c.data_proximo_reajuste && !['ENCERRADO', 'CANCELADO'].includes(c.status))
      .map(c => {
        const diffDays = Math.ceil((new Date(c.data_proximo_reajuste).getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
        return { ...c, diffDays };
      })
      .sort((a, b) => a.diffDays - b.diffDays)
      .slice(0, 6);
  }, [contracts]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '32px' }}>
      <header className="flex-between" style={{ flexWrap: 'wrap', gap: '12px' }}>
        <div>
          <h1 style={{ fontSize: '1.8rem', fontWeight: 600 }}>Visão Geral</h1>
          <p style={{ color: 'var(--text-muted)', marginTop: '8px' }}>
            {userRole === 'ADMIN' || userRole === 'LEITURA' ? 'Todos os setores, contratos e ITTs da organização.' : 'Contratos e ITTs do seu setor.'}
          </p>
        </div>
        <div style={{ display: 'flex', gap: '12px', alignItems: 'center', flexWrap: 'wrap' }}>
          {(userRole === 'ADMIN' || userRole === 'LEITURA') && setores.length > 0 && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', background: 'var(--panel-bg)', border: '1px solid var(--panel-border)', padding: '6px 12px', borderRadius: '8px' }}>
              <Filter size={15} color="var(--text-muted)" />
              <select
                value={selectedSetorId}
                onChange={(e) => setSelectedSetorId(e.target.value)}
                style={{ background: 'transparent', border: 'none', color: 'var(--text-main)', fontSize: '0.88rem', fontWeight: 600, outline: 'none', cursor: 'pointer' }}
              >
                <option value="TODOS">Todos os Setores</option>
                {setores.map(s => <option key={s.id} value={s.id}>{s.nome}</option>)}
              </select>
            </div>
          )}
          <div style={{ width: '40px', height: '40px', borderRadius: '50%', background: 'var(--primary)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 'bold', color: '#fff' }}>
            {userRole === 'ADMIN' ? 'AD' : userRole === 'LEITURA' ? 'LT' : 'GS'}
          </div>
        </div>
      </header>

      {/* METRICS ROW 1: Contratos */}
      <section>
        <h3 style={{ marginBottom: '16px', fontSize: '1.2rem' }}>Métricas de Contratos</h3>
        <div className="metrics-grid">
          <div className="glass-card metric-card">
            <span className="metric-title">Total de Contratos</span>
            <span className="metric-value">{metrics.total}</span>
          </div>
          <div className="glass-card metric-card">
            <span className="metric-title">Vencendo (30 dias)</span>
            <span className={`metric-value ${metrics.vencendo > 0 ? 'warning' : ''}`}>{metrics.vencendo}</span>
          </div>
          <div className="glass-card metric-card">
            <span className="metric-title">Vencidos</span>
            <span className={`metric-value ${metrics.vencidos > 0 ? 'danger' : ''}`}>{metrics.vencidos}</span>
          </div>
          {metrics.valoresAgrupados && Object.entries(metrics.valoresAgrupados).map(([unidade, valor]) => (
            <div className="glass-card metric-card" key={unidade}>
              <span className="metric-title">Total ({unidade})</span>
              <span className="metric-value">{formatCurrency(valor)}</span>
            </div>
          ))}
          {canAccessOficios && oficiosResumo && (
            <div
              className="glass-card metric-card"
              style={{ borderLeft: '4px solid var(--primary)', justifyContent: 'space-between' }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span className="metric-title" style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                  <Hash size={15} color="var(--primary)" /> Ofícios ({oficiosResumo.ano})
                </span>
                {onNavigate && (
                  <button
                    type="button"
                    onClick={() => onNavigate('oficios')}
                    style={{
                      background: 'rgba(79,70,229,0.14)',
                      color: 'var(--primary)',
                      border: 'none',
                      borderRadius: '6px',
                      padding: '4px 8px',
                      fontSize: '0.75rem',
                      fontWeight: 600,
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '4px'
                    }}
                  >
                    Abrir <ArrowRight size={12} />
                  </button>
                )}
              </div>
              <span className="metric-value">{oficiosResumo.total}</span>
              <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                <span>Reservados: <strong style={{ color: 'var(--warning)' }}>{oficiosResumo.reservados}</strong></span>
                <span>Emitidos: <strong style={{ color: 'var(--success)' }}>{oficiosResumo.emitidos}</strong></span>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* METRICS ROW 2: ITTs */}
      <section className="grid-2-col" style={{ gap: '20px' }}>
        <div className="glass-card" style={{ padding: '20px' }}>
          <h3 style={{ margin: '0 0 6px', fontSize: '1.05rem', display: 'flex', alignItems: 'center', gap: '8px' }}>
            <TrendingUp size={18} color="var(--primary)" /> Projeção Financeira Recorrente (12 Meses)
          </h3>
          <p style={{ margin: '0 0 14px', fontSize: '0.8rem', color: 'var(--text-muted)' }}>
            Estimativa mensal de desembolso (Mensal, Semestral/6, Anual/12) considerando vigência e renovações automáticas.
          </p>
          <div style={{ width: '100%', height: 220 }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={projection12m} margin={{ top: 8, right: 12, left: 4, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" />
                <XAxis dataKey="mes" tick={{ fontSize: 11, fill: 'var(--text-muted)' }} />
                <YAxis tick={{ fontSize: 11, fill: 'var(--text-muted)' }} tickFormatter={(v) => `R$${(v / 1000).toFixed(0)}k`} />
                <Tooltip
                  formatter={(value) => [formatCurrency(value), 'Estimativa Mensal']}
                  contentStyle={{ background: 'var(--bg-color)', border: '1px solid var(--panel-border)', borderRadius: '8px' }}
                />
                <Bar dataKey="Valor" fill="#2563eb" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="glass-card" style={{ padding: '20px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
          <h3 style={{ margin: 0, fontSize: '1.05rem', display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Clock size={18} color="#0891b2" /> Próximos Reajustes Programados
          </h3>
          {proximosReajustes.length === 0 ? (
            <div style={{ color: 'var(--text-muted)', fontSize: '0.88rem', padding: '16px 0' }}>
              Nenhum contrato com data de próximo reajuste cadastrada. Informe o índice (IPCA, IGP-M, etc.) e a data ao editar um contrato para receber alertas automáticos.
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {proximosReajustes.map(c => (
                <div
                  key={c.id}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    padding: '9px 12px',
                    borderRadius: '8px',
                    background: 'rgba(0,0,0,0.05)',
                    border: '1px solid var(--panel-border)',
                    gap: '10px'
                  }}
                >
                  <div>
                    <div style={{ fontWeight: 600, fontSize: '0.9rem' }}>{c.empresa}</div>
                    <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                      {c.setor?.nome || '-'} • Índice: <b>{c.indice_reajuste || 'Contratual'}</b>
                    </div>
                  </div>
                  <div style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                    <div style={{ fontWeight: 700, fontSize: '0.86rem', color: c.diffDays <= 30 ? '#d97706' : '#0891b2' }}>
                      {new Date(c.data_proximo_reajuste).toLocaleDateString('pt-BR', { timeZone: 'UTC' })}
                    </div>
                    <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                      {c.diffDays < 0 ? `há ${Math.abs(c.diffDays)}d` : c.diffDays === 0 ? 'Hoje' : `em ${c.diffDays}d`}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      <section>
        <h3 style={{ marginBottom: '16px', fontSize: '1.2rem' }}>Métricas de ITTs</h3>
        <div className="metrics-grid" style={{ gridTemplateColumns: 'repeat(3, 1fr)' }}>
          <div className="glass-card metric-card">
            <span className="metric-title">Total de ITTs</span>
            <span className="metric-value">{ittMetrics.total}</span>
          </div>
          <div className="glass-card metric-card">
            <span className="metric-title">Vencendo</span>
            <span className={`metric-value ${ittMetrics.vencendo > 0 ? 'warning' : ''}`}>{ittMetrics.vencendo}</span>
          </div>
          <div className="glass-card metric-card">
            <span className="metric-title">Vencidos</span>
            <span className={`metric-value ${ittMetrics.vencidos > 0 ? 'danger' : ''}`}>{ittMetrics.vencidos}</span>
          </div>
        </div>
      </section>

      {/* METRICS ROW 3: Documentos */}
      <section>
        <h3 style={{ marginBottom: '16px', fontSize: '1.2rem' }}>Métricas de CNDs/Documentos</h3>
        <div className="metrics-grid" style={{ gridTemplateColumns: 'repeat(3, 1fr)' }}>
          <div className="glass-card metric-card">
            <span className="metric-title">Total</span>
            <span className="metric-value">{docMetrics.total}</span>
          </div>
          <div className="glass-card metric-card">
            <span className="metric-title">Vencendo</span>
            <span className={`metric-value ${docMetrics.vencendo > 0 ? 'warning' : ''}`}>{docMetrics.vencendo}</span>
          </div>
          <div className="glass-card metric-card">
            <span className="metric-title">Vencidos</span>
            <span className={`metric-value ${docMetrics.vencidos > 0 ? 'danger' : ''}`}>{docMetrics.vencidos}</span>
          </div>
        </div>
      </section>

      {/* CHARTS */}
      <section style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 350px), 1fr))', gap: '24px' }}>
        
        {/* Status Chart - Contratos */}
        <div className="glass-card" style={{ display: 'flex', flexDirection: 'column' }}>
          <div style={{ marginBottom: '16px', fontSize: '1.1rem', fontWeight: 600 }}>Contratos por Status</div>
          <div style={{ flex: 1, minHeight: '450px' }}>
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={contratoStatusData}
                  cx="50%" cy="50%" innerRadius={70} outerRadius={110} paddingAngle={2} dataKey="value"
                  label={({ name, percent }) => `${name} ${(percent * 100).toFixed(0)}%`}
                >
                  {contratoStatusData.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={STATUS_COLORS[entry.name] || '#8884d8'} />
                  ))}
                </Pie>
                <Tooltip contentStyle={{ background: 'var(--panel-bg)', borderColor: 'var(--panel-border)', borderRadius: '8px', color: 'var(--text-main)' }} />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Status Chart - ITTs */}
        <div className="glass-card" style={{ display: 'flex', flexDirection: 'column' }}>
          <div style={{ marginBottom: '16px', fontSize: '1.1rem', fontWeight: 600 }}>ITTs por Status</div>
          <div style={{ flex: 1, minHeight: '450px' }}>
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={ittStatusData}
                  cx="50%" cy="50%" innerRadius={70} outerRadius={110} paddingAngle={2} dataKey="value"
                  label={({ name, percent }) => `${name} ${(percent * 100).toFixed(0)}%`}
                >
                  {ittStatusData.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={STATUS_COLORS[entry.name] || '#8884d8'} />
                  ))}
                </Pie>
                <Tooltip contentStyle={{ background: 'var(--panel-bg)', borderColor: 'var(--panel-border)', borderRadius: '8px', color: 'var(--text-main)' }} />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Sector Cost Chart (Admin only) */}
        {(userRole === 'ADMIN' || userRole === 'LEITURA') && (
          <div className="glass-card" style={{ display: 'flex', flexDirection: 'column', gridColumn: '1 / -1' }}>
            <div style={{ marginBottom: '16px', fontSize: '1.1rem', fontWeight: 600 }}>Maiores Custos por Setor (Contratos)</div>
            <div style={{ flex: 1, minHeight: '350px' }}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={sectorData} margin={{ top: 20, right: 30, left: 20, bottom: 5 }}>
                  <XAxis dataKey="name" stroke="var(--text-muted)" fontSize={12} />
                  <YAxis stroke="var(--text-muted)" fontSize={12} tickFormatter={(val) => `R$ ${val/1000}k`} />
                  <Tooltip 
                    formatter={(val) => formatCurrency(val)}
                    contentStyle={{ background: 'var(--panel-bg)', borderColor: 'var(--panel-border)', borderRadius: '8px', color: 'var(--text-main)' }}
                  />
                  <Bar dataKey="Valor" fill="var(--primary)" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

        )}

      </section>

      {/* ITTs a Vencer Section */}
      {ittsAVencer.length > 0 && (
        <section className="glass-card table-container" style={{ borderLeft: '4px solid var(--warning)' }}>
          <div style={{ marginBottom: '24px', fontSize: '1.1rem', fontWeight: 600, color: 'var(--warning)' }}>
            <AlertCircle size={20} style={{ display: 'inline', verticalAlign: 'middle', marginRight: '8px' }} />
            Atenção: ITTs a Vencer ou Vencidas
          </div>
          <table>
            <thead>
              <tr>
                <th>Título</th>
                <th>Setor Resp.</th>
                <th>Vencimento</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {ittsAVencer.map(i => (
                <tr key={i.id}>
                  <td style={{ fontWeight: 500 }}>{i.titulo}</td>
                  <td>{i.setor?.nome}</td>
                  <td>{i.data_vigencia_fim ? new Date(i.data_vigencia_fim).toLocaleDateString('pt-BR', { timeZone: 'UTC' }) : '-'}</td>
                  <td>{getStatusBadge(i.status)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      {/* Documentos a Vencer Section */}
      {docsAVencer.length > 0 && (
        <section className="glass-card table-container" style={{ borderLeft: '4px solid var(--danger)' }}>
          <div style={{ marginBottom: '24px', fontSize: '1.1rem', fontWeight: 600, color: 'var(--danger)' }}>
            <AlertCircle size={20} style={{ display: 'inline', verticalAlign: 'middle', marginRight: '8px' }} />
            Atenção: Documentos e CNDs a Vencer ou Vencidos
          </div>
          <table>
            <thead>
              <tr>
                <th>Tipo</th>
                <th>Título</th>
                <th>Setor Resp.</th>
                <th>Vencimento</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {docsAVencer.map(d => (
                <tr key={d.id}>
                  <td>
                    <span style={{ 
                      padding: '4px 8px', borderRadius: '4px', background: 'rgba(255,255,255,0.1)', fontSize: '0.8rem', fontWeight: 600 
                    }}>{d.tipo}</span>
                  </td>
                  <td style={{ fontWeight: 500 }}>{d.titulo}</td>
                  <td>{d.setor?.nome}</td>
                  <td>{d.data_vigencia_fim ? new Date(d.data_vigencia_fim).toLocaleDateString('pt-BR', { timeZone: 'UTC' }) : '-'}</td>
                  <td>{getStatusBadge(d.status)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      {/* TABLES ROW */}
      <div className="grid-2-col" style={{gap: "24px"}}>
        
        {/* Contratos Table */}
        <section className="glass-card table-container">
          <div style={{ marginBottom: '24px', fontSize: '1.1rem', fontWeight: 600 }}>
            Lista de Contratos
          </div>
          <table>
            <thead>
              <tr>
                <th onClick={() => requestSort('empresa')} style={{ cursor: 'pointer', userSelect: 'none' }}>Empresa {renderSortIcon('empresa')}</th>
                <th onClick={() => requestSort('setor')} style={{ cursor: 'pointer', userSelect: 'none' }}>Setor {renderSortIcon('setor')}</th>
                <th>Unid. Medida</th>
                <th onClick={() => requestSort('vencimento')} style={{ cursor: 'pointer', userSelect: 'none' }}>Vencimento {renderSortIcon('vencimento')}</th>
                <th onClick={() => requestSort('status')} style={{ cursor: 'pointer', userSelect: 'none' }}>Status {renderSortIcon('status')}</th>
              </tr>
            </thead>
            <tbody>
              {sortedContracts.slice(0, 10).map(c => (
                <tr key={c.id} style={{ cursor: 'pointer' }} onClick={() => setSelectedContract(c)}>
                  <td style={{ fontWeight: 500, maxWidth: '150px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{c.empresa}</td>
                  <td style={{ maxWidth: '120px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{c.setor?.nome}</td>
                  <td>{c.unidade_medida || '-'}</td>
                  <td>{c.data_vigencia_fim ? new Date(c.data_vigencia_fim).toLocaleDateString('pt-BR', { timeZone: 'UTC' }) : '-'}</td>
                  <td>{getStatusBadge(c.status)}</td>
                </tr>
              ))}
              {sortedContracts.length === 0 && (
                <tr>
                  <td colSpan="5" style={{ textAlign: 'center', padding: '32px', color: 'var(--text-muted)' }}>
                    Nenhum contrato encontrado.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </section>

        {/* ITTs Table */}
        <section className="glass-card table-container">
          <div style={{ marginBottom: '24px', fontSize: '1.1rem', fontWeight: 600 }}>
            Lista de ITTs
          </div>
          <table>
            <thead>
              <tr>
                <th onClick={() => requestIttSort('titulo')} style={{ cursor: 'pointer', userSelect: 'none' }}>Título {renderSortIcon('titulo', true)}</th>
                <th onClick={() => requestIttSort('setor')} style={{ cursor: 'pointer', userSelect: 'none' }}>Setor {renderSortIcon('setor', true)}</th>
                <th onClick={() => requestIttSort('vencimento')} style={{ cursor: 'pointer', userSelect: 'none' }}>Vencimento {renderSortIcon('vencimento', true)}</th>
                <th onClick={() => requestIttSort('status')} style={{ cursor: 'pointer', userSelect: 'none' }}>Status {renderSortIcon('status', true)}</th>
              </tr>
            </thead>
            <tbody>
              {sortedItts.slice(0, 10).map(i => (
                <tr key={i.id}>
                  <td style={{ fontWeight: 500, maxWidth: '150px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{i.titulo}</td>
                  <td style={{ maxWidth: '120px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{i.setor?.nome}</td>
                  <td>{i.data_vigencia_fim ? new Date(i.data_vigencia_fim).toLocaleDateString('pt-BR', { timeZone: 'UTC' }) : '-'}</td>
                  <td>{getStatusBadge(i.status)}</td>
                </tr>
              ))}
              {sortedItts.length === 0 && (
                <tr>
                  <td colSpan="4" style={{ textAlign: 'center', padding: '32px', color: 'var(--text-muted)' }}>
                    Nenhuma ITT encontrada.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </section>

      </div>

      <ModalObservacao 
        contrato={selectedContract} 
        onClose={() => setSelectedContract(null)}
        onSave={(id, obs) => {
          setContracts(prev => prev.map(c => c.id === id ? { ...c, observacao: obs } : c));
        }}
      />
    </div>
  );
};

export default Dashboard;

