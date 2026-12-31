import { db } from './db.js';

let accessToken = null;

function loadGisScript() {
  return new Promise((resolve, reject) => {
    if (window.google?.accounts?.oauth2) return resolve();
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client';
    s.async = true;
    s.onload = resolve;
    s.onerror = () => reject(new Error('Failed to load Google Identity Services'));
    document.head.appendChild(s);
  });
}

export async function connectGoogleDrive(clientId) {
  if (!navigator.onLine) throw new Error('Internet connection required to sign in to Google.');
  if (!clientId) throw new Error('Please enter your Google OAuth Client ID first.');

  await loadGisScript();
  return new Promise((resolve, reject) => {
    const tokenClient = window.google.accounts.oauth2.initTokenClient({
      client_id: clientId.trim(),
      scope: 'https://www.googleapis.com/auth/drive.file',
      callback: async (resp) => {
        if (resp.error) return reject(new Error(resp.error));
        accessToken = resp.access_token;
        await db.setSetting('googleConnected', true);
        resolve(accessToken);
      }
    });
    tokenClient.requestAccessToken({ prompt: 'consent' });
  });
}

export async function uploadBackupToDrive() {
  if (!navigator.onLine) throw new Error('Offline — backup queued until online.');
  if (!accessToken) {
    throw new Error('Google session not active. Click "Connect Google Drive" first or use Local JSON Backup.');
  }

  const snapshot = await db.exportAllData();
  const metadata = {
    name: `shoppulse-backup-${new Date().toISOString().slice(0, 10)}.json`,
    mimeType: 'application/json'
  };

  const boundary = '-------shoppulse-boundary';
  const body =
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${JSON.stringify(metadata)}\r\n` +
    `--${boundary}\r\nContent-Type: application/json\r\n\r\n` +
    `${JSON.stringify(snapshot)}\r\n--${boundary}--`;

  const res = await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${accessToken}`,
      'Content-Type': `multipart/related; boundary=${boundary}`
    },
    body
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error?.message || 'Google Drive upload failed');
  }

  const now = new Date().toLocaleString();
  await db.setSetting('lastBackupAt', now);

  // Mark local sales as synced
  const sales = await db.getAll('sales');
  for (const sale of sales) {
    if (!sale.synced) {
      sale.synced = true;
      await db.put('sales', sale);
    }
  }
  return now;
}

export async function downloadLocalBackup() {
  const snapshot = await db.exportAllData();
  const blob = new Blob([JSON.stringify(snapshot, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `shoppulse-backup-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
}
