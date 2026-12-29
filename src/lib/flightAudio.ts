import type { Stufe } from '@pruefung/core';
import { audioEngine } from './audioEngine';

/**
 * Procedural Web Audio environmental soundscape & 3D flight SFX.
 * Respects the app's global audioEngine enabled state & master music volume
 * without overlapping or interfering with German pronunciation audio.
 */

class FlightAudio {
  private ctx: AudioContext | null = null;
  private noiseBuf: AudioBuffer | null = null;
  private ambGain: GainNode | null = null;
  private ambFilter: BiquadFilterNode | null = null;
  private ambNodes: AudioNode[] = [];
  private activeStufe: Stufe | null = null;
  private running = false;

  private ensureContext(): AudioContext | null {
    if (!audioEngine.isEnabled()) return null;
    if (!this.ctx) {
      const AudioCtor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioCtor) return null;
      this.ctx = new AudioCtor();
      const len = Math.floor(this.ctx.sampleRate * 1.5);
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      this.noiseBuf = buf;
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {
        // Autoplay deferred until user gesture.
      });
    }
    return this.ctx;
  }

  public startAmbience(stufe: Stufe): void {
    this.activeStufe = stufe;
    this.running = true;
    this.stopAmbience(true);
  }

  public updateWind(_speedRatio: number): void {
    // Intentionally silent: continuous filtered white-noise drones cause harsh buzzing/hissing.
  }

  public stopAmbience(keepWanted = false): void {
    if (!keepWanted) this.running = false;
    for (const n of this.ambNodes) {
      try {
        if ('stop' in n && typeof (n as AudioBufferSourceNode).stop === 'function') {
          (n as AudioBufferSourceNode).stop();
        }
        n.disconnect();
      } catch {
        // Ignore already disconnected nodes.
      }
    }
    this.ambNodes = [];
    this.ambGain = null;
    this.ambFilter = null;
  }

  public playWingFlap(_strength = 0.7): void {
    // Intentionally quiet to avoid repetitive burst noise during flight.
  }

  public playBoost(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(260, now);
    osc.frequency.exponentialRampToValueAtTime(520, now + 0.22);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.045, now + 0.04);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.26);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.28);
  }

  public playRingPass(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = [587.33, 880.0, 1174.66];
    notes.forEach((hz, i) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      const t = now + i * 0.045;
      osc.frequency.setValueAtTime(hz, t);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.055, t + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.28);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.3);
    });
  }

  public playShrineArrival(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const chord = [293.66, 440.0, 587.33, 739.99];
    chord.forEach((hz, i) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      const t = now + i * 0.06;
      osc.frequency.setValueAtTime(hz, t);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.052, t + 0.08);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.85);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.9);
    });
  }

  public dispose(): void {
    this.stopAmbience();
    if (this.ctx) {
      void this.ctx.close().catch(() => {
        // Ignore teardown close errors.
      });
      this.ctx = null;
    }
    this.noiseBuf = null;
  }
}

export const flightAudio = new FlightAudio();
