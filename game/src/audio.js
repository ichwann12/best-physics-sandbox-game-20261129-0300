// audio.js — Tumbleworks' sounds, all synthesized with WebAudio: no audio
// files, no network. A thud, a snap, a chime, a click and a rocket roar.

export function createAudio() {
  let ctx = null;
  let enabled = true;
  let noiseBuffer = null;

  function ensureContext() {
    if (ctx) return ctx;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    // One shared noise buffer for thuds, snaps and the rocket roar.
    const len = ctx.sampleRate * 1;
    noiseBuffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    return ctx;
  }

  function playNoise(when, duration, filterType, frequency, gainValue) {
    const ac = ensureContext();
    if (!ac || !noiseBuffer) return;
    const src = ac.createBufferSource();
    src.buffer = noiseBuffer;
    src.loop = true;
    const filter = ac.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.value = frequency;
    const gain = ac.createGain();
    gain.gain.setValueAtTime(gainValue, when);
    gain.gain.exponentialRampToValueAtTime(0.001, when + duration);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(ac.destination);
    src.start(when);
    src.stop(when + duration + 0.05);
  }

  function playTone(when, frequency, duration, type, gainValue, slideTo = null) {
    const ac = ensureContext();
    if (!ac) return;
    const osc = ac.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(frequency, when);
    if (slideTo !== null) osc.frequency.exponentialRampToValueAtTime(slideTo, when + duration);
    const gain = ac.createGain();
    gain.gain.setValueAtTime(gainValue, when);
    gain.gain.exponentialRampToValueAtTime(0.001, when + duration);
    osc.connect(gain);
    gain.connect(ac.destination);
    osc.start(when);
    osc.stop(when + duration + 0.05);
  }

  return {
    /** Call from a user gesture so the browser unlocks audio. */
    unlock() {
      const ac = ensureContext();
      if (ac && ac.state === 'suspended') ac.resume();
    },
    setEnabled(value) { enabled = value; },
    isEnabled() { return enabled; },

    /** Low thud for a heavy landing; strength 0..1 scales it. */
    thud(strength = 0.5) {
      if (!enabled) return;
      const ac = ensureContext();
      if (!ac) return;
      const t = ac.currentTime;
      const s = Math.min(1, Math.max(0.08, strength));
      playTone(t, 110, 0.16, 'sine', 0.5 * s, 45);
      playNoise(t, 0.1, 'lowpass', 320, 0.3 * s);
    },

    /** Sharp crack when a wooden beam snaps. */
    snap() {
      if (!enabled) return;
      const ac = ensureContext();
      if (!ac) return;
      const t = ac.currentTime;
      playNoise(t, 0.09, 'highpass', 1400, 0.5);
      playTone(t, 220, 0.08, 'square', 0.12, 90);
    },

    /** Bright chime arpeggio for a win. */
    chime() {
      if (!enabled) return;
      const ac = ensureContext();
      if (!ac) return;
      const t = ac.currentTime;
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((freq, i) => {
        playTone(t + i * 0.09, freq, 0.5, 'sine', 0.22);
        playTone(t + i * 0.09, freq * 2, 0.3, 'triangle', 0.06);
      });
    },

    /** Soft UI click. */
    click() {
      if (!enabled) return;
      const ac = ensureContext();
      if (!ac) return;
      playTone(ac.currentTime, 660, 0.06, 'triangle', 0.14, 520);
    },

    /** Whoosh for a rocket ignition. */
    whoosh() {
      if (!enabled) return;
      const ac = ensureContext();
      if (!ac) return;
      const t = ac.currentTime;
      playNoise(t, 0.5, 'bandpass', 900, 0.35);
      playTone(t, 90, 0.45, 'sawtooth', 0.1, 260);
    },

    /** Short pop when a part is placed. */
    pop() {
      if (!enabled) return;
      const ac = ensureContext();
      if (!ac) return;
      playTone(ac.currentTime, 320, 0.08, 'sine', 0.18, 520);
    },
  };
}
