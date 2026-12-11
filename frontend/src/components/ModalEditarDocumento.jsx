import React, { useState, useEffect } from 'react';
import axios from 'axios';
import { X, Save, FileText, Plus, Trash2, Edit } from 'lucide-react';
import SeletorEmailsCobranca from './SeletorEmailsCobranca';
import ModalAbrirEsclarecimento from './ModalAbrirEsclarecimento';
import { withAuthToken } from '../utils/authUrl';

const ModalEditarDocumento = ({ documento, onClose, onSave }) => {
  const [setores, setSetores] = useState([]);
  const [formData, setFormData] = useState({ ...documento });
  const [loading, setLoading] = useState(false);
  const [showAbrirEsclarecimento, setShowAbrirEsclarecimento] = useState(false);
  const [renovacoes, setRenovacoes] = useState([]);
  const [novaRenovacao, setNovaRenovacao] = useState({ descricao: '', nova_data_vigencia: '', pdf: null });
  const [loadingRenovacao, setLoadingRenovacao] = useState(false);
  const [editingRenovacaoId, setEditingRenovacaoId] = useState(null);
  const [editRenovacaoData, setEditRenovacaoData] = useState({ descricao: '', nova_data_vigencia: '', pdf: null });

  useEffect(() => {
    axios.get('/api/setores').then(res => setSetores(res.data));
    
    if (!documento) return;

    // Format dates for input type="date" (YYYY-MM-DD)
    const formatForInput = (dateString) => {
      if (!dateString) return '';
      return new Date(dateString).toISOString().split('T')[0];
    };

    setFormData({
      ...documento,
      data_emissao: formatForInput(documento.data_emissao),
      data_vigencia_fim: formatForInput(documento.data_vigencia_fim),
      dias_alerta: documento.dias_alerta || 30,
      emails_cobranca: documento.emails_cobranca || '',
      status: documento.status || 'VIGENTE',
      observacao: documento.observacao || ''
    });

    fetchRenovacoes();
  }, [documento]);

  const fetchRenovacoes = async () => {
    if (!documento) return;
    try {
      const res = await axios.get(`/api/documentos/${documento.id}/renovacoes`);
      setRenovacoes(res.data);
    } catch (err) {
      console.error(err);
    }
  };

  if (!documento) return null;

  const handleChange = (e) => {
    const { name, value, type, files } = e.target;
    if (type === 'file') {
      setFormData(prev => ({ ...prev, [name]: files[0] }));
      return;
    }
    if (name === 'status' && value === 'EM_ESCLARECIMENTO' && documento.status !== 'EM_ESCLARECIMENTO') {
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
        if (key === 'anexos') return; // Do not send back the base64 string
        if (key === 'emails_cobranca') { payload.append(key, formData[key] || ''); return; }
        if (formData[key] !== null && formData[key] !== undefined && formData[key] !== '') {
          if ((key === 'pdf' || key === 'novo_pdf') && formData[key] instanceof File) { const safeName = formData[key].name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9.\-_ ]/g, ''); payload.append(key, formData[key], safeName); } else { payload.append(key, formData[key]); }
        }
      });
      
      const res = await axios.put(`/api/documentos/${documento.id}`, payload);
      onSave(res.data);
      onClose();
    } catch (error) {
      console.error(error);
      alert('Erro ao atualizar Documento');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={overlayStyle}>
      <div className="glass-card" style={modalStyle}>
        <div className="flex-between" style={{ marginBottom: '24px' }}>
          <h2 style={{ fontSize: '1.4rem', margin: 0 }}>Editar Documento</h2>
          <button onClick={onClose} style={closeBtnStyle}><X size={24}/></button>
        </div>
        
        <form onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <div className="grid-2-col">
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
              <label style={labelStyle}>Tipo *</label>
              <select name="tipo" required value={formData.tipo} onChange={handleChange} style={inputStyle}>
                <option value="CND">Certidão Negativa de Débitos (CND)</option>
                <option value="Alvará">Alvará</option>
                <option value="Licença">Licença</option>
                <option value="Certificado">Certificado</option>
                <option value="Outro">Outro</option>
              </select>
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
              <label style={labelStyle}>Título / Descrição</label>
              <input type="text" name="titulo" required value={formData.titulo} onChange={handleChange} style={inputStyle} />
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
              <label style={labelStyle}>Órgão Emissor</label>
              <input type="text" name="orgao_emissor" value={formData.orgao_emissor} onChange={handleChange} style={inputStyle} />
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
                <option value="RENOVADO">Renovado</option>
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
              <label style={labelStyle}>Substituir PDF Anexo</label>
              <input type="file" name="pdf" accept="application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document" onChange={handleChange} style={inputStyle} />
              {documento.anexos && (
                <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginTop: '4px' }}>
                  <a 
                    href={withAuthToken(`/api/documentos/${documento.id}/anexo`)} 
                    target="_blank" 
                    rel="noopener noreferrer"
                    style={{ display: 'flex', alignItems: 'center', gap: '4px', fontSize: '0.85rem', color: 'var(--primary)', textDecoration: 'none' }}
                  >
                    <FileText size={14} /> Visualizar PDF Atual
                  </a>
                  <button 
                    type="button"
                    onClick={async () => {
                      if (!window.confirm('Tem certeza que deseja excluir o PDF atual?')) return;
                      try {
                        await axios.delete(`/api/documentos/${documento.id}/anexo`);
                        alert('PDF excluído com sucesso.');
                        onSave(); // trigger refresh
                      } catch (err) {
                        alert('Erro ao excluir PDF.');
                      }
                    }}
                    style={{ background: 'none', border: 'none', color: 'var(--danger)', display: 'flex', alignItems: 'center', gap: '4px', fontSize: '0.85rem', cursor: 'pointer' }}
                  >
                    <Trash2 size={14} /> Excluir PDF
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
              {loading ? 'Salvando...' : <><Save size={18}/> Salvar Dados do Documento</>}
            </button>
          </div>
        </form>

        <hr style={{ border: 'none', borderTop: '1px solid var(--panel-border)', margin: '32px 0' }} />

        {/* SECÃO DE RENOVAÇÕES */}
        <div>
          <h3 style={{ fontSize: '1.2rem', margin: '0 0 16px 0' }}>Renovações do Documento</h3>
          
          {/* Listar Renovações Existentes */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', marginBottom: '24px' }}>
            {renovacoes.length === 0 && (
              <div style={{ color: 'var(--text-muted)', fontSize: '0.9rem' }}>Nenhuma renovação registrada.</div>
            )}
            {renovacoes.map(r => (
              <div key={r.id} style={{ background: 'rgba(0,0,0,0.2)', padding: '12px', borderRadius: '8px', border: '1px solid var(--panel-border)' }}>
                {editingRenovacaoId === r.id ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    <input 
                      type="text" 
                      value={editRenovacaoData.descricao} 
                      onChange={e => setEditRenovacaoData({...editRenovacaoData, descricao: e.target.value})} 
                      style={inputStyle} 
                      placeholder="Descrição"
                    />
                    <input 
                      type="date" 
                      value={editRenovacaoData.nova_data_vigencia} 
                      onChange={e => setEditRenovacaoData({...editRenovacaoData, nova_data_vigencia: e.target.value})} 
                      style={inputStyle} 
                    />
                    <div style={{ display: 'flex', gap: '8px', marginTop: '8px' }}>
                      <button 
                        type="button"
                        onClick={async () => {
                          try {
                            const payload = new FormData();
                            payload.append('descricao', editRenovacaoData.descricao);
                            payload.append('nova_data_vigencia', editRenovacaoData.nova_data_vigencia);
                            await axios.put(`/api/documentos/renovacoes/${r.id}`, payload);
                            setEditingRenovacaoId(null);
                            fetchRenovacoes();
                            onSave();
                          } catch (err) {
                            alert('Erro ao atualizar renovação');
                          }
                        }}
                        style={{...saveBtnStyle, padding: '4px 8px', fontSize: '0.85rem'}}
                      >Salvar</button>
                      <button type="button" onClick={() => setEditingRenovacaoId(null)} style={{...cancelBtnStyle, padding: '4px 8px', fontSize: '0.85rem'}}>Cancelar</button>
                    </div>
                  </div>
                ) : (
                  <>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '8px' }}>
                      <div style={{ fontWeight: 600 }}>{r.descricao || 'Sem descrição'}</div>
                      <div style={{ display: 'flex', gap: '8px' }}>
                        <button 
                          type="button"
                          onClick={() => {
                            setEditingRenovacaoId(r.id);
                            setEditRenovacaoData({
                              descricao: r.descricao || '',
                              nova_data_vigencia: r.nova_data_vigencia ? new Date(r.nova_data_vigencia).toISOString().split('T')[0] : ''
                            });
                          }}
                          style={{ background: 'none', border: 'none', color: 'var(--text-main)', cursor: 'pointer' }}
                          title="Editar Renovação"
                        >
                          <Edit size={16} />
                        </button>
                        <button 
                          type="button"
                          onClick={async () => {
                            if (!window.confirm('Deseja excluir totalmente esta renovação?')) return;
                            try {
                              await axios.delete(`/api/documentos/renovacoes/${r.id}`);
                              fetchRenovacoes();
                              onSave();
                            } catch (err) {
                              alert('Erro ao excluir renovação.');
                            }
                          }}
                          style={{ background: 'none', border: 'none', color: 'var(--danger)', cursor: 'pointer' }}
                          title="Excluir Renovação Inteira"
                        >
                          <Trash2 size={16} />
                        </button>
                      </div>
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: '8px', fontSize: '0.9rem', color: 'var(--text-muted)' }}>
                      <div>Nova Vigência: <span style={{ color: 'var(--text-main)' }}>{new Date(r.nova_data_vigencia).toLocaleDateString('pt-BR', { timeZone: 'UTC' })}</span></div>
                    </div>
                    {r.anexos && (
                      <div style={{ marginTop: '12px', display: 'flex', alignItems: 'center', gap: '12px' }}>
                        <a 
                          href={withAuthToken(`/api/documentos/renovacoes/${r.id}/anexo`)}
                          target="_blank" 
                          rel="noopener noreferrer"
                          style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: '0.85rem', color: 'var(--primary)', textDecoration: 'none', background: 'rgba(59, 130, 246, 0.1)', padding: '4px 8px', borderRadius: '4px' }}
                        >
                          <FileText size={14} /> Visualizar PDF
                        </a>
                        <button 
                          type="button"
                          onClick={async () => {
                            if (!window.confirm('Excluir apenas o PDF desta renovação?')) return;
                            try {
                              await axios.delete(`/api/documentos/renovacoes/${r.id}/anexo`);
                              fetchRenovacoes();
                            } catch (err) {
                              alert('Erro ao excluir PDF da renovação.');
                            }
                          }}
                          style={{ background: 'none', border: 'none', color: 'var(--danger)', display: 'flex', alignItems: 'center', gap: '4px', fontSize: '0.85rem', cursor: 'pointer' }}
                        >
                          <Trash2 size={14} /> Remover PDF
                        </button>
                      </div>
                    )}
                  </>
                )}
              </div>
            ))}
          </div>

          {/* Form Nova Renovação */}
          <div style={{ background: 'rgba(255,255,255,0.02)', padding: '16px', borderRadius: '8px', border: '1px solid var(--panel-border)' }}>
            <h4 style={{ margin: '0 0 12px 0', fontSize: '1rem' }}>Registrar Nova Renovação</h4>
            <div className="grid-2-col" style={{marginBottom: '16px' }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                <label style={labelStyle}>Descrição *</label>
                <input 
                  type="text" 
                  value={novaRenovacao.descricao} 
                  onChange={e => setNovaRenovacao({...novaRenovacao, descricao: e.target.value})} 
                  style={inputStyle} 
                  placeholder="Ex: Renovação 2026/2027"
                />
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                <label style={labelStyle}>Nova Data de Vigência *</label>
                <input 
                  type="date" 
                  value={novaRenovacao.nova_data_vigencia} 
                  onChange={e => setNovaRenovacao({...novaRenovacao, nova_data_vigencia: e.target.value})} 
                  style={inputStyle} 
                />
              </div>
            </div>

            <div className="grid-1-col" style={{marginBottom: '16px' }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                <label style={labelStyle}>Anexar PDF da Renovação</label>
                <input 
                  type="file" 
                  accept="application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                  onChange={e => setNovaRenovacao({...novaRenovacao, pdf: e.target.files[0]})} 
                  style={inputStyle} 
                  id="renovacaoPdfInput"
                />
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <button 
                onClick={async () => {
                  if (!novaRenovacao.descricao || !novaRenovacao.nova_data_vigencia) {
                    alert('Preencha a descrição e a nova data de vigência.');
                    return;
                  }
                  setLoadingRenovacao(true);
                  try {
                    const payload = new FormData();
                    payload.append('descricao', novaRenovacao.descricao);
                    payload.append('nova_data_vigencia', novaRenovacao.nova_data_vigencia);
                    if (novaRenovacao.pdf) { const safeName = novaRenovacao.pdf.name.normalize('NFD').replace(/[\\u0300-\\u036f]/g, '').replace(/[^a-zA-Z0-9.\\-_ ]/g, ''); payload.append('pdf', novaRenovacao.pdf, safeName); }

                    await axios.post(`/api/documentos/${documento.id}/renovacoes`, payload);
                    
                    setNovaRenovacao({ descricao: '', nova_data_vigencia: '', pdf: null });
                    document.getElementById('renovacaoPdfInput').value = '';
                    fetchRenovacoes();
                    
                    // Notifica a listagem pra atualizar o Documento original (vigência nova)
                    onSave();
                  } catch (err) {
                    console.error(err);
                    alert('Erro ao salvar renovação.');
                  } finally {
                    setLoadingRenovacao(false);
                  }
                }} 
                disabled={loadingRenovacao} 
                style={{...saveBtnStyle, background: 'var(--success)'}}
              >
                {loadingRenovacao ? 'Adicionando...' : <><Plus size={18}/> Adicionar Renovação</>}
              </button>
            </div>
          </div>
        </div>
      </div>

      {showAbrirEsclarecimento && (
        <ModalAbrirEsclarecimento
          entidadeTipo="cnd_documento"
          entidade={documento}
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

export default ModalEditarDocumento;
