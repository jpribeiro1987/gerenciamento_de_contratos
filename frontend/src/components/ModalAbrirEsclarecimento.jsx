import React, { useState } from 'react';
import axios from 'axios';
import { X, Send, MessageSquareWarning, Mail } from 'lucide-react';
import AnexosUploader from './AnexosUploader';

const MODULO_LABELS = {
  contrato: 'Contrato',
  itt: 'Instrução Técnica (ITT)',
  cnd_documento: 'CND & Documento'
};

const ModalAbrirEsclarecimento = ({ entidadeTipo, entidade, onClose, onSuccess }) => {
  const [descricao, setDescricao] = useState('');
  const [files, setFiles] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  if (!entidade) return null;

  const nomeItem = entidade.empresa || entidade.titulo || `Registro #${entidade.id}`;
  const moduloLabel = MODULO_LABELS[entidadeTipo] || entidadeTipo;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!descricao.trim()) {
      setError('Descreva detalhadamente o pedido de esclarecimento.');
      return;
    }

    setLoading(true);
    setError('');
    try {
      const formData = new FormData();
      formData.append('entidade_tipo', entidadeTipo);
      formData.append('entidade_id', String(entidade.id));
      formData.append('descricao_solicitacao', descricao.trim());

      for (const item of files) {
        const safeName = item.file.name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9.\-_ ]/g, '_');
        formData.append('anexos', item.file, safeName);
      }

      const res = await axios.post('/api/esclarecimentos', formData);
      window.dispatchEvent(new Event('esclarecimentos-updated'));

      if (res.data.emailAviso) {
        alert(`Pedido de esclarecimento aberto e status alterado para "Em Esclarecimento".\n\nAviso de e-mail: ${res.data.emailAviso}`);
      } else {
        alert('Pedido de esclarecimento aberto com sucesso! O primeiro e-mail de cobrança foi disparado.');
      }

      if (onSuccess) onSuccess(res.data);
      onClose();
    } catch (err) {
      console.error(err);
      setError(err.response?.data?.error || 'Erro ao abrir pedido de esclarecimento.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={overlayStyle}>
      <div className="glass-card" style={modalStyle}>
        <div className="flex-between" style={{ marginBottom: '18px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <div style={{ background: 'rgba(124, 58, 237, 0.15)', color: '#8b5cf6', padding: '8px', borderRadius: '10px', display: 'flex' }}>
              <MessageSquareWarning size={22} />
            </div>
            <div>
              <h2 style={{ fontSize: '1.25rem', margin: 0 }}>Abrir Pedido de Esclarecimento</h2>
              <div style={{ fontSize: '0.85rem', color: 'var(--text-muted)', marginTop: '2px' }}>
                {moduloLabel} • <strong>{nomeItem}</strong>
              </div>
            </div>
          </div>
          <button type="button" onClick={onClose} style={closeBtnStyle}><X size={22} /></button>
        </div>

        <div style={{
          background: 'rgba(124, 58, 237, 0.08)',
          border: '1px solid rgba(124, 58, 237, 0.25)',
          borderRadius: '8px',
          padding: '12px 14px',
          marginBottom: '16px',
          fontSize: '0.86rem',
          display: 'flex',
          flexDirection: 'column',
          gap: '4px'
        }}>
          <div>
            <strong>Setor Responsável:</strong> {entidade.setor?.nome || '-'}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
            <Mail size={14} color="#8b5cf6" />
            <strong>Destinatários da cobrança diária:</strong>{' '}
            <span style={{ color: 'var(--text-muted)' }}>
              {entidade.emails_cobranca || 'Serão utilizados os e-mails padrão do setor'}
            </span>
          </div>
          <div style={{ color: 'var(--text-muted)', fontSize: '0.8rem', marginTop: '2px' }}>
            Ao confirmar, o status mudará para <strong>Em Esclarecimento</strong>, o primeiro e-mail será enviado imediatamente e cobranças diárias continuarão até o gestor responder e encerrar.
          </div>
        </div>

        {error && (
          <div style={{
            padding: '10px 14px',
            marginBottom: '14px',
            borderRadius: '8px',
            background: 'rgba(239, 68, 68, 0.12)',
            border: '1px solid rgba(239, 68, 68, 0.3)',
            color: 'var(--danger)',
            fontSize: '0.88rem'
          }}>
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
            <label style={labelStyle}>Descrição detalhada do pedido de esclarecimento *</label>
            <textarea
              required
              rows={5}
              value={descricao}
              onChange={(e) => setDescricao(e.target.value)}
              placeholder="Descreva claramente qual divergência, dúvida ou pendência precisa ser esclarecida pelo gestor..."
              style={{ ...inputStyle, resize: 'vertical', lineHeight: 1.5 }}
            />
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
            <label style={labelStyle}>Documentos e Prints Anexos (opcional — suporta Ctrl+V)</label>
            <AnexosUploader files={files} setFiles={setFiles} listenGlobalPaste={true} />
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '12px', marginTop: '8px' }}>
            <button type="button" onClick={onClose} style={cancelBtnStyle} disabled={loading}>
              Cancelar
            </button>
            <button type="submit" disabled={loading} style={submitBtnStyle}>
              <Send size={16} />
              {loading ? 'Enviando solicitação...' : 'Confirmar e Colocar Em Esclarecimento'}
            </button>
          </div>
        </form>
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
  maxWidth: '680px',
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

const labelStyle = {
  fontWeight: 600,
  fontSize: '0.88rem',
  color: 'var(--text-main)'
};

const inputStyle = {
  background: 'rgba(0,0,0,0.12)',
  border: '1px solid var(--panel-border)',
  color: 'var(--text-main)',
  padding: '12px',
  borderRadius: '8px',
  outline: 'none',
  fontFamily: 'inherit',
  fontSize: '0.95rem'
};

const cancelBtnStyle = {
  background: 'transparent',
  color: 'var(--text-main)',
  border: '1px solid var(--panel-border)',
  padding: '10px 18px',
  borderRadius: '8px',
  cursor: 'pointer',
  fontWeight: 500
};

const submitBtnStyle = {
  background: '#7c3aed',
  color: '#fff',
  border: 'none',
  padding: '10px 20px',
  borderRadius: '8px',
  fontWeight: 600,
  cursor: 'pointer',
  display: 'flex',
  alignItems: 'center',
  gap: '8px'
};

export default ModalAbrirEsclarecimento;
