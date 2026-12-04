/* The live search demo: one module drawn as words (columns) by bit planes (rows).
   EQC compares the tag field with C plane by plane, Y keeps one bit per word,
   FIND points at the first responder, STEP clears it and moves to the next one.
   Words with M = 0 do not vote. A model of the semantics, not of the timing. */
{
'use strict';
const svg = document.getElementById('demoMem');
if (svg) {
  const status = document.getElementById('demoStatus'), keyEl = document.getElementById('demoKey');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const N = 64;
  let seed = 1972;
  const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const tag = [], dat = [], m = [];
  for (let i = 0; i < N; i++) { tag.push(Math.floor(rnd() * 16)); dat.push(Math.floor(rnd() * 16)); m.push(rnd() > 0.17 ? 1 : 0); }
  // Start with the tag most common among the first 32 voting words, so even a phone shows several responders.
  const counts = new Array(16).fill(0);
  for (let i = 0; i < 32; i++) if (m[i]) counts[tag[i]]++;
  let key = counts.indexOf(Math.max(...counts));
  let planes = 4, timer = null, shown = N, cleared = new Set(), pointer = -1, stepped = false;
  const bin = v => v.toString(2).padStart(4, '0');
  const plural = (n, a, b, c) => { const x = n % 100, k = n % 10; return x > 10 && x < 20 ? c : k === 1 ? a : k > 1 && k < 5 ? b : c; };
  // A word is still a candidate after p planes when it votes and its top p tag bits equal those of C.
  const cand = (i, p) => { if (!m[i]) return false; for (let j = 0; j < p; j++) { const b = 3 - j; if (((tag[i] >> b) & 1) !== ((key >> b) & 1)) return false; } return true; };
  const inY = i => cand(i, planes) && !cleared.has(i);

  function draw() {
    const W = svg.clientWidth, H = svg.clientHeight;
    if (!W || !H) return;
    const n = W >= 880 ? 64 : W >= 540 ? 48 : 32; shown = n;
    const narrow = W < 600;
    const L = narrow ? 34 : 92, R = 6, top = 6, bottom = 38;
    const cw = (W - L - R) / n;
    const rh = Math.min((H - top - bottom) / 10.7, cw * 2.2);
    const gap = rh * 0.7;
    const y0 = top + Math.max(0, (H - top - bottom - (10 * rh + gap)) / 2);
    const rowY = r => r < 8 ? y0 + r * rh : y0 + 8 * rh + gap + (r - 8) * rh;
    const labels = [];
    for (let b = 3; b >= 0; b--) labels.push(narrow ? 'д' + b : 'данные ' + b);
    for (let b = 3; b >= 0; b--) labels.push(narrow ? 'т' + b : 'тег ' + b);
    labels.push('M', 'Y');
    const done = planes >= 4;
    let s = '<rect class="band" x="' + (L - 4) + '" y="' + (rowY(4) - 3) + '" width="' + (W - L - R + 8) + '" height="' + (4 * rh + 3) + '" rx="5"/>';
    if (planes >= 1 && planes < 4) s += '<rect class="plane" x="' + (L - 4) + '" y="' + (rowY(3 + planes) - 3) + '" width="' + (W - L - R + 8) + '" height="' + (rh + 3) + '" rx="5"/>';
    labels.forEach((t, r) => { s += '<text x="' + (L - 10) + '" y="' + (rowY(r) + rh * 0.62).toFixed(1) + '" text-anchor="end">' + t + '</text>'; });
    let count = 0;
    for (let i = 0; i < n; i++) {
      const x = (L + i * cw + 1).toFixed(1), w = Math.max(cw - 2, 1).toFixed(1), h = (rh - 2).toFixed(1), off = m[i] ? '' : ' off';
      for (let r = 0; r < 8; r++) {
        const b = r < 4 ? 3 - r : 7 - r, v = r < 4 ? (dat[i] >> b) & 1 : (tag[i] >> b) & 1;
        s += '<rect class="' + (v ? 'one' : 'zero') + off + '" x="' + x + '" y="' + rowY(r).toFixed(1) + '" width="' + w + '" height="' + h + '" rx="1.5"/>';
      }
      s += '<rect class="' + (m[i] ? 'one' : 'zero') + '" x="' + x + '" y="' + rowY(8).toFixed(1) + '" width="' + w + '" height="' + h + '" rx="1.5"/>';
      const y = inY(i); if (y) count++;
      const cls = cleared.has(i) ? 'gone' : y ? (done ? 'hit' : 'one') : 'zero';
      s += '<rect class="' + cls + '" x="' + x + '" y="' + rowY(9).toFixed(1) + '" width="' + w + '" height="' + h + '" rx="1.5"/>';
    }
    if (done && pointer >= 0 && pointer < n) {
      const cx = L + pointer * cw + cw / 2, ty = rowY(9) + rh + 4;
      s += '<path class="ptr" d="M' + cx.toFixed(1) + ' ' + ty.toFixed(1) + 'l6 9h-12z"/>';
      const lx = Math.min(Math.max(cx, L + 64), W - 70);
      s += '<text class="ptrl" x="' + lx.toFixed(1) + '" y="' + (ty + 25).toFixed(1) + '" text-anchor="middle">' + (stepped ? 'STEP' : 'FIND') + ' → слово ' + pointer + '</text>';
    }
    svg.innerHTML = s;
    keyEl.textContent = 'C = тег ' + key + ' · ' + bin(key);
    if (!done) {
      status.textContent = 'Пройдено плоскостей тега: ' + planes + ' из 4 · кандидатов в Y: ' + count + ' из ' + n;
    } else if (pointer < 0 && cleared.size) {
      status.textContent = 'Y пуст: все отклики пройдены, BNR выходит из цикла. Нажмите «EQC · искать», чтобы начать заново.';
    } else if (pointer < 0) {
      status.textContent = 'Никто из ' + n + ' слов не ответил: Y пуст. Смените тег кнопками − и +.';
    } else if (!stepped) {
      status.textContent = 'EQC: ' + plural(count, 'ответило', 'ответили', 'ответили') + ' ' + count + ' из ' + n + ' слов. FIND кладёт в FP2 первое — слово ' + pointer + ', а Y не меняет. STEP сбросит этот бит.';
    } else {
      status.textContent = 'STEP → слово ' + pointer + ': его бит в Y сброшен, осталось ' + count + ' ' + plural(count, 'отклик', 'отклика', 'откликов') + '.';
    }
  }

  const first = () => { for (let i = 0; i < shown; i++) if (inY(i)) return i; return -1; };
  function finish() { clearInterval(timer); timer = null; planes = 4; pointer = first(); draw(); }
  function run() {
    clearInterval(timer); cleared = new Set(); pointer = -1; stepped = false;
    if (reduce) { finish(); return; }
    planes = 0; draw();
    timer = setInterval(() => { planes++; if (planes >= 4) finish(); else draw(); }, 650);
  }
  function step() {
    if (timer) finish();
    const p = first();
    if (p < 0) { pointer = -1; draw(); return; }
    cleared.add(p); stepped = true; pointer = p; draw();
  }
  // STEP moves the pointer to the word it just cleared; the next STEP takes the next responder.
  document.getElementById('demoRun').addEventListener('click', run);
  document.getElementById('demoStep').addEventListener('click', step);
  document.getElementById('demoDec').addEventListener('click', () => { key = (key + 15) % 16; run(); });
  document.getElementById('demoInc').addEventListener('click', () => { key = (key + 1) % 16; run(); });
  new ResizeObserver(() => { if (pointer >= shown) pointer = first(); draw(); }).observe(svg);
  let started = false;
  new IntersectionObserver(es => { if (es[0].isIntersecting && !started) { started = true; run(); } }, {threshold: 0.3}).observe(svg);
  finish();
}
}
