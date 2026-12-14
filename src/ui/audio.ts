/** Small synthesized cues; no downloaded samples or autoplay audio. */
export class AudioManager {
  enabled = true;
  context: AudioContext | null = null;
  unlock() {
    if (!this.enabled) return;
    try { this.context ??= new AudioContext(); if (this.context.state === 'suspended') void this.context.resume(); } catch { /* Audio is optional on restricted browsers. */ }
  }
  play(kind: 'select' | 'order' | 'build' | 'success' | 'error' | 'attack') {
    if (!this.enabled || !this.context || this.context.state !== 'running') return;
    const ctx = this.context, now = ctx.currentTime;
    const notes = kind === 'success' ? [392, 494, 587] : kind === 'error' ? [180, 140] : kind === 'build' ? [260, 390] : kind === 'attack' ? [170] : kind === 'order' ? [440, 550] : [680];
    notes.forEach((frequency, i) => {
      const oscillator = ctx.createOscillator(), gain = ctx.createGain();
      oscillator.type = kind === 'build' || kind === 'attack' ? 'triangle' : 'sine'; oscillator.frequency.setValueAtTime(frequency, now + i * .08);
      gain.gain.setValueAtTime(0, now + i * .08); gain.gain.linearRampToValueAtTime(.035, now + i * .08 + .012); gain.gain.exponentialRampToValueAtTime(.001, now + i * .08 + .15);
      oscillator.connect(gain); gain.connect(ctx.destination); oscillator.start(now + i * .08); oscillator.stop(now + i * .08 + .16);
    });
  }
}
