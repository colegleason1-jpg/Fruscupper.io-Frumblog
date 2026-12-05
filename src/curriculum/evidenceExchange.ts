/** A versioned observation and its likelihood assumptions. No answer key travels in a packet. */
export interface Observation {
  caseId: string;
  source: string;
  version: number;
  check: string;
  record: string;
  observed: boolean;
  reliability: number;
  expected: readonly boolean[];
}

function contribution(observation: Observation, option: number): number {
  return observation.observed === observation.expected[option]
    ? Math.log(observation.reliability) : Math.log1p(-observation.reliability);
}

function sameObservation(a: Observation, b: Observation): boolean {
  return a.check === b.check && a.record === b.record && a.observed === b.observed
    && a.reliability === b.reliability && a.expected.every((x, i) => x === b.expected[i]);
}

export function normalizedLogs(scores: readonly number[]): number[] {
  if (!scores.length || !scores.every(Number.isFinite)) throw Error('A finite score for each alternative is required');
  const maximum = Math.max(...scores);
  const weights = scores.map(score => Math.exp(score - maximum));
  const total = weights.reduce((sum, value) => sum + value, 0);
  return weights.map(value => value / total);
}

export class EvidenceLedger {
  private readonly current = new Map<string, Observation>();
  constructor(readonly caseId: string, readonly optionCount: number, private readonly citations: ReadonlySet<string>) {
    if (!caseId || !Number.isInteger(optionCount) || optionCount < 2) throw Error('Invalid case or options');
  }

  receive(packet: Observation): void {
    if (packet.caseId !== this.caseId || !packet.source || !packet.check || !this.citations.has(packet.record)) throw Error('Unbound evidence');
    if (!Number.isSafeInteger(packet.version) || packet.version < 1 || packet.expected.length !== this.optionCount
      || !packet.expected.every(value => typeof value === 'boolean') || typeof packet.observed !== 'boolean'
      || !(packet.reliability > 0 && packet.reliability < 1)) throw Error('Invalid likelihood or observation');
    const old = this.current.get(packet.source);
    if (old && old.version > packet.version) return;
    if (old?.version === packet.version) {
      if (!sameObservation(old,packet)) throw Error('Conflicting observation at the same source version');
      return;
    }
    this.current.set(packet.source, Object.freeze({...packet, expected:Object.freeze([...packet.expected])}));
  }

  messages(): Observation[] {
    return [...this.current.values()].sort((a,b) => a.source.localeCompare(b.source,'en'));
  }

  probabilities(): number[] {
    const scores = Array<number>(this.optionCount).fill(0);
    for (const packet of this.messages()) {
      for (let i=0;i<scores.length;i++) scores[i] += contribution(packet,i);
    }
    return normalizedLogs(scores);
  }
}

export function leadingEvidence(before: readonly Observation[], after: readonly Observation[], preferred: number, alternative: number) {
  const previous = new Map(before.map(packet => [packet.source,packet]));
  return after.flatMap(packet => {
    const prior=previous.get(packet.source);
    if (prior?.version===packet.version) return [];
    const oldOdds=prior?contribution(prior,preferred)-contribution(prior,alternative):0;
    const delta=contribution(packet,preferred)-contribution(packet,alternative)-oldOdds;
    return [{source:packet.source,check:packet.check,record:packet.record,before_version:prior?.version??null,
      after_version:packet.version,before_observation:prior?.observed??null,after_observation:packet.observed,
      change_in_log_odds:delta}];
  }).sort((a,b)=>b.change_in_log_odds-a.change_in_log_odds || a.source.localeCompare(b.source,'en'));
}
