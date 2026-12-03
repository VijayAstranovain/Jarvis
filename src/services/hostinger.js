// Hostinger: domains, websites and VPS, with an API token from hPanel (Account › API).
const API = 'https://developers.hostinger.com';

async function call(token, method, path) {
  const res = await fetch(API + path, { method, headers: { Authorization: `Bearer ${token}`, Accept: 'application/json', 'User-Agent': 'Jarvis-desktop' } });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`Hostinger ${res.status}: ${data.message || data.error || 'request failed'}`);
  return data;
}
const rows = d => Array.isArray(d) ? d : Array.isArray(d && d.data) ? d.data : [];

async function test(token) { const d = await call(token, 'GET', '/api/domains/v1/portfolio'); return { ok: true, domains: rows(d).length }; }

async function overview(token) {
  const [domains, vms, sites] = await Promise.all([
    call(token, 'GET', '/api/domains/v1/portfolio').then(rows).catch(e => ({ error: e.message })),
    call(token, 'GET', '/api/vps/v1/virtual-machines').then(rows).catch(e => ({ error: e.message })),
    call(token, 'GET', '/api/hosting/v1/websites?per_page=50').then(rows).catch(e => ({ error: e.message }))
  ]);
  const soon = Date.now() + 30 * 86400000;
  return {
    domains: Array.isArray(domains) ? domains.map(d => ({ domain: d.domain, status: d.status, expires: d.expires_at || null, expiringSoon: d.expires_at ? new Date(d.expires_at).getTime() < soon : false })) : domains,
    vps: Array.isArray(vms) ? vms.map(v => ({ id: v.id, hostname: v.hostname, state: v.state, ip: Array.isArray(v.ipv4) && v.ipv4[0] ? v.ipv4[0].address || v.ipv4[0] : v.ipv4 || '' })) : vms,
    websites: Array.isArray(sites) ? sites.map(s => ({ domain: s.domain, enabled: s.is_enabled, type: s.website_type })) : sites
  };
}

async function act(token, { kind, id }) {
  const verb = { vps_restart: 'restart', vps_start: 'start', vps_stop: 'stop' }[kind];
  if (!verb) throw new Error('Unknown Hostinger action');
  if (!/^\d+$/.test(String(id))) throw new Error('Say which VPS (its number)');
  await call(token, 'POST', `/api/vps/v1/virtual-machines/${id}/${verb}`);
  return `VPS ${id}: ${verb} requested.`;
}

module.exports = { test, overview, act };
