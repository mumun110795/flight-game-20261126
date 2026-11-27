// audio-synth.js — a tiny WebAudio synth: a two-oscillator engine hum whose
// pitch and volume track throttle and airspeed, a bright chime for rings and
// a low thud for touchdowns. Everything is guarded: no audio device, no
// problem — the game simply flies silent.

export class AudioSynth {
  constructor() {
    this.context = null;
    this.engineOsc = null;
    this.engineOsc2 = null;
    this.engineGain = null;
    this.started = false;
  }

  /** Create the context on the first user gesture; never throws. */
  ensureStarted() {
    if (this.started) return;
    this.started = true;
    try {
      const Ctor = window.AudioContext || window.webkitAudioContext;
      if (!Ctor) return;
      this.context = new Ctor();
      this.engineOsc = this.context.createOscillator();
      this.engineOsc2 = this.context.createOscillator();
      this.engineGain = this.context.createGain();
      this.engineOsc.type = 'sawtooth';
      this.engineOsc2.type = 'square';
      this.engineGain.gain.value = 0;
      this.engineOsc.connect(this.engineGain);
      this.engineOsc2.connect(this.engineGain);
      this.engineGain.connect(this.context.destination);
      this.engineOsc.start();
      this.engineOsc2.start();
    } catch (err) {
      this.context = null;
    }
  }

  /** Feed the engine hum each frame from throttle (0..1) and speed (m/s). */
  setEngine(throttle, speed) {
    if (!this.context || !this.engineOsc) return;
    try {
      const now = this.context.currentTime;
      const freq = 52 + throttle * 68 + speed * 0.35;
      this.engineOsc.frequency.setTargetAtTime(freq, now, 0.08);
      this.engineOsc2.frequency.setTargetAtTime(freq * 1.5 + 3, now, 0.08);
      this.engineGain.gain.setTargetAtTime(0.015 + throttle * 0.05, now, 0.1);
    } catch (err) { /* audio is best-effort only */ }
  }

  /** Two-note chime when a ring is threaded. */
  playRingChime() {
    this.playTonePair(880, 1318, 0.16, 'sine', 0.12);
  }

  /** Short success arpeggio when a mission completes. */
  playMissionComplete() {
    this.playTonePair(660, 990, 0.22, 'triangle', 0.14);
  }

  /** Low thud for touchdown or a crash bump. */
  playTouchdownThud(hard = false) {
    if (!this.context) return;
    try {
      const now = this.context.currentTime;
      const osc = this.context.createOscillator();
      const gain = this.context.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(hard ? 70 : 95, now);
      osc.frequency.exponentialRampToValueAtTime(38, now + 0.18);
      gain.gain.setValueAtTime(hard ? 0.30 : 0.18, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
      osc.connect(gain);
      gain.connect(this.context.destination);
      osc.start(now);
      osc.stop(now + 0.25);
    } catch (err) { /* ignore */ }
  }

  playTonePair(first, second, duration, type, volume) {
    if (!this.context) return;
    try {
      const now = this.context.currentTime;
      for (const [offset, freq] of [[0, first], [duration * 0.55, second]]) {
        const osc = this.context.createOscillator();
        const gain = this.context.createGain();
        osc.type = type;
        osc.frequency.value = freq;
        gain.gain.setValueAtTime(volume, now + offset);
        gain.gain.exponentialRampToValueAtTime(0.001, now + offset + duration);
        osc.connect(gain);
        gain.connect(this.context.destination);
        osc.start(now + offset);
        osc.stop(now + offset + duration + 0.02);
      }
    } catch (err) { /* ignore */ }
  }
}
