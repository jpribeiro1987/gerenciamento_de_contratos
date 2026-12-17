import React, { useState, useEffect, Suspense, lazy } from 'react';
import axios from 'axios';
import Sidebar from './components/Sidebar';
import Login from './pages/Login';
import PopupEsclarecimentosGestor from './components/PopupEsclarecimentosGestor';
import ModalResponderEsclarecimento from './components/ModalResponderEsclarecimento';
import ModalHistoricoEsclarecimentos from './components/ModalHistoricoEsclarecimentos';
import ModalAvaliarEsclarecimento from './components/ModalAvaliarEsclarecimento';
import ModalDetalheRevisaoContratual from './components/ModalDetalheRevisaoContratual';
import ModalAlterarSenha from './components/ModalAlterarSenha';
import { hasModuleAccess, getFirstAllowedTab } from './constants/modules';
import './index.css';

// Code-splitting sob demanda para reduzir o bundle inicial
const Dashboard = lazy(() => import('./pages/Dashboard'));
const Calendario = lazy(() => import('./pages/Calendario'));
const Contratos = lazy(() => import('./pages/Contratos'));
const RevisaoContratual = lazy(() => import('./pages/RevisaoContratual'));
const Itts = lazy(() => import('./pages/Itts'));
const Documentos = lazy(() => import('./pages/Documentos'));
const Oficios = lazy(() => import('./pages/Oficios'));
const SetoresUsuarios = lazy(() => import('./pages/SetoresUsuarios'));
const Configuracoes = lazy(() => import('./pages/Configuracoes'));
const Relatorios = lazy(() => import('./pages/Relatorios'));
const RelatorioEsclarecimentos = lazy(() => import('./pages/RelatorioEsclarecimentos'));
const SobreSistema = lazy(() => import('./pages/SobreSistema'));

// Garante envio automático do token JWT em todas as chamadas axios
axios.interceptors.request.use((config) => {
  const token = localStorage.getItem('token');
  if (token) {
    config.headers = config.headers || {};
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

function App() {
  const [activeTab, setActiveTab] = useState('dashboard');
  const [user, setUser] = useState(null);
  const [checkingSession, setCheckingSession] = useState(true);
  const [theme, setTheme] = useState(localStorage.getItem('theme') || 'theme-light');
  const [pendingClarificationsCount, setPendingClarificationsCount] = useState(0);
  const [awaitingApprovalCount, setAwaitingApprovalCount] = useState(0);
  const [pendingRevisoesCount, setPendingRevisoesCount] = useState(0);
  const [deepLinkEsclarecimento, setDeepLinkEsclarecimento] = useState(null);
  const [deepLinkAvaliar, setDeepLinkAvaliar] = useState(null);
  const [deepLinkHistorico, setDeepLinkHistorico] = useState(null);
  const [deepLinkRevisao, setDeepLinkRevisao] = useState(null);
  const [showChangePassword, setShowChangePassword] = useState(false);

  useEffect(() => {
    localStorage.setItem('theme', theme);
  }, [theme]);

  useEffect(() => {
    // Revalida sessão no backend via /api/auth/me em vez de confiar cegamente no localStorage
    const token = localStorage.getItem('token');
    if (!token) {
      localStorage.removeItem('user');
      setCheckingSession(false);
      return;
    }

    axios.get('/api/auth/me')
      .then((res) => {
        if (res.data?.user) {
          setUser(res.data.user);
          localStorage.setItem('user', JSON.stringify(res.data.user));
        } else {
          localStorage.removeItem('token');
          localStorage.removeItem('user');
          setUser(null);
        }
      })
      .catch(() => {
        localStorage.removeItem('token');
        localStorage.removeItem('user');
        setUser(null);
      })
      .finally(() => {
        setCheckingSession(false);
      });

    const respInterceptor = axios.interceptors.response.use(
      (response) => response,
      (error) => {
        if (error?.response?.status === 401 && !error.config?.url?.includes('/api/auth/login')) {
          localStorage.removeItem('token');
          localStorage.removeItem('user');
          setUser(null);
        }
        return Promise.reject(error);
      }
    );

    const handleRefreshProfile = () => {
      axios.get('/api/auth/me')
        .then((res) => {
          if (res.data?.user) {
            setUser(res.data.user);
            localStorage.setItem('user', JSON.stringify(res.data.user));
          }
        })
        .catch(() => {});
    };
    window.addEventListener('user-profile-updated', handleRefreshProfile);

    return () => {
      axios.interceptors.response.eject(respInterceptor);
      window.removeEventListener('user-profile-updated', handleRefreshProfile);
    };
  }, []);

  const handleLoginSuccess = (userData) => {
    setUser(userData);
    setActiveTab(getFirstAllowedTab(userData));
  };

  // Garante que a aba ativa seja sempre um módulo permitido para o usuário atual
  useEffect(() => {
    if (!user) return;
    if (!hasModuleAccess(user, activeTab)) {
      setActiveTab(getFirstAllowedTab(user));
    }
  }, [user, activeTab]);

  // Atualiza contador de esclarecimentos aguardando aprovação para o Admin
  useEffect(() => {
    if (!user || user.perfil !== 'ADMIN' || !hasModuleAccess(user, 'esclarecimentos')) {
      setAwaitingApprovalCount(0);
      return;
    }
    const fetchAwaiting = async () => {
      try {
        const res = await axios.get('/api/esclarecimentos/aguardando-aprovacao');
        setAwaitingApprovalCount(Array.isArray(res.data) ? res.data.length : 0);
      } catch {
        // ignore
      }
    };
    fetchAwaiting();
    const timer = setInterval(fetchAwaiting, 30000);
    window.addEventListener('esclarecimentos-updated', fetchAwaiting);
    return () => {
      clearInterval(timer);
      window.removeEventListener('esclarecimentos-updated', fetchAwaiting);
    };
  }, [user]);

  // Abre automaticamente um esclarecimento ou revisão contratual via link direto do e-mail
  useEffect(() => {
    if (!user) return;
    const params = new URLSearchParams(window.location.search);
    const escId = params.get('esclarecimentoId');
    const revId = params.get('revisaoId');
    const revEtapa = params.get('etapa');

    if (revId) {
      if (hasModuleAccess(user, 'revisao_contratual')) {
        setDeepLinkRevisao({ id: parseInt(revId, 10), tab: revEtapa || null });
      }
      params.delete('revisaoId');
      params.delete('etapa');
      const cleanUrl = window.location.pathname + (params.toString() ? `?${params.toString()}` : '');
      window.history.replaceState({}, '', cleanUrl);
      return;
    }

    if (!escId) return;

    if (!hasModuleAccess(user, 'esclarecimentos')) {
      params.delete('esclarecimentoId');
      const cleanUrl = window.location.pathname + (params.toString() ? `?${params.toString()}` : '');
      window.history.replaceState({}, '', cleanUrl);
      return;
    }

    axios.get(`/api/esclarecimentos/${escId}`)
      .then((res) => {
        const esc = res.data;
        if (user.perfil === 'GESTOR' && esc.status === 'aberto') {
          setDeepLinkEsclarecimento(esc);
        } else if (user.perfil === 'ADMIN' && esc.status === 'aguardando_aprovacao') {
          setDeepLinkAvaliar(esc);
        } else {
          setDeepLinkHistorico({
            entidadeTipo: esc.entidade_tipo,
            entidade: { id: esc.entidade_id, empresa: esc.entidade_nome, titulo: esc.entidade_nome }
          });
        }
      })
      .catch((err) => {
        console.error('Erro ao abrir esclarecimento pelo link direto:', err);
      })
      .finally(() => {
        params.delete('esclarecimentoId');
        const cleanUrl = window.location.pathname + (params.toString() ? `?${params.toString()}` : '');
        window.history.replaceState({}, '', cleanUrl);
      });
  }, [user]);

  const handleLogout = () => {
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    setPendingClarificationsCount(0);
    setAwaitingApprovalCount(0);
    setPendingRevisoesCount(0);
    setUser(null);
  };

  if (checkingSession) {
    return (
      <div className={`app-container ${theme}`} style={{ alignItems: 'center', justifyContent: 'center' }}>
        <div style={{ color: 'var(--text-muted)', fontSize: '0.95rem' }}>Verificando sessão...</div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className={`app-container ${theme}`}>
        <Login onLoginSuccess={handleLoginSuccess} theme={theme} setTheme={setTheme} />
      </div>
    );
  }

  const userRole = user.perfil;
  const userSector = user.setores && user.setores.length > 0 ? user.setores[0].id : null;
  const userSetores = (user.setores || []).map(s => s.id);
  const canAccess = (moduleId) => hasModuleAccess(user, moduleId);

  return (
    <div className={`app-container ${theme}`}>
      <Sidebar
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        userRole={userRole}
        allowedModules={user.modulos_permitidos}
        onLogout={handleLogout}
        onOpenChangePassword={() => setShowChangePassword(true)}
        theme={theme}
        setTheme={setTheme}
        pendingClarificationsCount={pendingClarificationsCount}
        awaitingApprovalCount={awaitingApprovalCount}
        pendingRevisoesCount={pendingRevisoesCount}
      />
      <main className="main-content">
        <Suspense fallback={<div style={{ padding: '40px', textAlign: 'center', color: 'var(--text-muted)' }}>Carregando módulo...</div>}>
          {activeTab === 'dashboard' && canAccess('dashboard') && (
            <Dashboard
              userRole={userRole}
              userSector={userSector}
              canAccessOficios={canAccess('oficios')}
              onNavigate={setActiveTab}
            />
          )}
          {activeTab === 'calendario' && canAccess('calendario') && <Calendario userRole={userRole} userSector={userSector} />}
          {activeTab === 'configuracoes' && canAccess('configuracoes') && <Configuracoes userRole={userRole} />}
          {activeTab === 'contratos' && canAccess('contratos') && <Contratos userRole={userRole} userSector={userSector} />}
          {activeTab === 'revisao_contratual' && canAccess('revisao_contratual') && <RevisaoContratual userRole={userRole} userSetores={userSetores} />}
          {activeTab === 'itts' && canAccess('itts') && <Itts userRole={userRole} userSector={userSector} />}
          {activeTab === 'documentos' && canAccess('documentos') && <Documentos userRole={userRole} userSector={userSector} />}
          {activeTab === 'oficios' && canAccess('oficios') && <Oficios user={user} />}
          {activeTab === 'setores' && canAccess('setores') && <SetoresUsuarios />}
          {activeTab === 'relatorios' && canAccess('relatorios') && (
            <Relatorios userRole={userRole} userSector={userSector} canAccessOficios={canAccess('oficios')} />
          )}
          {activeTab === 'esclarecimentos' && canAccess('esclarecimentos') && (
            <RelatorioEsclarecimentos userRole={userRole} />
          )}
          {activeTab === 'sobre_sistema' && canAccess('sobre_sistema') && <SobreSistema userRole={userRole} />}
        </Suspense>
      </main>

      {(showChangePassword || user.precisa_trocar_senha) && (
        <ModalAlterarSenha
          forceChange={Boolean(user.precisa_trocar_senha)}
          onClose={() => setShowChangePassword(false)}
          onSuccess={() => {
            const updatedUser = { ...user, precisa_trocar_senha: false };
            setUser(updatedUser);
            localStorage.setItem('user', JSON.stringify(updatedUser));
            setShowChangePassword(false);
          }}
        />
      )}

      {/* Pop-up flutuante persistente no canto inferior direito para Gestor com pendências */}
      <PopupEsclarecimentosGestor
        userRole={userRole}
        userSetores={userSetores}
        onCountChange={setPendingClarificationsCount}
        onRevisoesCountChange={setPendingRevisoesCount}
      />

      {deepLinkRevisao && (
        <ModalDetalheRevisaoContratual
          revisaoId={deepLinkRevisao.id}
          initialTab={deepLinkRevisao.tab}
          userRole={userRole}
          userSetores={userSetores}
          onClose={() => setDeepLinkRevisao(null)}
        />
      )}

      {deepLinkEsclarecimento && (
        <ModalResponderEsclarecimento
          esclarecimentoId={deepLinkEsclarecimento.id}
          initialData={deepLinkEsclarecimento}
          onClose={() => setDeepLinkEsclarecimento(null)}
        />
      )}

      {deepLinkAvaliar && (
        <ModalAvaliarEsclarecimento
          esclarecimentoId={deepLinkAvaliar.id}
          initialData={deepLinkAvaliar}
          onClose={() => setDeepLinkAvaliar(null)}
        />
      )}

      {deepLinkHistorico && (
        <ModalHistoricoEsclarecimentos
          entidadeTipo={deepLinkHistorico.entidadeTipo}
          entidade={deepLinkHistorico.entidade}
          userRole={userRole}
          onClose={() => setDeepLinkHistorico(null)}
          onResponder={(esc) => setDeepLinkEsclarecimento(esc)}
          onAvaliar={(esc) => setDeepLinkAvaliar(esc)}
        />
      )}
    </div>
  );
}

export default App;
