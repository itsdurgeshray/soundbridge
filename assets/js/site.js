(function () {
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const FIGMA = document.documentElement.classList.contains('figma');
  const REDUCED = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const HOVER = matchMedia('(hover:hover)').matches;
  const G = !!window.gsap;
  if (G) gsap.registerPlugin(ScrollTrigger);
  const A = () => window.SBAudio;

  /* ---------- smooth scroll ---------- */
  let lenis = null;
  if (!FIGMA && !REDUCED && window.Lenis) {
    lenis = new Lenis({ duration: 1.15, easing: t => Math.min(1, 1.001 - Math.pow(2, -10 * t)) });
    lenis.on("scroll", ScrollTrigger.update); window.__lenis = lenis;
    gsap.ticker.add(t => lenis.raf(t * 1000));
    gsap.ticker.lagSmoothing(0);
  }
  const scrollToY = y => lenis ? lenis.scrollTo(y, { duration: 1.2 }) : scrollTo({ top: y, behavior: 'smooth' });
  $$('a[href^="#"]').forEach(a => a.addEventListener('click', e => {
    const id = a.getAttribute('href'); if (id.length < 2) return;
    const el = $(id); if (!el) return; e.preventDefault(); closeMenu();
    lenis ? lenis.scrollTo(el, { offset: -10, duration: 1.4 }) : el.scrollIntoView({ behavior: 'smooth' });
  }));

  /* ---------- nav ---------- */
  const nav = $('#nav'), burger = $('.nav__burger'), mnav = $('#mnav');
  let lastY = 0;
  function onScroll() {
    const y = scrollY;
    nav.classList.toggle('is-solid', y > 40);
    if (y > 600 && y > lastY + 4 && !mnav.classList.contains('is-open')) nav.classList.add('is-hidden');
    if (y < lastY - 4) nav.classList.remove('is-hidden');
    lastY = y;
  }
  addEventListener('scroll', onScroll, { passive: true }); onScroll();
  function closeMenu() { mnav.classList.remove('is-open'); burger.setAttribute('aria-expanded', 'false'); mnav.setAttribute('aria-hidden', 'true'); lenis && lenis.start(); }
  burger.addEventListener('click', () => {
    const open = !mnav.classList.contains('is-open');
    mnav.classList.toggle('is-open', open); burger.setAttribute('aria-expanded', open); mnav.setAttribute('aria-hidden', !open);
    lenis && (open ? lenis.stop() : lenis.start());
  });

  /* ---------- sound buttons ---------- */
  const soundBtns = $$('[data-sound]');
  soundBtns.forEach(b => b.addEventListener('click', () => A() && A().toggle()));
  A() && A().onChange(on => {
    soundBtns.forEach(b => b.setAttribute('aria-pressed', on));
    const st = $('#fxState'); if (st) { st.textContent = on ? 'Live' : 'Standby'; st.classList.toggle('on', on); }
  });

  /* ---------- knobs ---------- */
  function buildScale(svg) {
    const NS = 'http://www.w3.org/2000/svg', n = 41, out = [];
    for (let i = 0; i < n; i++) {
      const a = (-135 + i * 270 / (n - 1) - 90) * Math.PI / 180, mj = i % 5 === 0;
      const r1 = mj ? 80 : 85, r2 = 94;
      const l = document.createElementNS(NS, 'line');
      l.setAttribute('x1', 100 + Math.cos(a) * r1); l.setAttribute('y1', 100 + Math.sin(a) * r1);
      l.setAttribute('x2', 100 + Math.cos(a) * r2); l.setAttribute('y2', 100 + Math.sin(a) * r2);
      if (mj) l.setAttribute('class', 'mj');
      svg.appendChild(l); out.push(l);
    }
    return out;
  }
  function makeKnob(el, value, onChange) {
    let v = value;
    const dial = el.closest('.hk-dial'), svg = dial && $('.hk-scale', dial);
    const ticks = svg ? buildScale(svg) : [];
    const set = (nv, fire = true) => {
      v = Math.max(0, Math.min(1, nv));
      el.style.setProperty('--a', (-135 + v * 270) + 'deg');
      el.setAttribute('aria-valuenow', Math.round(v * 100));
      el.classList.toggle('is-hot', v > .02);
      ticks.forEach((t, i) => t.classList.toggle('on', v > .01 && i / (ticks.length - 1) <= v + 1e-6));
      fire && onChange && onChange(v);
    };
    set(v, false);
    let sx, sy, sv, drag = false;
    el.addEventListener('pointerdown', e => { drag = true; sx = e.clientX; sy = e.clientY; sv = v; el.setPointerCapture(e.pointerId); e.preventDefault(); el.dispatchEvent(new CustomEvent('grab')); });
    el.addEventListener('pointermove', e => { if (drag) set(sv + ((sy - e.clientY) + (e.clientX - sx)) / 200); });
    el.addEventListener('pointerup', () => drag = false);
    el.addEventListener('pointercancel', () => drag = false);
    el.addEventListener('wheel', e => { e.preventDefault(); set(v - e.deltaY / 900); }, { passive: false });
    el.addEventListener('keydown', e => {
      if (['ArrowUp', 'ArrowRight'].includes(e.key)) { set(v + .05); e.preventDefault(); }
      if (['ArrowDown', 'ArrowLeft'].includes(e.key)) { set(v - .05); e.preventDefault(); }
    });
    return { set, get: () => v, el };
  }
  $$('.hk[data-knob]').forEach(k => makeKnob(k, +k.dataset.value || .5));

  /* ---------- waveform helper ---------- */
  const WN = 600, WAVE = new Float32Array(WN);
  for (let i = 0; i < WN; i++) {
    const beat = (i % 75) / 75, env = Math.exp(-beat * 6.5), sub = Math.exp(-((i + 37) % 75) / 75 * 9) * .45;
    WAVE[i] = Math.min(1, (env * .95 + sub + .08) * (.7 + .3 * Math.sin(i * .7) * Math.sin(i * .13)));
  }
  function drawWave(cv, shift, color, glow) {
    if (!sized(cv)) return;
    const d = Math.min(2, devicePixelRatio || 1);
    if (cv.width !== cv._w || cv.height !== cv._h) { cv.width = cv._w; cv.height = cv._h; }
    const c = cv.getContext('2d'), w = cv.width, h = cv.height;
    c.clearRect(0, 0, w, h); c.fillStyle = color; c.shadowColor = color; c.shadowBlur = glow * d;
    const bw = Math.max(2, 2.5 * d), gap = 2 * d;
    for (let x = 0; x < w; x += bw + gap) {
      const idx = Math.floor(((x / w) * WN - shift + WN * 4) % WN), a = WAVE[idx] * h * .44;
      c.fillRect(x, h / 2 - a, bw, a * 2);
    }
  }
  const VIS = new WeakMap();
  const io = new IntersectionObserver(es => es.forEach(e => VIS.set(e.target, e.isIntersecting)), { rootMargin: '120px 0px' });
  const visible = el => { if (!el) return false; if (!VIS.has(el)) { VIS.set(el, false); io.observe(el); } return VIS.get(el); };
  const ro = new ResizeObserver(es => es.forEach(e => { const t = e.target, d = Math.min(2, devicePixelRatio || 1); t._w = Math.round(e.contentRect.width * d); t._h = Math.round(e.contentRect.height * d); }));
  const sized = cv => { if (!cv._ro) { cv._ro = 1; ro.observe(cv); } return cv._w > 0; };

  /* ---------- Collaboration Hub ---------- */
  const hub = $('#console');
  if (hub) {
    const cH = $('#waveHost'), cG = $('#waveGuest'), off = $('#offsetVal'), unit = $('#offsetUnit'), st = $('#syncStatus'), btn = $('#syncBtn');
    let sync = 0, synced = false, phase = 0;
    const knob = makeKnob($('#syncKnob'), 0, v => {
      sync = v; synced = v > .985;
      hub.classList.toggle('is-synced', synced); btn.classList.toggle('on', synced);
      $('span', btn).textContent = synced ? 'Synced' : 'Engage';
      st.textContent = synced ? 'Sample-accurate' : 'Unsynced';
    });
    const render = () => {
      const ms = -142 * (1 - sync);
      drawWave(cH, phase, 'rgba(236,238,244,.85)', 0);
      drawWave(cG, phase + ms / 142 * 40, synced ? '#f6fd6b' : '#bb7bff', synced ? 10 : 5);
      off.textContent = synced ? '0' : Math.round(ms); unit.textContent = synced ? 'samples' : 'ms';
    };
    (function loop() { requestAnimationFrame(loop); if (!visible(hub)) return; if (A() && A().on) phase += .35; render(); })();
    const tweenTo = t => { const o = { v: sync }; G ? gsap.to(o, { v: t, duration: 1.5, ease: 'power3.inOut', onUpdate: () => knob.set(o.v) }) : knob.set(t); };
    btn.addEventListener('click', () => tweenTo(synced ? 0 : 1));
    if (G && !FIGMA) ScrollTrigger.create({ trigger: hub, start: 'top 60%', once: true, onEnter: () => setTimeout(() => sync < .05 && tweenTo(1), 700) });
    if (FIGMA) knob.set(1);
  }

  /* ---------- live meters (transform-only, gated by visibility) ---------- */
  const fbins = new Uint8Array(512);
  const peerM = $$('.peer__meter i'), faderLv = $$('.hfader__lv'), zeroM = $('#zeroMeter'), callLv = $$('.call__lv i');
  const eq = $('#radioEq'); let eqBars = [];
  if (eq) { for (let i = 0; i < 36; i++) eq.appendChild(document.createElement('i')); eqBars = $$('i', eq); }
  const zHero = $('#hero'), zHub = $('#console'), zFx = $('#fxUnit'), zZero = $('.bx--zero'), zCall = $('.bx--video'), zRadio = $('.radio');
  const sy = (el, v) => { el.style.transform = 'scaleY(' + Math.max(.08, Math.min(1, v)).toFixed(3) + ')'; };
  let mt = 0;
  (function meterLoop(t) {
    requestAnimationFrame(meterLoop);
    if (t - mt < 33) return; mt = t;
    const on = A() && A().on; if (on) A().freq(fbins);
    const lvl = on ? (window.__sbLevel || 0) : 0;
    const idle = k => .22 + .16 * Math.sin(t / 380 + k * 1.3) * Math.sin(t / 900 + k);
    if (visible(zHero)) peerM.forEach((m, i) => sy(m, on ? fbins[4 + (i % 7) * 18] / 255 * 1.1 : idle(i)));
    if (visible(zHub) || visible(zFx)) { const lv = on ? lvl : .3 + .08 * Math.sin(t / 500); faderLv.forEach((f, i) => sy(f, .2 + lv * (.8 - (i % 2) * .1))); }
    if (zeroM && visible(zZero)) zeroM.style.transform = 'scaleX(' + Math.min(1, on ? lvl * 1.1 : .3 + .18 * Math.abs(Math.sin(t / 320)) * Math.abs(Math.sin(t / 1300))).toFixed(3) + ')';
    if (visible(zCall)) callLv.forEach((c, i) => sy(c, on ? fbins[6 + i * 10] / 255 * 1.1 : idle(i + 3)));
    if (visible(zRadio)) eqBars.forEach((b, i) => sy(b, on ? fbins[2 + i * 5] / 255 * 1.05 : .1 + .14 * Math.abs(Math.sin(t / 600 + i * .5))));
  })(0);

  /* ---------- bento demos ---------- */
  const sv = $$('.syncviz__wave');
  if (sv.length) {
    const cvs = sv.map(w => { const c = document.createElement('canvas'); w.appendChild(c); return c; });
    const tag = $('.syncviz__tag'), o = { s: 60 };
    if (G && !FIGMA && !REDUCED) gsap.timeline({ repeat: -1, repeatDelay: .6 }).to(o, { s: 0, duration: 1.6, ease: 'power3.inOut' }).to({}, { duration: 2.2 }).to(o, { s: 60, duration: .01, delay: .2 });
    else o.s = 0;
    let ph = 0;
    (function loop() {
      requestAnimationFrame(loop); if (!visible(sv[0])) return; ph += .25;
      drawWave(cvs[0], ph, 'rgba(236,238,244,.8)', 0);
      drawWave(cvs[1], ph + o.s, o.s < 1 ? '#f6fd6b' : '#bb7bff', o.s < 1 ? 8 : 3);
      tag.textContent = o.s < 1 ? '0 samples' : '-' + Math.round(o.s * 3.5) + ' ms';
    })();
  }
  const mA = $('[data-mirror="a"]'), mB = $('[data-mirror="b"]');
  if (mA && mB) {
    let lock = false, auto = true, ka, kb;
    ka = makeKnob(mA, .3, v => { if (!lock) { lock = true; kb.set(v); lock = false; } });
    kb = makeKnob(mB, .3, v => { if (!lock) { lock = true; ka.set(v); lock = false; } });
    [mA, mB].forEach(k => k.addEventListener('grab', () => auto = false));
    (function loop(t) { requestAnimationFrame(loop); if (auto && visible(mA)) ka.set(.5 + .35 * Math.sin(t / 1400)); })(0);
  }
  if (G && !FIGMA && !REDUCED && $('.xfer')) {
    const pct = $('.xfer__pct'), o = { p: 0 };
    gsap.timeline({ repeat: -1, repeatDelay: 1.4 })
      .set('.xfer__blk--dst', { opacity: 0, y: -48 }).set('.xfer__bar i', { scaleX: 0 }).set(o, { p: 0 })
      .to('.xfer__blk--src', { scale: 1.04, duration: .25, yoyo: true, repeat: 1 })
      .to('.xfer__blk--dst', { opacity: 1, y: 0, duration: 1.2, ease: 'power3.inOut' }, '<.2')
      .to('.xfer__bar i', { scaleX: 1, duration: 1.2, ease: 'power2.inOut' }, '<')
      .to(o, { p: 100, duration: 1.2, ease: 'power2.inOut', onUpdate: () => pct.textContent = Math.round(o.p) + '%' }, '<');
  }

  /* ---------- FX unit ---------- */
  const fxUnit = $('#fxUnit');
  if (fxUnit) {
    const NEUTRAL = { eq: .5, comp: 0, gate: 0, delay: 0, chorus: 0, analyzer: .5, reverb: 0, phaser: 0, crush: 0, res: 0, limit: .6, filter: 1 };
    const keys = $$('.hbtn--key', fxUnit), name = $('#fxName'), read = $('#fxRead'), byp = $('#fxBypass');
    const saved = {};
    let cur = 'delay';
    const label = k => $(`[data-fx="${k}"]`, fxUnit).textContent.trim();
    const val = k => (A() ? A().getFx(k) : NEUTRAL[k]);
    const knob = makeKnob($('#fxKnob'), val(cur), v => { A() && A().setFx(cur, v); update(); });
    function update() {
      const v = val(cur);
      read.textContent = label(cur) + ' ' + Math.round(v * 100) + '%';
      byp.classList.toggle('on', saved[cur] != null);
    }
    function select(k) {
      cur = k; keys.forEach(b => { const on = b.dataset.fx === k; b.classList.toggle('on', on); b.setAttribute('aria-checked', on); });
      name.textContent = label(k).replace(' / Flanger', '');
      knob.set(val(k), false); update();
    }
    keys.forEach(b => { b.setAttribute('role', 'radio'); b.addEventListener('click', () => select(b.dataset.fx)); });
    byp.addEventListener('click', () => {
      if (saved[cur] != null) { A() && A().setFx(cur, saved[cur]); delete saved[cur]; }
      else { saved[cur] = val(cur); A() && A().setFx(cur, NEUTRAL[cur]); }
      knob.set(val(cur), false); update();
    });
    select(cur);
    const scope = $('#scope'), tb = new Uint8Array(1024);
    (function sLoop(t) {
      requestAnimationFrame(sLoop);
      if (!visible(scope)) return;
      if (!sized(scope)) return; const d = Math.min(2, devicePixelRatio || 1);
      if (scope.width !== scope._w || scope.height !== scope._h) { scope.width = scope._w; scope.height = scope._h; }
      const c = scope.getContext('2d'), w = scope.width, h = scope.height, on = A() && A().on;
      c.clearRect(0, 0, w, h);
      c.strokeStyle = 'rgba(255,255,255,.05)'; c.lineWidth = 1;
      for (let i = 1; i < 10; i++) { c.beginPath(); c.moveTo(i * w / 10, 0); c.lineTo(i * w / 10, h); c.stroke(); }
      for (let i = 1; i < 4; i++) { c.beginPath(); c.moveTo(0, i * h / 4); c.lineTo(w, i * h / 4); c.stroke(); }
      if (on) A().wave(tb);
      const g = c.createLinearGradient(0, 0, w, 0); g.addColorStop(0, '#7226c2'); g.addColorStop(.6, '#bb7bff'); g.addColorStop(1, '#f6fd6b');
      c.strokeStyle = g; c.lineWidth = 2 * d; c.shadowColor = '#bb7bff'; c.shadowBlur = 12 * d; c.beginPath();
      for (let i = 0; i < 256; i++) {
        const x = i / 255 * w, v = on ? (tb[i * 4] - 128) / 128 : Math.sin(i / 255 * Math.PI * 6 + t / 600) * .07 * Math.sin(t / 1300);
        const y = h * .56 - v * h * .42; i ? c.lineTo(x, y) : c.moveTo(x, y);
      }
      c.stroke(); c.shadowBlur = 0;
    })(0);
  }

  /* ---------- features carousel ---------- */
  const IMG = 'assets/img/';
  const FEATURES = {
    collab: [
      ['Collaboration Hub', 'A dedicated sequencer track and mixer channel. Select the remote master or non-destructive returns via our proprietary, zero-latency buffered engine.', 'collaboration_track.webp'],
      ['Webcam + Talkback', 'Integrated webcam and talkback mic with auto-dimming logic for clear communication without leaving your production environment.', 'webcam.webp'],
      ['Remote Control Plane', 'Bi-directional access to native parameters, plugins, and preferences. Remotely manage hardware I/O and buffer settings.', 'control_plane.webp'],
      ['Block Sync', 'Lasso and transfer timeline blocks instantly. Assets populate at the exact timecode on the remote peer’s workstation.', 'file_transfer.webp'],
      ['Sovereign Servers', 'Deploy your own Linux + CoTURN service to bypass subscriptions and keep total control of your infrastructure and data.', 'stun_turn.webp']
    ],
    create: [
      ['Native Sampling', '64-slot sampler on every MIDI track with round-robin, multi-layering, and slicing, plus zplane élastique pitch-shifting.', 'sampler.webp'],
      ['Pro Film Scoring', 'Native Ultra-HD video (AVC / HEVC / VVC) with frame-accurate scrubbing, linear track-locking, and high-bitrate playback.', 'cinema-grade-film-scoring.webp'],
      ['Track Teleprompter', 'Auto-scrolling teleprompter lanes on every track for vocalists and voiceover artists. No paper scripts.', 'teleprompter_comments.webp'],
      ['Advanced Comping', 'Build the perfect take with integrated take lists and linked groups. Audition segments with sample-accurate switching.', 'guest.webp'],
      ['Punch Recording', 'Precise punch-in/out points using loop markers, with automated recording gates and pre-roll monitoring.', 'drummer.webp'],
      ['Virtual Keyboard', 'Built-in QWERTY-to-MIDI keyboard with octave and velocity control, plus a real-time MIDI input LED.', 'host.webp'],
      ['Scale Modes', 'Snap MIDI to musical scales and save custom presets, with global scale-locking and grid highlighting.', 'edu-ambient.webp'],
      ['Fold Presets', 'Scale-aware piano roll folding for drum machines and samplers. Hide unused notes, program faster.', 'edu-trap.webp'],
      ['Visual Swing', 'Apply and visualize custom groove and swing templates on the grid with non-destructive timing offsets.', 'edu-house.webp']
    ],
    mix: [
      ['Nested Groups', 'Unlimited nested folder and bus tracks. Simplify complex arrangements while keeping dedicated sub-mix control.', 'nested_group_tracks.webp'],
      ['Flexible Routing', 'Deep MIDI and audio matrix routing. Send any source to any destination with modular patch-bay logic.', 'desk.webp'],
      ['Pro Sidechaining', '‘MC’ and ‘SC’ indicators identify plugins with MIDI or Audio sidechain inputs. Route any source instantly.', 'knob.webp'],
      ['Linked Faders', 'Phase-locked fader groups keep relative balances across drum kits or orchestral sections.', 'interface-screen.webp'],
      ['Smooth Crossfades', 'Non-destructive crossfading in the sequencer and editors, with real-time fade curves.', 'sb-image.webp'],
      ['Strip Presets', 'Save and recall complete channel signal chains: gain staging, FX parameters, and routing logic.', 'scoring.webp'],
      ['Total MIDI Learn', 'Instant CC mapping for transport and parameters across all MIDI hardware, with global templates.', 'monitor.webp']
    ],
    space: [
      ['Internationalization', 'Available in 10 languages: English, Spanish, German, Portuguese, Chinese, Russian, Korean, Japanese, Italian, and French.', 'globe.webp'],
      ['GUI Skin Editor', '34 designer presets with full Hue, Saturation, and Linear Exposure control, plus mono/multi-color FX skins.', 'custom_skins.webp'],
      ['Modular GUI', 'Fully detachable widgets for multi-monitor studios, with independent High-DPI scaling and window-state persistence.', 'room.webp'],
      ['Smart Tagging', 'Global tagging for plugins, samples, and directories, with custom meta-filters for instant retrieval.', 'interface-screen.webp'],
      ['Version History', 'Save project milestones with auto-backups and recovery points. Revisit arrangements without risk.', 'advanced_revisions.webp']
    ]
  };
  const car = $('#car'), track = $('#carTrack'), tabs = $('#featTabs');
  if (car) {
    const prog = $('#carProg'), count = $('#carCount');
    const pill = document.createElement('span'); pill.className = 'tabs__pill'; tabs.prepend(pill);
    const movePill = b => { pill.style.left = b.offsetLeft + 'px'; pill.style.width = b.offsetWidth + 'px'; };
    let x = 0, min = 0, list = [];
    const step = () => { const c = track.firstElementChild; return c ? c.offsetWidth + 18 : 300; };
    const bounds = () => { const pl = parseFloat(getComputedStyle(car).paddingLeft) || 20; min = Math.min(0, car.clientWidth - pl * 2 - track.scrollWidth); };
    function setX(nx, dur = .8) {
      x = Math.max(min, Math.min(0, nx));
      G ? gsap.to(track, { x, duration: dur, ease: 'expo.out', overwrite: true }) : track.style.transform = `translateX(${x}px)`;
      const p = min ? x / min : 1;
      if (G) gsap.to(prog, { scaleX: Math.max(.08, p), duration: .5, overwrite: true }); else prog.style.transform = `scaleX(${p})`;
      const i = Math.min(list.length, Math.round(-x / step()) + 1);
      count.textContent = String(i).padStart(2, '0') + ' / ' + String(list.length).padStart(2, '0');
    }
    function render(cat, anim) {
      list = FEATURES[cat];
      track.innerHTML = list.map((f, i) => `<article class="fcard"><div class="fcard__img"><img src="${IMG + f[2]}" alt="${f[0]}" draggable="false" loading="lazy" decoding="async"><span class="fcard__n">${String(i + 1).padStart(2, '0')}</span></div><div class="fcard__body"><h3>${f[0]}</h3><p>${f[1]}</p></div></article>`).join('');
      bounds(); setX(0, 0);
      if (anim && G && !FIGMA) gsap.from($$('.fcard', track), { opacity: 0, x: 60, duration: .9, stagger: .06, ease: 'expo.out' });
    }
    function setCat(cat, anim) {
      $$('button', tabs).forEach(b => { const on = b.dataset.cat === cat; b.setAttribute('aria-selected', on); if (on) movePill(b); });
      if (anim && G && !FIGMA) gsap.to($$('.fcard', track), { opacity: 0, x: -30, duration: .3, stagger: .02, onComplete: () => render(cat, true) });
      else render(cat, false);
    }
    $$('button', tabs).forEach(b => b.addEventListener('click', () => setCat(b.dataset.cat, true)));
    $('#carPrev').addEventListener('click', () => setX(x + step()));
    $('#carNext').addEventListener('click', () => setX(x - step()));
    let down = false, sx = 0, sxx = 0, lastX = 0, lastT = 0, vel = 0, moved = false;
    car.addEventListener('pointerdown', e => { if (e.pointerType === 'mouse' && e.button) return; down = true; moved = false; sx = e.clientX; sxx = x; lastX = e.clientX; lastT = performance.now(); vel = 0; });
    addEventListener('pointermove', e => {
      if (!down) return; const dx = e.clientX - sx;
      if (Math.abs(dx) > 4) { moved = true; car.classList.add('is-drag'); }
      const now = performance.now(); vel = (e.clientX - lastX) / Math.max(1, now - lastT); lastX = e.clientX; lastT = now;
      let nx = sxx + dx; if (nx > 0) nx *= .35; if (nx < min) nx = min + (nx - min) * .35;
      x = nx; G ? gsap.set(track, { x: nx }) : track.style.transform = `translateX(${nx}px)`;
    });
    addEventListener('pointerup', () => { if (!down) return; down = false; car.classList.remove('is-drag'); if (moved) setX(x + vel * 380, 1); });
    car.addEventListener('click', e => { if (moved) { e.preventDefault(); e.stopPropagation(); } }, true);
    setCat('collab', false);
    addEventListener('resize', () => { movePill($('[aria-selected="true"]', tabs)); bounds(); setX(x, 0); });
    document.fonts && document.fonts.ready.then(() => { movePill($('[aria-selected="true"]', tabs)); bounds(); });
    addEventListener('load', () => { bounds(); setX(x, 0); });
  }

  /* ---------- pricing show more ---------- */
  const more = $('#planMore');
  more && more.addEventListener('click', () => {
    const open = more.getAttribute('aria-expanded') !== 'true';
    more.setAttribute('aria-expanded', open); $('.plans').classList.toggle('is-open', open);
    more.firstChild.textContent = open ? 'Show less ' : 'Show more ';
    G && ScrollTrigger.refresh();
  });

  /* ---------- DAW pull-back ---------- */
  if (G && !FIGMA && !REDUCED) gsap.matchMedia().add('(min-width:861px)', () => {
    const scene = $('#dawScene');
    const S = () => Math.max(1.6, innerWidth / (scene.offsetWidth * .4927) * 1.04);
    const DY = () => (.5 - .3919) * scene.offsetHeight;
    gsap.set(scene, { transformOrigin: '50% 39.19%' });
    const tl = gsap.timeline({ scrollTrigger: { trigger: '.daw__pin', start: 'top top', end: () => '+=' + innerHeight * 1.6, pin: true, scrub: true, invalidateOnRefresh: true } });
    tl.fromTo(scene, { scale: S, y: DY }, { scale: 1, y: 0, ease: 'power2.inOut', duration: 1 })
      .fromTo('#dawHead > *', { opacity: 0, y: 30 }, { opacity: 1, y: 0, stagger: .08, duration: .35 }, .7);
  });
  /* ---------- interface tour (hotspots + camera) ---------- */
  const REG = [[.384, .008, .838, .494], [.005, .008, .196, .39], [.851, .008, .996, .504], [.017, .389, .427, .871], [.682, .513, .983, .924], [.005, .885, .994, .986]];
  const TXT = [
    ['Sequencer', 'Arrange audio, MIDI and video clips on one timeline.'],
    ['Plugin Browser', 'Every built-in effect and VST plugin, tagged and one drag away.'],
    ['Insert Rack', 'Stack, reorder and preset effects on each channel.'],
    ['Remote Control Plane', 'Drive a collaborator’s session, plugins and sound card remotely.'],
    ['File Transfer', 'Send stems and blocks straight to a peer’s timeline.'],
    ['Transport Bar', 'Tempo, timecode, loop, punch and metronome at a glance.']
  ];
  const screen = $('#screen'), cam = $('#screenCam'), veil = $('#screenVeil'), hots = $$('.hot'), segs = $$('#tourSeg li');
  let tIdx = -1, tourST = null;
  function tourTo(i, frac) {
    if (!screen) return;
    const W = screen.clientWidth, H = screen.clientHeight, r = REG[i];
    const rw = (r[2] - r[0]) * W, rh = (r[3] - r[1]) * H;
    const z = Math.min(2.2, Math.max(1.05, Math.min(W * .78 / rw, H * .74 / rh)));
    let tx = W / 2 - (r[0] * W + rw / 2) * z, ty = H / 2 - (r[1] * H + rh / 2) * z;
    tx = Math.min(0, Math.max(W - W * z, tx)); ty = Math.min(0, Math.max(H - H * z, ty));
    const cx = ((r[0] * W + rw / 2) * z + tx) / W * 100, cy = ((r[1] * H + rh / 2) * z + ty) / H * 100;
    if (G) {
      const d = FIGMA ? 0 : 1.1;
      gsap.to(cam, { x: tx, y: ty, scale: z, '--iz': 1 / z, duration: d, ease: 'power3.inOut', overwrite: true });
      gsap.to(veil, { '--vx': cx + '%', '--vy': cy + '%', '--vr': (rw * z / W * 85) + '%', '--vr2': (rh * z / H * 85) + '%', duration: d, ease: 'power3.inOut', overwrite: true });
    }
    if (i !== tIdx) {
      tIdx = i;
      hots.forEach((h, k) => h.classList.toggle('is-on', k === i));
      segs.forEach((s, k) => s.classList.toggle('is-on', k === i));
      $('#tcapN').textContent = String(i + 1).padStart(2, '0'); $('#tcapT').textContent = TXT[i][0]; $('#tcapD').textContent = TXT[i][1];
      G && !FIGMA && gsap.fromTo('#tcap', { y: 8, opacity: .4 }, { y: 0, opacity: 1, duration: .5, ease: 'power2.out' });
    }
    segs.forEach((s, k) => s.querySelector('i').style.setProperty('--f', k < i ? 1 : k === i ? (frac == null ? 1 : frac) : 0));
  }
  if (screen) {
    $$('.hot').forEach(h => h.style.transform = 'scale(var(--iz,1))');
    const go = i => {
      if (tourST) scrollToY(tourST.start + (tourST.end - tourST.start) * ((i + .5) / REG.length));
      else tourTo(i);
    };
    hots.forEach(h => h.addEventListener('click', () => go(+h.dataset.i)));
    segs.forEach(s => s.addEventListener('click', () => go(+s.dataset.i)));
    if (G && !FIGMA) {
      const mm = gsap.matchMedia();
      mm.add('(min-width:1101px)', () => {
        tourST = ScrollTrigger.create({
          trigger: '#tour', start: 'top top', end: () => '+=' + innerHeight * 3.4, pin: '.tour__pin', scrub: true,
          onUpdate: s => { const p = s.progress * REG.length, i = Math.min(REG.length - 1, Math.floor(p)); tourTo(i, Math.min(1, p - i)); }
        });
        return () => { tourST = null; };
      });
      mm.add('(max-width:1100px)', () => {
        let i = 0, iv;
        const t = ScrollTrigger.create({ trigger: screen, start: 'top 80%', end: 'bottom 10%', onToggle: s => { clearInterval(iv); if (s.isActive) iv = setInterval(() => { i = (i + 1) % REG.length; tourTo(i); }, 2800); } });
        return () => { clearInterval(iv); t.kill(); };
      });
    }
    requestAnimationFrame(() => tourTo(0, 0));
    addEventListener('resize', () => { const k = tIdx; tIdx = -1; tourTo(Math.max(0, k)); });
  }

  /* ---------- product tilt + magnetic ---------- */
  if (HOVER && G) {
    $$('[data-tilt]').forEach(c => {
      const img = $('.pcard__media img', c);
      c.addEventListener('pointermove', e => { const r = c.getBoundingClientRect(), x = (e.clientX - r.left) / r.width - .5, y = (e.clientY - r.top) / r.height - .5; gsap.to(img, { x: x * 24, y: y * 16, rotateY: x * 8, rotateX: -y * 8, duration: .8, ease: 'power3.out' }); });
      c.addEventListener('pointerleave', () => gsap.to(img, { x: 0, y: 0, rotateX: 0, rotateY: 0, duration: 1, ease: 'power3.out' }));
    });
    [].forEach(b => { // magnetic pull removed: CTAs stay still and glow
      b.addEventListener('pointermove', e => { const r = b.getBoundingClientRect(); gsap.to(b, { x: (e.clientX - r.left - r.width / 2) * .18, y: (e.clientY - r.top - r.height / 2) * .3, duration: .5, ease: 'power3.out' }); });
      b.addEventListener('pointerleave', () => gsap.to(b, { x: 0, y: 0, duration: .8, ease: 'elastic.out(1,.5)' }));
    });
  }

  /* ---------- footer spotlight ---------- */
  const giant = $('#footGiant');
  if (giant) {
    giant.addEventListener('pointermove', e => { const r = giant.getBoundingClientRect(); giant.style.setProperty('--x', (e.clientX - r.left) + 'px'); giant.style.setProperty('--y', (e.clientY - r.top) + 'px'); });
    if (!HOVER && G && !FIGMA) { giant.classList.add('is-lit'); gsap.to(giant, { '--x': '100%', duration: 4, repeat: -1, yoyo: true, ease: 'sine.inOut' }); }
  }

  /* ---------- marquee ---------- */
  $$('.marquee').forEach(m => {
    const tr = $('.marquee__track', m);
    tr.parentNode.appendChild(tr.cloneNode(true)).setAttribute('aria-hidden', 'true');
    if (FIGMA || REDUCED) return;
    const tracks = $$('.marquee__track', m), speed = +m.dataset.speed || 50;
    let x = 0, hover = false, vel = 0, last = performance.now(), w = tracks[0].offsetWidth;
    new ResizeObserver(() => { w = tracks[0].offsetWidth; }).observe(tracks[0]);
    m.addEventListener('pointerenter', () => hover = true); m.addEventListener('pointerleave', () => hover = false);
    lenis && lenis.on('scroll', e => { vel = Math.min(8, Math.abs(e.velocity)); });
    (function loop(now) {
      requestAnimationFrame(loop);
      const dt = Math.min(.05, (now - last) / 1000); last = now;
      if (!visible(m)) return;
      x += (hover ? speed * .12 : speed) * dt * (1 + vel * .25); vel *= .92; if (x >= w) x -= w;
      tracks.forEach(t => t.style.transform = `translate3d(${-x}px,0,0)`);
    })(last);
  });

  if (!G || FIGMA || REDUCED) return;

  /* ---------- hero ---------- */
  gsap.timeline({ defaults: { ease: 'expo.out' } })
    .from('#heroGL', { opacity: 0, duration: 2.2, ease: 'power2.out' }, 0)
    .from('.hero__title .ln__in', { yPercent: 110, duration: 1.4, stagger: .1 }, .2)
    .from('.peer--host', { x: -60, opacity: 0, scale: .94, duration: 1.6 }, .35)
    .from('.peer--guest', { x: 60, opacity: 0, scale: .94, duration: 1.6 }, .45)
    .from('.hero__readout', { opacity: 0, y: 14, duration: 1.2 }, .9)
    .from('.hero__trust, .hero__aside', { opacity: 0, y: 20, duration: 1.2, stagger: .1 }, .6)
    .from('.nav', { opacity: 0, y: -16, duration: 1 }, .5);
  const hs = { trigger: '#hero', start: 'top top', end: 'bottom top', scrub: true };
  gsap.to('.peer--host', { yPercent: -18, ease: 'none', scrollTrigger: hs });
  gsap.to('.peer--guest', { yPercent: -30, ease: 'none', scrollTrigger: hs });
  gsap.to('.peer img', { scale: 1.2, ease: 'none', scrollTrigger: hs });
  gsap.to('.hero__foot', { yPercent: -10, opacity: .3, ease: 'none', scrollTrigger: { trigger: '#hero', start: '40% top', end: 'bottom top', scrub: true } });

  /* ---------- statement ---------- */
  const stmt = $('#statement');
  if (stmt) {
    $$('span', stmt).forEach(l => l.innerHTML = l.textContent.split(' ').map(w => `<span class="w">${w}</span>`).join(' '));
    gsap.to($$('.w', stmt), { opacity: 1, stagger: .15, ease: 'none', scrollTrigger: { trigger: stmt, start: 'top 85%', end: 'bottom 55%', scrub: true } });
  }
  gsap.from('.feature-quote blockquote', { opacity: 0, y: 30, duration: 1.4, ease: 'expo.out', scrollTrigger: { trigger: '.feature-quote', start: 'top 80%' } });

  $$('[data-count]').forEach(el => { const o = { v: 0 }; gsap.to(o, { v: +el.dataset.count, duration: 1.6, ease: 'power3.out', scrollTrigger: { trigger: el, start: 'top 90%', once: true }, onUpdate: () => el.textContent = Math.round(o.v) }); });

  /* ---------- footer ---------- */
  gsap.fromTo('.foot__bg img', { yPercent: -10 }, { yPercent: 6, ease: 'none', scrollTrigger: { trigger: '.foot', start: 'top bottom', end: 'bottom bottom', scrub: true } });
  gsap.from('.foot__mark', { rotate: -90, scale: .6, opacity: 0, duration: 1.4, ease: 'expo.out', scrollTrigger: { trigger: '.foot', start: 'top 70%' } });
  gsap.fromTo('.foot__giant img', { yPercent: 40, opacity: 0 }, { yPercent: 0, opacity: .08, ease: 'none', scrollTrigger: { trigger: '.foot__giant', start: 'top bottom', end: 'bottom bottom', scrub: true } });

  /* ---------- reveals ---------- */
  const groups = ['.eyebrow:not(.daw .eyebrow)', '.h2:not(.daw .h2)', '.lead:not(.daw .lead)', '.trust', '.hw', '.bx', '.hostband', '.specs > div', '.plan', '.pcard', '.req', '.course', '.foot__cta > *', '.foot__panel', '.car__foot'];
  $$(groups.join(',')).forEach(el => { if (!el.closest('.hero, .tour, .daw')) el.classList.add('rv'); });
  ScrollTrigger.batch('.rv', { start: 'top 90%', once: true, onEnter: els => gsap.to(els, { opacity: 1, y: 0, duration: 1.1, stagger: .08, ease: 'expo.out', overwrite: true }) });
  ScrollTrigger.sort();
  addEventListener('load', () => { ScrollTrigger.sort(); ScrollTrigger.refresh(); });
})();
