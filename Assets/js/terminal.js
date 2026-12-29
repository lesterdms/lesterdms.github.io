// A small terminal that really drives the page
(() => {
  const $ = id => document.getElementById(id);
  const term = $('term'), out = $('term-out'), input = $('term-in');
  const jobs = { etap: 'ETAP', globe: 'Globe Telecom', taskstack: 'taskstack', klyro: 'klyro' };
  const sections = ['home', 'skills', 'experience', 'projects', 'certificates', 'design', 'contact'];
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const print = (text, cls = '') => { const d = document.createElement('div'); d.className = cls; d.textContent = text; out.append(d); out.scrollTop = out.scrollHeight; };
  const go = el => el.scrollIntoView({ behavior: calm ? 'auto' : 'smooth', block: 'center' });
  const pods = () => [...$('pods').children];
  const tools = place => [...$('stages').querySelectorAll('button')].filter(b => !place || b.dataset.u.split(' ').includes(place)).map(b => b.textContent);

  const commands = {
    help: ['show this list', () => Object.entries(commands).map(([k, [d]]) => (usage[k] || k).padEnd(20) + d).join('\n')],
    whoami: ['who I am', () => 'Lester Dave Salazar, DevOps Engineer at ETAP.\nCI/CD, Go, Ansible, Docker and Linux for 10,000+ payment kiosks.'],
    skills: ['list tools, all or by place', ([p]) => {
      if (p && !jobs[p]) return fail(`Unknown place "${p}". Try: ${Object.keys(jobs).join(', ')}`);
      $('filters').querySelector(`[data-f="${p || ''}"]`).click(); go($('filters'));
      return tools(p).join(', ');
    }],
    deploy: ['roll out to the fleet', ([flag]) => {
      if (flag && flag !== '--bad') return fail(`Unknown option "${flag}". Try: deploy --bad`);
      go($('fleet')); fleet.release(!!flag);
      return flag ? 'Shipping a bad release. Watch the health checks.' : 'Rollout started. Canary first.';
    }],
    chaos: ['knock kiosks over', () => { go($('fleet')); fleet.chaos(); return 'Kiosks down. They will get back up.'; }],
    status: ['fleet status', () => fleet.status()],
    pods: ['list klyro pods', () => pods().map(b => b.children[1].textContent.padEnd(8) + b.children[2].textContent).join('\n')],
    kill: ['kill a klyro pod', ([name]) => {
      const b = pods().find(b => b.children[1].textContent === name);
      if (!b) return fail('Which pod? Try: kill web-2');
      go(b); b.click(); return `Killed ${name}. The reconciler will notice.`;
    }],
    load: ['send taskstack traffic', ([n]) => {
      if (!/^\d+$/.test(n || '') || +n > 100) return fail('Give a number from 0 to 100. Try: load 80');
      $('load').value = n; $('load').dispatchEvent(new Event('input')); go($('load')); return $('load-text').textContent;
    }],
    goto: ['jump to a section', ([s]) => {
      if (!sections.includes(s)) return fail(`Sections: ${sections.join(', ')}`);
      $(s).scrollIntoView({ behavior: calm ? 'auto' : 'smooth' }); return `Going to ${s}.`;
    }],
    cv: ['download my CV', () => { document.querySelector('a[download]').click(); return 'Downloading.'; }],
    play: ['play UpLink, a network puzzle', () => { location.href = 'uplink.html'; return 'Connecting.'; }],
    clear: ['clear the screen', () => { out.textContent = ''; }],
    exit: ['close the terminal', () => { toggle(false); }],
  };
  const usage = { skills: 'skills [etap]', deploy: 'deploy [--bad]', kill: 'kill <pod>', load: 'load <0-100>', goto: 'goto <section>' };
  const fail = text => { print(text, 'err'); };
  const history = []; let at = 0;
  function run(line) {
    line = line.trim(); if (!line) return;
    history.push(line); at = history.length; print('$ ' + line, 'cmd');
    const [name, ...args] = line.toLowerCase().split(/\s+/);
    if (name === 'sudo') return fail('visitor is not in the sudoers file. This attempt has been logged.');
    if (!Object.hasOwn(commands, name)) return fail(`${name}: command not found. Type help.`);
    const text = commands[name][1](args);
    if (text) print(text);
  }
  function toggle(open) {
    term.hidden = !open; $('term-open').setAttribute('aria-expanded', open);
    if (open) { if (!out.childElementCount) print('Type a command, or tap one below. These control the page behind this window.'); input.focus({ preventScroll: true }); }
    else $('term-open').focus({ preventScroll: true });
  }
  $('term-try').innerHTML = ['help', 'deploy', 'deploy --bad', 'chaos', 'kill web-2', 'load 90', 'skills etap', 'play'].map(c => `<button type="button">${c}</button>`).join('');
  $('term-try').addEventListener('click', e => { const b = e.target.closest('button'); if (b) run(b.textContent); });
  $('term-form').addEventListener('submit', e => { e.preventDefault(); run(input.value); input.value = ''; });
  $('term-open').addEventListener('click', () => toggle(term.hidden));
  $('term-close').addEventListener('click', () => toggle(false));
  input.addEventListener('keydown', e => {
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault(); at = Math.max(0, Math.min(history.length, at + (e.key === 'ArrowUp' ? -1 : 1))); input.value = history[at] || '';
    } else if (e.key === 'Tab' && input.value && !e.shiftKey) {
      const hit = Object.keys(commands).filter(c => c.startsWith(input.value));
      if (hit.length === 1 && hit[0] !== input.value) { e.preventDefault(); input.value = hit[0] + ' '; }
    }
  });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && !term.hidden) toggle(false);
    if (e.key === '`' && !/^(INPUT|TEXTAREA)$/.test(e.target.tagName)) { e.preventDefault(); toggle(term.hidden); }
  });
})();
