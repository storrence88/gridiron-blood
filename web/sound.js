// Every sound is synthesized here: crowd, pads, whistle, and a short original drum march for the menu.
let ctx, out, crowd, noise, on = true, march;
const level = { base: 0.05, now: 0.05 };

export function wake() {
  if (ctx) { ctx.resume(); return; }
  try { ctx = new AudioContext(); } catch { return; }
  out = ctx.createGain(); out.gain.value = on ? 0.8 : 0; out.connect(ctx.destination);
  const n = ctx.sampleRate * 3; noise = ctx.createBuffer(1, n, ctx.sampleRate);
  const d = noise.getChannelData(0); let b = 0; for (let i = 0; i < n; i++) { b = b * 0.96 + (Math.random() * 2 - 1) * 0.25; d[i] = b; }
  const s = ctx.createBufferSource(); s.buffer = noise; s.loop = true;
  const f = ctx.createBiquadFilter(); f.type = "bandpass"; f.frequency.value = 620; f.Q.value = 0.5;
  crowd = ctx.createGain(); crowd.gain.value = level.base; s.connect(f).connect(crowd).connect(out); s.start();
}
export const setSound = (v) => { on = v; if (out) out.gain.setTargetAtTime(v ? 0.8 : 0, ctx.currentTime, 0.05); };
export const isOn = () => on;

const burst = (freq, len, gain, type = "lowpass", when = 0) => {
  if (!ctx) return; const t = ctx.currentTime + when, s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
  s.buffer = noise; f.type = type; f.frequency.value = freq; g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.001, t + len);
  s.connect(f).connect(g).connect(out); s.start(t, Math.random() * 2); s.stop(t + len);
};
const tone = (a, b, len, gain, type = "sine", when = 0) => {
  if (!ctx) return; const t = ctx.currentTime + when, o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(a, t); o.frequency.exponentialRampToValueAtTime(b, t + len);
  g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.001, t + len); o.connect(g).connect(out); o.start(t); o.stop(t + len);
};
const roar = (peak, len) => { if (!ctx) return; const t = ctx.currentTime, g = crowd.gain; g.cancelScheduledValues(t); g.setTargetAtTime(peak, t, 0.12); g.setTargetAtTime(level.base, t + len, 1.1); };

export function play(cue) {
  if (!ctx) return;
  if (cue === "snap") { burst(900, 0.09, 0.8); }
  else if (cue === "throw") burst(2400, 0.16, 0.35, "bandpass");
  else if (cue === "catch") { burst(700, 0.08, 1.1); roar(0.2, 0.7); }
  else if (cue === "hit") { burst(420, 0.2, 2.6); tone(120, 45, 0.16, 0.6); burst(1900, 0.05, 0.6, "bandpass"); }
  else if (cue === "pads") for (const w of [0, 0.05, 0.09, 0.16]) burst(380 + w * 1500, 0.12, 0.9 - w * 3, "lowpass", w);
  else if (cue === "whistle") { for (const w of [0, 0.02]) tone(2350 + w * 4000, 2280, 0.42, 0.07, "square", w); }
  else if (cue === "kick") { tone(170, 50, 0.16, 0.9); burst(800, 0.08, 1); }
  else if (cue === "score") { roar(0.55, 2.6); [0, 0.14, 0.28, 0.5].forEach((w, i) => { for (const m of [1, 1.26, 1.5]) tone([262, 262, 330, 392][i] * m, [262, 262, 330, 392][i] * m, i === 3 ? 0.9 : 0.16, 0.05, "sawtooth", w); }); }
  else if (cue === "big") roar(0.42, 1.6);
  else if (cue === "flag") roar(0.14, 0.4);
  else if (cue === "handoff") burst(500, 0.07, 0.5);
  else if (cue === "juke") burst(1500, 0.1, 0.4, "bandpass");
  else if (cue === "click") tone(520, 420, 0.05, 0.08, "triangle");
}

export function music(play_) {
  clearInterval(march); march = null; if (!play_ || !ctx) return;
  let step = 0; const tune = [0, 0, 7, 0, 5, 3, 0, -2, 0, 0, 7, 10, 12, 10, 7, 5];
  march = setInterval(() => {
    const s = step++ % 32; if (s % 4 === 0) tone(95, 45, 0.2, 0.5); if (s % 8 === 4) burst(1800, 0.13, 0.4, "bandpass"); if (s % 2) burst(5000, 0.03, 0.12, "highpass");
    if (s % 2 === 0) { const f = 146.8 * 2 ** (tune[s / 2] / 12); tone(f, f, 0.2, 0.05, "sawtooth"); tone(f * 1.5, f * 1.5, 0.2, 0.025, "sawtooth"); }
  }, 145);
}
