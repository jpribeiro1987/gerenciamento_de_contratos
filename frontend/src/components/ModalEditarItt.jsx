import React, { useState, useEffect } from 'react';
import axios from 'axios';
import { X, Save, FileText, Trash2 } from 'lucide-react';
import SeletorEmailsCobranca from './SeletorEmailsCobranca';
import ModalAbrirEsclarecimento from './ModalAbrirEsclarecimento';
import { withAuthToken } from '../utils/authUrl';

const ModalEditarItt = ({ itt, onClose, onSave }) => {
  const [setores, setSetores] = useState([]);
  const [formData, setFormData] = useState({ ...itt });
  const [hasAnexo, setHasAnexo] = useState(Boolean(itt?.anexos));
  const [loading, setLoading] = useState(false);
  const [showAbrirEsclarecimento, setShowAbrirEsclarecimento] = useState(false);

  useEffect(() => {
    axios.get('/api/setores').then(res => setSetores(res.data));
    
    if (!itt) return;

    // Format dates for input type="date" (YYYY-MM-DD)
    const formatForInput = (dateString) => {
      if (!dateString) return '';
      return new Date(dateString).toISOString().split('T')[0];
    };

    setFormData({
      ...itt,
      data_emissao: formatForInput(itt.data_emissao),
      data_vigencia_fim: formatForInput(itt.data_vigencia_fim),
      dias_alerta: itt.dias_alerta || 30,
      emails_cobranca: itt.emails_cobranca || '',
      status: itt.status || 'VIGENTE',
      observacao: itt.observacao || ''
    });
    setHasAnexo(Boolean(itt.anexos));
  }, [itt]);

  if (!itt) return null;

  const handleChange = (e) => {
    const { name, value, type, files } = e.target;
    if (type === 'file') {
      setFormData(prev => ({ ...prev, [name]: files[0] }));
      return;
    }
    if (name === 'status' && value === 'EM_ESCLARECIMENTO' && itt.status !== 'EM_ESCLARECIMENTO') {
      setShowAbrirEsclarecimento(true);
      return;
    }
    setFormData(prev => ({
      ...prev,
      [name]: value
    }));
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setLoading(true);
    try {
      const payload = new FormData();
      Object.keys(formData).forEach(key => {
        if (key === 'anexos' || key === 'setor' || key === 'revisoes') return; // Do not send back base64 or relation objects
        if (key === 'emails_cobranca') { payload.append(key, formData[key] || ''); return; }
        if (formData[key] !== null && formData[key] !== undefined && formData[key] !== '') {
          if ((key === 'pdf' || key === 'novo_pdf') && formData[key] instanceof File) { const safeName = formData[key].name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9.\-_ ]/g, ''); payload.append(key, formData[key], safeName); } else { payload.append(key, formData[key]); }
        }
      });
      
      const res = await axios.put(`/api/itts/${itt.id}`, payload);
      onSave(res.data);
      onClose();
    } catch (error) {
      console.error(error);
      alert('Erro ao atualizar ITT');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={overlayStyle}>
      <div className="glass-card" style={modalStyle}>
        <div className="flex-between" style={{ marginBottom: '24px' }}>
          <h2 style={{ fontSize: '1.4rem', margin: 0 }}>Editar ITT</h2>
          <button onClick={onClose} style={closeBtnStyle}><X size={24}/></button>
        </div>
        
        <form onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <div className="grid-2-col">
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
              <label style={labelStyle}>Título</label>
              <input type="text" name="titulo" required value={formData.titulo} onChange={handleChange} style={inputStyle} />
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
              <label style={labelStyle}>Setor Responsável</label>
              <select name="setorId" required value={formData.setorId} onChange={handleChange} style={inputStyle}>
                <option value="">Selecione...</option>
                {setores.map(s => <option key={s.id} value={s.id}>{s.nome}</option>)}
              </select>
            </div>
          </div>

          <div className="grid-2-col">
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
              <label style={labelStyle}>Data de Emissão</label>
              <input type="date" name="data_emissao" value={formData.data_emissao} onChange={handleChange} style={inputStyle} />
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
              <label style={labelStyle}>Vencimento (Vigência Fim)</label>
              <input type="date" name="data_vigencia_fim" value={formData.data_vigencia_fim} onChange={handleChange} style={inputStyle} />
            </div>
          </div>

          <div className="grid-2-col">
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
              <label style={labelStyle}>Dias p/ Alerta</label>
              <input type="number" name="dias_alerta" value={formData.dias_alerta} onChange={handleChange} style={inputStyle} />
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
              <label style={labelStyle}>Status</label>
              <select name="status" value={formData.status} onChange={handleChange} style={inputStyle}>
                <option value="VIGENTE">Vigente</option>
                <option value="EM_ANALISE">Em Análise</option>
                <option value="EM_ESCLARECIMENTO">Em Esclarecimento</option>
                <option value="A_VENCER">A Vencer</option>
                <option value="VENCIDO">Vencido</option>
                <option value="REVISADO">Revisado</option>
                <option value="CANCELADO">Cancelado</option>
              </select>
            </div>
          </div>

          <div className="grid-2-col">
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
              <label style={labelStyle}>Observações</label>
              <textarea name="observacao" rows={3} value={formData.observacao} onChange={handleChange} style={{ ...inputStyle, resize: 'vertical' }} />
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
              <label style={labelStyle}>Arquivo da ITT (substitui a versão anterior)</label>
              <input type="file" name="pdf" accept="application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document" onChange={handleChange} style={inputStyle} />
              {hasAnexo && (
                <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginTop: '4px' }}>
                  <a 
                    href={withAuthToken(`/api/itts/${itt.id}/anexo?v=${itt.atualizado_em ? new Date(itt.atualizado_em).getTime() : Date.now()}`)} 
                    target="_blank" 
                    rel="noopener noreferrer"
                    style={{ display: 'flex', alignItems: 'center', gap: '4px', fontSize: '0.85rem', color: 'var(--primary)', textDecoration: 'none' }}
                  >
                    <FileText size={14} /> Visualizar Arquivo Atual
                  </a>
                  <button 
                    type="button"
                    onClick={async () => {
                      if (!window.confirm('Tem certeza que deseja excluir o arquivo atual?')) return;
                      try {
                        await axios.delete(`/api/itts/${itt.id}/anexo`);
                        setHasAnexo(false);
                        alert('Arquivo excluído com sucesso.');
                        onSave(); // trigger refresh
                      } catch (err) {
                        alert('Erro ao excluir arquivo.');
                      }
                    }}
                    style={{ background: 'none', border: 'none', color: 'var(--danger)', display: 'flex', alignItems: 'center', gap: '4px', fontSize: '0.85rem', cursor: 'pointer' }}
                  >
                    <Trash2 size={14} /> Excluir Arquivo
                  </button>
                </div>
              )}
            </div>
          </div>

          <SeletorEmailsCobranca
            value={formData.emails_cobranca || ''}
            onChange={(val) => setFormData(prev => ({ ...prev, emails_cobranca: val }))}
          />

          <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '16px', gap: '12px' }}>
            <button type="button" onClick={onClose} style={cancelBtnStyle}>Cancelar</button>
            <button type="submit" disabled={loading} style={saveBtnStyle}>
              {loading ? 'Salvando...' : <><Save size={18}/> Salvar Dados da ITT</>}
            </button>
          </div>
        </form>
      </div>

      {showAbrirEsclarecimento && (
        <ModalAbrirEsclarecimento
          entidadeTipo="itt"
          entidade={itt}
          onClose={() => setShowAbrirEsclarecimento(false)}
          onSuccess={() => {
            setShowAbrirEsclarecimento(false);
            onSave();
            onClose();
          }}
        />
      )}
    </div>
  );
};

const overlayStyle = {
  position: 'fixed',
  top: 0, left: 0, right: 0, bottom: 0,
  background: 'rgba(0,0,0,0.6)',
  backdropFilter: 'blur(4px)',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  zIndex: 1000
};

const modalStyle = {
  width: '100%',
  maxWidth: '700px',
  background: 'var(--panel-bg)',
  padding: '32px',
  maxHeight: '90vh',
  overflowY: 'auto'
};

const closeBtnStyle = {
  background: 'transparent', border: 'none', color: 'var(--text-main)', cursor: 'pointer'
};

const labelStyle = {
  fontWeight: 500,
  fontSize: '0.9rem',
  color: 'var(--text-muted)'
};

const inputStyle = {
  background: 'rgba(0,0,0,0.2)',
  border: '1px solid var(--panel-border)',
  color: 'var(--text-main)',
  padding: '10px',
  borderRadius: '6px',
  outline: 'none',
  fontFamily: 'inherit'
};

const cancelBtnStyle = {
  background: 'transparent',
  color: 'var(--text-main)',
  border: '1px solid var(--panel-border)',
  padding: '10px 20px',
  borderRadius: '8px',
  cursor: 'pointer',
  fontWeight: 500
};

const saveBtnStyle = {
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
};

export default ModalEditarItt;
