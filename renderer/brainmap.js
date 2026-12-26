// Draws the cloud: a small force layout, then a slow turn. window.show(map, lit) is called by the app.
(() => {
  const C = { fact: ['Facts', '#59c8ff'], person: ['People', '#ffb84a'], day: ['Days', '#8f9dff'], story: ['Your stories', '#ff8fb1'], note: ['Notes', '#43d996'], file: ['Files', '#9fb3c8'], skill: ['What you taught me', '#ffe27a'], project: ['Projects', '#ff7d5c'] };
  const cv = document.getElementById('c'), g = cv.getContext('2d'), $ = id => document.getElementById(id), still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let N = [], L = [], lit = new Set(), ax = 0.25, ay = 0, zoom = 1, heat = 0, drag = null, W = 0, H = 0, at = [];
  const size = () => { const d = devicePixelRatio || 1; W = innerWidth; H = innerHeight; cv.width = W * d; cv.height = H * d; g.setTransform(d, 0, 0, d, 0, 0); };
  addEventListener('resize', size); size();
  function step() {   // pulls joined points together, pushes the rest apart (each against a sample: fast with 900)
    for (const [a, b] of L) { const p = N[a], q = N[b]; for (const k of ['x', 'y', 'z']) { const d = (q[k] - p[k]) * 0.02 * heat; p[k] += d; q[k] -= d; } }
    for (const p of N) for (let i = 0; i < 24; i++) { const q = N[(Math.random() * N.length) | 0]; if (q === p) continue; const dx = p.x - q.x, dy = p.y - q.y, dz = p.z - q.z, r = dx * dx + dy * dy + dz * dz + 60; const f = 900 / r / Math.sqrt(r) * heat * 6; p.x += dx * f; p.y += dy * f; p.z += dz * f; }
    for (const p of N) { const r = Math.hypot(p.x, p.y, p.z); if (r > 330) { const k = 330 / r; p.x *= k; p.y *= k; p.z *= k; } }
    heat *= 0.985;
  }
  function draw() {
    if (heat > 0.05) step(); if (!drag && !still) ay += 0.0012;
    const cx = W / 2, cy = H / 2, S = Math.min(W, H) / 760 * zoom, ca = Math.cos(ay), sa = Math.sin(ay), cb = Math.cos(ax), sb = Math.sin(ax), any = lit.size > 0;
    at = N.map(p => { p.f = (p.f || 1) + ((lit.has(p.id) ? 0.45 : 1) - (p.f || 1)) * (still ? 1 : 0.06); const X = p.x * p.f, Y = p.y * p.f, Z = p.z * p.f, x = X * ca - Z * sa, z = X * sa + Z * ca, y = Y * cb - z * sb, zz = Y * sb + z * cb, k = 700 / (700 + zz); return { x: cx + x * k * S, y: cy + y * k * S, k, z: zz, p }; });
    g.clearRect(0, 0, W, H); g.lineWidth = 1;
    for (const [a, b] of L) { const on = lit.has(a) && lit.has(b); g.strokeStyle = on ? 'rgba(234,244,255,.55)' : any ? 'rgba(120,150,180,.05)' : 'rgba(120,150,180,.16)'; g.beginPath(); g.moveTo(at[a].x, at[a].y); g.lineTo(at[b].x, at[b].y); g.stroke(); }
    for (const o of [...at].sort((a, b) => b.z - a.z)) { const on = lit.has(o.p.id), r = (on ? 7 : 3.4) * o.k * Math.sqrt(S); g.globalAlpha = any && !on ? 0.18 : Math.max(0.35, Math.min(1, o.k)); g.fillStyle = (C[o.p.kind] || C.file)[1]; g.beginPath(); g.arc(o.x, o.y, Math.max(1, r), 0, 7); g.fill(); }
    g.globalAlpha = 1; g.font = '500 14px Urbanist, "Segoe UI", sans-serif'; const put = [];
    for (const o of at.filter(o => lit.has(o.p.id)).slice(0, 14)) { const t = o.p.label.length > 44 ? o.p.label.slice(0, 43) + '…' : o.p.label, w = g.measureText(t).width; let y = o.y + 5; while (put.some(b => Math.abs(b.y - y) < 19 && b.x < o.x + 12 + w && b.x + b.w > o.x + 12)) y += 19; put.push({ x: o.x + 12, y, w }); g.fillStyle = 'rgba(10,15,23,.8)'; g.fillRect(o.x + 8, y - 14, w + 8, 19); g.fillStyle = '#eaf4ff'; g.fillText(t, o.x + 12, y); }
    requestAnimationFrame(draw);
  }
  const open = n => { const b = $('one'); b.hidden = !n; if (!n) return; b.textContent = ''; const h = document.createElement('h2'), s = document.createElement('small'), p = document.createElement('p'); h.textContent = n.label; s.textContent = (C[n.kind] || C.file)[0]; p.textContent = n.text && n.text !== n.label ? n.text : ''; b.append(h, s, p); };
  cv.onpointerdown = e => { drag = { x: e.clientX, y: e.clientY, m: 0 }; cv.setPointerCapture(e.pointerId); };
  cv.onpointermove = e => { if (!drag) return; const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.m += Math.abs(dx) + Math.abs(dy); ay -= dx * 0.005; ax = Math.max(-1.4, Math.min(1.4, ax - dy * 0.005)); drag.x = e.clientX; drag.y = e.clientY; };
  cv.onpointerup = e => { const c = drag && drag.m < 5; drag = null; if (!c) return; let b = null, d = 18; for (const o of at) { const r = Math.hypot(o.x - e.clientX, o.y - e.clientY); if (r < d) { d = r; b = o.p; } } open(b); };
  addEventListener('wheel', e => { zoom = Math.max(0.5, Math.min(4, zoom * (e.deltaY < 0 ? 1.1 : 0.9))); }, { passive: true });
  $('find').oninput = e => { const q = e.target.value.trim().toLowerCase(); lit = new Set(q.length > 1 ? N.filter(n => (n.label + ' ' + n.text).toLowerCase().includes(q)).map(n => n.id) : []); };
  window.show = (map, on = []) => {
    if (map) { N = map.nodes.map((n, i) => { const a = i * 2.39996, y = 1 - 2 * (i + 0.5) / map.nodes.length, r = Math.sqrt(1 - y * y); return { ...n, x: Math.cos(a) * r * 260, y: y * 260, z: Math.sin(a) * r * 260 }; }); L = map.links; heat = 1; for (let i = 0; i < 40; i++) step();
      $('count').textContent = `${N.length} things`; $('kinds').textContent = ''; for (const k of Object.keys(C)) { const n = N.filter(x => x.kind === k).length; if (!n) continue; const s = document.createElement('span'); s.style.setProperty('--c', C[k][1]); s.textContent = `${C[k][0]} ${n}`; $('kinds').append(s); } }
    lit = new Set(on); open(on.length === 1 ? N[on[0]] : null); return N.length;
  };
  requestAnimationFrame(draw);
})();
