import React, { useState, useEffect } from 'react';
import axios from 'axios';
import { Printer, Filter, FileSpreadsheet } from 'lucide-react';
import { notify, downloadAuthBlob } from '../utils/notify';

const Relatorios = ({ userRole, userSector, canAccessOficios = true }) => {
  const [contratos, setContratos] = useState([]);
  const [itts, setItts] = useState([]);
  const [documentos, setDocumentos] = useState([]);
  const [oficios, setOficios] = useState([]);
  const [setores, setSetores] = useState([]);
  
  // Filtros
  const [filtroTipo, setFiltroTipo] = useState('CONTRATOS'); // CONTRATOS, ITTS, DOCUMENTOS, OFICIOS
  const [filtroSetor, setFiltroSetor] = useState('');
  const [filtroStatus, setFiltroStatus] = useState('');
  const [filtroDataInicio, setFiltroDataInicio] = useState('');
  const [filtroDataFim, setFiltroDataFim] = useState('');

  useEffect(() => {
    fetchSetores();
    fetchContratos();
    fetchItts();
    fetchDocumentos();
    if (canAccessOficios) fetchOficios();
  }, [canAccessOficios]);

  const fetchSetores = async () => {
    try {
      const res = await axios.get('/api/setores');
      setSetores(res.data);
    } catch (err) {
      console.error(err);
    }
  };

  const fetchContratos = async () => {
    try {
      const res = await axios.get('/api/contratos');
      setContratos(res.data);
    } catch (err) {
      console.error(err);
    }
  };

  const fetchItts = async () => {
    try {
      const res = await axios.get('/api/itts');
      setItts(res.data);
    } catch (err) {
      console.error(err);
    }
  };

  const fetchDocumentos = async () => {
    try {
      const res = await axios.get('/api/documentos');
      setDocumentos(res.data);
    } catch (err) {
      console.error(err);
    }
  };

  const fetchOficios = async () => {
    try {
      const res = await axios.get('/api/oficios', { params: { limit: 'ALL' } });
      setOficios(Array.isArray(res.data?.items) ? res.data.items : []);
    } catch (err) {
      console.error(err);
    }
  };

  const getStatusBadgeClass = (status) => {
    if (status === 'VIGENTE' || status === 'EMITIDO') return 'badge-vigente';
    if (status === 'A_VENCER' || status === 'RESERVADO') return 'badge-a_vencer';
    if (status === 'VENCIDO' || status === 'CANCELADO') return 'badge-vencido';
    if (status === 'EM_ESCLARECIMENTO') return 'badge-esclarecimento';
    return '';
  };

  const handlePrint = () => {
    window.print();
  };

  const handleExportExcel = async () => {
    try {
      const mod = filtroTipo === 'CONTRATOS'
        ? 'contratos'
        : (filtroTipo === 'ITTS' ? 'itts' : (filtroTipo === 'OFICIOS' ? 'oficios' : 'documentos'));
      const params = new URLSearchParams();
      if (filtroSetor) params.set('setorId', filtroSetor);
      if (filtroStatus) params.set('status', filtroStatus);
      if (filtroTipo === 'OFICIOS') {
        if (filtroDataInicio) params.set('dataInicio', filtroDataInicio);
        if (filtroDataFim) params.set('dataFim', filtroDataFim);
      }
      await downloadAuthBlob(`/api/export/${mod}?${params.toString()}`, `relatorio_${mod}_${new Date().toISOString().slice(0, 10)}.xlsx`);
      notify.success('Planilha Excel exportada com sucesso!');
    } catch (err) {
      notify.error(err.response?.data?.error || 'Erro ao exportar Excel.');
    }
  };

  // Filtragem local baseada no Tipo
  const dataSource = filtroTipo === 'CONTRATOS'
    ? contratos
    : (filtroTipo === 'ITTS' ? itts : (filtroTipo === 'OFICIOS' ? oficios : documentos));

  const dadosFiltrados = dataSource.filter((item) => {
    // Gestor vê apenas seu setor nos módulos de vencimentos (em Ofícios a grade é centralizada e mascarada pelo backend)
    if (filtroTipo !== 'OFICIOS' && userRole === 'GESTOR' && userSector && item.setorId !== userSector) return false;
    
    // Explicit filter by sector
    if (filtroSetor && String(item.setorId || '') !== filtroSetor) return false;

    // Filter by status
    if (filtroStatus && item.status !== filtroStatus) return false;

    // Filter by Date
    if (filtroDataInicio || filtroDataFim) {
      const dateRef = filtroTipo === 'OFICIOS' ? item.dataEmissao : item.data_vigencia_fim;
      if (!dateRef) return false;
      
      const dtRef = new Date(dateRef);
      
      if (filtroDataInicio) {
        const dtInicio = new Date(filtroDataInicio + 'T00:00:00');
        if (dtRef < dtInicio) return false;
      }
      if (filtroDataFim) {
        const dtFim = new Date(filtroDataFim + 'T23:59:59');
        if (dtRef > dtFim) return false;
      }
    }
    
    return true;
  });

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '32px' }}>
      
      {/* Elemento visível apenas na impressão */}
      <div className="print-only" style={{ display: 'none', marginBottom: '24px' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '2px solid #ccc', paddingBottom: '16px', marginBottom: '16px' }}>
          <img src="/logo.png" alt="Logo" style={{ maxHeight: '60px' }} />
          <div style={{ textAlign: 'right' }}>
            <h2 style={{ margin: 0, fontSize: '1.4rem' }}>
              Relatório de {filtroTipo === 'CONTRATOS' ? 'Contratos' : (filtroTipo === 'ITTS' ? 'Instruções Técnicas (ITT)' : (filtroTipo === 'OFICIOS' ? 'Ofícios' : 'CNDs & Documentos'))}
            </h2>
            <p style={{ margin: 0, color: '#666' }}>Emitido em: {new Date().toLocaleDateString('pt-BR')}</p>
          </div>
        </div>
        <div style={{ marginBottom: '16px', fontSize: '0.9rem', color: '#444' }}>
          <strong>Filtros aplicados:</strong> 
          {filtroSetor ? ` Setor: ${setores.find(s => s.id.toString() === filtroSetor)?.nome} |` : ' Todos os setores |'}
          {filtroStatus ? ` Status: ${filtroStatus === 'EM_ANALISE' ? 'EM ANÁLISE' : (filtroStatus === 'A_VENCER' ? 'A VENCER' : filtroStatus)} |` : ' Todos os status |'}
          {filtroDataInicio || filtroDataFim ? ` Vencimento: ${filtroDataInicio ? new Date(filtroDataInicio + 'T00:00:00').toLocaleDateString('pt-BR') : '...'} a ${filtroDataFim ? new Date(filtroDataFim + 'T23:59:59').toLocaleDateString('pt-BR') : '...'}` : ' Sem limite de datas'}
        </div>
      </div>

      <header className="print-hide">
        <h1 style={{ fontSize: '1.8rem', fontWeight: 600 }}>Emissão de Relatórios</h1>
        <p style={{ color: 'var(--text-muted)', marginTop: '8px' }}>
          Filtre os dados necessários e gere um relatório pronto para impressão.
        </p>
      </header>

      <div className="glass-card print-hide" style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: 'var(--primary)', fontWeight: 600, fontSize: '1.1rem' }}>
          <Filter size={20} /> Filtros do Relatório
        </div>
        
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '16px' }}>
          
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', flex: '1 1 200px' }}>
            <label style={{ fontSize: '0.85rem', color: 'var(--text-muted)', fontWeight: 500 }}>Tipo de Relatório</label>
            <select 
              value={filtroTipo} 
              onChange={(e) => { setFiltroTipo(e.target.value); setFiltroStatus(''); }}
              style={inputStyle}
            >
              <option value="CONTRATOS">Contratos</option>
              <option value="ITTS">Instruções Técnicas (ITT)</option>
              <option value="DOCUMENTOS">CNDs & Documentos</option>
              {canAccessOficios && <option value="OFICIOS">Ofícios</option>}
            </select>
          </div>

          {(userRole !== 'GESTOR' || filtroTipo === 'OFICIOS') && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', flex: '1 1 200px' }}>
              <label style={{ fontSize: '0.85rem', color: 'var(--text-muted)', fontWeight: 500 }}>Setor Responsável</label>
              <select 
                value={filtroSetor} 
                onChange={(e) => setFiltroSetor(e.target.value)}
                style={inputStyle}
              >
                <option value="">Todos os Setores</option>
                {setores.map(s => (
                  <option key={s.id} value={s.id}>{s.nome}</option>
                ))}
              </select>
            </div>
          )}

          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', flex: '1 1 200px' }}>
            <label style={{ fontSize: '0.85rem', color: 'var(--text-muted)', fontWeight: 500 }}>Status</label>
            <select 
              value={filtroStatus} 
              onChange={(e) => setFiltroStatus(e.target.value)}
              style={inputStyle}
            >
              <option value="">Todos os Status</option>
              {filtroTipo === 'OFICIOS' ? (
                <>
                  <option value="RESERVADO">Reservado</option>
                  <option value="EMITIDO">Emitido</option>
                  <option value="CANCELADO">Cancelado</option>
                </>
              ) : (
                <>
                  <option value="VIGENTE">Vigente</option>
                  <option value="A_VENCER">A Vencer</option>
                  <option value="VENCIDO">Vencido</option>
                  <option value="EM_ANALISE">Em Análise</option>
                  <option value="EM_ESCLARECIMENTO">Em Esclarecimento</option>
                  <option value="RENOVADO">Renovado/Revisado</option>
                  <option value="ENCERRADO">Encerrado/Cancelado</option>
                </>
              )}
            </select>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', flex: '1 1 200px' }}>
            <label style={{ fontSize: '0.85rem', color: 'var(--text-muted)', fontWeight: 500 }}>
              {filtroTipo === 'OFICIOS' ? 'Emissão (A partir de)' : 'Vencimento (A partir de)'}
            </label>
            <input 
              type="date" 
              value={filtroDataInicio} 
              onChange={(e) => setFiltroDataInicio(e.target.value)}
              style={inputStyle}
            />
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', flex: '1 1 200px' }}>
            <label style={{ fontSize: '0.85rem', color: 'var(--text-muted)', fontWeight: 500 }}>
              {filtroTipo === 'OFICIOS' ? 'Emissão (Até)' : 'Vencimento (Até)'}
            </label>
            <input 
              type="date" 
              value={filtroDataFim} 
              onChange={(e) => setFiltroDataFim(e.target.value)}
              style={inputStyle}
            />
          </div>
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '12px', marginTop: '16px', flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={handleExportExcel}
            style={{
              background: '#10b981', color: '#fff', border: 'none',
              padding: '12px 20px', borderRadius: '8px', fontWeight: 600,
              cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '8px'
            }}
          >
            <FileSpreadsheet size={20} /> Exportar Excel (.xlsx)
          </button>
          <button 
            onClick={handlePrint}
            style={{
              background: 'var(--primary)', color: '#fff', border: 'none', 
              padding: '12px 24px', borderRadius: '8px', fontWeight: 600, 
              cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '8px'
            }}
          >
            <Printer size={20}/> Imprimir Relatório
          </button>
        </div>
      </div>

      <div className="glass-card">
        <h2 className="print-hide" style={{ fontSize: '1.2rem', marginBottom: '16px' }}>
          Prévia dos Dados ({dadosFiltrados.length} encontrados)
        </h2>
        
        {dadosFiltrados.length === 0 ? (
          <p style={{ color: 'var(--text-muted)', textAlign: 'center', padding: '24px 0' }}>
            Nenhum registro encontrado com os filtros selecionados.
          </p>
        ) : (
          <div className="table-container">
            <table>
              <thead>
                {filtroTipo === 'OFICIOS' ? (
                  <tr>
                    <th>Número</th>
                    <th>Emissão</th>
                    <th>Setor</th>
                    <th>Destinatário</th>
                    <th>Descrição</th>
                    <th>Emissor</th>
                    <th>Status</th>
                  </tr>
                ) : (
                  <tr>
                    {filtroTipo === 'DOCUMENTOS' && <th>Tipo</th>}
                    <th>{filtroTipo === 'CONTRATOS' ? 'Empresa' : 'Título'}</th>
                    <th>Setor</th>
                    {filtroTipo === 'CONTRATOS' && <th>Valor</th>}
                    <th>{filtroTipo === 'ITTS' ? 'Revisão' : 'Vencimento'}</th>
                    <th>Status</th>
                  </tr>
                )}
              </thead>
              <tbody>
                {dadosFiltrados.map((item) => (
                  filtroTipo === 'OFICIOS' ? (
                    <tr key={item.id}>
                      <td style={{ fontWeight: 700, whiteSpace: 'nowrap' }}>{item.numeroFormatado}</td>
                      <td style={{ whiteSpace: 'nowrap' }}>{item.dataEmissao ? new Date(item.dataEmissao).toLocaleDateString('pt-BR', { timeZone: 'UTC' }) : '-'}</td>
                      <td>{item.setor?.nome || '-'}</td>
                      <td style={{ fontStyle: item.conteudoRestrito ? 'italic' : 'normal' }}>{item.destinatario}</td>
                      <td style={{ fontStyle: item.conteudoRestrito ? 'italic' : 'normal' }}>{item.descricao}</td>
                      <td>{item.criadoPor?.nome || '-'}</td>
                      <td>
                        <span className={`badge ${getStatusBadgeClass(item.status)}`}>
                          {item.status}
                        </span>
                      </td>
                    </tr>
                  ) : (
                    <tr key={item.id}>
                      {filtroTipo === 'DOCUMENTOS' && (
                        <td>
                          <span style={{ padding: '2px 6px', borderRadius: '4px', background: 'rgba(255,255,255,0.1)', fontSize: '0.8rem', fontWeight: 600 }}>
                            {item.tipo}
                          </span>
                        </td>
                      )}
                      <td style={{ fontWeight: 500 }}>{filtroTipo === 'CONTRATOS' ? item.empresa : item.titulo}</td>
                      <td>{item.setor?.nome}</td>
                      {filtroTipo === 'CONTRATOS' && <td>{item.valor ? `R$ ${item.valor}` : '-'}</td>}
                      <td>{item.data_vigencia_fim ? new Date(item.data_vigencia_fim).toLocaleDateString('pt-BR', { timeZone: 'UTC' }) : 'Indeterminado'}</td>
                      <td>
                        <span className={`badge ${getStatusBadgeClass(item.status)}`} style={item.status === 'EM_ANALISE' ? { background: 'rgba(59, 130, 246, 0.1)', color: '#3b82f6', border: '1px solid rgba(59, 130, 246, 0.2)' } : {}}>
                          {item.status === 'A_VENCER' ? 'A VENCER' : (item.status === 'EM_ANALISE' ? 'EM ANÁLISE' : (item.status === 'EM_ESCLARECIMENTO' ? 'EM ESCLARECIMENTO' : item.status))}
                        </span>
                      </td>
                    </tr>
                  )
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <style>{`
        @media print {
          .print-only {
            display: block !important;
          }
        }
      `}</style>
    </div>
  );
};

const inputStyle = {
  background: 'rgba(0,0,0,0.1)',
  border: '1px solid var(--panel-border)',
  color: 'var(--text-main)',
  padding: '10px 12px',
  borderRadius: '6px',
  outline: 'none',
  fontFamily: 'inherit'
};

export default Relatorios;
