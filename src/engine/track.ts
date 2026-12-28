// A long recording (music, a song on the radio) played by the audio graph.
//
// Not by an <audio> element, though it would stream instead of being held decoded in memory: on macOS, each time
// Chrome starts one, the whole display misses frames for some four seconds, on an empty page and in the windows of
// other programs too. The music starts again every minute or so, and each time the game stuttered.

/** A position is not reported before the sound of it has left the speakers. */
const delayOf = (ctx: AudioContext): number => ctx.outputLatency || 0;

/** One playing of a recording: it is held, resumed and faded, and ends once. */
export class Track {
  ended = false;
  /** It could not be fetched or decoded: it will never sound. */
  failed = false;
  private loading: Promise<void> | null = null;
  private readonly request = new AbortController();
  private bytes: Promise<ArrayBuffer | null> | null = null;
  private ctx: AudioContext | null = null;
  private output: GainNode | null = null;
  private source: AudioBufferSourceNode | null = null;
  private volume = 0;
  private wanted = false;
  private stopped = false;
  /** Seconds into the recording at which the current source took over, and when that was. */
  private from = 0;
  private since = 0;

  constructor(readonly url: string, private buffer: AudioBuffer | null = null) {
    if (!buffer) this.bytes = this.download();
  }

  /** Decodes ahead of time, so that `play` sounds at once. */
  load(ctx: AudioContext): Promise<void> {
    return this.loading ??= this.decode(ctx);
  }

  /** Sounds as soon as it can, from where it was held. */
  play(ctx: AudioContext, out: AudioNode): void {
    if (this.wanted || this.stopped || this.ended || this.failed) return;
    this.wanted = true;
    this.ctx = ctx;
    if (!this.output) {
      this.output = ctx.createGain();
      this.output.gain.value = this.volume;
      this.output.connect(out);
    }
    if (this.buffer) this.begin();
    else void this.load(ctx).then(() => this.begin());
  }

  pause(): void {
    if (!this.wanted) return;
    if (this.source && this.ctx) this.from = Math.min(this.duration, this.from + this.ctx.currentTime - this.since);
    this.wanted = false;
    this.silence();
  }

  /** For good: what it held is let go. */
  stop(): void {
    this.wanted = false;
    this.stopped = true;
    this.request.abort();
    this.silence();
    this.output?.disconnect();
    this.output = null;
    this.buffer = null;
  }

  /** The same recording from its beginning, without decoding it again. */
  again(): Track {
    return new Track(this.url, this.buffer);
  }

  /** Whether it can be heard now; it is not while it is still being decoded. */
  get sounding(): boolean {
    return this.source !== null;
  }

  /** Seconds into the recording, as heard. */
  get time(): number {
    if (this.ended) return this.duration;
    if (!this.source || !this.ctx) return this.from;
    return Math.min(this.duration, this.from + Math.max(0, this.ctx.currentTime - this.since - delayOf(this.ctx)));
  }

  /** Zero until it is decoded. */
  get duration(): number {
    return this.buffer?.duration ?? 0;
  }

  /** `seconds` is the time constant of the glide: a level set in steps would crackle. */
  level(volume: number, seconds = .02): void {
    if (volume === this.volume) return;
    this.volume = volume;
    if (this.output && this.ctx) this.output.gain.setTargetAtTime(volume, this.ctx.currentTime, seconds);
  }

  private begin(): void {
    const { ctx, buffer, output } = this;
    if (!this.wanted || this.source || !ctx || !buffer || !output) return;
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(output);
    // Also said of a source that was stopped: only the one still in place has reached the end.
    source.onended = () => {
      if (this.source !== source) return;
      this.ended = true;
      this.wanted = false;
      this.silence();
    };
    this.source = source;
    this.since = ctx.currentTime;
    source.start(0, this.from);
  }

  private silence(): void {
    const { source } = this;
    this.source = null;
    if (!source) return;
    source.stop();
    source.disconnect();
  }

  private async download(): Promise<ArrayBuffer | null> {
    try {
      const response = await fetch(this.url, { signal: this.request.signal });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return await response.arrayBuffer();
    } catch (error) {
      if (!this.request.signal.aborted) console.warn(`[audio] ${this.url} unavailable`, error);
      this.failed = true;
      return null;
    }
  }

  private async decode(ctx: AudioContext): Promise<void> {
    const bytes = await this.bytes;
    this.bytes = null;
    if (!bytes || this.stopped) return;
    try {
      const buffer = await ctx.decodeAudioData(bytes);
      if (!this.stopped) this.buffer = buffer;
    } catch (error) {
      console.warn(`[audio] could not decode ${this.url}`, error);
      this.failed = true;
    }
  }
}
