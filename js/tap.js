/* Runs beside the page, so no sound is lost while the page is busy: hands on the microphone's sound in small blocks. */
class Tap extends AudioWorkletProcessor {
  constructor() { super(); this.b = new Float32Array(4096); this.n = 0; }
  process(input) {
    const c = input[0][0]; if (!c) return true;
    this.b.set(c, this.n); this.n += c.length;
    if (this.n >= 4096) { this.port.postMessage({ b: this.b, t: currentTime + c.length / sampleRate }, [this.b.buffer]); this.b = new Float32Array(4096); this.n = 0; }
    return true;
  }
}
registerProcessor('tap', Tap);
