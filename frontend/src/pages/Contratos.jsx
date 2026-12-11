import React, { useEffect, useState } from 'react';
import axios from 'axios';
import { Search, Edit, Trash2, AlertCircle, CheckCircle, Clock, FileText, Mail, Plus, MessageSquareWarning, History, MessageSquare, ShieldCheck, FileSpreadsheet, RefreshCcw } from 'lucide-react';
import ModalEditarContrato from '../components/ModalEditarContrato';
import ModalNovoContrato from '../components/ModalNovoContrato';
import DocumentViewerModal from '../components/DocumentViewerModal';
import ModalAbrirEsclarecimento from '../components/ModalAbrirEsclarecimento';
import ModalResponderEsclarecimento from '../components/ModalResponderEsclarecimento';
import ModalHistoricoEsclarecimentos from '../components/ModalHistoricoEsclarecimentos';
import ModalAvaliarEsclarecimento from '../components/ModalAvaliarEsclarecimento';
import ModalNovaRevisaoContratual from '../components/ModalNovaRevisaoContratual';
import ModalDetalheRevisaoContratual from '../components/ModalDetalheRevisaoContratual';
import PaginationBar from '../components/PaginationBar';
import { notify, confirmAction, downloadAuthBlob } from '../utils/notify';

const Contratos = ({ userRole, userSector }) => {
  const [contracts, setContracts] = useState([]);
  const [filteredContracts, setFilteredContracts] = useState([]);
  const [setores, setSetores] = useState([]);
  const [resumoEsclarecimentos, setResumoEsclarecimentos] = useState({});
  const [revisoesAtivasMap, setRevisoesAtivasMap] = useState({});
  const [startingRevisaoContrato, setStartingRevisaoContrato] = useState(null);
  const [openingRevisaoId, setOpeningRevisaoId] = useState(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('TODOS');
  const [setorFilter, setSetorFilter] = useState('TODOS');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);
  const [exporting, setExporting] = useState(false);
  const [editingContract, setEditingContract] = useState(null);
  const [isCreating, setIsCreating] = useState(false);
  const [viewerData, setViewerData] = useState(null);
  const [openingClarification, setOpeningClarification] = useState(null);
  const [historyTarget, setHistoryTarget] = useState(null);
  const [respondingId, setRespondingId] = useState(null);
  const [evaluatingId, setEvaluatingId] = useState(null);

  useEffect(() => {
    fetchContracts();
    if (userRole === 'ADMIN' || userRole === 'LEITURA') {
      axios.get('/api/setores').then(res => setSetores(res.data || [])).catch(() => {});
    }
    const onUpdated = () => fetchContracts();
    window.addEventListener('esclarecimentos-updated', onUpdated);
    window.addEventListener('revisoes-updated', onUpdated);
    return () => {
      window.removeEventListener('esclarecimentos-updated', onUpdated);
      window.removeEventListener('revisoes-updated', onUpdated);
    };
  }, [userRole, userSector]);

  const fetchContracts = async () => {
    try {
      const url = (userRole === 'ADMIN' || userRole === 'LEITURA') 
        ? '/api/contratos' 
        : `/api/contratos?setorId=${userSector}`;
      
      const [res, resResumo, resRevAtivas] = await Promise.all([
        axios.get(url),
        axios.get('/api/esclarecimentos/resumo-entidades?tipo=contrato').catch(() => ({ data: {} })),
        axios.get('/api/revisoes-contratuais/ativas-por-contrato').catch(() => ({ data: {} }))
      ]);
      setContracts(res.data);
      setFilteredContracts(res.data);
      setResumoEsclarecimentos(resResumo.data || {});
      setRevisoesAtivasMap(resRevAtivas.data || {});
    } catch (err) {
      console.error(err);
    }
  };

  useEffect(() => {
    let list = contracts;
    if (statusFilter !== 'TODOS') {
      list = list.filter(c => c.status === statusFilter);
    }
    if (setorFilter !== 'TODOS') {
      list = list.filter(c => String(c.setorId) === String(setorFilter));
    }
    if (search.trim() !== '') {
      const lower = search.toLowerCase();
      list = list.filter(c => 
        (c.empresa || '').toLowerCase().includes(lower) || 
        (c.setor?.nome || '').toLowerCase().includes(lower) ||
        (c.observacao || '').toLowerCase().includes(lower)
      );
    }
    setFilteredContracts(list);
    setPage(1);
  }, [search, statusFilter, setorFilter, contracts]);

  const paginatedContracts = pageSize === 'ALL'
    ? filteredContracts
    : filteredContracts.slice((page - 1) * pageSize, page * pageSize);

  const handleExportExcel = async () => {
    setExporting(true);
    try {
      const params = new URLSearchParams();
      if (statusFilter !== 'TODOS') params.set('status', statusFilter);
      if (setorFilter !== 'TODOS') params.set('setorId', setorFilter);
      if (search.trim()) params.set('search', search.trim());
      await downloadAuthBlob(`/api/export/contratos?${params.toString()}`, `contratos_${new Date().toISOString().slice(0, 10)}.xlsx`);
      notify.success('Planilha Excel de Contratos exportada!');
    } catch (err) {
      notify.error(err.response?.data?.error || 'Erro ao exportar Excel.');
    } finally {
      setExporting(false);
    }
  };

  const formatCurrency = (val) => {
    return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(val);
  };

  const getStatusBadge = (contract) => {
    const status = contract.status;
    const resumo = resumoEsclarecimentos[String(contract.id)];
    switch(status) {
      case 'VIGENTE': return <span className="badge badge-vigente"><CheckCircle size={12}/> Vigente</span>;
      case 'A_VENCER': return <span className="badge badge-a_vencer"><Clock size={12}/> A Vencer</span>;
      case 'VENCIDO': return <span className="badge badge-vencido"><AlertCircle size={12}/> Vencido</span>;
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
                  setHistoryTarget(contract);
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
                setHistoryTarget(contract);
              }
            }}
          >
            <MessageSquareWarning size={12}/> Em Esclarecimento
          </span>
        );
      default: return <span className="badge">{status}</span>;
    }
  };

  const handleDelete = async (id, empresa) => {
    const ok = await confirmAction({
      title: 'Excluir Contrato',
      message: `Tem certeza que deseja excluir o contrato da empresa "${empresa}"?`,
      confirmText: 'Excluir',
      danger: true
    });
    if (ok) {
      try {
        await axios.delete(`/api/contratos/${id}`);
        setContracts(contracts.filter(c => c.id !== id));
        notify.success('Contrato excluído com sucesso.');
      } catch (err) {
        console.error(err);
        notify.error('Erro ao excluir contrato.');
      }
    }
  };

  const handleSendAlert = async (id, empresa) => {
    const ok = await confirmAction({
      title: 'Enviar Alerta Manual',
      message: `Deseja enviar um e-mail de alerta manual para o contrato da empresa "${empresa}"?`,
      confirmText: 'Enviar E-mail'
    });
    if (ok) {
      try {
        await axios.post(`/api/contratos/${id}/alert-manual`);
        notify.success('E-mail de alerta enviado com sucesso!');
      } catch (err) {
        console.error(err);
        notify.error(err.response?.data?.error || 'Erro ao enviar e-mail.');
      }
    }
  };

  const handleViewPdfs = async (c) => {
    try {
      const res = await axios.get(`/api/contratos/${c.id}/aditivos`);
      const aditivos = res.data;
      
      const docs = [];
      aditivos.forEach((ad) => {
        if (ad.anexos) {
          docs.push({
            id: `aditivo-${ad.id}`,
            title: `Aditivo - ${new Date(ad.criado_em).toLocaleDateString('pt-BR', {timeZone: 'UTC'})} (${ad.descricao || 'Sem descrição'})`,
            url: `/api/contratos/aditivos/${ad.id}/anexo`,
            isWord: ad.anexos.includes('msword') || ad.anexos.includes('wordprocessingml')
          });
        }
      });

      if (c.anexos) {
        docs.push({
          id: `original-${c.id}`,
          title: 'Contrato Original',
          url: `/api/contratos/${c.id}/anexo`,
          isWord: c.anexos.includes('msword') || c.anexos.includes('wordprocessingml')
        });
      }
      
      if (docs.length === 0) {
        notify.warning('Nenhum PDF encontrado para este contrato.');
        return;
      }
      
      setViewerData({
        title: `Contrato: ${c.empresa}`,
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
          <h1 style={{ fontSize: '1.8rem', fontWeight: 600 }}>Gestão de Contratos</h1>
          <p style={{ color: 'var(--text-muted)', marginTop: '8px' }}>
            Visualize, pesquise, crie, edite ou remova os contratos cadastrados no sistema.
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
              <Plus size={18} /> Novo Contrato
            </button>
          )}
        </div>
      </header>

      <section className="glass-card" style={{ display: 'flex', gap: '12px', alignItems: 'center', flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flex: '1 1 240px' }}>
          <Search size={18} color="var(--text-muted)" />
          <input 
            type="text" 
            placeholder="Pesquisar por empresa, setor ou observação..." 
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
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          style={{ padding: '8px 12px', borderRadius: '8px', border: '1px solid var(--panel-border)', background: 'var(--panel-bg)', color: 'var(--text-main)', fontSize: '0.88rem' }}
        >
          <option value="TODOS">Todos os Status</option>
          <option value="VIGENTE">Vigente</option>
          <option value="A_VENCER">A Vencer</option>
          <option value="VENCIDO">Vencido</option>
          <option value="EM_ESCLARECIMENTO">Em Esclarecimento</option>
          <option value="EM_ANALISE">Em Análise</option>
          <option value="RENOVADO">Renovado</option>
          <option value="ENCERRADO">Encerrado</option>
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
              <th>Empresa</th>
              <th>Setor Resp.</th>
              <th>Valor</th>
              <th>Unid. Medida</th>
              <th>Vencimento</th>
              <th>Status</th>
              <th>Último Aditivo</th>
              <th style={{ textAlign: 'right' }}>Ações</th>
            </tr>
          </thead>
          <tbody>
            {paginatedContracts.map(c => (
              <tr key={c.id}>
                <td style={{ fontWeight: 500 }}>{c.empresa}</td>
                <td>{c.setor?.nome}</td>
                <td>{c.valor ? formatCurrency(c.valor) : '-'}</td>
                <td>{c.unidade_medida || '-'}</td>
                <td>{c.data_vigencia_fim ? new Date(c.data_vigencia_fim).toLocaleDateString('pt-BR', { timeZone: 'UTC' }) : 'Indeterminado'}</td>
                <td>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', alignItems: 'flex-start' }}>
                    {getStatusBadge(c)}
                    {revisoesAtivasMap[String(c.id)] && (
                      <button
                        type="button"
                        onClick={() => setOpeningRevisaoId(revisoesAtivasMap[String(c.id)].id)}
                        title="Abrir processo de Revisão Contratual em andamento"
                        style={{
                          padding: '2px 7px',
                          borderRadius: '999px',
                          border: '1px solid rgba(99,102,241,0.45)',
                          background: 'rgba(99,102,241,0.12)',
                          color: '#4f46e5',
                          fontSize: '0.7rem',
                          fontWeight: 700,
                          cursor: 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '4px'
                        }}
                      >
                        <RefreshCcw size={10} /> Em Revisão ({revisoesAtivasMap[String(c.id)].numero_processo})
                      </button>
                    )}
                  </div>
                </td>
                <td>
                  {c.aditivos && c.aditivos.length > 0 ? (
                    <span style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>
                      Sim ({new Date(c.aditivos[0].data_assinatura || c.aditivos[0].criado_em).toLocaleDateString('pt-BR', { timeZone: 'UTC' })})
                    </span>
                  ) : (
                    <span style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>Não</span>
                  )}
                </td>
                <td style={{ textAlign: 'right' }}>
                  <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end', alignItems: 'center' }}>
                    {userRole === 'ADMIN' && c.status === 'EM_ESCLARECIMENTO' && resumoEsclarecimentos[String(c.id)]?.aguardandoAprovacaoId && (
                      <button
                        onClick={() => setEvaluatingId(resumoEsclarecimentos[String(c.id)].aguardandoAprovacaoId)}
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
                    {userRole === 'GESTOR' && c.status === 'EM_ESCLARECIMENTO' && resumoEsclarecimentos[String(c.id)]?.abertoId && (
                      <button
                        onClick={() => setRespondingId(resumoEsclarecimentos[String(c.id)].abertoId)}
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
                    {resumoEsclarecimentos[String(c.id)]?.totalHistorico > 0 && (
                      <button
                        onClick={() => setHistoryTarget(c)}
                        style={{ ...iconBtnStyle, color: '#8b5cf6' }}
                        title={`Histórico de Esclarecimentos (${resumoEsclarecimentos[String(c.id)].totalHistorico})`}
                      >
                        <History size={18} />
                      </button>
                    )}
                    {(c.anexos || (c.aditivos && c.aditivos.length > 0)) && (
                      <button 
                        onClick={() => handleViewPdfs(c)}
                        style={{ ...iconBtnStyle, color: 'var(--primary)', textDecoration: 'none' }}
                        title="Visualizar PDFs"
                      >
                        <FileText size={18} />
                      </button>
                    )}
                    {(userRole === 'ADMIN' || userRole === 'GESTOR') && !revisoesAtivasMap[String(c.id)] && !['ENCERRADO'].includes(c.status) && (
                      <button
                        onClick={() => setStartingRevisaoContrato(c)}
                        style={{ ...iconBtnStyle, color: '#6366f1' }}
                        title={userRole === 'ADMIN' ? 'Iniciar Revisão Contratual deste contrato' : 'Solicitar Revisão Contratual deste contrato'}
                      >
                        <RefreshCcw size={17} />
                      </button>
                    )}
                    {userRole === 'ADMIN' && (
                      <>
                        {c.status !== 'EM_ESCLARECIMENTO' && (
                          <button
                            onClick={() => setOpeningClarification(c)}
                            style={{ ...iconBtnStyle, color: '#8b5cf6' }}
                            title="Pedir Esclarecimento"
                          >
                            <MessageSquareWarning size={18} />
                          </button>
                        )}
                        <button 
                          onClick={() => setEditingContract(c)}
                          style={iconBtnStyle}
                          title="Editar"
                        >
                          <Edit size={18} />
                        </button>
                        <button 
                          onClick={() => handleSendAlert(c.id, c.empresa)}
                          style={{ ...iconBtnStyle, color: 'var(--warning)' }}
                          title="Enviar Alerta Manual"
                        >
                          <Mail size={18} />
                        </button>
                        <button 
                          onClick={() => handleDelete(c.id, c.empresa)}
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
            {filteredContracts.length === 0 && (
              <tr>
                <td colSpan="8" style={{ textAlign: 'center', padding: '32px', color: 'var(--text-muted)' }}>
                  Nenhum contrato encontrado.
                </td>
              </tr>
            )}
          </tbody>
        </table>
        <PaginationBar
          total={filteredContracts.length}
          page={page}
          pageSize={pageSize}
          onPageChange={setPage}
          onPageSizeChange={setPageSize}
        />
      </section>

      {editingContract && (
        <ModalEditarContrato 
          contrato={editingContract}
          onClose={() => setEditingContract(null)}
          onSave={() => {
            fetchContracts(); // Recarrega os dados completos para pegar os Joins (ex: setor nome atualizado)
          }}
        />
      )}

      {startingRevisaoContrato && (
        <ModalNovaRevisaoContratual
          initialContrato={startingRevisaoContrato}
          isGestorSolicitacao={userRole === 'GESTOR'}
          onClose={() => setStartingRevisaoContrato(null)}
          onCreated={() => fetchContracts()}
        />
      )}

      {openingRevisaoId && (
        <ModalDetalheRevisaoContratual
          revisaoId={openingRevisaoId}
          userRole={userRole}
          userSetores={userSector ? [userSector] : []}
          onClose={() => setOpeningRevisaoId(null)}
          onUpdated={() => fetchContracts()}
        />
      )}

      {isCreating && (
        <ModalNovoContrato
          onClose={() => setIsCreating(false)}
          onSave={() => {
            fetchContracts();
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
          entidadeTipo="contrato"
          entidade={openingClarification}
          onClose={() => setOpeningClarification(null)}
          onSuccess={() => fetchContracts()}
        />
      )}

      {historyTarget && (
        <ModalHistoricoEsclarecimentos
          entidadeTipo="contrato"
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
          onSuccess={() => fetchContracts()}
        />
      )}

      {evaluatingId && (
        <ModalAvaliarEsclarecimento
          esclarecimentoId={evaluatingId}
          onClose={() => setEvaluatingId(null)}
          onSuccess={() => fetchContracts()}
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

export default Contratos;
