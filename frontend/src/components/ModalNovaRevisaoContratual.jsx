import React, { useEffect, useState } from 'react';
import axios from 'axios';
import { X, FileCheck2, Send, Save, FilePlus2, RefreshCcw, Search, FileText } from 'lucide-react';
import AnexosUploader from './AnexosUploader';
import DocumentViewerModal from './DocumentViewerModal';
import { notify } from '../utils/notify';

const ModalNovaRevisaoContratual = ({ onClose, onCreated, initialContrato = null, isGestorSolicitacao = false }) => {
  const [setores, setSetores] = useState([]);
  const [contratos, setContratos] = useState([]);
  const [modelos, setModelos] = useState([]);
  const [buscaContrato, setBuscaContrato] = useState('');
  const [unidades, setUnidades] = useState(['Valor Mensal', 'Valor Semestral', 'Valor Anual', 'Unidade', 'Outro']);
  const [files, setFiles] = useState([]);
  const [dispararImediatamente, setDispararImediatamente] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [viewerData, setViewerData] = useState(null);

  const initVig = initialContrato?.data_vigencia_fim
    ? new Date(initialContrato.data_vigencia_fim).toISOString().split('T')[0]
    : '';

  const [form, setForm] = useState({
    tipo_processo: initialContrato ? 'REVISAO' : 'ELABORACAO',
    prioridade: 'NORMAL',
    contrato_origem_id: initialContrato ? String(initialContrato.id) : '',
    modelo_minuta_id: '',
    numero_processo: '',
    contraparte: initialContrato?.empresa || '',
    objeto_resumido: initialContrato
      ? `Revisão contratual — ${initialContrato.empresa}${initialContrato.observacao ? ` (${initialContrato.observacao.slice(0, 100)})` : ''}`
      : '',
    justificativa_demanda: '',
    prazo_limite: '',
    valor_estimado: initialContrato?.valor !== null && initialContrato?.valor !== undefined ? String(initialContrato.valor) : '',
    unidade_medida: initialContrato?.unidade_medida || 'Valor Mensal',
    data_vigencia_prevista: initVig,
    setor_tecnico_id: initialContrato?.setorId ? String(initialContrato.setorId) : '',
    setor_financeiro_id: ''
  });

  useEffect(() => {
    axios.get('/api/setores').then((res) => {
      const list = res.data || [];
      setSetores(list);

      const findByKeywords = (kws) => list.find(s => kws.some(k => (s.nome || '').toLowerCase().includes(k)));
      const fin = findByKeywords(['financ', 'compra', 'contab', 'fatur', 'orçam']);

      setForm(prev => ({
        ...prev,
        setor_financeiro_id: prev.setor_financeiro_id || (fin ? String(fin.id) : '')
      }));
    }).catch(() => {});

    axios.get('/api/contratos').then((res) => {
      setContratos(res.data || []);
    }).catch(() => {});

    axios.get('/api/revisoes-contratuais/modelos').then((res) => {
      setModelos(res.data || []);
    }).catch(() => {});

    axios.get('/api/config').then((res) => {
      if (res.data?.UNIDADES_MEDIDA) {
        const list = res.data.UNIDADES_MEDIDA.split(',').map(s => s.trim()).filter(Boolean);
        if (list.length > 0) setUnidades(list);
      }
    }).catch(() => {});
  }, []);

  const handleChange = (e) => {
    const { name, value } = e.target;
    setForm(prev => ({ ...prev, [name]: value }));
  };

  const handleSelectTipo = (tipo) => {
    setError('');
    setForm(prev => ({
      ...prev,
      tipo_processo: tipo,
      contrato_origem_id: tipo === 'ELABORACAO' ? '' : prev.contrato_origem_id
    }));
  };

  const handleSelectContratoExistente = (contratoIdStr) => {
    const c = contratos.find(item => String(item.id) === String(contratoIdStr));
    if (!c) {
      setForm(prev => ({ ...prev, contrato_origem_id: '' }));
      return;
    }

    const vigStr = c.data_vigencia_fim ? new Date(c.data_vigencia_fim).toISOString().split('T')[0] : '';
    setForm(prev => ({
      ...prev,
      contrato_origem_id: String(c.id),
      contraparte: c.empresa || prev.contraparte,
      valor_estimado: c.valor !== null && c.valor !== undefined ? String(c.valor) : '',
      unidade_medida: c.unidade_medida || prev.unidade_medida,
      data_vigencia_prevista: vigStr,
      setor_tecnico_id: c.setorId ? String(c.setorId) : prev.setor_tecnico_id,
      objeto_resumido: prev.objeto_resumido.trim()
        ? prev.objeto_resumido
        : `Revisão contratual — ${c.empresa}${c.observacao ? ` (${c.observacao.slice(0, 100)})` : ''}`
    }));
  };

  const contratosFiltrados = contratos.filter(c => {
    if (!buscaContrato.trim()) return true;
    const q = buscaContrato.toLowerCase();
    return (c.empresa || '').toLowerCase().includes(q)
      || (c.setor?.nome || '').toLowerCase().includes(q)
      || String(c.id).includes(q);
  });

  const contratoSelecionado = contratos.find(c => String(c.id) === String(form.contrato_origem_id));

  const handleVisualizarContratoSelecionado = async () => {
    if (!contratoSelecionado) return;
    try {
      const res = await axios.get(`/api/contratos/${contratoSelecionado.id}/aditivos`);
      const aditivos = res.data || [];
      const docs = [];
      aditivos.forEach((ad) => {
        if (ad.anexos) {
          docs.push({
            id: `aditivo-${ad.id}`,
            title: `Aditivo - ${new Date(ad.criado_em).toLocaleDateString('pt-BR', { timeZone: 'UTC' })} (${ad.descricao || 'Sem descrição'})`,
            url: `/api/contratos/aditivos/${ad.id}/anexo`,
            isWord: ad.anexos.includes('msword') || ad.anexos.includes('wordprocessingml')
          });
        }
      });
      if (contratoSelecionado.anexos) {
        docs.push({
          id: `original-${contratoSelecionado.id}`,
          title: 'Contrato Original',
          url: `/api/contratos/${contratoSelecionado.id}/anexo`,
          isWord: contratoSelecionado.anexos.includes('msword') || contratoSelecionado.anexos.includes('wordprocessingml')
        });
      }
      if (docs.length === 0) {
        notify.warning('Nenhum PDF encontrado para este contrato ou seus aditivos.');
        return;
      }
      setViewerData({
        title: `Contrato: ${contratoSelecionado.empresa}`,
        documents: docs
      });
    } catch (err) {
      notify.error('Erro ao carregar documentos do contrato.');
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (form.tipo_processo === 'REVISAO' && !form.contrato_origem_id) {
      setError('Selecione o contrato já cadastrado no sistema que será revisado.');
      return;
    }

    if (!form.contraparte.trim() || !form.objeto_resumido.trim()) {
      setError('Preencha a Contraparte e o Objeto Resumido.');
      return;
    }

    if (dispararImediatamente && !form.setor_tecnico_id && !form.setor_financeiro_id) {
      setError('Selecione ao menos um setor avaliador para disparar imediatamente.');
      return;
    }

    setLoading(true);
    try {
      const fd = new FormData();
      Object.entries(form).forEach(([k, v]) => {
        if (v !== null && v !== undefined && v !== '') {
          fd.append(k, String(v));
        }
      });

      for (const item of files) {
        const safeName = item.file.name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9.\-_ ]/g, '_');
        fd.append('anexos', item.file, safeName);
      }

      const res = await axios.post('/api/revisoes-contratuais', fd);
      let revisaoCriada = res.data;

      if (!isGestorSolicitacao && dispararImediatamente) {
        const dispRes = await axios.post(`/api/revisoes-contratuais/${revisaoCriada.id}/disparar`);
        revisaoCriada = dispRes.data.revisao;
      }

      notify.success(
        isGestorSolicitacao
          ? `Solicitação ${revisaoCriada.numero_processo} enviada ao Setor de Contratos!`
          : `Processo ${revisaoCriada.numero_processo} criado com sucesso!`
      );
      window.dispatchEvent(new Event('revisoes-updated'));
      if (onCreated) onCreated(revisaoCriada);
      onClose();
    } catch (err) {
      console.error(err);
      setError(err.response?.data?.error || 'Erro ao criar processo de elaboração e revisão contratual.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={overlayStyle}>
      <div className="glass-card" style={modalStyle}>
        <div className="flex-between" style={{ marginBottom: '20px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <div style={{ background: 'rgba(79, 70, 229, 0.15)', color: 'var(--primary)', padding: '8px', borderRadius: '10px', display: 'flex' }}>
              <FileCheck2 size={22} />
            </div>
            <div>
              <h2 style={{ fontSize: '1.3rem', margin: 0 }}>
                {isGestorSolicitacao ? 'Solicitar Novo Contrato / Revisão Contratual' : 'Nova Elaboração e Revisão Contratual (Pré-Assinatura)'}
              </h2>
              <div style={{ fontSize: '0.84rem', color: 'var(--text-muted)', marginTop: '2px' }}>
                {isGestorSolicitacao
                  ? 'Envie a demanda e proposta comercial para a fila de Triagem do Setor de Contratos'
                  : 'Etapa 1 — Escolha entre elaborar um novo contrato ou revisar um contrato já cadastrado'}
              </div>
            </div>
          </div>
          <button type="button" onClick={onClose} style={closeBtnStyle}><X size={22} /></button>
        </div>

        {error && (
          <div style={{ padding: '10px 14px', borderRadius: '8px', background: 'rgba(239,68,68,0.12)', border: '1px solid rgba(239,68,68,0.3)', color: 'var(--danger)', marginBottom: '14px', fontSize: '0.88rem' }}>
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          {/* Seletor de Tipo: Elaboração vs Revisão Contratual */}
          <div className="grid-2-col">
            <button
              type="button"
              onClick={() => handleSelectTipo('ELABORACAO')}
              style={{
                padding: '12px 14px',
                borderRadius: '10px',
                textAlign: 'left',
                cursor: 'pointer',
                border: form.tipo_processo === 'ELABORACAO' ? '2px solid var(--primary)' : '1px solid var(--panel-border)',
                background: form.tipo_processo === 'ELABORACAO' ? 'rgba(79, 70, 229, 0.12)' : 'rgba(0,0,0,0.05)',
                color: 'var(--text-main)',
                display: 'flex',
                alignItems: 'flex-start',
                gap: '10px'
              }}
            >
              <FilePlus2 size={20} color="var(--primary)" style={{ flexShrink: 0, marginTop: '2px' }} />
              <div>
                <div style={{ fontWeight: 700, fontSize: '0.92rem' }}>Elaboração de Novo Contrato</div>
                <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginTop: '2px' }}>
                  Cria uma minuta do zero e, ao publicar na Etapa 5, cadastra um novo contrato.
                </div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => handleSelectTipo('REVISAO')}
              style={{
                padding: '12px 14px',
                borderRadius: '10px',
                textAlign: 'left',
                cursor: 'pointer',
                border: form.tipo_processo === 'REVISAO' ? '2px solid #7c3aed' : '1px solid var(--panel-border)',
                background: form.tipo_processo === 'REVISAO' ? 'rgba(124, 58, 237, 0.12)' : 'rgba(0,0,0,0.05)',
                color: 'var(--text-main)',
                display: 'flex',
                alignItems: 'flex-start',
                gap: '10px'
              }}
            >
              <RefreshCcw size={20} color="#8b5cf6" style={{ flexShrink: 0, marginTop: '2px' }} />
              <div>
                <div style={{ fontWeight: 700, fontSize: '0.92rem' }}>Revisão Contratual (Contrato Existente)</div>
                <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginTop: '2px' }}>
                  Vincula a um contrato já cadastrado para renovação, aditivo ou revisão de cláusulas.
                </div>
              </div>
            </button>
          </div>

          {/* Seletor de Contrato já cadastrado quando tipo === REVISAO */}
          {form.tipo_processo === 'REVISAO' && (
            <div style={{
              padding: '14px',
              borderRadius: '10px',
              border: '1px solid rgba(124, 58, 237, 0.35)',
              background: 'rgba(124, 58, 237, 0.06)',
              display: 'flex',
              flexDirection: 'column',
              gap: '10px'
            }}>
              <div style={{ fontWeight: 700, fontSize: '0.88rem', color: '#8b5cf6' }}>
                Selecionar Contrato Já Cadastrado no Sistema *
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', background: 'rgba(0,0,0,0.1)', border: '1px solid var(--panel-border)', borderRadius: '8px', padding: '0 10px' }}>
                <Search size={16} color="var(--text-muted)" />
                <input
                  type="text"
                  value={buscaContrato}
                  onChange={(e) => setBuscaContrato(e.target.value)}
                  placeholder="Filtrar contratos por empresa, setor ou ID..."
                  style={{ background: 'transparent', border: 'none', color: 'var(--text-main)', padding: '8px 0', outline: 'none', flex: 1, fontSize: '0.88rem', fontFamily: 'inherit' }}
                />
              </div>

              <select
                required
                value={form.contrato_origem_id}
                onChange={(e) => handleSelectContratoExistente(e.target.value)}
                style={inputStyle}
              >
                <option value="">Selecione o contrato ({contratosFiltrados.length} encontrados)...</option>
                {contratosFiltrados.map(c => (
                  <option key={c.id} value={c.id}>
                    #{c.id} — {c.empresa} ({c.setor?.nome || 'Sem setor'}) {c.data_vigencia_fim ? `• Venc: ${new Date(c.data_vigencia_fim).toLocaleDateString('pt-BR', { timeZone: 'UTC' })}` : ''} [{c.status}]
                  </option>
                ))}
              </select>

              {contratoSelecionado && (
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px', fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                  <span>
                    Dados preenchidos automaticamente a partir do Contrato <strong>#{contratoSelecionado.id}</strong> ({contratoSelecionado.empresa}).
                  </span>
                  {(contratoSelecionado.anexos || (contratoSelecionado.aditivos && contratoSelecionado.aditivos.length > 0)) && (
                    <button
                      type="button"
                      onClick={handleVisualizarContratoSelecionado}
                      style={{ background: 'none', border: 'none', padding: 0, color: 'var(--primary)', fontWeight: 600, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: 'inherit' }}
                    >
                      <FileText size={14} /> Visualizar Contrato Original e Aditivos
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          <div className="grid-3-col">
            {!isGestorSolicitacao && (
              <div style={fieldCol}>
                <label style={labelStyle}>Nº do Processo (vazio = automático)</label>
                <input
                  type="text"
                  name="numero_processo"
                  value={form.numero_processo}
                  onChange={handleChange}
                  placeholder={form.tipo_processo === 'REVISAO' ? 'Ex: REV-2026-0001' : 'Ex: ELB-2026-0001'}
                  style={inputStyle}
                />
              </div>
            )}
            <div style={fieldCol}>
              <label style={labelStyle}>Contraparte (Fornecedor / Cliente) *</label>
              <input
                type="text"
                name="contraparte"
                required
                value={form.contraparte}
                onChange={handleChange}
                placeholder="Razão Social ou Nome"
                style={inputStyle}
              />
            </div>
            <div style={fieldCol}>
              <label style={labelStyle}>Prioridade / Urgência</label>
              <select name="prioridade" value={form.prioridade} onChange={handleChange} style={inputStyle}>
                <option value="NORMAL">Normal</option>
                <option value="ALTA">Alta</option>
                <option value="URGENTE">Urgente</option>
              </select>
            </div>
          </div>

          <div style={fieldCol}>
            <label style={labelStyle}>Objeto Resumido *</label>
            <textarea
              name="objeto_resumido"
              required
              rows={2}
              value={form.objeto_resumido}
              onChange={handleChange}
              placeholder="Descreva brevemente o escopo/objeto do contrato ou o motivo da revisão..."
              style={{ ...inputStyle, resize: 'vertical' }}
            />
          </div>

          {isGestorSolicitacao && (
            <div style={fieldCol}>
              <label style={labelStyle}>Justificativa da Contratação / Revisão</label>
              <textarea
                name="justificativa_demanda"
                rows={2}
                value={form.justificativa_demanda}
                onChange={handleChange}
                placeholder="Explique a necessidade operacional, impacto e urgência desta demanda..."
                style={{ ...inputStyle, resize: 'vertical' }}
              />
            </div>
          )}

          {modelos.length > 0 && form.tipo_processo === 'ELABORACAO' && (
            <div style={fieldCol}>
              <label style={labelStyle}>Usar Modelo de Minuta Padrão (opcional — anexado automaticamente como v1)</label>
              <select name="modelo_minuta_id" value={form.modelo_minuta_id} onChange={handleChange} style={inputStyle}>
                <option value="">Nenhum modelo (subirei a minuta manualmente abaixo)</option>
                {modelos.map(m => (
                  <option key={m.id} value={m.id}>
                    [{m.categoria}] {m.titulo} ({m.arquivo_nome})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="grid-4-col">
            <div style={fieldCol}>
              <label style={labelStyle}>Prazo Limite Aprovações</label>
              <input type="date" name="prazo_limite" value={form.prazo_limite} onChange={handleChange} style={inputStyle} />
            </div>
            <div style={fieldCol}>
              <label style={labelStyle}>Valor Estimado (R$)</label>
              <input type="number" step="0.01" name="valor_estimado" value={form.valor_estimado} onChange={handleChange} placeholder="0,00" style={inputStyle} />
            </div>
            <div style={fieldCol}>
              <label style={labelStyle}>Unidade de Medida</label>
              <select name="unidade_medida" value={form.unidade_medida} onChange={handleChange} style={inputStyle}>
                {unidades.map((u, idx) => <option key={idx} value={u}>{u}</option>)}
              </select>
            </div>
            <div style={fieldCol}>
              <label style={labelStyle}>Vigência Prevista</label>
              <input type="date" name="data_vigencia_prevista" value={form.data_vigencia_prevista} onChange={handleChange} style={inputStyle} />
            </div>
          </div>

          {!isGestorSolicitacao && (
            <div style={{ padding: '14px', borderRadius: '10px', border: '1px solid var(--panel-border)', background: 'rgba(79,70,229,0.05)' }}>
              <div style={{ fontWeight: 700, fontSize: '0.88rem', marginBottom: '10px', color: 'var(--primary)' }}>
                Setores Avaliadores (Etapas 2 e 3 em paralelo)
              </div>
              <div className="grid-2-col">
                <div style={fieldCol}>
                  <label style={labelStyle}>Etapa 2: Área Técnica / Solicitante</label>
                  <select name="setor_tecnico_id" value={form.setor_tecnico_id} onChange={handleChange} style={inputStyle}>
                    <option value="">(Não atribuído)</option>
                    {setores.map(s => <option key={s.id} value={s.id}>{s.nome}</option>)}
                  </select>
                </div>
                <div style={fieldCol}>
                  <label style={labelStyle}>Etapa 3: Financeiro / Compras</label>
                  <select name="setor_financeiro_id" value={form.setor_financeiro_id} onChange={handleChange} style={inputStyle}>
                    <option value="">(Não atribuído)</option>
                    {setores.map(s => <option key={s.id} value={s.id}>{s.nome}</option>)}
                  </select>
                </div>
              </div>
              <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginTop: '8px' }}>
                * A análise do Jurídico terceirizado é encaminhada por e-mail na Etapa 4 com rastreio de SLA.
              </div>
            </div>
          )}

          <div style={fieldCol}>
            <label style={labelStyle}>
              {isGestorSolicitacao
                ? 'Proposta Comercial, Orçamentos e Anexos (suporta Ctrl+V)'
                : 'Minuta Base (v1), Proposta Comercial e Anexos Técnicos (suporta Ctrl+V)'}
            </label>
            <AnexosUploader files={files} setFiles={setFiles} listenGlobalPaste={true} />
          </div>

          {!isGestorSolicitacao && (
            <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.88rem', cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={dispararImediatamente}
                onChange={(e) => setDispararImediatamente(e.target.checked)}
                style={{ width: '17px', height: '17px' }}
              />
              <span>Disparar imediatamente para análise simultânea dos setores selecionados após criar</span>
            </label>
          )}

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '6px' }}>
            <button type="button" onClick={onClose} disabled={loading} style={cancelBtnStyle}>Cancelar</button>
            <button type="submit" disabled={loading} style={saveBtnStyle}>
              {(dispararImediatamente || isGestorSolicitacao) ? <Send size={16} /> : <Save size={16} />}
              {loading
                ? 'Salvando...'
                : isGestorSolicitacao
                  ? 'Enviar Solicitação para Contratos'
                  : (dispararImediatamente ? 'Criar e Disparar para Áreas' : 'Criar em Triagem (Etapa 1)')}
            </button>
          </div>
        </form>
      </div>

      {viewerData && (
        <DocumentViewerModal
          title={viewerData.title}
          documents={viewerData.documents}
          onClose={() => setViewerData(null)}
        />
      )}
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
  maxWidth: '840px',
  background: 'var(--bg-color)',
  padding: '28px',
  maxHeight: '92vh',
  overflowY: 'auto'
};

const closeBtnStyle = { background: 'transparent', border: 'none', color: 'var(--text-main)', cursor: 'pointer', padding: '4px' };
const fieldCol = { display: 'flex', flexDirection: 'column', gap: '6px' };
const labelStyle = { fontWeight: 600, fontSize: '0.84rem', color: 'var(--text-muted)' };
const inputStyle = {
  background: 'rgba(0,0,0,0.12)',
  border: '1px solid var(--panel-border)',
  color: 'var(--text-main)',
  padding: '10px 12px',
  borderRadius: '8px',
  outline: 'none',
  fontFamily: 'inherit',
  fontSize: '0.92rem'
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
const saveBtnStyle = {
  background: 'var(--primary)',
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

export default ModalNovaRevisaoContratual;
