import type { SealId, SpellRecipe } from '../types/game';
import { SEALS } from '../data/grimoire';

class SpellSynthEngine {
  private ctx: AudioContext | null = null;
  private muted = false;
  private ttsEnabled = false;
  private awardRawBytes: Promise<ArrayBuffer | null> | null = null;
  private awardBuffer: AudioBuffer | null = null;
  private awardDecoding: Promise<AudioBuffer | null> | null = null;
  private activeAwardSource: AudioBufferSourceNode | null = null;
  private fallbackAwardAudio: HTMLAudioElement | null = null;
  private fallbackStopTimer: number | null = null;

  private ensureCtx(): AudioContext | null {
    if (this.muted) return null;
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return null;
      this.ctx = new AC();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  setMuted(muted: boolean) {
    this.muted = muted;
    if (muted) {
      this.stopAwardCelebration();
    }
  }

  /** Pre-fetch award_audio.aac bytes immediately (no user gesture needed for fetch) */
  preloadAwardAudio(url = './audio/award_audio.aac') {
    if (typeof window === 'undefined') return;
    if (!this.awardRawBytes) {
      this.awardRawBytes = fetch(url)
        .then((res) => (res.ok ? res.arrayBuffer() : null))
        .catch(() => null);
    }
  }

  private async getAwardAudioBuffer(ctx: AudioContext): Promise<AudioBuffer | null> {
    if (this.awardBuffer) return this.awardBuffer;
    if (this.awardDecoding) return this.awardDecoding;
    this.preloadAwardAudio();
    this.awardDecoding = (async () => {
      const raw = await this.awardRawBytes;
      if (!raw) return null;
      try {
        // Slice so original raw bytes stay reusable if AudioContext is recreated
        const decoded = await ctx.decodeAudioData(raw.slice(0));
        this.awardBuffer = decoded;
        return decoded;
      } catch {
        return null;
      }
    })();
    return this.awardDecoding;
  }

  stopAwardCelebration() {
    if (this.activeAwardSource) {
      try {
        this.activeAwardSource.stop();
        this.activeAwardSource.disconnect();
      } catch {
        // already stopped
      }
      this.activeAwardSource = null;
    }
    if (this.fallbackStopTimer !== null) {
      window.clearTimeout(this.fallbackStopTimer);
      this.fallbackStopTimer = null;
    }
    if (this.fallbackAwardAudio) {
      try {
        this.fallbackAwardAudio.pause();
      } catch {
        // ignore
      }
    }
  }

  /**
   * Plays synchronized award_audio.aac for Boss Entrance (full 0.00s–3.82s)
   * or Boss Attack tear+shout climax (1.46s–2.68s at 1.15x).
   */
  playAwardCelebration(mode: 'intro' | 'attack') {
    if (this.muted || typeof window === 'undefined') return;
    this.stopAwardCelebration();

    const offsetSec = mode === 'intro' ? 0 : 1.46;
    const durationSec = mode === 'intro' ? 3.85 : 1.24;
    const rate = mode === 'intro' ? 1.0 : 1.15;
    const vol = mode === 'intro' ? 0.92 : 0.78;

    const ctx = this.ensureCtx();
    if (ctx) {
      void this.getAwardAudioBuffer(ctx).then((buf) => {
        if (this.muted) return;
        if (buf) {
          this.stopAwardCelebration();
          if (ctx.state === 'suspended') {
            void ctx.resume();
          }
          const src = ctx.createBufferSource();
          const gain = ctx.createGain();
          src.buffer = buf;
          src.playbackRate.value = rate;
          gain.gain.setValueAtTime(vol, ctx.currentTime);
          // Smooth micro fade-out at clip tail for attack slice
          if (mode === 'attack') {
            const realDur = durationSec / rate;
            gain.gain.setValueAtTime(vol, ctx.currentTime + Math.max(0.05, realDur - 0.14));
            gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + realDur);
          }
          src.connect(gain).connect(ctx.destination);
          this.activeAwardSource = src;
          src.onended = () => {
            if (this.activeAwardSource === src) {
              this.activeAwardSource = null;
            }
          };
          const safeOffset = Math.min(offsetSec, Math.max(0, buf.duration - 0.05));
          const safeDur = Math.min(durationSec, Math.max(0.05, buf.duration - safeOffset));
          src.start(0, safeOffset, safeDur);
        } else {
          this.playAwardAudioHtmlFallback(offsetSec, durationSec / rate, rate, vol);
        }
      });
    } else {
      this.playAwardAudioHtmlFallback(offsetSec, durationSec / rate, rate, vol);
    }
  }

  private playAwardAudioHtmlFallback(offsetSec: number, realDurSec: number, rate: number, vol: number) {
    if (this.muted || typeof window === 'undefined') return;
    try {
      if (!this.fallbackAwardAudio) {
        this.fallbackAwardAudio = new Audio('./audio/award_audio.aac');
        this.fallbackAwardAudio.preload = 'auto';
      }
      const el = this.fallbackAwardAudio;
      el.playbackRate = rate;
      el.volume = Math.max(0, Math.min(1, vol));
      el.currentTime = offsetSec;
      void el.play().catch(() => {});
      this.fallbackStopTimer = window.setTimeout(() => {
        el.pause();
        this.fallbackStopTimer = null;
      }, Math.round(realDurSec * 1000));
    } catch {
      // ignore fallback errors
    }
  }

  setTtsEnabled(enabled: boolean) {
    this.ttsEnabled = enabled;
  }

  speak(text: string) {
    if (!this.ttsEnabled || this.muted) return;
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    try {
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = 'zh-TW';
      u.rate = 1.2;
      u.pitch = 1.05;
      u.volume = 0.72;
      window.speechSynthesis.speak(u);
    } catch {
      // ignore TTS failures
    }
  }

  private createNoiseBuffer(ctx: AudioContext, durationSec: number): AudioBuffer {
    const length = Math.max(1, Math.floor(ctx.sampleRate * durationSec));
    const buf = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buf;
  }

  /** Subtle rising harmonic pulse when starting a 1s Release Charge */
  playChargeStart(baseHz = 330) {
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(baseHz, now);
    osc.frequency.exponentialRampToValueAtTime(baseHz * 1.65, now + 0.42);
    g.gain.setValueAtTime(0.001, now);
    g.gain.exponentialRampToValueAtTime(0.11, now + 0.08);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.45);
    osc.connect(g).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.48);
  }

  /** Crystalline pentatonic chime when locking a Hand Seal */
  playSealChime(sealId: SealId, slotIndex: number) {
    const ctx = this.ensureCtx();
    if (!ctx) return;

    const now = ctx.currentTime;
    const baseFreq = SEALS[sealId].pitchHz * (1 + slotIndex * 0.12);

    const osc = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'triangle';
    osc2.type = 'sine';
    osc.frequency.setValueAtTime(baseFreq, now);
    osc2.frequency.setValueAtTime(baseFreq * 2.0, now);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.18, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.28);

    osc.connect(gain);
    osc2.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now);
    osc2.start(now);
    osc.stop(now + 0.3);
    osc2.stop(now + 0.3);
  }

  /** Rich multi-layered procedural spell cast SFX scaled by voice power */
  playSpellCast(recipe: SpellRecipe, voiceMult: number, isCrit: boolean) {
    const ctx = this.ensureCtx();
    if (!ctx) return;

    const now = ctx.currentTime;
    const intensity = Math.min(1.5, Math.max(0.85, voiceMult * (isCrit ? 1.15 : 1)));
    const master = ctx.createGain();
    master.gain.setValueAtTime(0.24 * intensity, now);
    master.connect(ctx.destination);

    const elem = recipe.element;

    if (recipe.kind === 'ultimate' || elem === 'arcane') {
      // Deep sub-drop + rising harmonic chord + shimmer burst
      const sub = ctx.createOscillator();
      const subGain = ctx.createGain();
      sub.type = 'sawtooth';
      sub.frequency.setValueAtTime(160, now);
      sub.frequency.exponentialRampToValueAtTime(42, now + 0.65);
      subGain.gain.setValueAtTime(0.42, now);
      subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.72);
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(900, now);
      lp.frequency.exponentialRampToValueAtTime(180, now + 0.65);
      sub.connect(lp).connect(subGain).connect(master);
      sub.start(now);
      sub.stop(now + 0.74);

      const chord = [293.66, 440, 587.33, 880];
      chord.forEach((f, idx) => {
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.type = 'triangle';
        o.frequency.setValueAtTime(f, now + idx * 0.035);
        o.frequency.exponentialRampToValueAtTime(f * 1.03, now + 0.65);
        g.gain.setValueAtTime(0.001, now + idx * 0.035);
        g.gain.exponentialRampToValueAtTime(0.18, now + idx * 0.035 + 0.05);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.75);
        o.connect(g).connect(master);
        o.start(now + idx * 0.035);
        o.stop(now + 0.78);
      });
    } else if (elem === 'fire') {
      // Filtered noise whoosh + low punch
      const noise = ctx.createBufferSource();
      noise.buffer = this.createNoiseBuffer(ctx, 0.45);
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(320, now);
      bp.frequency.exponentialRampToValueAtTime(1400, now + 0.14);
      bp.frequency.exponentialRampToValueAtTime(220, now + 0.42);
      bp.Q.value = 1.4;
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.01, now);
      ng.gain.exponentialRampToValueAtTime(0.7, now + 0.08);
      ng.gain.exponentialRampToValueAtTime(0.001, now + 0.45);
      noise.connect(bp).connect(ng).connect(master);
      noise.start(now);

      const punch = ctx.createOscillator();
      const pg = ctx.createGain();
      punch.type = 'sine';
      punch.frequency.setValueAtTime(140, now);
      punch.frequency.exponentialRampToValueAtTime(48, now + 0.25);
      pg.gain.setValueAtTime(0.45, now);
      pg.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
      punch.connect(pg).connect(master);
      punch.start(now);
      punch.stop(now + 0.3);
    } else if (elem === 'thunder') {
      // FM electric zap + snap
      const carrier = ctx.createOscillator();
      const mod = ctx.createOscillator();
      const modGain = ctx.createGain();
      const g = ctx.createGain();
      carrier.type = 'sawtooth';
      carrier.frequency.setValueAtTime(980, now);
      carrier.frequency.exponentialRampToValueAtTime(160, now + 0.26);
      mod.frequency.setValueAtTime(85, now);
      modGain.gain.setValueAtTime(420, now);
      g.gain.setValueAtTime(0.42, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
      mod.connect(modGain).connect(carrier.frequency);
      carrier.connect(g).connect(master);
      carrier.start(now);
      mod.start(now);
      carrier.stop(now + 0.3);
      mod.stop(now + 0.3);
    } else if (elem === 'water') {
      // Shimmering liquid arpeggio
      [392, 523.25, 659.25, 783.99].forEach((f, idx) => {
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.type = 'sine';
        const t = now + idx * 0.04;
        o.frequency.setValueAtTime(f, t);
        o.frequency.exponentialRampToValueAtTime(f * 1.15, t + 0.16);
        g.gain.setValueAtTime(0.001, t);
        g.gain.exponentialRampToValueAtTime(0.24, t + 0.02);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.25);
        o.connect(g).connect(master);
        o.start(t);
        o.stop(t + 0.28);
      });
    } else {
      // Heavy stone / shield resonance
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = 'triangle';
      o.frequency.setValueAtTime(120, now);
      o.frequency.exponentialRampToValueAtTime(42, now + 0.32);
      g.gain.setValueAtTime(0.55, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.35);
      o.connect(g).connect(master);
      o.start(now);
      o.stop(now + 0.38);
    }
  }

  /** Metallic ringing chime for Perfect Parry / Seal Break */
  playParry() {
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    [880, 1318.5, 1760].forEach((f, idx) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = 'triangle';
      const t = now + idx * 0.025;
      o.frequency.setValueAtTime(f, t);
      g.gain.setValueAtTime(0.001, t);
      g.gain.exponentialRampToValueAtTime(0.2, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.38);
      o.connect(g).connect(ctx.destination);
      o.start(t);
      o.stop(t + 0.4);
    });
  }

  /** Spatial warp whoosh + high crystalline snap when Boss teleports/blinks */
  playBossBlink() {
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(220, now);
    osc.frequency.exponentialRampToValueAtTime(1180, now + 0.14);
    osc.frequency.exponentialRampToValueAtTime(340, now + 0.3);
    g.gain.setValueAtTime(0.001, now);
    g.gain.exponentialRampToValueAtTime(0.22, now + 0.04);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.32);
    osc.connect(g).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.34);

    const noise = ctx.createBufferSource();
    noise.buffer = this.createNoiseBuffer(ctx, 0.24);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1800, now);
    bp.frequency.exponentialRampToValueAtTime(420, now + 0.22);
    bp.Q.value = 2.0;
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.18, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.23);
    noise.connect(bp).connect(ng).connect(ctx.destination);
    noise.start(now);
  }

  /** Deep boss impact sound */
  playBossAttack(heavy: boolean) {
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(heavy ? 115 : 155, now);
    o.frequency.exponentialRampToValueAtTime(34, now + (heavy ? 0.45 : 0.25));
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(420, now);
    g.gain.setValueAtTime(heavy ? 0.34 : 0.22, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + (heavy ? 0.48 : 0.28));
    o.connect(lp).connect(g).connect(ctx.destination);
    o.start(now);
    o.stop(now + 0.5);
  }

  playVictory() {
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    [523.25, 659.25, 783.99, 1046.5].forEach((f, idx) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = 'triangle';
      const t = now + idx * 0.09;
      o.frequency.setValueAtTime(f, t);
      g.gain.setValueAtTime(0.001, t);
      g.gain.exponentialRampToValueAtTime(0.2, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.48);
      o.connect(g).connect(ctx.destination);
      o.start(t);
      o.stop(t + 0.5);
    });
  }
}

export const spellSynth = new SpellSynthEngine();
