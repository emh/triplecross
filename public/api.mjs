// Set this to the API Worker's HTTPS origin before publishing the Pages frontend.
const workerOrigin = '';
const local = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
const base = local ? location.origin : workerOrigin || location.origin;

const key = 'triple-cross.visitor.v1';
let credential;
function browserCredential() {
  if (credential) return credential;
  try { credential = localStorage.getItem(key); } catch {}
  if (!credential) {
    credential = crypto.randomUUID();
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

const visitId = crypto.randomUUID();
export function visit(page) {
  let referrer;
  try { referrer = new URL(document.referrer).origin; } catch {}
  return post('visit', { id: visitId, page, referrer });
}

export function formatDay(day) {
  return new Intl.DateTimeFormat('en', { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'UTC' })
    .format(new Date(day + 'T12:00:00Z'));
}
