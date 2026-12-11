import React, { useEffect, useState } from 'react';
import axios from 'axios';
import { X, CheckCircle2, XCircle, Clock, Mail, RotateCcw, FileText, AlertTriangle } from 'lucide-react';
import AnexosUploader, { AnexosGallery } from './AnexosUploader';
import { notify, confirmAction } from '../utils/notify';

const ModalAvaliarEsclarecimento = ({ esclarecimentoId, initialData = null, onClose, onSuccess }) => {
  const [data, setData] = useState(initialData);
  const [loadingFetch, setLoadingFetch] = useState(!initialData);
  const [modo, setModo] = useState('aprovar'); // 'aprovar' | 'reprovar'
  const [observacaoAprovacao, setObservacaoAprovacao] = useState('');
  const [novaDescricao, setNovaDescricao] = useState('');
  const [files, setFiles] = useState([]);
  const [submitting, setSubmitting] = useState(false);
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
        setError(err.response?.data?.error || 'Erro ao carregar dados do esclarecimento.');
      })
      .finally(() => {
        if (active) setLoadingFetch(false);
      });

    return () => { active = false; };
  }, [esclarecimentoId, initialData?.id]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (modo === 'reprovar' && !novaDescricao.trim()) {
      setError('Ao reprovar, é obrigatório informar a nova descrição detalhada do pedido de esclarecimento.');
      return;
    }

    const confirmMsg = modo === 'aprovar'
      ? 'Confirmar APROVAÇÃO deste esclarecimento?\n\n• O status anterior do item será restaurado imediatamente.\n• O Gestor será avisado por e-mail e no sistema que o esclarecimento foi aprovado.'
      : 'Confirmar REPROVAÇÃO deste esclarecimento?\n\n• O item voltará imediatamente para pendência ativa no pop-up do Gestor.\n• A nova descrição detalhada e os anexos serão enviados ao Gestor.\n• As cobranças diárias por e-mail serão retomadas.';

    const ok = await confirmAction({
      title: modo === 'aprovar' ? 'Aprovar Esclarecimento' : 'Reprovar Esclarecimento',
      message: confirmMsg,
      confirmText: modo === 'aprovar' ? 'Aprovar e Encerrar' : 'Reprovar e Devolver',
      danger: modo !== 'aprovar'
    });
    if (!ok) return;

    setSubmitting(true);
    try {
      const formData = new FormData();
      formData.append('decisao', modo);
      if (modo === 'aprovar') {
        if (observacaoAprovacao.trim()) {
          formData.append('observacao_aprovacao', observacaoAprovacao.trim());
        }
      } else {
        formData.append('nova_descricao', novaDescricao.trim());
        for (const item of files) {
          const safeName = item.file.name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9.\-_ ]/g, '_');
          formData.append('anexos', item.file, safeName);
        }
      }

      const res = await axios.post(`/api/esclarecimentos/${data.id}/avaliar`, formData);
      window.dispatchEvent(new Event('esclarecimentos-updated'));

      if (modo === 'aprovar') {
        notify.success(
          res.data.emailAviso
            ? `Esclarecimento APROVADO e encerrado! Aviso de e-mail: ${res.data.emailAviso}`
            : 'Esclarecimento APROVADO com sucesso! O Gestor foi notificado e o status anterior do item foi restaurado.',
          6000
        );
      } else {
        notify.warning(
          res.data.emailAviso
            ? `Esclarecimento REPROVADO e devolvido (Rodada ${res.data.novaRodada}). Aviso de e-mail: ${res.data.emailAviso}`
            : `Esclarecimento REPROVADO e devolvido como pendência (Rodada ${res.data.novaRodada})! O Gestor foi notificado.`,
          6000
        );
      }

      if (onSuccess) onSuccess(res.data);
      onClose();
    } catch (err) {
      console.error(err);
      setError(err.response?.data?.error || 'Erro ao registrar avaliação do esclarecimento.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div style={overlayStyle}>
      <div className="glass-card" style={modalStyle}>
        <div className="flex-between" style={{ marginBottom: '18px' }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
              <span className="badge badge-aguardando-aprovacao">Aguardando Aprovação</span>
              {data && (
                <span style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                  {data.entidade_modulo_label} • Setor: <strong>{data.setor_nome}</strong> • Rodada {data.total_rodadas || 1}
                </span>
              )}
            </div>
            <h2 style={{ fontSize: '1.3rem', margin: '6px 0 0' }}>
              Avaliar Esclarecimento {data ? `— ${data.entidade_nome}` : ''}
            </h2>
          </div>
          <button type="button" onClick={onClose} style={closeBtnStyle}><X size={22} /></button>
        </div>

        {loadingFetch && !data ? (
          <div style={{ padding: '32px', textAlign: 'center', color: 'var(--text-muted)' }}>
            Carregando esclarecimento...
          </div>
        ) : data ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            {/* Resumo */}
            <div style={{
              display: 'flex',
              flexWrap: 'wrap',
              gap: '14px',
              padding: '12px 14px',
              borderRadius: '10px',
              background: 'rgba(37, 99, 235, 0.08)',
              border: '1px solid rgba(37, 99, 235, 0.25)',
              fontSize: '0.84rem'
            }}>
              <div><span style={{ color: 'var(--text-muted)' }}>Respondido por: </span><strong>{data.respondido_por || '-'}</strong></div>
              <div><span style={{ color: 'var(--text-muted)' }}>Enviado em: </span><strong>{data.data_envio_aprovacao ? new Date(data.data_envio_aprovacao).toLocaleString('pt-BR') : (data.data_resposta ? new Date(data.data_resposta).toLocaleString('pt-BR') : '-')}</strong></div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '4px', color: 'var(--warning)' }}>
                <Clock size={14} /> <strong>{data.dias_em_aberto}d desde abertura</strong>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '4px', color: 'var(--primary)' }}>
                <Mail size={14} /> <strong>{data.total_cobrancas_enviadas} cobrança(s)</strong>
              </div>
              {(data.total_reprovacoes || 0) > 0 && (
                <div style={{ display: 'flex', alignItems: 'center', gap: '4px', color: 'var(--danger)' }}>
                  <RotateCcw size={14} /> <strong>{data.total_reprovacoes} reprovação(ões) anterior(es)</strong>
                </div>
              )}
            </div>

            {/* Pedido vigente */}
            <div style={sectionBoxStyle}>
              <div style={sectionTitleStyle}>
                <AlertTriangle size={14} color="#8b5cf6" /> Pedido de Esclarecimento Atual (Rodada {data.total_rodadas || 1})
              </div>
              <div style={{ whiteSpace: 'pre-wrap', fontSize: '0.92rem', lineHeight: 1.5, marginBottom: data.anexos_solicitacao?.length ? '10px' : 0 }}>
                {data.descricao_solicitacao}
              </div>
              {data.anexos_solicitacao?.length > 0 && (
                <AnexosGallery anexos={data.anexos_solicitacao} />
              )}
            </div>

            {/* Resposta do Gestor */}
            <div style={{ ...sectionBoxStyle, borderColor: 'rgba(16, 185, 129, 0.35)', background: 'rgba(16, 185, 129, 0.06)' }}>
              <div style={{ ...sectionTitleStyle, color: 'var(--success)' }}>
                <FileText size={14} /> Resposta Enviada pelo Gestor
              </div>
              <div style={{ whiteSpace: 'pre-wrap', fontSize: '0.94rem', lineHeight: 1.55, marginBottom: '12px' }}>
                {data.resposta_gestor || '(Sem texto)'}
              </div>
              <div style={{ fontSize: '0.82rem', fontWeight: 600, color: 'var(--text-muted)', marginBottom: '8px' }}>
                Anexos e Prints Enviados pelo Gestor ({data.anexos_resposta?.length || 0})
              </div>
              <AnexosGallery anexos={data.anexos_resposta} emptyText="O gestor não enviou anexos nesta resposta." />
            </div>

            {/* Seletor de Decisão */}
            <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '14px', paddingTop: '6px', borderTop: '1px solid var(--panel-border)' }}>
              <div style={{ fontWeight: 700, fontSize: '0.95rem' }}>Decisão da Avaliação</div>

              <div className="grid-2-col">
                <button
                  type="button"
                  onClick={() => { setModo('aprovar'); setError(''); }}
                  style={{
                    padding: '14px',
                    borderRadius: '10px',
                    cursor: 'pointer',
                    textAlign: 'left',
                    border: modo === 'aprovar' ? '2px solid #10B981' : '1px solid var(--panel-border)',
                    background: modo === 'aprovar' ? 'rgba(16, 185, 129, 0.14)' : 'rgba(0,0,0,0.06)',
                    color: 'var(--text-main)',
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: '10px'
                  }}
                >
                  <CheckCircle2 size={22} color="#10B981" style={{ flexShrink: 0, marginTop: '2px' }} />
                  <div>
                    <div style={{ fontWeight: 700, color: '#10B981' }}>Aprovar Esclarecimento</div>
                    <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: '2px' }}>
                      Encerra o pedido, restaura o status anterior do item e avisa o Gestor da aprovação.
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => { setModo('reprovar'); setError(''); }}
                  style={{
                    padding: '14px',
                    borderRadius: '10px',
                    cursor: 'pointer',
                    textAlign: 'left',
                    border: modo === 'reprovar' ? '2px solid #EF4444' : '1px solid var(--panel-border)',
                    background: modo === 'reprovar' ? 'rgba(239, 68, 68, 0.14)' : 'rgba(0,0,0,0.06)',
                    color: 'var(--text-main)',
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: '10px'
                  }}
                >
                  <XCircle size={22} color="#EF4444" style={{ flexShrink: 0, marginTop: '2px' }} />
                  <div>
                    <div style={{ fontWeight: 700, color: '#EF4444' }}>Reprovar / Devolver Pendência</div>
                    <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: '2px' }}>
                      Devolve como pendência com nova descrição detalhada e anexos, retomando as cobranças.
                    </div>
                  </div>
                </button>
              </div>

              {error && (
                <div style={{ padding: '10px 14px', borderRadius: '8px', background: 'rgba(239,68,68,0.12)', border: '1px solid rgba(239,68,68,0.3)', color: 'var(--danger)', fontSize: '0.88rem' }}>
                  {error}
                </div>
              )}

              {modo === 'aprovar' ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                  <label style={{ fontWeight: 600, fontSize: '0.88rem' }}>Observação da Aprovação (opcional)</label>
                  <textarea
                    rows={3}
                    value={observacaoAprovacao}
                    onChange={(e) => setObservacaoAprovacao(e.target.value)}
                    placeholder="Mensagem opcional enviada ao gestor junto com a confirmação de aprovação..."
                    style={textareaStyle}
                  />
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                    <label style={{ fontWeight: 600, fontSize: '0.88rem', color: 'var(--danger)' }}>
                      Nova Descrição Detalhada do Pedido de Esclarecimento *
                    </label>
                    <textarea
                      required
                      rows={5}
                      value={novaDescricao}
                      onChange={(e) => setNovaDescricao(e.target.value)}
                      placeholder="Explique por que a resposta anterior não foi aprovada e detalhe exatamente o que o gestor precisa complementar ou corrigir..."
                      style={{ ...textareaStyle, borderColor: 'rgba(239, 68, 68, 0.4)' }}
                    />
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                    <label style={{ fontWeight: 600, fontSize: '0.88rem' }}>
                      Anexos / Prints da Nova Solicitação (opcional — suporta Ctrl+V)
                    </label>
                    <AnexosUploader files={files} setFiles={setFiles} listenGlobalPaste={true} />
                  </div>
                </div>
              )}

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '6px' }}>
                <button type="button" onClick={onClose} disabled={submitting} style={cancelBtnStyle}>
                  Cancelar
                </button>
                {modo === 'aprovar' ? (
                  <button type="submit" disabled={submitting} style={approveBtnStyle}>
                    <CheckCircle2 size={17} />
                    {submitting ? 'Aprovando...' : 'Confirmar Aprovação e Avisar Gestor'}
                  </button>
                ) : (
                  <button type="submit" disabled={submitting} style={rejectBtnStyle}>
                    <XCircle size={17} />
                    {submitting ? 'Devolvendo...' : 'Reprovar e Colocar Novamente em Pendência'}
                  </button>
                )}
              </div>
            </form>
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
  zIndex: 10650,
  padding: '16px'
};

const modalStyle = {
  width: '100%',
  maxWidth: '820px',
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
  padding: '14px 16px',
  borderRadius: '10px',
  border: '1px solid var(--panel-border)',
  background: 'rgba(0,0,0,0.06)'
};

const sectionTitleStyle = {
  display: 'flex',
  alignItems: 'center',
  gap: '6px',
  fontSize: '0.82rem',
  fontWeight: 700,
  textTransform: 'uppercase',
  letterSpacing: '0.03em',
  color: 'var(--text-muted)',
  marginBottom: '8px'
};

const textareaStyle = {
  background: 'rgba(0,0,0,0.12)',
  border: '1px solid var(--panel-border)',
  color: 'var(--text-main)',
  padding: '12px',
  borderRadius: '8px',
  outline: 'none',
  fontFamily: 'inherit',
  fontSize: '0.94rem',
  resize: 'vertical',
  lineHeight: 1.5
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

const approveBtnStyle = {
  background: '#10B981',
  color: '#fff',
  border: 'none',
  padding: '10px 20px',
  borderRadius: '8px',
  fontWeight: 600,
  cursor: 'pointer',
  display: 'inline-flex',
  alignItems: 'center',
  gap: '8px'
};

const rejectBtnStyle = {
  background: '#EF4444',
  color: '#fff',
  border: 'none',
  padding: '10px 20px',
  borderRadius: '8px',
  fontWeight: 600,
  cursor: 'pointer',
  display: 'inline-flex',
  alignItems: 'center',
  gap: '8px'
};

export default ModalAvaliarEsclarecimento;
