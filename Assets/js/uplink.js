// UpLink: turn cable tiles until every kiosk reaches the server.
// Each board is a random tree of cables grown from the server, then scrambled, so it can always be solved.
(() => {
  const $ = id => document.getElementById(id);
  // Openings are bits: up 1, right 2, down 4, left 8
  const DIRS = [[1, 0, -1], [2, 1, 0], [4, 0, 1], [8, -1, 0]];
  const NAMES = { 1: 'up', 2: 'right', 4: 'down', 8: 'left' };
  const back = b => b < 4 ? b << 2 : b >> 2;
  const turn = (m, k) => { for (k = ((k % 4) + 4) % 4; k--;) m = (m << 1 | m >> 3) & 15; return m; };
  const ends = m => (m & 1) + (m >> 1 & 1) + (m >> 2 & 1) + (m >> 3);
  const seeded = a => () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const today = () => { const d = new Date(); return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate(); };

  let mode = 'daily', day = today(), size, server, solution, startAt, spin, turns, par, hints, past, solved;
  let done = []; try { done = JSON.parse(localStorage.getItem('uplink-dailies')) || []; } catch {}
  if (!Array.isArray(done)) done = [];

  const next = (i, dx, dy) => { const x = i % size + dx, y = Math.floor(i / size) + dy; return x < 0 || y < 0 || x >= size || y >= size ? -1 : y * size + x; };
  function grow(rnd) {
    for (;;) {
      const m = new Array(size * size).fill(0), open = [server], seen = new Set(open);
      while (open.length) {
        const at = rnd() < .55 ? open.length - 1 : Math.floor(rnd() * open.length), i = open[at];
        const free = ends(m[i]) > 2 ? [] : DIRS.map(([b, dx, dy]) => [b, next(i, dx, dy)]).filter(([, n]) => n >= 0 && !seen.has(n));
        if (!free.length) { open.splice(at, 1); continue; }
        const [b, n] = free[Math.floor(rnd() * free.length)];
        m[i] |= b; m[n] |= back(b); seen.add(n); open.push(n);
      }
      if (seen.size === m.length && ends(m[server]) > 1) return m;
    }
  }
  const mask = i => turn(solution[i], spin[i]);
  // Quarter turns still needed, going whichever way is shorter
  const needs = i => { for (const k of [0, 1, -1, 2]) if (turn(mask(i), k) === solution[i]) return k; };
  function reach() {
    const dist = new Array(size * size).fill(-1), queue = [server]; dist[server] = 0;
    for (const i of queue) for (const [b, dx, dy] of DIRS) {
      const n = next(i, dx, dy);
      if (n >= 0 && dist[n] < 0 && mask(i) & b && mask(n) & back(b)) { dist[n] = dist[i] + 1; queue.push(n); }
    }
    return dist;
  }

  const tile = i => {
    const m = solution[i], legs = DIRS.filter(d => m & d[0]).map(([, dx, dy]) => `M50 50L${50 + dx * 51} ${50 + dy * 51}`).join('');
    const kiosk = '<path class="body" d="M28 14H72V88H28Z"/><rect class="scr" x="34" y="21" width="32" height="30"/><path class="tick" d="M41 36l7 7 12-14"/><circle class="off" cx="50" cy="36" r="6"/><path d="M34 61H66M34 72H54" stroke="#59346f" stroke-width="6"/>';
    const rack = '<rect x="18" y="16" width="64" height="68" rx="7" fill="#ff7354"/><g fill="#2a0d05"><rect x="26" y="25" width="48" height="13" rx="3"/><rect x="26" y="44" width="48" height="13" rx="3"/><rect x="26" y="63" width="48" height="13" rx="3"/></g><g fill="#fff"><circle cx="66" cy="31.5" r="3"/><circle cx="66" cy="50.5" r="3"/><circle cx="66" cy="69.5" r="3"/></g>';
    const icon = i === server ? rack : ends(m) === 1 ? kiosk : '';
    return `<button type="button" data-i="${i}" tabindex="${i === server ? 0 : -1}" class="${(i % size + Math.floor(i / size)) % 2 ? 'alt' : ''}"><svg class="wire" viewBox="0 0 100 100" aria-hidden="true"><path d="${legs}"/><circle cx="50" cy="50" r="${ends(m) > 2 ? 12 : 6.5}"/></svg>${icon && `<svg class="icon" viewBox="0 0 100 100" aria-hidden="true">${icon}</svg>`}</button>`;
  };
  const cells = () => $('board').children;

  function draw() {
    const dist = reach(); let kiosks = 0, online = 0;
    for (let i = 0; i < dist.length; i++) {
      const b = cells()[i], on = dist[i] >= 0, leaf = i !== server && ends(solution[i]) === 1;
      if (leaf) { kiosks++; online += on; }
      b.classList.toggle('on', on); b.style.setProperty('--d', Math.max(0, dist[i]) * 18 + 'ms');
      b.firstElementChild.style.transform = `rotate(${spin[i] * 90}deg)`;
      const dirs = DIRS.filter(d => mask(i) & d[0]).map(d => NAMES[d[0]]).join(' and ');
      b.setAttribute('aria-label', `Row ${Math.floor(i / size) + 1}, column ${i % size + 1}: ${i === server ? 'server' : leaf ? 'kiosk' : 'cable'}, open ${dirs}, ${on ? 'connected' : 'not connected'}`);
    }
    $('online').textContent = `${online}/${kiosks}`; $('turns').textContent = turns; $('par').textContent = par;
    $('undo').disabled = !past.length || solved; $('hint').disabled = solved;
    if (!solved && dist.every(d => d >= 0)) win(kiosks);
  }
  function win(kiosks) {
    solved = true; $('undo').disabled = $('hint').disabled = true; $('board').classList.add('won');
    const how = hints ? ` with ${hints} ${hints === 1 ? 'hint' : 'hints'}` : turns <= par ? '. Nothing wasted' : '';
    let text = `All ${kiosks} kiosks online in ${turns} turns${how}.`;
    if (mode === 'daily') {
      if (!done.includes(day)) { done.push(day); try { localStorage.setItem('uplink-dailies', JSON.stringify(done)); } catch {} }
      text += ` Daily puzzles solved: ${done.length}.`;
    }
    $('say').textContent = text;
  }
  // Taps in a row on one tile count by the shortest way round, so three taps right equal one left.
  // That keeps par reachable on phones, which can only turn one way.
  function count() {
    let total = 0, tile = -1, net = 0;
    const close = () => { const q = ((net % 4) + 4) % 4; total += Math.min(q, 4 - q); };
    for (const [i, k] of past) { if (i !== tile) { close(); tile = i; net = 0; } net += k; }
    close(); return total;
  }
  function move(i, k, undoing) {
    if (solved) return;
    for (const b of $('board').querySelectorAll('.hinted')) b.classList.remove('hinted');
    spin[i] += k;
    if (!undoing) past.push([i, k]);
    turns = count();
    if (!undoing) $('say').textContent = '';
    draw();
  }
  function begin() {
    spin = [...startAt]; turns = hints = 0; past = []; solved = false;
    $('board').classList.remove('won');
    $('say').textContent = mode === 'daily' && done.includes(day) ? "You've already solved today's puzzle. Beat your turns?" : 'Start at the server and work outwards, or start in the corners.';
    draw();
  }
  function load(m) {
    mode = m; day = today(); size = m === 'daily' ? 7 : +m; server = (size * size - 1) / 2;
    const rnd = m === 'daily' ? seeded(day) : Math.random;
    solution = grow(rnd); spin = [];
    do startAt = solution.map(() => Math.floor(rnd() * 4)); while ((spin = startAt, reach().filter(d => d >= 0).length > size));
    par = solution.reduce((sum, _, i) => sum + Math.abs(needs(i)), 0);
    for (const b of $('modes').children) b.setAttribute('aria-pressed', b.dataset.m === m);
    $('board').style.gridTemplateColumns = `repeat(${size},minmax(0,1fr))`;
    $('board').innerHTML = solution.map((_, i) => tile(i)).join('');
    begin();
  }

  $('board').addEventListener('click', e => { const b = e.target.closest('button'); if (b) move(+b.dataset.i, e.shiftKey ? -1 : 1); });
  $('board').addEventListener('contextmenu', e => {
    const b = e.target.closest('button'); if (!b) return;
    e.preventDefault(); if (e.pointerType !== 'touch') move(+b.dataset.i, -1);
  });
  $('board').addEventListener('keydown', e => {
    const d = { ArrowUp: [0, -1], ArrowRight: [1, 0], ArrowDown: [0, 1], ArrowLeft: [-1, 0] }[e.key], b = e.target.closest('button');
    if (!d || !b) return;
    e.preventDefault(); const n = next(+b.dataset.i, ...d); if (n < 0) return;
    b.tabIndex = -1; cells()[n].tabIndex = 0; cells()[n].focus();
  });
  $('modes').addEventListener('click', e => { const b = e.target.closest('button'); if (b) load(b.dataset.m); });
  $('undo').addEventListener('click', () => { const p = past.pop(); if (p) move(p[0], -p[1], true); });
  $('reset').addEventListener('click', begin);
  $('next').addEventListener('click', () => load(mode === 'daily' ? '7' : mode));
  $('hint').addEventListener('click', () => {
    // Prefer a wrong tile that touches the connected part, so the hint helps right away
    const dist = reach(), wrong = solution.map((_, i) => i).filter(needs);
    const near = wrong.filter(i => dist[i] >= 0 || DIRS.some(([, x, y]) => { const n = next(i, x, y); return n >= 0 && dist[n] >= 0; }));
    const i = (near.length ? near : wrong)[0]; if (i === undefined) return;
    hints++; move(i, needs(i));
    if (!solved) { cells()[i].classList.add('hinted'); $('say').textContent = 'That tile is now right.'; }
  });
  load('daily');
})();
