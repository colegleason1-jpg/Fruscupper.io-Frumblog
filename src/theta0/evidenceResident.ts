// A resident owns one evidence partition for a single query. Only its five best observations return to its parent.
interface Evidence<T> { id: string; distance: number; value: T }
interface ResidentReceipt { workers: number; managers: number; created: number; retired: number; peak: number; remaining: number }
const compareIds = (a: string,b: string) => a<b ? -1 : a>b ? 1 : 0;

class EvidenceResident<T extends {id:string}, V> {
  constructor(private readonly rows: readonly T[],
    private readonly inspect: (row:T)=>Evidence<V>, private readonly leafSize: number) {}

  read(receipt: ResidentReceipt): Evidence<V>[] {
    const best = (items: Evidence<V>[]) => items.sort((a,b)=>a.distance-b.distance || compareIds(a.id,b.id)).slice(0,5);
    if (this.rows.length<=this.leafSize) {
      receipt.workers++;
      return best(this.rows.map(this.inspect));
    }
    receipt.managers++;
    const middle = Math.floor(this.rows.length/2);
    const findings: Evidence<V>[] = [];
    for (const scope of [this.rows.slice(0,middle),this.rows.slice(middle)]) {
      const child = new EvidenceResident(scope,this.inspect,this.leafSize);
      receipt.created++; receipt.remaining++;
      receipt.peak = Math.max(receipt.peak,receipt.remaining);
      try {
        findings.push(...child.read(receipt));
      } finally {
        receipt.remaining--; receipt.retired++;
      }
    }
    return best(findings);
  }
}

export function scanEvidence<T extends {id:string},V>(rows: readonly T[],inspect:(row:T)=>Evidence<V>,leafSize:number) {
  const receipt: ResidentReceipt = {workers:0,managers:0,created:0,retired:0,peak:1,remaining:1};
  const founder = new EvidenceResident(rows,inspect,leafSize);
  return {evidence:founder.read(receipt),receipt};
}
