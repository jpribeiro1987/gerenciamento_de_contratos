import React, { useState, useEffect } from 'react';
import axios from 'axios';
import { Save, Plus, Trash2, RotateCcw, ListChecks, Scale } from 'lucide-react';
import { notify, confirmAction } from '../utils/notify';

const SECTION_LABELS = {
  etapa1: 'Etapa 1 — Triagem Inicial (Contratos)',
  tecnica: 'Etapa 2 — Validação Técnica e de Escopo',
  financeiro: 'Etapa 3 — Financeiro / Compras',
  etapa5: 'Etapa 4 — Consolidação, Assinatura e Publicação'
};

const ConfigChecklistsRevisao = () => {
  const [templates, setTemplates] = useState({ etapa1: [], tecnica: [], financeiro: [], etapa5: [] });
  const [defaults, setDefaults] = useState(null);
  const [emailJuridico, setEmailJuridico] = useState('');
  const [activeSection, setActiveSection] = useState('etapa1');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    Promise.all([
      axios.get('/api/revisoes-contratuais/checklists-config'),
      axios.get('/api/config')
    ])
      .then(([resChk, resCfg]) => {
        setTemplates(resChk.data?.templates || { etapa1: [], tecnica: [], financeiro: [], etapa5: [] });
        setDefaults(resChk.data?.defaults || null);
        setEmailJuridico(resCfg.data?.EMAIL_JURIDICO_PADRAO || '');
      })
      .catch(() => notify.error('Erro ao carregar configurações de revisão contratual.'))
      .finally(() => setLoading(false));
  }, []);

  const handleUpdateItem = (section, idx, field, value) => {
    setTemplates(prev => ({
      ...prev,
      [section]: prev[section].map((it, i) => i === idx ? { ...it, [field]: value } : it)
    }));
  };

  const handleAddItem = (section) => {
    setTemplates(prev => ({
      ...prev,
      [section]: [
        ...prev[section],
        { key: `custom_${Date.now()}`, titulo: '', descricao: '' }
      ]
    }));
  };

  const handleRemoveItem = (section, idx) => {
    setTemplates(prev => ({
      ...prev,
      [section]: prev[section].filter((_, i) => i !== idx)
    }));
  };

  const handleRestoreDefaults = async () => {
    if (!defaults) return;
    const ok = await confirmAction({
      title: 'Restaurar Checklists Padrão',
      message: 'Restaurar todos os checklists de Elaboração e Revisão Contratual para os itens originais de fábrica?',
      confirmText: 'Restaurar Padrão'
    });
    if (!ok) return;
    setTemplates(defaults);
    notify.info('Itens padrão carregados. Clique em "Salvar Alterações" para confirmar.');
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await Promise.all([
        axios.put('/api/revisoes-contratuais/checklists-config', templates),
        axios.put('/api/config', { EMAIL_JURIDICO_PADRAO: emailJuridico.trim() })
      ]);
      notify.success('E-mail do Jurídico padrão e checklists customizados salvos com sucesso!');
    } catch (err) {
      notify.error(err.response?.data?.error || 'Erro ao salvar configurações.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return <div className="glass-card" style={{ padding: '24px', color: 'var(--text-muted)' }}>Carregando checklists...</div>;
  }

  const currentItems = templates[activeSection] || [];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px', maxWidth: '900px' }}>
      <div className="glass-card" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
        <h2 style={{ margin: 0, fontSize: '1.2rem', display: 'flex', alignItems: 'center', gap: '8px' }}>
          <Scale size={20} color="var(--primary)" /> E-mail Padrão do Jurídico Terceirizado
        </h2>
        <p style={{ margin: 0, fontSize: '0.86rem', color: 'var(--text-muted)' }}>
          Preenchido automaticamente ao clicar em "Enviar Minuta ao Jurídico" na Etapa 4 de Elaboração e Revisão Contratual (pode ser alterado caso a caso).
        </p>
        <input
          type="email"
          value={emailJuridico}
          onChange={(e) => setEmailJuridico(e.target.value)}
          placeholder="Ex: juridico@escritorio.com.br"
          style={{
            padding: '10px 12px',
            borderRadius: '8px',
            border: '1px solid var(--panel-border)',
            background: 'rgba(0,0,0,0.08)',
            color: 'var(--text-main)'
          }}
        />
      </div>

      <div className="glass-card" style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
          <div>
            <h2 style={{ margin: 0, fontSize: '1.2rem', display: 'flex', alignItems: 'center', gap: '8px' }}>
              <ListChecks size={20} color="var(--primary)" /> Checklists Personalizáveis de Revisão Contratual
            </h2>
            <p style={{ margin: '4px 0 0', fontSize: '0.85rem', color: 'var(--text-muted)' }}>
              Os itens configurados aqui serão aplicados automaticamente em todos os novos processos de Elaboração e Revisão Contratual.
            </p>
          </div>
          <button
            type="button"
            onClick={handleRestoreDefaults}
            style={{
              padding: '8px 12px',
              borderRadius: '8px',
              border: '1px solid var(--panel-border)',
              background: 'transparent',
              color: 'var(--text-main)',
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              fontSize: '0.84rem'
            }}
          >
            <RotateCcw size={15} /> Restaurar Padrão
          </button>
        </div>

        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          {Object.entries(SECTION_LABELS).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setActiveSection(key)}
              style={{
                padding: '8px 14px',
                borderRadius: '8px',
                border: '1px solid var(--panel-border)',
                background: activeSection === key ? 'var(--primary)' : 'rgba(0,0,0,0.06)',
                color: activeSection === key ? '#fff' : 'var(--text-main)',
                fontWeight: 600,
                fontSize: '0.83rem',
                cursor: 'pointer'
              }}
            >
              {label} ({(templates[key] || []).length})
            </button>
          ))}
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
          {currentItems.map((item, idx) => (
            <div
              key={item.key || idx}
              style={{
                display: 'grid',
                gridTemplateColumns: '1fr 1.6fr auto',
                gap: '10px',
                alignItems: 'center',
                padding: '10px',
                borderRadius: '8px',
                border: '1px solid var(--panel-border)',
                background: 'rgba(0,0,0,0.04)'
              }}
            >
              <input
                type="text"
                value={item.titulo}
                onChange={(e) => handleUpdateItem(activeSection, idx, 'titulo', e.target.value)}
                placeholder="Título do item"
                style={{ padding: '8px 10px', borderRadius: '6px', border: '1px solid var(--panel-border)', background: 'var(--panel-bg)', color: 'var(--text-main)', fontSize: '0.88rem', fontWeight: 600 }}
              />
              <input
                type="text"
                value={item.descricao}
                onChange={(e) => handleUpdateItem(activeSection, idx, 'descricao', e.target.value)}
                placeholder="Descrição / orientação para o avaliador"
                style={{ padding: '8px 10px', borderRadius: '6px', border: '1px solid var(--panel-border)', background: 'var(--panel-bg)', color: 'var(--text-main)', fontSize: '0.85rem' }}
              />
              <button
                type="button"
                onClick={() => handleRemoveItem(activeSection, idx)}
                disabled={currentItems.length <= 1}
                title="Remover item"
                style={{
                  background: 'transparent',
                  border: 'none',
                  color: 'var(--danger)',
                  cursor: currentItems.length <= 1 ? 'not-allowed' : 'pointer',
                  opacity: currentItems.length <= 1 ? 0.4 : 1,
                  padding: '6px'
                }}
              >
                <Trash2 size={16} />
              </button>
            </div>
          ))}
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', marginTop: '6px' }}>
          <button
            type="button"
            onClick={() => handleAddItem(activeSection)}
            style={{
              padding: '9px 14px',
              borderRadius: '8px',
              border: '1px solid var(--panel-border)',
              background: 'transparent',
              color: 'var(--primary)',
              fontWeight: 600,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px'
            }}
          >
            <Plus size={16} /> Adicionar Item ao Checklist
          </button>

          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            style={{
              padding: '10px 20px',
              borderRadius: '8px',
              border: 'none',
              background: 'var(--primary)',
              color: '#fff',
              fontWeight: 600,
              cursor: saving ? 'not-allowed' : 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '8px'
            }}
          >
            <Save size={16} /> {saving ? 'Salvando...' : 'Salvar Alterações'}
          </button>
        </div>
      </div>
    </div>
  );
};

export default ConfigChecklistsRevisao;
