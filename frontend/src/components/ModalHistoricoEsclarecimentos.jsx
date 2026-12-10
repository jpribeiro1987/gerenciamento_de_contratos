import React, { useEffect, useState } from 'react';
import axios from 'axios';
import { X, MessageSquarePlus, Mail, CheckCircle2, Clock, Send, AlertCircle, ShieldCheck, RotateCcw } from 'lucide-react';
import { AnexosGallery } from './AnexosUploader';

function formatHoras(horas) {
  if (horas === null || horas === undefined) return '-';
  if (horas < 1) return `${Math.round(horas * 60)} min`;
  if (horas < 24) return `${Number(horas).toFixed(1)} h`;
  const dias = Math.floor(horas / 24);
  const resto = Math.round(horas % 24);
  return resto > 0 ? `${dias}d ${resto}h` : `${dias}d`;
}

const INTERACAO_LABELS = {
  SOLICITACAO_INICIAL: { label: 'Solicitação Inicial (Admin)', color: '#8b5cf6', bg: 'rgba(124, 58, 237, 0.06)', border: 'rgba(124, 58, 237, 0.25)' },
  RESPOSTA_PARCIAL: { label: 'Resposta Parcial (Gestor)', color: '#f59e0b', bg: 'rgba(245, 158, 11, 0.06)', border: 'rgba(245, 158, 11, 0.28)' },
  ENVIO_APROVACAO: { label: 'Resposta Enviada para Aprovação (Gestor)', color: '#2563eb', bg: 'rgba(37, 99, 235, 0.07)', border: 'rgba(37, 99, 235, 0.3)' },
  REPROVACAO: { label: 'Reprovado — Nova Solicitação de Esclarecimento (Admin)', color: '#ef4444', bg: 'rgba(239, 68, 68, 0.08)', border: 'rgba(239, 68, 68, 0.35)' },
  APROVACAO: { label: 'Aprovado e Encerrado (Admin)', color: '#10b981', bg: 'rgba(16, 185, 129, 0.08)', border: 'rgba(16, 185, 129, 0.35)' },
  ENCERRAMENTO: { label: 'Encerrado pelo Gestor', color: '#10b981', bg: 'rgba(16, 185, 129, 0.08)', border: 'rgba(16, 185, 129, 0.35)' }
};

const ModalHistoricoEsclarecimentos = ({
  entidadeTipo,
  entidade,
  userRole,
  onClose,
  onAbrirNovo,
  onResponder,
  onAvaliar
}) => {
  const [loading, setLoading] = useState(true);
  const [historico, setHistorico] = useState([]);
  const [entidadeInfo, setEntidadeInfo] = useState(null);
  const [sendingManualId, setSendingManualId] = useState(null);
  const [error, setError] = useState('');

  const fetchHistorico = async () => {
    if (!entidade) return;
    setLoading(true);
    setError('');
    try {
      const res = await axios.get(`/api/esclarecimentos/entidade/${entidadeTipo}/${entidade.id}`);
      setEntidadeInfo(res.data.entidade);
      setHistorico(res.data.esclarecimentos || []);
    } catch (err) {
      console.error(err);
      setError(err.response?.data?.error || 'Erro ao carregar histórico de esclarecimentos.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchHistorico();
  }, [entidadeTipo, entidade?.id]);

  if (!entidade) return null;

  const emAndamento = historico.find(h => h.status === 'aberto' || h.status === 'aguardando_aprovacao');
  const aberto = historico.find(h => h.status === 'aberto');
  const aguardando = historico.find(h => h.status === 'aguardando_aprovacao');
  const nomeItem = entidadeInfo?.nome || entidade.empresa || entidade.titulo || `Registro #${entidade.id}`;

  const handleCobrarManual = async (escId) => {
    if (!window.confirm('Deseja reenviar agora um e-mail de cobrança para este esclarecimento?')) return;
    setSendingManualId(escId);
    try {
      const res = await axios.post(`/api/esclarecimentos/${escId}/cobrar-manual`);
      alert(res.data.message || 'Cobrança enviada com sucesso!');
      fetchHistorico();
    } catch (err) {
      alert(err.response?.data?.error || 'Erro ao enviar cobrança manual.');
    } finally {
      setSendingManualId(null);
    }
  };

  const renderStatusBadge = (esc) => {
    if (esc.status === 'aberto') {
      return <span className="badge badge-esclarecimento"><Clock size={12} /> Aberto ({esc.dias_em_aberto}d)</span>;
    }
    if (esc.status === 'aguardando_aprovacao') {
      return <span className="badge badge-aguardando-aprovacao"><ShieldCheck size={12} /> Aguardando Aprovação</span>;
    }
    return <span className="badge badge-vigente"><CheckCircle2 size={12} /> Aprovado / Encerrado</span>;
  };

  return (
    <div style={overlayStyle}>
      <div className="glass-card" style={modalStyle}>
        <div className="flex-between" style={{ marginBottom: '20px', gap: '12px', flexWrap: 'wrap' }}>
          <div>
            <h2 style={{ fontSize: '1.3rem', margin: 0 }}>Histórico e Trâmite de Esclarecimentos</h2>
            <div style={{ fontSize: '0.88rem', color: 'var(--text-muted)', marginTop: '4px' }}>
              {entidadeInfo?.moduloLabel || entidadeTipo} • <strong>{nomeItem}</strong>
              {entidadeInfo?.setorNome ? ` (${entidadeInfo.setorNome})` : ''}
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
            {userRole === 'ADMIN' && !emAndamento && onAbrirNovo && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onAbrirNovo(entidade);
                }}
                style={{
                  background: '#7c3aed',
                  color: '#fff',
                  border: 'none',
                  padding: '8px 14px',
                  borderRadius: '8px',
                  fontWeight: 600,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                  fontSize: '0.86rem'
                }}
              >
                <MessageSquarePlus size={16} /> Abrir Novo Pedido
              </button>
            )}
            {userRole === 'ADMIN' && aguardando && onAvaliar && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onAvaliar(aguardando);
                }}
                style={{
                  background: '#2563eb',
                  color: '#fff',
                  border: 'none',
                  padding: '8px 14px',
                  borderRadius: '8px',
                  fontWeight: 600,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                  fontSize: '0.86rem'
                }}
              >
                <ShieldCheck size={16} /> Aprovar / Reprovar
              </button>
            )}
            {userRole === 'GESTOR' && aberto && onResponder && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onResponder(aberto);
                }}
                style={{
                  background: '#10B981',
                  color: '#fff',
                  border: 'none',
                  padding: '8px 14px',
                  borderRadius: '8px',
                  fontWeight: 600,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                  fontSize: '0.86rem'
                }}
              >
                <Send size={15} /> Responder Pendência
              </button>
            )}
            <button type="button" onClick={onClose} style={closeBtnStyle}><X size={22} /></button>
          </div>
        </div>

        {error && (
          <div style={{ padding: '12px', borderRadius: '8px', background: 'rgba(239,68,68,0.12)', color: 'var(--danger)', marginBottom: '16px' }}>
            {error}
          </div>
        )}

        {loading ? (
          <div style={{ textAlign: 'center', padding: '36px', color: 'var(--text-muted)' }}>
            Carregando histórico...
          </div>
        ) : historico.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '36px', color: 'var(--text-muted)' }}>
            Nenhum pedido de esclarecimento registrado para este item até o momento.
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
            {historico.map((esc) => {
              const isAberto = esc.status === 'aberto';
              const isAguardando = esc.status === 'aguardando_aprovacao';
              const hasTimeline = Array.isArray(esc.historico_interacoes) && esc.historico_interacoes.length > 0;

              return (
                <div
                  key={esc.id}
                  style={{
                    border: `1px solid ${isAguardando ? 'rgba(37,99,235,0.45)' : (isAberto ? 'rgba(124,58,237,0.45)' : 'var(--panel-border)')}`,
                    borderRadius: '12px',
                    padding: '18px',
                    background: isAguardando ? 'rgba(37,99,235,0.04)' : (isAberto ? 'rgba(124,58,237,0.05)' : 'rgba(0,0,0,0.06)'),
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '14px'
                  }}
                >
                  {/* Cabeçalho da thread */}
                  <div className="flex-between" style={{ flexWrap: 'wrap', gap: '8px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                      <strong style={{ fontSize: '0.95rem' }}>Solicitação #{esc.id}</strong>
                      {renderStatusBadge(esc)}
                      <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                        • {esc.total_rodadas || 1} rodada(s)
                      </span>
                      {(esc.total_reprovacoes || 0) > 0 && (
                        <span style={{ fontSize: '0.8rem', color: 'var(--danger)', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: '3px' }}>
                          <RotateCcw size={12} /> {esc.total_reprovacoes} reprovação(ões)
                        </span>
                      )}
                      <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                        • {esc.total_cobrancas_enviadas} cobrança(s)
                      </span>
                      {esc.tempo_ciclo_total_horas !== null && (
                        <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                          • Ciclo total: <strong>{formatHoras(esc.tempo_ciclo_total_horas)}</strong>
                        </span>
                      )}
                      {(esc.tempo_analise_admin_horas || 0) > 0 && (
                        <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                          • Análise Admin: <strong>{formatHoras(esc.tempo_analise_admin_horas)}</strong>
                        </span>
                      )}
                    </div>

                    <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                      {userRole === 'ADMIN' && isAguardando && onAvaliar && (
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onAvaliar(esc);
                          }}
                          style={{
                            background: '#2563eb',
                            color: '#fff',
                            border: 'none',
                            padding: '6px 12px',
                            borderRadius: '6px',
                            cursor: 'pointer',
                            fontSize: '0.8rem',
                            fontWeight: 600,
                            display: 'flex',
                            alignItems: 'center',
                            gap: '6px'
                          }}
                        >
                          <ShieldCheck size={14} /> Aprovar / Reprovar
                        </button>
                      )}
                      {userRole === 'ADMIN' && isAberto && (
                        <button
                          type="button"
                          onClick={() => handleCobrarManual(esc.id)}
                          disabled={sendingManualId === esc.id}
                          style={{
                            background: 'rgba(245, 158, 11, 0.14)',
                            color: 'var(--warning)',
                            border: '1px solid rgba(245, 158, 11, 0.35)',
                            padding: '6px 12px',
                            borderRadius: '6px',
                            cursor: 'pointer',
                            fontSize: '0.8rem',
                            fontWeight: 600,
                            display: 'flex',
                            alignItems: 'center',
                            gap: '6px'
                          }}
                        >
                          <Mail size={14} />
                          {sendingManualId === esc.id ? 'Enviando...' : 'Reenviar Cobrança Agora'}
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Timeline completa do trâmite (quando existir) ou visualização clássica */}
                  {hasTimeline ? (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                      {/* Se não começa com SOLICITACAO_INICIAL (registros criados antes da v2), exibir bloco inicial */}
                      {esc.historico_interacoes[0]?.tipo !== 'SOLICITACAO_INICIAL' && (
                        <div style={subBlockStyle}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8rem', color: 'var(--text-muted)', marginBottom: '6px', flexWrap: 'wrap', gap: '6px' }}>
                            <span><strong>Solicitação Inicial — {esc.solicitado_por}</strong></span>
                            <span>{new Date(esc.data_solicitacao).toLocaleString('pt-BR')}</span>
                          </div>
                          <div style={{ whiteSpace: 'pre-wrap', fontSize: '0.92rem', lineHeight: 1.5, marginBottom: esc.anexos_solicitacao?.length ? '10px' : 0 }}>
                            {esc.descricao_solicitacao}
                          </div>
                          {esc.anexos_solicitacao?.length > 0 && <AnexosGallery anexos={esc.anexos_solicitacao} />}
                        </div>
                      )}

                      {esc.historico_interacoes.map((ev, idx) => {
                        const meta = INTERACAO_LABELS[ev.tipo] || {
                          label: ev.tipo,
                          color: 'var(--primary)',
                          bg: 'rgba(0,0,0,0.06)',
                          border: 'var(--panel-border)'
                        };
                        return (
                          <div
                            key={idx}
                            style={{
                              padding: '12px 14px',
                              borderRadius: '8px',
                              border: `1px solid ${meta.border}`,
                              background: meta.bg
                            }}
                          >
                            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8rem', marginBottom: '6px', flexWrap: 'wrap', gap: '6px' }}>
                              <span style={{ color: meta.color, fontWeight: 700 }}>
                                {meta.label}{ev.rodada ? ` • Rodada ${ev.rodada}` : ''}
                              </span>
                              <span style={{ color: 'var(--text-muted)' }}>
                                {ev.autor} • {ev.data ? new Date(ev.data).toLocaleString('pt-BR') : ''}
                              </span>
                            </div>
                            <div style={{ whiteSpace: 'pre-wrap', fontSize: '0.92rem', lineHeight: 1.5, marginBottom: ev.anexos?.length ? '10px' : 0 }}>
                              {ev.texto}
                            </div>
                            {ev.anexos?.length > 0 && (
                              <AnexosGallery anexos={ev.anexos} />
                            )}
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <>
                      <div style={subBlockStyle}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8rem', color: 'var(--text-muted)', marginBottom: '6px', flexWrap: 'wrap', gap: '6px' }}>
                          <span><strong>Solicitado por:</strong> {esc.solicitado_por}</span>
                          <span>{new Date(esc.data_solicitacao).toLocaleString('pt-BR')}</span>
                        </div>
                        <div style={{ whiteSpace: 'pre-wrap', fontSize: '0.92rem', lineHeight: 1.5, marginBottom: esc.anexos_solicitacao?.length ? '10px' : 0 }}>
                          {esc.descricao_solicitacao}
                        </div>
                        {esc.anexos_solicitacao?.length > 0 && <AnexosGallery anexos={esc.anexos_solicitacao} />}
                      </div>

                      {esc.resposta_gestor ? (
                        <div style={{ ...subBlockStyle, borderColor: 'rgba(16, 185, 129, 0.3)', background: 'rgba(16, 185, 129, 0.05)' }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8rem', color: 'var(--text-muted)', marginBottom: '6px', flexWrap: 'wrap', gap: '6px' }}>
                            <span><strong>Resposta do Gestor:</strong> {esc.respondido_por || '-'}</span>
                            <span>{esc.data_resposta ? new Date(esc.data_resposta).toLocaleString('pt-BR') : ''}</span>
                          </div>
                          <div style={{ whiteSpace: 'pre-wrap', fontSize: '0.92rem', lineHeight: 1.5, marginBottom: esc.anexos_resposta?.length ? '10px' : 0 }}>
                            {esc.resposta_gestor}
                          </div>
                          {esc.anexos_resposta?.length > 0 && <AnexosGallery anexos={esc.anexos_resposta} />}
                        </div>
                      ) : (
                        <div style={{ fontSize: '0.84rem', color: 'var(--text-muted)', fontStyle: 'italic' }}>
                          Aguardando resposta do gestor...
                        </div>
                      )}
                    </>
                  )}

                  {/* Log de disparos de cobrança / notificações */}
                  {esc.cobrancas && esc.cobrancas.length > 0 && (
                    <details style={{ fontSize: '0.82rem' }}>
                      <summary style={{ cursor: 'pointer', color: 'var(--text-muted)', fontWeight: 600 }}>
                        Log de envios de e-mail ({esc.cobrancas.length})
                      </summary>
                      <div style={{ marginTop: '8px', display: 'flex', flexDirection: 'column', gap: '6px' }}>
                        {esc.cobrancas.map((log) => (
                          <div
                            key={log.id}
                            style={{
                              display: 'flex',
                              justifyContent: 'space-between',
                              alignItems: 'center',
                              gap: '8px',
                              padding: '6px 10px',
                              borderRadius: '6px',
                              background: 'rgba(0,0,0,0.08)',
                              flexWrap: 'wrap'
                            }}
                          >
                            <span>
                              <strong>{log.tipo_envio}</strong> • {new Date(log.enviado_em).toLocaleString('pt-BR')} • Para: {log.destinatarios}
                            </span>
                            {log.status_envio === 'SUCESSO' ? (
                              <span style={{ color: 'var(--success)', fontWeight: 600 }}>Enviado</span>
                            ) : (
                              <span style={{ color: 'var(--danger)', display: 'inline-flex', alignItems: 'center', gap: '4px' }} title={log.erro || ''}>
                                <AlertCircle size={12} /> Erro: {log.erro || 'Falha'}
                              </span>
                            )}
                          </div>
                        ))}
                      </div>
                    </details>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};

const overlayStyle = {
  position: 'fixed',
  inset: 0,
  background: 'rgba(0,0,0,0.65)',
  backdropFilter: 'blur(4px)',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  zIndex: 10500,
  padding: '16px'
};

const modalStyle = {
  width: '100%',
  maxWidth: '860px',
  background: 'var(--bg-color)',
  padding: '28px',
  maxHeight: '92vh',
  overflowY: 'auto'
};

const closeBtnStyle = {
  background: 'transparent',
  border: 'none',
  color: 'var(--text-main)',
  cursor: 'pointer',
  padding: '4px'
};

const subBlockStyle = {
  padding: '12px 14px',
  borderRadius: '8px',
  border: '1px solid var(--panel-border)',
  background: 'rgba(0,0,0,0.06)'
};

export default ModalHistoricoEsclarecimentos;
