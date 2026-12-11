import React, { useState } from 'react';
import { BookOpen, GitBranch } from 'lucide-react';
import Manual from './Manual';
import Versionamento from './Versionamento';

const SobreSistema = ({ userRole }) => {
  const [subTab, setSubTab] = useState(userRole === 'ADMIN' ? 'manual' : 'versionamento');

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
      <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
        {userRole === 'ADMIN' && (
          <button
            type="button"
            onClick={() => setSubTab('manual')}
            style={{
              ...tabBtnStyle,
              background: subTab === 'manual' ? 'var(--primary)' : 'var(--panel-bg)',
              color: subTab === 'manual' ? '#fff' : 'var(--text-main)'
            }}
          >
            <BookOpen size={17} /> Manual do Sistema
          </button>
        )}
        <button
          type="button"
          onClick={() => setSubTab('versionamento')}
          style={{
            ...tabBtnStyle,
            background: subTab === 'versionamento' ? 'var(--primary)' : 'var(--panel-bg)',
            color: subTab === 'versionamento' ? '#fff' : 'var(--text-main)'
          }}
        >
          <GitBranch size={17} /> Versionamento
        </button>
      </div>

      {subTab === 'manual' && userRole === 'ADMIN' ? (
        <Manual />
      ) : (
        <Versionamento userRole={userRole} />
      )}
    </div>
  );
};

const tabBtnStyle = {
  padding: '10px 18px',
  borderRadius: '10px',
  border: '1px solid var(--panel-border)',
  fontWeight: 600,
  fontSize: '0.9rem',
  cursor: 'pointer',
  display: 'inline-flex',
  alignItems: 'center',
  gap: '8px'
};

export default SobreSistema;
