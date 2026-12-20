// alarmton mit der web-audio-api, startet erst nach einer nutzergeste des browsers
export class AlarmSound {
  private ctx: AudioContext | null = null;
  private nodes: { osc: OscillatorNode; lfo: OscillatorNode; gain: GainNode } | null = null;

  // muss aus einem klick heraus aufgerufen werden
  unlock(): boolean {
    if (!this.ctx) {
      const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return false;
      this.ctx = new Ctor();
    }
    void this.ctx.resume();
    return this.ctx.state !== 'closed';
  }

  get unlocked(): boolean {
    return this.ctx?.state === 'running';
  }

  start(): void {
    if (!this.ctx || this.nodes) return;
    const osc = this.ctx.createOscillator();
    osc.type = 'square';
    osc.frequency.value = 880;
    const gain = this.ctx.createGain();
    gain.gain.value = 0.06;
    // langsamer takt schaltet die lautstärke zwischen leise und laut
    const lfo = this.ctx.createOscillator();
    lfo.type = 'square';
    lfo.frequency.value = 2;
    const depth = this.ctx.createGain();
    depth.gain.value = 0.06;
    lfo.connect(depth).connect(gain.gain);
    osc.connect(gain).connect(this.ctx.destination);
    osc.start();
    lfo.start();
    this.nodes = { osc, lfo, gain };
  }

  stop(): void {
    if (!this.nodes) return;
    this.nodes.osc.stop();
    this.nodes.lfo.stop();
    this.nodes.gain.disconnect();
    this.nodes = null;
  }
}
