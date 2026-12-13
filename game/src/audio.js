// Every sound is made here, live, with the Web Audio API: no sound files. Soft wax-drop steps, a
// rising chime for a find, a crunch of stone, the grind of a gate, a hiss for a shade, a falling
// sigh when the flame is snuffed, the dawn chord at the exit, and a low cave drone under it all.
// Audio starts on the first key or click, as browsers ask.

export function createAudio() {
  let ctx = null;
  let master = null;
  let drone = null;
  let muted = false;

  function unlock() {
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.55;
    master.connect(ctx.destination);
    startDrone();
  }

  function tone(freq, start, dur, type = 'sine', vol = 0.2, slideTo = null) {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, start);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, start + dur);
    g.gain.setValueAtTime(0.0001, start);
    g.gain.exponentialRampToValueAtTime(vol, start + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    o.connect(g);
    g.connect(master);
    o.start(start);
    o.stop(start + dur + 0.05);
  }

  function noise(start, dur, vol, cutoff, type = 'lowpass') {
    const len = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let k = 0; k < len; k += 1) data[k] = (Math.random() * 2 - 1) * (1 - k / len);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = cutoff;
    const g = ctx.createGain();
    g.gain.value = vol;
    src.connect(f);
    f.connect(g);
    g.connect(master);
    src.start(start);
  }

  function startDrone() {
    const g = ctx.createGain();
    g.gain.value = 0.05;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 320;
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    lfo.frequency.value = 0.07;
    lfoGain.gain.value = 140;
    lfo.connect(lfoGain);
    lfoGain.connect(f.frequency);
    for (const freq of [55, 82.4, 110.3]) {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = freq;
      o.detune.value = (Math.random() - 0.5) * 12;
      o.connect(f);
      o.start();
    }
    f.connect(g);
    g.connect(master);
    lfo.start();
    drone = g;
  }

  const SOUNDS = {
    step(t) {
      tone(180 + Math.random() * 30, t, 0.06, 'triangle', 0.035);
    },
    bump(t) {
      tone(90, t, 0.08, 'square', 0.04, 60);
    },
    wax(t) {
      tone(660, t, 0.18, 'sine', 0.12);
      tone(990, t + 0.07, 0.22, 'sine', 0.1);
    },
    tool(t) {
      [523, 659, 784].forEach((f, k) => tone(f, t + k * 0.06, 0.25, 'triangle', 0.1));
    },
    key(t) {
      [587, 740, 880, 1175].forEach((f, k) => tone(f, t + k * 0.07, 0.35, 'sine', 0.12));
    },
    gate(t) {
      tone(110, t, 0.6, 'sawtooth', 0.08, 70);
      noise(t, 0.5, 0.15, 500);
      tone(330, t + 0.3, 0.5, 'sine', 0.08);
    },
    locked(t) {
      tone(140, t, 0.15, 'square', 0.05);
      tone(120, t + 0.12, 0.2, 'square', 0.05);
    },
    break(t) {
      noise(t, 0.35, 0.5, 900);
      tone(70, t, 0.3, 'sine', 0.2, 40);
    },
    flare(t) {
      noise(t, 0.9, 0.25, 3000, 'highpass');
      tone(400, t, 0.9, 'sawtooth', 0.04, 1200);
    },
    pool(t) {
      tone(300, t, 0.5, 'sine', 0.1, 900);
      tone(450, t + 0.05, 0.5, 'sine', 0.06, 1350);
    },
    drain(t) {
      noise(t, 0.4, 0.2, 400, 'bandpass');
      tone(220, t, 0.4, 'sawtooth', 0.05, 110);
    },
    snuff(t) {
      noise(t, 0.8, 0.25, 700);
      tone(330, t, 0.9, 'sine', 0.12, 80);
    },
    exit(t) {
      [392, 494, 587, 784, 988].forEach((f, k) => tone(f, t + k * 0.09, 0.9, 'sine', 0.12));
      tone(196, t, 1.6, 'triangle', 0.08);
    },
    spotExit(t) {
      tone(784, t, 0.4, 'sine', 0.08);
      tone(1175, t + 0.12, 0.6, 'sine', 0.07);
    },
    chalk(t) {
      noise(t, 0.08, 0.12, 4000, 'highpass');
    },
    denied(t) {
      tone(200, t, 0.12, 'square', 0.04, 150);
    },
    click(t) {
      tone(880, t, 0.05, 'triangle', 0.06);
    },
  };

  return {
    unlock,
    play(name) {
      if (!ctx || muted || !SOUNDS[name]) return;
      SOUNDS[name](ctx.currentTime + 0.005);
    },
    toggleMute() {
      muted = !muted;
      if (master) master.gain.value = muted ? 0 : 0.55;
      return muted;
    },
    setDrone(level) {
      if (drone) drone.gain.value = 0.05 * level;
    },
    get muted() {
      return muted;
    },
  };
}
