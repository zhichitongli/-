export async function loadIntroImage(src) {
  const image = new Image();
  image.decoding = 'async';
  image.fetchPriority = 'high';
  await new Promise((resolve, reject) => {
    let settled = false;
    const finish = ok => {
      if (settled) return;
      settled = true;
      image.onload = image.onerror = null;
      if (ok && image.naturalWidth > 0) resolve();
      else reject(new Error(`Unable to load intro image: ${src}`));
    };
    image.onload = () => finish(true);
    image.onerror = () => finish(false);
    image.src = src;
    if (image.complete) finish(image.naturalWidth > 0);
  });
  // Downloaded pictures must also finish decoding before playback is enabled.
  if (image.decode) await image.decode();
  return image;
}

export class IntroPreloader {
  constructor(slides, { load = loadIntroImage, concurrency = 3 } = {}) {
    this.slides = slides;
    this.load = load;
    this.concurrency = Math.max(1, concurrency);
    this.images = new Array(slides.length);
    this.pending = null;
  }
  get loaded() { return this.images.filter(Boolean).length; }
  get ready() { return this.loaded === this.slides.length; }
  report() { this.onProgress?.(this.loaded, this.slides.length); }

  prepare(onProgress) {
    this.onProgress = onProgress;
    this.report();
    if (this.pending) return this.pending;
    if (this.ready) return Promise.resolve(this.images);
    const missing = this.slides.map((slide, index) => ({ slide, index })).filter(({ index }) => !this.images[index]);
    let cursor = 0;
    const failures = [];
    const worker = async () => {
      while (cursor < missing.length) {
        const { slide, index } = missing[cursor++];
        try { this.images[index] = await this.load(slide.src); }
        catch (error) { failures.push(error); }
        this.report();
      }
    };
    this.pending = Promise.all(Array.from({ length: Math.min(this.concurrency, missing.length) }, worker))
      .then(() => {
        if (failures.length) throw new AggregateError(failures, 'Intro preparation incomplete');
        return this.images;
      }).finally(() => { this.pending = null; });
    return this.pending;
  }
}
