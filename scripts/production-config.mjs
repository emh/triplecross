import { mkdir, writeFile } from 'node:fs/promises';

const { CLOUDFLARE_ACCOUNT_ID: account, CLOUDFLARE_API_TOKEN: token } = process.env;
if (!account || !token) throw new Error('Set the CLOUDFLARE_ACCOUNT_ID variable and CLOUDFLARE_API_TOKEN secret in GitHub Actions.');
async function cloudflare(path, options = {}) {
  const response = await fetch(`https://api.cloudflare.com/client/v4/accounts/${account}${path}`, {
    ...options, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    signal: AbortSignal.timeout(30000)
  });
  const data = await response.json();
  if (!response.ok || !data.success) throw new Error(`Cloudflare ${path}: ${response.status} ${JSON.stringify(data.errors)}`);
  return data.result;
}

const name = 'triple-cross';
const { subdomain } = await cloudflare('/workers/subdomain');
if (subdomain !== 'emh') throw new Error('Expected the account serving emh.workers.dev.');
const databases = await cloudflare('/d1/database?name=' + name);
const database = databases.find(db => db.name === name)
  ?? await cloudflare('/d1/database', { method: 'POST', body: JSON.stringify({ name }) });
await mkdir('.local', { recursive: true });
await writeFile('.local/production.json', JSON.stringify({
  name, main: '../server/worker.mjs', compatibility_date: '2026-08-01', workers_dev: true,
  vars: { FRONTEND_ORIGIN: 'https://emh.io', CALENDAR_START: '2026-11-28' },
  d1_databases: [{ binding: 'DB', database_name: name, database_id: database.uuid, migrations_dir: '../server/migrations' }]
}, null, 2));
