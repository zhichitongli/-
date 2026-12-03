export const INTRO_MINIMUM_VIEW_MS = 3000;

export class IntroPacer {
  constructor(now = () => performance.now()) {
    this.now = now;
    this.reset();
  }

  reset() { this.unlockAt = 0; }
  showPage() { this.unlockAt = this.now() + INTRO_MINIMUM_VIEW_MS; }
  get canAdvance() { return this.now() >= this.unlockAt; }
  get secondsRemaining() { return Math.max(0, Math.ceil((this.unlockAt - this.now()) / 1000)); }
}
