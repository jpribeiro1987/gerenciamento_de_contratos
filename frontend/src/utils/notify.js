import axios from 'axios';

let toastHandler = null;
let confirmHandler = null;

export function registerNotificationHandlers(handlers) {
  toastHandler = handlers?.toast || null;
  confirmHandler = handlers?.confirm || null;
}

export const notify = {
  success: (message, duration = 4000) => {
    if (toastHandler) return toastHandler('success', message, duration);
    console.log('[Toast success]', message);
  },
  error: (message, duration = 5500) => {
    if (toastHandler) return toastHandler('error', message, duration);
    console.error('[Toast error]', message);
  },
  warning: (message, duration = 4500) => {
    if (toastHandler) return toastHandler('warning', message, duration);
    console.warn('[Toast warning]', message);
  },
  info: (message, duration = 4000) => {
    if (toastHandler) return toastHandler('info', message, duration);
    console.info('[Toast info]', message);
  }
};

export function confirmAction({
  title = 'Confirmar ação',
  message,
  confirmText = 'Confirmar',
  cancelText = 'Cancelar',
  danger = false
}) {
  if (confirmHandler) {
    return confirmHandler({ title, message, confirmText, cancelText, danger });
  }
  return Promise.resolve(window.confirm(message || title));
}

export async function downloadAuthBlob(url, fallbackFilename) {
  const res = await axios.get(url, { responseType: 'blob' });
  const cd = res.headers['content-disposition'] || '';
  const match = cd.match(/filename="?([^"]+)"?/i);
  const filename = match ? match[1] : fallbackFilename;
  const blobUrl = window.URL.createObjectURL(new Blob([res.data]));
  const link = document.createElement('a');
  link.href = blobUrl;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.URL.revokeObjectURL(blobUrl);
}
