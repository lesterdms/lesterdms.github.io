// Hero: 10,000 kiosks in 3D (plain WebGL2, no library), with a flat 2D fallback.
var fleet = (() => {
  const $ = id => document.getElementById(id);
  const canvas = $('fleet');
  if (!canvas) return null;
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const N = 10000, SIDE = 100;
  const OLD = 0, BUSY = 1, NEW = 2, BAD = 3;
  const RGB = [[104, 62, 134], [255, 255, 255], [214, 146, 246], [255, 90, 54]];
  const state = new Uint8Array(N).fill(NEW);
  const before = new Uint8Array(N);          // what a knocked-over kiosk returns to
  const healAt = new Float64Array(N);        // when it gets back up, 0 = not knocked over
  const hop = new Float32Array(N), fall = new Float32Array(N);
  let dirty = true, knocked = 0;
  let maxDpr = 2, idle = !calm, slow = 0;      // lowered on machines that can't keep up

  const set = (i, s) => {
    if (healAt[i]) { healAt[i] = 0; knocked--; }
    state[i] = s; dirty = true;
    if (s === BUSY && !calm) hop[i] = 1;
  };
  const setAll = s => { for (let i = 0; i < N; i++) set(i, s); };

  // ---------- 3D renderer ----------
  const VS = `#version 300 es
  in vec3 pos; in vec3 nor; in vec2 cell; in vec3 col; in vec2 anim;
  uniform float time, aspect, f, pitch, turn; uniform vec3 eye, mouse;
  out vec3 vCol, vNor, vPos; out float vFog;
  void main() {
    vec3 p = pos;
    float a = anim.y * 1.45, c = cos(a), s = sin(a);
    p = vec3(p.x, p.y * c + p.z * s, -p.y * s + p.z * c);
    vec3 n = vec3(nor.x, nor.y * c + nor.z * s, -nor.y * s + nor.z * c);
    float d = distance(cell, mouse.xy);
    p.y += anim.x * 2.2 + mouse.z * 2.6 * exp(-d * d / 22.0);
    p.y += 0.28 * sin(cell.x * 0.16 + cell.y * 0.11 + time * 1.3);
    p.xz += cell;
    float ct = cos(turn), st = sin(turn);
    p.xz = mat2(ct, st, -st, ct) * (p.xz + vec2(0, 50)) - vec2(0, 50);
    vec3 q = p - eye;
    float y = dot(q, vec3(0, cos(pitch), -sin(pitch)));
    float z = dot(q, vec3(0, -sin(pitch), -cos(pitch)));
    gl_Position = vec4(q.x * f / aspect, y * f, 1.01 * z - 2.0, z);
    vCol = col; vNor = n; vPos = pos;
    vFog = clamp(-cell.y / 100.0, 0.0, 1.0);
  }`;
  const FS = `#version 300 es
  precision mediump float;
  in vec3 vCol, vNor, vPos; in float vFog; out vec4 o;
  void main() {
    float light = 0.34 + 0.5 * max(vNor.y, 0.0) + 0.2 * max(-vNor.x, 0.0) + 0.24 * max(vNor.z, 0.0);
    vec3 c = vCol * light;
    if (vPos.z > 0.27 && vPos.y > 0.85 && vPos.y < 1.5 && abs(vPos.x) < 0.24) c = vCol * 1.1;
    o = vec4(mix(c, vec3(0.17, 0.08, 0.22), vFog * 0.45), 1.0);
  }`;
  let gl = null, loc, buf, view = { eye: [0, 40, 44], pitch: .5, f: 3, aspect: 3 };
  const inst = new Uint8Array(N * 4), anim = new Float32Array(N * 2);
  const mouse = { x: 0, z: 0, on: 0, want: 0, turn: 0, wantTurn: 0 };

  function box() {
    const x = .33, z = .28, h = 1.7, v = [];
    const quad = (n, a, b, c, d) => { for (const p of [a, b, c, a, c, d]) v.push(...p, ...n); };
    quad([0, 0, 1], [-x, 0, z], [x, 0, z], [x, h, z], [-x, h, z]);
    quad([0, 1, 0], [-x, h, z], [x, h, z], [x, h, -z], [-x, h, -z]);
    quad([-1, 0, 0], [-x, 0, -z], [-x, 0, z], [-x, h, z], [-x, h, -z]);
    quad([1, 0, 0], [x, 0, z], [x, 0, -z], [x, h, -z], [x, h, z]);
    quad([0, -1, 0], [-x, 0, -z], [x, 0, -z], [x, 0, z], [-x, 0, z]);
    return new Float32Array(v);
  }
  function initGL() {
    const g = gl || canvas.getContext('webgl2', { antialias: true, alpha: true });
    if (!g) return false;
    const prog = g.createProgram();
    for (const [t, src] of [[g.VERTEX_SHADER, VS], [g.FRAGMENT_SHADER, FS]]) {
      const s = g.createShader(t); g.shaderSource(s, src); g.compileShader(s); g.attachShader(prog, s);
    }
    g.linkProgram(prog);
    if (!g.getProgramParameter(prog, g.LINK_STATUS)) { console.warn(g.getProgramInfoLog(prog)); return false; }
    g.useProgram(prog); gl = g;
    loc = {};
    for (const u of ['time', 'aspect', 'f', 'pitch', 'turn', 'eye', 'mouse']) loc[u] = g.getUniformLocation(prog, u);
    const attr = (name, data, size, type, norm, stride, off, div, use) => {
      const l = g.getAttribLocation(prog, name);
      g.enableVertexAttribArray(l); g.vertexAttribPointer(l, size, type, norm, stride, off); g.vertexAttribDivisor(l, div);
    };
    const make = (data, usage) => { const b = g.createBuffer(); g.bindBuffer(g.ARRAY_BUFFER, b); g.bufferData(g.ARRAY_BUFFER, data, usage); return b; };
    const shape = box(); buf = { count: shape.length / 6 };
    make(shape, g.STATIC_DRAW);
    attr('pos', 0, 3, g.FLOAT, false, 24, 0, 0); attr('nor', 0, 3, g.FLOAT, false, 24, 12, 0);
    make(Float32Array.from({ length: N * 2 }, (_, k) => k % 2 ? -Math.floor((k >> 1) / SIDE) - .5 : (k >> 1) % SIDE - 49.5), g.STATIC_DRAW);
    attr('cell', 0, 2, g.FLOAT, false, 0, 0, 1);
    buf.col = make(inst, g.DYNAMIC_DRAW); attr('col', 0, 3, g.UNSIGNED_BYTE, true, 4, 0, 1);
    buf.anim = make(anim, g.DYNAMIC_DRAW); attr('anim', 0, 2, g.FLOAT, false, 0, 0, 1);
    g.enable(g.DEPTH_TEST); g.clearColor(0, 0, 0, 0);
    return true;
  }
  function draw3D(t) {
    for (let i = 0; i < N; i++) {
      const c = RGB[state[i]]; inst[i * 4] = c[0]; inst[i * 4 + 1] = c[1]; inst[i * 4 + 2] = c[2];
      anim[i * 2] = hop[i]; anim[i * 2 + 1] = fall[i];
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, buf.col); gl.bufferSubData(gl.ARRAY_BUFFER, 0, inst);
    gl.bindBuffer(gl.ARRAY_BUFFER, buf.anim); gl.bufferSubData(gl.ARRAY_BUFFER, 0, anim);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.uniform1f(loc.time, calm ? 0 : t / 1000); gl.uniform1f(loc.aspect, view.aspect); gl.uniform1f(loc.f, view.f);
    gl.uniform1f(loc.pitch, view.pitch); gl.uniform1f(loc.turn, mouse.turn);
    gl.uniform3fv(loc.eye, view.eye); gl.uniform3f(loc.mouse, mouse.x, mouse.z, mouse.on);
    gl.drawArraysInstanced(gl.TRIANGLES, 0, buf.count, N);
  }

  // ---------- flat fallback ----------
  let ctx = null;
  function draw2D() {
    const w = canvas.width / SIDE, h = canvas.height / SIDE;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    for (let i = 0; i < N; i++) {
      ctx.fillStyle = `rgb(${RGB[state[i]]})`;
      ctx.fillRect(i % SIDE * w, (SIDE - 1 - Math.floor(i / SIDE)) * h, w * .75, h * .75);
    }
  }

  function resize() {
    const w = canvas.clientWidth; if (!w) return;
    const h = Math.round(w > 900 ? Math.min(560, w * .34) : w * .62), dpr = Math.min(devicePixelRatio || 1, maxDpr);
    canvas.style.height = h + 'px'; canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    // Pull the camera back until the front row fits, then aim at the middle of the field
    const half = 18 * Math.PI / 180, aspect = w / h;
    let D = 10, H, pitch;
    for (; D < 400; D += 1) {
      H = D * (aspect > 2.4 ? .95 : 1.1);
      const near = Math.atan(H / D), far = Math.atan(H / (D + SIDE)); pitch = (near + far) / 2;
      const depth = D * Math.cos(pitch) + H * Math.sin(pitch);
      if (55 / (depth * Math.tan(half) * aspect) < .95 && near - far < half * 1.62) break;
    }
    view = { aspect, f: 1 / Math.tan(half), eye: [0, H, D], pitch };
    dirty = true;
  }
  // Which spot on the ground is under the pointer
  function pick(e) {
    const r = canvas.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
    if (!gl) return { x: x * SIDE - 50, z: -(1 - y) * SIDE };
    const u = (x * 2 - 1) * view.aspect / view.f, v = (1 - y * 2) / view.f, s = Math.sin(view.pitch), c = Math.cos(view.pitch);
    const dy = -s + v * c, dz = -c - v * s; if (dy >= 0) return null;
    const t = -view.eye[1] / dy, px = u * t, pz = view.eye[2] + dz * t + 50, ct = Math.cos(mouse.turn), st = Math.sin(mouse.turn);
    return { x: ct * px + st * pz, z: -st * px + ct * pz - 50 };
  }
  // Knock over every kiosk near a point; each gets back up a moment later
  function knock(x, z, radius) {
    const now = performance.now();
    for (let r = Math.max(0, Math.floor(-z - radius)); r < Math.min(SIDE, -z + radius); r++)
      for (let c = Math.max(0, Math.floor(x + 50 - radius)); c < Math.min(SIDE, x + 50 + radius); c++) {
        const i = r * SIDE + c;
        if (state[i] === BAD || Math.hypot(c - 49.5 - x, r + .5 + z) > radius) continue;
        before[i] = state[i] === BUSY ? NEW : state[i];
        state[i] = BAD; healAt[i] = now + 1200 + Math.random() * 2600; knocked++; dirty = true;
      }
    tell();
  }

  // ---------- status text ----------
  let run = 0, rolling = false, version = 20, rest = '10,000 kiosks on v2.0', told = 0;
  const fmt = n => n.toLocaleString('en-US'), ver = v => 'v' + (v / 10).toFixed(1);
  const show = (status, kiosk, done, v) => {
    $('fleet-status').textContent = rest = status; $('k-state').textContent = kiosk; $('k-ver').textContent = ver(v);
    $('k-bar').setAttribute('width', done / N * 100); $('k-count').textContent = fmt(done) + (done === N ? ' kiosks' : ' updated');
  };
  function tell() {
    if (rolling) return;
    if (knocked) { $('fleet-status').textContent = `${fmt(knocked)} kiosks down, recovering`; $('k-state').textContent = 'Recovering'; told = 1; }
    else if (told) { told = 0; $('fleet-status').textContent = `All back up. ${rest}`; $('k-state').textContent = 'Up to date'; }
  }

  // ---------- main loop, paused when off screen ----------
  let visible = true, last = 0, lastTell = 0;
  function loop(t) {
    requestAnimationFrame(loop);
    const dt = Math.min(.05, (t - last) / 1000); last = t;
    let moving = false;
    if (knocked) for (let i = 0; i < N; i++) if (healAt[i] && t > healAt[i]) set(i, before[i]), hop[i] = calm ? 0 : .6;
    if ((knocked || told) && t - lastTell > 150) { lastTell = t; tell(); }
    if (!visible) return;
    // Slow machine: first draw fewer pixels, then stop the idle motion
    slow = dt > .04 ? slow + 1 : Math.max(0, slow - 1);
    if (slow > 40) { slow = 0; if (maxDpr > 1) { maxDpr = 1; resize(); } else idle = false; }
    for (let i = 0; i < N; i++) {
      const goal = state[i] === BAD ? 1 : 0;
      if (hop[i] > 0) { hop[i] = Math.max(0, hop[i] - dt * 2.4); moving = true; }
      if (fall[i] !== goal) { const d = goal - fall[i]; fall[i] = calm || Math.abs(d) < .01 ? goal : fall[i] + d * Math.min(1, dt * 9); moving = true; }
    }
    mouse.on += (mouse.want - mouse.on) * Math.min(1, dt * 8); mouse.turn += (mouse.wantTurn - mouse.turn) * Math.min(1, dt * 3);
    const pointing = mouse.want || mouse.on > .01;
    if (gl ? idle || dirty || moving || pointing : dirty) { dirty = false; gl ? draw3D(t) : draw2D(); }
  }

  // ---------- rollouts ----------
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const spread = () => {
    const cx = Math.random() * SIDE, cz = Math.random() * 40;
    const d = Float32Array.from({ length: N }, (_, i) => Math.hypot(i % SIDE - cx, Math.floor(i / SIDE) - cz) + Math.random() * 14);
    return Uint16Array.from({ length: N }, (_, i) => i).sort((a, b) => d[a] - d[b]);
  };
  async function sweep(order, from, to, ms, pickState, onStep, id) {
    if (calm) ms = 1;
    const t0 = performance.now(), lag = Math.max(8, Math.round((to - from) * .12));
    let head = from, tail = from;
    while (tail < to) {
      await new Promise(requestAnimationFrame);
      if (id !== run) return false;
      const goal = Math.round(from + (to - from + lag) * Math.min(1, (performance.now() - t0) / ms));
      for (; head < Math.min(to, goal); head++) set(order[head], BUSY);
      for (; tail < Math.min(to, goal - lag); tail++) set(order[tail], pickState());
      onStep(tail);
    }
    return true;
  }
  async function release(bad) {
    const id = ++run, next = version + 1, order = spread();
    rolling = true; told = 0; setAll(OLD);
    let done = 0;
    for (const [name, to] of [['Canary', 100], ['Phase 1', 1000], ['Phase 2', 5000], ['Phase 3', N]]) {
      const fails = bad && name === 'Phase 1', status = `${name}: ${ver(next)} going to ${fmt(to)} kiosks`;
      if (!await sweep(order, done, to, 700 + (to - done) * .35, () => fails && Math.random() < .35 ? BAD : NEW,
        n => show(status, 'Updating', n, next), id)) return;
      done = to;
      if (fails) {
        show('Health checks failed. Rollout stopped.', 'Unhealthy', done, next);
        await wait(1500); if (id !== run) return;
        const text = `Rolling ${fmt(done)} kiosks back to ${ver(version)}`;
        if (!await sweep(order.slice(0, done).reverse(), 0, done, 1400, () => OLD, n => show(text, 'Rolling back', done - n, next), id)) return;
        setAll(NEW); show(`Rolled back. ${fmt(N - done)} kiosks never saw the bad release.`, 'Up to date', N, version);
        rolling = false; return;
      }
      if (done < N) { show(`${name} healthy. Watching before going wider.`, 'Healthy', done, next); await wait(calm ? 300 : 900); if (id !== run) return; }
    }
    version = next; show(`All ${fmt(N)} kiosks on ${ver(version)}`, 'Up to date', N, version); rolling = false;
  }
  const chaos = () => { for (let k = 0; k < 4; k++) knock(Math.random() * 80 - 40, -8 - Math.random() * 60, 5 + Math.random() * 4); };

  // ---------- start ----------
  try { initGL(); } catch (e) { console.warn(e); gl = null; }
  if (!gl) ctx = canvas.getContext('2d');
  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); visible = false; });
  canvas.addEventListener('webglcontextrestored', () => { initGL(); visible = true; dirty = true; });
  canvas.addEventListener('pointermove', e => {
    const p = pick(e); if (!p) return;
    mouse.x = p.x; mouse.z = p.z; mouse.want = calm ? 0 : 1;
    if (!calm) mouse.wantTurn = ((e.clientX / innerWidth) - .5) * .16;
    if (e.buttons & 1) knock(p.x, p.z, 4);
  });
  canvas.addEventListener('pointerleave', () => { mouse.want = 0; mouse.wantTurn = 0; });
  canvas.addEventListener('pointerdown', e => { const p = pick(e); if (p) knock(p.x, p.z, 5); });
  $('ship').addEventListener('click', () => release(false));
  $('break').addEventListener('click', () => release(true));
  $('chaos').addEventListener('click', chaos);
  let seen = 0;
  new ResizeObserver(() => {
    if (canvas.clientWidth === seen) return;
    seen = canvas.clientWidth; requestAnimationFrame(resize);
  }).observe(canvas.parentElement);
  new IntersectionObserver(e => { visible = e.at(-1).isIntersecting; }).observe(canvas);
  resize(); requestAnimationFrame(loop);
  if (!calm) setTimeout(() => { if (!run && !knocked) release(false); }, 900);
  return { release, chaos, status: () => $('fleet-status').textContent, is3D: () => !!gl };
})();
