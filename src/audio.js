// Synthesised sound: every effect is built from oscillators and filtered noise,
// so there are no audio files to load.
const Sfx = (() => {
  let ac = null, master, wet, noiseBuf, on = true;
  const NOTE = { r: 523.25, o: 587.33, y: 659.25, g: 783.99, b: 880.0, p: 1046.5 };

  function ensure() {
    if (ac) return ac;
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null;
    ac = new AC();
    master = ac.createGain(); master.gain.value = .85;
    const comp = ac.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 5; comp.attack.value = .003; comp.release.value = .18;
    master.connect(comp); comp.connect(ac.destination);
    const len = Math.floor(ac.sampleRate * 2.1), ir = ac.createBuffer(2, len, ac.sampleRate);
    for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.2); }
    const verb = ac.createConvolver(); verb.buffer = ir;
    wet = ac.createGain(); wet.gain.value = .9; wet.connect(verb); verb.connect(master);
    noiseBuf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
    const nd = noiseBuf.getChannelData(0); for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
    return ac;
  }
  // Must run inside a tap: browsers keep audio locked until then.
  function unlock() {
    if (!on) return;
    try {
      if (navigator.audioSession) navigator.audioSession.type = 'playback';   // ignore the ring/silent switch where supported
      if (!ensure()) return;
      if (ac.state !== 'running') ac.resume();
      const s = ac.createBufferSource(); s.buffer = ac.createBuffer(1, 1, 22050); s.connect(ac.destination); s.start(0);
    } catch (e) {}
  }
  const ready = () => on && ac && ac.state === 'running';
  function out(node, send) { node.connect(master); if (send) { const s = ac.createGain(); s.gain.value = send; node.connect(s); s.connect(wet); } }
  function env(g, t, a, peak, d) { g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(.0001, t + a + d); }
  function osc(type, f, at, dur, peak, o) {
    o = o || {}; const t = ac.currentTime + at, os = ac.createOscillator(), g = ac.createGain();
    os.type = type; os.frequency.setValueAtTime(f, t);
    if (o.f2) os.frequency.exponentialRampToValueAtTime(o.f2, t + (o.glide || dur));
    if (o.f3) os.frequency.exponentialRampToValueAtTime(o.f3, t + dur);
    env(g, t, o.a || .004, peak, dur);
    let node = os;
    if (o.lp) { const f1 = ac.createBiquadFilter(); f1.type = 'lowpass'; f1.frequency.value = o.lp; f1.Q.value = o.q || 1; os.connect(f1); node = f1; }
    node.connect(g); out(g, o.send); os.start(t); os.stop(t + dur + (o.a || .004) + .05);
  }
  function noise(at, dur, peak, o) {
    o = o || {}; const t = ac.currentTime + at, s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
    s.buffer = noiseBuf; s.loop = true; s.playbackRate.value = .8 + Math.random() * .4;
    f.type = o.type || 'bandpass'; f.frequency.setValueAtTime(o.f || 1000, t); f.Q.value = o.q || 1;
    if (o.f2) f.frequency.exponentialRampToValueAtTime(o.f2, t + dur);
    if (o.hold) { g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(peak, t + Math.min(.05, dur * .4));
      g.gain.setValueAtTime(peak, t + dur * .85); g.gain.linearRampToValueAtTime(.0001, t + dur + .02); }
    else env(g, t, o.a || .002, peak, dur);
    s.connect(f); f.connect(g); out(g, o.send); s.start(t, Math.random() * .5); s.stop(t + dur + .1);
  }
  function bell(f, at, dur, peak, send) {
    osc('sine', f, at, dur, peak, { send: send == null ? .5 : send });
    osc('sine', f * 2.76, at, dur * .45, peak * .28, { send: .3 });
    osc('triangle', f * 5.4, at, dur * .16, peak * .12);
  }
  const play = fn => function () { if (!ready()) return; try { fn.apply(null, arguments); } catch (e) { console.warn('sound', e); } };

  return {
    NOTE, unlock,
    set on(v) { on = v; if (!v && ac) ac.suspend(); }, get on() { return on; },
    // friction of a block travelling `dur` seconds
    slide: play((dur, size) => {
      noise(0, dur, .11, { f: 520, f2: 1900, q: .9, hold: 1 });
      noise(0, dur, .16, { type: 'lowpass', f: 240 - size * 14, q: .6, hold: 1 });
    }),
    // block hits the tray wall or a stud
    clack: play((power, size) => {
      const p = Math.max(.25, Math.min(1, power)), pitch = 1.3 - Math.min(size, 6) * .075;
      noise(0, .012, .5 * p, { type: 'highpass', f: 2600 });
      osc('sine', 320 * pitch, 0, .11, .5 * p, { send: .12 });
      osc('triangle', 610 * pitch, 0, .07, .26 * p);
      osc('sine', 1240 * pitch, 0, .04, .18 * p);
      osc('sine', 150, 0, .13, .55 * p, { f2: 58 });
    }),
    // block clicks against another block, with two tiny rebounds
    clink: play((power, size) => {
      const p = Math.max(.3, Math.min(1, power)), pitch = 1.25 - Math.min(size, 6) * .06;
      [[0, 1], [.052, .42], [.088, .2]].forEach(([at, v]) => {
        noise(at, .008, .42 * p * v, { type: 'highpass', f: 3800 });
        osc('sine', 1180 * pitch, at, .13, .34 * p * v, { send: .2 });
        osc('sine', 1930 * pitch, at, .09, .20 * p * v, { send: .15 });
        osc('sine', 3310 * pitch, at, .05, .12 * p * v);
      });
      osc('sine', 190, 0, .09, .4 * p, { f2: 80 });
    }),
    // two colours fuse
    merge: play((a, b, res) => {
      osc('sine', 210, 0, .46, .5, { f2: 88, glide: .13, f3: 470, lp: 900, q: 7 });
      osc('triangle', 105, 0, .3, .3, { f2: 62 });
      noise(0, .34, .16, { f: 300, f2: 1500, q: 5 });
      for (let i = 0; i < 7; i++) { const at = .04 + Math.random() * .42, f = 480 + Math.random() * 1100; osc('sine', f, at, .07, .13, { f2: f * 1.7, send: .25 }); }
      bell(NOTE[a], .02, .5, .16); bell(NOTE[b], .11, .5, .16); bell(NOTE[res], .24, 1.1, .24, .7);
      osc('sine', NOTE[res] / 2, .24, .9, .13, { a: .05, send: .5 });
    }),
    // block leaves through its gate; n counts exits this level so the chime climbs
    exit: play((c, n) => {
      const f = NOTE[c];
      noise(0, .26, .2, { f: 420, f2: 3600, q: 1.4, send: .3 });
      osc('sine', 130, 0, .2, .45, { f2: 52 });
      bell(f, .05, .7, .22); bell(f * 1.5, .12, .7, .17); bell(f * 2, .19, .9, .14, .8);
      if (n > 1) bell(f * 2.5, .26, .8, .08, .8);
    }),
    seal: play(() => {
      [[0, 1], [.07, .7]].forEach(([at, v]) => { noise(at, .02, .3 * v, { type: 'bandpass', f: 2400, q: 3 }); osc('square', 620, at, .05, .07 * v, { lp: 1800 }); osc('sine', 930, at, .08, .14 * v, { send: .2 }); });
      osc('sine', 120, .07, .2, .5, { f2: 48 });
    }),
    // shell cracks off
    peel: play(c => {
      noise(0, .07, .42, { type: 'highpass', f: 2200 });
      noise(.02, .22, .14, { f: 5200, q: 2, send: .4 });
      for (let i = 0; i < 8; i++) { const f = 2100 + Math.random() * 3400; osc('sine', f, Math.random() * .24, .13, .09, { send: .35 }); }
      osc('sine', 260, 0, .1, .35, { f2: 110 });
      bell(NOTE[c], .14, .9, .22, .7);
    }),
    bad: play(() => { osc('sine', 160, 0, .08, .34, { f2: 92 }); noise(0, .035, .2, { type: 'lowpass', f: 420 }); }),
    tap: play(() => { osc('sine', 880, 0, .035, .12); noise(0, .006, .12, { type: 'highpass', f: 4000 }); }),
    undo: play(() => { osc('sine', 620, 0, .12, .16, { f2: 330 }); noise(0, .1, .06, { f: 1800, f2: 500, q: 1 }); }),
    hint: play(() => { bell(1318.5, 0, .5, .14, .7); bell(1760, .09, .6, .12, .7); }),
    appear: play(i => { const f = 330 * Math.pow(1.122, i); osc('sine', f, 0, .09, .16, { f2: f * 1.9, send: .2 }); noise(0, .01, .1, { type: 'highpass', f: 3000 }); }),
    win: play(() => {
      [523.25, 659.25, 783.99, 1046.5, 1318.5, 1568].forEach((f, i) => bell(f, i * .085, 1.3, .2, .8));
      noise(.1, .9, .06, { type: 'highpass', f: 5000, f2: 9000, send: .6, a: .3 });
      osc('sine', 130.8, 0, 1.2, .3, { a: .03, send: .4 }); osc('sine', 196, 0, 1.2, .18, { a: .03, send: .4 });
    }),
    star: play(i => bell(1046.5 * Math.pow(1.26, i), 0, .7, .2, .8)),
  };
})();
