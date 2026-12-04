/* Obsidian-style graph page of one base: the global graph with filters, groups,
   display and force settings, and a note panel with the local graph of the open note.
   The page data is inlined by build.py; note texts come from notes-<base>.json (D.notes). */
{
'use strict';
const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const href = id => '#/n/' + encodeURIComponent(id).replace(/%2F/g, '/');
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const plural = (n, a, b, c) => { const m = n % 100, k = n % 10; return m > 10 && m < 20 ? c : k === 1 ? a : k > 1 && k < 5 ? b : c; };
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

const D = JSON.parse($('#og-data').textContent);
const ACC = D.base.color;
const N = D.nodes.map((n, i) => Object.assign(n, {i, nb: new Set(), out: [], inn: []}));
D.links.forEach(([a, b, d]) => {
  N[a].nb.add(b); N[b].nb.add(a);
  if (d & 1) { N[a].out.push(b); N[b].inn.push(a); }
  if (d & 2) { N[b].out.push(a); N[a].inn.push(b); }
});
const byId = new Map(N.map(n => [n.id, n.i]));
const groups = D.groups.map(g => Object.assign({}, g, {on: true, count: N.filter(n => !n.h && n.f === g.f).length}));
const gOf = new Map(groups.map(g => [g.f, g]));
const SERVICE_COLOR = '#6b6f78';

// Settings of the global graph; the panel inputs write here through data-s.
const S = {service: false, orphans: true, arrows: false, text: 1.35, size: 1, width: 1, center: 0.05, repel: 420, link: 1, dist: 90};
// The local graph labels only the open note until it is zoomed in or hovered, so dense neighbourhoods stay readable.
const SL = {service: false, arrows: true, text: 1.25, size: 0.9, width: 1, center: 0.08, repel: 240, link: 1, dist: 66};

/* ---------- graph: force simulation, camera, pointer input, drawing ---------- */
class Graph {
  constructor(cv, o) {
    this.cv = cv; this.ctx = cv.getContext('2d'); this.o = o; this.S = o.S;
    this.nodes = []; this.links = []; this.adj = []; this.pos = new Map(); this.idx = new Map();
    // insetL/T/R: canvas strips covered by the title block or the note panel; the graph is fitted beside them.
    this.k = 1; this.tx = 0; this.ty = 0; this.cam = null; this.auto = true; this.insetL = 0; this.insetT = 0; this.insetR = 0;
    this.alpha = 0; this.alphaTarget = 0; this.hover = -1; this.sel = -1; this.hl = 0; this.match = null;
    this.raf = 0; this.W = 0; this.H = 0; this.dpr = 1; this.ptrs = new Map(); this.drag = null;
    new ResizeObserver(() => this.resize()).observe(cv);
    this.bind();
  }
  resize() {
    const r = this.cv.getBoundingClientRect();
    if (!r.width || !r.height) return;
    this.dpr = Math.min(devicePixelRatio || 1, 2); this.W = r.width; this.H = r.height;
    this.cv.width = Math.round(r.width * this.dpr); this.cv.height = Math.round(r.height * this.dpr);
    if (this.o.layout) this.o.layout();
    if (this.auto) this.fit(false);
    this.wake();
  }
  // ids: note indices to show; links: [a, b, dir] in note indices; pin: a note held at the centre.
  set(ids, links, pin) {
    const old = this.pos;
    this.idx = new Map(ids.map((i, k) => [i, k]));
    this.nodes = ids.map((i, k) => {
      const p = old.get(i), ang = k * 2.39996, rad = 9 * Math.sqrt(k + 0.5);
      return {i, n: N[i], x: p ? p.x : Math.cos(ang) * rad, y: p ? p.y : Math.sin(ang) * rad, vx: 0, vy: 0, fx: null, fy: null, deg: 0};
    });
    this.links = []; this.adj = this.nodes.map(() => []);
    for (const [a, b, d] of links) {
      const s = this.idx.get(a), t = this.idx.get(b);
      if (s === undefined || t === undefined) continue;
      this.links.push({s, t, d}); this.nodes[s].deg++; this.nodes[t].deg++; this.adj[s].push(t); this.adj[t].push(s);
    }
    for (const l of this.links) { const cs = this.nodes[l.s].deg, ct = this.nodes[l.t].deg; l.k = 1 / Math.min(cs, ct); l.bias = cs / (cs + ct); }
    if (pin !== undefined && this.idx.has(pin)) { const n = this.nodes[this.idx.get(pin)]; n.x = n.fx = 0; n.y = n.fy = 0; }
    this.pos = new Map(this.nodes.map(n => [n.i, n]));
    this.hover = -1;
    this.heat(1);
  }
  heat(a) {
    this.alpha = Math.max(this.alpha, a);
    if (reduce && !this.alphaTarget) {
      for (let t = 0; t < 320 && this.alpha > 0.001; t++) this.tick();
      this.alpha = 0;
      if (this.auto) Object.assign(this, this.fitCam());
    }
    this.wake();
  }
  // One step of a d3-style simulation: springs on links, repulsion between all nodes, pull to the centre.
  tick() {
    const S = this.S, ns = this.nodes;
    const a = (this.alpha += (this.alphaTarget - this.alpha) * 0.0228);
    for (const l of this.links) {
      const s = ns[l.s], t = ns[l.t];
      let dx = t.x + t.vx - s.x - s.vx || (Math.random() - 0.5) * 1e-3, dy = t.y + t.vy - s.y - s.vy || (Math.random() - 0.5) * 1e-3;
      const d = Math.sqrt(dx * dx + dy * dy), f = (d - S.dist) / d * a * S.link * l.k;
      dx *= f; dy *= f;
      t.vx -= dx * l.bias; t.vy -= dy * l.bias; s.vx += dx * (1 - l.bias); s.vy += dy * (1 - l.bias);
    }
    const R = S.repel * a;
    for (let i = 0; i < ns.length; i++) {
      const p = ns[i];
      for (let j = i + 1; j < ns.length; j++) {
        const q = ns[j];
        let dx = q.x - p.x, dy = q.y - p.y, d2 = dx * dx + dy * dy;
        if (d2 < 1) { dx = Math.random() - 0.5; dy = Math.random() - 0.5; d2 = 1; }
        if (d2 < 100) d2 = Math.sqrt(100 * d2);
        const w = R / d2;
        p.vx -= dx * w; p.vy -= dy * w; q.vx += dx * w; q.vy += dy * w;
      }
    }
    const c = S.center * a;
    for (const n of ns) {
      if (n.fx !== null) { n.x = n.fx; n.y = n.fy; n.vx = n.vy = 0; continue; }
      n.vx = (n.vx - n.x * c) * 0.6; n.vy = (n.vy - n.y * c) * 0.6;
      n.x += n.vx; n.y += n.vy;
    }
  }
  rad(n) { return this.S.size * (3 + Math.sqrt(n.deg) * 1.8) + (this.o.local && n.i === this.sel ? 3 : 0); }
  color(n) { return n.n.h ? SERVICE_COLOR : (gOf.get(n.n.f) || {color: '#8a8f98'}).color; }
  sx(n) { return this.W / 2 + this.tx + n.x * this.k; }
  sy(n) { return this.H / 2 + this.ty + n.y * this.k; }
  fitCam() {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const n of this.nodes) { const r = this.rad(n) + 14; x0 = Math.min(x0, n.x - r); x1 = Math.max(x1, n.x + r); y0 = Math.min(y0, n.y - r); y1 = Math.max(y1, n.y + r + 10); }
    if (!this.nodes.length) return {k: 1, tx: 0, ty: 0};
    const w = this.W - this.insetL - this.insetR, h = this.H - this.insetT, pad = this.o.local ? 16 : 48;
    const k = clamp(Math.min((w - pad * 2) / Math.max(1, x1 - x0), (h - pad * 2) / Math.max(1, y1 - y0)), 0.15, this.o.local ? 1.6 : 2);
    return {k, tx: this.insetL + w / 2 - this.W / 2 - (x0 + x1) / 2 * k, ty: this.insetT + h / 2 - this.H / 2 - (y0 + y1) / 2 * k};
  }
  fit(animate = true) {
    this.auto = true;
    const c = this.fitCam();
    if (animate && !reduce) this.cam = c; else { Object.assign(this, c); this.cam = null; }
    this.wake();
  }
  focusOn(i, k) {
    const n = this.pos.get(i); if (!n) return;
    this.auto = false; k = k || Math.max(this.k, 1.3);
    this.cam = {k, tx: this.insetL + (this.W - this.insetL - this.insetR) / 2 - this.W / 2 - n.x * k, ty: this.insetT + (this.H - this.insetT) / 2 - this.H / 2 - n.y * k};
    if (reduce) { Object.assign(this, this.cam); this.cam = null; }
    this.wake();
  }
  // Pans only when the node sits outside the visible part of the canvas.
  reveal(i) {
    const n = this.pos.get(i); if (!n || !this.W) return;
    const x = this.sx(n), y = this.sy(n), m = 60;
    if (x < this.insetL + m || x > this.W - this.insetR - m || y < this.insetT + m || y > this.H - m) this.focusOn(i, this.k);
  }
  at(mx, my) {
    let best = -1, bd = Infinity;
    this.nodes.forEach((n, j) => {
      const r = this.rad(n) * this.k + 6, d = (this.sx(n) - mx) ** 2 + (this.sy(n) - my) ** 2;
      if (d < r * r && d < bd) { bd = d; best = j; }
    });
    return best;
  }
  zoomAt(x, y, f) {
    const k = clamp(this.k * f, 0.12, 6); f = k / this.k;
    this.tx = x - this.W / 2 - (x - this.W / 2 - this.tx) * f;
    this.ty = y - this.H / 2 - (y - this.H / 2 - this.ty) * f;
    this.k = k; this.auto = false; this.cam = null; this.wake();
  }
  pinch() { const [a, b] = [...this.ptrs.values()]; return {d: Math.hypot(a[0] - b[0], a[1] - b[1]) || 1, m: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]}; }
  setHover(h) {
    if (h === this.hover) return;
    this.hover = h; this.cv.style.cursor = h >= 0 ? 'pointer' : '';
    this.wake();
  }
  bind() {
    const cv = this.cv;
    const pt = e => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    cv.addEventListener('pointerdown', e => {
      const [x, y] = pt(e);
      cv.setPointerCapture(e.pointerId); this.ptrs.set(e.pointerId, [x, y]);
      if (this.ptrs.size === 2) { this.release(); this.drag = {pinch: this.pinch()}; return; }
      if (this.ptrs.size > 2) return;
      const h = this.at(x, y);
      this.drag = {x0: x, y0: y, x, y, node: h, moved: 0};
      if (h >= 0) {
        const n = this.nodes[h];
        this.drag.pinned = n.fx !== null; n.fx = n.x; n.fy = n.y;
        this.alphaTarget = 0.3; this.heat(0.3);
        if (e.pointerType !== 'mouse') this.setHover(h);
      }
      cv.classList.add('grabbing');
    });
    cv.addEventListener('pointermove', e => {
      const [x, y] = pt(e), d = this.drag;
      if (this.ptrs.has(e.pointerId)) this.ptrs.set(e.pointerId, [x, y]);
      if (d && d.pinch) {
        if (this.ptrs.size !== 2) return;
        const q = this.pinch();
        this.zoomAt(q.m[0], q.m[1], q.d / d.pinch.d);
        this.tx += q.m[0] - d.pinch.m[0]; this.ty += q.m[1] - d.pinch.m[1];
        d.pinch = q; return;
      }
      if (d) {
        d.moved = Math.max(d.moved, Math.hypot(x - d.x0, y - d.y0));
        if (d.node >= 0) { const n = this.nodes[d.node]; n.fx = (x - this.W / 2 - this.tx) / this.k; n.fy = (y - this.H / 2 - this.ty) / this.k; }
        else if (d.moved > 3) { this.tx += x - d.x; this.ty += y - d.y; this.auto = false; this.cam = null; }
        d.x = x; d.y = y; this.wake(); return;
      }
      if (e.pointerType === 'mouse') this.setHover(this.at(x, y));
    });
    const end = e => {
      this.ptrs.delete(e.pointerId); cv.classList.remove('grabbing');
      const d = this.drag;
      if (!d) return;
      if (d.pinch) {
        if (this.ptrs.size === 1) { const [[x, y]] = [...this.ptrs.values()]; this.drag = {x0: x, y0: y, x, y, node: -1, moved: 99}; }
        else this.drag = null;
        return;
      }
      this.drag = null;
      if (d.node >= 0) {
        const n = this.nodes[d.node];
        if (!d.pinned) n.fx = n.fy = null;
        this.alphaTarget = 0;
        if (d.moved < 6 && e.type === 'pointerup') this.o.onOpen(n.i);
      }
      if (e.pointerType !== 'mouse') this.setHover(-1);
      this.wake();
    };
    cv.addEventListener('pointerup', end);
    cv.addEventListener('pointercancel', end);
    cv.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse' && !this.drag) this.setHover(-1); });
    cv.addEventListener('wheel', e => {
      e.preventDefault();
      const [x, y] = pt(e);
      this.zoomAt(x, y, Math.exp(-e.deltaY * (e.deltaMode ? 0.05 : e.ctrlKey ? 0.01 : 0.0016)));
    }, {passive: false});
  }
  release() {
    const d = this.drag;
    if (d && d.node >= 0) { const n = this.nodes[d.node]; if (n && !d.pinned) n.fx = n.fy = null; this.alphaTarget = 0; }
    this.drag = null;
  }
  wake() { if (!this.raf) this.raf = requestAnimationFrame(() => this.frame()); }
  frame() {
    this.raf = 0;
    let busy = false;
    if ((this.alpha > 0.001 || this.alphaTarget > 0) && (!reduce || this.alphaTarget > 0)) { this.tick(); busy = true; }
    if (this.auto && busy && !this.drag) this.cam = this.fitCam();
    if (this.cam) {
      const c = this.cam, e = 0.14;
      this.k += (c.k - this.k) * e; this.tx += (c.tx - this.tx) * e; this.ty += (c.ty - this.ty) * e;
      if (Math.abs(c.k - this.k) < 1e-3 && Math.abs(c.tx - this.tx) < 0.5 && Math.abs(c.ty - this.ty) < 0.5) { this.k = c.k; this.tx = c.tx; this.ty = c.ty; this.cam = null; }
      else busy = true;
    }
    const want = this.hover >= 0 ? 1 : 0;
    if (Math.abs(want - this.hl) > 0.01) { this.hl += (want - this.hl) * (reduce ? 1 : 0.2); busy = true; } else this.hl = want;
    this.draw();
    if (busy) this.wake();
  }
  draw() {
    const {ctx, W, H, k, S} = this;
    if (!W) return;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    const ns = this.nodes, hv = this.hover, hl = this.hl, m = this.match;
    const near = hv >= 0 ? new Set([hv, ...this.adj[hv]]) : null;
    const lw = S.width * clamp(k, 0.6, 1.6);
    ctx.lineCap = 'round';
    // links, highlighted ones last so they sit on top
    const hot = [];
    for (const l of this.links) {
      const s = ns[l.s], t = ns[l.t];
      if (hv >= 0 && (l.s === hv || l.t === hv)) { hot.push(l); continue; }
      let al = 0.2 * (1 - 0.7 * hl);
      if (m && !(m.has(s.n.i) && m.has(t.n.i))) al *= 0.3;
      ctx.strokeStyle = 'rgba(160,166,180,' + al.toFixed(3) + ')'; ctx.fillStyle = ctx.strokeStyle; ctx.lineWidth = lw;
      this.line(l, s, t, lw);
    }
    ctx.globalAlpha = 0.25 + 0.75 * hl; ctx.strokeStyle = ACC; ctx.fillStyle = ACC; ctx.lineWidth = lw * 1.6;
    for (const l of hot) this.line(l, ns[l.s], ns[l.t], lw * 1.6);
    ctx.globalAlpha = 1;
    // nodes
    ns.forEach((n, j) => {
      const x = this.sx(n), y = this.sy(n), r = this.rad(n) * k;
      if (x < -60 || x > W + 60 || y < -60 || y > H + 60) return;
      let al = 1;
      if (near && !near.has(j)) al = 1 - 0.78 * hl;
      if (m && !m.has(n.n.i)) al *= 0.22;
      const cur = n.i === this.sel;
      ctx.globalAlpha = al;
      ctx.fillStyle = j === hv || (cur && this.o.local) ? ACC : this.color(n);
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
      if (cur) { ctx.strokeStyle = ACC; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(x, y, r + 4, 0, Math.PI * 2); ctx.stroke(); }
    });
    // labels in screen space: fade in with zoom, always on for the hovered neighbourhood and matches
    const base = clamp((k - S.text) / 0.35, 0, 1);
    const fs = Math.round(clamp(11 * Math.sqrt(k), 10, 14));
    ctx.font = '500 ' + fs + 'px Onest, system-ui, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'top'; ctx.lineJoin = 'round'; ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(27,27,31,.9)';
    ns.forEach((n, j) => {
      let al = base;
      if (near) al = near.has(j) ? Math.max(base, hl) : base * (1 - 0.8 * hl);
      if (m) al = m.has(n.n.i) ? Math.max(al, 0.9) : al * 0.25;
      if (j === hv || n.i === this.sel) al = 1;
      if (al < 0.03) return;
      const x = this.sx(n), y = this.sy(n) + this.rad(n) * k + 4;
      if (x < -200 || x > W + 200 || y < -40 || y > H + 20) return;
      ctx.globalAlpha = al; ctx.fillStyle = j === hv ? '#ffffff' : '#d4d6dc';
      ctx.strokeText(n.n.t, x, y); ctx.fillText(n.n.t, x, y);
    });
    ctx.globalAlpha = 1;
  }
  line(l, s, t, lw) {
    const ctx = this.ctx, x1 = this.sx(s), y1 = this.sy(s), x2 = this.sx(t), y2 = this.sy(t);
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
    if (!this.S.arrows) return;
    if (l.d & 1) this.arrow(x1, y1, x2, y2, this.rad(t) * this.k, lw);
    if (l.d & 2) this.arrow(x2, y2, x1, y1, this.rad(s) * this.k, lw);
  }
  arrow(x1, y1, x2, y2, r, lw) {
    const dx = x2 - x1, dy = y2 - y1, L = Math.hypot(dx, dy);
    if (L < r + 10) return;
    const ux = dx / L, uy = dy / L, ex = x2 - ux * (r + 1), ey = y2 - uy * (r + 1), s = 3 + lw * 1.5;
    const ctx = this.ctx;
    ctx.beginPath(); ctx.moveTo(ex, ey);
    ctx.lineTo(ex - ux * s * 1.8 - uy * s, ey - uy * s * 1.8 + ux * s);
    ctx.lineTo(ex - ux * s * 1.8 + uy * s, ey - uy * s * 1.8 - ux * s);
    ctx.closePath(); ctx.fill();
  }
}

/* ---------- global graph and its controls ---------- */
const G1 = new Graph($('#og'), {S, onOpen: i => go(i), layout: () => setInset()});
function rebuild() {
  let ids = N.filter(n => (S.service || !n.h) && (n.h || gOf.get(n.f).on)).map(n => n.i);
  const set = new Set(ids);
  const links = D.links.filter(([a, b]) => set.has(a) && set.has(b));
  if (!S.orphans) { const has = new Set(); links.forEach(([a, b]) => { has.add(a); has.add(b); }); ids = ids.filter(i => has.has(i)); }
  G1.set(ids, links);
}
function groupUI() {
  $('#ogLegend').innerHTML = groups.map((g, k) => '<button type="button" class="og-chip" data-g="' + k + '" aria-pressed="' + g.on + '"><i style="background:' + g.color + '"></i>' + esc(g.name) + ' <em>' + g.count + '</em></button>').join('');
  $('#ogGroups').innerHTML = groups.map((g, k) => '<div class="og-grp"><input type="color" value="' + g.color + '" data-gc="' + k + '" aria-label="Цвет группы ' + esc(g.name) + '"><label><input type="checkbox" data-g="' + k + '"' + (g.on ? ' checked' : '') + '> <code>path:"' + esc(g.f || '/') + '"</code></label><em>' + g.count + '</em></div>').join('');
}
function toggleGroup(k) { groups[k].on = !groups[k].on; groupUI(); rebuild(); }
$('#ogLegend').addEventListener('click', e => { const b = e.target.closest('[data-g]'); if (b) toggleGroup(+b.dataset.g); });
$('#ogGroups').addEventListener('change', e => { if (e.target.dataset.g !== undefined) toggleGroup(+e.target.dataset.g); });
$('#ogGroups').addEventListener('input', e => {
  if (e.target.dataset.gc === undefined) return;
  groups[+e.target.dataset.gc].color = e.target.value;
  $('#ogLegend [data-g="' + e.target.dataset.gc + '"] i').style.background = e.target.value;
  G1.wake(); G2.wake();
});
const FORCES = new Set(['center', 'repel', 'link', 'dist']);
document.querySelectorAll('#ogSet [data-s]').forEach(inp => {
  const key = inp.dataset.s, out = inp.parentElement.querySelector('output');
  const show = () => { if (out) out.textContent = (+inp.value).toLocaleString('ru-RU', {maximumFractionDigits: 3}); };
  show();
  inp.addEventListener('input', () => {
    S[key] = inp.type === 'checkbox' ? inp.checked : +inp.value; show();
    if (key === 'service' || key === 'orphans') { rebuild(); if (cur >= 0) buildLocal(); }
    else if (FORCES.has(key)) G1.heat(0.5);
    else G1.wake();
  });
});
const setBtn = $('#ogSetBtn'), setPanel = $('#ogSet');
const showSettings = on => { setPanel.hidden = !on; setBtn.setAttribute('aria-expanded', String(on)); };
setBtn.addEventListener('click', () => showSettings(setPanel.hidden));
$('#ogFit').addEventListener('click', () => G1.fit());
$('#ogAnim').addEventListener('click', () => { G1.pos = new Map(); G1.auto = true; rebuild(); });

const filter = $('#ogFilter');
let matches = [];
filter.addEventListener('input', () => {
  const q = filter.value.trim().toLowerCase();
  matches = q ? N.filter(n => (n.t + ' ' + (n.al || []).join(' ') + ' ' + n.rel).toLowerCase().includes(q) && G1.pos.has(n.i)).map(n => n.i) : [];
  G1.match = q ? new Set(matches) : null;
  $('#ogFound').textContent = q ? matches.length + ' ' + plural(matches.length, 'узел', 'узла', 'узлов') : '';
  G1.wake();
});
filter.addEventListener('keydown', e => {
  if (e.key === 'Enter' && matches.length) { e.preventDefault(); go(matches[0]); }
  if (e.key === 'Escape') { e.stopPropagation(); filter.value = ''; filter.dispatchEvent(new Event('input')); filter.blur(); }
});

/* ---------- note panel with the local graph ---------- */
const note = $('#note'), nBody = $('#nBody'), depthIn = $('#depth');
const G2 = new Graph($('#local'), {S: SL, local: true, onOpen: i => go(i)});
let cur = -1, docs = null, docsP = null, lastFocus = null, mmdSeq = 0;
const go = i => { location.hash = href(N[i].id).slice(1); };
const wide = () => innerWidth >= 1000;
// Wide screens keep the graph right of the title block, narrow ones below it; an open panel takes the right side.
function setInset() {
  const open = note.classList.contains('on'), w = wide(), head = $('.og-head').getBoundingClientRect(), cv = $('#og').getBoundingClientRect();
  G1.insetR = open && w ? note.offsetWidth : 0;
  G1.insetL = !open && w ? Math.max(0, head.right - cv.left + 24) : 0;
  G1.insetT = !open && !w ? Math.max(0, head.bottom - cv.top + 8) : 0;
}

function buildLocal() {
  const depth = +depthIn.value, ids = new Set([cur]);
  let front = [cur];
  for (let d = 0; d < depth; d++) {
    const next = [];
    for (const a of front) for (const b of N[a].nb) if (!ids.has(b) && (S.service || !N[b].h)) { ids.add(b); next.push(b); }
    front = next;
  }
  const links = D.links.filter(([a, b]) => ids.has(a) && ids.has(b));
  G2.pos = new Map(); G2.sel = cur; G2.auto = true;
  G2.set([...ids], links, cur);
  $('#nNb').textContent = (ids.size - 1) + ' ' + plural(ids.size - 1, 'сосед', 'соседа', 'соседей');
}
depthIn.addEventListener('input', () => { $('#depthOut').textContent = depthIn.value; if (cur >= 0) buildLocal(); });

function script(src) {
  return new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => no(new Error('не загрузился ' + src)); document.head.appendChild(s); });
}
// Same markdown and Mermaid setup as the reader of the main page.
let markedP = null, mermaidP = null;
const loadMarked = () => markedP || (markedP = script('https://cdn.jsdelivr.net/npm/marked@12.0.2/marked.min.js'));
const loadMermaid = () => mermaidP || (mermaidP = script('https://cdn.jsdelivr.net/npm/mermaid@10.9.1/dist/mermaid.min.js').then(() => {
  window.mermaid.initialize({startOnLoad: false, theme: 'base', securityLevel: 'strict', fontFamily: 'Onest, system-ui, sans-serif',
    themeVariables: {primaryColor: '#e9efff', primaryBorderColor: '#4b5b7c', primaryTextColor: '#141824', lineColor: '#5a6680', secondaryColor: '#fff3d6', tertiaryColor: '#f1f4f9', fontSize: '14px', clusterBkg: '#f1f4fa', clusterBorder: '#c3cbe0', noteBkgColor: '#fff6d8', noteBorderColor: '#e2c66b'},
    flowchart: {curve: 'basis', htmlLabels: true}});
}));
function loadDocs(onProgress) {
  if (docsP) return docsP;
  docsP = fetch(D.notes).then(async r => {
    if (!r.ok) throw new Error('HTTP ' + r.status);
    if (!r.body || !r.body.getReader) return r.json();
    const rd = r.body.getReader(), parts = []; let got = 0;
    for (;;) { const {done, value} = await rd.read(); if (done) break; parts.push(value); got += value.length; onProgress && onProgress(got); }
    const all = new Uint8Array(got); let o = 0; for (const p of parts) { all.set(p, o); o += p.length; }
    return JSON.parse(new TextDecoder().decode(all));
  }).then(d => (docs = d));
  docsP.catch(() => { docsP = null; });
  return docsP;
}
function polish(root) {
  root.querySelectorAll('a[href^="http"]').forEach(a => { a.target = '_blank'; a.rel = 'noopener'; });
  root.querySelectorAll('blockquote').forEach(q => {
    const p = q.querySelector('p'); if (!p) return;
    const m = p.innerHTML.match(/^\s*\[!(\w+)\]\s*([^\n<]*)/); if (!m) return;
    q.classList.add('callout', m[1].toLowerCase());
    p.innerHTML = p.innerHTML.replace(m[0], '<span class="callout-t">' + esc(m[2] || m[1]) + '</span>');
  });
  const blocks = [...root.querySelectorAll('pre > code.language-mermaid')];
  if (!blocks.length) return;
  const holders = blocks.map(code => { const d = document.createElement('div'); d.className = 'mmd wait'; d.textContent = 'Рисую диаграмму…'; d.dataset.src = code.textContent; code.parentElement.replaceWith(d); return d; });
  const fail = d => { d.className = 'mmd err'; d.innerHTML = '<pre><code>' + esc(d.dataset.src) + '</code></pre>'; };
  loadMermaid().then(async () => {
    for (const d of holders) {
      if (!d.isConnected) return;
      try { const {svg} = await window.mermaid.render('mmd' + (++mmdSeq), d.dataset.src); d.classList.remove('wait'); d.innerHTML = svg; }
      catch (e) { fail(d); document.querySelectorAll('body > [id^="dmmd"]').forEach(x => x.remove()); }
    }
  }).catch(() => holders.forEach(fail));
}
function linkLists(n) {
  const li = j => '<a href="' + href(N[j].id) + '"><i style="background:' + (N[j].h ? SERVICE_COLOR : gOf.get(N[j].f).color) + '"></i>' + esc(N[j].t) + '</a>';
  const sort = a => [...a].sort((x, y) => N[x].t.localeCompare(N[y].t, 'ru'));
  $('#nLinks').innerHTML = (n.out.length ? '<div><h4>Ссылается на · ' + n.out.length + '</h4>' + sort(n.out).map(li).join('') + '</div>' : '') +
    (n.inn.length ? '<div><h4>Ссылаются сюда · ' + n.inn.length + '</h4>' + sort(n.inn).map(li).join('') + '</div>' : '');
}
async function openNote(i) {
  const n = N[i];
  if (!note.classList.contains('on')) lastFocus = document.activeElement;
  cur = i; G1.sel = i;
  note.classList.add('on'); note.setAttribute('aria-hidden', 'false');
  document.body.classList.add('noting');
  setInset();
  if (G1.auto) G1.fit(); else G1.reveal(i);
  $('#nCrumb').textContent = [n.h ? 'Служебная' : gOf.get(n.f).name, n.rel].join(' · ');
  $('#nTitle').textContent = n.t;
  $('#nTags').innerHTML = [n.ty, ...(n.tags || [])].filter(Boolean).map(t => '<span>' + esc(t) + '</span>').join('');
  linkLists(n);
  $('#nScroll').scrollTop = 0;
  requestAnimationFrame(buildLocal);
  setTimeout(() => note.querySelector('[data-close]').focus({preventScroll: true}), 60);
  nBody.innerHTML = '<p class="rload">Загружаю тексты базы…</p>';
  try {
    await Promise.all([loadDocs(got => { if (cur === i) nBody.innerHTML = '<p class="rload">Загружаю тексты базы: ' + Math.round(got / 1024) + ' КБ</p>'; }), loadMarked()]);
  } catch (e) { if (cur === i) nBody.innerHTML = '<p class="rload">Не удалось загрузить: ' + esc(e.message) + '</p>'; return; }
  if (cur !== i) return;
  nBody.innerHTML = window.marked.parse(docs[n.id] || '');
  polish(nBody);
}
function closeNote() {
  if (!note.classList.contains('on')) return;
  note.classList.remove('on'); note.setAttribute('aria-hidden', 'true');
  document.body.classList.remove('noting');
  cur = -1; G1.sel = -1; setInset();
  if (G1.auto) G1.fit(); else G1.wake();
  if (location.hash.startsWith('#/n/')) history.replaceState(null, '', location.pathname + location.search);
  if (lastFocus && lastFocus.focus) lastFocus.focus({preventScroll: true});
}
note.addEventListener('click', e => { if (e.target.closest('[data-close]')) closeNote(); });
$('#nFocus').addEventListener('click', () => {
  const i = cur;
  if (!wide()) closeNote();
  $('#ogStage').scrollIntoView({behavior: reduce ? 'auto' : 'smooth', block: 'end'});
  setTimeout(() => G1.focusOn(i, Math.max(G1.k, 1.6)), wide() ? 0 : 380);
});
$('#nCopy').addEventListener('click', async () => {
  const btn = $('#nCopy');
  try { await navigator.clipboard.writeText(location.href); btn.title = 'Ссылка скопирована'; btn.style.color = ACC; setTimeout(() => { btn.style.color = ''; btn.title = 'Скопировать ссылку'; }, 1600); }
  catch (e) { btn.title = 'Не удалось скопировать'; }
});

// #/n/<id> opens a note of this base here; a note of another base opens in the reader of the main page.
function route() {
  const h = location.hash;
  if (h.startsWith('#/n/')) {
    let id; try { id = decodeURIComponent(h.slice(4)); } catch (e) { id = h.slice(4); }
    const i = byId.get(id);
    if (i !== undefined) { openNote(i); return; }
    location.replace('index.html' + h);
    return;
  }
  closeNote();
}
addEventListener('hashchange', route);
addEventListener('resize', () => { setInset(); G1.wake(); });
addEventListener('keydown', e => {
  const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement && document.activeElement.tagName);
  if (e.key === 'Escape') { if (!setPanel.hidden) showSettings(false); else closeNote(); }
  else if (e.key === '/' && !typing) { e.preventDefault(); filter.focus(); }
});

groupUI();
rebuild();
route();
}
