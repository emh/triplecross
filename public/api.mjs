const workerOrigin = 'https://triple-cross.emh.workers.dev';
const local = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
const base = local ? location.origin : workerOrigin;

const key = 'triple-cross.visitor.v1';
let credential;
function newId() {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-');
}
function browserCredential() {
  if (credential) return credential;
  try { credential = localStorage.getItem(key); } catch {}
  if (!credential) {
    credential = newId();
    try { localStorage.setItem(key, credential); } catch {}
  }
  return credential;
}

export async function post(path, data, keepalive = false) {
  const response = await fetch(new URL('/api/' + path, base), {
    method: 'POST', keepalive,
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + browserCredential() },
    body: JSON.stringify(data)
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error || 'Could not reach the game. Try again.');
  return body;
}

const visitId = newId();
export function visit(page) {
  let referrer;
  try { referrer = new URL(document.referrer).origin; } catch {}
  return post('visit', { id: visitId, page, referrer });
}

export function formatDay(day) {
  return new Intl.DateTimeFormat('en', { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'UTC' })
    .format(new Date(day + 'T12:00:00Z'));
}
