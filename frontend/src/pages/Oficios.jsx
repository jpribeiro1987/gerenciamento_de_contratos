import React, { useState, useEffect, useCallback, useRef } from 'react';
import axios from 'axios';
import {
  Plus, Search, FileSpreadsheet, Copy, Eye, Edit, Ban, Lock,
  Paperclip, Download, Trash2, CheckCircle2, X, ShieldAlert, Send, FileText
} from 'lucide-react';
import PaginationBar from '../components/PaginationBar';
import { notify, confirmAction, downloadAuthBlob } from '../utils/notify';

const STATUS_BADGES = {
  RESERVADO: {
    label: 'RESERVADO',
    bg: 'rgba(245, 158, 11, 0.16)',
    color: '#d97706',
    border: '1px solid rgba(245, 158, 11, 0.35)'
  },
  EMITIDO: {
    label: 'EMITIDO',
    bg: 'rgba(16, 185, 129, 0.16)',
    color: '#059669',
    border: '1px solid rgba(16, 185, 129, 0.35)'
  },
  CANCELADO: {
    label: 'CANCELADO',
    bg: 'rgba(239, 68, 68, 0.14)',
    color: '#dc2626',
    border: '1px solid rgba(239, 68, 68, 0.35)'
  }
};

function todayIsoDate() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function toInputDate(value) {
  if (!value) return '';
  const dt = new Date(value);
  if (Number.isNaN(dt.getTime())) return '';
  return dt.toISOString().slice(0, 10);
}

function fmtDateBr(value) {
  if (!value) return '-';
  const dt = new Date(value);
  if (Number.isNaN(dt.getTime())) return '-';
  return dt.toLocaleDateString('pt-BR', { timeZone: 'UTC' });
}

function fmtBytes(bytes) {
  const b = Number(bytes || 0);
  if (!b) return '';
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
  return `${(b / (1024 * 1024)).toFixed(2)} MB`;
}

const Oficios = ({ user }) => {
  const currentYear = new Date().getFullYear();
  const userRole = user?.perfil || 'LEITURA';
  const isLeitura = userRole === 'LEITURA';
  const canGenerateAnon = Boolean(user?.podeGerarOficioAnonimizado);
  const userSetoresList = Array.isArray(user?.setores) ? user.setores : [];

  // Filtros
  const [ano, setAno] = useState(String(currentYear));
  const [statusFilter, setStatusFilter] = useState('TODOS');
  const [setorFilter, setSetorFilter] = useState('TODOS');
  const [tipoSigilo, setTipoSigilo] = useState('TODOS');
  const [somenteMeus, setSomenteMeus] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);

  // Dados
  const [setores, setSetores] = useState([]);
  const [resumo, setResumo] = useState({
    ano: currentYear,
    total: 0,
    reservados: 0,
    emitidos: 0,
    cancelados: 0,
    anonimizados: 0,
    proximoNumeroPrevisto: `OF-001/${currentYear}`
  });
  const [items, setItems] = useState([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);

  // Modais
  const [showReserveModal, setShowReserveModal] = useState(false);
  const [reserveSaving, setReserveSaving] = useState(false);
  const [reserveForm, setReserveForm] = useState({
    setorId: '',
    destinatario: '',
    descricao: '',
    dataEmissao: todayIsoDate(),
    observacoes: '',
    anonimizado: false
  });

  const [postReserveOficio, setPostReserveOficio] = useState(null);
  const [detailOficio, setDetailOficio] = useState(null);
  const [editOficio, setEditOficio] = useState(null);
  const [editSaving, setEditSaving] = useState(false);
  const [editForm, setEditForm] = useState({
    setorId: '',
    destinatario: '',
    descricao: '',
    observacoes: '',
    dataEmissao: '',
    dataEnvio: '',
    protocoloExterno: '',
    status: 'RESERVADO',
    anonimizado: false
  });

  const [cancelTarget, setCancelTarget] = useState(null);
  const [cancelMotivo, setCancelMotivo] = useState('');
  const [cancelSaving, setCancelSaving] = useState(false);

  // Upload rápido de anexo
  const [uploadingId, setUploadingId] = useState(null);
  const quickFileInputRef = useRef(null);
  const quickUploadTargetRef = useRef(null);

  const availableSetoresForCreation = userRole === 'GESTOR' ? userSetoresList : setores;

  // Debounce busca
  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedSearch(searchTerm.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [searchTerm]);

  useEffect(() => {
    axios.get('/api/setores')
      .then((res) => setSetores(Array.isArray(res.data) ? res.data : []))
      .catch(() => {});
  }, []);

  const fetchResumo = useCallback(async () => {
    try {
      const targetYear = ano !== 'TODOS' ? ano : String(currentYear);
      const res = await axios.get('/api/oficios/resumo', { params: { ano: targetYear } });
      setResumo(res.data);
    } catch (err) {
      console.error('Erro ao buscar resumo de ofícios:', err);
    }
  }, [ano, currentYear]);

  const fetchOficios = useCallback(async () => {
    setLoading(true);
    try {
      const params = {
        page: pageSize === 'ALL' ? 1 : page,
        limit: pageSize === 'ALL' ? 'ALL' : pageSize
      };
      if (ano !== 'TODOS') params.ano = ano;
      if (statusFilter !== 'TODOS') params.status = statusFilter;
      if (setorFilter !== 'TODOS') params.setorId = setorFilter;
      if (tipoSigilo !== 'TODOS') params.tipoSigilo = tipoSigilo;
      if (somenteMeus) params.somenteMeus = 'true';
      if (debouncedSearch) params.q = debouncedSearch;

      const res = await axios.get('/api/oficios', { params });
      setItems(Array.isArray(res.data?.items) ? res.data.items : []);
      setTotal(Number(res.data?.total || 0));
    } catch (err) {
      notify.error(err.response?.data?.error || 'Erro ao carregar ofícios.');
    } finally {
      setLoading(false);
    }
  }, [ano, statusFilter, setorFilter, tipoSigilo, somenteMeus, debouncedSearch, page, pageSize]);

  useEffect(() => {
    fetchResumo();
  }, [fetchResumo]);

  useEffect(() => {
    fetchOficios();
  }, [fetchOficios]);

  const refreshAll = async () => {
    await Promise.all([fetchOficios(), fetchResumo()]);
  };

  const handleCopyNumero = async (numeroFormatado) => {
    try {
      await navigator.clipboard.writeText(numeroFormatado);
      notify.success(`Número ${numeroFormatado} copiado!`);
    } catch {
      notify.info(`Número: ${numeroFormatado}`);
    }
  };

  const openReserveModal = () => {
    const list = availableSetoresForCreation;
    const defaultSetorId = list.length === 1 ? String(list[0].id) : '';
    setReserveForm({
      setorId: defaultSetorId,
      destinatario: '',
      descricao: '',
      dataEmissao: todayIsoDate(),
      observacoes: '',
      anonimizado: false
    });
    setShowReserveModal(true);
  };

  const handleReserveSubmit = async (e) => {
    e.preventDefault();
    if (!reserveForm.setorId) {
      notify.warning('Selecione o setor solicitante.');
      return;
    }
    if (reserveForm.destinatario.trim().length < 2) {
      notify.warning('Informe o destinatário (para onde será o ofício).');
      return;
    }
    if (reserveForm.descricao.trim().length < 5) {
      notify.warning('Informe uma breve descrição com pelo menos 5 caracteres.');
      return;
    }

    setReserveSaving(true);
    try {
      const payload = {
        setorId: parseInt(reserveForm.setorId, 10),
        destinatario: reserveForm.destinatario.trim(),
        descricao: reserveForm.descricao.trim(),
        dataEmissao: reserveForm.dataEmissao || todayIsoDate(),
        observacoes: reserveForm.observacoes.trim() || null,
        anonimizado: canGenerateAnon ? Boolean(reserveForm.anonimizado) : false
      };
      const res = await axios.post('/api/oficios', payload);
      setShowReserveModal(false);
      setPostReserveOficio(res.data);
      notify.success(`Numeração ${res.data.numeroFormatado} reservada com sucesso!`);
      await refreshAll();
    } catch (err) {
      notify.error(err.response?.data?.error || 'Erro ao reservar numeração.');
    } finally {
      setReserveSaving(false);
    }
  };

  const openEditModal = (item, presetEmitido = false) => {
    setEditOficio(item);
    setEditForm({
      setorId: item.setorId ? String(item.setorId) : '',
      destinatario: item.destinatario || '',
      descricao: item.descricao || '',
      observacoes: item.observacoes || '',
      dataEmissao: toInputDate(item.dataEmissao),
      dataEnvio: toInputDate(item.dataEnvio) || (presetEmitido ? todayIsoDate() : ''),
      protocoloExterno: item.protocoloExterno || '',
      status: presetEmitido ? 'EMITIDO' : item.status,
      anonimizado: Boolean(item.anonimizado)
    });
  };

  const handleEditSubmit = async (e) => {
    e.preventDefault();
    if (!editOficio) return;
    if (editForm.destinatario.trim().length < 2) {
      notify.warning('Destinatário deve ter pelo menos 2 caracteres.');
      return;
    }
    if (editForm.descricao.trim().length < 5) {
      notify.warning('Descrição deve ter pelo menos 5 caracteres.');
      return;
    }

    setEditSaving(true);
    try {
      const payload = {
        setorId: editForm.setorId ? parseInt(editForm.setorId, 10) : editOficio.setorId,
        destinatario: editForm.destinatario.trim(),
        descricao: editForm.descricao.trim(),
        observacoes: editForm.observacoes.trim() || null,
        dataEmissao: editForm.dataEmissao || undefined,
        dataEnvio: editForm.dataEnvio || null,
        protocoloExterno: editForm.protocoloExterno.trim() || null,
        status: editForm.status
      };
      if (canGenerateAnon && editOficio.criadoPorId === user?.id) {
        payload.anonimizado = Boolean(editForm.anonimizado);
      }

      const res = await axios.put(`/api/oficios/${editOficio.id}`, payload);
      notify.success(`Ofício ${res.data.numeroFormatado} atualizado com sucesso!`);
      setEditOficio(null);
      if (detailOficio?.id === res.data.id) setDetailOficio(res.data);
      await refreshAll();
    } catch (err) {
      notify.error(err.response?.data?.error || 'Erro ao atualizar ofício.');
    } finally {
      setEditSaving(false);
    }
  };

  const handleCancelSubmit = async (e) => {
    e.preventDefault();
    if (!cancelTarget) return;
    if (cancelMotivo.trim().length < 5) {
      notify.warning('Informe uma justificativa com pelo menos 5 caracteres.');
      return;
    }

    setCancelSaving(true);
    try {
      const res = await axios.patch(`/api/oficios/${cancelTarget.id}/cancelar`, {
        motivoCancelamento: cancelMotivo.trim()
      });
      notify.success(`Ofício ${res.data.numeroFormatado} cancelado.`);
      setCancelTarget(null);
      setCancelMotivo('');
      if (detailOficio?.id === res.data.id) setDetailOficio(res.data);
      await refreshAll();
    } catch (err) {
      notify.error(err.response?.data?.error || 'Erro ao cancelar ofício.');
    } finally {
      setCancelSaving(false);
    }
  };

  const triggerUploadForOficio = (oficioObj) => {
    quickUploadTargetRef.current = oficioObj;
    if (quickFileInputRef.current) {
      quickFileInputRef.current.value = '';
      quickFileInputRef.current.click();
    }
  };

  const handleQuickFileChange = async (e) => {
    const file = e.target.files?.[0];
    const target = quickUploadTargetRef.current;
    if (!file || !target) return;

    const formData = new FormData();
    formData.append('arquivo', file);

    setUploadingId(target.id);
    try {
      const res = await axios.post(`/api/oficios/${target.id}/anexo`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' }
      });
      notify.success(`Anexo enviado para ${res.data.numeroFormatado}!`);
      if (detailOficio?.id === res.data.id) setDetailOficio(res.data);
      if (editOficio?.id === res.data.id) setEditOficio(res.data);
      if (postReserveOficio?.id === res.data.id) setPostReserveOficio(null);
      await refreshAll();
    } catch (err) {
      notify.error(err.response?.data?.error || 'Erro ao enviar anexo.');
    } finally {
      setUploadingId(null);
      quickUploadTargetRef.current = null;
    }
  };

  const handleDownloadAnexo = async (item) => {
    try {
      await downloadAuthBlob(
        `/api/oficios/${item.id}/anexo`,
        item.anexoNome || `${item.numeroFormatado.replace(/[^a-zA-Z0-9_-]/g, '_')}.pdf`
      );
    } catch (err) {
      notify.error(err.response?.data?.error || 'Erro ao baixar anexo do ofício.');
    }
  };

  const handleDeleteAnexo = async (item) => {
    const ok = await confirmAction({
      title: 'Remover anexo',
      message: `Deseja remover o anexo do ofício ${item.numeroFormatado}? A numeração do ofício não será afetada.`,
      confirmText: 'Remover anexo',
      danger: true
    });
    if (!ok) return;
    try {
      const res = await axios.delete(`/api/oficios/${item.id}/anexo`);
      notify.success('Anexo removido com sucesso.');
      if (detailOficio?.id === res.data.id) setDetailOficio(res.data);
      if (editOficio?.id === res.data.id) setEditOficio(res.data);
      await refreshAll();
    } catch (err) {
      notify.error(err.response?.data?.error || 'Erro ao remover anexo.');
    }
  };

  const handleExportExcel = async () => {
    try {
      const params = new URLSearchParams();
      if (ano !== 'TODOS') params.set('ano', ano);
      if (statusFilter !== 'TODOS') params.set('status', statusFilter);
      if (setorFilter !== 'TODOS') params.set('setorId', setorFilter);
      if (tipoSigilo !== 'TODOS') params.set('tipoSigilo', tipoSigilo);
      if (somenteMeus) params.set('somenteMeus', 'true');
      if (debouncedSearch) params.set('q', debouncedSearch);

      await downloadAuthBlob(
        `/api/export/oficios?${params.toString()}`,
        `relatorio_oficios_${new Date().toISOString().slice(0, 10)}.xlsx`
      );
      notify.success('Planilha Excel de ofícios exportada com sucesso!');
    } catch (err) {
      notify.error(err.response?.data?.error || 'Erro ao exportar ofícios para Excel.');
    }
  };

  const yearOptions = [currentYear + 1, currentYear, currentYear - 1, currentYear - 2, currentYear - 3];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
      <input
        ref={quickFileInputRef}
        type="file"
        accept=".pdf,.doc,.docx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
        style={{ display: 'none' }}
        onChange={handleQuickFileChange}
      />

      <header className="flex-between" style={{ flexWrap: 'wrap', gap: '16px' }}>
        <div>
          <h1 style={{ fontSize: '1.8rem', fontWeight: 600, margin: 0 }}>Numeração de Ofícios</h1>
          <p style={{ color: 'var(--text-muted)', marginTop: '8px', marginBottom: 0 }}>
            Controle centralizado, sequencial e auditável de ofícios corporativos com suporte a anonimização.
          </p>
        </div>

        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={handleExportExcel}
            style={{
              background: '#10b981',
              color: '#fff',
              border: 'none',
              padding: '10px 16px',
              borderRadius: '8px',
              fontWeight: 600,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '8px'
            }}
          >
            <FileSpreadsheet size={18} /> Exportar Excel (.xlsx)
          </button>

          {!isLeitura && (
            <button
              type="button"
              onClick={openReserveModal}
              style={{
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
              }}
            >
              <Plus size={18} /> Reservar Numeração
            </button>
          )}
        </div>
      </header>

      {/* Cards de KPI */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(185px, 1fr))', gap: '16px' }}>
        <div
          className="glass-card metric-card"
          style={{
            border: '1px solid var(--primary)',
            background: 'linear-gradient(135deg, rgba(79,70,229,0.16), rgba(79,70,229,0.04))',
            padding: '18px 20px'
          }}
        >
          <span className="metric-title" style={{ color: 'var(--primary)', fontWeight: 600 }}>
            Próximo Número Previsto
          </span>
          <div style={{ fontSize: '1.55rem', fontWeight: 700, color: 'var(--primary)', letterSpacing: '0.02em' }}>
            {resumo.proximoNumeroPrevisto}
          </div>
          <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
            Ano base: {resumo.ano}
          </span>
        </div>

        <div className="glass-card metric-card" style={{ padding: '18px 20px' }}>
          <span className="metric-title">Total no Ano ({resumo.ano})</span>
          <div className="metric-value">{resumo.total}</div>
          <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
            {resumo.anonimizados > 0 ? `${resumo.anonimizados} anonimizado(s)` : 'Sequência unificada'}
          </span>
        </div>

        <div className="glass-card metric-card" style={{ padding: '18px 20px' }}>
          <span className="metric-title">Reservados</span>
          <div className="metric-value warning">{resumo.reservados}</div>
          <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>Aguardando emissão/envio</span>
        </div>

        <div className="glass-card metric-card" style={{ padding: '18px 20px' }}>
          <span className="metric-title">Emitidos</span>
          <div className="metric-value" style={{ color: 'var(--success)' }}>{resumo.emitidos}</div>
          <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>Concluídos / enviados</span>
        </div>

        <div className="glass-card metric-card" style={{ padding: '18px 20px' }}>
          <span className="metric-title">Cancelados</span>
          <div className="metric-value danger">{resumo.cancelados}</div>
          <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>Preservados na sequência</span>
        </div>
      </div>

      {/* Barra de Filtros */}
      <section className="glass-card" style={{ display: 'flex', flexDirection: 'column', gap: '14px', padding: '18px 20px' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '12px', alignItems: 'center' }}>
          <div style={{ position: 'relative', flex: '2 1 240px' }}>
            <Search size={16} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
            <input
              type="text"
              placeholder="Buscar por número, destinatário, descrição ou protocolo..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              style={{ ...inputStyle, paddingLeft: '36px', width: '100%' }}
            />
          </div>

          <select
            value={ano}
            onChange={(e) => { setAno(e.target.value); setPage(1); }}
            style={{ ...inputStyle, minWidth: '115px' }}
            title="Ano de referência"
          >
            <option value="TODOS">Todos os anos</option>
            {yearOptions.map(y => (
              <option key={y} value={String(y)}>{y}</option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }}
            style={{ ...inputStyle, minWidth: '145px' }}
            title="Status"
          >
            <option value="TODOS">Todos os status</option>
            <option value="RESERVADO">Reservado</option>
            <option value="EMITIDO">Emitido</option>
            <option value="CANCELADO">Cancelado</option>
          </select>

          <select
            value={setorFilter}
            onChange={(e) => { setSetorFilter(e.target.value); setPage(1); }}
            style={{ ...inputStyle, minWidth: '165px' }}
            title="Setor"
          >
            <option value="TODOS">Todos os setores</option>
            {setores.map(s => (
              <option key={s.id} value={String(s.id)}>{s.nome}</option>
            ))}
          </select>

          <select
            value={tipoSigilo}
            onChange={(e) => { setTipoSigilo(e.target.value); setPage(1); }}
            style={{ ...inputStyle, minWidth: '145px' }}
            title="Tipo de sigilo"
          >
            <option value="TODOS">Todos os tipos</option>
            <option value="COMUNS">Comuns</option>
            <option value="ANONIMIZADOS">Anonimizados</option>
          </select>

          <label style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '8px',
            fontSize: '0.88rem',
            cursor: 'pointer',
            padding: '8px 12px',
            borderRadius: '8px',
            border: '1px solid var(--panel-border)',
            background: somenteMeus ? 'rgba(79,70,229,0.14)' : 'transparent',
            whiteSpace: 'nowrap'
          }}>
            <input
              type="checkbox"
              checked={somenteMeus}
              onChange={(e) => { setSomenteMeus(e.target.checked); setPage(1); }}
            />
            Meus ofícios
          </label>
        </div>
      </section>

      {/* Tabela */}
      <section className="glass-card" style={{ padding: 0, overflow: 'hidden' }}>
        {loading ? (
          <div style={{ padding: '40px', textAlign: 'center', color: 'var(--text-muted)' }}>
            Carregando numeração de ofícios...
          </div>
        ) : items.length === 0 ? (
          <div style={{ padding: '44px 24px', textAlign: 'center', color: 'var(--text-muted)' }}>
            Nenhum ofício encontrado com os filtros selecionados.
          </div>
        ) : (
          <div className="table-container">
            <table>
              <thead>
                <tr>
                  <th>Número</th>
                  <th>Data</th>
                  <th>Setor</th>
                  <th>Destinatário</th>
                  <th>Descrição</th>
                  <th>Status</th>
                  <th>Emissor</th>
                  <th>Anexo</th>
                  <th style={{ textAlign: 'right' }}>Ações</th>
                </tr>
              </thead>
              <tbody>
                {items.map((item) => {
                  const st = STATUS_BADGES[item.status] || STATUS_BADGES.RESERVADO;
                  const isOwnSecret = item.anonimizado && !item.conteudoRestrito && item.criadoPorId === user?.id;
                  const isAuditSecret = item.anonimizado && !item.conteudoRestrito && item.criadoPorId !== user?.id;

                  return (
                    <tr key={item.id} style={{ opacity: item.status === 'CANCELADO' ? 0.72 : 1 }}>
                      <td style={{ whiteSpace: 'nowrap' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                          <strong style={{ color: 'var(--primary)', fontSize: '0.95rem' }}>{item.numeroFormatado}</strong>
                          <button
                            type="button"
                            onClick={() => handleCopyNumero(item.numeroFormatado)}
                            title="Copiar número"
                            style={iconBtnStyle}
                          >
                            <Copy size={14} />
                          </button>
                        </div>
                        {item.conteudoRestrito && (
                          <span style={anonBadgeStyle}>
                            <Lock size={11} /> Anonimizado
                          </span>
                        )}
                        {isOwnSecret && (
                          <span style={ownSecretBadgeStyle} title="Conteúdo oculto para os demais usuários">
                            <Lock size={11} /> Sigiloso (visível apenas para você)
                          </span>
                        )}
                        {isAuditSecret && (
                          <span style={ownSecretBadgeStyle} title="Você possui permissão de auditoria para ofícios sigilosos">
                            <Lock size={11} /> Sigiloso (acesso autorizado)
                          </span>
                        )}
                      </td>

                      <td style={{ whiteSpace: 'nowrap', fontSize: '0.88rem' }}>{fmtDateBr(item.dataEmissao)}</td>

                      <td style={{ fontSize: '0.88rem', color: item.setor?.id ? 'var(--text-main)' : 'var(--text-muted)' }}>
                        {item.setor?.nome || '-'}
                      </td>

                      <td style={{
                        fontWeight: item.conteudoRestrito ? 500 : 600,
                        fontStyle: item.conteudoRestrito ? 'italic' : 'normal',
                        color: item.conteudoRestrito ? 'var(--text-muted)' : 'var(--text-main)',
                        maxWidth: '210px'
                      }}>
                        <div style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={item.destinatario}>
                          {item.destinatario}
                        </div>
                      </td>

                      <td style={{
                        fontSize: '0.88rem',
                        fontStyle: item.conteudoRestrito ? 'italic' : 'normal',
                        color: 'var(--text-muted)',
                        maxWidth: '250px'
                      }}>
                        <div style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={item.descricao}>
                          {item.descricao}
                        </div>
                      </td>

                      <td>
                        <span
                          className="badge"
                          style={{
                            background: st.bg,
                            color: st.color,
                            border: st.border,
                            fontWeight: 700,
                            fontSize: '0.74rem',
                            padding: '4px 8px'
                          }}
                        >
                          {st.label}
                        </span>
                      </td>

                      <td style={{ fontSize: '0.86rem', color: item.conteudoRestrito ? 'var(--text-muted)' : 'var(--text-main)' }}>
                        {item.criadoPor?.nome || '-'}
                      </td>

                      <td>
                        {item.conteudoRestrito ? (
                          <span style={{ color: 'var(--text-muted)', fontSize: '0.8rem' }}>—</span>
                        ) : item.temAnexo ? (
                          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                            <button
                              type="button"
                              onClick={() => handleDownloadAnexo(item)}
                              title={`Baixar anexo: ${item.anexoNome || 'arquivo'}`}
                              style={{ ...iconBtnStyle, color: '#2563eb' }}
                            >
                              <Download size={16} />
                            </button>
                            {item.podeEditar && (
                              <button
                                type="button"
                                onClick={() => handleDeleteAnexo(item)}
                                title="Remover anexo"
                                style={{ ...iconBtnStyle, color: 'var(--danger)' }}
                              >
                                <Trash2 size={14} />
                              </button>
                            )}
                          </div>
                        ) : item.podeEditar ? (
                          <button
                            type="button"
                            disabled={uploadingId === item.id}
                            onClick={() => triggerUploadForOficio(item)}
                            title="Anexar arquivo (PDF/DOC/DOCX)"
                            style={{
                              ...iconBtnStyle,
                              fontSize: '0.78rem',
                              color: 'var(--primary)',
                              padding: '4px 8px',
                              border: '1px dashed var(--panel-border)',
                              borderRadius: '6px'
                            }}
                          >
                            <Paperclip size={13} /> {uploadingId === item.id ? 'Enviando...' : 'Anexar'}
                          </button>
                        ) : (
                          <span style={{ color: 'var(--text-muted)', fontSize: '0.8rem' }}>Sem anexo</span>
                        )}
                      </td>

                      <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                          <button
                            type="button"
                            onClick={() => setDetailOficio(item)}
                            title="Visualizar detalhes"
                            style={{ ...iconBtnStyle, color: 'var(--text-main)' }}
                          >
                            <Eye size={16} />
                          </button>

                          {item.podeEditar && item.status === 'RESERVADO' && (
                            <button
                              type="button"
                              onClick={() => openEditModal(item, true)}
                              title="Marcar como EMITIDO"
                              style={{ ...iconBtnStyle, color: 'var(--success)' }}
                            >
                              <Send size={15} />
                            </button>
                          )}

                          {item.podeEditar && (
                            <button
                              type="button"
                              onClick={() => openEditModal(item, false)}
                              title="Editar ofício"
                              style={{ ...iconBtnStyle, color: 'var(--primary)' }}
                            >
                              <Edit size={16} />
                            </button>
                          )}

                          {item.podeCancelar && (
                            <button
                              type="button"
                              onClick={() => { setCancelTarget(item); setCancelMotivo(''); }}
                              title="Cancelar numeração"
                              style={{ ...iconBtnStyle, color: 'var(--danger)' }}
                            >
                              <Ban size={16} />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        <PaginationBar
          total={total}
          page={page}
          pageSize={pageSize}
          onPageChange={setPage}
          onPageSizeChange={(sz) => { setPageSize(sz); setPage(1); }}
        />
      </section>

      {/* Modal: Reservar Numeração */}
      {showReserveModal && (
        <div style={modalBackdropStyle}>
          <div className="glass-card" style={{ ...modalCardStyle, maxWidth: '580px' }}>
            <div className="flex-between" style={{ marginBottom: '16px' }}>
              <div>
                <h2 style={{ margin: 0, fontSize: '1.25rem' }}>Reservar Numeração de Ofício</h2>
                <p style={{ margin: '4px 0 0', fontSize: '0.84rem', color: 'var(--text-muted)' }}>
                  Próximo número previsto: <strong style={{ color: 'var(--primary)' }}>{resumo.proximoNumeroPrevisto}</strong>
                </p>
              </div>
              <button type="button" onClick={() => setShowReserveModal(false)} style={iconBtnStyle}><X size={20} /></button>
            </div>

            <form onSubmit={handleReserveSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <div className="grid-2-col" style={{ gap: '12px' }}>
                <div style={fieldGroupStyle}>
                  <label style={labelStyle}>Setor Solicitante *</label>
                  <select
                    value={reserveForm.setorId}
                    onChange={(e) => setReserveForm(prev => ({ ...prev, setorId: e.target.value }))}
                    style={inputStyle}
                    required
                  >
                    <option value="">Selecione um setor...</option>
                    {availableSetoresForCreation.map(s => (
                      <option key={s.id} value={String(s.id)}>{s.nome}</option>
                    ))}
                  </select>
                </div>

                <div style={fieldGroupStyle}>
                  <label style={labelStyle}>Data de Emissão *</label>
                  <input
                    type="date"
                    value={reserveForm.dataEmissao}
                    onChange={(e) => setReserveForm(prev => ({ ...prev, dataEmissao: e.target.value }))}
                    style={inputStyle}
                    required
                  />
                </div>
              </div>

              <div style={fieldGroupStyle}>
                <label style={labelStyle}>Para onde será o ofício (Destinatário) *</label>
                <input
                  type="text"
                  placeholder="Ex.: Secretaria Municipal de Saúde / Prefeitura / Fornecedor XYZ"
                  value={reserveForm.destinatario}
                  onChange={(e) => setReserveForm(prev => ({ ...prev, destinatario: e.target.value }))}
                  style={inputStyle}
                  maxLength={200}
                  required
                />
              </div>

              <div style={fieldGroupStyle}>
                <div className="flex-between">
                  <label style={labelStyle}>Breve Descrição / Assunto *</label>
                  <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                    {reserveForm.descricao.length}/500
                  </span>
                </div>
                <textarea
                  rows={3}
                  placeholder="Descreva resumidamente o assunto ou finalidade do ofício..."
                  value={reserveForm.descricao}
                  onChange={(e) => setReserveForm(prev => ({ ...prev, descricao: e.target.value }))}
                  style={{ ...inputStyle, resize: 'vertical' }}
                  maxLength={500}
                  required
                />
              </div>

              <div style={fieldGroupStyle}>
                <label style={labelStyle}>Observações (opcional)</label>
                <textarea
                  rows={2}
                  placeholder="Anotações internas ou referências complementares..."
                  value={reserveForm.observacoes}
                  onChange={(e) => setReserveForm(prev => ({ ...prev, observacoes: e.target.value }))}
                  style={{ ...inputStyle, resize: 'vertical' }}
                  maxLength={1000}
                />
              </div>

              {canGenerateAnon && (
                <div style={{
                  padding: '12px 14px',
                  borderRadius: '10px',
                  border: reserveForm.anonimizado ? '1px solid var(--primary)' : '1px solid var(--panel-border)',
                  background: reserveForm.anonimizado ? 'rgba(79,70,229,0.12)' : 'rgba(0,0,0,0.08)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '6px'
                }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '10px', cursor: 'pointer', fontWeight: 600, fontSize: '0.92rem' }}>
                    <input
                      type="checkbox"
                      checked={reserveForm.anonimizado}
                      onChange={(e) => setReserveForm(prev => ({ ...prev, anonimizado: e.target.checked }))}
                      style={{ width: '17px', height: '17px' }}
                    />
                    <Lock size={15} color="var(--primary)" />
                    Gerar como Ofício Anonimizado (Sigiloso)
                  </label>
                  <p style={{ margin: 0, fontSize: '0.8rem', color: 'var(--text-muted)', lineHeight: 1.4 }}>
                    A numeração será reservada normalmente na sequência, mas destinatário, descrição, emissor e anexo ficarão ocultos para os demais usuários.
                  </p>
                </div>
              )}

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '8px' }}>
                <button
                  type="button"
                  onClick={() => setShowReserveModal(false)}
                  style={secondaryBtnStyle}
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={reserveSaving}
                  style={primaryBtnStyle}
                >
                  {reserveSaving ? 'Reservando...' : 'Confirmar Reserva'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Pós-Reserva */}
      {postReserveOficio && (
        <div style={modalBackdropStyle}>
          <div className="glass-card" style={{ ...modalCardStyle, maxWidth: '460px', textAlign: 'center' }}>
            <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '12px' }}>
              <CheckCircle2 size={46} color="var(--success)" />
            </div>
            <h2 style={{ margin: '0 0 8px', fontSize: '1.3rem' }}>Numeração Reservada!</h2>
            <p style={{ margin: '0 0 16px', color: 'var(--text-muted)', fontSize: '0.9rem' }}>
              Utilize o número oficial abaixo no cabeçalho do seu documento:
            </p>

            <div style={{
              fontSize: '2rem',
              fontWeight: 800,
              color: 'var(--primary)',
              background: 'rgba(79,70,229,0.1)',
              border: '1px solid rgba(79,70,229,0.35)',
              borderRadius: '12px',
              padding: '16px',
              marginBottom: '18px',
              letterSpacing: '0.03em'
            }}>
              {postReserveOficio.numeroFormatado}
            </div>

            {postReserveOficio.anonimizado && (
              <div style={{
                marginBottom: '16px',
                fontSize: '0.82rem',
                color: 'var(--primary)',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px'
              }}>
                <Lock size={14} /> Registrado em modo Anonimizado (Sigiloso)
              </div>
            )}

            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <button
                type="button"
                onClick={() => handleCopyNumero(postReserveOficio.numeroFormatado)}
                style={{ ...primaryBtnStyle, justifyContent: 'center', width: '100%' }}
              >
                <Copy size={17} /> Copiar Número
              </button>
              <button
                type="button"
                onClick={() => triggerUploadForOficio(postReserveOficio)}
                style={{ ...secondaryBtnStyle, justifyContent: 'center', width: '100%' }}
              >
                <Paperclip size={17} /> Anexar Arquivo Agora (PDF/DOCX)
              </button>
              <button
                type="button"
                onClick={() => setPostReserveOficio(null)}
                style={{ background: 'transparent', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', padding: '8px' }}
              >
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Detalhes */}
      {detailOficio && (
        <div style={modalBackdropStyle}>
          <div className="glass-card" style={{ ...modalCardStyle, maxWidth: '600px' }}>
            <div className="flex-between" style={{ marginBottom: '16px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                <FileText size={22} color="var(--primary)" />
                <h2 style={{ margin: 0, fontSize: '1.25rem' }}>{detailOficio.numeroFormatado}</h2>
                <button
                  type="button"
                  onClick={() => handleCopyNumero(detailOficio.numeroFormatado)}
                  style={iconBtnStyle}
                  title="Copiar número"
                >
                  <Copy size={15} />
                </button>
              </div>
              <button type="button" onClick={() => setDetailOficio(null)} style={iconBtnStyle}><X size={20} /></button>
            </div>

            {detailOficio.conteudoRestrito && (
              <div style={{
                padding: '12px 14px',
                borderRadius: '8px',
                background: 'rgba(124, 58, 237, 0.12)',
                border: '1px solid rgba(124, 58, 237, 0.3)',
                marginBottom: '16px',
                display: 'flex',
                alignItems: 'center',
                gap: '10px',
                fontSize: '0.88rem'
              }}>
                <Lock size={18} color="#7c3aed" />
                <span>Este é um ofício anonimizado (sigiloso). O conteúdo, emissor e anexos são visíveis apenas ao emissor original ou usuários autorizados.</span>
              </div>
            )}

            <div className="grid-2-col" style={{ gap: '14px', fontSize: '0.9rem' }}>
              <div>
                <div style={detailLabelStyle}>Status</div>
                <div style={{ fontWeight: 700 }}>{detailOficio.status}</div>
              </div>
              <div>
                <div style={detailLabelStyle}>Data de Emissão</div>
                <div>{fmtDateBr(detailOficio.dataEmissao)}</div>
              </div>
              <div>
                <div style={detailLabelStyle}>Setor</div>
                <div>{detailOficio.setor?.nome || '-'}</div>
              </div>
              <div>
                <div style={detailLabelStyle}>Emissor</div>
                <div>{detailOficio.criadoPor?.nome || '-'}</div>
              </div>
              <div style={{ gridColumn: '1 / -1' }}>
                <div style={detailLabelStyle}>Destinatário</div>
                <div style={{ fontWeight: 600 }}>{detailOficio.destinatario}</div>
              </div>
              <div style={{ gridColumn: '1 / -1' }}>
                <div style={detailLabelStyle}>Descrição / Assunto</div>
                <div style={{ whiteSpace: 'pre-wrap', lineHeight: 1.5 }}>{detailOficio.descricao}</div>
              </div>
              {detailOficio.observacoes && (
                <div style={{ gridColumn: '1 / -1' }}>
                  <div style={detailLabelStyle}>Observações</div>
                  <div style={{ whiteSpace: 'pre-wrap', lineHeight: 1.5 }}>{detailOficio.observacoes}</div>
                </div>
              )}
              <div>
                <div style={detailLabelStyle}>Data de Envio</div>
                <div>{fmtDateBr(detailOficio.dataEnvio)}</div>
              </div>
              <div>
                <div style={detailLabelStyle}>Protocolo Externo</div>
                <div>{detailOficio.protocoloExterno || '-'}</div>
              </div>
            </div>

            {!detailOficio.conteudoRestrito && (
              <div style={{
                marginTop: '16px',
                padding: '12px 14px',
                borderRadius: '8px',
                border: '1px solid var(--panel-border)',
                background: 'rgba(0,0,0,0.08)',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: '10px'
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.88rem' }}>
                  <Paperclip size={16} color="var(--primary)" />
                  {detailOficio.temAnexo ? (
                    <span>
                      <strong>{detailOficio.anexoNome}</strong>
                      {detailOficio.anexoTamanho ? ` (${fmtBytes(detailOficio.anexoTamanho)})` : ''}
                    </span>
                  ) : (
                    <span style={{ color: 'var(--text-muted)' }}>Nenhum arquivo anexado</span>
                  )}
                </div>
                <div style={{ display: 'flex', gap: '8px' }}>
                  {detailOficio.temAnexo && (
                    <button type="button" onClick={() => handleDownloadAnexo(detailOficio)} style={secondaryBtnStyle}>
                      <Download size={15} /> Baixar
                    </button>
                  )}
                  {detailOficio.podeEditar && (
                    <button type="button" onClick={() => triggerUploadForOficio(detailOficio)} style={secondaryBtnStyle}>
                      <Paperclip size={15} /> {detailOficio.temAnexo ? 'Substituir' : 'Anexar'}
                    </button>
                  )}
                  {detailOficio.temAnexo && detailOficio.podeEditar && (
                    <button
                      type="button"
                      onClick={() => handleDeleteAnexo(detailOficio)}
                      style={{ ...secondaryBtnStyle, color: 'var(--danger)', borderColor: 'rgba(239,68,68,0.35)' }}
                    >
                      <Trash2 size={15} /> Remover
                    </button>
                  )}
                </div>
              </div>
            )}

            {detailOficio.status === 'CANCELADO' && (
              <div style={{
                marginTop: '16px',
                padding: '12px 14px',
                borderRadius: '8px',
                background: 'rgba(239, 68, 68, 0.1)',
                border: '1px solid rgba(239, 68, 68, 0.3)',
                fontSize: '0.88rem'
              }}>
                <div style={{ fontWeight: 700, color: 'var(--danger)', marginBottom: '4px' }}>
                  Cancelado em {fmtDateBr(detailOficio.canceladoEm)} por {detailOficio.canceladoPor?.nome || '-'}
                </div>
                <div><strong>Motivo:</strong> {detailOficio.motivoCancelamento || '-'}</div>
              </div>
            )}

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '20px' }}>
              {detailOficio.podeEditar && (
                <button
                  type="button"
                  onClick={() => {
                    const target = detailOficio;
                    setDetailOficio(null);
                    openEditModal(target, false);
                  }}
                  style={primaryBtnStyle}
                >
                  <Edit size={16} /> Editar / Emitir
                </button>
              )}
              <button type="button" onClick={() => setDetailOficio(null)} style={secondaryBtnStyle}>
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Editar / Emitir */}
      {editOficio && (
        <div style={modalBackdropStyle}>
          <div className="glass-card" style={{ ...modalCardStyle, maxWidth: '600px' }}>
            <div className="flex-between" style={{ marginBottom: '16px' }}>
              <div>
                <h2 style={{ margin: 0, fontSize: '1.25rem' }}>Editar Ofício {editOficio.numeroFormatado}</h2>
                <p style={{ margin: '4px 0 0', fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                  A numeração oficial é imutável. Atualize os dados ou marque o status como EMITIDO.
                </p>
              </div>
              <button type="button" onClick={() => setEditOficio(null)} style={iconBtnStyle}><X size={20} /></button>
            </div>

            <form onSubmit={handleEditSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <div className="grid-2-col" style={{ gap: '12px' }}>
                <div style={fieldGroupStyle}>
                  <label style={labelStyle}>Status</label>
                  <select
                    value={editForm.status}
                    onChange={(e) => setEditForm(prev => ({ ...prev, status: e.target.value }))}
                    style={inputStyle}
                  >
                    <option value="RESERVADO">RESERVADO</option>
                    <option value="EMITIDO">EMITIDO</option>
                  </select>
                </div>

                <div style={fieldGroupStyle}>
                  <label style={labelStyle}>Setor Solicitante</label>
                  <select
                    value={editForm.setorId}
                    onChange={(e) => setEditForm(prev => ({ ...prev, setorId: e.target.value }))}
                    style={inputStyle}
                    required
                  >
                    {availableSetoresForCreation.map(s => (
                      <option key={s.id} value={String(s.id)}>{s.nome}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div style={fieldGroupStyle}>
                <label style={labelStyle}>Destinatário *</label>
                <input
                  type="text"
                  value={editForm.destinatario}
                  onChange={(e) => setEditForm(prev => ({ ...prev, destinatario: e.target.value }))}
                  style={inputStyle}
                  required
                />
              </div>

              <div style={fieldGroupStyle}>
                <label style={labelStyle}>Descrição / Assunto *</label>
                <textarea
                  rows={3}
                  value={editForm.descricao}
                  onChange={(e) => setEditForm(prev => ({ ...prev, descricao: e.target.value }))}
                  style={{ ...inputStyle, resize: 'vertical' }}
                  required
                />
              </div>

              <div className="grid-3-col" style={{ gap: '12px' }}>
                <div style={fieldGroupStyle}>
                  <label style={labelStyle}>Data Emissão</label>
                  <input
                    type="date"
                    value={editForm.dataEmissao}
                    onChange={(e) => setEditForm(prev => ({ ...prev, dataEmissao: e.target.value }))}
                    style={inputStyle}
                  />
                </div>
                <div style={fieldGroupStyle}>
                  <label style={labelStyle}>Data de Envio</label>
                  <input
                    type="date"
                    value={editForm.dataEnvio}
                    onChange={(e) => setEditForm(prev => ({ ...prev, dataEnvio: e.target.value }))}
                    style={inputStyle}
                  />
                </div>
                <div style={fieldGroupStyle}>
                  <label style={labelStyle}>Protocolo Externo</label>
                  <input
                    type="text"
                    placeholder="Ex.: SEI-12345"
                    value={editForm.protocoloExterno}
                    onChange={(e) => setEditForm(prev => ({ ...prev, protocoloExterno: e.target.value }))}
                    style={inputStyle}
                  />
                </div>
              </div>

              <div style={fieldGroupStyle}>
                <label style={labelStyle}>Observações</label>
                <textarea
                  rows={2}
                  value={editForm.observacoes}
                  onChange={(e) => setEditForm(prev => ({ ...prev, observacoes: e.target.value }))}
                  style={{ ...inputStyle, resize: 'vertical' }}
                />
              </div>

              {canGenerateAnon && editOficio.criadoPorId === user?.id && (
                <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontSize: '0.88rem' }}>
                  <input
                    type="checkbox"
                    checked={editForm.anonimizado}
                    onChange={(e) => setEditForm(prev => ({ ...prev, anonimizado: e.target.checked }))}
                  />
                  <Lock size={14} color="var(--primary)" />
                  Manter como Ofício Anonimizado (Sigiloso)
                </label>
              )}

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '8px' }}>
                <button type="button" onClick={() => setEditOficio(null)} style={secondaryBtnStyle}>Cancelar</button>
                <button type="submit" disabled={editSaving} style={primaryBtnStyle}>
                  {editSaving ? 'Salvando...' : 'Salvar Alterações'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Cancelar Numeração */}
      {cancelTarget && (
        <div style={modalBackdropStyle}>
          <div className="glass-card" style={{ ...modalCardStyle, maxWidth: '500px' }}>
            <div className="flex-between" style={{ marginBottom: '12px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: 'var(--danger)' }}>
                <ShieldAlert size={22} />
                <h2 style={{ margin: 0, fontSize: '1.2rem' }}>Cancelar Ofício {cancelTarget.numeroFormatado}</h2>
              </div>
              <button type="button" onClick={() => setCancelTarget(null)} style={iconBtnStyle}><X size={20} /></button>
            </div>

            <p style={{ fontSize: '0.88rem', color: 'var(--text-muted)', marginTop: 0, lineHeight: 1.5 }}>
              A numeração <strong>{cancelTarget.numeroFormatado}</strong> não será excluída nem reutilizada. Ela permanecerá registrada na sequência oficial com status <strong>CANCELADO</strong>.
            </p>

            <form onSubmit={handleCancelSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <div style={fieldGroupStyle}>
                <label style={labelStyle}>Justificativa do Cancelamento *</label>
                <textarea
                  rows={3}
                  placeholder="Informe o motivo do cancelamento (mínimo 5 caracteres)..."
                  value={cancelMotivo}
                  onChange={(e) => setCancelMotivo(e.target.value)}
                  style={{ ...inputStyle, resize: 'vertical' }}
                  required
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
                <button type="button" onClick={() => setCancelTarget(null)} style={secondaryBtnStyle}>Voltar</button>
                <button
                  type="submit"
                  disabled={cancelSaving}
                  style={{ ...primaryBtnStyle, background: 'var(--danger)' }}
                >
                  {cancelSaving ? 'Cancelando...' : 'Confirmar Cancelamento'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

const inputStyle = {
  background: 'rgba(0,0,0,0.12)',
  border: '1px solid var(--panel-border)',
  color: 'var(--text-main)',
  padding: '10px 12px',
  borderRadius: '8px',
  outline: 'none',
  fontFamily: 'inherit',
  fontSize: '0.9rem',
  boxSizing: 'border-box'
};

const fieldGroupStyle = {
  display: 'flex',
  flexDirection: 'column',
  gap: '6px'
};

const labelStyle = {
  fontSize: '0.84rem',
  fontWeight: 600,
  color: 'var(--text-muted)'
};

const detailLabelStyle = {
  fontSize: '0.76rem',
  textTransform: 'uppercase',
  letterSpacing: '0.04em',
  color: 'var(--text-muted)',
  marginBottom: '4px'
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
  padding: '9px 16px',
  borderRadius: '8px',
  fontWeight: 600,
  cursor: 'pointer',
  display: 'inline-flex',
  alignItems: 'center',
  gap: '6px'
};

const iconBtnStyle = {
  background: 'transparent',
  border: 'none',
  color: 'var(--text-muted)',
  cursor: 'pointer',
  padding: '4px',
  display: 'inline-flex',
  alignItems: 'center',
  gap: '4px'
};

const modalBackdropStyle = {
  position: 'fixed',
  inset: 0,
  background: 'rgba(0, 0, 0, 0.58)',
  backdropFilter: 'blur(4px)',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  zIndex: 1000,
  padding: '20px',
  overflowY: 'auto'
};

const modalCardStyle = {
  width: '100%',
  maxHeight: '90vh',
  overflowY: 'auto',
  background: 'var(--bg-color)',
  border: '1px solid var(--panel-border)'
};

const anonBadgeStyle = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: '4px',
  marginTop: '4px',
  fontSize: '0.7rem',
  fontWeight: 700,
  padding: '2px 7px',
  borderRadius: '999px',
  background: 'rgba(124, 58, 237, 0.16)',
  color: '#7c3aed',
  border: '1px solid rgba(124, 58, 237, 0.35)'
};

const ownSecretBadgeStyle = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: '4px',
  marginTop: '4px',
  fontSize: '0.7rem',
  fontWeight: 600,
  padding: '2px 7px',
  borderRadius: '999px',
  background: 'rgba(79, 70, 229, 0.14)',
  color: 'var(--primary)',
  border: '1px solid rgba(79, 70, 229, 0.3)'
};

export default Oficios;
