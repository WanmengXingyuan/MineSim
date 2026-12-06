import type { Stope } from './engine';

// Fractions of the exhibit clock, independent of physical cure time and pressure.
const preparation = .12;
const placementEnd = 1 - preparation;
const fraction = (value: number) => Math.max(0, Math.min(1, value));

export function migrateLinearFillProgress(percent: number) {
  return (preparation + (placementEnd - preparation) * fraction(percent / 100)) * 100;
}

export function backfillHandoff(st: Stope) {
  const active = st.job?.kind === 'fill';
  const done = st.stage === 'curing' || st.stage === 'review' || st.stage === 'complete';
  const progress = active ? (st.job?.progress ?? 0) / 100 : done ? 1 : 0;
  const closure = fraction(progress / preparation);
  const filled = fraction((progress - preparation) / (placementEnd - preparation));
  const cure = fraction(st.cure / 100);
  const phase = st.stage === 'complete' ? 'accepted' : st.stage === 'review' ? 'review' :
    st.stage === 'curing' ? 'curing' : !active ? 'empty' : progress < preparation ? 'closing' :
    progress < placementEnd ? 'placing' : 'isolated';
  return { phase, closure, filled, cure } as const;
}
