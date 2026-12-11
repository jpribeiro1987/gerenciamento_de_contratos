import React from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

const PaginationBar = ({ total, page, pageSize, onPageChange, onPageSizeChange }) => {
  const totalPages = pageSize === 'ALL' ? 1 : Math.max(1, Math.ceil(total / pageSize));
  const currentPage = Math.min(page, totalPages);
  const start = total === 0 ? 0 : (pageSize === 'ALL' ? 1 : (currentPage - 1) * pageSize + 1);
  const end = pageSize === 'ALL' ? total : Math.min(total, currentPage * pageSize);

  return (
    <div style={{
      display: 'flex',
      justifyContent: 'space-between',
      alignItems: 'center',
      flexWrap: 'wrap',
      gap: '12px',
      padding: '12px 16px',
      borderTop: '1px solid var(--panel-border)',
      fontSize: '0.86rem',
      color: 'var(--text-muted)'
    }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
        <span>Mostrando <b>{start}</b>–<b>{end}</b> de <b>{total}</b> registro(s)</span>
        <label style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
          Por página:
          <select
            value={String(pageSize)}
            onChange={(e) => {
              const val = e.target.value === 'ALL' ? 'ALL' : parseInt(e.target.value, 10);
              onPageSizeChange(val);
              onPageChange(1);
            }}
            style={{
              padding: '4px 8px',
              borderRadius: '6px',
              border: '1px solid var(--panel-border)',
              background: 'var(--panel-bg)',
              color: 'var(--text-main)',
              fontSize: '0.84rem'
            }}
          >
            <option value="15">15</option>
            <option value="30">30</option>
            <option value="50">50</option>
            <option value="ALL">Todos</option>
          </select>
        </label>
      </div>

      {pageSize !== 'ALL' && totalPages > 1 && (
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <button
            type="button"
            disabled={currentPage <= 1}
            onClick={() => onPageChange(Math.max(1, currentPage - 1))}
            style={{
              padding: '5px 10px',
              borderRadius: '6px',
              border: '1px solid var(--panel-border)',
              background: 'transparent',
              color: 'var(--text-main)',
              cursor: currentPage <= 1 ? 'not-allowed' : 'pointer',
              opacity: currentPage <= 1 ? 0.5 : 1,
              display: 'inline-flex',
              alignItems: 'center',
              gap: '4px'
            }}
          >
            <ChevronLeft size={14} /> Anterior
          </button>
          <span>Página <b>{currentPage}</b> / {totalPages}</span>
          <button
            type="button"
            disabled={currentPage >= totalPages}
            onClick={() => onPageChange(Math.min(totalPages, currentPage + 1))}
            style={{
              padding: '5px 10px',
              borderRadius: '6px',
              border: '1px solid var(--panel-border)',
              background: 'transparent',
              color: 'var(--text-main)',
              cursor: currentPage >= totalPages ? 'not-allowed' : 'pointer',
              opacity: currentPage >= totalPages ? 0.5 : 1,
              display: 'inline-flex',
              alignItems: 'center',
              gap: '4px'
            }}
          >
            Próxima <ChevronRight size={14} />
          </button>
        </div>
      )}
    </div>
  );
};

export default PaginationBar;
