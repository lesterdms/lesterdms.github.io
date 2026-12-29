var $ = id => document.getElementById(id);
var calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

// Mobile menu
const menuButton = $('menu-button'), menu = $('menu');
const setMenu = open => { menu.classList.toggle('open', open); menuButton.setAttribute('aria-expanded', open); };
menuButton.addEventListener('click', () => setMenu(!menu.classList.contains('open')));
menu.addEventListener('click', e => { if (e.target.closest('a')) setMenu(false); });
document.addEventListener('keydown', e => { if (e.key === 'Escape') setMenu(false); });

// Skills: pick a place to light its tools, or a tool to light its places
if ($('filters')) {
  const names = { etap: 'ETAP', globe: 'Globe Telecom', taskstack: 'taskstack', klyro: 'klyro' };
  const places = [...$('filters').children], tools = [...$('stages').querySelectorAll('button')];
  const used = t => t.dataset.u.split(' ');
  const list = a => a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a.at(-1);
  const mark = (place, tool) => {
    for (const p of places) {
      p.setAttribute('aria-pressed', tool ? false : p.dataset.f === place);
      p.classList.toggle('hit', !!tool && used(tool).includes(p.dataset.f));
    }
    $('stages').classList.toggle('filtering', !!(place || tool));
    for (const t of tools) t.classList.toggle('on', tool ? t === tool : !!place && used(t).includes(place));
    $('where').textContent = tool ? `${tool.textContent}: used at ${list(used(tool).map(u => names[u]))}`
      : place ? `${names[place]}: ${tools.filter(t => used(t).includes(place)).length} of ${tools.length} tools` : `${tools.length} tools in all`;
  };
  $('filters').addEventListener('click', e => { const b = e.target.closest('button'); if (b) mark(b.dataset.f); });
  $('stages').addEventListener('click', e => {
    const b = e.target.closest('button');
    if (b) b.classList.contains('on') && places.some(p => p.classList.contains('hit')) ? mark('') : mark('', b);
  });
  mark('');
}

// klyro: kill a container, the reconciler brings it back
if ($('pods')) {
  const pods = ['web-1', 'web-2', 'web-3'].map(name => ({ name, up: true, restarts: 0 }));
  const box = up => {
    const [face, side, top, rib] = up ? ['#b873da', '#7d459b', '#e0b5f3', '#9a59ba'] : ['#4a2b5c', '#341c43', '#5e3b72', '#3d2250'];
    // Same oblique angle for every face: depth is (+26,-18), light from the upper left
    const front = [17, 28, 39, 50, 61, 72, 83, 94].map(x => `<path d="M${x} 33V83" stroke="${rib}" stroke-width="5"/><path d="M${x - 3} 33V83" stroke="${top}" stroke-width="1" opacity=".7"/>`).join('');
    const end = [113, 119, 125].map(x => `<path d="M${x} ${32 - (x - 108) * .69}V${81 - (x - 108) * .69}" stroke="${rib}" stroke-width="2.5"/>`).join('');
    const light = up ? '#fff' : '#ff7354';
    return `<svg viewBox="0 0 140 100" aria-hidden="true"><path d="M8 93H108L134 75L139 79L113 97H14Z" fill="#000" opacity=".45"/><path d="M8 26L34 8H134L108 26Z" fill="${top}"/><path d="M108 26L134 8V74L108 92Z" fill="${side}"/><path d="M8 26H108V92H8Z" fill="${face}"/>${front}${end}<path d="M8 26H108V31H8ZM8 85H108V92H8Z" fill="${rib}"/><path d="M8 26H12V92H8ZM104 26H108V92H104Z" fill="${top}"/><path d="M8 26.5H108" stroke="#fff" stroke-opacity=".6"/><circle cx="98" cy="38" r="3.5" fill="${light}"/></svg>`;
  };
  $('pods').innerHTML = pods.map((p, i) => `<button type="button" data-i="${i}"><div></div><b>${p.name}</b><span></span></button>`).join('');
  const log = text => {
    const p = document.createElement('div');
    p.textContent = text; $('log').append(p);
    while ($('log').children.length > 4) $('log').firstChild.remove();
  };
  const draw = i => {
    const p = pods[i], b = $('pods').children[i];
    b.className = p.up ? '' : 'down';
    b.firstChild.innerHTML = box(p.up);
    b.lastChild.textContent = (p.up ? 'Running' : 'Exited') + `, ${p.restarts} restart${p.restarts === 1 ? '' : 's'}`;
    b.setAttribute('aria-label', `Kill ${p.name}. ${b.lastChild.textContent}`);
  };
  pods.forEach((_, i) => draw(i));
  log('3 pods wanted, 3 running. Nothing to do.');
  $('pods').addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b || !pods[b.dataset.i].up) return;
    pods[b.dataset.i].up = false; draw(b.dataset.i);
    log(`docker kill klyro-${pods[b.dataset.i].name}`);
  });
  const tick = () => {
    pods.forEach((p, i) => {
      if (p.up) return;
      p.up = true; p.restarts++; draw(i);
      log(`${p.name} exited, wanted running. Restarted.`);
    });
    if (!calm && $('ring').animate)
      $('ring').animate([{ strokeDashoffset: 100 }, { strokeDashoffset: 0 }], { duration: 2000 });
  };
  tick(); setInterval(tick, 2000);
}

// taskstack: replicas follow CPU, clamped to 2..5 with a 50% target
if ($('load')) {
  $('replicas').innerHTML = '<div class="rep"><i></i><span></span></div>'.repeat(5);
  const update = () => {
    const total = $('load').value * 3.5;            // load, in percent of one replica
    const want = Math.min(5, Math.max(2, Math.ceil(total / 50)));
    const cpu = Math.round(total / want);
    [...$('replicas').children].forEach((r, i) => {
      const on = i < want;
      r.className = 'rep' + (on ? ' on' : '') + (on && cpu > 50 ? ' hot' : '');
      r.firstChild.style.transform = `scaleY(${on ? cpu / 100 : 0})`;
      r.lastChild.textContent = on ? cpu + '%' : '';
    });
    $('load-text').textContent = `${want} replicas, ${cpu}% CPU each` + (cpu > 50 ? ', at the limit' : '');
  };
  $('load').addEventListener('input', update);
  update();
}

// Contact form: send through Formspree in the background, so visitors stay on the page.
// Without JavaScript the form still posts to Formspree the normal way.
if ($('contact-form')) {
  const form = $('contact-form'), button = form.querySelector('button'), status = $('form-status');
  form.addEventListener('submit', async e => {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(form));
    const done = () => { form.reset(); status.textContent = "Message sent. I'll reply to your email."; };
    if (data._gotcha) return done();          // a bot filled in the hidden field
    delete data._gotcha;
    button.disabled = true; status.textContent = 'Sending...';
    const slow = setTimeout(() => { status.textContent = 'Still sending. Thanks for waiting...'; }, 6000);
    let giveUp;
    try {
      const send = fetch(form.action, {
        method: 'POST', keepalive: true,      // carries on if the visitor leaves the page
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify(data),
      }).then(async res => {
        const reply = await res.json();
        if (!res.ok || reply.ok !== true) throw new Error(JSON.stringify(reply));
      });
      await Promise.race([send, new Promise((_, no) => { giveUp = setTimeout(() => no(new Error('timeout')), 25000); })]);
      done();
    } catch (err) {
      console.warn(err);
      status.textContent = err.message === 'timeout'
        ? "This is taking too long, so I can't confirm it was sent. To be sure, email me at salazarlesterdave@gmail.com."
        : "That didn't send. Your message is still here, or you can email me at salazarlesterdave@gmail.com.";
    }
    clearTimeout(slow); clearTimeout(giveUp); button.disabled = false;
  });
}
