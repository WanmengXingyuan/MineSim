const quantum = .25;

/** Bank fractional simulation time between callbacks. Long foreground frames catch up deterministically. */
export function createPlaybackClock(speed: number, startMs: number) {
  let previous = startMs;
  let carry = 0;
  function collect(now: number) {
    carry += Math.min(1000, Math.max(0, now - previous)) * speed / 1000;
    previous = now;
  }
  return {
    poll(now: number) {
      collect(now);
      const elapsed = Math.floor((carry + 1e-9) / quantum) * quantum;
      carry = Math.max(0, carry - elapsed);
      return elapsed;
    },
    nextDelayMs() { return Math.max(4, Math.ceil((quantum-carry)*1000/speed)); },
    hold(now: number) { collect(now); },
    rebase(now: number) { previous = now; },
  };
}
