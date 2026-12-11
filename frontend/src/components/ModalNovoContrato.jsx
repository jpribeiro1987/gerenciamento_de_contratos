import React, { useState, useEffect } from 'react';
import axios from 'axios';
import { X, Save } from 'lucide-react';
import SeletorEmailsCobranca from './SeletorEmailsCobranca';
import { notify } from '../utils/notify';

const ModalNovoContrato = ({ onClose, onSave }) => {
  const [setores, setSetores] = useState([]);
  const [unidadesMedida, setUnidadesMedida] = useState(['Valor Mensal', 'Valor Semestral', 'Valor Anual', 'Unidade', 'Por Kilo', 'Outro']);
  const [formData, setFormData] = useState({
    empresa: '',
    setorId: '',
    valor: '',
    unidade_medida: 'Valor Mensal',
    prazo_rescisao_dias: 30,
    data_contratacao: '',
    data_vigencia_fim: '',
    dias_alerta: 30,
    emails_cobranca: '',
    renovacao_automatica: false,
    indice_reajuste: '',
    data_proximo_reajuste: '',
    status: 'VIGENTE',
    observacao: '',
    pdf: null
  });
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    axios.get('/api/setores').then(res => setSetores(res.data));
    axios.get('/api/config').then(res => {
      if (res.data.UNIDADES_MEDIDA) {
        setUnidadesMedida(res.data.UNIDADES_MEDIDA.split(',').map(s => s.trim()));
      }
    });
  }, []);

  const handleChange = (e) => {
    const { name, value, type, checked, files } = e.target;
    if (type === 'file') {
      setFormData(prev => ({ ...prev, [name]: files[0] }));
      return;
    }
    setFormData(prev => ({
      ...prev,
      [name]: type === 'checkbox' ? checked : value
    }));
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setLoading(true);
    try {
      const payload = new FormData();
      Object.keys(formData).forEach(key => {
        if (formData[key] !== null && formData[key] !== undefined && formData[key] !== '') {
          if ((key === 'pdf' || key === 'novo_pdf') && formData[key] instanceof File) {
            const safeName = formData[key].name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9.\-_ ]/g, '');
            payload.append(key, formData[key], safeName);
          } else {
            payload.append(key, formData[key]);
          }
        }
      });

      const res = await axios.post('/api/contratos', payload);
      notify.success('Contrato cadastrado com sucesso!');
      onSave(res.data);
      onClose();
    } catch (error) {
      console.error(error);
      notify.error(error.response?.data?.error || 'Erro ao salvar contrato.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={overlayStyle}>
      <div className="glass-card" style={modalStyle}>
        <div className="flex-between" style={{ marginBottom: '24px' }}>
          <h2 style={{ fontSize: '1.4rem', margin: 0 }}>Novo Contrato</h2>
          <button type="button" onClick={onClose} style={closeBtnStyle}><X size={24} /></button>
        </div>

        <form onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <div className="grid-2-col">
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
              <label style={labelStyle}>Empresa Fornecedora *</label>
              <input type="text" name="empresa" required value={formData.empresa} onChange={handleChange} style={inputStyle} />
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
              <label style={labelStyle}>Setor Responsável *</label>
              <select name="setorId" required value={formData.setorId} onChange={handleChange} style={inputStyle}>
                <option value="">Selecione...</option>
                {setores.map(s => <option key={s.id} value={s.id}>{s.nome}</option>)}
              </select>
            </div>
          </div>

          <div className="grid-2-col">
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
              <label style={labelStyle}>Valor (R$)</label>
              <input type="number" step="0.01" name="valor" value={formData.valor} onChange={handleChange} style={inputStyle} />
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
              <label style={labelStyle}>Unidade Contratada</label>
              <select name="unidade_medida" value={formData.unidade_medida} onChange={handleChange} style={inputStyle}>
                {unidadesMedida.map((u, i) => <option key={i} value={u}>{u}</option>)}
              </select>
            </div>
          </div>

          <div className="grid-2-col">
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
              <label style={labelStyle}>Data de Contratação</label>
              <input type="date" name="data_contratacao" value={formData.data_contratacao} onChange={handleChange} style={inputStyle} />
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
              <label style={labelStyle}>Data Fim da Vigência</label>
              <input type="date" name="data_vigencia_fim" value={formData.data_vigencia_fim} onChange={handleChange} style={inputStyle} />
            </div>
          </div>

          <div className="grid-3-col">
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
              <label style={labelStyle}>Dias p/ Alerta</label>
              <input type="number" name="dias_alerta" value={formData.dias_alerta} onChange={handleChange} style={inputStyle} />
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
              <label style={labelStyle}>Prazo p/ Rescisão (Dias)</label>
              <input type="number" name="prazo_rescisao_dias" value={formData.prazo_rescisao_dias} onChange={handleChange} style={inputStyle} />
            </div>
            <div style={{ display: 'flex', alignItems: 'flex-end', gap: '8px', paddingBottom: '10px' }}>
              <input type="checkbox" name="renovacao_automatica" checked={formData.renovacao_automatica} onChange={handleChange} style={{ width: '18px', height: '18px' }} />
              <label style={labelStyle}>Renovação Automática</label>
            </div>
          </div>

          <div className="grid-2-col">
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
              <label style={labelStyle}>Índice de Reajuste</label>
              <select name="indice_reajuste" value={formData.indice_reajuste} onChange={handleChange} style={inputStyle}>
                <option value="">Não aplicável / Não informado</option>
                <option value="IPCA">IPCA</option>
                <option value="IGP-M">IGP-M</option>
                <option value="INPC">INPC</option>
                <option value="FIXO">Percentual Fixo</option>
                <option value="OUTRO">Outro Índice</option>
              </select>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
              <label style={labelStyle}>Data do Próximo Reajuste</label>
              <input type="date" name="data_proximo_reajuste" value={formData.data_proximo_reajuste} onChange={handleChange} style={inputStyle} />
            </div>
          </div>

          <div className="grid-2-col">
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
              <label style={labelStyle}>Status</label>
              <select name="status" value={formData.status} onChange={handleChange} style={inputStyle}>
                <option value="VIGENTE">Vigente</option>
                <option value="EM_ANALISE">Em Análise</option>
                <option value="A_VENCER">A Vencer</option>
                <option value="VENCIDO">Vencido</option>
                <option value="ENCERRADO">Encerrado</option>
              </select>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
              <label style={labelStyle}>Anexar Contrato (PDF / DOC / DOCX)</label>
              <input type="file" name="pdf" accept="application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document" onChange={handleChange} style={inputStyle} />
            </div>
          </div>

          <SeletorEmailsCobranca
            value={formData.emails_cobranca}
            onChange={(val) => setFormData(prev => ({ ...prev, emails_cobranca: val }))}
          />

          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
            <label style={labelStyle}>Observação Inicial</label>
            <textarea name="observacao" rows={3} value={formData.observacao} onChange={handleChange} style={{ ...inputStyle, resize: 'vertical' }} />
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '16px', gap: '12px' }}>
            <button type="button" onClick={onClose} style={cancelBtnStyle}>Cancelar</button>
            <button type="submit" disabled={loading} style={saveBtnStyle}>
              {loading ? 'Salvando...' : <><Save size={18} /> Salvar Contrato</>}
            </button>
          </div>
        </form>
      </div>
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
  zIndex: 1000,
  padding: '16px'
};

const modalStyle = {
  width: '100%',
  maxWidth: '720px',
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

export default ModalNovoContrato;
