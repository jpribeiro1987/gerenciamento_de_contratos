import React, { useEffect, useState, useCallback } from 'react';
import axios from 'axios';
import {
  X, CheckCircle2, AlertTriangle, XCircle, Clock, Send, Save,
  Upload, Mail, Printer, FileText, ShieldCheck, CheckSquare, Square,
  Layers, History, Rocket, MessageSquare, Scale, ArrowRight, ExternalLink
} from 'lucide-react';
import AnexosUploader, { AnexosGallery } from './AnexosUploader';
import SeletorEmailsCobranca from './SeletorEmailsCobranca';
import DocumentViewerModal from './DocumentViewerModal';
import { notify, confirmAction } from '../utils/notify';

function formatHoras(h) {
  if (h === null || h === undefined) return '-';
  if (h < 1) return `${Math.round(h * 60)} min`;
  if (h < 24) return `${Number(h).toFixed(1)} h`;
  const d = Math.floor(h / 24);
  const r = Math.round(h % 24);
  return r > 0 ? `${d}d ${r}h` : `${d}d`;
}

const STATUS_PROCESSO_META = {
  SOLICITADO: { label: 'Solicitado (Aguardando Triagem)', color: '#0ea5e9', bg: 'rgba(14,165,233,0.14)' },
  TRIAGEM: { label: 'Etapa 1: Triagem Inicial', color: '#6366f1', bg: 'rgba(99,102,241,0.14)' },
  EM_ANALISE_SETORIAL: { label: 'Em Análise Setorial', color: '#3b82f6', bg: 'rgba(59,130,246,0.15)' },
  AGUARDANDO_AJUSTES: { label: 'Aguardando Ajustes / Ressalvas', color: '#ef4444', bg: 'rgba(239,68,68,0.14)' },
  CONSOLIDACAO: { label: 'Etapa 4: Consolidação & Assinatura', color: '#f59e0b', bg: 'rgba(245,158,11,0.15)' },
  PUBLICADO: { label: 'Publicado (Contrato Ativo)', color: '#10b981', bg: 'rgba(16,185,129,0.15)' },
  CANCELADO: { label: 'Cancelado', color: '#6b7280', bg: 'rgba(107,114,128,0.15)' }
};

const ASSINATURA_LABELS = {
  NAO_INICIADA: 'Não iniciada',
  AGUARDANDO_CONTRAPARTE: 'Aguardando Contraparte',
  AGUARDANDO_DIRETORIA: 'Aguardando Diretoria',
  ASSINADO: 'Assinado por Todos'
};

const PARECER_META = {
  PENDENTE: { label: 'Pendente', color: '#9ca3af', bg: 'rgba(156,163,175,0.14)', icon: Clock },
  APROVADO: { label: 'Aprovado', color: '#10b981', bg: 'rgba(16,185,129,0.14)', icon: CheckCircle2 },
  APROVADO_COM_RESSALVAS: { label: 'Aprovado c/ Ressalvas', color: '#f59e0b', bg: 'rgba(245,158,11,0.14)', icon: AlertTriangle },
  REPROVADO: { label: 'Reprovado', color: '#ef4444', bg: 'rgba(239,68,68,0.14)', icon: XCircle }
};

const ModalDetalheRevisaoContratual = ({
  revisaoId,
  initialTab = null, // 'ETAPA1' | 'TECNICA' | 'FINANCEIRO' | 'JURIDICO' | 'ETAPA5' | 'HISTORICO'
  userRole,
  userSetores = [],
  onClose,
  onUpdated
}) => {
  const [rev, setRev] = useState(null);
  const [setores, setSetores] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [activeTab, setActiveTab] = useState(initialTab || 'ETAPA1');
  const [viewerData, setViewerData] = useState(null);

  // Estados editáveis locais
  const [checklist1, setChecklist1] = useState([]);
  const [checklist5, setChecklist5] = useState([]);
  const [setoresEdit, setSetoresEdit] = useState({ setor_tecnico_id: '', setor_financeiro_id: '' });

  // Estado do parecer da etapa paralela ativa
  const [etapaChecklist, setEtapaChecklist] = useState([]);
  const [etapaParecer, setEtapaParecer] = useState('PENDENTE');
  const [etapaObs, setEtapaObs] = useState('');
  const [etapaFiles, setEtapaFiles] = useState([]);

  // Estado de Nova Versão da Minuta (Admin)
  const [showNovaMinuta, setShowNovaMinuta] = useState(false);
  const [novaMinutaDesc, setNovaMinutaDesc] = useState('');
  const [novaMinutaFiles, setNovaMinutaFiles] = useState([]);
  const [etapasReenviar, setEtapasReenviar] = useState([]);

  // Estado de Publicação (Etapa 5 — Admin)
  const [pubForm, setPubForm] = useState({
    empresa: '',
    setorId: '',
    valor: '',
    unidade_medida: 'Valor Mensal',
    data_assinatura: new Date().toISOString().slice(0, 10),
    data_publicacao: new Date().toISOString().slice(0, 10),
    data_vigencia_fim: '',
    indice_reajuste: '',
    data_proximo_reajuste: '',
    dias_alerta: 30,
    prazo_rescisao_dias: 30,
    renovacao_automatica: false,
    emails_cobranca: '',
    link_arquivamento: '',
    status_assinatura: 'NAO_INICIADA',
    link_assinatura: '',
    aprovado_juridico: false,
    data_aprovacao_juridico: '',
    advogado_aprovador: '',
    modo_publicacao: 'criar_novo'
  });
  const [signedFiles, setSignedFiles] = useState([]);

  // Jurídico terceirizado (envio por e-mail + anexo de parecer)
  const [jurEmailDestino, setJurEmailDestino] = useState('');
  const [jurMensagemExtra, setJurMensagemExtra] = useState('');
  const [jurFiles, setJurFiles] = useState([]);
  const [sendingJur, setSendingJur] = useState(false);

  // Comentários rápidos
  const [comentarioTexto, setComentarioTexto] = useState('');
  const [comentarioFiles, setComentarioFiles] = useState([]);
  const [sendingComment, setSendingComment] = useState(false);

  const fetchRevisao = useCallback(async () => {
    setLoading(true);
    try {
      const res = await axios.get(`/api/revisoes-contratuais/${revisaoId}`);
      const d = res.data;
      setRev(d);
      setChecklist1(d.checklist_etapa1 || []);
      setChecklist5(d.checklist_etapa5 || []);
      setSetoresEdit({
        setor_tecnico_id: d.setor_tecnico_id ? String(d.setor_tecnico_id) : '',
        setor_financeiro_id: d.setor_financeiro_id ? String(d.setor_financeiro_id) : ''
      });
      setPubForm(prev => ({
        ...prev,
        empresa: d.contraparte || '',
        setorId: d.setor_tecnico_id ? String(d.setor_tecnico_id) : (d.setor_financeiro_id ? String(d.setor_financeiro_id) : ''),
        valor: d.valor_estimado || '',
        unidade_medida: d.unidade_medida || 'Valor Mensal',
        data_assinatura: d.data_assinatura ? new Date(d.data_assinatura).toISOString().slice(0, 10) : prev.data_assinatura,
        data_publicacao: d.data_publicacao ? new Date(d.data_publicacao).toISOString().slice(0, 10) : prev.data_publicacao,
        data_vigencia_prevista: d.data_vigencia_prevista ? new Date(d.data_vigencia_prevista).toISOString().slice(0, 10) : '',
        data_vigencia_fim: d.data_vigencia_prevista ? new Date(d.data_vigencia_prevista).toISOString().slice(0, 10) : '',
        indice_reajuste: d.indice_reajuste || d.contrato_origem?.indice_reajuste || '',
        data_proximo_reajuste: d.data_proximo_reajuste
          ? new Date(d.data_proximo_reajuste).toISOString().slice(0, 10)
          : (d.contrato_origem?.data_proximo_reajuste ? new Date(d.contrato_origem.data_proximo_reajuste).toISOString().slice(0, 10) : ''),
        link_arquivamento: d.link_arquivamento || '',
        status_assinatura: d.status_assinatura || 'NAO_INICIADA',
        link_assinatura: d.link_assinatura || '',
        aprovado_juridico: Boolean(d.aprovado_juridico),
        data_aprovacao_juridico: d.data_aprovacao_juridico ? new Date(d.data_aprovacao_juridico).toISOString().slice(0, 10) : '',
        advogado_aprovador: d.advogado_aprovador || '',
        modo_publicacao: d.tipo_processo === 'REVISAO' && d.contrato_origem_id ? 'atualizar_existente' : 'criar_novo'
      }));
      if (d.juridico_email_destino) {
        setJurEmailDestino(d.juridico_email_destino);
      }

      // Se não veio aba inicial explícita, abre na aba mais relevante para o usuário
      if (!initialTab) {
        if (userRole === 'GESTOR') {
          const minhaEtapa = (d.etapas || []).find(e => userSetores.includes(e.setorId));
          if (minhaEtapa) setActiveTab(minhaEtapa.codigo_etapa);
        } else if (d.status === 'CONSOLIDACAO' || d.status === 'PUBLICADO') {
          setActiveTab('ETAPA5');
        } else if (d.status === 'EM_ANALISE_SETORIAL' || d.status === 'AGUARDANDO_AJUSTES') {
          const firstNonApproved = (d.etapas || []).find(e => e.setorId && e.status_parecer !== 'APROVADO');
          setActiveTab(firstNonApproved ? firstNonApproved.codigo_etapa : 'TECNICA');
        } else {
          setActiveTab('ETAPA1');
        }
      }
    } catch (err) {
      console.error(err);
      notify.error(err.response?.data?.error || 'Erro ao carregar processo de elaboração e revisão contratual.');
    } finally {
      setLoading(false);
    }
  }, [revisaoId, initialTab, userRole, userSetores]);

  useEffect(() => {
    fetchRevisao();
    if (userRole === 'ADMIN') {
      axios.get('/api/setores').then(res => setSetores(res.data || [])).catch(() => {});
      axios.get('/api/config').then(res => {
        if (res.data?.EMAIL_JURIDICO_PADRAO) {
          setJurEmailDestino(prev => prev || res.data.EMAIL_JURIDICO_PADRAO);
        }
      }).catch(() => {});
    }
  }, [fetchRevisao, userRole]);

  // Sincroniza estado do formulário quando muda a aba de etapa paralela
  useEffect(() => {
    if (!rev) return;
    const et = (rev.etapas || []).find(e => e.codigo_etapa === activeTab);
    if (et) {
      setEtapaChecklist(et.checklist_itens || []);
      setEtapaParecer(et.status_parecer || 'PENDENTE');
      setEtapaObs(et.observacoes || '');
      setEtapaFiles([]);
    }
  }, [rev, activeTab]);

  const notifyAll = () => {
    window.dispatchEvent(new Event('revisoes-updated'));
    if (onUpdated) onUpdated();
  };

  const toggleChecklistItem = (list, setList, idx) => {
    const next = list.map((it, i) => i === idx ? { ...it, marcado: !it.marcado, atualizadoEm: new Date().toISOString() } : it);
    setList(next);
  };

  const handleAssumirTriagem = async () => {
    setSaving(true);
    try {
      await axios.put(`/api/revisoes-contratuais/${rev.id}`, { assumir_triagem: true });
      await fetchRevisao();
      notifyAll();
      notify.success('Solicitação assumida em Triagem (Etapa 1)!');
    } catch (err) {
      notify.error(err.response?.data?.error || 'Erro ao assumir triagem.');
    } finally {
      setSaving(false);
    }
  };

  const handleSalvarEtapa1 = async () => {
    setSaving(true);
    try {
      await axios.put(`/api/revisoes-contratuais/${rev.id}`, {
        checklist_etapa1: checklist1,
        ...setoresEdit
      });
      await fetchRevisao();
      notifyAll();
      notify.success('Triagem (Etapa 1) salva com sucesso!');
    } catch (err) {
      notify.error(err.response?.data?.error || 'Erro ao salvar Etapa 1.');
    } finally {
      setSaving(false);
    }
  };

  const handleDispararSetores = async () => {
    const ok = await confirmAction({
      title: 'Disparar para Análise Setorial',
      message: 'Confirmar disparo simultâneo da minuta e anexos para todas as áreas avaliadoras configuradas?',
      confirmText: 'Disparar Agora'
    });
    if (!ok) return;
    setSaving(true);
    try {
      await axios.put(`/api/revisoes-contratuais/${rev.id}`, {
        checklist_etapa1: checklist1,
        ...setoresEdit
      });
      const res = await axios.post(`/api/revisoes-contratuais/${rev.id}/disparar`);
      await fetchRevisao();
      notifyAll();
      notify.success(`Análise setorial disparada! ${res.data.emailsEnviados} e-mail(s) enviado(s) aos setores.`);
    } catch (err) {
      notify.error(err.response?.data?.error || 'Erro ao disparar para análise setorial.');
    } finally {
      setSaving(false);
    }
  };

  const handleEnviarJuridico = async () => {
    if (!jurEmailDestino.trim()) {
      notify.warning('Informe o e-mail do Jurídico terceirizado antes de enviar.');
      return;
    }
    const ok = await confirmAction({
      title: 'Enviar ao Jurídico Terceirizado',
      message: `Encaminhar a minuta atual (v${rev.versao_minuta_atual}) e o resumo das aprovações por e-mail para "${jurEmailDestino.trim()}"?`,
      confirmText: 'Enviar E-mail'
    });
    if (!ok) return;
    setSendingJur(true);
    try {
      const res = await axios.post(`/api/revisoes-contratuais/${rev.id}/enviar-juridico`, {
        email_destino: jurEmailDestino.trim(),
        mensagem: jurMensagemExtra.trim()
      });
      setJurMensagemExtra('');
      await fetchRevisao();
      notifyAll();
      if (res.data.emailEnviado) {
        notify.success('Minuta encaminhada ao Jurídico terceirizado com sucesso! Contagem de SLA iniciada.');
      } else {
        notify.warning(`Envio registrado para controle de SLA, mas o SMTP retornou aviso: ${res.data.emailErro || 'verifique SMTP'}`);
      }
    } catch (err) {
      notify.error(err.response?.data?.error || 'Erro ao encaminhar ao Jurídico.');
    } finally {
      setSendingJur(false);
    }
  };

  const handleSalvarParecerJuridico = async () => {
    setSaving(true);
    try {
      const fd = new FormData();
      fd.append('aprovado_juridico', String(pubForm.aprovado_juridico));
      if (pubForm.data_aprovacao_juridico) fd.append('data_aprovacao_juridico', pubForm.data_aprovacao_juridico);
      if (pubForm.advogado_aprovador) fd.append('advogado_aprovador', pubForm.advogado_aprovador);
      for (const item of jurFiles) {
        const safeName = item.file.name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9.\-_ ]/g, '_');
        fd.append('anexos', item.file, safeName);
      }
      await axios.post(`/api/revisoes-contratuais/${rev.id}/juridico-parecer`, fd);
      setJurFiles([]);
      await fetchRevisao();
      notifyAll();
      notify.success('Retorno e anexos do Jurídico terceirizado salvos!');
    } catch (err) {
      notify.error(err.response?.data?.error || 'Erro ao salvar parecer do Jurídico.');
    } finally {
      setSaving(false);
    }
  };

  const handleEnviarComentario = async (e) => {
    e.preventDefault();
    if (!comentarioTexto.trim()) {
      notify.warning('Escreva seu comentário antes de enviar.');
      return;
    }
    setSendingComment(true);
    try {
      const fd = new FormData();
      fd.append('texto', comentarioTexto.trim());
      for (const item of comentarioFiles) {
        const safeName = item.file.name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9.\-_ ]/g, '_');
        fd.append('anexos', item.file, safeName);
      }
      await axios.post(`/api/revisoes-contratuais/${rev.id}/comentarios`, fd);
      setComentarioTexto('');
      setComentarioFiles([]);
      await fetchRevisao();
      notifyAll();
      notify.success('Comentário enviado!');
    } catch (err) {
      notify.error(err.response?.data?.error || 'Erro ao enviar comentário.');
    } finally {
      setSendingComment(false);
    }
  };

  const handlePrintDossie = () => {
    if (!rev) return;
    const esc = (s) => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const orig = rev.contrato_origem;
    const deltaVal = orig && orig.valor && rev.valor_estimado
      ? Number(rev.valor_estimado) - Number(orig.valor)
      : null;
    const deltaPct = deltaVal !== null && Number(orig.valor) > 0
      ? ((deltaVal / Number(orig.valor)) * 100).toFixed(1)
      : null;

    const w = window.open('', '_blank', 'width=960,height=780');
    if (!w) { window.print(); return; }
    w.document.write(`<!doctype html><html><head><meta charset="utf-8"/><title>Dossiê ${esc(rev.numero_processo)}</title>
      <style>
        body { font-family: Arial, sans-serif; color: #0f172a; padding: 28px; line-height: 1.5; font-size: 13px; }
        h1 { font-size: 20px; margin: 0 0 4px; }
        h2 { font-size: 15px; margin: 20px 0 8px; border-bottom: 1px solid #cbd5e1; padding-bottom: 4px; color: #1e293b; }
        .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 8px 18px; background: #f8fafc; padding: 12px; border: 1px solid #e2e8f0; border-radius: 6px; }
        table { width: 100%; border-collapse: collapse; margin-top: 6px; }
        th, td { border: 1px solid #cbd5e1; padding: 6px 8px; text-align: left; font-size: 12px; }
        th { background: #f1f5f9; }
      </style></head><body>
      <h1>Dossiê / Ata de Elaboração e Revisão Contratual — ${esc(rev.numero_processo)}</h1>
      <div style="color:#475569;margin-bottom:14px;">Emitido em ${new Date().toLocaleString('pt-BR')} • Tipo: <b>${rev.tipo_processo === 'REVISAO' ? 'Revisão Contratual' : 'Elaboração'}</b> • Prioridade: <b>${esc(rev.prioridade)}</b></div>
      <div class="grid">
        <div><b>Contraparte:</b> ${esc(rev.contraparte)}</div>
        <div><b>Status Atual:</b> ${esc(rev.status)}</div>
        <div><b>Responsável Contratos:</b> ${esc(rev.responsavel_contratos)}</div>
        <div><b>Prazo Limite:</b> ${rev.prazo_limite ? new Date(rev.prazo_limite).toLocaleDateString('pt-BR', { timeZone: 'UTC' }) : '-'}</div>
        <div><b>Valor Proposto:</b> ${rev.valor_estimado ? `R$ ${Number(rev.valor_estimado).toLocaleString('pt-BR', { minimumFractionDigits: 2 })} (${esc(rev.unidade_medida)})` : '-'}</div>
        <div><b>Status Assinatura:</b> ${esc(ASSINATURA_LABELS[rev.status_assinatura] || rev.status_assinatura)}</div>
        <div style="grid-column: 1 / span 2;"><b>Objeto:</b> ${esc(rev.objeto_resumido)}</div>
      </div>
      ${orig ? `<h2>Comparativo Antes × Depois (Contrato #${orig.id})</h2>
        <table><tr><th>Métrica</th><th>Contrato Atual (Antes)</th><th>Proposta em Revisão (Depois)</th><th>Variação</th></tr>
        <tr><td>Valor</td><td>${orig.valor ? `R$ ${Number(orig.valor).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}` : '-'}</td><td>${rev.valor_estimado ? `R$ ${Number(rev.valor_estimado).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}` : '-'}</td><td>${deltaVal !== null ? `${deltaVal >= 0 ? '+' : ''}R$ ${deltaVal.toLocaleString('pt-BR', { minimumFractionDigits: 2 })} (${deltaPct >= 0 ? '+' : ''}${deltaPct}%)` : '-'}</td></tr>
        <tr><td>Vigência Fim</td><td>${orig.data_vigencia_fim ? new Date(orig.data_vigencia_fim).toLocaleDateString('pt-BR', { timeZone: 'UTC' }) : '-'}</td><td>${rev.data_vigencia_prevista ? new Date(rev.data_vigencia_prevista).toLocaleDateString('pt-BR', { timeZone: 'UTC' }) : '-'}</td><td>Aditivos anteriores: ${orig.aditivosCount || 0}</td></tr></table>` : ''}
      <h2>Pareceres das Áreas Internas</h2>
      <table><tr><th>Área</th><th>Setor</th><th>Parecer</th><th>Responsável</th><th>SLA</th><th>Observações</th></tr>
        ${(rev.etapas || []).map(e => `<tr><td>${esc(e.nome_etapa)}</td><td>${esc(e.setor_nome || '-')}</td><td><b>${esc(e.status_parecer)}</b></td><td>${esc(e.responsavel_nome || '-')}</td><td>${esc(formatHoras(e.tempo_analise_horas))}</td><td>${esc(e.observacoes || '-')}</td></tr>`).join('')}
      </table>
      <h2>Jurídico Terceirizado (via E-mail)</h2>
      <div class="grid">
        <div><b>Enviado para:</b> ${esc(rev.juridico_email_destino || '-')}</div>
        <div><b>Data de Envio:</b> ${rev.juridico_enviado_em ? new Date(rev.juridico_enviado_em).toLocaleString('pt-BR') : '-'}</div>
        <div><b>Aprovado:</b> ${rev.aprovado_juridico ? 'Sim' : 'Não / Pendente'} ${rev.data_aprovacao_juridico ? `(${new Date(rev.data_aprovacao_juridico).toLocaleDateString('pt-BR', { timeZone: 'UTC' })})` : ''}</div>
        <div><b>Advogado / SLA:</b> ${esc(rev.advogado_aprovador || '-')} • SLA: ${esc(formatHoras(rev.juridico_tempo_horas))}</div>
      </div>
      ${(rev.comentarios || []).length > 0 ? `<h2>Comentários Rápidos (${rev.comentarios.length})</h2>
        <table><tr><th>Data</th><th>Autor</th><th>Mensagem</th></tr>
        ${rev.comentarios.map(c => `<tr><td>${new Date(c.data).toLocaleString('pt-BR')}</td><td>${esc(c.autor_nome)}</td><td>${esc(c.texto)}</td></tr>`).join('')}</table>` : ''}
      <h2>Linha do Tempo de Auditoria</h2>
      <table><tr><th>Data</th><th>Evento</th><th>Autor</th><th>Descrição</th></tr>
        ${(rev.historico_eventos || []).map(ev => `<tr><td>${new Date(ev.data).toLocaleString('pt-BR')}</td><td>${esc(ev.tipo)}</td><td>${esc(ev.autor)}</td><td>${esc(ev.descricao)}</td></tr>`).join('')}
      </table>
      </body></html>`);
    w.document.close();
    w.focus();
    setTimeout(() => w.print(), 250);
  };

  const handleSalvarParecerEtapa = async (codigoEtapa, isFinal = true) => {
    const statusEnviar = isFinal ? etapaParecer : 'PENDENTE';
    if (isFinal && statusEnviar === 'PENDENTE') {
      alert('Selecione o Parecer (Aprovado, Aprovado com Ressalvas ou Reprovado) antes de emitir.');
      return;
    }
    if ((statusEnviar === 'APROVADO_COM_RESSALVAS' || statusEnviar === 'REPROVADO') && !etapaObs.trim()) {
      alert('Descreva as observações / ajustes solicitados para este parecer.');
      return;
    }

    setSaving(true);
    try {
      const fd = new FormData();
      fd.append('status_parecer', statusEnviar);
      fd.append('observacoes', etapaObs.trim());
      fd.append('checklist_itens', JSON.stringify(etapaChecklist));
      for (const item of etapaFiles) {
        const safeName = item.file.name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9.\-_ ]/g, '_');
        fd.append('anexos', item.file, safeName);
      }

      const res = await axios.post(`/api/revisoes-contratuais/${rev.id}/etapas/${codigoEtapa}/parecer`, fd);
      await fetchRevisao();
      notifyAll();

      if (res.data.todasAprovadas) {
        alert('Parecer registrado! Todas as áreas aprovaram — a Etapa 4 (Consolidação e Publicação) foi liberada.');
      } else if (isFinal) {
        alert('Parecer emitido com sucesso! O Setor de Contratos foi notificado.');
      } else {
        alert('Rascunho do checklist salvo!');
      }
    } catch (err) {
      alert(err.response?.data?.error || 'Erro ao registrar parecer.');
    } finally {
      setSaving(false);
    }
  };

  const handleEnviarNovaMinuta = async (e) => {
    e.preventDefault();
    if (!novaMinutaDesc.trim()) {
      alert('Descreva as alterações realizadas na nova versão da minuta.');
      return;
    }
    setSaving(true);
    try {
      const fd = new FormData();
      fd.append('descricao', novaMinutaDesc.trim());
      fd.append('etapas_reenviar', JSON.stringify(etapasReenviar));
      for (const item of novaMinutaFiles) {
        const safeName = item.file.name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9.\-_ ]/g, '_');
        fd.append('anexos', item.file, safeName);
      }
      const res = await axios.post(`/api/revisoes-contratuais/${rev.id}/nova-minuta`, fd);
      setShowNovaMinuta(false);
      setNovaMinutaDesc('');
      setNovaMinutaFiles([]);
      await fetchRevisao();
      notifyAll();
      alert(`Minuta v${res.data.novaVersao} publicada! ${res.data.emailsEnviados} setor(es) notificado(s) para reanálise.`);
    } catch (err) {
      alert(err.response?.data?.error || 'Erro ao subir nova versão da minuta.');
    } finally {
      setSaving(false);
    }
  };

  const handleAceitarRessalvas = async () => {
    const ok = await confirmAction({
      title: 'Liberar Consolidação (Etapa 4)',
      message: 'Confirmar que todas as ressalvas foram incorporadas na minuta final e liberar a Etapa 4 (Consolidação, Assinatura e Publicação)?',
      confirmText: 'Liberar Etapa 4'
    });
    if (!ok) return;
    setSaving(true);
    try {
      await axios.post(`/api/revisoes-contratuais/${rev.id}/aceitar-ressalvas`);
      await fetchRevisao();
      setActiveTab('ETAPA5');
      notifyAll();
      notify.success('Etapa 4 (Consolidação & Publicação) liberada!');
    } catch (err) {
      notify.error(err.response?.data?.error || 'Erro ao liberar Consolidação.');
    } finally {
      setSaving(false);
    }
  };

  const handleCobrarPendentes = async () => {
    const ok = await confirmAction({
      title: 'Cobrar Áreas Pendentes',
      message: 'Enviar cobrança por e-mail para todas as áreas que ainda estão com parecer pendente?',
      confirmText: 'Enviar Cobrança'
    });
    if (!ok) return;
    setSaving(true);
    try {
      const res = await axios.post(`/api/revisoes-contratuais/${rev.id}/cobrar-pendentes`);
      await fetchRevisao();
      notify.success(res.data.message);
    } catch (err) {
      notify.error(err.response?.data?.error || 'Erro ao enviar cobrança.');
    } finally {
      setSaving(false);
    }
  };

  const handleSalvarEtapa5 = async () => {
    setSaving(true);
    try {
      await axios.put(`/api/revisoes-contratuais/${rev.id}`, {
        checklist_etapa5: checklist5,
        data_assinatura: pubForm.data_assinatura || null,
        data_publicacao: pubForm.data_publicacao || null,
        link_arquivamento: pubForm.link_arquivamento || null,
        status_assinatura: pubForm.status_assinatura || 'NAO_INICIADA',
        link_assinatura: pubForm.link_assinatura || null,
        indice_reajuste: pubForm.indice_reajuste || null,
        data_proximo_reajuste: pubForm.data_proximo_reajuste || null,
        aprovado_juridico: pubForm.aprovado_juridico,
        data_aprovacao_juridico: pubForm.data_aprovacao_juridico || null,
        advogado_aprovador: pubForm.advogado_aprovador || null
      });
      await fetchRevisao();
      notifyAll();
      notify.success('Progresso da Etapa 4 (Consolidação) salvo!');
    } catch (err) {
      notify.error(err.response?.data?.error || 'Erro ao salvar Etapa 4.');
    } finally {
      setSaving(false);
    }
  };

  const handlePublicarContrato = async (e) => {
    e.preventDefault();
    if (!pubForm.setorId) {
      notify.warning('Selecione o Setor Responsável pelo contrato publicado.');
      return;
    }
    const isAtualizar = pubForm.modo_publicacao === 'atualizar_existente' && rev.contrato_origem_id;
    const ok = await confirmAction({
      title: isAtualizar ? `Publicar Revisão no Contrato #${rev.contrato_origem_id}` : 'Publicar como Contrato Vigente',
      message: isAtualizar
        ? `Publicar esta REVISÃO aplicando no Contrato existente #${rev.contrato_origem_id}?\n\n• Os dados e PDF assinado (se enviado) atualizarão o Contrato #${rev.contrato_origem_id}.\n• Um registro de Aditivo/Revisão será salvo no histórico do contrato.\n• As áreas envolvidas receberão comunicação oficial por e-mail.`
        : 'Publicar este processo como NOVO CONTRATO VIGENTE oficial?\n\n• Um novo registro será criado automaticamente na aba Contratos.\n• O PDF do contrato assinado (se anexado) será vinculado ao contrato.\n• As áreas envolvidas receberão comunicação oficial por e-mail.',
      confirmText: 'Publicar Contrato'
    });
    if (!ok) return;

    setSaving(true);
    try {
      await axios.put(`/api/revisoes-contratuais/${rev.id}`, { checklist_etapa5: checklist5 });
      const fd = new FormData();
      Object.entries(pubForm).forEach(([k, v]) => {
        if (v !== null && v !== undefined && v !== '') fd.append(k, String(v));
      });
      if (signedFiles.length > 0) {
        const f = signedFiles[0].file;
        const safeName = f.name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9.\-_ ]/g, '_');
        fd.append('contrato_assinado', f, safeName);
      }

      const res = await axios.post(`/api/revisoes-contratuais/${rev.id}/publicar`, fd);
      await fetchRevisao();
      notifyAll();
      window.dispatchEvent(new Event('esclarecimentos-updated'));
      notify.success(
        res.data.atualizadoExistente
          ? `Revisão publicada com sucesso! O Contrato #${res.data.contrato.id} foi atualizado e o histórico da revisão registrado.`
          : `Contrato publicado oficialmente com sucesso! (Contrato #${res.data.contrato.id} já disponível na aba Contratos)`
      );
    } catch (err) {
      notify.error(err.response?.data?.error || 'Erro ao publicar contrato.');
    } finally {
      setSaving(false);
    }
  };

  const openNovaMinutaModal = () => {
    const naoAprovadas = (rev?.etapas || [])
      .filter(e => e.setorId && e.status_parecer !== 'APROVADO')
      .map(e => e.codigo_etapa);
    setEtapasReenviar(naoAprovadas);
    setShowNovaMinuta(true);
  };

  const handleOpenContratoOriginalViewer = async () => {
    if (!rev?.contrato_origem_id) return;
    if (rev.contrato_origem_docs && rev.contrato_origem_docs.documents) {
      if (rev.contrato_origem_docs.documents.length === 0) {
        alert('Nenhum PDF/documento encontrado para este contrato ou seus aditivos.');
        return;
      }
      setViewerData({
        title: `Contrato: ${rev.contrato_origem_docs.empresa || rev.contraparte}`,
        documents: rev.contrato_origem_docs.documents
      });
      return;
    }

    try {
      const res = await axios.get(`/api/contratos/${rev.contrato_origem_id}/aditivos`);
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
      docs.push({
        id: `original-${rev.contrato_origem_id}`,
        title: 'Contrato Original',
        url: `/api/contratos/${rev.contrato_origem_id}/anexo`,
        isWord: false
      });
      setViewerData({
        title: `Contrato: ${rev.contraparte}`,
        documents: docs
      });
    } catch (err) {
      alert('Erro ao carregar documentos do contrato original.');
    }
  };

  const renderParecerPill = (status) => {
    const m = PARECER_META[status] || PARECER_META.PENDENTE;
    const Icon = m.icon;
    return (
      <span className="badge" style={{ background: m.bg, color: m.color, border: `1px solid ${m.color}44` }}>
        <Icon size={12} /> {m.label}
      </span>
    );
  };

  const currentEtapaObj = rev ? (rev.etapas || []).find(e => e.codigo_etapa === activeTab) : null;
  const canEditCurrentEtapa = currentEtapaObj && rev && !['PUBLICADO', 'CANCELADO'].includes(rev.status) && (
    userRole === 'ADMIN' || (userRole === 'GESTOR' && currentEtapaObj.setorId && userSetores.includes(currentEtapaObj.setorId))
  );

  const ativas = (rev?.etapas || []).filter(e => e.setorId);
  const podeAceitarRessalvas = userRole === 'ADMIN' && rev && rev.status === 'AGUARDANDO_AJUSTES'
    && ativas.length > 0
    && ativas.every(e => e.status_parecer === 'APROVADO' || e.status_parecer === 'APROVADO_COM_RESSALVAS');

  const statusMeta = rev ? (STATUS_PROCESSO_META[rev.status] || STATUS_PROCESSO_META.TRIAGEM) : null;

  return (
    <div style={overlayStyle}>
      <div className="glass-card" style={modalStyle}>
        {loading && !rev ? (
          <div style={{ padding: '48px', textAlign: 'center', color: 'var(--text-muted)' }}>
            Carregando fluxo de elaboração e revisão contratual...
          </div>
        ) : rev ? (
          <>
            {/* Cabeçalho */}
            <div className="flex-between" style={{ marginBottom: '16px', gap: '12px', flexWrap: 'wrap' }}>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                  <span style={{ fontWeight: 700, color: 'var(--primary)', fontSize: '0.9rem' }}>{rev.numero_processo}</span>
                  {rev.tipo_processo === 'REVISAO' ? (
                    <span className="badge" style={{ background: 'rgba(124,58,237,0.16)', color: '#8b5cf6', border: '1px solid rgba(124,58,237,0.35)' }}>
                      Revisão Contratual{rev.contrato_origem_id ? ` • Contrato #${rev.contrato_origem_id}` : ''}
                    </span>
                  ) : (
                    <span className="badge" style={{ background: 'rgba(14,165,233,0.14)', color: '#0ea5e9', border: '1px solid rgba(14,165,233,0.35)' }}>
                      Elaboração (Novo Contrato)
                    </span>
                  )}
                  <span className="badge" style={{ background: statusMeta.bg, color: statusMeta.color, border: `1px solid ${statusMeta.color}44` }}>
                    {statusMeta.label}
                  </span>
                  <span className="badge" style={{ background: 'rgba(124,58,237,0.12)', color: '#8b5cf6' }}>
                    Minuta v{rev.versao_minuta_atual}
                  </span>
                  {rev.atrasado && (
                    <span className="badge badge-vencido">Prazo Vencido</span>
                  )}
                </div>
                <h2 style={{ fontSize: '1.35rem', margin: '6px 0 2px' }}>{rev.contraparte}</h2>
                <div style={{ fontSize: '0.88rem', color: 'var(--text-muted)' }}>{rev.objeto_resumido}</div>
              </div>

              <div className="print-hide" style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                <button
                  type="button"
                  onClick={handlePrintDossie}
                  style={secondaryBtnStyle}
                  title="Imprimir Dossiê / Ata de Aprovação Completa"
                >
                  <Printer size={15} /> Dossiê
                </button>
                <button type="button" onClick={onClose} style={closeBtnStyle}><X size={22} /></button>
              </div>
            </div>

            {/* Dados de Controle */}
            <div style={{
              display: 'flex', flexWrap: 'wrap', gap: '16px', padding: '12px 14px',
              borderRadius: '10px', background: 'rgba(0,0,0,0.06)', border: '1px solid var(--panel-border)',
              fontSize: '0.83rem', marginBottom: '16px'
            }}>
              <div><span style={{ color: 'var(--text-muted)' }}>Responsável Contratos: </span><strong>{rev.responsavel_contratos}</strong></div>
              <div><span style={{ color: 'var(--text-muted)' }}>Abertura: </span><strong>{new Date(rev.data_abertura).toLocaleDateString('pt-BR')}</strong></div>
              <div>
                <span style={{ color: 'var(--text-muted)' }}>Prazo Limite: </span>
                <strong style={{ color: rev.atrasado ? 'var(--danger)' : 'inherit' }}>
                  {rev.prazo_limite ? new Date(rev.prazo_limite).toLocaleDateString('pt-BR', { timeZone: 'UTC' }) : 'Não definido'}
                </strong>
              </div>
              {rev.valor_estimado && (
                <div>
                  <span style={{ color: 'var(--text-muted)' }}>Valor: </span>
                  <strong>{new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(rev.valor_estimado)} ({rev.unidade_medida || '-'})</strong>
                </div>
              )}
              {rev.contrato_origem_id && (
                <div>
                  <span style={{ color: 'var(--text-muted)' }}>Contrato de Origem: </span>
                  <strong>#{rev.contrato_origem_id}</strong>{' '}
                  <button
                    type="button"
                    onClick={handleOpenContratoOriginalViewer}
                    style={{
                      background: 'none',
                      border: 'none',
                      padding: 0,
                      color: 'var(--primary)',
                      fontWeight: 600,
                      cursor: 'pointer',
                      fontSize: 'inherit',
                      textDecoration: 'underline'
                    }}
                  >
                    (Ver PDF original e aditivos{rev.contrato_origem_docs?.documents?.length ? ` — ${rev.contrato_origem_docs.documents.length}` : ''})
                  </button>
                </div>
              )}
              {rev.contrato_publicado_id && (
                <div style={{ color: 'var(--success)', fontWeight: 700 }}>
                  Contrato Publicado #{rev.contrato_publicado_id}
                </div>
              )}
            </div>

            {/* Banner de Solicitação do Gestor aguardando Triagem */}
            {rev.status === 'SOLICITADO' && (
              <div style={{
                padding: '12px 14px',
                borderRadius: '10px',
                background: 'rgba(14,165,233,0.1)',
                border: '1px solid rgba(14,165,233,0.35)',
                marginBottom: '16px',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: '12px',
                flexWrap: 'wrap'
              }}>
                <div style={{ fontSize: '0.86rem' }}>
                  <div style={{ fontWeight: 700, color: '#0284c7' }}>
                    Demanda solicitada por {rev.solicitado_por_nome || 'Gestor'}
                  </div>
                  {rev.justificativa_demanda && (
                    <div style={{ marginTop: '4px', color: 'var(--text-main)' }}>
                      <b>Justificativa:</b> {rev.justificativa_demanda}
                    </div>
                  )}
                </div>
                {userRole === 'ADMIN' && (
                  <button type="button" onClick={handleAssumirTriagem} disabled={saving} style={primaryBtnStyle}>
                    <CheckCircle2 size={15} /> Assumir em Triagem
                  </button>
                )}
              </div>
            )}

            {/* Quadro Comparativo Antes × Depois (Revisão Contratual) */}
            {rev.tipo_processo === 'REVISAO' && rev.contrato_origem && (() => {
              const orig = rev.contrato_origem;
              const vOrig = orig.valor ? Number(orig.valor) : null;
              const vProp = rev.valor_estimado ? Number(rev.valor_estimado) : null;
              const diffVal = vOrig !== null && vProp !== null ? vProp - vOrig : null;
              const diffPct = diffVal !== null && vOrig > 0 ? ((diffVal / vOrig) * 100) : null;
              const fmtBRL = (n) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(n);
              return (
                <div style={{
                  padding: '12px 14px',
                  borderRadius: '10px',
                  background: 'rgba(124,58,237,0.06)',
                  border: '1px solid rgba(124,58,237,0.28)',
                  marginBottom: '16px',
                  fontSize: '0.83rem'
                }}>
                  <div style={{ fontWeight: 700, color: '#7c3aed', marginBottom: '8px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <ArrowRight size={15} /> Comparativo Antes × Depois — Contrato #{orig.id} ({orig.aditivosCount || 0} aditivo(s) anteriores)
                  </div>
                  <div className="grid-3-col" style={{ gap: '10px' }}>
                    <div>
                      <div style={{ color: 'var(--text-muted)', fontSize: '0.76rem' }}>Valor (Antes → Proposta)</div>
                      <div style={{ fontWeight: 700, marginTop: '2px' }}>
                        {vOrig !== null ? fmtBRL(vOrig) : '-'} → {vProp !== null ? fmtBRL(vProp) : '-'}
                      </div>
                      {diffVal !== null && (
                        <div style={{ fontSize: '0.76rem', fontWeight: 700, color: diffVal > 0 ? '#dc2626' : (diffVal < 0 ? '#10b981' : 'var(--text-muted)') }}>
                          {diffVal >= 0 ? '+' : ''}{fmtBRL(diffVal)}{diffPct !== null ? ` (${diffPct >= 0 ? '+' : ''}${diffPct.toFixed(1)}%)` : ''}
                        </div>
                      )}
                    </div>
                    <div>
                      <div style={{ color: 'var(--text-muted)', fontSize: '0.76rem' }}>Vigência Fim (Antes → Prevista)</div>
                      <div style={{ fontWeight: 700, marginTop: '2px' }}>
                        {orig.data_vigencia_fim ? new Date(orig.data_vigencia_fim).toLocaleDateString('pt-BR', { timeZone: 'UTC' }) : '-'}
                        {' → '}
                        {rev.data_vigencia_prevista ? new Date(rev.data_vigencia_prevista).toLocaleDateString('pt-BR', { timeZone: 'UTC' }) : '-'}
                      </div>
                    </div>
                    <div>
                      <div style={{ color: 'var(--text-muted)', fontSize: '0.76rem' }}>Índice / Próx. Reajuste Atual</div>
                      <div style={{ fontWeight: 700, marginTop: '2px' }}>
                        {orig.indice_reajuste || 'Não informado'}
                        {orig.data_proximo_reajuste ? ` (${new Date(orig.data_proximo_reajuste).toLocaleDateString('pt-BR', { timeZone: 'UTC' })})` : ''}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })()}

            {/* Barra de ações rápidas do Admin (enquanto em análise ou ajustes) */}
            {userRole === 'ADMIN' && ['EM_ANALISE_SETORIAL', 'AGUARDANDO_AJUSTES'].includes(rev.status) && (
              <div className="print-hide" style={{
                display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center', justifyContent: 'space-between',
                padding: '10px 14px', borderRadius: '10px', background: 'rgba(79,70,229,0.08)', border: '1px solid rgba(79,70,229,0.25)',
                marginBottom: '16px'
              }}>
                <span style={{ fontSize: '0.84rem', fontWeight: 600 }}>
                  Ações do Setor de Contratos ({rev.resumo_aprovacoes.aprovadas}/{rev.resumo_aprovacoes.total} aprovadas):
                </span>
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                  <button type="button" onClick={handleCobrarPendentes} disabled={saving} style={{ ...smallBtnStyle, background: 'rgba(245,158,11,0.16)', color: 'var(--warning)', border: '1px solid rgba(245,158,11,0.4)' }}>
                    <Mail size={14} /> Cobrar Pendentes
                  </button>
                  <button type="button" onClick={openNovaMinutaModal} disabled={saving} style={{ ...smallBtnStyle, background: '#4f46e5', color: '#fff' }}>
                    <Upload size={14} /> Subir Nova Minuta (v{rev.versao_minuta_atual + 1})
                  </button>
                  {podeAceitarRessalvas && (
                    <button type="button" onClick={handleAceitarRessalvas} disabled={saving} style={{ ...smallBtnStyle, background: '#10b981', color: '#fff' }}>
                      <ShieldCheck size={14} /> Incorporar Ressalvas e Liberar Etapa 4
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Formulário colapsável de Nova Versão da Minuta */}
            {showNovaMinuta && userRole === 'ADMIN' && (
              <form onSubmit={handleEnviarNovaMinuta} className="print-hide" style={{
                padding: '16px', borderRadius: '10px', border: '1px solid rgba(79,70,229,0.4)',
                background: 'rgba(79,70,229,0.06)', marginBottom: '16px', display: 'flex', flexDirection: 'column', gap: '12px'
              }}>
                <div className="flex-between">
                  <strong style={{ color: 'var(--primary)' }}>Publicar Minuta v{rev.versao_minuta_atual + 1} e Reenviar para Reanálise</strong>
                  <button type="button" onClick={() => setShowNovaMinuta(false)} style={closeBtnStyle}><X size={18} /></button>
                </div>
                <textarea
                  required
                  rows={3}
                  value={novaMinutaDesc}
                  onChange={(e) => setNovaMinutaDesc(e.target.value)}
                  placeholder="Descreva os ajustes incorporados nesta nova versão da minuta..."
                  style={inputStyle}
                />
                <div>
                  <div style={{ fontSize: '0.82rem', fontWeight: 600, marginBottom: '6px', color: 'var(--text-muted)' }}>
                    Selecione quais áreas precisam reanalisar (as demais mantêm sua aprovação):
                  </div>
                  <div style={{ display: 'flex', gap: '14px', flexWrap: 'wrap' }}>
                    {rev.etapas.filter(e => e.setorId).map(et => (
                      <label key={et.codigo_etapa} style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '0.86rem', cursor: 'pointer' }}>
                        <input
                          type="checkbox"
                          checked={etapasReenviar.includes(et.codigo_etapa)}
                          onChange={(e) => {
                            if (e.target.checked) setEtapasReenviar(prev => [...prev, et.codigo_etapa]);
                            else setEtapasReenviar(prev => prev.filter(c => c !== et.codigo_etapa));
                          }}
                        />
                        <span>{et.area_label} ({et.setor_nome}) — <em>{PARECER_META[et.status_parecer]?.label}</em></span>
                      </label>
                    ))}
                  </div>
                </div>
                <AnexosUploader files={novaMinutaFiles} setFiles={setNovaMinutaFiles} listenGlobalPaste={true} />
                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
                  <button type="button" onClick={() => setShowNovaMinuta(false)} style={secondaryBtnStyle}>Cancelar</button>
                  <button type="submit" disabled={saving} style={primaryBtnStyle}>
                    <Send size={15} /> {saving ? 'Enviando...' : `Publicar v${rev.versao_minuta_atual + 1} e Notificar`}
                  </button>
                </div>
              </form>
            )}

            {/* Stepper / Navegação das 5 Etapas */}
            <div className="print-hide" style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginBottom: '18px', borderBottom: '1px solid var(--panel-border)', paddingBottom: '12px' }}>
              <button
                type="button"
                onClick={() => setActiveTab('ETAPA1')}
                style={tabBtnStyle(activeTab === 'ETAPA1')}
              >
                1. Triagem ({checklist1.filter(i => i.marcado).length}/{checklist1.length})
              </button>

              {rev.etapas.map((et) => {
                const pm = PARECER_META[et.status_parecer] || PARECER_META.PENDENTE;
                const isMinha = userRole === 'GESTOR' && et.setorId && userSetores.includes(et.setorId);
                return (
                  <button
                    key={et.codigo_etapa}
                    type="button"
                    onClick={() => setActiveTab(et.codigo_etapa)}
                    style={tabBtnStyle(activeTab === et.codigo_etapa, isMinha ? '#7c3aed' : null)}
                  >
                    <span>{et.numero_etapa}. {et.codigo_etapa === 'TECNICA' ? 'Técnica' : (et.codigo_etapa === 'FINANCEIRO' ? 'Financeiro' : 'Jurídico')}</span>
                    <span style={{ width: '8px', height: '8px', borderRadius: '50%', background: et.setorId ? pm.color : '#6b7280', display: 'inline-block' }} />
                  </button>
                );
              })}

              <button
                type="button"
                onClick={() => setActiveTab('ETAPA5')}
                style={tabBtnStyle(activeTab === 'ETAPA5')}
              >
                4. Consolidação & Publicação
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('COMENTARIOS')}
                style={tabBtnStyle(activeTab === 'COMENTARIOS')}
              >
                <MessageSquare size={14} /> Comentários ({(rev.comentarios || []).length})
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('HISTORICO')}
                style={tabBtnStyle(activeTab === 'HISTORICO')}
              >
                <History size={14} /> Minutas & Auditoria
              </button>
            </div>

            {/* CONTEÚDO DA ABA ATIVA */}
            {activeTab === 'ETAPA1' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                <div>
                  <h3 style={{ fontSize: '1.1rem', margin: '0 0 4px' }}>Etapa 1: Triagem Inicial (Setor de Contratos)</h3>
                  <p style={{ margin: 0, fontSize: '0.85rem', color: 'var(--text-muted)' }}>
                    Conferência documental básica e distribuição simultânea da minuta para os setores avaliadores.
                  </p>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  {checklist1.map((item, idx) => (
                    <div
                      key={item.key}
                      onClick={() => userRole === 'ADMIN' && rev.status !== 'PUBLICADO' && toggleChecklistItem(checklist1, setChecklist1, idx)}
                      style={{
                        display: 'flex', alignItems: 'flex-start', gap: '10px', padding: '10px 12px',
                        borderRadius: '8px', border: '1px solid var(--panel-border)',
                        background: item.marcado ? 'rgba(16,185,129,0.07)' : 'rgba(0,0,0,0.04)',
                        cursor: userRole === 'ADMIN' && rev.status !== 'PUBLICADO' ? 'pointer' : 'default'
                      }}
                    >
                      {item.marcado ? <CheckSquare size={18} color="#10b981" style={{ flexShrink: 0, marginTop: '2px' }} /> : <Square size={18} color="var(--text-muted)" style={{ flexShrink: 0, marginTop: '2px' }} />}
                      <div>
                        <div style={{ fontWeight: 600, fontSize: '0.9rem' }}>{item.titulo}</div>
                        <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>{item.descricao}</div>
                      </div>
                    </div>
                  ))}
                </div>

                {userRole === 'ADMIN' && rev.status !== 'PUBLICADO' && (
                  <div style={{ padding: '14px', borderRadius: '10px', border: '1px solid var(--panel-border)', background: 'rgba(0,0,0,0.04)' }}>
                    <div style={{ fontWeight: 600, fontSize: '0.86rem', marginBottom: '10px' }}>Setores Avaliadores Atribuídos</div>
                    <div className="grid-2-col">
                      <div style={fieldCol}>
                        <label style={labelStyle}>Etapa 2 (Técnica)</label>
                        <select value={setoresEdit.setor_tecnico_id} onChange={(e) => setSetoresEdit(p => ({ ...p, setor_tecnico_id: e.target.value }))} style={inputStyle}>
                          <option value="">(Não atribuído)</option>
                          {setores.map(s => <option key={s.id} value={s.id}>{s.nome}</option>)}
                        </select>
                      </div>
                      <div style={fieldCol}>
                        <label style={labelStyle}>Etapa 3 (Financeiro/Compras)</label>
                        <select value={setoresEdit.setor_financeiro_id} onChange={(e) => setSetoresEdit(p => ({ ...p, setor_financeiro_id: e.target.value }))} style={inputStyle}>
                          <option value="">(Não atribuído)</option>
                          {setores.map(s => <option key={s.id} value={s.id}>{s.nome}</option>)}
                        </select>
                      </div>
                    </div>
                    <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginTop: '8px' }}>
                      * A validação jurídica terceirizada segue manualmente por e-mail.
                    </div>
                  </div>
                )}

                <div>
                  <div style={{ fontWeight: 600, fontSize: '0.86rem', marginBottom: '8px' }}>Minutas e Documentos Anexados</div>
                  <AnexosGallery anexos={rev.anexos_gerais} emptyText="Nenhum documento anexado ainda." />
                </div>

                {userRole === 'ADMIN' && rev.status !== 'PUBLICADO' && (
                  <div className="print-hide" style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', paddingTop: '10px', borderTop: '1px solid var(--panel-border)' }}>
                    <button type="button" onClick={handleSalvarEtapa1} disabled={saving} style={secondaryBtnStyle}>
                      <Save size={15} /> Salvar Triagem
                    </button>
                    {rev.status === 'TRIAGEM' && (
                      <button type="button" onClick={handleDispararSetores} disabled={saving} style={primaryBtnStyle}>
                        <Send size={15} /> {saving ? 'Disparando...' : 'Disparar para Análise Setorial Simultânea'}
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* ETAPAS 2, 3 E 4 (PARALELAS) */}
            {currentEtapaObj && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                <div className="flex-between" style={{ flexWrap: 'wrap', gap: '8px' }}>
                  <div>
                    <h3 style={{ fontSize: '1.1rem', margin: '0 0 4px' }}>
                      Etapa {currentEtapaObj.numero_etapa}: {currentEtapaObj.nome_etapa}
                    </h3>
                    <div style={{ fontSize: '0.84rem', color: 'var(--text-muted)' }}>
                      {currentEtapaObj.foco} • Setor: <strong>{currentEtapaObj.setor_nome || 'Não atribuído'}</strong> • Rodada {currentEtapaObj.rodada}
                      {currentEtapaObj.tempo_analise_horas !== null && ` • SLA: ${formatHoras(currentEtapaObj.tempo_analise_horas)}`}
                    </div>
                  </div>
                  {renderParecerPill(currentEtapaObj.status_parecer)}
                </div>

                {/* Minuta mais recente para consulta da área */}
                {rev.anexos_gerais?.length > 0 && (
                  <div style={{ padding: '12px', borderRadius: '8px', border: '1px solid var(--panel-border)', background: 'rgba(79,70,229,0.04)' }}>
                    <div style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--primary)', marginBottom: '8px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <FileText size={14} /> Minuta (v{rev.versao_minuta_atual}) e Documentos do Processo para Análise
                    </div>
                    <AnexosGallery anexos={rev.anexos_gerais} />
                  </div>
                )}

                {/* Checkboxes da etapa */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  {etapaChecklist.map((item, idx) => (
                    <div
                      key={item.key}
                      onClick={() => canEditCurrentEtapa && toggleChecklistItem(etapaChecklist, setEtapaChecklist, idx)}
                      style={{
                        display: 'flex', alignItems: 'flex-start', gap: '10px', padding: '10px 12px',
                        borderRadius: '8px', border: '1px solid var(--panel-border)',
                        background: item.marcado ? 'rgba(16,185,129,0.07)' : 'rgba(0,0,0,0.04)',
                        cursor: canEditCurrentEtapa ? 'pointer' : 'default'
                      }}
                    >
                      {item.marcado ? <CheckSquare size={18} color="#10b981" style={{ flexShrink: 0, marginTop: '2px' }} /> : <Square size={18} color="var(--text-muted)" style={{ flexShrink: 0, marginTop: '2px' }} />}
                      <div>
                        <div style={{ fontWeight: 600, fontSize: '0.9rem' }}>{item.titulo}</div>
                        <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>{item.descricao}</div>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Bloco de Parecer */}
                <div style={{ padding: '16px', borderRadius: '10px', border: '1px solid var(--panel-border)', background: 'rgba(0,0,0,0.05)', display: 'flex', flexDirection: 'column', gap: '12px' }}>
                  <div style={{ fontWeight: 700, fontSize: '0.92rem' }}>Parecer de {currentEtapaObj.area_label}</div>

                  {canEditCurrentEtapa ? (
                    <>
                      <div className="grid-3-col">
                        {[
                          { val: 'APROVADO', label: 'Aprovado', color: '#10b981' },
                          { val: 'APROVADO_COM_RESSALVAS', label: 'Aprovado com Ressalvas', color: '#f59e0b' },
                          { val: 'REPROVADO', label: 'Reprovado (Necessita Ajustes)', color: '#ef4444' }
                        ].map(opt => (
                          <button
                            key={opt.val}
                            type="button"
                            onClick={() => setEtapaParecer(opt.val)}
                            style={{
                              padding: '10px 12px',
                              borderRadius: '8px',
                              cursor: 'pointer',
                              fontWeight: 600,
                              fontSize: '0.84rem',
                              border: etapaParecer === opt.val ? `2px solid ${opt.color}` : '1px solid var(--panel-border)',
                              background: etapaParecer === opt.val ? `${opt.color}22` : 'transparent',
                              color: etapaParecer === opt.val ? opt.color : 'var(--text-main)'
                            }}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>

                      <div style={fieldCol}>
                        <label style={labelStyle}>Observações / Ajustes Solicitados</label>
                        <textarea
                          rows={4}
                          value={etapaObs}
                          onChange={(e) => setEtapaObs(e.target.value)}
                          placeholder="Insira comentários técnicos, financeiros, jurídicos ou cláusulas que precisam ser ajustadas..."
                          style={{ ...inputStyle, resize: 'vertical' }}
                        />
                      </div>

                      <div style={fieldCol}>
                        <label style={labelStyle}>Anexar Minuta Comentada ou Prints (Ctrl+V)</label>
                        <AnexosUploader files={etapaFiles} setFiles={setEtapaFiles} listenGlobalPaste={true} />
                      </div>

                      <div className="print-hide" style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
                        <button type="button" onClick={() => handleSalvarParecerEtapa(currentEtapaObj.codigo_etapa, false)} disabled={saving} style={secondaryBtnStyle}>
                          <Save size={15} /> Salvar Rascunho
                        </button>
                        <button type="button" onClick={() => handleSalvarParecerEtapa(currentEtapaObj.codigo_etapa, true)} disabled={saving} style={primaryBtnStyle}>
                          <Send size={15} /> {saving ? 'Enviando...' : 'Emitir Parecer Formal'}
                        </button>
                      </div>
                    </>
                  ) : (
                    <div style={{ fontSize: '0.88rem', display: 'flex', flexDirection: 'column', gap: '6px' }}>
                      <div><strong>Responsável / Data:</strong> {currentEtapaObj.responsavel_nome || 'Aguardando parecer'} {currentEtapaObj.data_parecer ? `em ${new Date(currentEtapaObj.data_parecer).toLocaleString('pt-BR')}` : ''}</div>
                      <div><strong>Observações:</strong> <span style={{ whiteSpace: 'pre-wrap' }}>{currentEtapaObj.observacoes || 'Nenhuma observação registrada.'}</span></div>
                    </div>
                  )}

                  {currentEtapaObj.anexos?.length > 0 && (
                    <div style={{ marginTop: '6px' }}>
                      <div style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-muted)', marginBottom: '6px' }}>Anexos enviados por esta área</div>
                      <AnexosGallery anexos={currentEtapaObj.anexos} />
                    </div>
                  )}
                </div>

                {/* Rodadas anteriores desta etapa */}
                {currentEtapaObj.historico_pareceres?.length > 0 && (
                  <details style={{ fontSize: '0.84rem' }}>
                    <summary style={{ cursor: 'pointer', fontWeight: 600, color: 'var(--text-muted)' }}>
                      Histórico de pareceres desta área ({currentEtapaObj.historico_pareceres.length})
                    </summary>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginTop: '8px' }}>
                      {currentEtapaObj.historico_pareceres.map((hp, i) => (
                        <div key={i} style={{ padding: '10px 12px', borderRadius: '8px', border: '1px solid var(--panel-border)', background: 'rgba(0,0,0,0.04)' }}>
                          <div className="flex-between" style={{ marginBottom: '4px', flexWrap: 'wrap', gap: '6px' }}>
                            <strong>Rodada {hp.rodada} (Minuta v{hp.versao_minuta}) • {hp.responsavel}</strong>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                              {renderParecerPill(hp.status_parecer)}
                              <span style={{ color: 'var(--text-muted)', fontSize: '0.76rem' }}>{new Date(hp.data).toLocaleString('pt-BR')}</span>
                            </div>
                          </div>
                          {hp.observacoes && <div style={{ whiteSpace: 'pre-wrap' }}>{hp.observacoes}</div>}
                        </div>
                      ))}
                    </div>
                  </details>
                )}
              </div>
            )}

            {/* ETAPA 4: CONSOLIDAÇÃO, ASSINATURA E PUBLICAÇÃO */}
            {activeTab === 'ETAPA5' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                <div>
                  <h3 style={{ fontSize: '1.1rem', margin: '0 0 4px' }}>Etapa 4: Consolidação, Assinatura e Publicação</h3>
                  <p style={{ margin: 0, fontSize: '0.85rem', color: 'var(--text-muted)' }}>
                    Conferência final (incluindo retorno manual do Jurídico terceirizado), coleta de assinaturas e publicação automática na aba Contratos.
                  </p>
                </div>

                {/* Resumo visual dos pareceres internos */}
                <div className="grid-2-col">
                  {rev.etapas.map(et => (
                    <div key={et.codigo_etapa} style={{ padding: '10px 12px', borderRadius: '8px', border: '1px solid var(--panel-border)', background: 'rgba(0,0,0,0.04)' }}>
                      <div style={{ fontSize: '0.8rem', fontWeight: 700, marginBottom: '4px' }}>{et.area_label}</div>
                      <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)', marginBottom: '6px' }}>{et.setor_nome || 'Não atribuído'}</div>
                      {renderParecerPill(et.status_parecer)}
                    </div>
                  ))}
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  {checklist5.map((item, idx) => (
                    <div
                      key={item.key}
                      onClick={() => userRole === 'ADMIN' && rev.status !== 'PUBLICADO' && toggleChecklistItem(checklist5, setChecklist5, idx)}
                      style={{
                        display: 'flex', alignItems: 'flex-start', gap: '10px', padding: '10px 12px',
                        borderRadius: '8px', border: '1px solid var(--panel-border)',
                        background: item.marcado ? 'rgba(16,185,129,0.07)' : 'rgba(0,0,0,0.04)',
                        cursor: userRole === 'ADMIN' && rev.status !== 'PUBLICADO' ? 'pointer' : 'default'
                      }}
                    >
                      {item.marcado ? <CheckSquare size={18} color="#10b981" style={{ flexShrink: 0, marginTop: '2px' }} /> : <Square size={18} color="var(--text-muted)" style={{ flexShrink: 0, marginTop: '2px' }} />}
                      <div>
                        <div style={{ fontWeight: 600, fontSize: '0.9rem' }}>{item.titulo}</div>
                        <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>{item.descricao}</div>
                      </div>
                    </div>
                  ))}
                </div>

                {rev.status === 'PUBLICADO' ? (
                  <div style={{ padding: '16px', borderRadius: '10px', background: 'rgba(16,185,129,0.1)', border: '1px solid rgba(16,185,129,0.35)', color: 'var(--success)' }}>
                    <strong>Contrato Assinado e Publicado Oficialmente!</strong>
                    <div style={{ marginTop: '6px', color: 'var(--text-main)', fontSize: '0.88rem', display: 'flex', flexDirection: 'column', gap: '4px' }}>
                      <div>
                        Contrato ID: <strong>#{rev.contrato_publicado_id}</strong> • Assinado em: <strong>{rev.data_assinatura ? new Date(rev.data_assinatura).toLocaleDateString('pt-BR', { timeZone: 'UTC' }) : '-'}</strong> • Publicado em: <strong>{rev.data_publicacao ? new Date(rev.data_publicacao).toLocaleDateString('pt-BR', { timeZone: 'UTC' }) : '-'}</strong>
                      </div>
                      <div>
                        <strong>Aprovação Jurídica (Terceirizado):</strong>{' '}
                        {rev.aprovado_juridico
                          ? `Sim${rev.data_aprovacao_juridico ? ` em ${new Date(rev.data_aprovacao_juridico).toLocaleDateString('pt-BR', { timeZone: 'UTC' })}` : ''}${rev.advogado_aprovador ? ` — Advogado: ${rev.advogado_aprovador}` : ''}`
                          : 'Não informada'}
                      </div>
                      {rev.link_arquivamento && <div><strong>Arquivamento:</strong> {rev.link_arquivamento}</div>}
                    </div>
                  </div>
                ) : userRole === 'ADMIN' ? (
                  <form onSubmit={handlePublicarContrato} style={{ padding: '16px', borderRadius: '10px', border: '1px solid var(--panel-border)', background: 'rgba(16,185,129,0.04)', display: 'flex', flexDirection: 'column', gap: '12px' }}>
                    <div style={{ fontWeight: 700, fontSize: '0.94rem', color: 'var(--success)' }}>
                      Liberação Final e Publicação na Aba Contratos
                    </div>

                    {/* Aprovação e Rastreamento do Jurídico Terceirizado */}
                    <div style={{
                      padding: '14px',
                      borderRadius: '10px',
                      border: `1px solid ${pubForm.aprovado_juridico ? 'rgba(16,185,129,0.45)' : 'rgba(99,102,241,0.35)'}`,
                      background: pubForm.aprovado_juridico ? 'rgba(16,185,129,0.06)' : 'rgba(99,102,241,0.05)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '12px'
                    }}>
                      <div className="flex-between" style={{ flexWrap: 'wrap', gap: '8px' }}>
                        <div style={{ fontSize: '0.88rem', fontWeight: 700, color: 'var(--text-main)', display: 'flex', alignItems: 'center', gap: '6px' }}>
                          <Scale size={16} color="var(--primary)" /> Jurídico Terceirizado (Envio, Parecer & SLA Externo)
                        </div>
                        <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                          {rev.juridico_enviado_em
                            ? `Enviado em ${new Date(rev.juridico_enviado_em).toLocaleString('pt-BR')}${rev.juridico_tempo_horas !== null ? ` • SLA: ${formatHoras(rev.juridico_tempo_horas)}` : ''}`
                            : 'Ainda não encaminhado pelo sistema'}
                        </div>
                      </div>

                      {/* Bloco de disparo por e-mail com a última minuta em anexo */}
                      <div className="grid-2-col" style={{ gap: '10px' }}>
                        <div style={fieldCol}>
                          <label style={labelStyle}>E-mail do Escritório / Advogado Terceirizado</label>
                          <input
                            type="email"
                            value={jurEmailDestino}
                            onChange={(e) => setJurEmailDestino(e.target.value)}
                            placeholder="juridico@escritorio.com.br"
                            style={inputStyle}
                          />
                        </div>
                        <div style={fieldCol}>
                          <label style={labelStyle}>Observação no E-mail (opcional)</label>
                          <div style={{ display: 'flex', gap: '8px' }}>
                            <input
                              type="text"
                              value={jurMensagemExtra}
                              onChange={(e) => setJurMensagemExtra(e.target.value)}
                              placeholder="Ex: Prioridade alta, favor revisar cláusula 8..."
                              style={{ ...inputStyle, flex: 1 }}
                            />
                            <button
                              type="button"
                              onClick={handleEnviarJuridico}
                              disabled={sendingJur}
                              style={{ ...smallBtnStyle, background: '#1e293b', color: '#fff', whiteSpace: 'nowrap' }}
                            >
                              <Mail size={14} /> {sendingJur ? 'Enviando...' : 'Enviar Minuta'}
                            </button>
                          </div>
                        </div>
                      </div>

                      <div className="grid-3-col">
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', paddingTop: '18px' }}>
                          <input
                            id="chkAprovadoJuridico"
                            type="checkbox"
                            checked={pubForm.aprovado_juridico}
                            onChange={(e) => setPubForm(p => ({ ...p, aprovado_juridico: e.target.checked }))}
                            style={{ width: '18px', height: '18px', cursor: 'pointer' }}
                          />
                          <label htmlFor="chkAprovadoJuridico" style={{ fontWeight: 600, fontSize: '0.88rem', cursor: 'pointer' }}>
                            Aprovado pelo Jurídico
                          </label>
                        </div>
                        <div style={fieldCol}>
                          <label style={labelStyle}>Data da Aprovação Jurídica</label>
                          <input
                            type="date"
                            value={pubForm.data_aprovacao_juridico}
                            onChange={(e) => setPubForm(p => ({ ...p, data_aprovacao_juridico: e.target.value }))}
                            style={inputStyle}
                          />
                        </div>
                        <div style={fieldCol}>
                          <label style={labelStyle}>Nome do Advogado que Aprovou</label>
                          <input
                            type="text"
                            value={pubForm.advogado_aprovador}
                            onChange={(e) => setPubForm(p => ({ ...p, advogado_aprovador: e.target.value }))}
                            placeholder="Ex: Dr. Nome do Advogado"
                            style={inputStyle}
                          />
                        </div>
                      </div>

                      <div style={fieldCol}>
                        <label style={labelStyle}>Anexar Parecer / Print do E-mail de Aprovação Jurídica (suporta Ctrl+V)</label>
                        <AnexosUploader files={jurFiles} setFiles={setJurFiles} listenGlobalPaste={false} />
                        <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '6px' }}>
                          <button type="button" onClick={handleSalvarParecerJuridico} disabled={saving} style={{ ...smallBtnStyle, background: 'var(--primary)', color: '#fff' }}>
                            <Save size={14} /> Salvar Retorno & Anexos do Jurídico
                          </button>
                        </div>
                      </div>

                      {rev.juridico_anexos?.length > 0 && (
                        <div>
                          <div style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-muted)', marginBottom: '4px' }}>
                            Pareceres / Comprovantes Jurídicos Salvos ({rev.juridico_anexos.length})
                          </div>
                          <AnexosGallery anexos={rev.juridico_anexos} />
                        </div>
                      )}
                    </div>
                    {rev.tipo_processo === 'REVISAO' && rev.contrato_origem_id && (
                      <div style={{ padding: '10px 12px', borderRadius: '8px', border: '1px solid rgba(124,58,237,0.3)', background: 'rgba(124,58,237,0.06)', display: 'flex', flexDirection: 'column', gap: '6px' }}>
                        <div style={{ fontSize: '0.82rem', fontWeight: 700, color: '#8b5cf6' }}>Modo de Publicação da Revisão Contratual</div>
                        <div style={{ display: 'flex', gap: '16px', flexWrap: 'wrap', fontSize: '0.86rem' }}>
                          <label style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', cursor: 'pointer' }}>
                            <input
                              type="radio"
                              name="modo_publicacao"
                              checked={pubForm.modo_publicacao === 'atualizar_existente'}
                              onChange={() => setPubForm(p => ({ ...p, modo_publicacao: 'atualizar_existente' }))}
                            />
                            <span>Atualizar Contrato existente <strong>#{rev.contrato_origem_id}</strong> e registrar Aditivo (Recomendado)</span>
                          </label>
                          <label style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', cursor: 'pointer' }}>
                            <input
                              type="radio"
                              name="modo_publicacao"
                              checked={pubForm.modo_publicacao === 'criar_novo'}
                              onChange={() => setPubForm(p => ({ ...p, modo_publicacao: 'criar_novo' }))}
                            />
                            <span>Criar novo Contrato substituto</span>
                          </label>
                        </div>
                      </div>
                    )}
                    <div className="grid-3-col">
                      <div style={fieldCol}>
                        <label style={labelStyle}>Empresa / Contraparte *</label>
                        <input type="text" required value={pubForm.empresa} onChange={e => setPubForm(p => ({ ...p, empresa: e.target.value }))} style={inputStyle} />
                      </div>
                      <div style={fieldCol}>
                        <label style={labelStyle}>Setor Responsável pelo Contrato *</label>
                        <select required value={pubForm.setorId} onChange={e => setPubForm(p => ({ ...p, setorId: e.target.value }))} style={inputStyle}>
                          <option value="">Selecione...</option>
                          {setores.map(s => <option key={s.id} value={s.id}>{s.nome}</option>)}
                        </select>
                      </div>
                      <div style={fieldCol}>
                        <label style={labelStyle}>Valor Final (R$)</label>
                        <input type="number" step="0.01" value={pubForm.valor} onChange={e => setPubForm(p => ({ ...p, valor: e.target.value }))} style={inputStyle} />
                      </div>
                    </div>

                    <div className="grid-4-col">
                      <div style={fieldCol}>
                        <label style={labelStyle}>Contrato Assinado em</label>
                        <input type="date" value={pubForm.data_assinatura} onChange={e => setPubForm(p => ({ ...p, data_assinatura: e.target.value }))} style={inputStyle} />
                      </div>
                      <div style={fieldCol}>
                        <label style={labelStyle}>Publicado em</label>
                        <input type="date" value={pubForm.data_publicacao} onChange={e => setPubForm(p => ({ ...p, data_publicacao: e.target.value }))} style={inputStyle} />
                      </div>
                      <div style={fieldCol}>
                        <label style={labelStyle}>Vigência Fim</label>
                        <input type="date" value={pubForm.data_vigencia_fim} onChange={e => setPubForm(p => ({ ...p, data_vigencia_fim: e.target.value }))} style={inputStyle} />
                      </div>
                      <div style={fieldCol}>
                        <label style={labelStyle}>Dias p/ Alerta</label>
                        <input type="number" value={pubForm.dias_alerta} onChange={e => setPubForm(p => ({ ...p, dias_alerta: e.target.value }))} style={inputStyle} />
                      </div>
                    </div>

                    <div className="grid-4-col">
                      <div style={fieldCol}>
                        <label style={labelStyle}>Índice de Reajuste</label>
                        <select value={pubForm.indice_reajuste} onChange={e => setPubForm(p => ({ ...p, indice_reajuste: e.target.value }))} style={inputStyle}>
                          <option value="">Não aplicável</option>
                          <option value="IPCA">IPCA</option>
                          <option value="IGP-M">IGP-M</option>
                          <option value="INPC">INPC</option>
                          <option value="FIXO">Fixo</option>
                          <option value="OUTRO">Outro</option>
                        </select>
                      </div>
                      <div style={fieldCol}>
                        <label style={labelStyle}>Próx. Reajuste</label>
                        <input type="date" value={pubForm.data_proximo_reajuste} onChange={e => setPubForm(p => ({ ...p, data_proximo_reajuste: e.target.value }))} style={inputStyle} />
                      </div>
                      <div style={fieldCol}>
                        <label style={labelStyle}>Status Assinaturas</label>
                        <select value={pubForm.status_assinatura} onChange={e => setPubForm(p => ({ ...p, status_assinatura: e.target.value }))} style={inputStyle}>
                          <option value="NAO_INICIADA">Não iniciada</option>
                          <option value="AGUARDANDO_CONTRAPARTE">Aguardando Contraparte</option>
                          <option value="AGUARDANDO_DIRETORIA">Aguardando Diretoria</option>
                          <option value="ASSINADO">Assinado por Todos</option>
                        </select>
                      </div>
                      <div style={fieldCol}>
                        <label style={labelStyle}>Link Plataforma Assinatura</label>
                        <input type="url" value={pubForm.link_assinatura} onChange={e => setPubForm(p => ({ ...p, link_assinatura: e.target.value }))} placeholder="Clicksign / DocuSign / Gov.br..." style={inputStyle} />
                      </div>
                    </div>

                    <div style={fieldCol}>
                      <label style={labelStyle}>Link / Local de Arquivamento</label>
                      <input type="text" value={pubForm.link_arquivamento} onChange={e => setPubForm(p => ({ ...p, link_arquivamento: e.target.value }))} placeholder="URL do repositório, pasta de rede ou protocolo" style={inputStyle} />
                    </div>

                    <SeletorEmailsCobranca
                      value={pubForm.emails_cobranca}
                      onChange={(val) => setPubForm(p => ({ ...p, emails_cobranca: val }))}
                    />

                    <div style={fieldCol}>
                      <label style={labelStyle}>Anexar PDF do Contrato Assinado (será vinculado ao Contrato Vigente)</label>
                      <AnexosUploader files={signedFiles} setFiles={setSignedFiles} listenGlobalPaste={false} />
                    </div>

                    <div className="print-hide" style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '4px' }}>
                      <button type="button" onClick={handleSalvarEtapa5} disabled={saving} style={secondaryBtnStyle}>
                        <Save size={15} /> Salvar Checklist Etapa 4
                      </button>
                      <button type="submit" disabled={saving} style={{ ...primaryBtnStyle, background: '#10b981' }}>
                        <Rocket size={16} />{' '}
                        {saving
                          ? 'Publicando...'
                          : (pubForm.modo_publicacao === 'atualizar_existente' && rev.contrato_origem_id
                              ? `Publicar Revisão no Contrato #${rev.contrato_origem_id}`
                              : 'Publicar como Contrato Vigente')}
                      </button>
                    </div>
                  </form>
                ) : (
                  <div style={{ fontSize: '0.88rem', color: 'var(--text-muted)', display: 'flex', flexDirection: 'column', gap: '6px' }}>
                    <div>A Etapa 4 (Consolidação, Assinatura e Publicação) é conduzida pelo Setor de Contratos (Administrador).</div>
                    <div>
                      <strong>Aprovação Jurídica (Terceirizado):</strong>{' '}
                      {rev.aprovado_juridico
                        ? `Aprovado${rev.data_aprovacao_juridico ? ` em ${new Date(rev.data_aprovacao_juridico).toLocaleDateString('pt-BR', { timeZone: 'UTC' })}` : ''}${rev.advogado_aprovador ? ` — Advogado: ${rev.advogado_aprovador}` : ''}`
                        : 'Pendente / Não registrada'}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* ABA COMENTÁRIOS RÁPIDOS */}
            {activeTab === 'COMENTARIOS' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                <div>
                  <h3 style={{ fontSize: '1.05rem', margin: '0 0 4px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <MessageSquare size={17} color="var(--primary)" /> Comentários & Dúvidas Rápidas ({(rev.comentarios || []).length})
                  </h3>
                  <p style={{ margin: 0, fontSize: '0.84rem', color: 'var(--text-muted)' }}>
                    Converse rapidamente entre Setor de Contratos, Área Técnica e Financeiro sem precisar reprovar a etapa. Todos os participantes são notificados por e-mail.
                  </p>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', maxHeight: '300px', overflowY: 'auto' }}>
                  {(rev.comentarios || []).length === 0 ? (
                    <div style={{ fontSize: '0.86rem', color: 'var(--text-muted)', padding: '16px', textAlign: 'center', border: '1px dashed var(--panel-border)', borderRadius: '8px' }}>
                      Nenhum comentário ainda. Inicie uma conversa abaixo.
                    </div>
                  ) : (rev.comentarios || []).map((cm) => (
                    <div key={cm.id} style={{ padding: '12px 14px', borderRadius: '10px', border: '1px solid var(--panel-border)', background: 'rgba(0,0,0,0.04)' }}>
                      <div className="flex-between" style={{ marginBottom: '4px', fontSize: '0.8rem', flexWrap: 'wrap', gap: '6px' }}>
                        <strong>
                          {cm.autor_nome}{' '}
                          <span style={{ fontWeight: 500, color: 'var(--primary)', fontSize: '0.74rem' }}>({cm.autor_perfil})</span>
                        </strong>
                        <span style={{ color: 'var(--text-muted)' }}>{new Date(cm.data).toLocaleString('pt-BR')}</span>
                      </div>
                      <div style={{ whiteSpace: 'pre-wrap', fontSize: '0.88rem' }}>{cm.texto}</div>
                      {cm.anexos?.length > 0 && (
                        <div style={{ marginTop: '8px' }}>
                          <AnexosGallery anexos={cm.anexos} />
                        </div>
                      )}
                    </div>
                  ))}
                </div>

                {(userRole === 'ADMIN' || userRole === 'GESTOR') && !['CANCELADO'].includes(rev.status) && (
                  <form onSubmit={handleEnviarComentario} style={{ padding: '14px', borderRadius: '10px', border: '1px solid var(--panel-border)', background: 'rgba(79,70,229,0.04)', display: 'flex', flexDirection: 'column', gap: '10px' }}>
                    <textarea
                      rows={3}
                      value={comentarioTexto}
                      onChange={(e) => setComentarioTexto(e.target.value)}
                      placeholder="Digite sua dúvida, orientação ou alinhamento (você também pode colar prints com Ctrl+V)..."
                      style={{ ...inputStyle, resize: 'vertical' }}
                    />
                    <AnexosUploader files={comentarioFiles} setFiles={setComentarioFiles} listenGlobalPaste={true} />
                    <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                      <button type="submit" disabled={sendingComment} style={primaryBtnStyle}>
                        <Send size={15} /> {sendingComment ? 'Enviando...' : 'Enviar Comentário'}
                      </button>
                    </div>
                  </form>
                )}
              </div>
            )}

            {/* ABA HISTÓRICO DE MINUTAS & AUDITORIA */}
            {activeTab === 'HISTORICO' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
                <div>
                  <h3 style={{ fontSize: '1.05rem', marginBottom: '10px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <Layers size={17} color="var(--primary)" /> Versionamento de Minutas ({rev.minutas_historico?.length || 0})
                  </h3>
                  {(!rev.minutas_historico || rev.minutas_historico.length === 0) ? (
                    <div style={{ fontSize: '0.86rem', color: 'var(--text-muted)' }}>Nenhuma minuta anexada ainda.</div>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                      {[...rev.minutas_historico].reverse().map((m, idx) => (
                        <div key={idx} style={{ padding: '12px', borderRadius: '8px', border: '1px solid var(--panel-border)', background: 'rgba(0,0,0,0.04)' }}>
                          <div className="flex-between" style={{ marginBottom: '6px', fontSize: '0.84rem' }}>
                            <strong>Versão v{m.versao} — {m.autor}</strong>
                            <span style={{ color: 'var(--text-muted)' }}>{new Date(m.data).toLocaleString('pt-BR')}</span>
                          </div>
                          <div style={{ fontSize: '0.88rem', marginBottom: '8px' }}>{m.descricao}</div>
                          {m.arquivos?.length > 0 && <AnexosGallery anexos={m.arquivos} />}
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div>
                  <h3 style={{ fontSize: '1.05rem', marginBottom: '10px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <History size={17} color="var(--primary)" /> Linha do Tempo de Auditoria ({rev.historico_eventos?.length || 0})
                  </h3>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    {[...(rev.historico_eventos || [])].reverse().map((ev, idx) => (
                      <div key={idx} style={{ padding: '10px 12px', borderRadius: '8px', borderLeft: '3px solid var(--primary)', background: 'rgba(0,0,0,0.04)', fontSize: '0.84rem' }}>
                        <div className="flex-between" style={{ marginBottom: '2px', flexWrap: 'wrap', gap: '6px' }}>
                          <strong>{ev.tipo} • {ev.autor}</strong>
                          <span style={{ color: 'var(--text-muted)', fontSize: '0.76rem' }}>{new Date(ev.data).toLocaleString('pt-BR')}</span>
                        </div>
                        <div>{ev.descricao}</div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </>
        ) : null}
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
  background: 'rgba(0,0,0,0.68)',
  backdropFilter: 'blur(4px)',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  zIndex: 10550,
  padding: '16px'
};

const modalStyle = {
  width: '100%',
  maxWidth: '940px',
  background: 'var(--bg-color)',
  padding: '28px',
  maxHeight: '94vh',
  overflowY: 'auto'
};

const closeBtnStyle = { background: 'transparent', border: 'none', color: 'var(--text-main)', cursor: 'pointer', padding: '4px' };
const fieldCol = { display: 'flex', flexDirection: 'column', gap: '6px' };
const labelStyle = { fontWeight: 600, fontSize: '0.82rem', color: 'var(--text-muted)' };
const inputStyle = {
  background: 'rgba(0,0,0,0.12)',
  border: '1px solid var(--panel-border)',
  color: 'var(--text-main)',
  padding: '10px 12px',
  borderRadius: '8px',
  outline: 'none',
  fontFamily: 'inherit',
  fontSize: '0.9rem'
};
const primaryBtnStyle = {
  background: 'var(--primary)',
  color: '#fff',
  border: 'none',
  padding: '10px 18px',
  borderRadius: '8px',
  fontWeight: 600,
  cursor: 'pointer',
  display: 'inline-flex',
  alignItems: 'center',
  gap: '7px'
};
const secondaryBtnStyle = {
  background: 'transparent',
  color: 'var(--text-main)',
  border: '1px solid var(--panel-border)',
  padding: '9px 14px',
  borderRadius: '8px',
  fontWeight: 500,
  cursor: 'pointer',
  display: 'inline-flex',
  alignItems: 'center',
  gap: '6px'
};
const smallBtnStyle = {
  border: 'none',
  padding: '7px 12px',
  borderRadius: '7px',
  fontWeight: 600,
  fontSize: '0.8rem',
  cursor: 'pointer',
  display: 'inline-flex',
  alignItems: 'center',
  gap: '6px'
};

const tabBtnStyle = (active, highlightColor = null) => ({
  padding: '8px 12px',
  borderRadius: '8px',
  border: active ? '1px solid var(--primary)' : `1px solid ${highlightColor || 'var(--panel-border)'}`,
  background: active ? 'rgba(79,70,229,0.16)' : 'transparent',
  color: active ? 'var(--primary)' : 'var(--text-main)',
  fontWeight: active ? 700 : 500,
  fontSize: '0.83rem',
  cursor: 'pointer',
  display: 'inline-flex',
  alignItems: 'center',
  gap: '6px'
});

export default ModalDetalheRevisaoContratual;
