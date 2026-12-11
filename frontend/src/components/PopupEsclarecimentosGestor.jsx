import React, { useEffect, useState, useCallback } from 'react';
import axios from 'axios';
import { BellRing, ChevronDown, ChevronUp, MessageSquare, Clock, AlertTriangle, CheckCircle2, RotateCcw, FileCheck2 } from 'lucide-react';
import ModalResponderEsclarecimento from './ModalResponderEsclarecimento';
import ModalDetalheRevisaoContratual from './ModalDetalheRevisaoContratual';

const PopupEsclarecimentosGestor = ({ userRole, userSetores = [], onCountChange, onRevisoesCountChange }) => {
  const [pendentes, setPendentes] = useState([]);
  const [aprovacoes, setAprovacoes] = useState([]);
  const [revisoesPendentes, setRevisoesPendentes] = useState([]);
  const [minimized, setMinimized] = useState(false);
  const [selectedEsclarecimento, setSelectedEsclarecimento] = useState(null);
  const [selectedRevisao, setSelectedRevisao] = useState(null);

  const fetchNotificacoes = useCallback(async () => {
    if (userRole !== 'GESTOR') {
      setPendentes([]);
      setAprovacoes([]);
      setRevisoesPendentes([]);
      if (onCountChange) onCountChange(0);
      if (onRevisoesCountChange) onRevisoesCountChange(0);
      return;
    }
    try {
      const [resEsc, resRev] = await Promise.all([
        axios.get('/api/esclarecimentos/notificacoes-gestor'),
        axios.get('/api/revisoes-contratuais/pendentes-gestor').catch(() => ({ data: [] }))
      ]);
      const items = Array.isArray(resEsc.data?.pendentes) ? resEsc.data.pendentes : [];
      const aprov = Array.isArray(resEsc.data?.aprovacoesRecentes) ? resEsc.data.aprovacoesRecentes : [];
      const revs = Array.isArray(resRev.data) ? resRev.data : [];
      setPendentes(items);
      setAprovacoes(aprov);
      setRevisoesPendentes(revs);
      if (onCountChange) onCountChange(items.length);
      if (onRevisoesCountChange) onRevisoesCountChange(revs.length);
    } catch (err) {
      console.error('Erro ao buscar notificações do gestor:', err);
    }
  }, [userRole, onCountChange, onRevisoesCountChange]);

  useEffect(() => {
    fetchNotificacoes();
    const interval = setInterval(fetchNotificacoes, 30000);
    const handleRefresh = () => fetchNotificacoes();
    window.addEventListener('esclarecimentos-updated', handleRefresh);
    window.addEventListener('revisoes-updated', handleRefresh);
    return () => {
      clearInterval(interval);
      window.removeEventListener('esclarecimentos-updated', handleRefresh);
      window.removeEventListener('revisoes-updated', handleRefresh);
    };
  }, [fetchNotificacoes]);

  const handleConfirmarLeituraAprovacao = async (id) => {
    try {
      await axios.post(`/api/esclarecimentos/${id}/confirmar-leitura-aprovacao`);
      setAprovacoes(prev => prev.filter(a => a.id !== id));
    } catch (err) {
      console.error('Erro ao confirmar leitura de aprovação:', err);
    }
  };

  const totalPendencias = pendentes.length + revisoesPendentes.length;

  if (userRole !== 'GESTOR' || (totalPendencias === 0 && aprovacoes.length === 0)) {
    return null;
  }

  return (
    <>
      <div
        className="print-hide"
        style={{
          position: 'fixed',
          bottom: '20px',
          right: '20px',
          zIndex: 9999,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'flex-end',
          gap: '12px',
          maxWidth: 'calc(100vw - 32px)'
        }}
      >
        {/* Avisos de Esclarecimentos Aprovados pelo Admin */}
        {aprovacoes.map((aprov) => (
          <div
            key={`aprov-${aprov.id}`}
            style={{
              width: '390px',
              maxWidth: '100%',
              borderRadius: '14px',
              background: 'var(--bg-color)',
              border: '2px solid #10B981',
              boxShadow: '0 10px 28px rgba(16, 185, 129, 0.3), 0 4px 12px rgba(0,0,0,0.25)',
              overflow: 'hidden'
            }}
          >
            <div style={{
              background: 'linear-gradient(135deg, #10B981, #059669)',
              color: '#fff',
              padding: '10px 14px',
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              fontWeight: 700,
              fontSize: '0.9rem'
            }}>
              <CheckCircle2 size={18} />
              <span>Esclarecimento Aprovado!</span>
            </div>
            <div style={{ padding: '12px 14px', display: 'flex', flexDirection: 'column', gap: '8px', fontSize: '0.84rem' }}>
              <div>
                <strong>{aprov.entidade_nome}</strong> ({aprov.entidade_modulo_label})
              </div>
              <div style={{ color: 'var(--text-muted)' }}>
                Aprovado por <strong>{aprov.aprovado_por || 'Administrador'}</strong>
                {aprov.data_aprovacao ? ` em ${new Date(aprov.data_aprovacao).toLocaleString('pt-BR')}` : ''}.
              </div>
              {aprov.observacao_aprovacao && (
                <div style={{
                  background: 'rgba(16, 185, 129, 0.08)',
                  border: '1px solid rgba(16, 185, 129, 0.25)',
                  borderRadius: '6px',
                  padding: '8px 10px',
                  fontSize: '0.82rem',
                  whiteSpace: 'pre-wrap'
                }}>
                  {aprov.observacao_aprovacao}
                </div>
              )}
              <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                <button
                  type="button"
                  onClick={() => handleConfirmarLeituraAprovacao(aprov.id)}
                  style={{
                    background: '#10B981',
                    color: '#fff',
                    border: 'none',
                    padding: '6px 14px',
                    borderRadius: '6px',
                    fontWeight: 600,
                    fontSize: '0.8rem',
                    cursor: 'pointer'
                  }}
                >
                  Ciente / OK
                </button>
              </div>
            </div>
          </div>
        ))}

        {/* Pop-up persistente de Pendências Abertas (Esclarecimentos + Pareceres de Revisão Contratual) */}
        {totalPendencias > 0 && (
          <div
            style={{
              width: minimized ? 'auto' : '390px',
              maxWidth: '100%',
              borderRadius: '14px',
              background: 'var(--bg-color)',
              border: '2px solid #7c3aed',
              boxShadow: '0 14px 38px rgba(124, 58, 237, 0.35), 0 4px 16px rgba(0, 0, 0, 0.35)',
              overflow: 'hidden',
              transition: 'all 0.2s ease'
            }}
          >
            <div
              onClick={() => setMinimized(!minimized)}
              style={{
                background: 'linear-gradient(135deg, #7c3aed, #4f46e5)',
                color: '#fff',
                padding: '12px 16px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '12px',
                cursor: 'pointer',
                userSelect: 'none'
              }}
              title={minimized ? 'Clique para expandir pendências' : 'Clique para minimizar'}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <BellRing size={19} />
                <div>
                  <div style={{ fontWeight: 700, fontSize: '0.92rem', lineHeight: 1.2 }}>
                    {totalPendencias} {totalPendencias === 1 ? 'Pendência Ativa' : 'Pendências Ativas'}
                  </div>
                  {!minimized && (
                    <div style={{ fontSize: '0.74rem', opacity: 0.9 }}>
                      {pendentes.length > 0 && `${pendentes.length} esclarecimento(s)`}
                      {pendentes.length > 0 && revisoesPendentes.length > 0 && ' • '}
                      {revisoesPendentes.length > 0 && `${revisoesPendentes.length} parecer(es) contratual`}
                    </div>
                  )}
                </div>
              </div>

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setMinimized(!minimized);
                }}
                style={{
                  background: 'rgba(255,255,255,0.2)',
                  border: 'none',
                  color: '#fff',
                  borderRadius: '6px',
                  padding: '4px 6px',
                  display: 'flex',
                  alignItems: 'center',
                  cursor: 'pointer'
                }}
                title={minimized ? 'Expandir' : 'Minimizar'}
              >
                {minimized ? <ChevronUp size={17} /> : <ChevronDown size={17} />}
              </button>
            </div>

            {!minimized && (
              <div
                style={{
                  maxHeight: '340px',
                  overflowY: 'auto',
                  padding: '12px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '10px'
                }}
              >
                {pendentes.map((item) => {
                  const foiReprovado = (item.total_reprovacoes || 0) > 0;
                  return (
                    <div
                      key={item.id}
                      style={{
                        border: `1px solid ${foiReprovado ? 'rgba(239, 68, 68, 0.45)' : 'var(--panel-border)'}`,
                        borderRadius: '10px',
                        padding: '12px',
                        background: foiReprovado ? 'rgba(239, 68, 68, 0.05)' : 'var(--panel-bg)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '8px'
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                          <span style={{
                            fontSize: '0.72rem',
                            fontWeight: 700,
                            padding: '2px 8px',
                            borderRadius: '999px',
                            background: 'rgba(124, 58, 237, 0.14)',
                            color: '#8b5cf6'
                          }}>
                            {item.entidade_modulo_label}
                          </span>
                          {foiReprovado && (
                            <span style={{
                              fontSize: '0.7rem',
                              fontWeight: 700,
                              padding: '2px 7px',
                              borderRadius: '999px',
                              background: 'rgba(239, 68, 68, 0.15)',
                              color: '#ef4444',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '3px'
                            }}>
                              <RotateCcw size={10} /> Reprovado (Rodada {item.total_rodadas})
                            </span>
                          )}
                        </div>
                        <span style={{ fontSize: '0.75rem', color: 'var(--warning)', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                          <Clock size={12} />
                          {item.dias_em_aberto === 0 ? 'Hoje' : `${item.dias_em_aberto} dia(s)`}
                        </span>
                      </div>

                      <div style={{ fontWeight: 600, fontSize: '0.9rem', color: 'var(--text-main)' }}>
                        {item.entidade_nome}
                      </div>

                      <div
                        style={{
                          fontSize: '0.82rem',
                          color: 'var(--text-muted)',
                          lineHeight: 1.4,
                          display: '-webkit-box',
                          WebkitLineClamp: 2,
                          WebkitBoxOrient: 'vertical',
                          overflow: 'hidden'
                        }}
                        title={item.descricao_solicitacao}
                      >
                        {item.descricao_solicitacao}
                      </div>

                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '2px' }}>
                        <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: '4px' }}>
                          {item.resposta_gestor && !foiReprovado ? (
                            <span style={{ color: 'var(--warning)', display: 'inline-flex', alignItems: 'center', gap: '3px' }}>
                              <AlertTriangle size={12} /> Resposta parcial salva
                            </span>
                          ) : (
                            <span>{item.setor_nome}</span>
                          )}
                        </div>

                        <button
                          type="button"
                          onClick={() => setSelectedEsclarecimento(item)}
                          style={{
                            background: foiReprovado ? '#dc2626' : '#7c3aed',
                            color: '#fff',
                            border: 'none',
                            padding: '6px 12px',
                            borderRadius: '6px',
                            fontSize: '0.8rem',
                            fontWeight: 600,
                            cursor: 'pointer',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '6px'
                          }}
                        >
                          <MessageSquare size={14} /> Responder
                        </button>
                      </div>
                    </div>
                  );
                })}

                {/* Revisões Contratuais aguardando parecer do setor do Gestor */}
                {revisoesPendentes.map((revItem) => {
                  const vencido = revItem.dias_para_prazo !== null && revItem.dias_para_prazo < 0;
                  return (
                    <div
                      key={`rev-${revItem.etapaId}`}
                      style={{
                        border: `1px solid ${vencido ? 'rgba(239,68,68,0.45)' : 'rgba(79,70,229,0.35)'}`,
                        borderRadius: '10px',
                        padding: '12px',
                        background: 'rgba(79, 70, 229, 0.05)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '8px'
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                        <span style={{
                          fontSize: '0.72rem',
                          fontWeight: 700,
                          padding: '2px 8px',
                          borderRadius: '999px',
                          background: 'rgba(79, 70, 229, 0.16)',
                          color: 'var(--primary)'
                        }}>
                          Elaboração e Revisão Contratual • {revItem.codigo_etapa}
                        </span>
                        {revItem.dias_para_prazo !== null && (
                          <span style={{ fontSize: '0.74rem', color: vencido ? 'var(--danger)' : 'var(--warning)', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                            <Clock size={12} />
                            {vencido ? `Vencido há ${Math.abs(revItem.dias_para_prazo)}d` : (revItem.dias_para_prazo === 0 ? 'Vence hoje' : `${revItem.dias_para_prazo}d p/ prazo`)}
                          </span>
                        )}
                      </div>

                      <div style={{ fontWeight: 600, fontSize: '0.9rem', color: 'var(--text-main)' }}>
                        {revItem.numero_processo} — {revItem.contraparte}
                      </div>

                      <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
                        {revItem.objeto_resumido}
                      </div>

                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <span style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                          Minuta v{revItem.versao_minuta_atual} • Rodada {revItem.rodada}
                        </span>
                        <button
                          type="button"
                          onClick={() => setSelectedRevisao({ id: revItem.revisaoId, tab: revItem.codigo_etapa })}
                          style={{
                            background: '#4f46e5',
                            color: '#fff',
                            border: 'none',
                            padding: '6px 12px',
                            borderRadius: '6px',
                            fontSize: '0.8rem',
                            fontWeight: 600,
                            cursor: 'pointer',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '6px'
                          }}
                        >
                          <FileCheck2 size={14} /> Dar Parecer
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      {selectedEsclarecimento && (
        <ModalResponderEsclarecimento
          esclarecimentoId={selectedEsclarecimento.id}
          initialData={selectedEsclarecimento}
          onClose={() => setSelectedEsclarecimento(null)}
          onSuccess={() => {
            fetchNotificacoes();
          }}
        />
      )}

      {selectedRevisao && (
        <ModalDetalheRevisaoContratual
          revisaoId={selectedRevisao.id}
          initialTab={selectedRevisao.tab}
          userRole={userRole}
          userSetores={userSetores}
          onClose={() => setSelectedRevisao(null)}
          onUpdated={() => {
            fetchNotificacoes();
          }}
        />
      )}
    </>
  );
};

export default PopupEsclarecimentosGestor;
