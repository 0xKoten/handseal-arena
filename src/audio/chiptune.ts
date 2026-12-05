import { utSfx } from './utSfx';

/**
 * 序章配樂：原創 8-bit 小曲（D 小調、80 BPM、8 小節循環），Web Audio 即時合成。
 * 方波主旋律 + 25% 脈衝琶音 + 三角波低音，主旋律帶一點回音。
 */

const BPM = 80;
const STEP = 60 / BPM / 2; // 八分音符
const BAR = 8;

type Note = [pitch: string | null, eighths: number];

const LEAD: Note[] = [
  ['A4', 2], ['D5', 2], ['F5', 4],
  ['D5', 3], ['C5', 1], ['A#4', 2], ['D5', 2],
  ['C5', 2], ['A4', 2], ['C5', 2], ['F5', 2],
  ['E5', 6], [null, 2],
  ['A4', 2], ['D5', 2], ['F5', 3], ['G5', 1],
  ['A5', 4], ['G5', 2], ['F5', 2],
  ['G5', 2], ['F5', 2], ['D5', 2], ['A#4', 2],
  ['A4', 2], ['C#5', 2], ['E5', 4],
];

/** 每小節的和弦（琶音用）與低音 */
const CHORDS: Array<{ arp: [string, string, string]; bass: string }> = [
  { arp: ['D4', 'F4', 'A4'], bass: 'D3' },
  { arp: ['A#3', 'D4', 'F4'], bass: 'A#2' },
  { arp: ['F4', 'A4', 'C5'], bass: 'F2' },
  { arp: ['C4', 'E4', 'G4'], bass: 'C3' },
  { arp: ['D4', 'F4', 'A4'], bass: 'D3' },
  { arp: ['A#3', 'D4', 'F4'], bass: 'A#2' },
  { arp: ['G3', 'A#3', 'D4'], bass: 'G2' },
  { arp: ['A3', 'C#4', 'E4'], bass: 'A2' },
];
const LOOP_STEPS = CHORDS.length * BAR;
const ARP_ORDER = [0, 1, 2, 1, 0, 1, 2, 1];

const SEMI: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
function freq(note: string): number {
  const m = /^([A-G])(#?)(\d)$/.exec(note);
  if (!m) return 440;
  const midi = (Number(m[3]) + 1) * 12 + SEMI[m[1]] + (m[2] ? 1 : 0);
  return 440 * Math.pow(2, (midi - 69) / 12);
}

/** 主旋律展開成 { 起始步, 長度, 音 } */
const LEAD_EVENTS: Array<{ at: number; len: number; note: string }> = (() => {
  const out: Array<{ at: number; len: number; note: string }> = [];
  let at = 0;
  for (const [note, len] of LEAD) {
    if (note) out.push({ at, len, note });
    at += len;
  }
  return out;
})();

function pulseWave(ctx: AudioContext, duty: number): PeriodicWave {
  const n = 48;
  const real = new Float32Array(n);
  const imag = new Float32Array(n);
  for (let k = 1; k < n; k++) {
    real[k] = Math.sin(2 * Math.PI * k * duty) / (k * Math.PI);
    imag[k] = (1 - Math.cos(2 * Math.PI * k * duty)) / (k * Math.PI);
  }
  return ctx.createPeriodicWave(real, imag);
}

class Chiptune {
  private ctx: AudioContext | null = null;
  private bus: GainNode | null = null;
  private leadBus: GainNode | null = null;
  private timer: number | null = null;
  private step = 0;
  private nextTime = 0;
  private square: PeriodicWave | null = null;
  private pulse: PeriodicWave | null = null;

  get playing() {
    return this.timer !== null;
  }

  play() {
    if (this.timer !== null) return;
    const out = utSfx.output();
    if (!out) return;
    const { ctx, dest } = out;
    if (ctx.state === 'suspended') void ctx.resume();
    this.ctx = ctx;
    this.square ??= pulseWave(ctx, 0.5);
    this.pulse ??= pulseWave(ctx, 0.25);

    const now = ctx.currentTime;
    const bus = ctx.createGain();
    bus.gain.setValueAtTime(0, now);
    bus.gain.linearRampToValueAtTime(0.8, now + 1.6);
    bus.connect(dest);
    // 主旋律回音
    const leadBus = ctx.createGain();
    const delay = ctx.createDelay(1);
    delay.delayTime.value = STEP * 1.5;
    const fb = ctx.createGain();
    fb.gain.value = 0.28;
    const wet = ctx.createGain();
    wet.gain.value = 0.35;
    leadBus.connect(bus);
    leadBus.connect(delay);
    delay.connect(fb).connect(delay);
    delay.connect(wet).connect(bus);
    this.bus = bus;
    this.leadBus = leadBus;

    this.step = 0;
    this.nextTime = now + 0.08;
    this.schedule();
    this.timer = window.setInterval(() => this.schedule(), 60);
  }

  stop(fadeSec = 1.4) {
    if (this.timer !== null) window.clearInterval(this.timer);
    this.timer = null;
    const ctx = this.ctx;
    const bus = this.bus;
    this.bus = null;
    this.leadBus = null;
    if (!ctx || !bus) return;
    const now = ctx.currentTime;
    bus.gain.cancelScheduledValues(now);
    bus.gain.setValueAtTime(bus.gain.value, now);
    bus.gain.linearRampToValueAtTime(0, now + fadeSec);
    window.setTimeout(() => bus.disconnect(), fadeSec * 1000 + 600);
  }

  private schedule() {
    const ctx = this.ctx;
    if (!ctx || !this.bus) return;
    while (this.nextTime < ctx.currentTime + 0.35) {
      this.playStep(this.step, this.nextTime);
      this.nextTime += STEP;
      this.step = (this.step + 1) % LOOP_STEPS;
    }
  }

  private playStep(step: number, t: number) {
    const bar = Math.floor(step / BAR);
    const pos = step % BAR;
    const chord = CHORDS[bar];
    // 琶音
    this.tone(this.pulse, freq(chord.arp[ARP_ORDER[pos]]), t, STEP * 0.55, 0.022, this.bus);
    // 低音：每小節第 1、3 拍
    if (pos === 0 || pos === 4) this.tone('triangle', freq(chord.bass), t, STEP * 3.6, 0.16, this.bus);
    // 主旋律
    for (const ev of LEAD_EVENTS) {
      if (ev.at === step) this.tone(this.square, freq(ev.note), t, ev.len * STEP * 0.92, 0.045, this.leadBus, ev.len >= 3);
    }
  }

  private tone(
    wave: PeriodicWave | OscillatorType | null,
    hz: number,
    t: number,
    dur: number,
    vol: number,
    dest: AudioNode | null,
    vibrato = false
  ) {
    const ctx = this.ctx;
    if (!ctx || !dest || !wave) return;
    const osc = ctx.createOscillator();
    if (typeof wave === 'string') osc.type = wave as OscillatorType;
    else osc.setPeriodicWave(wave);
    osc.frequency.setValueAtTime(hz, t);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.012);
    g.gain.setTargetAtTime(vol * 0.62, t + 0.012, dur * 0.35);
    g.gain.setTargetAtTime(0, t + dur, 0.03);
    osc.connect(g).connect(dest);
    osc.start(t);
    osc.stop(t + dur + 0.2);
    if (vibrato) {
      const lfo = ctx.createOscillator();
      lfo.frequency.value = 5.5;
      const depth = ctx.createGain();
      depth.gain.setValueAtTime(0, t);
      depth.gain.linearRampToValueAtTime(hz * 0.007, t + dur * 0.6);
      lfo.connect(depth).connect(osc.frequency);
      lfo.start(t);
      lfo.stop(t + dur + 0.2);
    }
  }
}

export const prologueMusic = new Chiptune();
