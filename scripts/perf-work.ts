// Diagnostic only. Named spans can nest (oncoming inside driver), so never
// sum rows to estimate tick CPU. Keep console I/O outside measured ticks.
export class WorkProfile {
  private spans = new Map<string, {
    start: number; cpu: NodeJS.CpuUsage; calls: number; units: number; ms: number; thread: number;
  }>();
  private totals = new Map<string, { calls: number; units: number; ms: number; thread: number }>();
  private reports: string[] = [];

  trace = (name: string, units?: number) => {
    let span = this.spans.get(name);
    if (units === undefined) {
      if (!span) this.spans.set(name, span = {
        start: 0, cpu: { user: 0, system: 0 }, calls: 0, units: 0, ms: 0, thread: 0,
      });
      span.cpu = process.threadCpuUsage();
      span.start = performance.now();
      return;
    }
    if (!span) throw Error('Missing span ' + name);
    span.ms += performance.now() - span.start;
    const used = process.threadCpuUsage(span.cpu);
    span.thread += (used.user + used.system) / 1000;
    span.units += units;
    span.calls++;
  };

  finish(tick: number, ms: number, entities: number): void {
    if (ms > 33) {
      const rows = [...this.spans].filter(([, s]) => s.calls).map(([key, s]) =>
        key + '=' + [s.calls, s.units, s.ms.toFixed(2), s.thread.toFixed(2)].join('/'));
      this.reports.push(['Work', tick, ms.toFixed(2), entities, ...rows].join(' '));
    }
    for (const [name, s] of this.spans) {
      let total = this.totals.get(name);
      if (!total) this.totals.set(name, total = { calls: 0, units: 0, ms: 0, thread: 0 });
      total.calls += s.calls;
      total.units += s.units;
      total.ms += s.ms;
      total.thread += s.thread;
      s.calls = s.units = s.ms = s.thread = 0;
    }
  }

  print(): void {
    console.log('Work tick wall-ms entities task=calls/units/wall-ms/thread-ms');
    for (const [name, s] of this.totals) {
      console.log('Total work', name, s.calls, s.units, s.ms.toFixed(2), s.thread.toFixed(2));
    }
    for (const report of this.reports) console.log(report);
  }
}
