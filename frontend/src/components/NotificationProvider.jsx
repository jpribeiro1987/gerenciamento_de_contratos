import React, { createContext, useContext, useState, useCallback, useEffect, useRef } from 'react';
import { CheckCircle2, AlertCircle, AlertTriangle, Info, X } from 'lucide-react';
import { registerNotificationHandlers } from '../utils/notify';

const NotificationContext = createContext(null);

export const useNotification = () => useContext(NotificationContext);

const TYPE_STYLES = {
  success: { bg: '#ecfdf5', border: '#10b981', text: '#065f46', icon: CheckCircle2, iconColor: '#10b981' },
  error: { bg: '#fef2f2', border: '#ef4444', text: '#991b1b', icon: AlertCircle, iconColor: '#ef4444' },
  warning: { bg: '#fffbeb', border: '#f59e0b', text: '#92400e', icon: AlertTriangle, iconColor: '#f59e0b' },
  info: { bg: '#eff6ff', border: '#3b82f6', text: '#1e40af', icon: Info, iconColor: '#3b82f6' }
};

export const NotificationProvider = ({ children }) => {
  const [toasts, setToasts] = useState([]);
  const [confirmState, setConfirmState] = useState(null);
  const confirmResolverRef = useRef(null);

  const dismissToast = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const addToast = useCallback((type, message, duration = 4500) => {
    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev.slice(-4), { id, type: TYPE_STYLES[type] ? type : 'info', message: String(message || '') }]);
    if (duration > 0) {
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, duration);
    }
    return id;
  }, []);

  const confirmDialog = useCallback((options) => {
    return new Promise((resolve) => {
      confirmResolverRef.current = resolve;
      setConfirmState({
        title: options?.title || 'Confirmar ação',
        message: options?.message || 'Deseja continuar?',
        confirmText: options?.confirmText || 'Confirmar',
        cancelText: options?.cancelText || 'Cancelar',
        danger: Boolean(options?.danger)
      });
    });
  }, []);

  const handleConfirmResult = (result) => {
    const resolver = confirmResolverRef.current;
    confirmResolverRef.current = null;
    setConfirmState(null);
    if (resolver) resolver(result);
  };

  useEffect(() => {
    registerNotificationHandlers({
      toast: addToast,
      confirm: confirmDialog
    });
    // Intercepta qualquer window.alert remanescente para renderizar como Toast moderno não-bloqueante
    const originalAlert = window.alert;
    window.alert = (msg) => {
      const text = String(msg ?? '');
      const lower = text.toLowerCase();
      if (lower.includes('erro') || lower.includes('falha')) {
        addToast('error', text, 5500);
      } else if (lower.includes('sucesso') || lower.includes('salvo') || lower.includes('salva') || lower.includes('enviado') || lower.includes('publicad')) {
        addToast('success', text, 4500);
      } else if (lower.includes('atenção') || lower.includes('aviso') || lower.includes('selecione') || lower.includes('preencha') || lower.includes('nenhum')) {
        addToast('warning', text, 4500);
      } else {
        addToast('info', text, 4500);
      }
    };
    return () => {
      registerNotificationHandlers(null);
      window.alert = originalAlert;
    };
  }, [addToast, confirmDialog]);

  return (
    <NotificationContext.Provider
      value={{
        toast: {
          success: (msg, dur) => addToast('success', msg, dur),
          error: (msg, dur) => addToast('error', msg, dur ?? 5500),
          warning: (msg, dur) => addToast('warning', msg, dur),
          info: (msg, dur) => addToast('info', msg, dur)
        },
        confirmDialog
      }}
    >
      {children}

      {/* Container de Toasts no canto superior direito */}
      <div
        style={{
          position: 'fixed',
          top: '20px',
          right: '20px',
          zIndex: 13000,
          display: 'flex',
          flexDirection: 'column',
          gap: '10px',
          maxWidth: '400px',
          width: 'calc(100vw - 40px)',
          pointerEvents: 'none'
        }}
      >
        {toasts.map((t) => {
          const style = TYPE_STYLES[t.type] || TYPE_STYLES.info;
          const Icon = style.icon;
          return (
            <div
              key={t.id}
              role="alert"
              style={{
                pointerEvents: 'auto',
                display: 'flex',
                alignItems: 'flex-start',
                gap: '10px',
                padding: '12px 14px',
                borderRadius: '10px',
                background: style.bg,
                border: `1px solid ${style.border}`,
                borderLeft: `4px solid ${style.border}`,
                color: style.text,
                boxShadow: '0 10px 25px rgba(15, 23, 42, 0.16)',
                fontSize: '0.9rem',
                fontWeight: 500,
                lineHeight: 1.4
              }}
            >
              <Icon size={18} color={style.iconColor} style={{ flexShrink: 0, marginTop: '2px' }} />
              <div style={{ flex: 1, wordBreak: 'break-word' }}>{t.message}</div>
              <button
                type="button"
                onClick={() => dismissToast(t.id)}
                aria-label="Fechar notificação"
                style={{
                  background: 'transparent',
                  border: 'none',
                  cursor: 'pointer',
                  color: style.text,
                  opacity: 0.7,
                  padding: '2px'
                }}
              >
                <X size={15} />
              </button>
            </div>
          );
        })}
      </div>

      {/* Modal de Confirmação Global */}
      {confirmState && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(15, 23, 42, 0.65)',
            backdropFilter: 'blur(3px)',
            zIndex: 13500,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '20px'
          }}
        >
          <div
            style={{
              background: 'var(--bg-color, #ffffff)',
              color: 'var(--text-main, #0f172a)',
              border: '1px solid var(--panel-border, #e2e8f0)',
              borderRadius: '14px',
              width: '100%',
              maxWidth: '460px',
              padding: '24px',
              boxShadow: '0 20px 50px rgba(0, 0, 0, 0.35)'
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '12px' }}>
              <AlertTriangle size={22} color={confirmState.danger ? '#ef4444' : '#f59e0b'} />
              <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 700 }}>{confirmState.title}</h3>
            </div>
            <p style={{ margin: '0 0 22px 0', color: 'var(--text-muted, #475569)', fontSize: '0.94rem', lineHeight: 1.5, whiteSpace: 'pre-line' }}>
              {confirmState.message}
            </p>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
              <button
                type="button"
                onClick={() => handleConfirmResult(false)}
                style={{
                  padding: '9px 16px',
                  borderRadius: '8px',
                  border: '1px solid var(--panel-border, #cbd5e1)',
                  background: 'transparent',
                  color: 'var(--text-main, #0f172a)',
                  fontWeight: 600,
                  cursor: 'pointer'
                }}
              >
                {confirmState.cancelText}
              </button>
              <button
                type="button"
                onClick={() => handleConfirmResult(true)}
                style={{
                  padding: '9px 18px',
                  borderRadius: '8px',
                  border: 'none',
                  background: confirmState.danger ? '#ef4444' : 'var(--primary, #2563eb)',
                  color: '#fff',
                  fontWeight: 600,
                  cursor: 'pointer'
                }}
              >
                {confirmState.confirmText}
              </button>
            </div>
          </div>
        </div>
      )}
    </NotificationContext.Provider>
  );
};

export default NotificationProvider;
