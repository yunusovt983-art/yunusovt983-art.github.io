{
'use strict';
const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const href = id => '#/n/' + encodeURIComponent(id).replace(/%2F/g, '/');
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const FOLDERS = [['', 'Карта входа'], ['Architecture', 'Архитектура'], ['Concepts', 'Понятия'], ['Crates', 'Крейты'], ['Indexes', 'Индексы'], ['Deep Dives', 'Глубокие разборы'], ['DDD', 'DDD'], ['Research', 'Исследования'], ['Sources', 'Источники']];
const FNAME = Object.fromEntries(FOLDERS);
const plural = (n, a, b, c) => { const m = n % 100, k = n % 10; return m > 10 && m < 20 ? c : k === 1 ? a : k > 1 && k < 5 ? b : c; };

let G = null, nodes = [], edges = [], adj = [], byId = new Map(), colors = [];
let docs = null, docsPromise = null, back = null;

/* ---------- data ---------- */
fetch('graph.json?v=20b38f6104').then(r => r.json()).then(init).catch(err => {
  $('#loader').innerHTML = 'Не удалось загрузить граф: ' + esc(err.message);
});

function init(g) {
  G = g;
  colors = g.bases.map(b => b.color);
  g.nodes.forEach((n, i) => { n.i = i; byId.set(n.id, i); });
  nodes = g.nodes.filter(n => !n.h);
  adj = g.nodes.map(() => []);
  edges = g.edges.map(([a, b]) => { adj[a].push(b); adj[b].push(a); return [a, b]; });
  counters();
  legend();
  cards();
  layers();
  phases();
  hubs();
  catalog();
  const plan = g.nodes.find(n => n.t === 'План реализации фабрики кода');
  if (plan) $('#planLink').href = href(plan.id);
  const d = new Date(g.stats.built + 'T12:00:00');
  $('#buildInfo').textContent = 'Сайт собран ' + d.toLocaleDateString('ru-RU', {day: 'numeric', month: 'long', year: 'numeric'}) + ' из папки DB/ генератором site/build.py: ' + g.stats.notes + ' ' + plural(g.stats.notes, 'заметка', 'заметки', 'заметок') + ', ' + g.stats.links + ' ' + plural(g.stats.links, 'ссылка', 'ссылки', 'ссылок') + '.';
  Graph.start();
  route();
}

function counters() {
  const s = G.stats, vals = {notes: s.notes, edges: s.edges, diagrams: s.diagrams};
  const words = {notes: ['заметка', 'заметки', 'заметок'], edges: ['связь', 'связи', 'связей'], diagrams: ['диаграмма', 'диаграммы', 'диаграмм']};
  document.querySelectorAll('[data-word]').forEach(el => { const k = el.dataset.word; el.textContent = plural(vals[k], ...words[k]); });
  document.querySelectorAll('[data-count]').forEach(el => {
    const to = vals[el.dataset.count];
    if (reduce) { el.textContent = to.toLocaleString('ru-RU'); return; }
    const t0 = performance.now();
    const step = t => { const k = Math.min(1, (t - t0) / 1800), e = 1 - Math.pow(1 - k, 4); el.textContent = Math.round(to * e).toLocaleString('ru-RU'); if (k < 1) requestAnimationFrame(step); };
    requestAnimationFrame(step);
  });
}

/* ---------- 3D graph ---------- */
const Graph = (() => {
  const cv = $('#graph'), ctx = cv.getContext('2d'), st = $('#stars'), sctx = st.getContext('2d');
  const hero = $('.hero'), tip = $('#tip'), copy = $('.hero-copy');
  let W = 0, H = 0, dpr = 1, P = [], N = 0, R = 1;
  let ry = 0.6, rx = -0.22, vy = 0, vx = 0, tRy = null, tRx = null;
  let cx = 0, cy = 0, fit = 1, tcx = 0, tcy = 0, tfit = 1;
  let hover = -1, focus = -1, focusT = 0, drag = null, visible = true, running = false, t0 = 0, last = 0, idleUntil = 0;
  const hidden = new Set();
  const sprites = [];

  function seeded(seed) { let s = seed; return () => (s = s * 16807 % 2147483647) / 2147483647; }

  function layout() {
    const rnd = seeded(42), n = G.nodes.length, B = G.bases.length;
    // Bases sit on the vertices of a polyhedron: a tetrahedron for up to four, a triangular
    // bipyramid for five, an octahedron for six, a cube for eight, evenly spread points on a sphere
    // otherwise. In the cube AI-PDLC (6) neighbours both Wiki_Arch (7) and InfluxDB (0), whose notes
    // link across, and Codex (4) neighbours Zed (5).
    const corners = B <= 4 ? [[1, 1, 1], [-1, -1, 1], [-1, 1, -1], [1, -1, -1]].map(v => v.map(x => x * 108))
      : B === 5 ? [[1, 0, 0], [-.5, 0, .866], [0, -1, 0], [0, 1, 0], [-.5, 0, -.866]].map(v => v.map(x => x * 187))
      : B === 6 ? [[0, 0, 1], [-1, 0, 0], [0, -1, 0], [0, 0, -1], [0, 1, 0], [1, 0, 0]].map(v => v.map(x => x * 187))
      : B === 8 ? [[1, 1, 1], [-1, 1, 1], [-1, 1, -1], [1, -1, 1], [-1, -1, -1], [-1, -1, 1], [1, 1, -1], [1, -1, -1]].map(v => v.map(x => x * 118))
      : Array.from({length: B}, (_, i) => { const y = 1 - 2 * (i + .5) / B, r = Math.sqrt(1 - y * y), a = i * 2.39996; return [Math.cos(a) * r * 200, y * 200, Math.sin(a) * r * 200]; });
    const pos = G.nodes.map(nd => { const c = corners[nd.b % corners.length]; return [c[0] + (rnd() - .5) * 120, c[1] + (rnd() - .5) * 120, c[2] + (rnd() - .5) * 120]; });
    const vel = G.nodes.map(() => [0, 0, 0]);
    const live = G.nodes.map(nd => !nd.h);
    const iters = 340;
    for (let it = 0; it < iters; it++) {
      const a = 1 - it / iters * .95;
      for (let i = 0; i < n; i++) {
        if (!live[i]) continue;
        const p = pos[i], v = vel[i];
        for (let j = i + 1; j < n; j++) {
          if (!live[j]) continue;
          const q = pos[j]; let dx = p[0] - q[0], dy = p[1] - q[1], dz = p[2] - q[2];
          let d2 = dx * dx + dy * dy + dz * dz + 25; const f = 1100 / d2 / Math.sqrt(d2);
          dx *= f; dy *= f; dz *= f;
          v[0] += dx; v[1] += dy; v[2] += dz; vel[j][0] -= dx; vel[j][1] -= dy; vel[j][2] -= dz;
        }
        const c = corners[G.nodes[i].b % corners.length];
        v[0] += (c[0] - p[0]) * .010 - p[0] * .002; v[1] += (c[1] - p[1]) * .010 - p[1] * .002; v[2] += (c[2] - p[2]) * .010 - p[2] * .002;
      }
      for (const [i, j] of edges) {
        const p = pos[i], q = pos[j], same = G.nodes[i].b === G.nodes[j].b;
        const dx = q[0] - p[0], dy = q[1] - p[1], dz = q[2] - p[2], d = Math.sqrt(dx * dx + dy * dy + dz * dz) + .01;
        const f = (d - (same ? 34 : 70)) / d * (same ? .03 : .012);
        vel[i][0] += dx * f; vel[i][1] += dy * f; vel[i][2] += dz * f; vel[j][0] -= dx * f; vel[j][1] -= dy * f; vel[j][2] -= dz * f;
      }
      for (let i = 0; i < n; i++) {
        if (!live[i]) continue;
        const v = vel[i];
        let m = Math.hypot(v[0], v[1], v[2]), lim = 14 * a;
        if (m > lim) { v[0] *= lim / m; v[1] *= lim / m; v[2] *= lim / m; }
        pos[i][0] += v[0] * a; pos[i][1] += v[1] * a; pos[i][2] += v[2] * a;
        v[0] *= .78; v[1] *= .78; v[2] *= .78;
      }
    }
    const L = nodes.length, c = [0, 0, 0];
    nodes.forEach(nd => { const p = pos[nd.i]; c[0] += p[0] / L; c[1] += p[1] / L; c[2] += p[2] / L; });
    const ds = nodes.map(nd => { const p = pos[nd.i]; p[0] -= c[0]; p[1] -= c[1]; p[2] -= c[2]; return Math.hypot(p[0], p[1], p[2]); }).sort((x, y) => x - y);
    R = ds[Math.floor(ds.length * .95)] || 1;
    return pos;
  }

  function sprite(color) {
    const s = 64, c = document.createElement('canvas'); c.width = c.height = s;
    const g = c.getContext('2d'), gr = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    gr.addColorStop(0, color); gr.addColorStop(.18, color + 'cc'); gr.addColorStop(.42, color + '33'); gr.addColorStop(1, color + '00');
    g.fillStyle = gr; g.fillRect(0, 0, s, s); return c;
  }

  function resize() {
    const r = hero.getBoundingClientRect();
    dpr = Math.min(2, devicePixelRatio || 1); W = r.width; H = r.height;
    for (const c of [cv, st]) { c.width = Math.round(W * dpr); c.height = Math.round(H * dpr); }
    frame(true); stars(); if (!running) draw(performance.now());
  }

  function frame(snap) {
    const explore = hero.classList.contains('explore'), wide = W >= 900;
    if (explore) { tcx = W / 2; tcy = H * .5; tfit = Math.min(W * .40, H * .40); }
    else if (wide) { tcx = W * .66; tcy = H * .44; tfit = Math.min(W * .30, H * .38); }
    else {
      const top = copy.getBoundingClientRect().top - hero.getBoundingClientRect().top, space = top - 64;
      tcx = W / 2;
      if (space > 150) { tcy = 64 + space / 2; tfit = Math.min(W * .40, space * .40); }
      else { tcy = H * .3; tfit = Math.min(W * .40, H * .25); }
    }
    if (snap) { cx = tcx; cy = tcy; fit = tfit; }
  }

  function stars() {
    sctx.setTransform(dpr, 0, 0, dpr, 0, 0); sctx.clearRect(0, 0, W, H);
    const rnd = seeded(7), n = Math.round(W * H / 4200);
    for (let i = 0; i < n; i++) {
      const x = rnd() * W, y = rnd() * H, r = rnd() * 1.1 + .2;
      sctx.fillStyle = `rgba(220,230,255,${(rnd() * .5 + .12).toFixed(2)})`;
      sctx.beginPath(); sctx.arc(x, y, r, 0, 6.283); sctx.fill();
    }
  }

  function draw(now) {
    const dt = Math.min(50, now - (last || now)); last = now;
    const intro = reduce ? 1 : Math.min(1, (now - t0) / 2400);
    if (!drag) {
      if (tRy !== null) {
        let d = tRy - ry; d = Math.atan2(Math.sin(d), Math.cos(d));
        ry += d * .08; rx += (tRx - rx) * .08;
        if (Math.abs(d) < .002 && Math.abs(tRx - rx) < .002) { tRy = tRx = null; }
      } else {
        ry += vy; rx += vx; vy *= .94; vx *= .94;
        if (!reduce && now > idleUntil) ry += dt * .00006;
        rx += (-.22 - rx) * .004;
      }
    }
    rx = Math.max(-1.25, Math.min(1.25, rx));
    cx += (tcx - cx) * .07; cy += (tcy - cy) * .07; fit += (tfit - fit) * .07;
    const sy = Math.sin(ry), cyy = Math.cos(ry), sx = Math.sin(rx), cxx = Math.cos(rx);
    const D = R * 3.2, k = fit / R;
    const order = [];
    for (const nd of nodes) {
      const i = nd.i, f = P[i]; let x = f[0], y = f[1], z = f[2];
      if (!reduce && intro < 1) {
        const delay = (nd.i * 0.6180339 % 1) * .45, t = Math.max(0, Math.min(1, (intro - delay) / .55)), e = 1 - Math.pow(1 - t, 4);
        const m = 1 + (1 - e) * 3.2; x *= m; y *= m; z *= m; nd.a = e;
      } else nd.a = 1;
      const x1 = x * cyy + z * sy, z1 = -x * sy + z * cyy;
      const y2 = y * cxx - z1 * sx, z2 = y * sx + z1 * cxx;
      const s = D / (D + z2);
      nd.px = cx + x1 * s * k; nd.py = cy + y2 * s * k; nd.pz = z2; nd.ps = s;
      nd.pr = (2 + Math.sqrt(nd.d) * 1.15) * s * Math.max(.75, Math.min(1.3, fit / 260));
      order.push(nd);
    }
    order.sort((a, b) => b.pz - a.pz);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H);
    ctx.globalCompositeOperation = 'lighter';
    const hi = hover >= 0 ? hover : focus;
    const eA = reduce ? 1 : Math.max(0, (intro - .45) / .55);
    ctx.lineWidth = 1;
    for (const [a, b] of edges) {
      const A = G.nodes[a], Bn = G.nodes[b];
      if (hidden.has(A.b) || hidden.has(Bn.b)) continue;
      const touch = hi >= 0 && (a === hi || b === hi);
      const depth = 1 - ((A.pz + Bn.pz) / 2 / R + 1) * .3;
      let al = (hi >= 0 ? (touch ? .85 : .025) : .13) * depth * eA;
      if (al <= .004) continue;
      ctx.strokeStyle = A.b === Bn.b ? colors[A.b] : (touch ? colors[a === hi ? Bn.b : A.b] : '#ffffff');
      ctx.globalAlpha = Math.min(1, al);
      if (touch) ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.moveTo(A.px, A.py); ctx.lineTo(Bn.px, Bn.py); ctx.stroke();
      if (touch) ctx.lineWidth = 1;
    }
    const near = hi >= 0 ? new Set(adj[hi]) : null;
    for (const nd of order) {
      if (hidden.has(nd.b)) continue;
      const depth = 1 - (nd.pz / R + 1) * .28;
      let al = nd.a * depth;
      if (near && nd.i !== hi && !near.has(nd.i)) al *= .18;
      const r = nd.pr, g = r * 6.5;
      ctx.globalAlpha = Math.max(0, Math.min(1, al));
      ctx.drawImage(sprites[nd.b], nd.px - g / 2, nd.py - g / 2, g, g);
      ctx.fillStyle = '#ffffff'; ctx.globalAlpha = Math.max(0, Math.min(1, al * .9));
      ctx.beginPath(); ctx.arc(nd.px, nd.py, Math.max(.8, r * .42), 0, 6.283); ctx.fill();
    }
    ctx.globalCompositeOperation = 'source-over';
    if (focus >= 0 && now - focusT < 3200) {
      const nd = G.nodes[focus], p = ((now - focusT) % 1100) / 1100;
      ctx.globalAlpha = (1 - p) * .9; ctx.strokeStyle = colors[nd.b]; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(nd.px, nd.py, nd.pr + 6 + p * 34, 0, 6.283); ctx.stroke();
    } else if (focus >= 0 && hover < 0 && now - focusT >= 3200) focus = -1;
    labels(order, hi, near, intro);
    ctx.globalAlpha = 1;
    if (running) requestAnimationFrame(draw);
  }

  function labels(order, hi, near, intro) {
    if (intro < .9) return;
    ctx.font = '500 12px Onest, system-ui, sans-serif'; ctx.textBaseline = 'middle';
    const pick = [];
    if (W >= 720 && hi < 0) {
      const top = nodes.filter(n => !hidden.has(n.b)).sort((a, b) => b.d - a.d).slice(0, 9);
      for (const n of top) if (n.pz < R * .35) pick.push(n);
    }
    if (hi >= 0) { pick.push(G.nodes[hi]); if (W >= 720) adj[hi].slice().sort((a, b) => G.nodes[b].d - G.nodes[a].d).slice(0, 6).forEach(i => pick.push(G.nodes[i])); }
    const boxes = [];
    const cp = copy && !hero.classList.contains('explore') ? copy.getBoundingClientRect() : null, hr = hero.getBoundingClientRect();
    if (cp) boxes.push([cp.left - hr.left - 10, cp.top - hr.top - 10, cp.width + 20, cp.height + 20]);
    for (const n of pick) {
      const text = n.t.length > 34 ? n.t.slice(0, 33) + '…' : n.t, w = ctx.measureText(text).width;
      let x = n.px + n.pr + 8, y = n.py;
      if (x + w > W - 12) x = n.px - n.pr - 8 - w;
      const box = [x - 4, y - 9, w + 8, 18];
      if (boxes.some(b => box[0] < b[0] + b[2] && box[0] + box[2] > b[0] && box[1] < b[1] + b[3] && box[1] + box[3] > b[1])) continue;
      boxes.push(box);
      const strong = n.i === hi;
      ctx.globalAlpha = strong ? 1 : .78;
      ctx.fillStyle = 'rgba(6,7,11,.72)'; ctx.beginPath(); ctx.roundRect ? ctx.roundRect(box[0], box[1], box[2], box[3], 6) : ctx.rect(box[0], box[1], box[2], box[3]); ctx.fill();
      ctx.fillStyle = strong ? '#ffffff' : '#c9d1e0'; ctx.fillText(text, x, y + .5);
    }
  }

  function pick(mx, my) {
    let best = -1, bd = 1e9;
    for (const nd of nodes) {
      if (hidden.has(nd.b) || nd.px === undefined) continue;
      const dx = nd.px - mx, dy = nd.py - my, d = dx * dx + dy * dy, r = Math.max(10, nd.pr + 6);
      if (d < r * r && (d < bd || nd.pz < (best >= 0 ? G.nodes[best].pz : 1e9) && d < bd * 1.5)) { bd = d; best = nd.i; }
    }
    return best;
  }

  function showTip(i, mx, my) {
    if (i < 0) { tip.classList.remove('on'); return; }
    const n = G.nodes[i], b = G.bases[n.b];
    tip.innerHTML = '<b>' + esc(n.t) + '</b><span>' + esc(b.title) + ' · ' + esc(FNAME[n.f] || n.f) + ' · ' + n.d + ' ' + plural(n.d, 'связь', 'связи', 'связей') + '</span>';
    const tw = tip.offsetWidth, th = tip.offsetHeight;
    let x = mx + 16, y = my + 16; if (x + tw > W - 10) x = mx - tw - 16; if (y + th > H - 10) y = my - th - 16;
    tip.style.left = x + 'px'; tip.style.top = y + 'px'; tip.classList.add('on');
  }

  function bind() {
    cv.addEventListener('pointerdown', e => {
      drag = {x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, t: performance.now(), id: e.pointerId}; tRy = tRx = null;
      cv.classList.add('drag'); idleUntil = performance.now() + 4000;
    });
    addEventListener('pointermove', e => {
      const r = cv.getBoundingClientRect(), mx = e.clientX - r.left, my = e.clientY - r.top;
      if (drag && e.pointerId === drag.id) {
        const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.x = e.clientX; drag.y = e.clientY;
        ry += dx * .006; rx += dy * .006; vy = dx * .0012; vx = dy * .0012;
        if (Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) > 6) { hover = -1; showTip(-1); }
        return;
      }
      if (e.target !== cv) { if (hover >= 0) { hover = -1; showTip(-1); cv.classList.remove('over'); } return; }
      const h = pick(mx, my);
      if (h !== hover) { hover = h; cv.classList.toggle('over', h >= 0); if (h >= 0) idleUntil = performance.now() + 2500; }
      showTip(h, mx, my);
    });
    const end = e => {
      if (!drag || e.pointerId !== drag.id) return;
      const moved = Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy);
      cv.classList.remove('drag'); drag = null;
      if (e.type === 'pointerup' && moved < 6) {
        const r = cv.getBoundingClientRect(), h = pick(e.clientX - r.left, e.clientY - r.top);
        if (h >= 0) location.hash = href(G.nodes[h].id).slice(1);
      }
    };
    addEventListener('pointerup', end); addEventListener('pointercancel', end);
    cv.addEventListener('pointerleave', () => { if (!drag) { hover = -1; showTip(-1); } });
    new ResizeObserver(resize).observe(hero);
    new IntersectionObserver(es => { visible = es[0].isIntersecting; toggle(); }, {threshold: 0}).observe(hero);
    document.addEventListener('visibilitychange', toggle);
  }

  function toggle() {
    const want = visible && !document.hidden;
    if (want && !running) { running = true; last = 0; requestAnimationFrame(draw); }
    else if (!want) running = false;
  }

  return {
    start() {
      P = layout();
      G.bases.forEach((b, i) => sprites[i] = sprite(b.color));
      bind(); resize(); t0 = performance.now(); toggle();
      $('#loader').classList.add('done');
      Cards.draw(P);
    },
    setHidden(b, on) { on ? hidden.add(b) : hidden.delete(b); if (!running) draw(performance.now()); },
    reframe() { frame(false); },
    focusOn(i) {
      const p = P[i]; if (!p) return;
      const r = Math.hypot(p[0], p[2]);
      tRy = Math.atan2(p[0], -p[2]); tRx = Math.atan2(-p[1], r) * .85;
      focus = i; focusT = performance.now(); idleUntil = focusT + 6000;
    },
    positions: () => P
  };
})();

/* ---------- hero controls ---------- */
function legend() {
  const el = $('#legend');
  el.innerHTML = G.bases.map((b, i) => {
    const n = nodes.filter(x => x.b === i).length;
    return '<button class="lg" type="button" aria-pressed="true" data-b="' + i + '"><i style="color:' + b.color + ';background:' + b.color + '"></i>' + esc(b.title) + ' <em>' + n + '</em></button>';
  }).join('');
  el.addEventListener('click', e => {
    const btn = e.target.closest('.lg'); if (!btn) return;
    const on = btn.getAttribute('aria-pressed') === 'true';
    btn.setAttribute('aria-pressed', String(!on));
    Graph.setHidden(+btn.dataset.b, on);
  });
}
const heroEl = $('.hero'), hint = $('#hint');
hint.innerHTML = 'Тяните, чтобы вращать · нажмите на точку, чтобы открыть заметку <button type="button" id="exitExplore" class="exit">Готово</button>';
hint.removeAttribute('aria-hidden');
function explore(on) {
  heroEl.classList.toggle('explore', on); Graph.reframe();
  if (on) heroEl.scrollIntoView({behavior: reduce ? 'auto' : 'smooth'});
}
$('#explore').addEventListener('click', () => explore(true));
hint.addEventListener('click', e => { if (e.target.id === 'exitExplore') explore(false); });
const nav = $('#nav');
addEventListener('scroll', () => nav.classList.toggle('solid', scrollY > 40), {passive: true});

/* ---------- sections ---------- */
const Cards = (() => {
  const boxes = [];
  function drawOne(b, cvs, P) {
    const r = cvs.getBoundingClientRect(), dpr = Math.min(2, devicePixelRatio || 1);
    if (!r.width) return;
    cvs.width = r.width * dpr; cvs.height = r.height * dpr;
    const c = cvs.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0);
    const own = nodes.filter(n => n.b === b), ry = .7, rx = -.3;
    const pts = new Map();
    own.forEach(n => { const p = P[n.i], x1 = p[0] * Math.cos(ry) + p[2] * Math.sin(ry), z1 = -p[0] * Math.sin(ry) + p[2] * Math.cos(ry), y2 = p[1] * Math.cos(rx) - z1 * Math.sin(rx); pts.set(n.i, [x1, y2]); });
    const xs = [...pts.values()].map(p => p[0]), ys = [...pts.values()].map(p => p[1]);
    const minx = Math.min(...xs), maxx = Math.max(...xs), miny = Math.min(...ys), maxy = Math.max(...ys);
    const pad = 12, s = Math.min((r.width - pad * 2) / (maxx - minx || 1), (r.height - pad * 2) / (maxy - miny || 1));
    const ox = (r.width - (maxx - minx) * s) / 2, oy = (r.height - (maxy - miny) * s) / 2;
    const at = i => { const p = pts.get(i); return [ox + (p[0] - minx) * s, oy + (p[1] - miny) * s]; };
    c.fillStyle = 'rgba(255,255,255,.02)'; c.fillRect(0, 0, r.width, r.height);
    c.globalCompositeOperation = 'lighter';
    c.strokeStyle = G.bases[b].color; c.globalAlpha = .22; c.lineWidth = 1;
    for (const [a, z] of edges) if (pts.has(a) && pts.has(z)) { const p = at(a), q = at(z); c.beginPath(); c.moveTo(p[0], p[1]); c.lineTo(q[0], q[1]); c.stroke(); }
    c.globalAlpha = 1; c.fillStyle = G.bases[b].color;
    own.forEach(n => { const p = at(n.i), rr = 1.2 + Math.sqrt(n.d) * .55; c.globalAlpha = .9; c.beginPath(); c.arc(p[0], p[1], rr, 0, 6.283); c.fill(); });
    c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1;
  }
  return {
    add(b, cvs) { boxes.push([b, cvs]); },
    draw(P) {
      const go = () => boxes.forEach(([b, cvs]) => drawOne(b, cvs, P));
      go(); const ro = new ResizeObserver(go); boxes.forEach(([, cvs]) => ro.observe(cvs));
    }
  };
})();

function cards() {
  const el = $('#cards');
  el.innerHTML = G.bases.map((b, i) => {
    const own = nodes.filter(n => n.b === i);
    const home = G.nodes.find(n => n.b === i && /(^|\/)Home$/.test(n.id));
    const diag = own.reduce((s, n) => s + n.m, 0);
    const links = edges.filter(([a, z]) => G.nodes[a].b === i || G.nodes[z].b === i).length;
    const top = own.filter(n => n !== home).sort((a, z) => z.d - a.d).slice(0, 4);
    return '<article class="card reveal" style="--c:' + b.color + '"><div class="card-top"><div><h3>' + esc(b.title) + '</h3><div class="ver">' + esc(b.sub) + '</div></div><canvas data-b="' + i + '" aria-hidden="true"></canvas></div>' +
      '<p>' + esc(b.about) + '</p><div class="nums"><div><b>' + own.length + '</b><span>' + plural(own.length, 'заметка', 'заметки', 'заметок') + '</span></div><div><b>' + diag + '</b><span>' + plural(diag, 'диаграмма', 'диаграммы', 'диаграмм') + '</span></div><div><b>' + links + '</b><span>' + plural(links, 'связь', 'связи', 'связей') + '</span></div></div>' +
      '<div class="hubl">' + top.map(n => '<a href="' + href(n.id) + '">' + esc(n.t) + '</a>').join('') + '</div>' +
      '<div class="maps">' + (home ? '<a class="openmap" href="' + href(home.id) + '">Открыть карту базы →</a>' : '') +
      (b.page ? '<a class="openmap" href="' + esc(b.page) + '">Граф в стиле Obsidian →</a>' : '') + '</div></article>';
  }).join('');
  el.querySelectorAll('canvas').forEach(c => Cards.add(+c.dataset.b, c));
  if (!reduce && matchMedia('(hover: hover)').matches) el.querySelectorAll('.card').forEach(card => {
    card.addEventListener('pointermove', e => {
      const r = card.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
      card.style.setProperty('--mx', x * 100 + '%'); card.style.setProperty('--my', y * 100 + '%');
      card.style.transform = 'perspective(900px) rotateX(' + ((.5 - y) * 4).toFixed(2) + 'deg) rotateY(' + ((x - .5) * 5).toFixed(2) + 'deg)';
    });
    card.addEventListener('pointerleave', () => { card.style.transform = ''; });
  });
}

function layers() {
  const rows = FOLDERS.map(([f, name]) => ({name, per: G.bases.map((_, b) => nodes.filter(n => n.b === b && n.f === f).length)})).filter(r => r.per.some(Boolean));
  const max = Math.max(...rows.map(r => r.per.reduce((s, x) => s + x, 0)));
  $('#layers').innerHTML = rows.map((r, k) => {
    const tot = r.per.reduce((s, x) => s + x, 0);
    return '<div class="lrow"><span class="ln">' + esc(r.name) + '</span><div class="bar" title="' + r.per.map((x, b) => esc(G.bases[b].title) + ': ' + x).join(', ') + '">' +
      r.per.map((x, b) => x ? '<i style="width:' + (x / max * 100).toFixed(2) + '%;background:' + G.bases[b].color + ';animation-delay:' + (k * 70) + 'ms"></i>' : '').join('') + '</div><span class="lt">' + tot + '</span></div>';
  }).join('') + '<div class="lkey">' + G.bases.map(b => '<span style="--k:' + b.color + '">' + esc(b.title) + '</span>').join('') + '</div>';
}

function phases() {
  const P = [
    ['0', 'Контракты', 'Канонический JSON пакета, BundleId = sha256, проверка при чтении'],
    ['1', 'Entity Recognise', 'Граф крейтов из cargo metadata, граф модулей из syn с честным Partial'],
    ['2', 'Свой Git', 'Снимки, worktree на задачу, CAS-публикация, CommitReceipt'],
    ['3', 'Конвейер приёмки', 'factory accept и publish на живых снимках', 'R2'],
    ['4', 'SemanticChangeSet', 'Переносы, переименования, контракт, косвенные пути со свидетелем'],
    ['5', 'Control plane', 'PolicyDecision, эффективный уровень R, Permit вместо bool', 'R3'],
    ['6', 'Сессии и чекпоинты', 'Журнал и стоимость в пакете, TaskCheckpoint, handoff', 'R4'],
    ['7', 'Эксплуатация', 'Обратная связь по происхождению сборки и метрики фабрики']
  ];
  $('#phases').innerHTML = P.map(p => '<div class="ph' + (p[3] ? ' r' : '') + '"><b>Фаза ' + p[0] + '<em>' + (p[3] ? 'v0 · открывает ' + p[3] : 'v0') + '</em></b><h3>' + esc(p[1]) + '</h3><p>' + esc(p[2]) + '</p></div>').join('');
}

function hubs() {
  const top = nodes.slice().sort((a, b) => b.d - a.d).slice(0, 10), max = top[0].d;
  $('#hubList').innerHTML = top.map(n => '<li><a href="' + href(n.id) + '"><span class="ht">' + esc(n.t) + '</span><span class="hd">' + n.d + '</span><span class="hb"><i style="width:' + (n.d / max * 100).toFixed(1) + '%;background:' + colors[n.b] + '"></i></span></a></li>').join('');
}

function catalog() {
  const list = $('#catalogList'), input = $('#catFilter');
  const render = q => {
    q = q.trim().toLowerCase();
    let any = false;
    list.innerHTML = G.bases.map((b, i) => {
      const folds = FOLDERS.map(([f, name]) => {
        const ns = G.nodes.filter(n => n.b === i && n.f === f && (!q || n.t.toLowerCase().includes(q) || (n.al || []).some(a => a.toLowerCase().includes(q)))).sort((a, z) => a.h - z.h || a.t.localeCompare(z.t, 'ru'));
        if (!ns.length) return '';
        any = true;
        return '<div class="cfold"><h4>' + esc(name) + ' · ' + ns.length + '</h4>' + ns.map(n => '<a href="' + href(n.id) + '">' + esc(n.t) + '</a>').join('') + '</div>';
      }).join('');
      return folds ? '<div class="cbase"><h3><i style="background:' + b.color + '"></i>' + esc(b.title) + '</h3>' + folds + '</div>' : '';
    }).join('');
    if (!any) list.innerHTML = '<p class="cempty">Ничего не найдено. Попробуйте поиск по содержимому: ⌘K.</p>';
  };
  render('');
  input.addEventListener('input', () => render(input.value));
}

/* ---------- loaders ---------- */
function script(src) {
  return new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => no(new Error('не загрузился ' + src)); document.head.appendChild(s); });
}
let markedP = null, mermaidP = null;
const loadMarked = () => markedP || (markedP = script('https://cdn.jsdelivr.net/npm/marked@12.0.2/marked.min.js'));
const loadMermaid = () => mermaidP || (mermaidP = script('https://cdn.jsdelivr.net/npm/mermaid@10.9.1/dist/mermaid.min.js').then(() => {
  window.mermaid.initialize({startOnLoad: false, theme: 'base', securityLevel: 'strict', fontFamily: 'Onest, system-ui, sans-serif',
    themeVariables: {primaryColor: '#e9efff', primaryBorderColor: '#4b5b7c', primaryTextColor: '#141824', lineColor: '#5a6680', secondaryColor: '#fff3d6', tertiaryColor: '#f1f4f9', fontSize: '14px', clusterBkg: '#f1f4fa', clusterBorder: '#c3cbe0', noteBkgColor: '#fff6d8', noteBorderColor: '#e2c66b'},
    flowchart: {curve: 'basis', htmlLabels: true}});
}));
function loadDocs(onProgress) {
  if (docsPromise) return docsPromise;
  docsPromise = fetch('notes.json?v=cdc4600171').then(async r => {
    if (!r.body || !r.body.getReader) return r.json();
    const rd = r.body.getReader(), parts = []; let got = 0;
    for (;;) { const {done, value} = await rd.read(); if (done) break; parts.push(value); got += value.length; onProgress && onProgress(got); }
    const all = new Uint8Array(got); let o = 0; for (const p of parts) { all.set(p, o); o += p.length; }
    return JSON.parse(new TextDecoder().decode(all));
  }).then(d => {
    docs = d; back = G.nodes.map(() => []);
    d.forEach((doc, i) => doc.out.forEach(j => back[j].push(i)));
    return d;
  });
  return docsPromise;
}

/* ---------- reader ---------- */
const reader = $('#reader'), rBody = $('#rBody');
let current = -1, mmdSeq = 0, lastFocus = null;
async function openNote(i) {
  const n = G.nodes[i], b = G.bases[n.b];
  if (!reader.classList.contains('on')) lastFocus = document.activeElement;
  current = i;
  reader.classList.add('on'); reader.setAttribute('aria-hidden', 'false'); document.body.style.overflow = 'hidden';
  $('#rBase').textContent = b.title; $('#rBase').style.background = b.color;
  $('#rCrumb').textContent = [FNAME[n.f] || n.f, n.rel].filter(Boolean).join(' · ');
  $('#rTitle').textContent = n.t;
  $('#rTags').innerHTML = [n.ty, ...(n.tags || [])].filter(Boolean).map(t => '<span>' + esc(t) + '</span>').join('');
  $('#rLinks').innerHTML = '';
  $('#rScroll').scrollTop = 0;
  rBody.innerHTML = '<p class="rload">Загружаю тексты базы…</p>';
  setTimeout(() => reader.querySelector('.ractions [data-close]').focus({preventScroll: true}), 60);
  try {
    await Promise.all([loadDocs(got => { if (current === i) rBody.innerHTML = '<p class="rload">Загружаю тексты базы: ' + Math.round(got / 1024) + ' КБ</p>'; }), loadMarked()]);
  } catch (e) { rBody.innerHTML = '<p class="rload">Не удалось загрузить: ' + esc(e.message) + '</p>'; return; }
  if (current !== i) return;
  rBody.innerHTML = window.marked.parse(docs[i].md);
  polish(rBody);
  links(i);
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
  loadMermaid().then(async () => {
    for (const d of holders) {
      if (!d.isConnected) return;
      try { const {svg} = await window.mermaid.render('mmd' + (++mmdSeq), d.dataset.src); d.classList.remove('wait'); d.innerHTML = svg; }
      catch (e) { d.className = 'mmd err'; d.innerHTML = '<pre><code>' + esc(d.dataset.src) + '</code></pre>'; document.querySelectorAll('body > [id^="dmmd"]').forEach(x => x.remove()); }
    }
  }).catch(() => holders.forEach(d => { d.className = 'mmd err'; d.innerHTML = '<pre><code>' + esc(d.dataset.src) + '</code></pre>'; }));
}
function links(i) {
  const li = j => { const n = G.nodes[j]; return '<a href="' + href(n.id) + '"><i style="background:' + colors[n.b] + '"></i>' + esc(n.t) + '</a>'; };
  const out = docs[i].out, inn = back[i];
  $('#rLinks').innerHTML = (out.length ? '<div><h4>Ссылается на · ' + out.length + '</h4>' + out.map(li).join('') + '</div>' : '') + (inn.length ? '<div><h4>Ссылаются сюда · ' + inn.length + '</h4>' + inn.map(li).join('') + '</div>' : '');
}
function closeNote() {
  if (!reader.classList.contains('on')) return;
  reader.classList.remove('on'); reader.setAttribute('aria-hidden', 'true'); document.body.style.overflow = ''; current = -1;
  if (location.hash.startsWith('#/n/')) history.replaceState(null, '', location.pathname + location.search);
  if (lastFocus && lastFocus.focus) lastFocus.focus({preventScroll: true});
}
reader.addEventListener('click', e => { if (e.target.closest('[data-close]')) closeNote(); });
$('#rGraph').addEventListener('click', () => { const i = current; closeNote(); explore(true); setTimeout(() => Graph.focusOn(i), reduce ? 0 : 350); });
$('#rCopy').addEventListener('click', async () => {
  const btn = $('#rCopy');
  try { await navigator.clipboard.writeText(location.href); btn.title = 'Ссылка скопирована'; btn.style.color = 'var(--c0)'; setTimeout(() => { btn.style.color = ''; btn.title = 'Скопировать ссылку'; }, 1600); } catch (e) { btn.title = 'Не удалось скопировать'; }
});
function route() {
  const h = location.hash;
  if (h.startsWith('#/n/')) {
    let id; try { id = decodeURIComponent(h.slice(4)); } catch (e) { id = h.slice(4); }
    const i = byId.get(id);
    if (i !== undefined) { closePalette(); openNote(i); return; }
  }
  closeNote();
}
addEventListener('hashchange', () => { if (G) route(); });

/* ---------- command palette ---------- */
const pal = $('#palette'), pIn = $('#pInput'), pRes = $('#pRes');
let results = [], sel = 0;
function openPalette() {
  if (!G) return;
  pal.classList.add('on'); pal.setAttribute('aria-hidden', 'false');
  pIn.value = ''; search(''); pIn.focus();
  loadDocs().then(() => { if (pal.classList.contains('on')) { $('#pFoot').textContent = '↑↓ выбрать · Enter открыть · поиск по названиям и по тексту всех заметок'; search(pIn.value); } }).catch(() => {});
}
function closePalette() { pal.classList.remove('on'); pal.setAttribute('aria-hidden', 'true'); }
function search(q) {
  q = q.trim().toLowerCase();
  if (!q) { results = nodes.slice().sort((a, b) => b.d - a.d).slice(0, 8).map(n => ({i: n.i})); }
  else {
    const sc = [];
    for (const n of G.nodes) {
      const t = n.t.toLowerCase(), al = (n.al || []).join(' ').toLowerCase();
      let s = 0, snip = '';
      if (t === q) s = 100; else if (t.startsWith(q)) s = 80; else if (new RegExp('(^|[\\s(«"—-])' + q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).test(t)) s = 60; else if (t.includes(q)) s = 50; else if (al.includes(q)) s = 40;
      if (docs) {
        const md = docs[n.i].md, low = md.toLowerCase(), at = low.indexOf(q);
        if (at >= 0) {
          if (!s) s = 10 + Math.min(9, low.split(q).length - 1);
          const a = Math.max(0, at - 40), raw = md.slice(a, at + q.length + 60).replace(/\[![a-z]+\]/gi, ' ').replace(/<[^>]+>|[#*`>|[\]()]/g, ' ').replace(/\s+/g, ' ');
          snip = raw;
        }
      }
      if (s) sc.push({i: n.i, s: s + Math.min(5, n.d / 10) - n.h * 20, snip});
    }
    results = sc.sort((a, b) => b.s - a.s).slice(0, 30);
  }
  sel = 0; paint(q);
}
function paint(q) {
  if (!results.length) { pRes.innerHTML = '<li class="cempty" aria-disabled="true"><span></span><span class="pt">Ничего не нашлось</span></li>'; return; }
  const mark = s => { const e = esc(s); if (!q) return e; const k = e.toLowerCase().indexOf(esc(q)); return k < 0 ? e : e.slice(0, k) + '<mark>' + e.slice(k, k + esc(q).length) + '</mark>' + e.slice(k + esc(q).length); };
  pRes.innerHTML = results.map((r, k) => { const n = G.nodes[r.i]; return '<li role="option" data-k="' + k + '" aria-selected="' + (k === sel) + '"><i style="background:' + colors[n.b] + '"></i><span class="pt">' + mark(n.t) + '</span><span class="pf">' + esc(G.bases[n.b].title) + '</span>' + (r.snip ? '<span class="ps">' + mark(r.snip) + '</span>' : '') + '</li>'; }).join('');
}
function choose(k) { const r = results[k]; if (!r) return; closePalette(); location.hash = href(G.nodes[r.i].id).slice(1); }
pIn.addEventListener('input', () => search(pIn.value));
pIn.addEventListener('keydown', e => {
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault(); sel = (sel + (e.key === 'ArrowDown' ? 1 : -1) + results.length) % results.length;
    pRes.querySelectorAll('li').forEach((li, k) => li.setAttribute('aria-selected', String(k === sel)));
    const cur = pRes.children[sel]; cur && cur.scrollIntoView({block: 'nearest'});
  } else if (e.key === 'Enter') { e.preventDefault(); choose(sel); }
});
pRes.addEventListener('click', e => { const li = e.target.closest('li[data-k]'); if (li) choose(+li.dataset.k); });
pal.addEventListener('click', e => { if (e.target.hasAttribute('data-pclose')) closePalette(); });
['#openSearch', '#searchCta'].forEach(s => $(s).addEventListener('click', openPalette));
addEventListener('keydown', e => {
  const typing = /INPUT|TEXTAREA/.test(document.activeElement.tagName);
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); pal.classList.contains('on') ? closePalette() : openPalette(); }
  else if (e.key === '/' && !typing) { e.preventDefault(); openPalette(); }
  else if (e.key === 'Escape') {
    if (pal.classList.contains('on')) closePalette();
    else if (reader.classList.contains('on')) closeNote();
    else if (heroEl.classList.contains('explore')) explore(false);
  }
});
}
