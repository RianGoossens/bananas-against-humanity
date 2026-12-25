import { PHRASES } from "../shared/phrases.ts";

interface Clip { buffer: AudioBuffer; start: number; length: number; gain: number }

/** Plays recorded clips back to back, so "Welkom," + "Tom!" sounds like one sentence. */
export class Announcer {
  private clips = new Map<string, Promise<Clip | null>>();
  private queue: Promise<unknown> = Promise.resolve();
  private epoch = 0;
  private freeAt = 0;
  private playing: { source: AudioBufferSourceNode; start: number; end: number }[] = [];

  constructor(private ctx: AudioContext, private effects: GainNode) {
    this.preload(Object.keys(PHRASES).map((k) => `/voice/phrase/${k}`));
  }

  preload(urls: (string | null)[]) {
    for (const url of urls) if (url) void this.load(url);
  }

  private load(url: string) {
    let clip = this.clips.get(url);
    if (!clip) {
      clip = this.fetchClip(url).catch(() => {
        this.clips.delete(url);
        return null;
      });
      this.clips.set(url, clip);
    }
    return clip;
  }

  private async fetchClip(url: string): Promise<Clip | null> {
    const res = await fetch(url);
    if (!res.ok) throw new Error(url);
    const buffer = await this.ctx.decodeAudioData(await res.arrayBuffer());
    const data = buffer.getChannelData(0);
    // Cut the silence around the words and bring every clip to the same loudness.
    const peak = data.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
    if (!peak) return null;
    const loud = (v: number) => Math.abs(v) > peak * 0.02;
    const first = data.findIndex(loud);
    const last = data.findLastIndex(loud);
    const pad = buffer.sampleRate * 0.03;
    const from = Math.max(0, first - pad), to = Math.min(data.length, last + pad);
    let sum = 0;
    for (let i = first; i <= last; i++) sum += data[i]! ** 2;
    const rms = Math.sqrt(sum / (last - first + 1));
    return { buffer, start: from / buffer.sampleRate, length: (to - from) / buffer.sampleRate, gain: Math.min(0.2 / rms, 1.4 / peak) };
  }

  /** Waits for a clip that is still being made, without holding up the queue. Used once, so it is not kept. */
  async ready(url: string) {
    const clip = await this.load(url);
    return !!clip;
  }
  forget(url: string) { this.clips.delete(url); }

  /** Queues a sentence. `delay` is the earliest start in seconds from now. Gives its start and length, or null when it is not played. */
  say(urls: (string | null)[], delay = 0): Promise<{ wait: number; length: number } | null> {
    if (urls.some((u) => !u)) return Promise.resolve(null);
    const epoch = this.epoch;
    const earliest = this.ctx.currentTime + delay;
    const loading = Promise.all(urls.map((u) => this.load(u!)));
    const said = this.queue.then(async () => {
      const clips = await loading;
      if (epoch !== this.epoch || clips.some((c) => !c)) return null;
      let t = Math.max(earliest, this.freeAt, this.ctx.currentTime + 0.02);
      const begin = t;
      for (const clip of clips as Clip[]) {
        const source = this.ctx.createBufferSource();
        const gain = this.ctx.createGain();
        source.buffer = clip.buffer;
        gain.gain.value = clip.gain;
        source.connect(gain).connect(this.ctx.destination);
        source.start(t, clip.start, clip.length);
        this.playing.push({ source, start: t, end: t + clip.length });
        t += clip.length + 0.06;
      }
      this.freeAt = t + 0.25;
      // Effects step back while the announcer talks.
      this.effects.gain.setTargetAtTime(0.18, begin, 0.05);
      this.effects.gain.setTargetAtTime(0.5, t, 0.2);
      return { wait: begin - this.ctx.currentTime, length: t - begin };
    });
    this.queue = said;
    return said;
  }

  /** Forgets sentences that have not started. With `all`, also stops the current one. */
  drop(all = false) {
    this.epoch++;
    const now = this.ctx.currentTime;
    this.playing = this.playing.filter((p) => p.end > now);
    // A sentence that already started may finish: its clips follow each other closely.
    let end = now;
    for (const p of this.playing) {
      if (!all && p.start <= end + 0.1) end = Math.max(end, p.end);
      else p.source.stop();
    }
    this.playing = this.playing.filter((p) => !all && p.end <= end);
    this.freeAt = end;
    this.effects.gain.cancelScheduledValues(now);
    this.effects.gain.setTargetAtTime(0.5, end, 0.1);
  }
}
