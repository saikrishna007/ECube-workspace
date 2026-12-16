/**
 * The demo's clock starts at the moment its answers were recorded and runs on
 * from there, so "today", overdue and due soon match the recorded data on any
 * day the demo is opened.
 */
export function startClockAt(iso: string): void {
  const Real = Date;
  const offset = new Real(iso).getTime() - Real.now();
  class DemoDate extends Real {
    constructor(...args: unknown[]) {
      if (args.length === 0) super(Real.now() + offset);
      else super(...(args as [string | number | Date]));
    }
    static now(): number {
      return Real.now() + offset;
    }
  }
  globalThis.Date = DemoDate as DateConstructor;
}
