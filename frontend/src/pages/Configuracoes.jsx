import React, { useState, useEffect } from 'react';
import axios from 'axios';
import { Save, Mail, Server, Clock, Download, Upload, Settings, ShieldCheck, HardDrive, Trash2, Play, RefreshCw, ListChecks, Hash } from 'lucide-react';
import FilaEmails from './FilaEmails';
import AuditoriaLogs from './AuditoriaLogs';
import ConfigChecklistsRevisao from '../components/ConfigChecklistsRevisao';
import { notify, confirmAction, downloadAuthBlob } from '../utils/notify';

const formatBytes = (bytes) => {
  const b = Number(bytes || 0);
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
  if (b < 1024 * 1024 * 1024) return `${(b / (1024 * 1024)).toFixed(2)} MB`;
  return `${(b / (1024 * 1024 * 1024)).toFixed(2)} GB`;
};

const Configuracoes = ({ userRole = 'ADMIN' }) => {
  const [subTab, setSubTab] = useState('geral'); // 'geral' | 'fila_emails' | 'auditoria'
  const [config, setConfig] = useState({
    APP_BASE_URL: 'http://sg.hsa/',
    EMAIL_TEMPLATE_SUBJECT_CONTRATO: '',
    EMAIL_TEMPLATE_BODY_CONTRATO: '',
    EMAIL_TEMPLATE_SUBJECT_ITT: '',
    EMAIL_TEMPLATE_BODY_ITT: '',
    EMAIL_TEMPLATE_SUBJECT_DOC: '',
    EMAIL_TEMPLATE_BODY_DOC: '',
    ALERT_CRON_TIME: '06:00',
    UNIDADES_MEDIDA: 'Valor Mensal, Valor Semestral, Valor Anual, Unidade, Por Kilo, Outro',
    BACKUP_AUTO_ENABLED: 'true',
    BACKUP_CRON_TIME: '03:00',
    BACKUP_RETENTION_DAYS: '15',
    oficioPrefixo: 'OF-',
    oficioDigitos: '3',
    oficioReiniciarAnualmente: 'true',
    oficioNumeroInicial: '0',
    oficioAnonimizadoOcultarSetor: 'false'
  });
  const [smtpConfig, setSmtpConfig] = useState({
    SMTP_HOST: '',
    SMTP_PORT: '587',
    SMTP_USER: '',
    SMTP_PASS: '',
    SMTP_FROM: ''
  });
  
  const [testEmail, setTestEmail] = useState('');
  const [autoBackups, setAutoBackups] = useState([]);
  const [storageStats, setStorageStats] = useState(null);
  const [oficiosResumo, setOficiosResumo] = useState(null);
  const [oficioProximoNumero, setOficioProximoNumero] = useState('1');
  const [savingOficios, setSavingOficios] = useState(false);
  const [runningAutoBackup, setRunningAutoBackup] = useState(false);
  const [migratingDisk, setMigratingDisk] = useState(false);
  
  const [loading, setLoading] = useState(false);
  const [loadingSmtp, setLoadingSmtp] = useState(false);
  const [loadingTest, setLoadingTest] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const fileInputRef = React.useRef(null);

  useEffect(() => {
    fetchConfig();
    fetchSmtpConfig();
    fetchAutoBackups();
    fetchStorageStats();
    fetchOficiosResumo();
  }, []);

  const fetchOficiosResumo = async () => {
    try {
      const res = await axios.get('/api/oficios/resumo');
      setOficiosResumo(res.data || null);
      if (res.data?.proximoNumero) {
        setOficioProximoNumero(String(res.data.proximoNumero));
      }
    } catch (err) {
      console.error(err);
    }
  };

  const fetchAutoBackups = async () => {
    try {
      const res = await axios.get('/api/backup/auto-list');
      setAutoBackups(res.data?.files || []);
    } catch (err) {
      console.error(err);
    }
  };

  const fetchStorageStats = async () => {
    try {
      const res = await axios.get('/api/backup/storage-stats');
      setStorageStats(res.data || null);
    } catch (err) {
      console.error(err);
    }
  };

  const fetchConfig = async () => {
    try {
      const res = await axios.get('/api/config');
      setConfig({
        APP_BASE_URL: res.data.APP_BASE_URL || 'http://sg.hsa/',
        EMAIL_TEMPLATE_SUBJECT_CONTRATO: res.data.EMAIL_TEMPLATE_SUBJECT_CONTRATO || 'Alerta de Vencimento: Contrato {{empresa}}',
        EMAIL_TEMPLATE_BODY_CONTRATO: res.data.EMAIL_TEMPLATE_BODY_CONTRATO || '<p>O contrato com a empresa <b>{{empresa}}</b> (Setor: {{setor}}) vencerá em {{dias}} dias, no dia {{data_vencimento}}.</p>',
        EMAIL_TEMPLATE_SUBJECT_ITT: res.data.EMAIL_TEMPLATE_SUBJECT_ITT || 'Alerta de Vencimento: ITT {{empresa}}',
        EMAIL_TEMPLATE_BODY_ITT: res.data.EMAIL_TEMPLATE_BODY_ITT || '<p>A Instrução Técnica <b>{{empresa}}</b> (Setor: {{setor}}) vencerá em {{dias}} dias, no dia {{data_vencimento}}.</p>',
        EMAIL_TEMPLATE_SUBJECT_DOC: res.data.EMAIL_TEMPLATE_SUBJECT_DOC || 'Alerta de Vencimento: Documento {{empresa}}',
        EMAIL_TEMPLATE_BODY_DOC: res.data.EMAIL_TEMPLATE_BODY_DOC || '<p>O documento <b>{{empresa}}</b> (Setor: {{setor}}) vencerá em {{dias}} dias, no dia {{data_vencimento}}.</p>',
        ALERT_CRON_TIME: res.data.ALERT_CRON_TIME || '06:00',
        UNIDADES_MEDIDA: res.data.UNIDADES_MEDIDA || 'Valor Mensal, Valor Semestral, Valor Anual, Unidade, Por Kilo, Outro',
        BACKUP_AUTO_ENABLED: res.data.BACKUP_AUTO_ENABLED ?? 'true',
        BACKUP_CRON_TIME: res.data.BACKUP_CRON_TIME || '03:00',
        BACKUP_RETENTION_DAYS: res.data.BACKUP_RETENTION_DAYS || '15',
        oficioPrefixo: res.data.oficioPrefixo !== undefined ? res.data.oficioPrefixo : 'OF-',
        oficioDigitos: res.data.oficioDigitos || '3',
        oficioReiniciarAnualmente: res.data.oficioReiniciarAnualmente ?? 'true',
        oficioNumeroInicial: res.data.oficioNumeroInicial ?? '0',
        oficioAnonimizadoOcultarSetor: res.data.oficioAnonimizadoOcultarSetor ?? 'false'
      });
    } catch (err) {
      console.error(err);
    }
  };

  const fetchSmtpConfig = async () => {
    try {
      const res = await axios.get('/api/config/smtp');
      setSmtpConfig(res.data);
    } catch (err) {
      console.error(err);
    }
  };

  const handleChange = (e) => {
    const { name, value } = e.target;
    setConfig(prev => ({ ...prev, [name]: value }));
  };

  const handleSmtpChange = (e) => {
    const { name, value } = e.target;
    setSmtpConfig(prev => ({ ...prev, [name]: value }));
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setLoading(true);
    try {
      const generalConfig = { ...config };
      delete generalConfig.oficioPrefixo;
      delete generalConfig.oficioDigitos;
      delete generalConfig.oficioReiniciarAnualmente;
      delete generalConfig.oficioNumeroInicial;
      delete generalConfig.oficioAnonimizadoOcultarSetor;
      await axios.put('/api/config', generalConfig);
      notify.success('Configurações salvas com sucesso!');
    } catch (err) {
      console.error(err);
      notify.error(err.response?.data?.error || 'Erro ao salvar configurações.');
    } finally {
      setLoading(false);
    }
  };

  const handleSaveOficiosConfig = async (e) => {
    e.preventDefault();
    const parsedNext = parseInt(oficioProximoNumero, 10);
    if (Number.isNaN(parsedNext) || parsedNext < 1) {
      notify.warning('Informe um número inicial válido (mínimo 1).');
      return;
    }
    const minAllowed = (oficiosResumo?.maiorNumeroExistente || 0) + 1;
    if (parsedNext < minAllowed) {
      notify.warning(`Já existe ofício registrado até o nº ${oficiosResumo.maiorNumeroExistente}. O próximo número inicial deve ser no mínimo ${minAllowed}.`);
      return;
    }

    setSavingOficios(true);
    try {
      await axios.put('/api/config', {
        oficioPrefixo: config.oficioPrefixo,
        oficioDigitos: config.oficioDigitos,
        oficioReiniciarAnualmente: config.oficioReiniciarAnualmente,
        oficioAnonimizadoOcultarSetor: config.oficioAnonimizadoOcultarSetor,
        oficioProximoNumeroImplantacao: parsedNext
      });
      notify.success('Parâmetros e número inicial de implantação dos Ofícios salvos com sucesso!');
      await Promise.all([fetchConfig(), fetchOficiosResumo()]);
    } catch (err) {
      console.error(err);
      notify.error(err.response?.data?.error || 'Erro ao salvar parâmetros de Ofícios.');
    } finally {
      setSavingOficios(false);
    }
  };

  const handleSaveSmtp = async (e) => {
    e.preventDefault();
    setLoadingSmtp(true);
    try {
      const res = await axios.post('/api/config/smtp', smtpConfig);
      notify.success(res.data.message || 'Configurações SMTP salvas!');
    } catch (err) {
      console.error(err);
      notify.error(err.response?.data?.error || 'Erro ao salvar configurações SMTP.');
    } finally {
      setLoadingSmtp(false);
    }
  };

  const handleTestEmail = async (e) => {
    e.preventDefault();
    if (!testEmail) return notify.warning('Digite um e-mail para teste.');
    setLoadingTest(true);
    try {
      const res = await axios.post('/api/config/smtp/test', { email: testEmail });
      notify.success(res.data.message || 'E-mail de teste enviado!');
    } catch (err) {
      console.error(err);
      notify.error(err.response?.data?.error || 'Erro ao enviar e-mail de teste.');
    } finally {
      setLoadingTest(false);
    }
  };

  const handleBackup = async () => {
    try {
      await downloadAuthBlob('/api/backup', `backup_contratos_${new Date().toISOString().slice(0, 10)}.zip`);
      notify.success('Download do backup iniciado!');
    } catch (err) {
      notify.error(err.response?.data?.error || 'Erro ao tentar iniciar o download do backup.');
      console.error(err);
    }
  };

  const handleRunAutoBackupNow = async () => {
    setRunningAutoBackup(true);
    try {
      const res = await axios.post('/api/backup/auto-run');
      notify.success(res.data?.message || 'Backup automático gerado com sucesso!');
      fetchAutoBackups();
    } catch (err) {
      notify.error(err.response?.data?.error || 'Erro ao gerar backup no servidor.');
    } finally {
      setRunningAutoBackup(false);
    }
  };

  const handleSaveBackupSchedule = async () => {
    try {
      await axios.put('/api/config', {
        BACKUP_AUTO_ENABLED: config.BACKUP_AUTO_ENABLED,
        BACKUP_CRON_TIME: config.BACKUP_CRON_TIME,
        BACKUP_RETENTION_DAYS: config.BACKUP_RETENTION_DAYS
      });
      notify.success('Agendamento de backup automático salvo!');
    } catch (err) {
      notify.error(err.response?.data?.error || 'Erro ao salvar agendamento.');
    }
  };

  const handleDownloadAutoBackup = async (filename) => {
    try {
      await downloadAuthBlob(`/api/backup/auto/${encodeURIComponent(filename)}`, filename);
    } catch (err) {
      notify.error(err.response?.data?.error || 'Erro ao baixar backup.');
    }
  };

  const handleDeleteAutoBackup = async (filename) => {
    const ok = await confirmAction({
      title: 'Excluir backup armazenado',
      message: `Deseja excluir permanentemente o arquivo "${filename}" do servidor?`,
      confirmText: 'Excluir',
      danger: true
    });
    if (!ok) return;
    try {
      await axios.delete(`/api/backup/auto/${encodeURIComponent(filename)}`);
      notify.success('Arquivo de backup removido.');
      fetchAutoBackups();
    } catch (err) {
      notify.error(err.response?.data?.error || 'Erro ao excluir arquivo de backup.');
    }
  };

  const handleMigrateBase64 = async () => {
    const ok = await confirmAction({
      title: 'Migrar anexos Base64 para disco',
      message: `Esta operação move com segurança os ${storageStats?.legacyBase64Count || 0} anexo(s) legados do banco SQLite para a pasta uploads/ no disco e compacta o dev.db (VACUUM).\n\nTodos os links e visualizações de PDF continuarão funcionando normalmente. Pode levar alguns segundos se o banco for grande. Deseja iniciar?`,
      confirmText: 'Iniciar Migração'
    });
    if (!ok) return;

    setMigratingDisk(true);
    try {
      const res = await axios.post('/api/backup/migrar-anexos-disco');
      const r = res.data?.result;
      notify.success(
        `${res.data?.message || 'Migração concluída!'}${r?.savedBytes ? ` (${formatBytes(r.savedBytes)} liberados no banco)` : ''}`,
        7000
      );
      fetchStorageStats();
    } catch (err) {
      notify.error(err.response?.data?.error || 'Erro ao migrar anexos para o disco.');
    } finally {
      setMigratingDisk(false);
    }
  };

  const handleRestoreClick = async () => {
    const ok = await confirmAction({
      title: 'Restaurar Backup Completo',
      message: 'ATENÇÃO: Restaurar um backup irá substituir TODOS os dados e PDFs atuais do sistema pelo conteúdo do arquivo ZIP selecionado.\n\nDeseja continuar?',
      confirmText: 'Sim, selecionar ZIP',
      danger: true
    });
    if (ok) {
      fileInputRef.current.click();
    }
  };

  const handleFileChange = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    
    setRestoring(true);
    const formData = new FormData();
    formData.append('backup', file);

    try {
      const res = await axios.post('/api/backup/restore', formData);
      notify.success(res.data.message || 'Backup restaurado com sucesso! Recarregando...');
      setTimeout(() => window.location.reload(), 1200);
    } catch (err) {
      console.error(err);
      notify.error(err.response?.data?.error || 'Erro ao restaurar o backup.');
    } finally {
      setRestoring(false);
      e.target.value = '';
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '24px', paddingBottom: '40px' }}>
      <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
        <button
          type="button"
          onClick={() => setSubTab('geral')}
          style={{
            padding: '10px 18px',
            borderRadius: '10px',
            border: '1px solid var(--panel-border)',
            fontWeight: 600,
            fontSize: '0.9rem',
            cursor: 'pointer',
            display: 'inline-flex',
            alignItems: 'center',
            gap: '8px',
            background: subTab === 'geral' ? 'var(--primary)' : 'var(--panel-bg)',
            color: subTab === 'geral' ? '#fff' : 'var(--text-main)'
          }}
        >
          <Settings size={17} /> Configurações Gerais & SMTP
        </button>
        <button
          type="button"
          onClick={() => setSubTab('fila_emails')}
          style={{
            padding: '10px 18px',
            borderRadius: '10px',
            border: '1px solid var(--panel-border)',
            fontWeight: 600,
            fontSize: '0.9rem',
            cursor: 'pointer',
            display: 'inline-flex',
            alignItems: 'center',
            gap: '8px',
            background: subTab === 'fila_emails' ? 'var(--primary)' : 'var(--panel-bg)',
            color: subTab === 'fila_emails' ? '#fff' : 'var(--text-main)'
          }}
        >
          <Mail size={17} /> Fila de E-mails
        </button>
        <button
          type="button"
          onClick={() => setSubTab('auditoria')}
          style={{
            padding: '10px 18px',
            borderRadius: '10px',
            border: '1px solid var(--panel-border)',
            fontWeight: 600,
            fontSize: '0.9rem',
            cursor: 'pointer',
            display: 'inline-flex',
            alignItems: 'center',
            gap: '8px',
            background: subTab === 'auditoria' ? 'var(--primary)' : 'var(--panel-bg)',
            color: subTab === 'auditoria' ? '#fff' : 'var(--text-main)'
          }}
        >
          <ShieldCheck size={17} /> Auditoria (Logs)
        </button>
        <button
          type="button"
          onClick={() => setSubTab('checklists_revisao')}
          style={{
            padding: '10px 18px',
            borderRadius: '10px',
            border: '1px solid var(--panel-border)',
            fontWeight: 600,
            fontSize: '0.9rem',
            cursor: 'pointer',
            display: 'inline-flex',
            alignItems: 'center',
            gap: '8px',
            background: subTab === 'checklists_revisao' ? 'var(--primary)' : 'var(--panel-bg)',
            color: subTab === 'checklists_revisao' ? '#fff' : 'var(--text-main)'
          }}
        >
          <ListChecks size={17} /> Checklists & Jurídico
        </button>
        <button
          type="button"
          onClick={() => setSubTab('oficios')}
          style={{
            padding: '10px 18px',
            borderRadius: '10px',
            border: '1px solid var(--panel-border)',
            fontWeight: 600,
            fontSize: '0.9rem',
            cursor: 'pointer',
            display: 'inline-flex',
            alignItems: 'center',
            gap: '8px',
            background: subTab === 'oficios' ? 'var(--primary)' : 'var(--panel-bg)',
            color: subTab === 'oficios' ? '#fff' : 'var(--text-main)'
          }}
        >
          <Hash size={17} /> Numeração de Ofícios
        </button>
      </div>

      {subTab === 'fila_emails' ? (
        <FilaEmails userRole={userRole} />
      ) : subTab === 'auditoria' ? (
        <AuditoriaLogs />
      ) : subTab === 'checklists_revisao' ? (
        <ConfigChecklistsRevisao />
      ) : subTab === 'oficios' ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '24px', maxWidth: '800px' }}>
          <header>
            <h1 style={{ fontSize: '1.8rem', fontWeight: 600 }}>Numeração de Ofícios</h1>
            <p style={{ color: 'var(--text-muted)', marginTop: '8px' }}>
              Configure o formato da numeração sequencial centralizada, defina o número inicial para implantação e ajuste as regras de anonimização.
            </p>
          </header>

          <form onSubmit={handleSaveOficiosConfig} className="glass-card" style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
            <div style={{
              padding: '14px 18px',
              borderRadius: '10px',
              background: 'rgba(79,70,229,0.1)',
              border: '1px solid rgba(79,70,229,0.35)',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: '10px'
            }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                <span style={{ fontSize: '0.9rem', color: 'var(--text-muted)', fontWeight: 500 }}>
                  Prévia do próximo ofício a ser gerado:
                </span>
                {oficiosResumo && (
                  <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                    {oficiosResumo.maiorNumeroExistente > 0
                      ? `Maior ofício já registrado em ${oficiosResumo.ano}: nº ${oficiosResumo.maiorNumeroExistente} (${oficiosResumo.total} no ano)`
                      : `Nenhum ofício registrado em ${oficiosResumo.ano} — livre para definir qualquer número inicial`}
                  </span>
                )}
              </div>
              <strong style={{ fontSize: '1.35rem', color: 'var(--primary)', letterSpacing: '0.03em' }}>
                {`${config.oficioPrefixo ?? 'OF-'}${String(Math.max(1, parseInt(oficioProximoNumero, 10) || 1)).padStart(Math.max(2, Math.min(6, parseInt(config.oficioDigitos, 10) || 3)), '0')}/${new Date().getFullYear()}`}
              </strong>
            </div>

            <div className="grid-2-col" style={{ gap: '16px' }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                <label style={{ fontWeight: 500, color: 'var(--text-muted)' }}>Prefixo (pode ficar vazio)</label>
                <input
                  type="text"
                  name="oficioPrefixo"
                  value={config.oficioPrefixo}
                  onChange={handleChange}
                  placeholder="Ex.: OF- (ou vazio para 001/2026)"
                  maxLength={20}
                  style={{
                    background: 'rgba(0,0,0,0.2)', border: '1px solid var(--panel-border)',
                    color: 'var(--text-main)', padding: '12px', borderRadius: '6px', outline: 'none'
                  }}
                />
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                <label style={{ fontWeight: 500, color: 'var(--text-muted)' }}>Quantidade de Dígitos (2 a 6)</label>
                <input
                  type="number"
                  name="oficioDigitos"
                  min={2}
                  max={6}
                  value={config.oficioDigitos}
                  onChange={handleChange}
                  style={{
                    background: 'rgba(0,0,0,0.2)', border: '1px solid var(--panel-border)',
                    color: 'var(--text-main)', padding: '12px', borderRadius: '6px', outline: 'none'
                  }}
                />
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                <label style={{ fontWeight: 600, color: 'var(--text-main)' }}>
                  Número Inicial do Ofício (Implantação)
                </label>
                <input
                  type="number"
                  min={(oficiosResumo?.maiorNumeroExistente || 0) + 1}
                  max={999999}
                  value={oficioProximoNumero}
                  onChange={(e) => setOficioProximoNumero(e.target.value)}
                  style={{
                    background: 'rgba(0,0,0,0.2)', border: '1px solid var(--primary)',
                    color: 'var(--text-main)', padding: '12px', borderRadius: '6px', outline: 'none',
                    fontWeight: 600
                  }}
                />
                <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)', lineHeight: 1.4 }}>
                  Informe qual será o <b>próximo número</b> gerado pelo sistema (ex.: informar <b>154</b> fará o próximo ofício ser <b>{`${config.oficioPrefixo ?? 'OF-'}${String(154).padStart(Math.max(2, Math.min(6, parseInt(config.oficioDigitos, 10) || 3)), '0')}/${new Date().getFullYear()}`}</b>).
                  {oficiosResumo?.maiorNumeroExistente > 0 && ` Mínimo permitido: ${oficiosResumo.maiorNumeroExistente + 1}.`}
                </span>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', justifyContent: 'center' }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: '10px', cursor: 'pointer', fontSize: '0.92rem' }}>
                  <input
                    type="checkbox"
                    checked={config.oficioReiniciarAnualmente !== 'false'}
                    onChange={(e) => setConfig(prev => ({ ...prev, oficioReiniciarAnualmente: String(e.target.checked) }))}
                    style={{ width: '17px', height: '17px' }}
                  />
                  Reiniciar numeração anualmente (a cada virada de ano)
                </label>

                <label style={{ display: 'flex', alignItems: 'center', gap: '10px', cursor: 'pointer', fontSize: '0.92rem' }}>
                  <input
                    type="checkbox"
                    checked={config.oficioAnonimizadoOcultarSetor === 'true'}
                    onChange={(e) => setConfig(prev => ({ ...prev, oficioAnonimizadoOcultarSetor: String(e.target.checked) }))}
                    style={{ width: '17px', height: '17px' }}
                  />
                  Ocultar nome do setor em ofícios anonimizados para terceiros
                </label>
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <button
                type="submit"
                disabled={savingOficios}
                style={{
                  background: 'var(--primary)',
                  color: '#fff',
                  border: 'none',
                  padding: '11px 22px',
                  borderRadius: '8px',
                  fontWeight: 600,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '8px'
                }}
              >
                <Save size={18} /> {savingOficios ? 'Salvando...' : 'Salvar Parâmetros de Ofícios'}
              </button>
            </div>
          </form>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '32px', maxWidth: '800px' }}>
          <header>
            <h1 style={{ fontSize: '1.8rem', fontWeight: 600 }}>Configurações do Sistema</h1>
            <p style={{ color: 'var(--text-muted)', marginTop: '8px' }}>
              Gerencie os templates de e-mail, configurações de SMTP, backup e fila de e-mails (Apenas Admin).
            </p>
          </header>

      {/* SMTP Config Section */}
      <div className="glass-card">
        <h2 style={{ fontSize: '1.3rem', marginBottom: '16px', display: 'flex', alignItems: 'center', gap: '8px' }}>
          <Server size={20} color="var(--primary)" /> Configuração SMTP
        </h2>
        
        <form onSubmit={handleSaveSmtp} className="grid-2-col" style={{gap: "20px"}}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', gridColumn: '1 / span 2' }}>
            <label style={{ fontWeight: 500, color: 'var(--text-muted)' }}>Servidor SMTP (Host)</label>
            <input 
              type="text" 
              name="SMTP_HOST" 
              value={smtpConfig.SMTP_HOST} 
              onChange={handleSmtpChange} 
              placeholder="ex: smtp.gmail.com"
              style={{
                background: 'rgba(0,0,0,0.2)', border: '1px solid var(--panel-border)', 
                color: 'var(--text-main)', padding: '12px', borderRadius: '6px', outline: 'none'
              }}
            />
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            <label style={{ fontWeight: 500, color: 'var(--text-muted)' }}>Porta</label>
            <input 
              type="text" 
              name="SMTP_PORT" 
              value={smtpConfig.SMTP_PORT} 
              onChange={handleSmtpChange} 
              placeholder="ex: 587"
              style={{
                background: 'rgba(0,0,0,0.2)', border: '1px solid var(--panel-border)', 
                color: 'var(--text-main)', padding: '12px', borderRadius: '6px', outline: 'none'
              }}
            />
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            <label style={{ fontWeight: 500, color: 'var(--text-muted)' }}>E-mail Remetente (From)</label>
            <input 
              type="email" 
              name="SMTP_FROM" 
              value={smtpConfig.SMTP_FROM} 
              onChange={handleSmtpChange} 
              placeholder="ex: alertas@hospital.com"
              style={{
                background: 'rgba(0,0,0,0.2)', border: '1px solid var(--panel-border)', 
                color: 'var(--text-main)', padding: '12px', borderRadius: '6px', outline: 'none'
              }}
            />
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            <label style={{ fontWeight: 500, color: 'var(--text-muted)' }}>Usuário SMTP</label>
            <input 
              type="text" 
              name="SMTP_USER" 
              value={smtpConfig.SMTP_USER} 
              onChange={handleSmtpChange} 
              style={{
                background: 'rgba(0,0,0,0.2)', border: '1px solid var(--panel-border)', 
                color: 'var(--text-main)', padding: '12px', borderRadius: '6px', outline: 'none'
              }}
            />
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            <label style={{ fontWeight: 500, color: 'var(--text-muted)' }}>Senha SMTP</label>
            <input 
              type="password" 
              name="SMTP_PASS" 
              value={smtpConfig.SMTP_PASS} 
              onChange={handleSmtpChange} 
              style={{
                background: 'rgba(0,0,0,0.2)', border: '1px solid var(--panel-border)', 
                color: 'var(--text-main)', padding: '12px', borderRadius: '6px', outline: 'none'
              }}
            />
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '16px', gridColumn: '1 / span 2' }}>
            <button 
              type="submit" 
              disabled={loadingSmtp} 
              style={{
                background: 'var(--primary)', color: '#fff', border: 'none', 
                padding: '12px 24px', borderRadius: '8px', fontWeight: 600, 
                cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '8px'
              }}
            >
              {loadingSmtp ? 'Salvando...' : <><Save size={20}/> Salvar SMTP</>}
            </button>
          </div>
        </form>

        <div style={{ borderTop: '1px solid var(--panel-border)', marginTop: '24px', paddingTop: '24px' }}>
          <h4 style={{ margin: '0 0 12px 0' }}>Disparar E-mail de Teste</h4>
          <form onSubmit={handleTestEmail} style={{ display: 'flex', gap: '12px' }}>
            <input 
              type="email" 
              placeholder="Digite seu e-mail para receber o teste..." 
              value={testEmail}
              onChange={(e) => setTestEmail(e.target.value)}
              style={{
                flex: 1, background: 'rgba(0,0,0,0.2)', border: '1px solid var(--panel-border)', 
                color: 'var(--text-main)', padding: '12px', borderRadius: '6px', outline: 'none'
              }}
            />
            <button 
              type="submit" 
              disabled={loadingTest} 
              style={{
                background: 'var(--secondary)', color: '#fff', border: 'none', 
                padding: '0 24px', borderRadius: '8px', fontWeight: 600, cursor: 'pointer'
              }}
            >
              {loadingTest ? 'Enviando...' : 'Testar SMTP'}
            </button>
          </form>
        </div>
      </div>

      {/* Email Template Section */}
      <div className="glass-card">
        <h2 style={{ fontSize: '1.3rem', marginBottom: '16px', display: 'flex', alignItems: 'center', gap: '8px' }}>
          <Mail size={20} color="var(--primary)" /> Automação e Alertas
        </h2>
        
        <div style={{ background: 'rgba(59, 130, 246, 0.1)', padding: '16px', borderRadius: '8px', marginBottom: '24px', border: '1px solid rgba(59, 130, 246, 0.2)' }}>
          <h4 style={{ margin: '0 0 8px 0', color: 'var(--primary)' }}>Variáveis Disponíveis</h4>
          <p style={{ margin: 0, fontSize: '0.9rem', color: 'var(--text-muted)', lineHeight: '1.6' }}>
            Você pode utilizar as tags abaixo no Assunto ou no Corpo do e-mail. Elas serão substituídas pelos dados do documento no momento do envio:
            <br/><br/>
            <code>{`{{tipo}}`}</code> : Tipo do documento (Contrato, ITT, etc)<br/>
            <code>{`{{empresa}}`}</code> : Nome da Empresa (ou Título)<br/>
            <code>{`{{setor}}`}</code> : Nome do Setor Responsável<br/>
            <code>{`{{dias}}`}</code> : Dias restantes para o vencimento<br/>
            <code>{`{{data_vencimento}}`}</code> : Data de vigência formatada (ex: 31/12/2026)<br/>
            <code>{`{{status_vencimento}}`}</code> : "VENCERÁ EM" (se no prazo) ou "VENCEU HÁ" (se atrasado)<br/>
            <code>{`{{link}}`}</code> : Endereço do sistema configurado abaixo (ex: http://sg.hsa/)
          </p>
        </div>

        <form onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
          
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            <label style={{ fontWeight: 500, color: 'var(--text-muted)' }}>
              Domínio / URL Base para Links dos E-mails
            </label>
            <input 
              type="url" 
              name="APP_BASE_URL" 
              value={config.APP_BASE_URL} 
              onChange={handleChange} 
              placeholder="http://sg.hsa/"
              required
              style={{
                background: 'rgba(0,0,0,0.2)', border: '1px solid var(--panel-border)', 
                color: 'var(--text-main)', padding: '12px', borderRadius: '6px', outline: 'none'
              }}
            />
            <small style={{ color: 'var(--text-muted)' }}>Domínio utilizado nos links enviados nos e-mails de esclarecimentos (ITT, Contratos, Documentos) e revisões contratuais.</small>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            <label style={{ fontWeight: 500, color: 'var(--text-muted)' }}>
              <Clock size={16} style={{ display: 'inline', verticalAlign: 'middle', marginRight: '6px' }} />
              Horário da Verificação Diária (Robô Automático)
            </label>
            <input 
              type="time" 
              name="ALERT_CRON_TIME" 
              value={config.ALERT_CRON_TIME} 
              onChange={handleChange} 
              required
              style={{
                background: 'rgba(0,0,0,0.2)', border: '1px solid var(--panel-border)', 
                color: 'var(--text-main)', padding: '12px', borderRadius: '6px', outline: 'none', width: '150px'
              }}
            />
            <small style={{ color: 'var(--text-muted)' }}>Horário em que o sistema varrerá os contratos e enviará os alertas.</small>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginTop: '16px' }}>
            <label style={{ fontWeight: 500, color: 'var(--text-muted)' }}>
              Unidades de Medida Permitidas
            </label>
            <textarea 
              name="UNIDADES_MEDIDA" 
              value={config.UNIDADES_MEDIDA} 
              onChange={handleChange} 
              rows={2}
              required
              style={{
                background: 'rgba(0,0,0,0.2)', border: '1px solid var(--panel-border)', 
                color: 'var(--text-main)', padding: '12px', borderRadius: '6px', outline: 'none', resize: 'vertical'
              }}
            />
            <small style={{ color: 'var(--text-muted)' }}>Digite as unidades separadas por vírgula (ex: Valor Mensal, Unidade, Por Kilo)</small>
          </div>

          <hr style={{ border: 'none', borderTop: '1px solid var(--panel-border)' }} />

          {/* CONTRATOS */}
          <div>
            <h3 style={{ fontSize: '1.1rem', marginBottom: '16px', color: 'var(--primary)' }}>Templates para Contratos</h3>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginBottom: '16px' }}>
              <label style={{ fontWeight: 500, color: 'var(--text-muted)' }}>Assunto do E-mail</label>
              <input 
                type="text" 
                name="EMAIL_TEMPLATE_SUBJECT_CONTRATO" 
                value={config.EMAIL_TEMPLATE_SUBJECT_CONTRATO} 
                onChange={handleChange} 
                required
                style={{
                  background: 'rgba(0,0,0,0.2)', border: '1px solid var(--panel-border)', 
                  color: 'var(--text-main)', padding: '12px', borderRadius: '6px', outline: 'none'
                }}
              />
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              <label style={{ fontWeight: 500, color: 'var(--text-muted)' }}>Corpo do E-mail (HTML permitido)</label>
              <textarea 
                name="EMAIL_TEMPLATE_BODY_CONTRATO" 
                value={config.EMAIL_TEMPLATE_BODY_CONTRATO} 
                onChange={handleChange} 
                rows={4}
                required
                style={{
                  background: 'rgba(0,0,0,0.2)', border: '1px solid var(--panel-border)', 
                  color: 'var(--text-main)', padding: '12px', borderRadius: '6px', outline: 'none', resize: 'vertical',
                  fontFamily: 'monospace', fontSize: '0.95rem'
                }}
              />
            </div>
          </div>

          <hr style={{ border: 'none', borderTop: '1px solid var(--panel-border)' }} />

          {/* ITTS */}
          <div>
            <h3 style={{ fontSize: '1.1rem', marginBottom: '16px', color: 'var(--primary)' }}>Templates para ITTs</h3>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginBottom: '16px' }}>
              <label style={{ fontWeight: 500, color: 'var(--text-muted)' }}>Assunto do E-mail</label>
              <input 
                type="text" 
                name="EMAIL_TEMPLATE_SUBJECT_ITT" 
                value={config.EMAIL_TEMPLATE_SUBJECT_ITT} 
                onChange={handleChange} 
                required
                style={{
                  background: 'rgba(0,0,0,0.2)', border: '1px solid var(--panel-border)', 
                  color: 'var(--text-main)', padding: '12px', borderRadius: '6px', outline: 'none'
                }}
              />
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              <label style={{ fontWeight: 500, color: 'var(--text-muted)' }}>Corpo do E-mail (HTML permitido)</label>
              <textarea 
                name="EMAIL_TEMPLATE_BODY_ITT" 
                value={config.EMAIL_TEMPLATE_BODY_ITT} 
                onChange={handleChange} 
                rows={4}
                required
                style={{
                  background: 'rgba(0,0,0,0.2)', border: '1px solid var(--panel-border)', 
                  color: 'var(--text-main)', padding: '12px', borderRadius: '6px', outline: 'none', resize: 'vertical',
                  fontFamily: 'monospace', fontSize: '0.95rem'
                }}
              />
            </div>
          </div>

          <hr style={{ border: 'none', borderTop: '1px solid var(--panel-border)' }} />

          {/* DOCUMENTOS */}
          <div>
            <h3 style={{ fontSize: '1.1rem', marginBottom: '16px', color: 'var(--primary)' }}>Templates para Documentos e CNDs</h3>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginBottom: '16px' }}>
              <label style={{ fontWeight: 500, color: 'var(--text-muted)' }}>Assunto do E-mail</label>
              <input 
                type="text" 
                name="EMAIL_TEMPLATE_SUBJECT_DOC" 
                value={config.EMAIL_TEMPLATE_SUBJECT_DOC} 
                onChange={handleChange} 
                required
                style={{
                  background: 'rgba(0,0,0,0.2)', border: '1px solid var(--panel-border)', 
                  color: 'var(--text-main)', padding: '12px', borderRadius: '6px', outline: 'none'
                }}
              />
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              <label style={{ fontWeight: 500, color: 'var(--text-muted)' }}>Corpo do E-mail (HTML permitido)</label>
              <textarea 
                name="EMAIL_TEMPLATE_BODY_DOC" 
                value={config.EMAIL_TEMPLATE_BODY_DOC} 
                onChange={handleChange} 
                rows={4}
                required
                style={{
                  background: 'rgba(0,0,0,0.2)', border: '1px solid var(--panel-border)', 
                  color: 'var(--text-main)', padding: '12px', borderRadius: '6px', outline: 'none', resize: 'vertical',
                  fontFamily: 'monospace', fontSize: '0.95rem'
                }}
              />
            </div>
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '16px' }}>
            <button 
              type="submit" 
              disabled={loading} 
              style={{
                background: 'var(--primary)', color: '#fff', border: 'none', 
                padding: '12px 24px', borderRadius: '8px', fontWeight: 600, 
                cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '8px'
              }}
            >
              {loading ? 'Salvando...' : <><Save size={20}/> Salvar Configurações</>}
            </button>
          </div>
        </form>
      </div>

      <div className="glass-card" style={{ marginTop: '0px' }}>
        <h2 style={{ fontSize: '1.3rem', marginBottom: '16px', display: 'flex', alignItems: 'center', gap: '8px' }}>
          <Download size={20} color="var(--primary)" /> Backup do Sistema
        </h2>
        
        <div style={{ background: 'rgba(59, 130, 246, 0.1)', padding: '16px', borderRadius: '8px', marginBottom: '24px', border: '1px solid rgba(59, 130, 246, 0.2)' }}>
          <p style={{ color: 'var(--text-main)', fontSize: '0.95rem' }}>
            Gere um arquivo compacto (<code>.zip</code>) com todos os dados do sistema, incluindo o banco de dados atual e os PDFs de contratos anexados.
          </p>
        </div>

        <div style={{ display: 'flex', gap: '16px', flexWrap: 'wrap' }}>
          <button 
            type="button"
            onClick={handleBackup}
            style={{ 
              background: 'var(--primary)', color: 'white', padding: '12px 24px', 
              border: 'none', borderRadius: '6px', fontWeight: 600,
              cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '8px'
            }}
          >
            <Download size={20}/> Baixar Backup Completo
          </button>
          
          <button 
            type="button"
            onClick={handleRestoreClick}
            disabled={restoring}
            style={{ 
              background: '#ef4444', color: 'white', padding: '12px 24px', 
              border: 'none', borderRadius: '6px', fontWeight: 600,
              cursor: restoring ? 'not-allowed' : 'pointer', display: 'flex', alignItems: 'center', gap: '8px',
              opacity: restoring ? 0.7 : 1
            }}
          >
            <Upload size={20}/> {restoring ? 'Restaurando...' : 'Restaurar Backup'}
          </button>
          <input 
            type="file" 
            ref={fileInputRef} 
            onChange={handleFileChange} 
            accept=".zip" 
            style={{ display: 'none' }} 
          />
        </div>

        {/* Backup Automático Agendado */}
        <hr style={{ border: 'none', borderTop: '1px solid var(--panel-border)', margin: '24px 0' }} />
        <h3 style={{ fontSize: '1.1rem', marginBottom: '12px', display: 'flex', alignItems: 'center', gap: '8px' }}>
          <Clock size={18} color="var(--primary)" /> Backup Automático Agendado (com Retenção)
        </h3>
        <div className="grid-3-col" style={{ gap: '14px', marginBottom: '14px' }}>
          <div>
            <label style={{ display: 'block', fontSize: '0.84rem', color: 'var(--text-muted)', marginBottom: '6px' }}>Status</label>
            <select
              name="BACKUP_AUTO_ENABLED"
              value={config.BACKUP_AUTO_ENABLED}
              onChange={handleChange}
              style={{ width: '100%', padding: '10px', borderRadius: '6px', border: '1px solid var(--panel-border)', background: 'rgba(0,0,0,0.12)', color: 'var(--text-main)' }}
            >
              <option value="true">Ativo (Diário)</option>
              <option value="false">Desativado</option>
            </select>
          </div>
          <div>
            <label style={{ display: 'block', fontSize: '0.84rem', color: 'var(--text-muted)', marginBottom: '6px' }}>Horário Diário</label>
            <input
              type="time"
              name="BACKUP_CRON_TIME"
              value={config.BACKUP_CRON_TIME}
              onChange={handleChange}
              style={{ width: '100%', padding: '10px', borderRadius: '6px', border: '1px solid var(--panel-border)', background: 'rgba(0,0,0,0.12)', color: 'var(--text-main)' }}
            />
          </div>
          <div>
            <label style={{ display: 'block', fontSize: '0.84rem', color: 'var(--text-muted)', marginBottom: '6px' }}>Retenção (dias)</label>
            <input
              type="number"
              min="1"
              max="365"
              name="BACKUP_RETENTION_DAYS"
              value={config.BACKUP_RETENTION_DAYS}
              onChange={handleChange}
              style={{ width: '100%', padding: '10px', borderRadius: '6px', border: '1px solid var(--panel-border)', background: 'rgba(0,0,0,0.12)', color: 'var(--text-main)' }}
            />
          </div>
        </div>
        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', marginBottom: '16px' }}>
          <button
            type="button"
            onClick={handleSaveBackupSchedule}
            style={{ background: 'var(--primary)', color: '#fff', border: 'none', padding: '9px 16px', borderRadius: '6px', fontWeight: 600, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
          >
            <Save size={16} /> Salvar Agendamento
          </button>
          <button
            type="button"
            onClick={handleRunAutoBackupNow}
            disabled={runningAutoBackup}
            style={{ background: '#10b981', color: '#fff', border: 'none', padding: '9px 16px', borderRadius: '6px', fontWeight: 600, cursor: runningAutoBackup ? 'not-allowed' : 'pointer', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
          >
            <Play size={16} /> {runningAutoBackup ? 'Gerando...' : 'Gerar Backup no Servidor Agora'}
          </button>
        </div>

        {autoBackups.length > 0 ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            {autoBackups.map((b) => (
              <div
                key={b.filename}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  padding: '10px 12px',
                  borderRadius: '8px',
                  background: 'rgba(0,0,0,0.06)',
                  border: '1px solid var(--panel-border)',
                  gap: '10px',
                  flexWrap: 'wrap'
                }}
              >
                <div>
                  <div style={{ fontWeight: 600, fontSize: '0.88rem' }}>{b.filename}</div>
                  <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                    {new Date(b.createdAt).toLocaleString('pt-BR')} • {formatBytes(b.sizeBytes)}
                  </div>
                </div>
                <div style={{ display: 'flex', gap: '8px' }}>
                  <button
                    type="button"
                    onClick={() => handleDownloadAutoBackup(b.filename)}
                    style={{ padding: '6px 10px', borderRadius: '6px', border: '1px solid var(--panel-border)', background: 'transparent', color: 'var(--primary)', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: '0.82rem', fontWeight: 600 }}
                  >
                    <Download size={14} /> Baixar
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteAutoBackup(b.filename)}
                    style={{ padding: '6px 10px', borderRadius: '6px', border: '1px solid rgba(239,68,68,0.3)', background: 'rgba(239,68,68,0.08)', color: '#ef4444', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: '0.82rem', fontWeight: 600 }}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <p style={{ fontSize: '0.86rem', color: 'var(--text-muted)', margin: 0 }}>Nenhum backup automático salvo no servidor ainda.</p>
        )}
      </div>

      {/* Otimização de Armazenamento (Base64 -> Disco) */}
      <div className="glass-card" style={{ marginTop: '0px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px', flexWrap: 'wrap', gap: '8px' }}>
          <h2 style={{ fontSize: '1.25rem', margin: 0, display: 'flex', alignItems: 'center', gap: '8px' }}>
            <HardDrive size={20} color="var(--primary)" /> Armazenamento de Anexos & Otimização do Banco
          </h2>
          <button
            type="button"
            onClick={fetchStorageStats}
            style={{ background: 'transparent', border: '1px solid var(--panel-border)', borderRadius: '6px', padding: '6px 10px', color: 'var(--text-main)', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '5px', fontSize: '0.82rem' }}
          >
            <RefreshCw size={14} /> Atualizar
          </button>
        </div>

        <p style={{ fontSize: '0.9rem', color: 'var(--text-muted)', marginTop: 0 }}>
          Novos anexos (Contratos, Aditivos, ITTs e Documentos) já são salvos automaticamente em disco (<code>backend/uploads/</code>). Você pode migrar os anexos legados (Base64 dentro do SQLite) para o disco e compactar o banco de dados com segurança.
        </p>

        {storageStats && (
          <div className="grid-3-col" style={{ gap: '12px', marginBottom: '16px' }}>
            <div style={{ padding: '12px', borderRadius: '8px', background: 'rgba(0,0,0,0.06)', border: '1px solid var(--panel-border)' }}>
              <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>Tamanho do Banco (dev.db)</div>
              <div style={{ fontSize: '1.25rem', fontWeight: 700, marginTop: '4px' }}>{formatBytes(storageStats.totalDbBytes)}</div>
            </div>
            <div style={{ padding: '12px', borderRadius: '8px', background: 'rgba(0,0,0,0.06)', border: '1px solid var(--panel-border)' }}>
              <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>Arquivos em Disco (uploads/)</div>
              <div style={{ fontSize: '1.25rem', fontWeight: 700, marginTop: '4px' }}>
                {formatBytes(storageStats.uploadsBytes)} <span style={{ fontSize: '0.8rem', fontWeight: 400 }}>({storageStats.uploadsFiles} arq.)</span>
              </div>
            </div>
            <div style={{ padding: '12px', borderRadius: '8px', background: 'rgba(0,0,0,0.06)', border: '1px solid var(--panel-border)' }}>
              <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>Anexos Legados (Base64)</div>
              <div style={{ fontSize: '1.25rem', fontWeight: 700, marginTop: '4px', color: storageStats.legacyBase64Count > 0 ? '#f59e0b' : '#10b981' }}>
                {storageStats.legacyBase64Count} <span style={{ fontSize: '0.8rem', fontWeight: 400, color: 'var(--text-muted)' }}>({storageStats.diskAttachmentCount} em disco)</span>
              </div>
            </div>
          </div>
        )}

        <button
          type="button"
          onClick={handleMigrateBase64}
          disabled={migratingDisk || (storageStats && storageStats.legacyBase64Count === 0)}
          style={{
            background: storageStats?.legacyBase64Count > 0 ? '#6366f1' : '#64748b',
            color: '#fff',
            border: 'none',
            padding: '11px 20px',
            borderRadius: '8px',
            fontWeight: 600,
            cursor: migratingDisk || (storageStats && storageStats.legacyBase64Count === 0) ? 'not-allowed' : 'pointer',
            opacity: migratingDisk || (storageStats && storageStats.legacyBase64Count === 0) ? 0.65 : 1,
            display: 'inline-flex',
            alignItems: 'center',
            gap: '8px'
          }}
        >
          <HardDrive size={18} />
          {migratingDisk
            ? 'Migrando anexos para disco e compactando banco...'
            : storageStats?.legacyBase64Count === 0
              ? 'Todos os anexos já estão otimizados em disco'
              : `Migrar ${storageStats?.legacyBase64Count ?? ''} Anexo(s) Base64 para Disco e Compactar DB`}
        </button>
      </div>
        </div>
      )}
    </div>
  );
};

export default Configuracoes;
