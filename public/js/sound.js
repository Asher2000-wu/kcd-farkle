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

    // Rattling dice inside leather cup
    playRattle(intensity = 0.8) {
      if (this.muted) return;
      const clicks = intensity > 0.65 ? 4 : 3;
      for (let i = 0; i < clicks; i++) {
        const delay = i * (0.022 + Math.random() * 0.025);
        const vol = (0.16 + Math.random() * 0.14) * intensity;
        this.playDieClick(delay, vol, 0.88 + Math.random() * 0.3);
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
      osc.frequency.setValueAtTime(135, t);
      osc.frequency.exponentialRampToValueAtTime(42, t + 0.11);

      gain.gain.setValueAtTime(0.45, t);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.13);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.14);

      // Dice settling inside
      this.playDieClick(0.02, 0.22, 0.95);
      this.playDieClick(0.055, 0.14, 1.1);
    }

    // Cup lifted open + dice scatter clacks
    playCupOpen(diceCount = 6) {
      if (this.muted) return;
      const ctx = this.ensureContext();
      if (!ctx || !this.noiseBuffer) return;

      const t = ctx.currentTime;
      // Soft lift whoosh
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(550, t);
      filter.frequency.exponentialRampToValueAtTime(1400, t + 0.12);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.08, t + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);

      src.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      src.start(t);
      src.stop(t + 0.15);

      const n = Math.min(6, Math.max(1, diceCount));
      for (let i = 0; i < n; i++) {
        this.playDieClick(0.04 + i * 0.032 + Math.random() * 0.015, 0.2, 0.95 + Math.random() * 0.25);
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

    // Hot Dice!
    playHotDice() {
      if (this.muted) return;
      const ctx = this.ensureContext();
      if (!ctx) return;
      const notes = [587.33, 739.99, 880.0, 1174.66]; // D5 F#5 A5 D6
      notes.forEach((freq, idx) => {
        const t = ctx.currentTime + idx * 0.055;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, t);
        gain.gain.setValueAtTime(0.001, t);
        gain.gain.linearRampToValueAtTime(0.16, t + 0.01);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.25);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(t);
        osc.stop(t + 0.26);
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
