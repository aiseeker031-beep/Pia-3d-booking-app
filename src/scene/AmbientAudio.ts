/**
 * Procedural Web Audio API aircraft cruise ambience (GE90 turbine hum + soft cabin ventilation).
 * Muted by default and requires zero external audio files.
 */
export class AmbientAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private running = false;

  setEnabled(enabled: boolean): void {
    if (enabled) {
      this.start();
    } else {
      this.stop();
    }
  }

  private start(): void {
    if (typeof window === 'undefined') return;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;

    if (!this.ctx) {
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 0.0001;
      this.masterGain.connect(this.ctx.destination);

      // Brown/pink noise buffer for soft cabin airflow & engine rush
      const bufferSize = this.ctx.sampleRate * 3;
      const noiseBuffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
      const data = noiseBuffer.getChannelData(0);
      let lastOut = 0;
      for (let i = 0; i < bufferSize; i++) {
        const white = Math.random() * 2 - 1;
        data[i] = (lastOut + 0.02 * white) / 1.02;
        lastOut = data[i];
        data[i] *= 2.4;
      }

      const noise = this.ctx.createBufferSource();
      noise.buffer = noiseBuffer;
      noise.loop = true;

      const lowpass = this.ctx.createBiquadFilter();
      lowpass.type = 'lowpass';
      lowpass.frequency.value = 340;

      const noiseGain = this.ctx.createGain();
      noiseGain.gain.value = 0.24;

      noise.connect(lowpass);
      lowpass.connect(noiseGain);
      noiseGain.connect(this.masterGain);
      noise.start();

      // Deep GE90 low-frequency turbine drone
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = 72;
      const oscGain = this.ctx.createGain();
      oscGain.gain.value = 0.045;
      osc.connect(oscGain);
      oscGain.connect(this.masterGain);
      osc.start();
    }

    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    if (this.masterGain && this.ctx) {
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.linearRampToValueAtTime(0.18, now + 0.8);
    }
    this.running = true;
  }

  private stop(): void {
    if (!this.running || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    this.masterGain.gain.cancelScheduledValues(now);
    this.masterGain.gain.linearRampToValueAtTime(0.0001, now + 0.5);
    this.running = false;
  }

  dispose(): void {
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
      this.masterGain = null;
    }
  }
}
