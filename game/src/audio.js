// audio.js — one clear job: synthesized match sounds, no audio files.
// Everything is built with the Web Audio API, so the game loads nothing
// over the network: whistle, kick thump, crowd cheer and UI click.
export function createAudio() {
  let ctx = null;
  let master = null;
  let cheerNodes = null;

  function ensure() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0.5;
      master.connect(ctx.destination);
    }
    if (ctx.state === 'suspended') void ctx.resume();
    return ctx;
  }

  // Short low thump when the ball is kicked or trapped.
  function kick() {
    if (!ensure()) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(160, t);
    osc.frequency.exponentialRampToValueAtTime(55, t + 0.09);
    gain.gain.setValueAtTime(0.5, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
    osc.connect(gain).connect(master);
    osc.start(t);
    osc.stop(t + 0.13);
  }

  // A referee whistle: two-tone, with a little vibrato.
  function whistle(long = false) {
    if (!ensure()) return;
    const t0 = ctx.currentTime;
    const dur = long ? 0.9 : 0.32;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    osc.type = 'square';
    osc.frequency.value = 2350;
    lfo.type = 'sine';
    lfo.frequency.value = 32;
    lfoGain.gain.value = 90;
    lfo.connect(lfoGain).connect(osc.frequency);
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(0.16, t0 + 0.02);
    gain.gain.setValueAtTime(0.16, t0 + dur - 0.05);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain).connect(master);
    osc.start(t0);
    lfo.start(t0);
    osc.stop(t0 + dur + 0.02);
    lfo.stop(t0 + dur + 0.02);
    if (long) {
      // A second blast for full time.
      setTimeout(() => whistle(false), 1050);
    }
  }

  // Crowd cheer: filtered noise that swells and fades.
  function cheer() {
    if (!ensure()) return;
    const t = ctx.currentTime;
    const len = ctx.sampleRate * 2.2;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      const env = Math.min(1, i / (ctx.sampleRate * 0.15))
        * Math.max(0, 1 - i / len);
      data[i] = (Math.random() * 2 - 1) * env * 0.5;
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 900;
    filter.Q.value = 0.6;
    const gain = ctx.createGain();
    gain.gain.value = 0.9;
    src.connect(filter).connect(gain).connect(master);
    src.start(t);
  }

  // A soft murmur loop while the crowd is excited (used after goals).
  function murmur() {
    if (!ensure() || cheerNodes) return;
    const len = ctx.sampleRate * 1.5;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * 0.12;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 600;
    filter.Q.value = 0.4;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    src.connect(filter).connect(gain).connect(master);
    src.start();
    cheerNodes = { src, gain };
  }

  function setMurmur(level) {
    if (!cheerNodes) return;
    cheerNodes.gain.gain.setTargetAtTime(
      level * 0.5, ctx.currentTime, 0.3,
    );
  }

  function click() {
    if (!ensure()) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.value = 880;
    gain.gain.setValueAtTime(0.2, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.07);
    osc.connect(gain).connect(master);
    osc.start(t);
    osc.stop(t + 0.08);
  }

  return { ensure, kick, whistle, cheer, murmur, setMurmur, click };
}
