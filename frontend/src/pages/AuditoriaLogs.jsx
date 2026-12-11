import React, { useState, useEffect, useCallback } from 'react';
import axios from 'axios';
import { ShieldCheck, Search, RefreshCw, FileSpreadsheet, ChevronLeft, ChevronRight } from 'lucide-react';
import { notify, downloadAuthBlob } from '../utils/notify';

const ENTIDADES = ['TODAS', 'AUTH', 'CONTRATO', 'ITT', 'DOCUMENTO', 'USUARIO', 'SETOR', 'CONFIG', 'BACKUP', 'ESCLARECIMENTO', 'REVISAO_CONTRATUAL'];
const ACOES = ['TODAS', 'LOGIN', 'LOGIN_FALHA', 'ALTERAR_SENHA', 'CREATE', 'UPDATE', 'DELETE', 'BACKUP', 'RESTORE', 'MIGRATE', 'EXPORT'];

const ACTION_COLORS = {
  CREATE: '#10b981',
  UPDATE: '#3b82f6',
  DELETE: '#ef4444',
  LOGIN: '#0ea5e9',
  LOGIN_FALHA: '#dc2626',
  ALTERAR_SENHA: '#8b5cf6',
  BACKUP: '#14b8a6',
  RESTORE: '#f59e0b',
  MIGRATE: '#6366f1',
  EXPORT: '#64748b'
};

const AuditoriaLogs = () => {
  const [logs, setLogs] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, limit: 30, total: 0, totalPages: 1 });
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);

  const [entidade, setEntidade] = useState('TODAS');
  const [acao, setAcao] = useState('TODAS');
  const [busca, setBusca] = useState('');
  const [dataInicio, setDataInicio] = useState('');
  const [dataFim, setDataFim] = useState('');
  const [page, setPage] = useState(1);

  const fetchLogs = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({
        page: String(page),
        limit: '30',
        entidade,
        acao
      });
      if (busca.trim()) params.set('busca', busca.trim());
      if (dataInicio) params.set('dataInicio', dataInicio);
      if (dataFim) params.set('dataFim', dataFim);

      const res = await axios.get(`/api/auditoria?${params.toString()}`);
      setLogs(res.data?.data || []);
      setPagination(res.data?.pagination || { page: 1, limit: 30, total: 0, totalPages: 1 });
    } catch (err) {
      notify.error(err.response?.data?.error || 'Erro ao carregar logs de auditoria.');
    } finally {
      setLoading(false);
    }
  }, [page, entidade, acao, busca, dataInicio, dataFim]);

  useEffect(() => {
    fetchLogs();
  }, [fetchLogs]);

  const handleExportExcel = async () => {
    setExporting(true);
    try {
      await downloadAuthBlob('/api/export/auditoria', `auditoria_${new Date().toISOString().slice(0, 10)}.xlsx`);
      notify.success('Planilha de auditoria exportada com sucesso!');
    } catch (err) {
      notify.error(err.response?.data?.error || 'Erro ao exportar auditoria.');
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="glass-card" style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
        <div>
          <h2 style={{ margin: 0, fontSize: '1.25rem', display: 'flex', alignItems: 'center', gap: '8px' }}>
            <ShieldCheck size={22} color="var(--primary)" /> Trilha de Auditoria Geral
          </h2>
          <p style={{ margin: '4px 0 0', fontSize: '0.88rem', color: 'var(--text-muted)' }}>
            Histórico completo de acessos, alterações, exclusões, backups, restaurações e exportações ({pagination.total} registros).
          </p>
        </div>

        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={fetchLogs}
            style={{
              padding: '9px 14px',
              borderRadius: '8px',
              border: '1px solid var(--panel-border)',
              background: 'transparent',
              color: 'var(--text-main)',
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              fontWeight: 600
            }}
          >
            <RefreshCw size={16} /> Atualizar
          </button>
          <button
            type="button"
            onClick={handleExportExcel}
            disabled={exporting}
            style={{
              padding: '9px 14px',
              borderRadius: '8px',
              border: 'none',
              background: '#10b981',
              color: '#fff',
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              fontWeight: 600
            }}
          >
            <FileSpreadsheet size={16} /> {exporting ? 'Exportando...' : 'Exportar Excel (.xlsx)'}
          </button>
        </div>
      </div>

      {/* Filtros */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '10px' }}>
        <div style={{ position: 'relative' }}>
          <Search size={15} style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
          <input
            type="text"
            placeholder="Buscar resumo, usuário ou ID..."
            value={busca}
            onChange={(e) => { setBusca(e.target.value); setPage(1); }}
            style={{
              width: '100%',
              padding: '9px 10px 9px 32px',
              borderRadius: '8px',
              border: '1px solid var(--panel-border)',
              background: 'rgba(0,0,0,0.08)',
              color: 'var(--text-main)',
              fontSize: '0.88rem'
            }}
          />
        </div>

        <select
          value={entidade}
          onChange={(e) => { setEntidade(e.target.value); setPage(1); }}
          style={{ padding: '9px 10px', borderRadius: '8px', border: '1px solid var(--panel-border)', background: 'rgba(0,0,0,0.08)', color: 'var(--text-main)', fontSize: '0.88rem' }}
        >
          {ENTIDADES.map(e => <option key={e} value={e}>{e === 'TODAS' ? 'Todas Entidades' : e}</option>)}
        </select>

        <select
          value={acao}
          onChange={(e) => { setAcao(e.target.value); setPage(1); }}
          style={{ padding: '9px 10px', borderRadius: '8px', border: '1px solid var(--panel-border)', background: 'rgba(0,0,0,0.08)', color: 'var(--text-main)', fontSize: '0.88rem' }}
        >
          {ACOES.map(a => <option key={a} value={a}>{a === 'TODAS' ? 'Todas Ações' : a}</option>)}
        </select>

        <input
          type="date"
          value={dataInicio}
          onChange={(e) => { setDataInicio(e.target.value); setPage(1); }}
          title="Data inicial"
          style={{ padding: '9px 10px', borderRadius: '8px', border: '1px solid var(--panel-border)', background: 'rgba(0,0,0,0.08)', color: 'var(--text-main)', fontSize: '0.88rem' }}
        />

        <input
          type="date"
          value={dataFim}
          onChange={(e) => { setDataFim(e.target.value); setPage(1); }}
          title="Data final"
          style={{ padding: '9px 10px', borderRadius: '8px', border: '1px solid var(--panel-border)', background: 'rgba(0,0,0,0.08)', color: 'var(--text-main)', fontSize: '0.88rem' }}
        />
      </div>

      {/* Tabela */}
      <div style={{ overflowX: 'auto' }}>
        <table className="data-table" style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr>
              <th>Data/Hora</th>
              <th>Usuário</th>
              <th>Ação</th>
              <th>Módulo</th>
              <th>Resumo</th>
              <th>IP</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan="6" style={{ textAlign: 'center', padding: '24px', color: 'var(--text-muted)' }}>Carregando trilha de auditoria...</td></tr>
            ) : logs.length === 0 ? (
              <tr><td colSpan="6" style={{ textAlign: 'center', padding: '24px', color: 'var(--text-muted)' }}>Nenhum evento encontrado para os filtros selecionados.</td></tr>
            ) : logs.map((l) => (
              <tr key={l.id}>
                <td style={{ whiteSpace: 'nowrap', fontSize: '0.84rem' }}>
                  {new Date(l.criado_em).toLocaleString('pt-BR')}
                </td>
                <td style={{ fontSize: '0.86rem' }}>
                  <div style={{ fontWeight: 600 }}>{l.usuario_nome}</div>
                  {l.usuario_email && <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>{l.usuario_email}</div>}
                </td>
                <td>
                  <span style={{
                    display: 'inline-block',
                    padding: '3px 8px',
                    borderRadius: '999px',
                    fontSize: '0.74rem',
                    fontWeight: 700,
                    color: '#fff',
                    background: ACTION_COLORS[l.acao] || '#64748b'
                  }}>
                    {l.acao}
                  </span>
                </td>
                <td style={{ fontSize: '0.84rem', fontWeight: 600 }}>
                  {l.entidade}{l.entidade_id ? ` #${l.entidade_id}` : ''}
                </td>
                <td style={{ fontSize: '0.86rem', maxWidth: '420px' }}>
                  {l.resumo}
                </td>
                <td style={{ fontSize: '0.8rem', color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
                  {l.ip || '-'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Paginação */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingTop: '8px', borderTop: '1px solid var(--panel-border)' }}>
        <span style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>
          Página {pagination.page} de {pagination.totalPages} ({pagination.total} eventos)
        </span>
        <div style={{ display: 'flex', gap: '8px' }}>
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => setPage(p => Math.max(1, p - 1))}
            style={{
              padding: '6px 12px',
              borderRadius: '6px',
              border: '1px solid var(--panel-border)',
              background: 'transparent',
              color: 'var(--text-main)',
              cursor: page <= 1 ? 'not-allowed' : 'pointer',
              opacity: page <= 1 ? 0.5 : 1,
              display: 'inline-flex',
              alignItems: 'center',
              gap: '4px'
            }}
          >
            <ChevronLeft size={15} /> Anterior
          </button>
          <button
            type="button"
            disabled={page >= pagination.totalPages}
            onClick={() => setPage(p => Math.min(pagination.totalPages, p + 1))}
            style={{
              padding: '6px 12px',
              borderRadius: '6px',
              border: '1px solid var(--panel-border)',
              background: 'transparent',
              color: 'var(--text-main)',
              cursor: page >= pagination.totalPages ? 'not-allowed' : 'pointer',
              opacity: page >= pagination.totalPages ? 0.5 : 1,
              display: 'inline-flex',
              alignItems: 'center',
              gap: '4px'
            }}
          >
            Próxima <ChevronRight size={15} />
          </button>
        </div>
      </div>
    </div>
  );
};

export default AuditoriaLogs;
