// A stop is cooperative. In-flight HTTP writes finish and persist their receipt
// before this run settles. Only new work and undelivered layouts are stopped.
export class ExportStopped extends Error {
  constructor(readonly reason: 'user' | 'source') {
    super('Export stopped');
  }
}
export class ExportRun {
  private readonly page = figma.currentPage;
  private readonly sleepers = new Set<() => void>();
  private stopped: 'user' | 'source' | undefined;
  private delivering = false;
  requests = 0;
  constructor(
    readonly id: number | undefined,
    private readonly source: SceneNode,
  ) {}

  stop(id: number) {
    if (this.delivering || this.id !== id || !Number.isSafeInteger(id) || id < 1) return;
    this.stopped = 'user';
    for (const done of Array.from(this.sleepers)) done();
  }
  check() {
    if (this.delivering) return;
    if (!this.stopped && (this.page !== figma.currentPage || this.source.removed)) this.stopped = 'source';
    if (this.stopped) throw new ExportStopped(this.stopped);
  }
  beginDelivery() {
    this.check();
    this.delivering = true;
  }
  async pause(ms: number) {
    this.check();
    await new Promise<void>((resolve) => {
      const done = () => {
        this.sleepers.delete(done);
        clearTimeout(timer);
        resolve();
      };
      const timer = setTimeout(done, ms);
      this.sleepers.add(done);
    });
    this.check();
  }
}
