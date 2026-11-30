// Mobile DeviceMotion shake detector with iOS 13+ permission handling
(function (root) {
  'use strict';

  class ShakeDetector {
    constructor() {
      this.enabled = false;
      this.supported = typeof window !== 'undefined' && 'DeviceMotionEvent' in window;
      this.needsPermission =
        this.supported && typeof window.DeviceMotionEvent.requestPermission === 'function';
      this.permissionState = !this.supported
        ? 'unsupported'
        : this.needsPermission
          ? 'prompt'
          : 'granted';

      this.gravity = { x: 0, y: 0, z: 0 };
      this.lastPulseTime = 0;
      this.shakeCount = 0;
      this.commitTimer = null;
      this.cooldownUntil = 0;

      this.onShakePulse = null;
      this.onShakeCommit = null;
      this.canShake = () => false;

      this._handleMotion = this._handleMotion.bind(this);
    }

    async requestPermission() {
      if (!this.supported) return 'unsupported';
      if (!this.needsPermission) {
        this.permissionState = 'granted';
        this.start();
        return 'granted';
      }
      try {
        const res = await window.DeviceMotionEvent.requestPermission();
        this.permissionState = res === 'granted' ? 'granted' : 'denied';
        if (this.permissionState === 'granted') {
          this.start();
        }
        return this.permissionState;
      } catch {
        this.permissionState = 'denied';
        return 'denied';
      }
    }

    start() {
      if (!this.supported || this.enabled) return;
      if (this.permissionState !== 'granted') return;
      window.addEventListener('devicemotion', this._handleMotion, { passive: true });
      this.enabled = true;
    }

    stop() {
      if (!this.enabled) return;
      window.removeEventListener('devicemotion', this._handleMotion);
      this.enabled = false;
      if (this.commitTimer) {
        clearTimeout(this.commitTimer);
        this.commitTimer = null;
      }
    }

    _handleMotion(e) {
      const now = Date.now();
      if (now < this.cooldownUntil) return;
      if (!this.canShake()) return;

      let ax = 0, ay = 0, az = 0;
      if (e.acceleration && e.acceleration.x !== null) {
        ax = e.acceleration.x || 0;
        ay = e.acceleration.y || 0;
        az = e.acceleration.z || 0;
      } else if (e.accelerationIncludingGravity && e.accelerationIncludingGravity.x !== null) {
        // High-pass filter to remove gravity
        const alpha = 0.8;
        const gx = e.accelerationIncludingGravity.x || 0;
        const gy = e.accelerationIncludingGravity.y || 0;
        const gz = e.accelerationIncludingGravity.z || 0;
        this.gravity.x = alpha * this.gravity.x + (1 - alpha) * gx;
        this.gravity.y = alpha * this.gravity.y + (1 - alpha) * gy;
        this.gravity.z = alpha * this.gravity.z + (1 - alpha) * gz;
        ax = gx - this.gravity.x;
        ay = gy - this.gravity.y;
        az = gz - this.gravity.z;
      } else {
        return;
      }

      const magnitude = Math.sqrt(ax * ax + ay * ay + az * az);
      const THRESHOLD = 12.5;

      if (magnitude >= THRESHOLD) {
        if (now - this.lastPulseTime >= 95) {
          this.lastPulseTime = now;
          this.shakeCount++;

          const intensity = Math.min(1, (magnitude - THRESHOLD) / 18 + 0.45);
          if (navigator.vibrate) {
            navigator.vibrate(22);
          }
          if (typeof this.onShakePulse === 'function') {
            this.onShakePulse(intensity);
          }

          if (this.commitTimer) clearTimeout(this.commitTimer);

          // Commit quickly once user has shaken ~3 pulses or pauses for 300ms
          if (this.shakeCount >= 4) {
            this._commit();
          } else {
            this.commitTimer = setTimeout(() => {
              if (this.shakeCount >= 1) this._commit();
            }, 300);
          }
        }
      }
    }

    _commit() {
      if (this.commitTimer) {
        clearTimeout(this.commitTimer);
        this.commitTimer = null;
      }
      this.shakeCount = 0;
      this.cooldownUntil = Date.now() + 1100;
      if (typeof this.onShakeCommit === 'function') {
        this.onShakeCommit();
      }
    }
  }

  root.ShakeController = new ShakeDetector();
}(window));
