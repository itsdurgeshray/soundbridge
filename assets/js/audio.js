/* SoundBridge demo loop: a small Web Audio groove with a live FX chain.
   window.SBAudio = { toggle, on, level(), wave(arr), freq(arr), setFx(name, 0..1), onChange(fn) } */
(function () {
  const BPM = 118, STEP = 60 / BPM / 4;
  let ctx, master, analyser, fxIn, started = false, on = false, timer, step = 0, nextT = 0, bar = 0;
  const listeners = [];
  const fx = {};
  const fxVals = { eq: .5, comp: 0, gate: 0, delay: .25, chorus: 0, analyzer: .5, reverb: .3, phaser: 0, crush: 0, res: 0, limit: .6, filter: 1 };

  const N = (n) => 440 * Math.pow(2, (n - 69) / 12);
  // A minor-ish progression: Am9, Fmaj7, Cmaj7/G, G6sus
  const CHORDS = [[57, 60, 64, 67, 71], [53, 57, 60, 64, 69], [55, 60, 64, 67, 71], [55, 59, 62, 64, 69]];
  const BASS = [[45, 0], [45, 6], [45, 10], [41, 0], [41, 6], [41, 11], [43, 0], [43, 6], [43, 10], [43, 0], [43, 7], [47, 12]];
  const ARP = [0, 2, 1, 3, 4, 3, 1, 2];

  function impulse(sec, decay) {
    const len = ctx.sampleRate * sec, b = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay); }
    return b;
  }
  function crushCurve(amt) {
    const n = 2048, c = new Float32Array(n), steps = Math.max(2, Math.round(64 - amt * 60));
    for (let i = 0; i < n; i++) { const x = i / (n - 1) * 2 - 1; c[i] = amt < .02 ? x : Math.round(x * steps) / steps; }
    return c;
  }
  const noiseBuf = () => { const b = ctx.createBuffer(1, ctx.sampleRate * .5, ctx.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; return b; };

  function build() {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    fxIn = ctx.createGain();
    // series: crush -> eq -> filter -> res -> phaser -> comp -> (dry + delay + chorus + reverb) -> limiter -> master
    fx.crush = ctx.createWaveShaper(); fx.crush.curve = crushCurve(0);
    fx.eq = ctx.createBiquadFilter(); fx.eq.type = 'highshelf'; fx.eq.frequency.value = 3200;
    fx.filter = ctx.createBiquadFilter(); fx.filter.type = 'lowpass'; fx.filter.frequency.value = 18000; fx.filter.Q.value = .7;
    fx.res = ctx.createBiquadFilter(); fx.res.type = 'peaking'; fx.res.frequency.value = 800; fx.res.Q.value = 6; fx.res.gain.value = 0;
    fx.resLfo = ctx.createOscillator(); fx.resLfo.frequency.value = .35; fx.resLfoG = ctx.createGain(); fx.resLfoG.gain.value = 600;
    fx.resLfo.connect(fx.resLfoG).connect(fx.res.frequency); fx.resLfo.start();
    fx.phaser = ctx.createBiquadFilter(); fx.phaser.type = 'allpass'; fx.phaser.frequency.value = 900; fx.phaser.Q.value = 4;
    fx.phLfo = ctx.createOscillator(); fx.phLfo.frequency.value = .5; fx.phLfoG = ctx.createGain(); fx.phLfoG.gain.value = 0;
    fx.phLfo.connect(fx.phLfoG).connect(fx.phaser.frequency); fx.phLfo.start();
    fx.comp = ctx.createDynamicsCompressor(); fx.comp.ratio.value = 4; fx.comp.attack.value = .005; fx.comp.release.value = .12;
    fx.gate = ctx.createGain();
    const post = ctx.createGain();
    fx.delay = ctx.createDelay(1); fx.delay.delayTime.value = STEP * 3; fx.delayFb = ctx.createGain(); fx.delayFb.gain.value = .35; fx.delayWet = ctx.createGain();
    fx.delay.connect(fx.delayFb).connect(fx.delay); fx.delay.connect(fx.delayWet);
    fx.chorus = ctx.createDelay(.05); fx.chorus.delayTime.value = .015; fx.choLfo = ctx.createOscillator(); fx.choLfo.frequency.value = .8; fx.choLfoG = ctx.createGain(); fx.choLfoG.gain.value = .004;
    fx.choLfo.connect(fx.choLfoG).connect(fx.chorus.delayTime); fx.choLfo.start(); fx.choWet = ctx.createGain();
    fx.chorus.connect(fx.choWet);
    fx.verb = ctx.createConvolver(); fx.verb.buffer = impulse(2.6, 2.4); fx.verbWet = ctx.createGain();
    fx.verb.connect(fx.verbWet);
    fx.limit = ctx.createDynamicsCompressor(); fx.limit.ratio.value = 20; fx.limit.knee.value = 0; fx.limit.attack.value = .002; fx.limit.release.value = .08;
    fx.out = ctx.createGain();

    fxIn.connect(fx.crush).connect(fx.eq).connect(fx.filter).connect(fx.res).connect(fx.phaser).connect(fx.comp).connect(fx.gate).connect(post);
    post.connect(fx.limit);
    [fx.delay, fx.chorus, fx.verb].forEach(n => post.connect(n));
    [fx.delayWet, fx.choWet, fx.verbWet].forEach(n => n.connect(fx.limit));
    analyser = ctx.createAnalyser(); analyser.fftSize = 1024; analyser.smoothingTimeConstant = .82;
    master = ctx.createGain(); master.gain.value = 0;
    fx.limit.connect(fx.out).connect(master).connect(analyser).connect(ctx.destination);
    // gate LFO (16th tremolo)
    fx.gateLfo = ctx.createOscillator(); fx.gateLfo.type = 'square'; fx.gateLfo.frequency.value = 1 / (STEP * 2); fx.gateLfoG = ctx.createGain(); fx.gateLfoG.gain.value = 0;
    fx.gateLfo.connect(fx.gateLfoG).connect(fx.gate.gain); fx.gateLfo.start();
    fx.noise = noiseBuf();
    Object.keys(fxVals).forEach(k => apply(k, fxVals[k]));
  }

  function apply(k, v) {
    if (!ctx) return;
    const t = ctx.currentTime, r = (p, val) => p.setTargetAtTime(val, t, .05);
    switch (k) {
      case 'eq': r(fx.eq.gain, (v - .5) * 24); break;
      case 'comp': r(fx.comp.threshold, -v * 40); break;
      case 'gate': r(fx.gateLfoG.gain, v * .5); r(fx.gate.gain, 1 - v * .5); break;
      case 'delay': r(fx.delayWet.gain, v * .55); r(fx.delayFb.gain, .2 + v * .45); break;
      case 'chorus': r(fx.choWet.gain, v * .8); r(fx.choLfoG.gain, .002 + v * .006); break;
      case 'reverb': r(fx.verbWet.gain, v * 1.1); break;
      case 'phaser': r(fx.phLfoG.gain, v * 800); r(fx.phaser.Q, 1 + v * 8); break;
      case 'crush': fx.crush.curve = crushCurve(v); break;
      case 'res': r(fx.res.gain, v * 18); r(fx.resLfoG.gain, 200 + v * 1600); break;
      case 'limit': r(fx.limit.threshold, -v * 24); r(fx.out.gain, .8 + v * .6); break;
      case 'filter': r(fx.filter.frequency, 120 * Math.pow(150, v)); r(fx.filter.Q, 1 + (1 - v) * 8); break;
    }
  }

  // ---------- instruments ----------
  function kick(t) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(42, t + .14);
    g.gain.setValueAtTime(1, t); g.gain.exponentialRampToValueAtTime(.001, t + .42);
    o.connect(g).connect(fxIn); o.start(t); o.stop(t + .45);
  }
  function noiseHit(t, dur, freq, vol, type) {
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = fx.noise; f.type = type; f.frequency.value = freq; f.Q.value = type === 'bandpass' ? 1.2 : .7;
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.001, t + dur);
    s.connect(f).connect(g).connect(fxIn); s.start(t); s.stop(t + dur + .02);
  }
  function bass(t, n, len) {
    const o = ctx.createOscillator(), o2 = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    o.type = 'sawtooth'; o2.type = 'sine'; o.frequency.value = N(n); o2.frequency.value = N(n - 12);
    f.type = 'lowpass'; f.Q.value = 6; f.frequency.setValueAtTime(900, t); f.frequency.exponentialRampToValueAtTime(140, t + len);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.32, t + .01); g.gain.exponentialRampToValueAtTime(.001, t + len);
    o.connect(f); o2.connect(f); f.connect(g).connect(fxIn); o.start(t); o2.start(t); o.stop(t + len + .05); o2.stop(t + len + .05);
  }
  function pad(t, notes, len) {
    const f = ctx.createBiquadFilter(), g = ctx.createGain();
    f.type = 'lowpass'; f.frequency.setValueAtTime(500, t); f.frequency.linearRampToValueAtTime(1800, t + len * .5); f.frequency.linearRampToValueAtTime(700, t + len); f.Q.value = 2;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.07, t + .35); g.gain.setValueAtTime(.07, t + len - .4); g.gain.linearRampToValueAtTime(0, t + len);
    f.connect(g).connect(fxIn);
    notes.forEach(n => [-7, 7].forEach(d => { const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = N(n); o.detune.value = d; o.connect(f); o.start(t); o.stop(t + len + .05); }));
  }
  function pluck(t, n) {
    const o = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    o.type = 'square'; o.frequency.value = N(n);
    f.type = 'lowpass'; f.frequency.setValueAtTime(3200, t); f.frequency.exponentialRampToValueAtTime(400, t + .18);
    g.gain.setValueAtTime(.06, t); g.gain.exponentialRampToValueAtTime(.001, t + .22);
    o.connect(f).connect(g).connect(fxIn); o.start(t); o.stop(t + .25);
  }

  function schedule(s, t) {
    const chord = CHORDS[bar % 4];
    if (s % 4 === 0) kick(t);
    if (s === 4 || s === 12) noiseHit(t, .22, 1500, .45, 'bandpass');
    if (s % 4 === 2) noiseHit(t, .09, 8000, .22, 'highpass');
    else noiseHit(t, .03, 9000, .07, 'highpass');
    BASS.forEach(([n, st], i) => { if (st === s && Math.floor(i / 3) === bar % 4) bass(t, n, STEP * 2.6); });
    if (s === 0) pad(t, chord, STEP * 16);
    if (s % 2 === 1) pluck(t, chord[ARP[(s >> 1) % 8]] + 12);
  }
  function tick() {
    while (nextT < ctx.currentTime + .12) {
      schedule(step, nextT);
      nextT += STEP; step = (step + 1) % 16; if (step === 0) bar++;
    }
  }

  function start() {
    if (!ctx) build();
    if (ctx.state === 'suspended') ctx.resume();
    if (!started) { nextT = ctx.currentTime + .08; started = true; }
    if (!timer) timer = setInterval(tick, 25);
    master.gain.cancelScheduledValues(ctx.currentTime);
    master.gain.setTargetAtTime(.7, ctx.currentTime, .15);
    on = true; emit();
  }
  function stop() {
    if (!ctx) return;
    master.gain.setTargetAtTime(0, ctx.currentTime, .12);
    setTimeout(() => { if (!on) { clearInterval(timer); timer = null; started = false; } }, 500);
    on = false; emit();
  }
  function emit() { listeners.forEach(fn => fn(on)); }

  const tbuf = new Uint8Array(1024);
  window.SBAudio = {
    toggle() { on ? stop() : start(); return on; },
    get on() { return on; },
    level() { if (!analyser || !on) return 0; analyser.getByteTimeDomainData(tbuf); let s = 0; for (let i = 0; i < tbuf.length; i += 4) { const v = (tbuf[i] - 128) / 128; s += v * v; } return Math.min(1, Math.sqrt(s / (tbuf.length / 4)) * 3.2); },
    wave(arr) { if (analyser && on) analyser.getByteTimeDomainData(arr); else arr.fill(128); return arr; },
    freq(arr) { if (analyser && on) analyser.getByteFrequencyData(arr); else arr.fill(0); return arr; },
    setFx(k, v) { fxVals[k] = v; apply(k, v); },
    getFx(k) { return fxVals[k]; },
    onChange(fn) { listeners.push(fn); }
  };
})();
