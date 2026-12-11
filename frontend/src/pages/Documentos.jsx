import React, { useEffect, useState } from 'react';
import axios from 'axios';
import { Search, Edit, Trash2, AlertCircle, CheckCircle, Clock, FileText, Mail, Plus, MessageSquareWarning, History, MessageSquare, ShieldCheck, FileSpreadsheet } from 'lucide-react';
import ModalEditarDocumento from '../components/ModalEditarDocumento';
import ModalNovoDocumento from '../components/ModalNovoDocumento';
import DocumentViewerModal from '../components/DocumentViewerModal';
import ModalAbrirEsclarecimento from '../components/ModalAbrirEsclarecimento';
import ModalResponderEsclarecimento from '../components/ModalResponderEsclarecimento';
import ModalHistoricoEsclarecimentos from '../components/ModalHistoricoEsclarecimentos';
import ModalAvaliarEsclarecimento from '../components/ModalAvaliarEsclarecimento';
import PaginationBar from '../components/PaginationBar';
import { notify, confirmAction, downloadAuthBlob } from '../utils/notify';

const Documentos = ({ userRole, userSector }) => {
  const [documentos, setDocumentos] = useState([]);
  const [filteredDocumentos, setFilteredDocumentos] = useState([]);
  const [setores, setSetores] = useState([]);
  const [resumoEsclarecimentos, setResumoEsclarecimentos] = useState({});
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('TODOS');
  const [tipoFilter, setTipoFilter] = useState('TODOS');
  const [setorFilter, setSetorFilter] = useState('TODOS');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);
  const [exporting, setExporting] = useState(false);
  const [editingDoc, setEditingDoc] = useState(null);
  const [isCreating, setIsCreating] = useState(false);
  const [viewerData, setViewerData] = useState(null);
  const [openingClarification, setOpeningClarification] = useState(null);
  const [historyTarget, setHistoryTarget] = useState(null);
  const [respondingId, setRespondingId] = useState(null);
  const [evaluatingId, setEvaluatingId] = useState(null);

  useEffect(() => {
    fetchDocumentos();
    if (userRole === 'ADMIN' || userRole === 'LEITURA') {
      axios.get('/api/setores').then(res => setSetores(res.data || [])).catch(() => {});
    }
    const onUpdated = () => fetchDocumentos();
    window.addEventListener('esclarecimentos-updated', onUpdated);
    return () => window.removeEventListener('esclarecimentos-updated', onUpdated);
  }, [userRole, userSector]);

  const fetchDocumentos = async () => {
    try {
      const url = (userRole === 'ADMIN' || userRole === 'LEITURA') 
        ? '/api/documentos' 
        : `/api/documentos?setorId=${userSector}`;
      
      const [res, resResumo] = await Promise.all([
        axios.get(url),
        axios.get('/api/esclarecimentos/resumo-entidades?tipo=cnd_documento').catch(() => ({ data: {} }))
      ]);
      setDocumentos(res.data);
      setFilteredDocumentos(res.data);
      setResumoEsclarecimentos(resResumo.data || {});
    } catch (err) {
      console.error(err);
    }
  };

  useEffect(() => {
    let list = documentos;
    if (statusFilter !== 'TODOS') list = list.filter(d => d.status === statusFilter);
    if (tipoFilter !== 'TODOS') list = list.filter(d => d.tipo === tipoFilter);
    if (setorFilter !== 'TODOS') list = list.filter(d => String(d.setorId) === String(setorFilter));
    if (search.trim() !== '') {
      const lower = search.toLowerCase();
      list = list.filter(d => 
        (d.titulo || '').toLowerCase().includes(lower) || 
        (d.setor?.nome || '').toLowerCase().includes(lower) ||
        (d.tipo || '').toLowerCase().includes(lower) ||
        (d.orgao_emissor || '').toLowerCase().includes(lower)
      );
    }
    setFilteredDocumentos(list);
    setPage(1);
  }, [search, statusFilter, tipoFilter, setorFilter, documentos]);

  const paginatedDocumentos = pageSize === 'ALL'
    ? filteredDocumentos
    : filteredDocumentos.slice((page - 1) * pageSize, page * pageSize);

  const handleExportExcel = async () => {
    setExporting(true);
    try {
      const params = new URLSearchParams();
      if (statusFilter !== 'TODOS') params.set('status', statusFilter);
      if (tipoFilter !== 'TODOS') params.set('tipo', tipoFilter);
      if (setorFilter !== 'TODOS') params.set('setorId', setorFilter);
      if (search.trim()) params.set('search', search.trim());
      await downloadAuthBlob(`/api/export/documentos?${params.toString()}`, `documentos_${new Date().toISOString().slice(0, 10)}.xlsx`);
      notify.success('Planilha Excel de Documentos exportada!');
    } catch (err) {
      notify.error(err.response?.data?.error || 'Erro ao exportar Excel.');
    } finally {
      setExporting(false);
    }
  };

  const getStatusBadge = (doc) => {
    const status = doc.status;
    const resumo = resumoEsclarecimentos[String(doc.id)];
    switch(status) {
      case 'VIGENTE': return <span className="badge badge-vigente"><CheckCircle size={12}/> Vigente</span>;
      case 'A_VENCER': return <span className="badge badge-a_vencer"><Clock size={12}/> A Vencer</span>;
      case 'VENCIDO': return <span className="badge badge-vencido"><AlertCircle size={12}/> Vencido</span>;
      case 'RENOVADO': return <span className="badge badge-renovado"><CheckCircle size={12}/> Renovado</span>;
      case 'CANCELADO': return <span className="badge badge-vencido"><AlertCircle size={12}/> Cancelado</span>;
      case 'EM_ANALISE': return <span className="badge" style={{ background: '#3b82f6', color: '#fff' }}>Em Análise</span>;
      case 'EM_ESCLARECIMENTO':
        if (resumo?.ativoStatus === 'aguardando_aprovacao' && resumo?.aguardandoAprovacaoId) {
          return (
            <span
              className="badge badge-aguardando-aprovacao"
              style={{ cursor: 'pointer' }}
              title={userRole === 'ADMIN' ? 'Clique para aprovar ou reprovar o esclarecimento' : 'Resposta enviada — aguardando aprovação do administrador'}
              onClick={() => {
                if (userRole === 'ADMIN') {
                  setEvaluatingId(resumo.aguardandoAprovacaoId);
                } else {
                  setHistoryTarget(doc);
                }
              }}
            >
              <ShieldCheck size={12}/> Aguard. Aprovação
            </span>
          );
        }
        return (
          <span
            className="badge badge-esclarecimento"
            style={{ cursor: 'pointer' }}
            title={userRole === 'GESTOR' ? 'Clique para responder ao pedido de esclarecimento' : 'Clique para ver o pedido de esclarecimento'}
            onClick={() => {
              if (userRole === 'GESTOR' && resumo?.abertoId) {
                setRespondingId(resumo.abertoId);
              } else {
                setHistoryTarget(doc);
              }
            }}
          >
            <MessageSquareWarning size={12}/> Em Esclarecimento
          </span>
        );
      default: return <span className="badge">{status}</span>;
    }
  };

  const handleDelete = async (id, titulo) => {
    const ok = await confirmAction({
      title: 'Excluir Documento',
      message: `Tem certeza que deseja excluir o documento "${titulo}"?`,
      confirmText: 'Excluir',
      danger: true
    });
    if (ok) {
      try {
        await axios.delete(`/api/documentos/${id}`);
        setDocumentos(documentos.filter(d => d.id !== id));
        notify.success('Documento excluído com sucesso.');
      } catch (err) {
        console.error(err);
        notify.error('Erro ao excluir Documento.');
      }
    }
  };

  const handleSendAlert = async (id, titulo) => {
    const ok = await confirmAction({
      title: 'Enviar Alerta Manual',
      message: `Deseja enviar um e-mail de alerta manual para o documento "${titulo}"?`,
      confirmText: 'Enviar E-mail'
    });
    if (ok) {
      try {
        await axios.post(`/api/documentos/${id}/alert-manual`);
        notify.success('E-mail de alerta enviado com sucesso!');
      } catch (err) {
        console.error(err);
        notify.error(err.response?.data?.error || 'Erro ao enviar e-mail.');
      }
    }
  };

  const handleViewPdfs = async (doc) => {
    try {
      const res = await axios.get(`/api/documentos/${doc.id}/renovacoes`);
      const renovacoes = res.data;
      
      const docs = [];
      renovacoes.forEach((r) => {
        if (r.anexos) {
          docs.push({
            id: `renovacao-${r.id}`,
            title: `Renovação - ${new Date(r.criado_em).toLocaleDateString('pt-BR', {timeZone: 'UTC'})} (${r.descricao || 'Sem descrição'})`,
            url: `/api/documentos/renovacoes/${r.id}/anexo`,
            isWord: r.anexos.includes('msword') || r.anexos.includes('wordprocessingml')
          });
        }
      });

      if (doc.anexos) {
        docs.push({
          id: `original-${doc.id}`,
          title: 'Documento Original',
          url: `/api/documentos/${doc.id}/anexo`,
          isWord: doc.anexos.includes('msword') || doc.anexos.includes('wordprocessingml')
        });
      }
      
      if (docs.length === 0) {
        notify.warning('Nenhum PDF encontrado para este documento.');
        return;
      }
      
      setViewerData({
        title: `${doc.tipo}: ${doc.titulo}`,
        documents: docs
      });
    } catch (err) {
      notify.error('Erro ao carregar documentos.');
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
      <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
        <div>
          <h1 style={{ fontSize: '1.8rem', fontWeight: 600 }}>CNDs, Alvarás e Documentos</h1>
          <p style={{ color: 'var(--text-muted)', marginTop: '8px' }}>
            Acompanhe o vencimento das certidões e adicione renovações.
          </p>
        </div>
        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={handleExportExcel}
            disabled={exporting}
            style={{
              background: '#10b981',
              color: '#fff',
              border: 'none',
              padding: '10px 16px',
              borderRadius: '8px',
              fontWeight: 600,
              cursor: exporting ? 'not-allowed' : 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '8px'
            }}
          >
            <FileSpreadsheet size={18} /> {exporting ? 'Exportando...' : 'Exportar Excel'}
          </button>
          {userRole === 'ADMIN' && (
            <button 
              onClick={() => setIsCreating(true)}
              style={{
                background: 'var(--primary)',
                color: '#fff',
                border: 'none',
                padding: '10px 20px',
                borderRadius: '8px',
                fontWeight: 600,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '8px'
              }}
            >
              <Plus size={18} /> Novo Documento
            </button>
          )}
        </div>
      </header>

      <section className="glass-card" style={{ display: 'flex', gap: '12px', alignItems: 'center', flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flex: '1 1 220px' }}>
          <Search size={18} color="var(--text-muted)" />
          <input 
            type="text" 
            placeholder="Pesquisar por título, órgão emissor ou setor..." 
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            style={{
              background: 'transparent',
              border: 'none',
              color: 'var(--text-main)',
              outline: 'none',
              flex: 1,
              fontSize: '0.96rem',
              fontFamily: 'inherit'
            }}
          />
        </div>
        <select
          value={tipoFilter}
          onChange={(e) => setTipoFilter(e.target.value)}
          style={{ padding: '8px 12px', borderRadius: '8px', border: '1px solid var(--panel-border)', background: 'var(--panel-bg)', color: 'var(--text-main)', fontSize: '0.88rem' }}
        >
          <option value="TODOS">Todos os Tipos</option>
          <option value="CND">CND</option>
          <option value="CERTIFICADO">Certificado</option>
          <option value="ALVARA">Alvará</option>
          <option value="OUTROS">Outros</option>
        </select>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          style={{ padding: '8px 12px', borderRadius: '8px', border: '1px solid var(--panel-border)', background: 'var(--panel-bg)', color: 'var(--text-main)', fontSize: '0.88rem' }}
        >
          <option value="TODOS">Todos os Status</option>
          <option value="VIGENTE">Vigente</option>
          <option value="A_VENCER">A Vencer</option>
          <option value="VENCIDO">Vencido</option>
          <option value="EM_ESCLARECIMENTO">Em Esclarecimento</option>
          <option value="RENOVADO">Renovado</option>
          <option value="CANCELADO">Cancelado</option>
        </select>
        {(userRole === 'ADMIN' || userRole === 'LEITURA') && setores.length > 0 && (
          <select
            value={setorFilter}
            onChange={(e) => setSetorFilter(e.target.value)}
            style={{ padding: '8px 12px', borderRadius: '8px', border: '1px solid var(--panel-border)', background: 'var(--panel-bg)', color: 'var(--text-main)', fontSize: '0.88rem' }}
          >
            <option value="TODOS">Todos os Setores</option>
            {setores.map(s => <option key={s.id} value={s.id}>{s.nome}</option>)}
          </select>
        )}
      </section>

      <section className="glass-card table-container">
        <table>
          <thead>
            <tr>
              <th>Tipo</th>
              <th>Título / Descrição</th>
              <th>Órgão Emissor</th>
              <th>Setor Resp.</th>
              <th>Vencimento</th>
              <th>Status</th>
              <th style={{ textAlign: 'right' }}>Ações</th>
            </tr>
          </thead>
          <tbody>
            {paginatedDocumentos.map(d => (
              <tr key={d.id}>
                <td>
                  <span style={{ 
                    padding: '4px 8px', borderRadius: '4px', background: 'rgba(255,255,255,0.1)', fontSize: '0.8rem', fontWeight: 600 
                  }}>{d.tipo}</span>
                </td>
                <td style={{ fontWeight: 500 }}>{d.titulo}</td>
                <td>{d.orgao_emissor || '-'}</td>
                <td>{d.setor?.nome}</td>
                <td>{d.data_vigencia_fim ? new Date(d.data_vigencia_fim).toLocaleDateString('pt-BR', { timeZone: 'UTC' }) : 'Indeterminado'}</td>
                <td>{getStatusBadge(d)}</td>
                <td style={{ textAlign: 'right' }}>
                  <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end', alignItems: 'center' }}>
                    {userRole === 'ADMIN' && d.status === 'EM_ESCLARECIMENTO' && resumoEsclarecimentos[String(d.id)]?.aguardandoAprovacaoId && (
                      <button
                        onClick={() => setEvaluatingId(resumoEsclarecimentos[String(d.id)].aguardandoAprovacaoId)}
                        style={{
                          background: '#2563eb',
                          color: '#fff',
                          border: 'none',
                          padding: '5px 10px',
                          borderRadius: '6px',
                          fontSize: '0.78rem',
                          fontWeight: 600,
                          cursor: 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '5px'
                        }}
                        title="Aprovar ou Reprovar Esclarecimento"
                      >
                        <ShieldCheck size={14} /> Avaliar
                      </button>
                    )}
                    {userRole === 'GESTOR' && d.status === 'EM_ESCLARECIMENTO' && resumoEsclarecimentos[String(d.id)]?.abertoId && (
                      <button
                        onClick={() => setRespondingId(resumoEsclarecimentos[String(d.id)].abertoId)}
                        style={{
                          background: '#7c3aed',
                          color: '#fff',
                          border: 'none',
                          padding: '5px 10px',
                          borderRadius: '6px',
                          fontSize: '0.78rem',
                          fontWeight: 600,
                          cursor: 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '5px'
                        }}
                        title="Responder Pedido de Esclarecimento"
                      >
                        <MessageSquare size={14} /> Responder
                      </button>
                    )}
                    {resumoEsclarecimentos[String(d.id)]?.totalHistorico > 0 && (
                      <button
                        onClick={() => setHistoryTarget(d)}
                        style={{ ...iconBtnStyle, color: '#8b5cf6' }}
                        title={`Histórico de Esclarecimentos (${resumoEsclarecimentos[String(d.id)].totalHistorico})`}
                      >
                        <History size={18} />
                      </button>
                    )}
                    {(d.anexos || (d.renovacoes && d.renovacoes.length > 0)) && (
                      <button 
                        onClick={() => handleViewPdfs(d)}
                        style={{ ...iconBtnStyle, color: 'var(--primary)', textDecoration: 'none' }}
                        title="Visualizar PDFs"
                      >
                        <FileText size={18} />
                      </button>
                    )}
                    {userRole === 'ADMIN' && (
                      <>
                        {d.status !== 'EM_ESCLARECIMENTO' && (
                          <button
                            onClick={() => setOpeningClarification(d)}
                            style={{ ...iconBtnStyle, color: '#8b5cf6' }}
                            title="Pedir Esclarecimento"
                          >
                            <MessageSquareWarning size={18} />
                          </button>
                        )}
                        <button 
                          onClick={() => setEditingDoc(d)}
                          style={iconBtnStyle}
                          title="Editar"
                        >
                          <Edit size={18} />
                        </button>
                        <button 
                          onClick={() => handleSendAlert(d.id, d.titulo)}
                          style={{ ...iconBtnStyle, color: 'var(--warning)' }}
                          title="Enviar Alerta Manual"
                        >
                          <Mail size={18} />
                        </button>
                        <button 
                          onClick={() => handleDelete(d.id, d.titulo)}
                          style={{ ...iconBtnStyle, color: 'var(--danger)' }}
                          title="Excluir"
                        >
                          <Trash2 size={18} />
                        </button>
                      </>
                    )}
                  </div>
                </td>
              </tr>
            ))}
            {filteredDocumentos.length === 0 && (
              <tr>
                <td colSpan="7" style={{ textAlign: 'center', padding: '32px', color: 'var(--text-muted)' }}>
                  Nenhum documento encontrado.
                </td>
              </tr>
            )}
          </tbody>
        </table>
        <PaginationBar
          total={filteredDocumentos.length}
          page={page}
          pageSize={pageSize}
          onPageChange={setPage}
          onPageSizeChange={setPageSize}
        />
      </section>

      {editingDoc && (
        <ModalEditarDocumento 
          documento={editingDoc}
          onClose={() => setEditingDoc(null)}
          onSave={() => {
            fetchDocumentos();
          }}
        />
      )}
      {isCreating && (
        <ModalNovoDocumento 
          onClose={() => setIsCreating(false)}
          onSave={() => {
            fetchDocumentos();
          }}
        />
      )}
      
      {viewerData && (
        <DocumentViewerModal
          title={viewerData.title}
          documents={viewerData.documents}
          onClose={() => setViewerData(null)}
        />
      )}

      {openingClarification && (
        <ModalAbrirEsclarecimento
          entidadeTipo="cnd_documento"
          entidade={openingClarification}
          onClose={() => setOpeningClarification(null)}
          onSuccess={() => fetchDocumentos()}
        />
      )}

      {historyTarget && (
        <ModalHistoricoEsclarecimentos
          entidadeTipo="cnd_documento"
          entidade={historyTarget}
          userRole={userRole}
          onClose={() => setHistoryTarget(null)}
          onAbrirNovo={(item) => setOpeningClarification(item)}
          onResponder={(esc) => setRespondingId(esc.id)}
          onAvaliar={(esc) => setEvaluatingId(esc.id)}
        />
      )}

      {respondingId && (
        <ModalResponderEsclarecimento
          esclarecimentoId={respondingId}
          onClose={() => setRespondingId(null)}
          onSuccess={() => fetchDocumentos()}
        />
      )}

      {evaluatingId && (
        <ModalAvaliarEsclarecimento
          esclarecimentoId={evaluatingId}
          onClose={() => setEvaluatingId(null)}
          onSuccess={() => fetchDocumentos()}
        />
      )}
    </div>
  );
};

const iconBtnStyle = {
  background: 'transparent',
  border: 'none',
  color: 'var(--text-main)',
  cursor: 'pointer',
  padding: '6px',
  borderRadius: '4px',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  transition: 'background 0.2s'
};

export default Documentos;
