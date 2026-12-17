import React from 'react';
import { LayoutDashboard, FileText, Users, Settings, LogOut, Grid, Moon, Sun, Printer, MessageSquareWarning, FileCheck2, Info, Calendar, KeyRound, Hash } from 'lucide-react';
import { hasModuleAccess } from '../constants/modules';

const Sidebar = ({ activeTab, setActiveTab, userRole, allowedModules = null, onLogout, onOpenChangePassword, theme, setTheme, pendingClarificationsCount = 0, awaitingApprovalCount = 0, pendingRevisoesCount = 0 }) => {
  const toggleTheme = () => {
    setTheme(theme === 'theme-light' ? 'theme-dark' : 'theme-light');
  };

  const canAccess = (moduleId) => hasModuleAccess({ perfil: userRole, modulos_permitidos: allowedModules }, moduleId);

  return (
    <aside className="sidebar">
      <div className="sidebar-title" style={{ justifyContent: 'center' }}>
        <img src="/logo.png" alt="Logo Instituição" style={{ maxHeight: '80px', maxWidth: '100%', objectFit: 'contain' }} 
             onError={(e) => { e.target.style.display = 'none'; e.target.nextSibling.style.display = 'flex'; }} />
        <div style={{ display: 'none', alignItems: 'center', gap: '8px' }}>
          <Grid size={24} />
          Sistema de Gestão de Contratos e Instruções Técnicas de Trabalho (ITT)
        </div>
      </div>
      
      <nav style={{ display: 'flex', flexDirection: 'column', gap: '8px', flex: 1 }}>
        {canAccess('dashboard') && (
          <div 
            className={`nav-item ${activeTab === 'dashboard' ? 'active' : ''}`}
            onClick={() => setActiveTab('dashboard')}
          >
            <LayoutDashboard size={20} />
            <span>Dashboard</span>
          </div>
        )}

        {canAccess('calendario') && (
          <div 
            className={`nav-item ${activeTab === 'calendario' ? 'active' : ''}`}
            onClick={() => setActiveTab('calendario')}
          >
            <Calendar size={20} />
            <span>Calendário</span>
          </div>
        )}
        
        {canAccess('contratos') && (
          <div 
            className={`nav-item ${activeTab === 'contratos' ? 'active' : ''}`}
            onClick={() => setActiveTab('contratos')}
          >
            <FileText size={20} />
            <span>Contratos</span>
          </div>
        )}

        {canAccess('revisao_contratual') && (
          <div 
            className={`nav-item ${activeTab === 'revisao_contratual' ? 'active' : ''}`}
            onClick={() => setActiveTab('revisao_contratual')}
            style={{ justifyContent: 'space-between' }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
              <FileCheck2 size={20} />
              <span>Elaboração e Revisão Contratual</span>
            </div>
            {userRole === 'GESTOR' && pendingRevisoesCount > 0 && (
              <span style={{
                background: '#4f46e5',
                color: '#fff',
                fontSize: '0.72rem',
                fontWeight: 700,
                padding: '2px 7px',
                borderRadius: '999px'
              }} title="Processos de Elaboração e Revisão Contratual aguardando parecer do seu setor">
                {pendingRevisoesCount}
              </span>
            )}
          </div>
        )}

        {canAccess('itts') && (
          <div 
            className={`nav-item ${activeTab === 'itts' ? 'active' : ''}`}
            onClick={() => setActiveTab('itts')}
          >
            <FileText size={20} />
            <span>Instruções (ITT)</span>
          </div>
        )}

        {canAccess('documentos') && (
          <div 
            className={`nav-item ${activeTab === 'documentos' ? 'active' : ''}`}
            onClick={() => setActiveTab('documentos')}
          >
            <FileText size={20} />
            <span>CNDs & Documentos</span>
          </div>
        )}

        {canAccess('oficios') && (
          <div 
            className={`nav-item ${activeTab === 'oficios' ? 'active' : ''}`}
            onClick={() => setActiveTab('oficios')}
          >
            <Hash size={20} />
            <span>Ofícios</span>
          </div>
        )}

        {canAccess('relatorios') && (
          <div 
            className={`nav-item ${activeTab === 'relatorios' ? 'active' : ''}`}
            onClick={() => setActiveTab('relatorios')}
          >
            <Printer size={20} />
            <span>Relatórios</span>
          </div>
        )}

        {canAccess('esclarecimentos') && (
          <div 
            className={`nav-item ${activeTab === 'esclarecimentos' ? 'active' : ''}`}
            onClick={() => setActiveTab('esclarecimentos')}
            style={{ justifyContent: 'space-between' }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
              <MessageSquareWarning size={20} />
              <span>Esclarecimentos</span>
            </div>
            {userRole === 'GESTOR' && pendingClarificationsCount > 0 && (
              <span style={{
                background: '#7c3aed',
                color: '#fff',
                fontSize: '0.72rem',
                fontWeight: 700,
                padding: '2px 7px',
                borderRadius: '999px'
              }} title="Esclarecimentos pendentes para responder">
                {pendingClarificationsCount}
              </span>
            )}
            {userRole === 'ADMIN' && awaitingApprovalCount > 0 && (
              <span style={{
                background: '#2563eb',
                color: '#fff',
                fontSize: '0.72rem',
                fontWeight: 700,
                padding: '2px 7px',
                borderRadius: '999px'
              }} title="Esclarecimentos aguardando sua aprovação">
                {awaitingApprovalCount}
              </span>
            )}
          </div>
        )}

        {canAccess('setores') && (
          <div 
            className={`nav-item ${activeTab === 'setores' ? 'active' : ''}`}
            onClick={() => setActiveTab('setores')}
          >
            <Users size={20} />
            <span>Setores & Usuários</span>
          </div>
        )}

        {canAccess('configuracoes') && (
          <div 
            className={`nav-item ${activeTab === 'configuracoes' ? 'active' : ''}`}
            onClick={() => setActiveTab('configuracoes')}
          >
            <Settings size={20} />
            <span>Configurações</span>
          </div>
        )}

        {canAccess('sobre_sistema') && (
          <div 
            className={`nav-item ${activeTab === 'sobre_sistema' ? 'active' : ''}`}
            onClick={() => setActiveTab('sobre_sistema')}
          >
            <Info size={20} />
            <span>Sobre o Sistema</span>
          </div>
        )}
      </nav>

      <div style={{ padding: '24px', borderTop: '1px solid var(--panel-border)', marginTop: 'auto' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginBottom: '16px' }}>
          <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>Perfil Atual</div>
          <div style={{ 
            background: 'rgba(0,0,0,0.2)', 
            padding: '8px 12px', 
            borderRadius: '6px', 
            fontSize: '0.9rem',
            fontWeight: 600,
            color: 'var(--primary)',
            textAlign: 'center'
          }}>
            {userRole}
          </div>
        </div>

        {onOpenChangePassword && (
          <button 
            onClick={onOpenChangePassword}
            style={{
              display: 'flex', alignItems: 'center', gap: '12px', width: '100%',
              padding: '10px 12px', borderRadius: '8px', border: '1px solid var(--panel-border)',
              background: 'rgba(0,0,0,0.08)', color: 'var(--text-main)', cursor: 'pointer',
              fontSize: '0.92rem', fontWeight: 500, transition: 'all 0.2s ease', justifyContent: 'center',
              marginBottom: '10px'
            }}
          >
            <KeyRound size={17} />
            <span>Alterar Senha</span>
          </button>
        )}

        <button 
          onClick={toggleTheme}
          style={{
            display: 'flex', alignItems: 'center', gap: '12px', width: '100%',
            padding: '10px 12px', borderRadius: '8px', border: '1px solid var(--panel-border)',
            background: 'rgba(0,0,0,0.1)', color: 'var(--text-main)', cursor: 'pointer',
            fontSize: '0.95rem', fontWeight: 500, transition: 'all 0.2s ease', justifyContent: 'center',
            marginBottom: '12px'
          }}
        >
          {theme === 'theme-light' ? <Moon size={18} /> : <Sun size={18} />}
          <span>{theme === 'theme-light' ? 'Tema Escuro' : 'Tema Claro'}</span>
        </button>

        <button 
          onClick={onLogout}
          style={{
            display: 'flex', alignItems: 'center', gap: '12px', width: '100%',
            padding: '10px 12px', borderRadius: '8px', border: '1px solid rgba(239, 68, 68, 0.2)',
            background: 'rgba(239, 68, 68, 0.1)', color: 'var(--danger)', cursor: 'pointer',
            fontSize: '0.95rem', fontWeight: 500, transition: 'all 0.2s ease', justifyContent: 'center'
          }}
        >
          <LogOut size={18} />
          <span>Sair</span>
        </button>
      </div>
    </aside>
  );
};

export default Sidebar;
