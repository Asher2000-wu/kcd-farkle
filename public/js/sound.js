// Procedural Web Audio sound engine for bone dice & leather cup (zero external files)
(function (root) {
  'use strict';

  class SoundEngine {
    constructor() {
      this.ctx = null;
      this.muted = false;
      this.noiseBuffer = null;
    }

    ensureContext() {
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return null;
        this.ctx = new AudioCtx();
        this.createNoiseBuffer();
      }
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    }

    unlock() {
      this.ensureContext();
    }

    setMuted(muted) {
      this.muted = !!muted;
    }

    createNoiseBuffer() {
      if (!this.ctx) return;
      const length = Math.floor(this.ctx.sampleRate * 0.25);
      const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      this.noiseBuffer = buffer;
    }

    // Single bone/wood die click
    playDieClick(delay = 0, volume = 0.25, pitchFactor = 1.0) {
      if (this.muted) return;
      const ctx = this.ensureContext();
      if (!ctx || !this.noiseBuffer) return;

      const t = ctx.currentTime + delay;

      // Crisp transient noise burst (bone impact)
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;

      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime((1400 + Math.random() * 900) * pitchFactor, t);
      filter.Q.setValueAtTime(3.2, t);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(Math.max(0.01, volume), t + 0.004);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.032);

      src.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      src.start(t);
      src.stop(t + 0.04);

      // Subtle hollow woody resonance
      const osc = ctx.createOscillator();
      const oscGain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime((580 + Math.random() * 260) * pitchFactor, t);
      osc.frequency.exponentialRampToValueAtTime(240 * pitchFactor, t + 0.028);

      oscGain.gain.setValueAtTime(volume * 0.45, t);
      oscGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.03);

      osc.connect(oscGain);
      oscGain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.035);
    }

    // Rattling dice inside leather cup (intensity 0.1..1.0)
    playRattle(intensity = 0.8) {
      if (this.muted) return;
      const clamped = Math.min(1, Math.max(0.1, intensity));
      const clicks = clamped > 0.72 ? 4 : clamped > 0.38 ? 3 : 2;
      for (let i = 0; i < clicks; i++) {
        const delay = i * (0.02 + Math.random() * 0.028);
        const vol = (0.1 + Math.random() * 0.18) * clamped;
        this.playDieClick(delay, vol, 0.82 + clamped * 0.25 + Math.random() * 0.22);
      }
    }

    // Single physics-driven bone click for continuous hand motion
    playMotionClick(intensity = 0.5) {
      if (this.muted) return;
      const clamped = Math.min(1, Math.max(0.1, intensity));
      const count = clamped > 0.7 ? 2 : 1;
      for (let i = 0; i < count; i++) {
        this.playDieClick(
          i * (0.018 + Math.random() * 0.02),
          (0.09 + clamped * 0.24) * (0.8 + Math.random() * 0.35),
          0.84 + clamped * 0.3 + Math.random() * 0.2
        );
      }
    }

    // Cup slammed down on oak table
    playCupSlam() {
      if (this.muted) return;
      const ctx = this.ensureContext();
      if (!ctx) return;

      const t = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(140, t);
      osc.frequency.exponentialRampToValueAtTime(38, t + 0.16);

      gain.gain.setValueAtTime(0.52, t);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.19);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.2);

      // Dice settling inside the cup
      this.playDieClick(0.035, 0.24, 0.92);
      this.playDieClick(0.09, 0.16, 1.08);
      this.playDieClick(0.145, 0.09, 1.15);
    }

    // Cup lifted open + dice scatter & bounce clacks
    playCupOpen(diceCount = 6) {
      if (this.muted) return;
      const ctx = this.ensureContext();
      if (!ctx || !this.noiseBuffer) return;

      const t = ctx.currentTime;
      // Smooth lift air/leather whoosh
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(480, t);
      filter.frequency.exponentialRampToValueAtTime(1500, t + 0.22);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.09, t + 0.07);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.24);

      src.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      src.start(t);
      src.stop(t + 0.25);

      // Staggered bone-on-wood tumble & bounce clicks
      const n = Math.min(6, Math.max(1, diceCount));
      for (let i = 0; i < n; i++) {
        const baseDelay = 0.08 + i * 0.055 + Math.random() * 0.025;
        this.playDieClick(baseDelay, 0.22, 0.92 + Math.random() * 0.25);
        // Secondary softer bounce
        this.playDieClick(baseDelay + 0.085, 0.1, 1.05 + Math.random() * 0.2);
      }
    }

    // Selecting / deselecting a die
    playSelect(isSelected) {
      if (this.muted) return;
      this.playDieClick(0, 0.22, isSelected ? 1.35 : 0.85);
    }

    // Banking score (warm medieval coin chime)
    playBank() {
      if (this.muted) return;
      const ctx = this.ensureContext();
      if (!ctx) return;
      const notes = [523.25, 659.25, 783.99]; // C5 E5 G5
      notes.forEach((freq, idx) => {
        const t = ctx.currentTime + idx * 0.065;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, t);
        gain.gain.setValueAtTime(0.001, t);
        gain.gain.linearRampToValueAtTime(0.18, t + 0.012);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.28);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(t);
        osc.stop(t + 0.3);
      });
    }

    // Hot Dice! (Exhilarating golden ascending medieval fanfare)
    playHotDice() {
      if (this.muted) return;
      const ctx = this.ensureContext();
      if (!ctx) return;
      const notes = [523.25, 659.25, 783.99, 1046.5, 1318.51]; // C5 E5 G5 C6 E6
      notes.forEach((freq, idx) => {
        const t = ctx.currentTime + idx * 0.065;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = idx === notes.length - 1 ? 'sine' : 'triangle';
        osc.frequency.setValueAtTime(freq, t);
        const hold = idx === notes.length - 1 ? 0.55 : 0.28;
        gain.gain.setValueAtTime(0.001, t);
        gain.gain.linearRampToValueAtTime(0.2, t + 0.012);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + hold);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(t);
        osc.stop(t + hold + 0.02);
      });
    }

    // Farkle (bust)
    playFarkle() {
      if (this.muted) return;
      const ctx = this.ensureContext();
      if (!ctx) return;
      const notes = [246.94, 196.0]; // B3 -> G3
      notes.forEach((freq, idx) => {
        const t = ctx.currentTime + idx * 0.14;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(freq, t);
        osc.frequency.exponentialRampToValueAtTime(freq * 0.86, t + 0.22);

        const filter = ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(600, t);

        gain.gain.setValueAtTime(0.14, t);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.26);

        osc.connect(filter);
        filter.connect(gain);
        gain.connect(ctx.destination);
        osc.start(t);
        osc.stop(t + 0.28);
      });
    }

    // Victory fanfare
    playWin() {
      if (this.muted) return;
      const ctx = this.ensureContext();
      if (!ctx) return;
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((freq, idx) => {
        const t = ctx.currentTime + idx * 0.09;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, t);
        gain.gain.setValueAtTime(0.001, t);
        gain.gain.linearRampToValueAtTime(0.2, t + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.45);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(t);
        osc.stop(t + 0.48);
      });
    }
  }

  root.SoundFX = new SoundEngine();
}(window));
