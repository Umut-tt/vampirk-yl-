// Sentezlenmis ses efektleri (Web Audio). Dosya indirmeye gerek yok.
// GIZLILIK KURALI: gece gizli aksiyonlarinda SADECE sfx.secret() cal.
// Hangi rol/hedef olursa olsun ayni, cok kisik ses -> masadakiler bilgi cikaramaz.
// Sonuc sesleri (kill, protect, death) yalniz herkese acik DAY_RESULT'ta calinmali.

type Ctx = AudioContext;
let ctx: Ctx | null = null;
let master: GainNode | null = null;
let muted = false;
let mutePreferenceLoaded = false;
let volume = 0.7;
let ducked = false;
let lastSound: SfxName | null = null;
let lastSoundAt = 0;
const KEY = 'vk:sfx-muted';

function updateMasterVolume() {
  if (master) master.gain.value = muted ? 0 : volume * (ducked ? 0.2 : 1);
}

function loadMutePreference() {
  if (mutePreferenceLoaded || typeof window === 'undefined') return;
  try { muted = window.localStorage.getItem(KEY) === '1'; } catch { /* yok say */ }
  mutePreferenceLoaded = true;
  updateMasterVolume();
}

function boot(): Ctx | null {
  if (typeof window === 'undefined') return null;
  loadMutePreference();
  if (!ctx) {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    master = ctx.createGain();
    updateMasterVolume();
    master.connect(ctx.destination);
  }
  // iPhone, arama ya da arka plandan sonra sesi 'interrupted' durumunda bırakır.
  if (ctx.state !== 'running') void ctx.resume();
  return ctx;
}

function tone(c: Ctx, t: number, f: number, d: number, type: OscillatorType, v: number, to?: number) {
  const o = c.createOscillator(), g = c.createGain();
  o.type = type; o.frequency.setValueAtTime(f, t);
  if (to) o.frequency.exponentialRampToValueAtTime(to, t + d);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(v, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + d);
  o.connect(g).connect(master!); o.start(t); o.stop(t + d + 0.05);
}

function noise(c: Ctx, t: number, d: number, v: number, f: number, type: BiquadFilterType = 'bandpass', to?: number) {
  const buf = c.createBuffer(1, Math.max(1, Math.floor(c.sampleRate * d)), c.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  const s = c.createBufferSource(); s.buffer = buf;
  const flt = c.createBiquadFilter(); flt.type = type; flt.frequency.setValueAtTime(f, t);
  if (to) flt.frequency.exponentialRampToValueAtTime(to, t + d);
  const g = c.createGain();
  g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
  s.connect(flt).connect(g).connect(master!); s.start(t);
}

const bell = (c: Ctx, t: number, f: number) =>
  [1, 2.76, 5.4].forEach((m, i) => tone(c, t, f * m, 2.2 / (i + 1), 'sine', 0.22 / (i + 1)));

const SOUNDS = {
  click: (c: Ctx, t: number) => tone(c, t, 700, 0.05, 'square', 0.06),
  secret: (c: Ctx, t: number) => tone(c, t, 440, 0.07, 'sine', 0.05), // hep ayni!
  flip: (c: Ctx, t: number) => { noise(c, t, 0.2, 0.3, 2200, 'bandpass', 500); tone(c, t + 0.15, 300, 0.05, 'triangle', 0.08); },
  reveal: (c: Ctx, t: number) => [196, 247, 294, 392].forEach((f, i) => tone(c, t + i * 0.09, f, 0.5, 'triangle', 0.12)),
  night: (c: Ctx, t: number) => { bell(c, t, 196); bell(c, t + 1.1, 196); },
  dawn: (c: Ctx, t: number) => [523, 659, 784].forEach((f, i) => tone(c, t + i * 0.18, f, 0.9, 'sine', 0.1)),
  kill: (c: Ctx, t: number) => { tone(c, t, 110, 0.6, 'sawtooth', 0.28, 35); noise(c, t, 0.35, 0.35, 900, 'lowpass', 120); },
  death: (c: Ctx, t: number) => { tone(c, t, 330, 1.0, 'triangle', 0.2, 90); tone(c, t + 0.05, 311, 1.0, 'sawtooth', 0.06, 85); },
  protect: (c: Ctx, t: number) => [784, 988, 1175, 1568].forEach((f, i) => tone(c, t + i * 0.08, f, 0.35, 'triangle', 0.12)),
  harvest: (c: Ctx, t: number) => { for (let i = 0; i < 3; i++) noise(c, t + i * 0.09, 0.08, 0.2, 3500, 'highpass'); tone(c, t + 0.3, 500, 0.15, 'sine', 0.12, 900); },
  plant: (c: Ctx, t: number) => { noise(c, t, 0.09, 0.06, 700, 'lowpass', 350); tone(c, t + 0.04, 260, 0.09, 'triangle', 0.035, 180); },
  water: (c: Ctx, t: number) => { noise(c, t, 0.16, 0.05, 1400, 'bandpass', 600); tone(c, t + 0.05, 620, 0.1, 'sine', 0.04, 940); },
  combo: (c: Ctx, t: number) => { tone(c, t, 660, 0.07, 'triangle', 0.05); tone(c, t + 0.07, 880, 0.12, 'triangle', 0.05); },
  crow: (c: Ctx, t: number) => { tone(c, t, 420, 0.1, 'sawtooth', 0.03, 300); tone(c, t + 0.14, 400, 0.12, 'sawtooth', 0.03, 260); },
  whack: (c: Ctx, t: number) => { noise(c, t, 0.08, 0.07, 900, 'lowpass', 260); tone(c, t, 150, 0.08, 'square', 0.045, 80); },
  escape: (c: Ctx, t: number) => { tone(c, t, 520, 0.09, 'triangle', 0.035, 250); noise(c, t + 0.03, 0.08, 0.04, 1700, 'highpass', 600); },
  vote: (c: Ctx, t: number) => { tone(c, t, 160, 0.09, 'square', 0.1, 80); noise(c, t, 0.05, 0.2, 1200); },
  exile: (c: Ctx, t: number) => { for (let i = 0; i < 8; i++) noise(c, t + 0.3 + i * 0.45, 0.07, 0.14 - i * 0.013, i % 2 ? 420 : 520, 'lowpass'); noise(c, t + 4.2, 0.18, 0.4, 500, 'lowpass', 90); tone(c, t + 4.2, 95, 0.3, 'triangle', 0.22, 50); },
  win: (c: Ctx, t: number) => [262, 330, 392, 523].forEach((f, i) => tone(c, t + i * 0.14, f, 0.6, 'square', 0.07)),
} as const;

export type SfxName = keyof typeof SOUNDS;

export const sfx = {
  /** Ilk kullanici dokunusunda cagir (mobil tarayicilar sesi buna kadar kilitli tutar). */
  unlock() { boot(); },
  play(name: SfxName) {
    const c = boot();
    if (!c) return;
    if (lastSound === name && c.currentTime - lastSoundAt < 0.12) return;
    lastSound = name;
    lastSoundAt = c.currentTime;
    SOUNDS[name](c, c.currentTime + 0.01);
  },
  secret() { this.play('secret'); },
  setMuted(m: boolean) {
    boot();
    muted = m;
    mutePreferenceLoaded = true;
    updateMasterVolume();
    try { window.localStorage.setItem(KEY, m ? '1' : '0'); } catch { /* yok say */ }
  },
  isMuted() {
    loadMutePreference();
    return muted;
  },
  setVolume(v: number) { volume = Math.min(1, Math.max(0, v)); updateMasterVolume(); },
  setDucked(value: boolean) { ducked = value; updateMasterVolume(); },
};
