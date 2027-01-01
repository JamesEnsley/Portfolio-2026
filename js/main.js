// One selector drives everything: the 3D scenes (models.js), the photos and the details beside them.
(() => {
  const $ = id => document.getElementById(id), still = matchMedia('(prefers-reduced-motion:reduce)').matches;
  const items = [...document.querySelectorAll('.details article')], ids = items.map(a => a.id), tabs = [...document.querySelectorAll('[data-pick]')];
  // each article lists its scenes as "id:name:note:seconds", separated by |
  const scenes = items.map(a => a.dataset.scenes.split('|').map(s => { const [id, name, note, secs] = s.split(':'); return { id, name, note, secs: +secs }; }));
  const stage = $('stage'), photo = $('photo'), thumbs = $('thumbs'), next = $('next'), picker = document.querySelector('.picker'), bars = [...document.querySelectorAll('.lanes a')], work = $('work'), ex = document.querySelector('.explorer');
  document.documentElement.classList.add('js');
  let loading = true;
  const more = $('more'), role = () => items[at].querySelector('section.now');
  let at = 0, scene = 0, touring = !still, waited = 0, hover = false, reading = false, held = false; // held: one role was picked on the timeline, so stay on it
  items.forEach(a => a.querySelector('section').classList.add('now'));

  const mark = (n = -1) => { // show photo n, or the model
    [...thumbs.children].forEach((b, i) => b.setAttribute('aria-pressed', i === n));
    const a = items[at].querySelectorAll('.shots a')[n]; photo.hidden = !a; stage.classList.toggle('photo', !!a);
    if (a) { const img = a.querySelector('img'); photo.className = a.className; photo.querySelector('a').href = a.href; photo.querySelector('img').src = a.href; photo.querySelector('img').alt = img.alt; photo.querySelector('figcaption').textContent = img.alt; }
  };
  const play = i => { // show one 3D scene
    scene = i; waited = 0; const s = scenes[at][i]; $('note').textContent = s.note;
    $('model').setAttribute('aria-label', `${items[at].dataset.label}: ${s.name}${s.id === 'thermal' ? ', animated P-h diagram beside a heat pump schematic with compressor, condenser, expansion valve and evaporator' : ', 3D pixel model. Drag or use the arrow keys to turn it.'}`);
    items[at].querySelectorAll('section').forEach((x, n) => x.classList.toggle('now', n === i)); // show only the role this scene belongs to
    bars.forEach(b => { if (b.hash === '#' + ids[at] && +b.dataset.scene === i) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current'); }); // light up its timeline bar
    if (stage.classList.contains('no3d')) stage.style.backgroundImage = `url(img/model-${s.id}.png)`;
    mark(); document.dispatchEvent(new CustomEvent('part', { detail: s.id }));
  };
  const show = (id, first = 0) => {
    held = false; at = ids.indexOf(id); const it = items[at], shots = [...it.querySelectorAll('.shots img')];
    items.forEach(a => { a.classList.toggle('on', a === it); a.inert = a !== it; });
    tabs.forEach(b => { b.setAttribute('aria-pressed', b.dataset.pick === id); b.style.removeProperty('--t'); });
    work.className = it.className.replace(' on', ''); $('info').hidden = !it.querySelector('.more'); next.textContent = 'Next: ' + items[(at + 1) % ids.length].dataset.label;
    thumbs.replaceChildren(...shots.map((img, i) => {
      const b = document.createElement('button'), pic = document.createElement('img'); b.type = 'button'; pic.src = img.getAttribute('src'); pic.alt = ''; b.append(pic); b.setAttribute('aria-label', 'Photo: ' + img.alt);
      b.onclick = () => { stop(); mark(b.getAttribute('aria-pressed') === 'true' ? -1 : i); }; return b;
    })); thumbs.hidden = !shots.length;
    play(first);
  };
  const stop = () => { touring = false; tabs.forEach(b => b.style.removeProperty('--t')); };
  const choose = (id, first) => { stop(); show(id, first); history.replaceState(null, '', '#' + id); };
  // bring the whole explorer on screen if part of it is cut off
  const reveal = () => { const r = ex.getBoundingClientRect(); if (r.bottom <= innerHeight && r.top >= 0) return; (r.bottom - work.getBoundingClientRect().top < innerHeight - 8 ? work : picker).scrollIntoView(); }; // the whole section if it fits, otherwise from the tabs down

  tabs.forEach(b => { b.onclick = () => { choose(b.dataset.pick); reveal(); }; });
  $('back').onclick = () => { mark(); $('model').focus(); };
  next.onclick = () => { choose(ids[(at + 1) % ids.length]); reveal(); };
  document.addEventListener('touched', () => { stop(); waited = Math.min(waited, 0) - .5; waited = Math.max(waited, -8); }); // handling the model delays the next scene

  // Until someone picks something, step through every item. An item with several scenes keeps switching between them.
  ex.addEventListener('pointermove', e => { if (e.pointerType === 'mouse') hover = true; });
  ex.addEventListener('pointerleave', () => { hover = false; });
  setInterval(() => {
    const top = stage.getBoundingClientRect().top; if (still || loading || document.hidden || more.open || !photo.hidden || top > innerHeight * .8) return;
    const n = scenes[at].length, last = scene === n - 1, busy = hover || top < 0; if (held || (n > 1 && (reading || top < 0)) || (touring && last && busy && n === 1)) return; // never swap text while it is being read
    waited += .2; if (touring) tabs.find(b => b.dataset.pick === ids[at]).style.setProperty('--t', Math.min(1, (scene + waited / scenes[at][scene].secs) / n));
    if (waited < scenes[at][scene].secs) return;
    if (last && touring && !busy) show(ids[(at + 1) % ids.length]); else if (n > 1) play((scene + 1) % n); else waited = 0;
  }, 200);

  const details = document.querySelector('.details');
  details.addEventListener('pointerenter', e => { reading = e.pointerType === 'mouse'; }); details.addEventListener('pointerleave', () => { reading = false; });

  // More info: a window with the longer write-up of a project; the page behind it is blurred and paused
  const text = more.querySelector('.text');
  $('info').onclick = () => {
    stop(); const s = role(); more.className = work.className;
    $('more-title').textContent = s.querySelector('h4').textContent; more.querySelector('.role').textContent = items[at].querySelector('h3').textContent.trim() + ', ' + s.querySelector('.role').textContent;
    text.innerHTML = items[at].querySelector('.more').innerHTML; root.style.paddingRight = innerWidth - root.clientWidth + 'px'; root.style.overflow = 'hidden';
    const b = $('info').getBoundingClientRect(); more.showModal(); text.scrollTop = 0;
    // it grows out of the button
    more.style.setProperty('--x', b.x + b.width / 2 - innerWidth / 2 + 'px'); more.style.setProperty('--y', b.y + b.height / 2 - innerHeight / 2 + 'px');
  };
  const shut = async () => { if (more.classList.contains('closing')) return; more.classList.add('closing'); await Promise.allSettled(more.getAnimations().map(a => a.finished)); more.close(); };
  $('close').onclick = shut;
  more.addEventListener('cancel', e => { e.preventDefault(); shut(); }); // Esc
  more.addEventListener('click', e => { if (e.target === more) shut(); }); // a click outside the window
  more.addEventListener('close', () => { more.classList.remove('closing'); root.removeAttribute('style'); waited = 0; });

  // links such as #battery open that item; timeline bars can also name one of its scenes
  document.addEventListener('click', e => { const a = e.target.closest('a[href^="#"]'), id = a && a.hash.slice(1); if (!ids.includes(id)) return; e.preventDefault(); choose(id, +a.dataset.scene || 0); held = 'scene' in a.dataset; reveal(); });
  addEventListener('hashchange', () => { const id = location.hash.slice(1); if (ids.includes(id)) choose(id); });

  // photos move on by themselves; they wait while the pointer or focus is on them, and can still be swiped
  const slides = document.querySelector('.slides'); let resting = false;
  const turn = d => { const n = slides.children.length, i = Math.round(slides.scrollLeft / slides.clientWidth); slides.scrollTo({ left: ((i + d + n) % n) * slides.clientWidth, behavior: still ? 'auto' : 'smooth' }); };
  ['pointerenter', 'focus'].forEach(n => slides.addEventListener(n, () => { resting = true; })); ['pointerleave', 'blur'].forEach(n => slides.addEventListener(n, () => { resting = false; }));
  slides.addEventListener('keydown', e => { const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (d) { e.preventDefault(); turn(d); } });
  if (!still) setInterval(() => { if (!resting && !document.hidden && !document.documentElement.classList.contains('booting')) turn(1); }, 4000);

  const id = location.hash.slice(1), linked = ids.includes(id);
  if (linked) stop(); show(linked ? id : 'inverter-v2'); // the section a visitor sees first
  if (linked) { const jump = () => setTimeout(reveal, 60); if (document.readyState === 'complete') jump(); else addEventListener('load', jump); } // after the browser's own jump

  // Loading screen: the page appears once the fonts are in and the first 3D frame is drawn
  const FILES = [['js/cycle.js', 14300], ['js/vendor/three.min.js', 501518], ['js/plate.js', 2600], ['js/models.js', 67738]], FONTS = ['400 20px Jersey', '700 20px Pixelify', '400 20px Chakra', '600 20px Chakra']; // sizes in bytes only set the pace of the bar
  const all = FILES.reduce((t, f) => t + f[1], 0) + FONTS.length * 11000, root = document.documentElement, wait = ms => new Promise(ok => setTimeout(ok, ms)); let got = 0;
  const bar = p => { p = Math.min(1, p); root.style.setProperty('--p', Math.round(p * 16) / 16); document.querySelectorAll('.loader').forEach(l => l.setAttribute('aria-valuenow', Math.round(p * 100))); }, add = n => bar((got += n) / all * .85);
  const download = async ([url]) => { try { const body = (await fetch(url)).body.getReader(); for (let c; !(c = await body.read()).done;) add(c.value.length); } catch { /* the script tag below fetches it instead */ } };
  const run = ([url]) => new Promise((ok, bad) => { const s = document.createElement('script'); s.src = url; s.onload = ok; s.onerror = bad; document.head.append(s); });
  (async () => {
    bar(0); const drawn = new Promise(ok => document.addEventListener('drawn', ok, { once: true }));
    const fonts = Promise.race([Promise.all(FONTS.map(f => document.fonts.load(f).then(() => add(11000), () => {}))), wait(8000)]); // a missing font must not block the page
    try { await Promise.all(FILES.map(download)); for (const [i, f] of FILES.entries()) { await run(f); bar(.85 + .03 * (i + 1)); } } catch { stage.classList.add('no3d'); }
    await fonts; play(scene); if (!stage.classList.contains('no3d')) await drawn; // no 3D here: a still picture stands in
    bar(1); loading = false; waited = 0; if (linked && root.classList.contains('booting')) reveal(); root.classList.remove('loading', 'booting');
  })();
})();
