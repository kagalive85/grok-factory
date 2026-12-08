let ctx: AudioContext | null = null;
let lastDepot = 0;

export function unlockAudio() {
  if (typeof AudioContext === "undefined") return;
  if (!ctx) ctx = new AudioContext();
  void ctx.resume();
}

function env(freq: number, dur: number, gain: number, type: OscillatorType, when = 0) {
  if (!ctx) return;
  const t = ctx.currentTime + when;
  const osc = ctx.createOscillator();
  const amp = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  amp.gain.setValueAtTime(0.0001, t);
  amp.gain.exponentialRampToValueAtTime(gain, t + 0.01);
  amp.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(amp);
  amp.connect(ctx.destination);
  osc.start(t);
  osc.stop(t + dur + 0.02);
}

export function playPlace(mute: boolean) {
  if (mute) return;
  env(740, 0.05, 0.04, "triangle");
}

export function playDelete(mute: boolean) {
  if (mute) return;
  env(220, 0.07, 0.04, "sine");
}

export function playDepot(mute: boolean) {
  if (mute || !ctx) return;
  if (ctx.currentTime - lastDepot < 0.1) return;
  lastDepot = ctx.currentTime;
  env(988, 0.04, 0.03, "sine");
}

export function playOrder(mute: boolean) {
  if (mute) return;
  env(523, 0.12, 0.05, "triangle", 0);
  env(659, 0.14, 0.05, "triangle", 0.08);
  env(784, 0.18, 0.05, "triangle", 0.16);
}

export function playUnlock(mute: boolean) {
  if (mute) return;
  env(659, 0.12, 0.05, "triangle", 0);
  env(880, 0.16, 0.05, "triangle", 0.09);
  env(1174, 0.22, 0.045, "triangle", 0.18);
}
