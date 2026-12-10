import React, { useState, useEffect } from 'react';
import axios from 'axios';
import Sidebar from './components/Sidebar';
import Dashboard from './pages/Dashboard';
import NovoContrato from './pages/NovoContrato';
import Contratos from './pages/Contratos';
import Itts from './pages/Itts';
import Documentos from './pages/Documentos';
import SetoresUsuarios from './pages/SetoresUsuarios';
import Login from './pages/Login';
import Configuracoes from './pages/Configuracoes';
import Relatorios from './pages/Relatorios';
import RelatorioEsclarecimentos from './pages/RelatorioEsclarecimentos';
import FilaEmails from './pages/FilaEmails';
import Manual from './pages/Manual';
import Versionamento from './pages/Versionamento';
import PopupEsclarecimentosGestor from './components/PopupEsclarecimentosGestor';
import ModalResponderEsclarecimento from './components/ModalResponderEsclarecimento';
import ModalHistoricoEsclarecimentos from './components/ModalHistoricoEsclarecimentos';
import ModalAvaliarEsclarecimento from './components/ModalAvaliarEsclarecimento';
import './index.css';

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
  const [theme, setTheme] = useState(localStorage.getItem('theme') || 'theme-light');
  const [pendingClarificationsCount, setPendingClarificationsCount] = useState(0);
  const [awaitingApprovalCount, setAwaitingApprovalCount] = useState(0);
  const [deepLinkEsclarecimento, setDeepLinkEsclarecimento] = useState(null);
  const [deepLinkAvaliar, setDeepLinkAvaliar] = useState(null);
  const [deepLinkHistorico, setDeepLinkHistorico] = useState(null);

  useEffect(() => {
    localStorage.setItem('theme', theme);
  }, [theme]);

  useEffect(() => {
    // Check local storage for existing session on startup
    const storedUser = localStorage.getItem('user');
    if (storedUser) {
      setUser(JSON.parse(storedUser));
    }
  }, []);

  const handleLoginSuccess = (userData) => {
    setUser(userData);
  };

  // Atualiza contador de esclarecimentos aguardando aprovação para o Admin
  useEffect(() => {
    if (!user || user.perfil !== 'ADMIN') {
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

  // Abre automaticamente um esclarecimento se vier pelo link direto do e-mail (?esclarecimentoId=...)
  useEffect(() => {
    if (!user) return;
    const params = new URLSearchParams(window.location.search);
    const escId = params.get('esclarecimentoId');
    if (!escId) return;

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
    setUser(null);
  };

  if (!user) {
    return (
      <div className={`app-container ${theme}`}>
        <Login onLoginSuccess={handleLoginSuccess} theme={theme} setTheme={setTheme} />
      </div>
    );
  }

  const userRole = user.perfil;
  const userSector = user.setores && user.setores.length > 0 ? user.setores[0].id : null;

  return (
    <div className={`app-container ${theme}`}>
      <Sidebar
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        userRole={userRole}
        onLogout={handleLogout}
        theme={theme}
        setTheme={setTheme}
        pendingClarificationsCount={pendingClarificationsCount}
        awaitingApprovalCount={awaitingApprovalCount}
      />
      <main className="main-content">
        {activeTab === 'dashboard' && <Dashboard userRole={userRole} userSector={userSector} />}
        {activeTab === 'novo_contrato' && <NovoContrato />}
        {activeTab === 'configuracoes' && <Configuracoes />}
        {activeTab === 'contratos' && <Contratos userRole={userRole} userSector={userSector} />}
        {activeTab === 'itts' && <Itts userRole={userRole} userSector={userSector} />}
        {activeTab === 'documentos' && <Documentos userRole={userRole} userSector={userSector} />}
        {activeTab === 'setores' && <SetoresUsuarios />}
        {activeTab === 'relatorios' && <Relatorios userRole={userRole} userSector={userSector} />}
        {activeTab === 'esclarecimentos' && (userRole === 'ADMIN' || userRole === 'GESTOR') && (
          <RelatorioEsclarecimentos userRole={userRole} />
        )}
        {activeTab === 'fila_emails' && <FilaEmails userRole={userRole} />}
        {activeTab === 'manual' && userRole === 'ADMIN' && <Manual />}
        {activeTab === 'versionamento' && <Versionamento userRole={userRole} />}
      </main>

      {/* Pop-up flutuante persistente no canto inferior direito para Gestor com pendências */}
      <PopupEsclarecimentosGestor
        userRole={userRole}
        onCountChange={setPendingClarificationsCount}
      />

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
