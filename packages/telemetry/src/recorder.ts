/**
 * Telemetri kaydedici (MASTER_PROMPT §12).
 *
 * Kanallar fizik adımından BAĞIMSIZ sabit bir kayıt frekansında örneklenir:
 * her fizik adımından sonra `step(dt)` çağrılır; birikmiş zaman kayıt
 * periyodunu geçtikçe örnek alınır. Böylece 240, 480 veya 960 Hz fizikte
 * aynı zaman tabanı elde edilir ve koşular karşılaştırılabilir.
 *
 * Örnek, kayıt anını içeren fizik adımının SONUNDAKİ durumdan alınır
 * (sıfırıncı derece tutma). Zaman hatası en çok bir fizik adımıdır; bu,
 * kayıt zamanı sütununda gerçek adım sonu zamanı tutularak saklanmaz,
 * sabit ızgara zamanı yazılır (dt ≪ kayıt periyodu varsayımı).
 */

export interface Channel<S> {
  readonly name: string;
  /** SI birim etiketi (yalnızca belgeleme ve CSV başlığı). */
  readonly unit: string;
  readonly sample: (source: S) => number;
}

export interface ChannelStats {
  readonly min: number;
  readonly max: number;
  readonly mean: number;
  readonly last: number;
}

export class TelemetryRecorder<S> {
  readonly rate: number;
  readonly channels: readonly Channel<S>[];
  private readonly source: S;
  private data: Float64Array[];
  private times: Float64Array;
  private n = 0;
  private clock = 0;
  private nextSample = 0;

  constructor(source: S, channels: readonly Channel<S>[], rate: number) {
    if (!(rate > 0)) throw new Error('TelemetryRecorder: kayıt frekansı kesin pozitif olmalı');
    const names = new Set<string>();
    for (const c of channels) {
      if (names.has(c.name)) throw new Error(`TelemetryRecorder: kanal adı tekrarlanıyor: ${c.name}`);
      names.add(c.name);
    }
    this.source = source;
    this.channels = channels;
    this.rate = rate;
    this.data = channels.map(() => new Float64Array(1024));
    this.times = new Float64Array(1024);
  }

  get length(): number { return this.n; }
  get time(): number { return this.clock; }

  /** Fizik adımından sonra çağrılır. İlk çağrıdan önce t = 0 örneği için `sampleNow()` kullanılabilir. */
  step(dt: number): void {
    this.clock += dt;
    while (this.clock >= this.nextSample - 1e-12) {
      this.push(this.nextSample);
      this.nextSample = this.n / this.rate;
    }
  }

  /** Şu anki durumu t = clock zamanına (ızgara dışı) ekler; kayıt başlangıcı için. */
  sampleNow(): void {
    if (this.n === 0 && this.clock === 0) { this.push(0); this.nextSample = 1 / this.rate; }
  }

  private push(t: number): void {
    if (this.n === this.times.length) {
      const grow = (a: Float64Array): Float64Array => { const b = new Float64Array(a.length * 2); b.set(a); return b; };
      this.times = grow(this.times);
      this.data = this.data.map(grow);
    }
    this.times[this.n] = t;
    for (let i = 0; i < this.channels.length; i++) {
      const v = this.channels[i]!.sample(this.source);
      this.data[i]![this.n] = v;
    }
    this.n++;
  }

  /** Kanalın kayıtlı değerleri (kopya değil, görünüm). */
  channel(name: string): Float64Array {
    const i = this.channels.findIndex((c) => c.name === name);
    if (i < 0) throw new Error(`TelemetryRecorder: kanal yok: ${name}`);
    return this.data[i]!.subarray(0, this.n);
  }

  timeColumn(): Float64Array { return this.times.subarray(0, this.n); }

  stats(name: string): ChannelStats {
    const c = this.channel(name);
    if (c.length === 0) throw new Error('TelemetryRecorder: kayıt boş');
    let min = Infinity, max = -Infinity, sum = 0;
    for (const v of c) { if (v < min) min = v; if (v > max) max = v; sum += v; }
    return { min, max, mean: sum / c.length, last: c[c.length - 1]! };
  }

  /** Kanalın ilk kez `threshold` değerine ulaştığı (yukarı geçiş) zaman, doğrusal ara değerle; yoksa null. */
  firstCrossing(name: string, threshold: number): number | null {
    const c = this.channel(name), t = this.timeColumn();
    for (let i = 1; i < c.length; i++) {
      if (c[i - 1]! < threshold && c[i]! >= threshold) {
        const f = (threshold - c[i - 1]!) / (c[i]! - c[i - 1]!);
        return t[i - 1]! + f * (t[i]! - t[i - 1]!);
      }
    }
    return null;
  }

  /** CSV: başlık "t [s],ad [birim],…", ondalık ayırıcı nokta. */
  toCSV(precision = 6): string {
    const head = ['t [s]', ...this.channels.map((c) => `${c.name} [${c.unit}]`)].join(',');
    const rows: string[] = [head];
    for (let r = 0; r < this.n; r++) {
      const row = [this.times[r]!.toFixed(precision)];
      for (const d of this.data) row.push(Number(d[r]!.toPrecision(precision)).toString());
      rows.push(row.join(','));
    }
    return rows.join('\n');
  }
}
