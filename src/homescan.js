// Home devices (#20): finds what is on his own home Wi-Fi, names each device and its brand, and says how to connect
// it to Jarvis (through Home Assistant, the brand's own app login done once by him, or nothing needed).
// Only his home network: private addresses on the network this PC is on (192.168.x.x, 10.x.x.x, 172.16–31.x.x).
// It listens for devices announcing themselves (UPnP/SSDP, mDNS), says a tiny hello to each address so Windows
// learns who is there, and reads the PC's own neighbour list. No passwords tried, no port scans, no changes.
const os = require('os');
const dgram = require('dgram');

const clip = (s, n) => { s = String(s || '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s; };

function isPrivate(ip) {
  const p = String(ip).split('.').map(Number);
  if (p.length !== 4 || p.some(n => !(n >= 0 && n <= 255))) return false;
  return p[0] === 10 || (p[0] === 192 && p[1] === 168) || (p[0] === 172 && p[1] >= 16 && p[1] <= 31);
}
// This PC's home networks (a /24 around each private address). Anything else is refused.
function homeNets(ifaces = os.networkInterfaces()) {
  const out = [];
  for (const [name, list] of Object.entries(ifaces || {})) for (const a of list || []) {
    if (a.family !== 'IPv4' && a.family !== 4) continue;
    if (a.internal || !isPrivate(a.address) || /vethernet|virtualbox|vmware|hyper-v|wsl|docker|vpn|tailscale|zerotier/i.test(name)) continue;
    const base = a.address.split('.').slice(0, 3).join('.');
    if (!out.some(n => n.base === base)) out.push({ base, self: a.address, iface: name });
  }
  return out;
}

// First half of a MAC address -> maker. The brands found in Indian homes most often.
const OUI = {
  '00:12:fb': 'Samsung', '8c:77:12': 'Samsung', 'f4:7b:09': 'Samsung', 'bc:72:b1': 'Samsung', '64:1c:ae': 'Samsung', 'a8:2b:b9': 'Samsung', '78:bd:bc': 'Samsung', 'cc:6e:a4': 'Samsung',
  'a8:23:fe': 'LG', '58:fd:b1': 'LG', '64:99:5d': 'LG', '78:5d:c8': 'LG', '10:68:3f': 'LG', 'c8:08:e9': 'LG',
  'f0:b4:29': 'Xiaomi', '64:09:80': 'Xiaomi', '28:6c:07': 'Xiaomi', '78:11:dc': 'Xiaomi', '50:ec:50': 'Xiaomi', '04:cf:8c': 'Xiaomi',
  'f0:18:98': 'Apple', '3c:22:fb': 'Apple', 'a4:83:e7': 'Apple', 'ac:bc:32': 'Apple', 'dc:a9:04': 'Apple', '88:66:5a': 'Apple',
  'f0:27:2d': 'Amazon', '74:c2:46': 'Amazon', '44:65:0d': 'Amazon', 'fc:65:de': 'Amazon', '68:54:fd': 'Amazon',
  'f4:f5:d8': 'Google', '54:60:09': 'Google', '20:df:b9': 'Google', 'd8:6c:63': 'Google', '1c:f2:9a': 'Google',
  '50:c7:bf': 'TP-Link', 'b0:4e:26': 'TP-Link', '60:32:b1': 'TP-Link', '1c:3b:f3': 'TP-Link', '98:da:c4': 'TP-Link', 'c0:06:c3': 'TP-Link',
  '24:0a:c4': 'Espressif (smart plug or switch)', '84:f3:eb': 'Espressif (smart plug or switch)', 'a4:cf:12': 'Espressif (smart plug or switch)', 'ec:fa:bc': 'Espressif (smart plug or switch)', 'c4:4f:33': 'Espressif (smart plug or switch)',
  'd8:1f:12': 'Tuya (smart device)', '10:5a:17': 'Tuya (smart device)', '68:57:2d': 'Tuya (smart device)',
  '04:5d:4b': 'Sony', 'fc:f1:52': 'Sony', 'ac:9b:0a': 'Sony',
  '94:65:2d': 'OnePlus', 'c0:ee:fb': 'OnePlus', 'e4:46:da': 'Realme/Oppo', '2c:5b:b8': 'Realme/Oppo', 'a4:3d:78': 'Vivo',
  '00:17:88': 'Philips Hue', 'ec:b5:fa': 'Philips Hue', 'b4:e6:2d': 'Wipro (smart light)',
  '44:19:b6': 'Hikvision (camera)', 'bc:ad:28': 'Hikvision (camera)', '3c:ef:8c': 'Dahua (camera)', 'e0:50:8b': 'Dahua (camera)',
  '00:1d:c9': 'Godrej', '88:e9:fe': 'Apple', '00:1a:11': 'Google', '7c:2e:bd': 'Google',
  'e8:48:b8': 'Ezviz (camera)', '9c:8e:cd': 'Amcrest (camera)', 'b8:27:eb': 'Raspberry Pi', 'dc:a6:32': 'Raspberry Pi'
};
const brandOfMac = mac => { const m = String(mac || '').toLowerCase().replace(/-/g, ':'); if (/^.[26ae]:/.test(m)) return 'private address (phone or laptop)'; return OUI[m.slice(0, 8)] || ''; };

// Windows "arp -a" (or Get-NetNeighbor) text -> [{ip, mac}] on the home networks.
function parseNeighbours(text) {
  const out = [];
  for (const line of String(text || '').split(/\r?\n/)) {
    const m = line.match(/(\d+\.\d+\.\d+\.\d+)\s+([0-9a-f]{2}[-:][0-9a-f]{2}[-:][0-9a-f]{2}[-:][0-9a-f]{2}[-:][0-9a-f]{2}[-:][0-9a-f]{2})/i);
    if (!m) continue;
    const ip = m[1], mac = m[2].toLowerCase().replace(/-/g, ':');
    const last = Number(ip.split('.')[3]);
    if (!isPrivate(ip) || last === 255 || last === 0 || mac === 'ff:ff:ff:ff:ff:ff' || /^01:00:5e/.test(mac)) continue;
    if (!out.some(d => d.ip === ip)) out.push({ ip, mac });
  }
  return out;
}

// An SSDP answer (TVs, Chromecast, routers, printers announce themselves) -> its headers.
function parseSsdp(msg) {
  const h = {};
  for (const line of String(msg).split(/\r?\n/).slice(1)) { const i = line.indexOf(':'); if (i > 0) h[line.slice(0, i).trim().toLowerCase()] = line.slice(i + 1).trim(); }
  return h;
}
// The device's own description (UPnP XML): its name, maker and model.
function parseDescription(xml) {
  const tag = t => { const m = String(xml || '').match(new RegExp(`<${t}>([^<]*)</${t}>`, 'i')); return m ? m[1].trim() : ''; };
  return { name: tag('friendlyName'), maker: tag('manufacturer'), model: tag('modelName') || tag('modelDescription'), kindHint: tag('deviceType') };
}

// What kind of thing it is, in plain words.
function kindOf(d) {
  const s = `${d.name || ''} ${d.maker || ''} ${d.model || ''} ${d.kindHint || ''} ${d.brand || ''} ${d.server || ''} ${(d.services || []).join(' ')}`.toLowerCase();
  if (d.router) return 'Wi-Fi router';
  if (/fridge|refrigerat/.test(s)) return 'fridge';
  if (/washer|washing|laundry/.test(s)) return 'washing machine';
  if (/\bac\b|air ?con|aircon|climate/.test(s)) return 'AC';
  if (/camera|hikvision|dahua|ezviz|amcrest|cctv|nvr|dvr/.test(s)) return 'camera';
  if (/chromecast|googlecast|_googlecast|cast/.test(s)) return 'Chromecast or Google TV';
  if (/\btv\b|television|mediarenderer|dial|webos|tizen|bravia|smarttv|_airplay|roku|fire ?tv/.test(s)) return 'TV';
  if (/echo|alexa|_amzn|nest|home mini|speaker|sonos/.test(s)) return 'smart speaker';
  if (/printer|_ipp|_printer|laserjet|epson|canon/.test(s)) return 'printer';
  if (/hue|bulb|light|wipro|_hap/.test(s)) return 'smart light';
  if (/espressif|tuya|plug|switch|shelly|sonoff/.test(s)) return 'smart plug or switch';
  if (/raspberry|home ?assistant|_home-assistant/.test(s)) return 'Home Assistant or a small computer';
  if (/iphone|ipad|android|galaxy|oneplus|realme|oppo|vivo|redmi|pixel|private address/.test(s)) return 'phone or tablet';
  if (/macbook|laptop|desktop|windows|_smb|_workstation/.test(s)) return 'computer';
  return 'device';
}

// How it reaches Jarvis: Home Assistant integration, a one-time brand login, or nothing to do.
const CONNECT = [
  [/chromecast|google tv/i, { how: 'Home Assistant finds it by itself (Google Cast).', ha: 'cast' }],
  [/\bsamsung\b/i, { how: 'Home Assistant: Samsung Smart TV (accept the prompt on the TV once). Samsung fridges and washers: SmartThings login once.', ha: 'samsungtv' }],
  [/\blg\b/i, { how: 'Home Assistant: LG webOS TV (accept on the TV once). LG fridges, ACs and washers: LG ThinQ login once.', ha: 'webostv' }],
  [/sony|bravia/i, { how: 'Home Assistant: Sony Bravia TV (a PIN shows on the TV once).', ha: 'braviatv' }],
  [/xiaomi|mi |redmi/i, { how: 'Home Assistant: Xiaomi Home, with your Mi account login once.', ha: 'xiaomi_miio' }],
  [/tuya|smart life|espressif/i, { how: 'Home Assistant: Tuya / Smart Life, with your Smart Life app login once.', ha: 'tuya' }],
  [/philips hue/i, { how: 'Home Assistant: Philips Hue (press the button on the bridge once).', ha: 'hue' }],
  [/amazon|echo|alexa/i, { how: 'Alexa devices are controlled from the Alexa app; Jarvis can ask Alexa through Home Assistant (Alexa Media Player).', ha: '' }],
  [/tp-link|tapo|kasa/i, { how: 'Home Assistant: TP-Link Tapo/Kasa, with your Tapo login once.', ha: 'tplink' }],
  [/hikvision|dahua|ezviz|camera/i, { how: 'Home Assistant: ONVIF camera, with the camera’s own login once. Viewing only; nothing changes on the camera.', ha: 'onvif' }],
  [/printer/i, { how: 'Home Assistant: IPP printer (ink levels).', ha: 'ipp' }]
];
function connectHint(d) {
  if (/phone|computer|router/.test(d.kind)) return { how: '', ha: '' };
  const s = `${d.brand} ${d.maker} ${d.name} ${d.kind}`;
  for (const [re, hint] of CONNECT) if (re.test(s)) return hint;
  return { how: 'Not sure yet: tell me what it is and I’ll remember it.', ha: '' };
}

// Everything heard -> one list of devices by address, newest names winning.
function merge({ neighbours = [], ssdp = [], mdns = [], gateway = '', self = '', named = {} }) {
  const by = new Map();
  const get = ip => { if (!by.has(ip)) by.set(ip, { ip, mac: '', name: '', brand: '', maker: '', model: '', services: [] }); return by.get(ip); };
  for (const n of neighbours) { const d = get(n.ip); d.mac = n.mac; d.brand = brandOfMac(n.mac); }
  for (const s of ssdp) { const d = get(s.ip); d.server = s.server || d.server; if (s.name) d.name = s.name; if (s.maker) d.maker = s.maker; if (s.model) d.model = s.model; if (s.kindHint) d.kindHint = s.kindHint; }
  for (const m of mdns) { const d = get(m.ip); if (m.name && !d.name) d.name = m.name.replace(/\.local\.?$/, ''); d.services = [...new Set([...d.services, ...(m.services || [])])]; }
  const list = [...by.values()].filter(d => d.ip !== self && isPrivate(d.ip));
  for (const d of list) {
    d.router = d.ip === gateway;
    if (!d.brand && d.maker) d.brand = d.maker;
    if (named[d.mac || d.ip]) d.name = named[d.mac || d.ip];
    d.kind = kindOf(d);
    const c = connectHint(d); d.how = c.how; d.ha = c.ha;
  }
  return list.sort((a, b) => Number(a.ip.split('.')[3]) - Number(b.ip.split('.')[3]));
}

function spoken(list) {
  if (!list.length) return "I couldn't see any other devices on your Wi-Fi.";
  const counts = {};
  for (const d of list) counts[d.kind] = (counts[d.kind] || 0) + 1;
  const parts = Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([k, n]) => n === 1 ? `a ${k}` : `${n} ${k === 'device' ? 'other devices' : k.replace(/(ch|sh|s|x)$/, '$1e') + 's'}`);
  const canJoin = list.filter(d => d.ha).length;
  return `I found ${list.length} devices on your Wi-Fi: ${parts.slice(0, -1).join(', ')}${parts.length > 1 ? ' and ' : ''}${parts[parts.length - 1]}.${canJoin ? ` ${canJoin} can be connected through Home Assistant; the list is in Settings, Home devices.` : ''}`;
}

// --- listening (each part on its own; any can fail) ---
function ssdpSearch({ ms = 3500 } = {}) {
  return new Promise(resolve => {
    const found = []; let sock;
    try { sock = dgram.createSocket({ type: 'udp4', reuseAddr: true }); } catch { return resolve(found); }
    sock.on('message', (msg, rinfo) => { const h = parseSsdp(msg); if (!found.some(f => f.ip === rinfo.address && f.location === h.location)) found.push({ ip: rinfo.address, server: h.server || '', location: h.location || '', st: h.st || '' }); });
    sock.on('error', () => { try { sock.close(); } catch {} resolve(found); });
    sock.bind(0, () => {
      const q = Buffer.from('M-SEARCH * HTTP/1.1\r\nHOST: 239.255.255.250:1900\r\nMAN: "ssdp:discover"\r\nMX: 2\r\nST: ssdp:all\r\n\r\n');
      for (let i = 0; i < 2; i++) setTimeout(() => sock.send(q, 1900, '239.255.255.250', () => {}), i * 600);
    });
    setTimeout(() => { try { sock.close(); } catch {} resolve(found); }, ms);
  });
}
// A tiny empty packet to each address on his home network, so Windows learns who is there (fills its neighbour list).
function hello(base, { self = '' } = {}) {
  return new Promise(resolve => {
    let sock; try { sock = dgram.createSocket('udp4'); } catch { return resolve(); }
    sock.on('error', () => {});
    let i = 1;
    const next = () => { if (i > 254) { setTimeout(() => { try { sock.close(); } catch {} resolve(); }, 1500); return; } const ip = `${base}.${i++}`; if (ip !== self) sock.send(Buffer.alloc(1), 9, ip, () => {}); setImmediate(next); };
    next();
  });
}
async function describe(found, { fetchImpl = fetch } = {}) {
  const out = [];
  for (const f of found.slice(0, 40)) {
    let d = { ip: f.ip, server: f.server };
    if (f.location && isPrivate(new URL(f.location, 'http://x').hostname)) {
      try { const r = await fetchImpl(f.location, { signal: AbortSignal.timeout(2500) }); if (r.ok) d = { ...d, ...parseDescription(await r.text()) }; } catch {}
    }
    out.push(d);
  }
  return out;
}

module.exports = { isPrivate, homeNets, brandOfMac, parseNeighbours, parseSsdp, parseDescription, kindOf, connectHint, merge, spoken, ssdpSearch, hello, describe, OUI };
