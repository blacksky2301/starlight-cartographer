// Starlight Cartographer — sound.
// One job: every sound the game makes, synthesised with WebAudio, no audio
// files and no network. A quiet ambient drone, a thrust rumble tied to the
// engines, and short blips for pickups, survey ticks, discoveries and alarms.
// M mutes everything. The context is created lazily on the first user
// gesture, so loading the page never throws.

export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.thrustGain = null;
    this.thrustNodes = null;
    this.droneGain = null;
    this.muted = false;
    this.lastAlarmAt = 0;
  }

  // Called from the first key/click handler; safe to call repeatedly.
  unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.5;
      this.master.connect(this.ctx.destination);
      this.startDrone();
      this.startThrustLoop();
    } catch {
      this.ctx = null;
    }
  }

  setMuted(muted) {
    this.muted = muted;
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(muted ? 0 : 0.5, this.ctx.currentTime, 0.05);
    }
  }

  // A low two-oscillator drone that sits under everything.
  startDrone() {
    const ctx = this.ctx;
    this.droneGain = ctx.createGain();
    this.droneGain.gain.value = 0.05;
    const low = ctx.createOscillator();
    low.type = 'sine';
    low.frequency.value = 55;
    const fifth = ctx.createOscillator();
    fifth.type = 'sine';
    fifth.frequency.value = 82.5;
    const fifthGain = ctx.createGain();
    fifthGain.gain.value = 0.4;
    low.connect(this.droneGain);
    fifth.connect(fifthGain);
    fifthGain.connect(this.droneGain);
    this.droneGain.connect(this.master);
    low.start();
    fifth.start();
  }

  // A filtered noise loop whose gain follows the throttle.
  startThrustLoop() {
    const ctx = this.ctx;
    const len = ctx.sampleRate;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 320;
    this.thrustGain = ctx.createGain();
    this.thrustGain.gain.value = 0;
    src.connect(filter);
    filter.connect(this.thrustGain);
    this.thrustGain.connect(this.master);
    src.start();
    this.thrustNodes = { src, filter };
  }

  // Called every frame with 0..1 throttle so the rumble follows the ship.
  setThrust(level) {
    if (!this.ctx || !this.thrustGain) return;
    const target = level * 0.16;
    this.thrustGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.08);
    if (this.thrustNodes) {
      this.thrustNodes.filter.frequency.setTargetAtTime(
        240 + level * 420, this.ctx.currentTime, 0.1,
      );
    }
  }

  // One short tone; the building block for every UI sound.
  blip(freq, dur, type, vol, when = 0) {
    if (!this.ctx || !this.master) return;
    const t0 = this.ctx.currentTime + when;
    const osc = this.ctx.createOscillator();
    osc.type = type || 'sine';
    osc.frequency.value = freq;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(vol || 0.18, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g);
    g.connect(this.master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
  }

  pickup() {
    this.blip(660, 0.12, 'sine', 0.22);
    this.blip(990, 0.18, 'sine', 0.2, 0.07);
  }

  surveyTick(progress) {
    this.blip(440 + progress * 440, 0.06, 'triangle', 0.1);
  }

  discovery() {
    this.blip(523, 0.14, 'sine', 0.22);
    this.blip(659, 0.14, 'sine', 0.22, 0.09);
    this.blip(784, 0.26, 'sine', 0.24, 0.18);
  }

  docked() {
    this.blip(392, 0.16, 'triangle', 0.2);
    this.blip(587, 0.3, 'triangle', 0.2, 0.12);
  }

  alarm() {
    const now = performance.now();
    if (now - this.lastAlarmAt < 900) return;
    this.lastAlarmAt = now;
    this.blip(196, 0.22, 'square', 0.08);
  }

  gameOver(win) {
    if (win) {
      this.blip(523, 0.2, 'sine', 0.22);
      this.blip(659, 0.2, 'sine', 0.22, 0.15);
      this.blip(784, 0.4, 'sine', 0.24, 0.3);
    } else {
      this.blip(330, 0.3, 'sawtooth', 0.12);
      this.blip(220, 0.5, 'sawtooth', 0.12, 0.2);
    }
  }
}
