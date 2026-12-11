import React, { useEffect, useRef, useState } from 'react';
import { Upload, X, FileText, Image as ImageIcon, Download, ExternalLink, Clipboard, ZoomIn } from 'lucide-react';
import { withAuthToken } from '../utils/authUrl';

const MAX_FILES = 10;
const MAX_SIZE_BYTES = 15 * 1024 * 1024; // 15MB

export function formatBytes(bytes) {
  if (!bytes || bytes <= 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.min(sizes.length - 1, Math.floor(Math.log(bytes) / Math.log(k)));
  return `${(bytes / Math.pow(k, i)).toFixed(i === 0 ? 0 : 1)} ${sizes[i]}`;
}

export function isImageFile(mimeType, name = '') {
  if (mimeType && mimeType.startsWith('image/')) return true;
  return /\.(png|jpe?g|gif|webp)$/i.test(name);
}

export const AnexosUploader = ({ files, setFiles, listenGlobalPaste = true }) => {
  const inputRef = useRef(null);
  const [isDragging, setIsDragging] = useState(false);
  const [pasteNotice, setPasteNotice] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const addFiles = (incomingList, source = 'select') => {
    setErrorMsg('');
    const incoming = Array.from(incomingList || []);
    if (incoming.length === 0) return;

    setFiles((prev) => {
      const next = [...prev];
      const errors = [];

      for (const rawFile of incoming) {
        if (next.length >= MAX_FILES) {
          errors.push(`Limite máximo de ${MAX_FILES} anexos atingido.`);
          break;
        }
        if (rawFile.size > MAX_SIZE_BYTES) {
          errors.push(`"${rawFile.name}" excede o limite de 15MB.`);
          continue;
        }

        let fileToAdd = rawFile;
        if (source === 'paste' && (!rawFile.name || rawFile.name === 'image.png')) {
          const ts = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
          const ext = rawFile.type === 'image/jpeg' ? 'jpg' : (rawFile.type === 'image/webp' ? 'webp' : 'png');
          fileToAdd = new File([rawFile], `print_${ts}.${ext}`, { type: rawFile.type || 'image/png' });
        }

        const previewUrl = isImageFile(fileToAdd.type, fileToAdd.name)
          ? URL.createObjectURL(fileToAdd)
          : null;

        next.push({
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          file: fileToAdd,
          name: fileToAdd.name,
          size: fileToAdd.size,
          mimeType: fileToAdd.type,
          previewUrl,
          fromPaste: source === 'paste'
        });
      }

      if (errors.length > 0) {
        setErrorMsg(errors.join(' '));
      }
      return next;
    });

    if (source === 'paste') {
      setPasteNotice('Print colado da área de transferência!');
      setTimeout(() => setPasteNotice(''), 2500);
    }
  };

  useEffect(() => {
    if (!listenGlobalPaste) return;
    const handlePaste = (e) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      const pastedFiles = [];
      for (const item of items) {
        if (item.kind === 'file') {
          const f = item.getAsFile();
          if (f) pastedFiles.push(f);
        }
      }
      if (pastedFiles.length > 0) {
        e.preventDefault();
        addFiles(pastedFiles, 'paste');
      }
    };
    window.addEventListener('paste', handlePaste);
    return () => window.removeEventListener('paste', handlePaste);
  }, [listenGlobalPaste]);

  const removeFile = (id) => {
    setFiles((prev) => {
      const target = prev.find(f => f.id === id);
      if (target?.previewUrl) URL.revokeObjectURL(target.previewUrl);
      return prev.filter(f => f.id !== id);
    });
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
      <div
        onClick={() => inputRef.current?.click()}
        onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setIsDragging(false);
          addFiles(e.dataTransfer.files, 'drop');
        }}
        style={{
          border: `2px dashed ${isDragging ? 'var(--primary)' : 'var(--panel-border)'}`,
          borderRadius: '10px',
          padding: '18px 16px',
          textAlign: 'center',
          cursor: 'pointer',
          background: isDragging ? 'rgba(79, 70, 229, 0.1)' : 'rgba(0,0,0,0.08)',
          transition: 'all 0.2s ease'
        }}
      >
        <input
          ref={inputRef}
          type="file"
          multiple
          accept=".pdf,.png,.jpg,.jpeg,.webp,.gif,.doc,.docx,.xls,.xlsx,.txt,.csv,image/*"
          style={{ display: 'none' }}
          onChange={(e) => {
            addFiles(e.target.files, 'select');
            e.target.value = '';
          }}
        />
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '6px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', color: 'var(--primary)' }}>
            <Upload size={20} />
            <Clipboard size={18} />
          </div>
          <div style={{ fontSize: '0.92rem', fontWeight: 500, color: 'var(--text-main)' }}>
            Arraste arquivos aqui, clique para selecionar ou pressione <kbd style={{ padding: '2px 6px', borderRadius: '4px', background: 'rgba(79,70,229,0.18)', color: 'var(--primary)', fontWeight: 700, fontSize: '0.8rem' }}>Ctrl+V</kbd> para colar prints
          </div>
          <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
            PDF, PNG, JPG, WEBP, DOC/DOCX, XLS/XLSX, TXT/CSV • Até {MAX_FILES} arquivos (máx. 15MB cada)
          </div>
        </div>
      </div>

      {pasteNotice && (
        <div style={{ fontSize: '0.82rem', color: 'var(--success)', fontWeight: 500 }}>
          {pasteNotice}
        </div>
      )}

      {errorMsg && (
        <div style={{ fontSize: '0.82rem', color: 'var(--danger)', fontWeight: 500 }}>
          {errorMsg}
        </div>
      )}

      {files.length > 0 && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(170px, 1fr))', gap: '10px' }}>
          {files.map((item) => (
            <div
              key={item.id}
              style={{
                position: 'relative',
                border: '1px solid var(--panel-border)',
                borderRadius: '8px',
                padding: '8px',
                background: 'rgba(0,0,0,0.12)',
                display: 'flex',
                flexDirection: 'column',
                gap: '6px'
              }}
            >
              <button
                type="button"
                onClick={() => removeFile(item.id)}
                title="Remover anexo"
                style={{
                  position: 'absolute',
                  top: '4px',
                  right: '4px',
                  background: 'rgba(239,68,68,0.9)',
                  color: '#fff',
                  border: 'none',
                  borderRadius: '50%',
                  width: '22px',
                  height: '22px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer'
                }}
              >
                <X size={13} />
              </button>

              {item.previewUrl ? (
                <img
                  src={item.previewUrl}
                  alt={item.name}
                  style={{ width: '100%', height: '86px', objectFit: 'cover', borderRadius: '6px', background: '#000' }}
                />
              ) : (
                <div style={{ height: '86px', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(79,70,229,0.08)', borderRadius: '6px', color: 'var(--primary)' }}>
                  <FileText size={32} />
                </div>
              )}

              <div style={{ fontSize: '0.78rem', fontWeight: 500, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }} title={item.name}>
                {item.name}
              </div>
              <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', display: 'flex', justifyContent: 'space-between' }}>
                <span>{formatBytes(item.size)}</span>
                {item.fromPaste && <span style={{ color: 'var(--primary)' }}>Print</span>}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export const AnexosGallery = ({ anexos = [], emptyText = 'Nenhum anexo enviado.' }) => {
  const [lightboxImg, setLightboxImg] = useState(null);

  if (!anexos || anexos.length === 0) {
    return <div style={{ fontSize: '0.85rem', color: 'var(--text-muted)', fontStyle: 'italic' }}>{emptyText}</div>;
  }

  return (
    <>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(165px, 1fr))', gap: '10px' }}>
        {anexos.map((anexo, idx) => {
          const isImg = isImageFile(anexo.mimeType, anexo.originalName || anexo.filename);
          const label = anexo.originalName || anexo.filename || `Anexo ${idx + 1}`;
          const openUrl = withAuthToken(`${anexo.url}?name=${encodeURIComponent(label)}`);
          const downloadUrl = withAuthToken(`${anexo.url}?download=1&name=${encodeURIComponent(label)}`);

          return (
            <div
              key={`${anexo.filename || idx}-${idx}`}
              style={{
                border: '1px solid var(--panel-border)',
                borderRadius: '8px',
                padding: '8px',
                background: 'rgba(0,0,0,0.1)',
                display: 'flex',
                flexDirection: 'column',
                gap: '6px'
              }}
            >
              {isImg ? (
                <div
                  onClick={() => setLightboxImg({ url: openUrl, label })}
                  style={{ position: 'relative', cursor: 'zoom-in', borderRadius: '6px', overflow: 'hidden' }}
                  title="Clique para ampliar o print"
                >
                  <img
                    src={openUrl}
                    alt={label}
                    style={{ width: '100%', height: '90px', objectFit: 'cover', display: 'block', background: '#111' }}
                  />
                  <div style={{ position: 'absolute', bottom: '4px', right: '4px', background: 'rgba(0,0,0,0.65)', color: '#fff', borderRadius: '4px', padding: '2px 5px', fontSize: '0.7rem', display: 'flex', alignItems: 'center', gap: '3px' }}>
                    <ZoomIn size={11} /> Ampliar
                  </div>
                </div>
              ) : (
                <a
                  href={openUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{
                    height: '90px',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '4px',
                    background: 'rgba(79,70,229,0.08)',
                    borderRadius: '6px',
                    color: 'var(--primary)',
                    textDecoration: 'none'
                  }}
                >
                  <FileText size={28} />
                  <span style={{ fontSize: '0.72rem' }}>Abrir arquivo</span>
                </a>
              )}

              <div style={{ fontSize: '0.78rem', fontWeight: 500, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }} title={label}>
                {isImg ? <ImageIcon size={12} style={{ marginRight: '4px', verticalAlign: 'middle' }} /> : null}
                {label}
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.72rem' }}>
                <span style={{ color: 'var(--text-muted)' }}>{formatBytes(anexo.size)}</span>
                <div style={{ display: 'flex', gap: '8px' }}>
                  <a href={openUrl} target="_blank" rel="noopener noreferrer" title="Abrir em nova aba" style={{ color: 'var(--primary)' }}>
                    <ExternalLink size={13} />
                  </a>
                  <a href={downloadUrl} title="Baixar arquivo" style={{ color: 'var(--success)' }}>
                    <Download size={13} />
                  </a>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {lightboxImg && (
        <div
          onClick={() => setLightboxImg(null)}
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0,0,0,0.85)',
            zIndex: 12000,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '24px',
            cursor: 'zoom-out'
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%', maxWidth: '960px', marginBottom: '12px', color: '#fff' }}>
            <span style={{ fontWeight: 600 }}>{lightboxImg.label}</span>
            <button
              type="button"
              onClick={() => setLightboxImg(null)}
              style={{ background: 'rgba(255,255,255,0.15)', border: 'none', color: '#fff', borderRadius: '6px', padding: '6px 10px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '4px' }}
            >
              <X size={16} /> Fechar
            </button>
          </div>
          <img
            src={lightboxImg.url}
            alt={lightboxImg.label}
            onClick={(e) => e.stopPropagation()}
            style={{ maxWidth: '95vw', maxHeight: '85vh', borderRadius: '8px', boxShadow: '0 8px 32px rgba(0,0,0,0.5)', cursor: 'default' }}
          />
        </div>
      )}
    </>
  );
};

export default AnexosUploader;
