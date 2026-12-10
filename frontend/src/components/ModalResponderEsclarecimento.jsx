import React, { useEffect, useState } from 'react';
import axios from 'axios';
import { X, Send, Save, Clock, Mail, AlertTriangle, FileText, RotateCcw } from 'lucide-react';
import AnexosUploader, { AnexosGallery } from './AnexosUploader';

const ModalResponderEsclarecimento = ({ esclarecimentoId, initialData = null, onClose, onSuccess }) => {
  const [data, setData] = useState(initialData);
  const [loadingFetch, setLoadingFetch] = useState(!initialData);
  const [resposta, setResposta] = useState('');
  const [files, setFiles] = useState([]);
  const [submittingMode, setSubmittingMode] = useState(null); // 'parcial' | 'encerrar'
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    const targetId = esclarecimentoId || initialData?.id;
    if (!targetId) return;

    setLoadingFetch(true);
    axios.get(`/api/esclarecimentos/${targetId}`)
      .then((res) => {
        if (!active) return;
        setData(res.data);
      })
      .catch((err) => {
        if (!active) return;
        setError(err.response?.data?.error || 'Erro ao carregar detalhes do esclarecimento.');
      })
      .finally(() => {
        if (active) setLoadingFetch(false);
      });

    return () => { active = false; };
  }, [esclarecimentoId, initialData?.id]);

  const handleSubmit = async (encerrar) => {
    if (!resposta.trim()) {
      setError('Preencha o texto da resposta antes de enviar.');
      return;
    }

    if (encerrar) {
      const ok = window.confirm(
        'Enviar resposta final para APROVAÇÃO do Administrador?\n\n' +
        '• A pendência sairá do seu pop-up e as cobranças diárias ficarão pausadas enquanto o Administrador avalia.\n' +
        '• Se APROVADA, o esclarecimento será encerrado, o status anterior será restaurado e você será avisado.\n' +
        '• Se NÃO APROVADA, retornará como pendência com uma nova descrição detalhada.'
      );
      if (!ok) return;
    }

    setSubmittingMode(encerrar ? 'encerrar' : 'parcial');
    setError('');

    try {
      const formData = new FormData();
      formData.append('resposta_gestor', resposta.trim());
      formData.append('encerrar', encerrar ? 'true' : 'false');

      for (const item of files) {
        const safeName = item.file.name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9.\-_ ]/g, '_');
        formData.append('anexos', item.file, safeName);
      }

      const res = await axios.post(`/api/esclarecimentos/${data.id}/responder`, formData);
      window.dispatchEvent(new Event('esclarecimentos-updated'));

      if (encerrar) {
        alert('Resposta enviada para aprovação do Administrador! As cobranças diárias estão pausadas aguardando a avaliação.');
      } else {
        alert('Resposta parcial salva! O esclarecimento permanece aberto e as cobranças diárias continuam ativas.');
      }

      if (onSuccess) onSuccess(res.data);
      onClose();
    } catch (err) {
      console.error(err);
      setError(err.response?.data?.error || 'Erro ao enviar resposta.');
    } finally {
      setSubmittingMode(null);
    }
  };

  return (
    <div style={overlayStyle}>
      <div className="glass-card" style={modalStyle}>
        <div className="flex-between" style={{ marginBottom: '18px' }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
              <span className="badge badge-esclarecimento">Em Esclarecimento</span>
              {data && (
                <span style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                  {data.entidade_modulo_label} • Setor: <strong>{data.setor_nome}</strong>
                </span>
              )}
            </div>
            <h2 style={{ fontSize: '1.3rem', margin: '6px 0 0' }}>
              {data ? data.entidade_nome : 'Carregando esclarecimento...'}
            </h2>
          </div>
          <button type="button" onClick={onClose} style={closeBtnStyle}><X size={22} /></button>
        </div>

        {loadingFetch && !data ? (
          <div style={{ padding: '32px', textAlign: 'center', color: 'var(--text-muted)' }}>
            Carregando dados da solicitação...
          </div>
        ) : data ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
            {/* Metadados da pendência */}
            <div style={{
              display: 'flex',
              flexWrap: 'wrap',
              gap: '16px',
              padding: '12px 14px',
              borderRadius: '10px',
              background: 'rgba(124, 58, 237, 0.08)',
              border: '1px solid rgba(124, 58, 237, 0.25)',
              fontSize: '0.85rem'
            }}>
              <div>
                <span style={{ color: 'var(--text-muted)' }}>Solicitado por: </span>
                <strong>{data.solicitado_por}</strong>
              </div>
              <div>
                <span style={{ color: 'var(--text-muted)' }}>Aberto em: </span>
                <strong>{new Date(data.data_solicitacao).toLocaleString('pt-BR')}</strong>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '4px', color: 'var(--warning)' }}>
                <Clock size={14} />
                <strong>{data.dias_em_aberto === 0 ? 'Aberto hoje' : `${data.dias_em_aberto} dia(s) em aberto`}</strong>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '4px', color: 'var(--primary)' }}>
                <Mail size={14} />
                <strong>{data.total_cobrancas_enviadas} cobrança(s) enviada(s)</strong>
              </div>
              {(data.total_rodadas || 1) > 1 && (
                <div style={{ display: 'flex', alignItems: 'center', gap: '4px', color: 'var(--danger)' }}>
                  <RotateCcw size={14} />
                  <strong>Rodada {data.total_rodadas} ({data.total_reprovacoes} reprovação(ões))</strong>
                </div>
              )}
            </div>

            {(data.total_reprovacoes || 0) > 0 && (
              <div style={{
                padding: '12px 14px',
                borderRadius: '10px',
                background: 'rgba(239, 68, 68, 0.1)',
                border: '1px solid rgba(239, 68, 68, 0.35)',
                color: 'var(--danger)',
                fontSize: '0.88rem',
                display: 'flex',
                alignItems: 'flex-start',
                gap: '10px'
              }}>
                <RotateCcw size={18} style={{ flexShrink: 0, marginTop: '2px' }} />
                <div>
                  <strong>Resposta anterior não aprovada pelo Administrador (Rodada {data.total_rodadas}).</strong>
                  <div style={{ color: 'var(--text-main)', marginTop: '2px', fontSize: '0.84rem' }}>
                    Leia atentamente a nova descrição detalhada e os anexos abaixo e envie um novo esclarecimento para aprovação.
                  </div>
                </div>
              </div>
            )}

            {/* Solicitação do Admin */}
            <div style={sectionBoxStyle}>
              <div style={sectionTitleStyle}>
                <AlertTriangle size={15} color="#8b5cf6" />
                Pedido de Esclarecimento do Administrador
              </div>
              <div style={{ whiteSpace: 'pre-wrap', lineHeight: 1.55, fontSize: '0.94rem', marginBottom: '12px' }}>
                {data.descricao_solicitacao}
              </div>
              <div style={{ fontSize: '0.82rem', fontWeight: 600, color: 'var(--text-muted)', marginBottom: '8px' }}>
                Anexos e Prints da Solicitação ({data.anexos_solicitacao?.length || 0})
              </div>
              <AnexosGallery anexos={data.anexos_solicitacao} emptyText="O administrador não anexou arquivos nesta solicitação." />
            </div>

            {/* Histórico de respostas parciais anteriores */}
            {data.historico_interacoes && data.historico_interacoes.length > 0 && (
              <div style={sectionBoxStyle}>
                <div style={sectionTitleStyle}>
                  <FileText size={15} color="var(--primary)" />
                  Respostas Parciais Registradas Anteriormente ({data.historico_interacoes.length})
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  {data.historico_interacoes.map((interacao, idx) => (
                    <div
                      key={idx}
                      style={{
                        padding: '10px 12px',
                        borderRadius: '8px',
                        background: 'rgba(0,0,0,0.08)',
                        border: '1px solid var(--panel-border)'
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8rem', color: 'var(--text-muted)', marginBottom: '6px' }}>
                        <strong>{interacao.autor}</strong>
                        <span>{new Date(interacao.data).toLocaleString('pt-BR')}</span>
                      </div>
                      <div style={{ whiteSpace: 'pre-wrap', fontSize: '0.9rem', marginBottom: interacao.anexos?.length ? '8px' : 0 }}>
                        {interacao.texto}
                      </div>
                      {interacao.anexos?.length > 0 && (
                        <AnexosGallery anexos={interacao.anexos} />
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Formulário de Resposta do Gestor */}
            {data.status === 'aberto' ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                {error && (
                  <div style={{ padding: '10px 14px', borderRadius: '8px', background: 'rgba(239,68,68,0.12)', border: '1px solid rgba(239,68,68,0.3)', color: 'var(--danger)', fontSize: '0.88rem' }}>
                    {error}
                  </div>
                )}

                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                  <label style={{ fontWeight: 600, fontSize: '0.9rem' }}>Sua Resposta / Esclarecimento *</label>
                  <textarea
                    rows={5}
                    value={resposta}
                    onChange={(e) => setResposta(e.target.value)}
                    placeholder="Informe os esclarecimentos solicitados, justificativas ou regularizações realizadas..."
                    style={{
                      background: 'rgba(0,0,0,0.12)',
                      border: '1px solid var(--panel-border)',
                      color: 'var(--text-main)',
                      padding: '12px',
                      borderRadius: '8px',
                      outline: 'none',
                      fontFamily: 'inherit',
                      fontSize: '0.95rem',
                      resize: 'vertical',
                      lineHeight: 1.5
                    }}
                  />
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                  <label style={{ fontWeight: 600, fontSize: '0.9rem' }}>Anexar Documentos ou Colar Prints (Ctrl+V)</label>
                  <AnexosUploader files={files} setFiles={setFiles} listenGlobalPaste={true} />
                </div>

                <div style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  justifyContent: 'flex-end',
                  gap: '10px',
                  paddingTop: '10px',
                  borderTop: '1px solid var(--panel-border)'
                }}>
                  <button
                    type="button"
                    onClick={onClose}
                    disabled={Boolean(submittingMode)}
                    style={cancelBtnStyle}
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSubmit(false)}
                    disabled={Boolean(submittingMode)}
                    style={partialBtnStyle}
                    title="Salva a resposta e anexos, mas mantém o status Em Esclarecimento e as cobranças diárias ativas"
                  >
                    <Save size={16} />
                    {submittingMode === 'parcial' ? 'Salvando...' : 'Salvar Resposta Parcial / Manter Aberto'}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSubmit(true)}
                    disabled={Boolean(submittingMode)}
                    style={closeClarificationBtnStyle}
                    title="Envia a resposta final para aprovação do Administrador (pausa cobranças diárias e remove do pop-up até avaliação)"
                  >
                    <Send size={16} />
                    {submittingMode === 'encerrar' ? 'Enviando...' : 'Enviar Resposta para Aprovação'}
                  </button>
                </div>
              </div>
            ) : data.status === 'aguardando_aprovacao' ? (
              <div style={{ padding: '14px', borderRadius: '8px', background: 'rgba(37,99,235,0.1)', border: '1px solid rgba(37,99,235,0.3)', color: '#3b82f6', fontWeight: 500 }}>
                Resposta enviada por {data.respondido_por} e atualmente <strong>Aguardando Aprovação do Administrador</strong>.
              </div>
            ) : (
              <div style={{ padding: '14px', borderRadius: '8px', background: 'rgba(16,185,129,0.1)', border: '1px solid rgba(16,185,129,0.3)', color: 'var(--success)', fontWeight: 500 }}>
                Este esclarecimento foi aprovado e encerrado{data.aprovado_por ? ` por ${data.aprovado_por}` : ''} em {data.data_aprovacao || data.data_encerramento ? new Date(data.data_aprovacao || data.data_encerramento).toLocaleString('pt-BR') : '-'}.
              </div>
            )}
          </div>
        ) : (
          <div style={{ color: 'var(--danger)', padding: '16px' }}>{error || 'Esclarecimento não encontrado.'}</div>
        )}
      </div>
    </div>
  );
};

const overlayStyle = {
  position: 'fixed',
  inset: 0,
  background: 'rgba(0,0,0,0.68)',
  backdropFilter: 'blur(4px)',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  zIndex: 10600,
  padding: '16px'
};

const modalStyle = {
  width: '100%',
  maxWidth: '780px',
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

const sectionBoxStyle = {
  padding: '16px',
  borderRadius: '10px',
  border: '1px solid var(--panel-border)',
  background: 'rgba(0,0,0,0.06)'
};

const sectionTitleStyle = {
  display: 'flex',
  alignItems: 'center',
  gap: '6px',
  fontSize: '0.86rem',
  fontWeight: 700,
  textTransform: 'uppercase',
  letterSpacing: '0.03em',
  color: 'var(--text-muted)',
  marginBottom: '10px'
};

const cancelBtnStyle = {
  background: 'transparent',
  color: 'var(--text-main)',
  border: '1px solid var(--panel-border)',
  padding: '10px 16px',
  borderRadius: '8px',
  cursor: 'pointer',
  fontWeight: 500
};

const partialBtnStyle = {
  background: 'rgba(245, 158, 11, 0.14)',
  color: 'var(--warning)',
  border: '1px solid rgba(245, 158, 11, 0.4)',
  padding: '10px 16px',
  borderRadius: '8px',
  fontWeight: 600,
  cursor: 'pointer',
  display: 'flex',
  alignItems: 'center',
  gap: '8px'
};

const closeClarificationBtnStyle = {
  background: '#10B981',
  color: '#fff',
  border: 'none',
  padding: '10px 18px',
  borderRadius: '8px',
  fontWeight: 600,
  cursor: 'pointer',
  display: 'flex',
  alignItems: 'center',
  gap: '8px'
};

export default ModalResponderEsclarecimento;
