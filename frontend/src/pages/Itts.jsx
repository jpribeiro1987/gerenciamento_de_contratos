import React, { useEffect, useState } from 'react';
import axios from 'axios';
import { Search, Edit, Trash2, AlertCircle, CheckCircle, Clock, FileText, Mail, Plus, MessageSquareWarning, History, MessageSquare, ShieldCheck } from 'lucide-react';
import ModalEditarItt from '../components/ModalEditarItt';
import ModalNovoItt from '../components/ModalNovoItt';
import DocumentViewerModal from '../components/DocumentViewerModal';
import ModalAbrirEsclarecimento from '../components/ModalAbrirEsclarecimento';
import ModalResponderEsclarecimento from '../components/ModalResponderEsclarecimento';
import ModalHistoricoEsclarecimentos from '../components/ModalHistoricoEsclarecimentos';
import ModalAvaliarEsclarecimento from '../components/ModalAvaliarEsclarecimento';

const Itts = ({ userRole, userSector }) => {
  const [itts, setItts] = useState([]);
  const [filteredItts, setFilteredItts] = useState([]);
  const [resumoEsclarecimentos, setResumoEsclarecimentos] = useState({});
  const [search, setSearch] = useState('');
  const [editingItt, setEditingItt] = useState(null);
  const [isCreating, setIsCreating] = useState(false);
  const [viewerData, setViewerData] = useState(null);
  const [openingClarification, setOpeningClarification] = useState(null);
  const [historyTarget, setHistoryTarget] = useState(null);
  const [respondingId, setRespondingId] = useState(null);
  const [evaluatingId, setEvaluatingId] = useState(null);

  useEffect(() => {
    fetchItts();
    const onUpdated = () => fetchItts();
    window.addEventListener('esclarecimentos-updated', onUpdated);
    return () => window.removeEventListener('esclarecimentos-updated', onUpdated);
  }, [userRole, userSector]);

  const fetchItts = async () => {
    try {
      const url = (userRole === 'ADMIN' || userRole === 'LEITURA') 
        ? '/api/itts' 
        : `/api/itts?setorId=${userSector}`;
      
      const [res, resResumo] = await Promise.all([
        axios.get(url),
        axios.get('/api/esclarecimentos/resumo-entidades?tipo=itt').catch(() => ({ data: {} }))
      ]);
      setItts(res.data);
      setFilteredItts(res.data);
      setResumoEsclarecimentos(resResumo.data || {});
    } catch (err) {
      console.error(err);
    }
  };

  useEffect(() => {
    if (search.trim() === '') {
      setFilteredItts(itts);
    } else {
      const lower = search.toLowerCase();
      setFilteredItts(itts.filter(i => 
        i.titulo.toLowerCase().includes(lower) || 
        (i.setor?.nome || '').toLowerCase().includes(lower)
      ));
    }
  }, [search, itts]);

  const getStatusBadge = (itt) => {
    const status = itt.status;
    const resumo = resumoEsclarecimentos[String(itt.id)];
    switch(status) {
      case 'VIGENTE': return <span className="badge badge-vigente"><CheckCircle size={12}/> Vigente</span>;
      case 'A_VENCER': return <span className="badge badge-a_vencer"><Clock size={12}/> A Vencer</span>;
      case 'VENCIDO': return <span className="badge badge-vencido"><AlertCircle size={12}/> Vencido</span>;
      case 'REVISADO': return <span className="badge badge-renovado"><CheckCircle size={12}/> Revisado</span>;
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
                  setHistoryTarget(itt);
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
                setHistoryTarget(itt);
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
    if (window.confirm(`Tem certeza que deseja excluir a ITT "${titulo}"?`)) {
      try {
        await axios.delete(`/api/itts/${id}`);
        setItts(itts.filter(i => i.id !== id));
      } catch (err) {
        console.error(err);
        alert('Erro ao excluir ITT.');
      }
    }
  };

  const handleSendAlert = async (id, titulo) => {
    if (window.confirm(`Deseja enviar um e-mail de alerta manual para a ITT "${titulo}"?`)) {
      try {
        await axios.post(`/api/itts/${id}/alert-manual`);
        alert('E-mail enviado com sucesso!');
      } catch (err) {
        console.error(err);
        alert(err.response?.data?.error || 'Erro ao enviar e-mail.');
      }
    }
  };

  const handleViewPdfs = (itt) => {
    if (!itt.anexos) {
      alert('Nenhum documento encontrado para esta ITT.');
      return;
    }

    const cacheBust = itt.atualizado_em ? `?v=${new Date(itt.atualizado_em).getTime()}` : '';
    setViewerData({
      title: `ITT: ${itt.titulo}`,
      documents: [
        {
          id: `itt-${itt.id}`,
          title: 'Versão Atual',
          url: `/api/itts/${itt.id}/anexo${cacheBust}`,
          isWord: itt.anexos.includes('msword') || itt.anexos.includes('wordprocessingml')
        }
      ]
    });
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
      <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div>
          <h1 style={{ fontSize: '1.8rem', fontWeight: 600 }}>Instruções Técnicas de Trabalho (ITT)</h1>
          <p style={{ color: 'var(--text-muted)', marginTop: '8px' }}>
            Visualize, pesquise, crie ou edite as ITTs cadastradas no sistema.
          </p>
        </div>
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
            <Plus size={18} /> Nova ITT
          </button>
        )}
      </header>

      <div style={{ background: 'rgba(59, 130, 246, 0.1)', border: '1px solid rgba(59, 130, 246, 0.3)', padding: '12px 16px', borderRadius: '8px', color: 'var(--text-main)', display: 'flex', alignItems: 'flex-start', gap: '12px' }}>
        <AlertCircle size={20} color="var(--primary)" style={{ flexShrink: 0, marginTop: '2px' }} />
        <div style={{ fontSize: '0.95rem' }}>
          <strong>Regra de Alertas Automáticos:</strong> O sistema enviará notificações por e-mail aos responsáveis aos <strong>90 e 60 dias</strong> antes da revisão/vencimento. A partir de <strong>30 dias</strong> antes do vencimento (inclusive caso a ITT expire), a cobrança será enviada <strong>diariamente</strong> de forma contínua até que a situação seja regularizada.
        </div>
      </div>

      <section className="glass-card" style={{ display: 'flex', gap: '12px', alignItems: 'center' }}>
        <Search size={20} color="var(--text-muted)" />
        <input 
          type="text" 
          placeholder="Pesquisar por título ou setor..." 
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          style={{
            background: 'transparent',
            border: 'none',
            color: 'var(--text-main)',
            outline: 'none',
            flex: 1,
            fontSize: '1rem',
            fontFamily: 'inherit'
          }}
        />
      </section>

      <section className="glass-card table-container">
        <table>
          <thead>
            <tr>
              <th>Título</th>
              <th>Setor Resp.</th>
              <th>Emissão</th>
              <th>Vencimento</th>
              <th>Status</th>
              <th>Última Atualização</th>
              <th style={{ textAlign: 'right' }}>Ações</th>
            </tr>
          </thead>
          <tbody>
            {filteredItts.map(i => (
              <tr key={i.id}>
                <td style={{ fontWeight: 500 }}>{i.titulo}</td>
                <td>{i.setor?.nome}</td>
                <td>{i.data_emissao ? new Date(i.data_emissao).toLocaleDateString('pt-BR', { timeZone: 'UTC' }) : '-'}</td>
                <td>{i.data_vigencia_fim ? new Date(i.data_vigencia_fim).toLocaleDateString('pt-BR', { timeZone: 'UTC' }) : 'Indeterminado'}</td>
                <td>{getStatusBadge(i)}</td>
                <td>
                  <span style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>
                    {i.atualizado_em ? new Date(i.atualizado_em).toLocaleDateString('pt-BR') : '-'}
                  </span>
                </td>
                <td style={{ textAlign: 'right' }}>
                  <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end', alignItems: 'center' }}>
                    {userRole === 'ADMIN' && i.status === 'EM_ESCLARECIMENTO' && resumoEsclarecimentos[String(i.id)]?.aguardandoAprovacaoId && (
                      <button
                        onClick={() => setEvaluatingId(resumoEsclarecimentos[String(i.id)].aguardandoAprovacaoId)}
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
                    {userRole === 'GESTOR' && i.status === 'EM_ESCLARECIMENTO' && resumoEsclarecimentos[String(i.id)]?.abertoId && (
                      <button
                        onClick={() => setRespondingId(resumoEsclarecimentos[String(i.id)].abertoId)}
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
                    {resumoEsclarecimentos[String(i.id)]?.totalHistorico > 0 && (
                      <button
                        onClick={() => setHistoryTarget(i)}
                        style={{ ...iconBtnStyle, color: '#8b5cf6' }}
                        title={`Histórico de Esclarecimentos (${resumoEsclarecimentos[String(i.id)].totalHistorico})`}
                      >
                        <History size={18} />
                      </button>
                    )}
                    {i.anexos && (
                      <button 
                        onClick={() => handleViewPdfs(i)}
                        style={{ ...iconBtnStyle, color: 'var(--primary)', textDecoration: 'none' }}
                        title="Visualizar Documento"
                      >
                        <FileText size={18} />
                      </button>
                    )}
                    {userRole === 'ADMIN' && (
                      <>
                        {i.status !== 'EM_ESCLARECIMENTO' && (
                          <button
                            onClick={() => setOpeningClarification(i)}
                            style={{ ...iconBtnStyle, color: '#8b5cf6' }}
                            title="Pedir Esclarecimento"
                          >
                            <MessageSquareWarning size={18} />
                          </button>
                        )}
                        <button 
                          onClick={() => setEditingItt(i)}
                          style={iconBtnStyle}
                          title="Editar"
                        >
                          <Edit size={18} />
                        </button>
                        <button 
                          onClick={() => handleSendAlert(i.id, i.titulo)}
                          style={{ ...iconBtnStyle, color: 'var(--warning)' }}
                          title="Enviar Alerta Manual"
                        >
                          <Mail size={18} />
                        </button>
                        <button 
                          onClick={() => handleDelete(i.id, i.titulo)}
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
            {filteredItts.length === 0 && (
              <tr>
                <td colSpan="7" style={{ textAlign: 'center', padding: '32px', color: 'var(--text-muted)' }}>
                  Nenhuma ITT encontrada.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </section>

      {editingItt && (
        <ModalEditarItt 
          itt={editingItt}
          onClose={() => setEditingItt(null)}
          onSave={() => {
            fetchItts();
          }}
        />
      )}
      {isCreating && (
        <ModalNovoItt 
          onClose={() => setIsCreating(false)}
          onSave={() => {
            fetchItts();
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
          entidadeTipo="itt"
          entidade={openingClarification}
          onClose={() => setOpeningClarification(null)}
          onSuccess={() => fetchItts()}
        />
      )}

      {historyTarget && (
        <ModalHistoricoEsclarecimentos
          entidadeTipo="itt"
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
          onSuccess={() => fetchItts()}
        />
      )}

      {evaluatingId && (
        <ModalAvaliarEsclarecimento
          esclarecimentoId={evaluatingId}
          onClose={() => setEvaluatingId(null)}
          onSuccess={() => fetchItts()}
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

export default Itts;
