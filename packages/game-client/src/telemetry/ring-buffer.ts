/**
 * Sabit kapasiteli kayan pencere: canlı telemetri grafikleri için son N
 * örnek. Ayırma yapmaz; `toArrays` grafik için sıralı kopya döndürür.
 */
export class TelemetryRing {
  readonly capacity: number;
  readonly channels: number;
  private readonly t: Float64Array;
  private readonly data: Float64Array;
  private head = 0;
  private count = 0;

  constructor(capacity: number, channels: number) {
    if (!(capacity >= 2) || !(channels >= 1)) throw new Error('TelemetryRing: kapasite ≥ 2, kanal ≥ 1 olmalı');
    this.capacity = capacity;
    this.channels = channels;
    this.t = new Float64Array(capacity);
    this.data = new Float64Array(capacity * channels);
  }

  get length(): number {
    return this.count;
  }

  clear(): void {
    this.head = 0;
    this.count = 0;
  }

  push(time: number, values: ArrayLike<number>): void {
    if (values.length !== this.channels) throw new Error(`TelemetryRing: ${this.channels} kanal beklenirken ${values.length}`);
    this.t[this.head] = time;
    for (let c = 0; c < this.channels; c++) this.data[this.head * this.channels + c] = values[c]!;
    this.head = (this.head + 1) % this.capacity;
    if (this.count < this.capacity) this.count++;
  }

  /** En eskiden en yeniye: zamanlar ve kanal başına değerler. */
  toArrays(): { t: number[]; ch: number[][] } {
    const t: number[] = [];
    const ch: number[][] = Array.from({ length: this.channels }, () => []);
    const start = (this.head - this.count + this.capacity) % this.capacity;
    for (let k = 0; k < this.count; k++) {
      const i = (start + k) % this.capacity;
      t.push(this.t[i]!);
      for (let c = 0; c < this.channels; c++) ch[c]!.push(this.data[i * this.channels + c]!);
    }
    return { t, ch };
  }
}
