// Continuous real-time DeviceMotion shake tracker (duration & force coupled)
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
      this.gravityInitialized = false;

      this.isShaking = false;
      this.shakeStartTime = 0;
      this.lastActiveTime = 0;
      this.lastVibrateTime = 0;
      this.cooldownUntil = 0;
      this.settleCheckTimer = null;

      this.canShake = () => false;
      this.onShakeStart = null;
      this.onShakeMotion = null;   // ({ ax, ay, az, mag, intensity })
      this.onShakeCommit = null;   // called when user stops shaking after valid shake
      this.onShakeCancel = null;   // called if accidental tiny bump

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
      this._resetState();
    }

    _resetState() {
      this.isShaking = false;
      if (this.settleCheckTimer) {
        clearInterval(this.settleCheckTimer);
        this.settleCheckTimer = null;
      }
    }

    _handleMotion(e) {
      const now = Date.now();
      if (now < this.cooldownUntil) return;
      if (!this.canShake()) {
        if (this.isShaking) {
          this._resetState();
        }
        return;
      }

      let ax = 0, ay = 0, az = 0;
      if (e.acceleration && e.acceleration.x !== null && e.acceleration.y !== null) {
        ax = e.acceleration.x || 0;
        ay = e.acceleration.y || 0;
        az = e.acceleration.z || 0;
      } else if (e.accelerationIncludingGravity && e.accelerationIncludingGravity.x !== null) {
        const gx = e.accelerationIncludingGravity.x || 0;
        const gy = e.accelerationIncludingGravity.y || 0;
        const gz = e.accelerationIncludingGravity.z || 0;
        if (!this.gravityInitialized) {
          this.gravity.x = gx;
          this.gravity.y = gy;
          this.gravity.z = gz;
          this.gravityInitialized = true;
          return;
        }
        const alpha = 0.82;
        this.gravity.x = alpha * this.gravity.x + (1 - alpha) * gx;
        this.gravity.y = alpha * this.gravity.y + (1 - alpha) * gy;
        this.gravity.z = alpha * this.gravity.z + (1 - alpha) * gz;
        ax = gx - this.gravity.x;
        ay = gy - this.gravity.y;
        az = gz - this.gravity.z;
      } else {
        return;
      }

      const mag = Math.sqrt(ax * ax + ay * ay + az * az);
      const START_THRESHOLD = 7.8;
      const KEEP_THRESHOLD = 3.8;

      if (!this.isShaking) {
        if (mag >= START_THRESHOLD) {
          this.isShaking = true;
          this.shakeStartTime = now;
          this.lastActiveTime = now;
          if (typeof this.onShakeStart === 'function') {
            this.onShakeStart();
          }
          this._startSettleWatcher();
        } else {
          return;
        }
      }

      // Actively shaking: stream real acceleration continuously
      const intensity = Math.min(1, Math.max(0.08, (mag - 2.5) / 20));
      if (mag >= KEEP_THRESHOLD) {
        this.lastActiveTime = now;
      }

      if (mag >= 11 && now - this.lastVibrateTime >= 85) {
        this.lastVibrateTime = now;
        if (navigator.vibrate) {
          navigator.vibrate(Math.round(12 + intensity * 18));
        }
      }

      if (typeof this.onShakeMotion === 'function') {
        this.onShakeMotion({ ax, ay, az, mag, intensity });
      }
    }

    _startSettleWatcher() {
      if (this.settleCheckTimer) clearInterval(this.settleCheckTimer);
      this.settleCheckTimer = setInterval(() => {
        if (!this.isShaking) {
          clearInterval(this.settleCheckTimer);
          this.settleCheckTimer = null;
          return;
        }
        const now = Date.now();
        const idleMs = now - this.lastActiveTime;
        const durationMs = this.lastActiveTime - this.shakeStartTime;

        // Wait until user genuinely stops shaking (~460ms of stillness)
        if (idleMs >= 460) {
          this._resetState();
          if (durationMs >= 220) {
            this.cooldownUntil = now + 1500;
            if (typeof this.onShakeCommit === 'function') {
              this.onShakeCommit();
            }
          } else {
            // Too brief (accidental bump) -> settle without rolling
            if (typeof this.onShakeCancel === 'function') {
              this.onShakeCancel();
            }
          }
        }
      }, 60);
    }
  }

  root.ShakeController = new ShakeDetector();
}(window));
