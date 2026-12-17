import React, { useState, useEffect } from 'react';
import axios from 'axios';
import { Edit, Trash2, Plus, Users, Building, ShieldCheck, Lock, Hash } from 'lucide-react';
import ModalEditarSetor from '../components/ModalEditarSetor';
import { notify, confirmAction } from '../utils/notify';
import { ADMIN_MODULES, ALL_ADMIN_MODULE_IDS, ADMIN_MODULE_LABEL_MAP } from '../constants/modules';

const SetoresUsuarios = () => {
  const [activeTab, setActiveTab] = useState('setores');
  
  // States para Setores
  const [setores, setSetores] = useState([]);
  const [editingSetor, setEditingSetor] = useState(null);
  const [setorFormData, setSetorFormData] = useState({ nome: '' });
  
  // States para Usuários
  const [usuarios, setUsuarios] = useState([]);
  const [showUserForm, setShowUserForm] = useState(false);
  const [editingUser, setEditingUser] = useState(null);
  const [userFormData, setUserFormData] = useState({
    nome: '',
    email: '',
    perfil: 'GESTOR',
    setoresIds: [],
    modulos_permitidos: [...ALL_ADMIN_MODULE_IDS],
    podeAcessarOficios: false,
    podeGerarOficioAnonimizado: false,
    podeVerOficiosAnonimizados: false,
    senha: '',
    precisa_trocar_senha: true
  });

  useEffect(() => {
    fetchSetores();
    fetchUsuarios();
  }, []);

  const fetchSetores = async () => {
    try {
      const res = await axios.get('/api/setores');
      setSetores(res.data);
    } catch (err) { console.error(err); }
  };

  const fetchUsuarios = async () => {
    try {
      const res = await axios.get('/api/usuarios');
      setUsuarios(res.data);
    } catch (err) { console.error(err); }
  };

  // --- Funções de Setores ---
  const handleSaveSetor = async (e) => {
    e.preventDefault();
    if (!setorFormData.nome) return;
    try {
      await axios.post('/api/setores', setorFormData);
      setSetorFormData({ nome: '' });
      notify.success('Setor criado com sucesso!');
      fetchSetores();
    } catch (err) { notify.error('Erro ao criar setor.'); }
  };

  const handleEditSetor = (s) => {
    setEditingSetor(s);
  };

  const handleSaveEditModal = () => {
    fetchSetores();
  };

  const handleDeleteSetor = async (id) => {
    const ok = await confirmAction({ title: 'Excluir setor', message: 'Tem certeza que deseja excluir este setor?', confirmText: 'Excluir', danger: true });
    if (ok) {
      try {
        await axios.delete(`/api/setores/${id}`);
        notify.success('Setor excluído.');
        fetchSetores();
      } catch (err) { notify.error(err.response?.data?.error || 'Erro ao excluir. O setor pode ter contratos vinculados.'); }
    }
  };

  // --- Funções de Usuários ---
  const handleUserChange = (e) => {
    const { name, value } = e.target;
    setUserFormData(prev => {
      const next = { ...prev, [name]: value };
      if (name === 'perfil' && value === 'ADMIN' && (!Array.isArray(prev.modulos_permitidos) || prev.modulos_permitidos.length === 0)) {
        next.modulos_permitidos = [...ALL_ADMIN_MODULE_IDS];
      }
      return next;
    });
  };

  const handleSetorCheck = (id) => {
    setUserFormData(prev => {
      const ids = prev.setoresIds;
      if (ids.includes(id)) return { ...prev, setoresIds: ids.filter(i => i !== id) };
      return { ...prev, setoresIds: [...ids, id] };
    });
  };

  const handleModuloCheck = (moduleId) => {
    setUserFormData(prev => {
      const current = Array.isArray(prev.modulos_permitidos) ? prev.modulos_permitidos : [];
      const nextMods = current.includes(moduleId)
        ? current.filter(m => m !== moduleId)
        : [...current, moduleId];
      const nextState = { ...prev, modulos_permitidos: nextMods };
      if (moduleId === 'oficios' && !nextMods.includes('oficios')) {
        nextState.podeGerarOficioAnonimizado = false;
        nextState.podeVerOficiosAnonimizados = false;
      }
      return nextState;
    });
  };

  const handleToggleOficiosAccess = (enabled) => {
    setUserFormData(prev => {
      if (prev.perfil === 'ADMIN') {
        const current = Array.isArray(prev.modulos_permitidos) ? prev.modulos_permitidos : [];
        const nextMods = enabled
          ? (current.includes('oficios') ? current : [...current, 'oficios'])
          : current.filter(m => m !== 'oficios');
        return {
          ...prev,
          modulos_permitidos: nextMods,
          podeAcessarOficios: enabled,
          ...(enabled ? {} : { podeGerarOficioAnonimizado: false, podeVerOficiosAnonimizados: false })
        };
      }
      return {
        ...prev,
        podeAcessarOficios: enabled,
        ...(enabled ? {} : { podeGerarOficioAnonimizado: false, podeVerOficiosAnonimizados: false })
      };
    });
  };

  const handleSelectAllModulos = () => {
    setUserFormData(prev => ({ ...prev, modulos_permitidos: [...ALL_ADMIN_MODULE_IDS], podeAcessarOficios: true }));
  };

  const handleClearAllModulos = () => {
    setUserFormData(prev => ({
      ...prev,
      modulos_permitidos: [],
      podeAcessarOficios: false,
      podeGerarOficioAnonimizado: false,
      podeVerOficiosAnonimizados: false
    }));
  };

  const handleSaveUser = async (e) => {
    e.preventDefault();
    if (!editingUser && (!userFormData.senha || userFormData.senha.length < 6)) {
      notify.warning('Informe uma senha com pelo menos 6 caracteres para o novo usuário.');
      return;
    }
    if (userFormData.perfil === 'ADMIN' && (!Array.isArray(userFormData.modulos_permitidos) || userFormData.modulos_permitidos.length === 0)) {
      notify.warning('Selecione pelo menos um módulo para o usuário Administrador.');
      return;
    }
    const adminHasOficios = userFormData.perfil === 'ADMIN'
      && Array.isArray(userFormData.modulos_permitidos)
      && userFormData.modulos_permitidos.includes('oficios');
    const oficiosEnabled = userFormData.perfil === 'ADMIN'
      ? adminHasOficios
      : (userFormData.perfil === 'GESTOR' ? Boolean(userFormData.podeAcessarOficios) : false);

    const payload = {
      ...userFormData,
      modulos_permitidos: userFormData.perfil === 'ADMIN' ? userFormData.modulos_permitidos : null,
      podeAcessarOficios: oficiosEnabled,
      podeGerarOficioAnonimizado: oficiosEnabled ? Boolean(userFormData.podeGerarOficioAnonimizado) : false,
      podeVerOficiosAnonimizados: oficiosEnabled ? Boolean(userFormData.podeVerOficiosAnonimizados) : false
    };
    try {
      if (editingUser) {
        await axios.put(`/api/usuarios/${editingUser.id}`, payload);
        notify.success('Usuário atualizado com sucesso!');
        window.dispatchEvent(new Event('user-profile-updated'));
      } else {
        await axios.post('/api/usuarios', payload);
        notify.success('Usuário criado com sucesso!');
      }
      setShowUserForm(false);
      setEditingUser(null);
      setUserFormData({
        nome: '',
        email: '',
        perfil: 'GESTOR',
        setoresIds: [],
        modulos_permitidos: [...ALL_ADMIN_MODULE_IDS],
        podeAcessarOficios: false,
        podeGerarOficioAnonimizado: false,
        podeVerOficiosAnonimizados: false,
        senha: '',
        precisa_trocar_senha: true
      });
      fetchUsuarios();
    } catch (err) {
      notify.error(err.response?.data?.error || 'Erro ao salvar usuário.');
    }
  };

  const handleEditUser = (user) => {
    setEditingUser(user);
    const adminMods = user.perfil === 'ADMIN' && Array.isArray(user.modulos_permitidos)
      ? [...user.modulos_permitidos]
      : [...ALL_ADMIN_MODULE_IDS];
    setUserFormData({
      nome: user.nome,
      email: user.email,
      perfil: user.perfil,
      setoresIds: user.setores.map(s => s.id),
      modulos_permitidos: adminMods,
      podeAcessarOficios: user.perfil === 'ADMIN'
        ? adminMods.includes('oficios')
        : Boolean(user.podeAcessarOficios),
      podeGerarOficioAnonimizado: Boolean(user.podeGerarOficioAnonimizado),
      podeVerOficiosAnonimizados: Boolean(user.podeVerOficiosAnonimizados),
      senha: '',
      precisa_trocar_senha: Boolean(user.precisa_trocar_senha)
    });
    setShowUserForm(true);
  };

  const handleDeleteUser = async (id) => {
    const ok = await confirmAction({ title: 'Excluir usuário', message: 'Tem certeza que deseja excluir este usuário?', confirmText: 'Excluir', danger: true });
    if (ok) {
      try {
        await axios.delete(`/api/usuarios/${id}`);
        notify.success('Usuário excluído.');
        fetchUsuarios();
      } catch (err) { notify.error(err.response?.data?.error || 'Erro ao excluir usuário.'); }
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
      <header>
        <h1 style={{ fontSize: '1.8rem', fontWeight: 600 }}>Setores & Usuários</h1>
        <p style={{ color: 'var(--text-muted)', marginTop: '8px' }}>
          Gerencie a estrutura da organização e os acessos (os destinatários de e-mail de cobrança são definidos diretamente em cada Contrato, ITT ou CND).
        </p>
      </header>

      <div style={{ display: 'flex', gap: '16px', borderBottom: '1px solid var(--panel-border)' }}>
        <button 
          style={{ ...tabStyle, borderBottom: activeTab === 'setores' ? '2px solid var(--primary)' : 'none', color: activeTab === 'setores' ? 'var(--primary)' : 'var(--text-muted)' }}
          onClick={() => setActiveTab('setores')}
        >
          <Building size={18} /> Setores
        </button>
        <button 
          style={{ ...tabStyle, borderBottom: activeTab === 'usuarios' ? '2px solid var(--primary)' : 'none', color: activeTab === 'usuarios' ? 'var(--primary)' : 'var(--text-muted)' }}
          onClick={() => setActiveTab('usuarios')}
        >
          <Users size={18} /> Usuários
        </button>
      </div>

      {activeTab === 'setores' && (
        <section className="glass-card" style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
          <form onSubmit={handleSaveSetor} style={{ display: 'flex', gap: '12px', alignItems: 'center' }}>
            <input 
              type="text" 
              placeholder="Nome do Novo Setor" 
              value={setorFormData.nome}
              onChange={e => setSetorFormData({...setorFormData, nome: e.target.value})}
              style={{ ...inputStyle, flex: 1 }}
              required
            />
            <button type="submit" style={btnStyle}>
              <Plus size={18} /> Adicionar
            </button>
          </form>

          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr style={{ borderBottom: '1px solid var(--panel-border)', textAlign: 'left' }}>
                <th style={{ padding: '12px' }}>Setor</th>
                <th style={{ padding: '12px', textAlign: 'right' }}>Ações</th>
              </tr>
            </thead>
            <tbody>
              {setores.map(s => (
                <tr key={s.id} style={{ borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
                  <td style={{ padding: '12px' }}>{s.nome}</td>
                  <td style={{ padding: '12px', textAlign: 'right', display: 'flex', justifyContent: 'flex-end', gap: '12px' }}>
                    <button onClick={() => handleEditSetor(s)} style={{ background: 'transparent', border: 'none', color: 'var(--primary)', cursor: 'pointer' }}>
                      <Edit size={18} />
                    </button>
                    <button onClick={() => handleDeleteSetor(s.id)} style={{ background: 'transparent', border: 'none', color: 'var(--danger)', cursor: 'pointer' }}>
                      <Trash2 size={18} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      {activeTab === 'usuarios' && (
        <section className="glass-card" style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
          {!showUserForm && (
            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <button onClick={() => {
                setEditingUser(null);
                setUserFormData({
                  nome: '',
                  email: '',
                  perfil: 'GESTOR',
                  setoresIds: [],
                  modulos_permitidos: [...ALL_ADMIN_MODULE_IDS],
                  podeAcessarOficios: false,
                  podeGerarOficioAnonimizado: false,
                  podeVerOficiosAnonimizados: false,
                  senha: '',
                  precisa_trocar_senha: true
                });
                setShowUserForm(true);
              }} style={btnStyle}>
                <Plus size={18} /> Novo Usuário
              </button>
            </div>
          )}

          {showUserForm && (
            <form onSubmit={handleSaveUser} style={{ background: 'rgba(0,0,0,0.1)', padding: '24px', borderRadius: '12px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <h3>{editingUser ? 'Editar Usuário' : 'Novo Usuário'}</h3>
              
              <div className="grid-2-col">
                <input type="text" name="nome" placeholder="Nome Completo" value={userFormData.nome} onChange={handleUserChange} style={inputStyle} required />
                <input type="email" name="email" placeholder="E-mail" value={userFormData.email} onChange={handleUserChange} style={inputStyle} required />
                <input 
                  type="password" 
                  name="senha" 
                  placeholder={editingUser ? "Nova Senha (deixe em branco para manter)" : "Senha de Acesso"} 
                  value={userFormData.senha} 
                  onChange={handleUserChange} 
                  style={inputStyle} 
                  required={!editingUser} 
                />
                <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.88rem', color: 'var(--text-main)', cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={Boolean(userFormData.precisa_trocar_senha)}
                    onChange={(e) => setUserFormData(prev => ({ ...prev, precisa_trocar_senha: e.target.checked }))}
                    style={{ width: '16px', height: '16px' }}
                  />
                  Exigir troca de senha no próximo login
                </label>
              </div>
              
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                <label>Perfil</label>
                <select name="perfil" value={userFormData.perfil} onChange={handleUserChange} style={inputStyle}>
                  <option value="GESTOR">Gestor de Setor</option>
                  <option value="ADMIN">Administrador (Acesso Total ou por Módulos)</option>
                  <option value="LEITURA">Somente Leitura (Global)</option>
                </select>
              </div>

              {userFormData.perfil === 'ADMIN' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', marginTop: '8px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                      <ShieldCheck size={18} style={{ color: 'var(--primary)' }} />
                      <label style={{ fontWeight: 600 }}>Módulos Permitidos (Administrador)</label>
                      <span
                        className="badge"
                        style={{
                          background: (userFormData.modulos_permitidos || []).length === ALL_ADMIN_MODULE_IDS.length
                            ? 'rgba(16,185,129,0.2)'
                            : 'rgba(79,70,229,0.2)',
                          fontSize: '0.78rem'
                        }}
                      >
                        {(userFormData.modulos_permitidos || []).length === ALL_ADMIN_MODULE_IDS.length
                          ? `Acesso Total (${ALL_ADMIN_MODULE_IDS.length}/${ALL_ADMIN_MODULE_IDS.length})`
                          : `Personalizado (${(userFormData.modulos_permitidos || []).length}/${ALL_ADMIN_MODULE_IDS.length})`}
                      </span>
                    </div>
                    <div style={{ display: 'flex', gap: '8px' }}>
                      <button
                        type="button"
                        onClick={handleSelectAllModulos}
                        style={{
                          background: 'rgba(79,70,229,0.15)',
                          color: 'var(--primary)',
                          border: '1px solid var(--panel-border)',
                          padding: '5px 10px',
                          borderRadius: '6px',
                          fontSize: '0.8rem',
                          fontWeight: 600,
                          cursor: 'pointer'
                        }}
                      >
                        Selecionar todos
                      </button>
                      <button
                        type="button"
                        onClick={handleClearAllModulos}
                        style={{
                          background: 'transparent',
                          color: 'var(--text-muted)',
                          border: '1px solid var(--panel-border)',
                          padding: '5px 10px',
                          borderRadius: '6px',
                          fontSize: '0.8rem',
                          fontWeight: 600,
                          cursor: 'pointer'
                        }}
                      >
                        Desmarcar todos
                      </button>
                    </div>
                  </div>
                  <div style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fill, minmax(230px, 1fr))',
                    gap: '10px',
                    padding: '14px',
                    background: 'rgba(0,0,0,0.2)',
                    borderRadius: '8px',
                    border: '1px solid var(--panel-border)'
                  }}>
                    {ADMIN_MODULES.map(mod => {
                      const checked = (userFormData.modulos_permitidos || []).includes(mod.id);
                      return (
                        <label
                          key={mod.id}
                          style={{
                            display: 'flex',
                            alignItems: 'flex-start',
                            gap: '8px',
                            padding: '10px',
                            borderRadius: '8px',
                            cursor: 'pointer',
                            border: checked ? '1px solid var(--primary)' : '1px solid var(--panel-border)',
                            background: checked ? 'rgba(79,70,229,0.12)' : 'rgba(0,0,0,0.12)',
                            transition: 'all 0.15s ease'
                          }}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => handleModuloCheck(mod.id)}
                            style={{ marginTop: '3px', width: '16px', height: '16px', flexShrink: 0 }}
                          />
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                            <span style={{ fontWeight: 600, fontSize: '0.9rem', color: 'var(--text-main)' }}>{mod.label}</span>
                            <span style={{ fontSize: '0.76rem', color: 'var(--text-muted)', lineHeight: 1.3 }}>{mod.description}</span>
                          </div>
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}

              {userFormData.perfil === 'GESTOR' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginTop: '12px' }}>
                  <label>Setores Vinculados (Apenas permissão de visualização no sistema)</label>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '12px', padding: '12px', background: 'rgba(0,0,0,0.2)', borderRadius: '8px' }}>
                    {setores.map(s => (
                      <label key={s.id} style={{ display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer' }}>
                        <input 
                          type="checkbox" 
                          checked={userFormData.setoresIds.includes(s.id)}
                          onChange={() => handleSetorCheck(s.id)}
                        /> {s.nome}
                      </label>
                    ))}
                  </div>
                </div>
              )}

              {(userFormData.perfil === 'ADMIN' || userFormData.perfil === 'GESTOR') && (() => {
                const oficiosLiberado = userFormData.perfil === 'ADMIN'
                  ? (userFormData.modulos_permitidos || []).includes('oficios')
                  : Boolean(userFormData.podeAcessarOficios);

                return (
                  <div style={{
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '10px',
                    marginTop: '8px',
                    padding: '14px',
                    background: 'rgba(0,0,0,0.16)',
                    borderRadius: '8px',
                    border: oficiosLiberado ? '1px solid var(--primary)' : '1px solid var(--panel-border)'
                  }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontWeight: 600 }}>
                        <Hash size={16} style={{ color: 'var(--primary)' }} />
                        <span>Módulo de Ofícios — Acesso e Anonimização</span>
                      </div>
                      <span
                        className="badge"
                        style={{
                          background: oficiosLiberado ? 'rgba(16,185,129,0.2)' : 'rgba(148,163,184,0.18)',
                          color: oficiosLiberado ? 'var(--success)' : 'var(--text-muted)',
                          fontSize: '0.75rem'
                        }}
                      >
                        {oficiosLiberado ? 'Módulo Liberado' : 'Módulo Bloqueado'}
                      </span>
                    </div>

                    <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.9rem', fontWeight: 600, cursor: 'pointer' }}>
                      <input
                        type="checkbox"
                        checked={oficiosLiberado}
                        onChange={(e) => handleToggleOficiosAccess(e.target.checked)}
                        style={{ width: '16px', height: '16px' }}
                      />
                      Liberar acesso ao módulo de Ofícios para este usuário
                    </label>

                    <div style={{
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '8px',
                      paddingLeft: '24px',
                      opacity: oficiosLiberado ? 1 : 0.45
                    }}>
                      <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.86rem', cursor: oficiosLiberado ? 'pointer' : 'not-allowed' }}>
                        <input
                          type="checkbox"
                          disabled={!oficiosLiberado}
                          checked={oficiosLiberado && Boolean(userFormData.podeGerarOficioAnonimizado)}
                          onChange={(e) => setUserFormData(prev => ({ ...prev, podeGerarOficioAnonimizado: e.target.checked }))}
                          style={{ width: '15px', height: '15px' }}
                        />
                        <Lock size={13} style={{ color: 'var(--primary)' }} />
                        Pode gerar ofícios anonimizados (sigilosos)
                      </label>
                      <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.86rem', cursor: oficiosLiberado ? 'pointer' : 'not-allowed' }}>
                        <input
                          type="checkbox"
                          disabled={!oficiosLiberado}
                          checked={oficiosLiberado && Boolean(userFormData.podeVerOficiosAnonimizados)}
                          onChange={(e) => setUserFormData(prev => ({ ...prev, podeVerOficiosAnonimizados: e.target.checked }))}
                          style={{ width: '15px', height: '15px' }}
                        />
                        <Lock size={13} style={{ color: 'var(--warning)' }} />
                        Pode visualizar conteúdo de ofícios anonimizados de terceiros
                      </label>
                    </div>
                  </div>
                );
              })()}

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '12px', marginTop: '16px' }}>
                <button type="button" onClick={() => setShowUserForm(false)} style={{ ...btnStyle, background: 'transparent', border: '1px solid var(--panel-border)' }}>Cancelar</button>
                <button type="submit" style={btnStyle}>Salvar</button>
              </div>
            </form>
          )}

          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr style={{ borderBottom: '1px solid var(--panel-border)', textAlign: 'left' }}>
                <th style={{ padding: '12px' }}>Nome</th>
                <th style={{ padding: '12px' }}>E-mail</th>
                <th style={{ padding: '12px' }}>Perfil</th>
                <th style={{ padding: '12px' }}>Setores / Módulos (Acesso)</th>
                <th style={{ padding: '12px', textAlign: 'right' }}>Ações</th>
              </tr>
            </thead>
            <tbody>
              {usuarios.map(u => (
                <tr key={u.id} style={{ borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
                  <td style={{ padding: '12px' }}>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                      <span>{u.nome}</span>
                      {(u.podeGerarOficioAnonimizado || u.podeVerOficiosAnonimizados) && (
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px' }}>
                          {u.podeGerarOficioAnonimizado && (
                            <span
                              className="badge"
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '4px',
                                background: 'rgba(124,58,237,0.14)',
                                color: '#7c3aed',
                                fontSize: '0.7rem',
                                padding: '2px 6px'
                              }}
                              title="Pode gerar ofícios anonimizados (sigilosos)"
                            >
                              <Lock size={10} /> Ofício Sigiloso
                            </span>
                          )}
                          {u.podeVerOficiosAnonimizados && (
                            <span
                              className="badge"
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '4px',
                                background: 'rgba(245,158,11,0.16)',
                                color: '#d97706',
                                fontSize: '0.7rem',
                                padding: '2px 6px'
                              }}
                              title="Pode visualizar ofícios anonimizados de terceiros"
                            >
                              <Lock size={10} /> Ver Sigilosos
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  </td>
                  <td style={{ padding: '12px', color: 'var(--text-muted)' }}>{u.email}</td>
                  <td style={{ padding: '12px' }}>
                    <span className="badge" style={{ background: u.perfil === 'ADMIN' ? 'rgba(79,70,229,0.2)' : 'rgba(16,185,129,0.2)' }}>
                      {u.perfil}
                    </span>
                  </td>
                  <td style={{ padding: '12px', fontSize: '0.85rem' }}>
                    {u.perfil === 'ADMIN' ? (
                      Array.isArray(u.modulos_permitidos) ? (
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px', alignItems: 'center' }}>
                          {u.modulos_permitidos.map(modId => (
                            <span
                              key={modId}
                              className="badge"
                              style={{ background: 'rgba(79,70,229,0.16)', fontSize: '0.74rem', padding: '2px 7px' }}
                            >
                              {ADMIN_MODULE_LABEL_MAP[modId] || modId}
                            </span>
                          ))}
                        </div>
                      ) : (
                        'Todos os módulos'
                      )
                    ) : u.perfil === 'LEITURA' ? (
                      'Todos os setores'
                    ) : (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                        <span>{u.setores.map(s => s.nome).join(', ') || 'Nenhum setor'}</span>
                        <div>
                          <span
                            className="badge"
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '4px',
                              fontSize: '0.7rem',
                              padding: '2px 7px',
                              background: u.podeAcessarOficios ? 'rgba(16,185,129,0.16)' : 'rgba(148,163,184,0.14)',
                              color: u.podeAcessarOficios ? 'var(--success)' : 'var(--text-muted)'
                            }}
                          >
                            <Hash size={10} /> {u.podeAcessarOficios ? 'Ofícios: Liberado' : 'Ofícios: Bloqueado'}
                          </span>
                        </div>
                      </div>
                    )}
                  </td>
                  <td style={{ padding: '12px', textAlign: 'right', display: 'flex', justifyContent: 'flex-end', gap: '12px' }}>
                    <button onClick={() => handleEditUser(u)} style={{ background: 'transparent', border: 'none', color: 'var(--text-main)', cursor: 'pointer' }}>
                      <Edit size={18} />
                    </button>
                    <button onClick={() => handleDeleteUser(u.id)} style={{ background: 'transparent', border: 'none', color: 'var(--danger)', cursor: 'pointer' }}>
                      <Trash2 size={18} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      {editingSetor && (
        <ModalEditarSetor 
          setor={editingSetor} 
          onClose={() => setEditingSetor(null)} 
          onSave={handleSaveEditModal} 
        />
      )}
    </div>
  );
};

const tabStyle = {
  background: 'transparent',
  border: 'none',
  padding: '12px 24px',
  cursor: 'pointer',
  fontWeight: 600,
  fontSize: '1rem',
  display: 'flex',
  alignItems: 'center',
  gap: '8px',
  transition: 'all 0.2s'
};

const inputStyle = {
  background: 'rgba(0,0,0,0.2)',
  border: '1px solid var(--panel-border)',
  color: 'var(--text-main)',
  padding: '12px',
  borderRadius: '8px',
  outline: 'none',
  fontFamily: 'inherit'
};

const btnStyle = {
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

export default SetoresUsuarios;
