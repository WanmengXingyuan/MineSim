import { productionProgress, type State, type Stope } from './engine';

export type BlastKind = 'heading' | 'slot' | 'production';
export type BlastObservation = { kind: BlastKind; stopeId: string; panel: number };

export function currentObservation(stope: Stope): BlastObservation {
  const kind = stope.stage === 'planned' ? 'heading' : ['raisePending','raiseReview','prepared'].includes(stope.stage) ? 'slot' : 'production';
  return { kind, stopeId: stope.id, panel: productionProgress(stope).panel };
}

// Called only for a clock advance or a committed action, never for imports, lesson changes or seeks.
export function committedBlast(before: State, after: State): BlastObservation | null {
  for (const old of before.stopes) {
    const job = old.job?.kind;
    if (job !== 'prepare' && job !== 'cut' && old.stage !== 'drilled') continue;
    const stope = after.stopes.find(s => s.id === old.id)!;
    const previous = productionProgress(old);
    const next = productionProgress(stope);
    if (job === 'prepare' && next.headingOpening > previous.headingOpening) {
      return { kind: 'heading', stopeId: old.id, panel: 1 };
    }
    if (job === 'cut' && next.slotOpening > previous.slotOpening) {
      return { kind: 'slot', stopeId: old.id, panel: 1 };
    }
    if (old.stage === 'drilled' && next.released > previous.released) {
      return { kind: 'production', stopeId: old.id, panel: previous.panel };
    }
  }
  return null;
}
