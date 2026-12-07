// Complete masked fields using only the historical rows and the query's visible coordinates.
import {scanEvidence} from './evidenceResident';
export type Cell = string | number;
type Row = { id: string; values: Cell[] };
export type Geometry = 'euclidean' | 'bundles' | 'linear' | 'discriminant' | 'local-linear';
export interface Observation {
  columns: string[];
  history: Row[];
  row: (Cell | null)[];
}
interface Point { id: string; x: number[]; y: Cell }
export interface FieldPrediction {
  column: string;
  value: Cell;
  probabilities?: Record<string, number>;
  geometry: Geometry;
  evidence: string[];
  fittedScalars: number;
  feedbackCases: number;
}

const isName = (s: unknown): s is string => typeof s === 'string' && s.trim().length > 0 && s.length <= 100;
const isNumber = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x) && Math.abs(x) <= 1e12;
const compare = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0;
const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;

export function readObservation(input: unknown): Observation {
  if (!input || typeof input !== 'object') throw Error('Supply columns, history and a partial row.');
  const {columns, history, row} = input as Observation;
  if (!Array.isArray(columns) || columns.length < 2 || columns.length > 16 ||
      !columns.every(isName) || new Set(columns).size !== columns.length)
    throw Error('Supply 2–16 distinct column names.');
  if (!Array.isArray(row) || row.length !== columns.length || !row.some(x => x === null) ||
      !row.some(isNumber) || !row.every(x => x === null || isNumber(x)))
    throw Error('Use numbers for observed coordinates and null for every field to predict.');
  if (!Array.isArray(history) || history.length > 512)
    throw Error('Supply up to 512 complete historical rows with source IDs.');
  const unique = new Map<string, Row>();
  const types: string[] = [];
  for (const r of history) {
    if (!r || !isName(r.id) || !Array.isArray(r.values) || r.values.length !== row.length)
      throw Error('Each history row needs an ID and one value per column.');
    r.values.forEach((v, i) => {
      if (!(isNumber(v) || isName(v)) || (row[i] !== null && !isNumber(v)) ||
          (types[i] && types[i] !== typeof v)) throw Error('Keep one type per column and use finite measurements up to 1e12 in magnitude.');
      types[i] = typeof v;
    });
    const prior = unique.get(r.id);
    if (prior && prior.values.some((v, i) => v !== r.values[i])) throw Error('Resolve conflicting observations for source '+r.id+'.');
    unique.set(r.id, r);
  }
  if (unique.size < 5) throw Error('Supply at least five distinct complete historical rows.');
  return {columns, row, history: [...unique.values()].sort((a,b) => compare(a.id,b.id))};
}

function moments(v: number[]) {
  const center = mean(v);
  const scale = Math.sqrt(mean(v.map(x => (x-center)**2)));
  return {center, scale: scale ? Math.max(1e-12,scale) : 0};
}

// Between-class variance or squared correlation measures each coordinate's historical association with the target.
function relevance(v: number[], y: Cell[]): number {
  const {center, scale} = moments(v);
  if (!scale) return 0;
  if (typeof y[0] === 'number') {
    const target = y as number[], m = moments(target);
    if (!m.scale) return 0;
    return mean(v.map((x,i) => (x-center)/scale * ((target[i]-m.center)/m.scale)))**2;
  }
  const groups = new Map<Cell, number[]>();
  y.forEach((label,i) => {
    const group = groups.get(label) ?? [];
    group.push(v[i]); groups.set(label,group);
  });
  return [...groups.values()].reduce((sum,g) => sum + g.length/v.length * ((mean(g)-center)/scale)**2,0);
}

function coordinates(x: number[], bundles: boolean) {
  if (!bundles) return x;
  const expanded = [...x];
  for (let j=0; j<x.length; j++) for (let k=j+1; k<x.length; k++) expanded.push(x[j]*x[k]);
  return expanded;
}

// Ridge coefficient solve. The standardized Gram matrix has a positive diagonal penalty.
function ridge(x: number[][], y: number[]) {
  const d = x[0].length, average = mean(y);
  const a = Array.from({length:d}, (_,j) => [
    ...Array.from({length:d}, (_,k) => mean(x.map(r => r[j]*r[k])) + (j===k ? 0.05 : 0)),
    mean(x.map((r,i) => r[j]*(y[i]-average)))
  ]);
  eliminate(a);
  return {average, slopes:a.map(r => r[d])};
}

// Reduce the covariance block once, applying the same operations to every target column.
function eliminate(a: number[][]) {
  const d=a.length, width=a[0].length;
  for (let j=0; j<d; j++) {
    const pivot=a[j][j];
    for (let k=j; k<width; k++) a[j][k]/=pivot;
    for (let i=0; i<d; i++) if (i!==j) {
      const factor=a[i][j];
      for (let k=j; k<width; k++) a[i][k]-=factor*a[j][k];
    }
  }
}

function fitDiscriminant(points: Point[], labels: string[]) {
  const d=points[0].x.length;
  const groups=labels.map(label=>points.filter(p=>p.y===label));
  const centers=groups.map(g=>Array.from({length:d},(_,j)=>mean(g.map(p=>p.x[j]))));
  const deviations=groups.flatMap((g,c)=>g.map(p=>p.x.map((v,j)=>v-centers[c][j])));
  const matrix=Array.from({length:d},(_,j)=>[
    ...Array.from({length:d},(_,k)=>mean(deviations.map(x=>x[j]*x[k])) + (j===k ? 0.2 : 0)),
    ...centers.map(v=>v[j])
  ]);
  eliminate(matrix);
  const classes=labels.map((label,c)=>{
    const slopes=matrix.map(r=>r[d+c]);
    const intercept=Math.log(groups[c].length/points.length) -
      0.5*slopes.reduce((sum,w,j)=>sum+w*centers[c][j],0);
    return {label,slopes,intercept};
  });
  return (x:number[])=>{
    const logits=classes.map(c=>c.slopes.reduce((s,w,j)=>s+w*x[j],c.intercept));
    const max=Math.max(...logits), scores=logits.map(z=>Math.exp(z-max));
    const mass=scores.reduce((a,b)=>a+b,0);
    return {value:labels[logits.indexOf(max)],probabilities:Object.fromEntries(labels.map((l,i)=>[l,scores[i]/mass]))};
  };
}

function fit(points: Point[], geometry: Geometry) {
  const d = points[0].x.length;
  const axes = Array.from({length:d}, (_,j) => moments(points.map(p => p.x[j])));
  const project = (x: number[]) => coordinates(x.map((v,j) => axes[j].scale ? (v-axes[j].center)/axes[j].scale : 0), geometry==='bundles');
  const mapped = geometry==='euclidean' ? points : points.map(p => ({...p, x:project(p.x)}));
  const y = points.map(p => p.y);
  const linear = (geometry==='linear' || geometry==='local-linear') ? ridge(mapped.map(p=>p.x),y as number[]) : undefined;
  const labels = typeof y[0]==='string' ? [...new Set(y as string[])].sort(compare) : [];
  const classifier = geometry==='discriminant' ? fitDiscriminant(mapped,labels) : undefined;
  const prior = new Map(labels.map(label => [label,y.filter(v=>v===label).length/y.length]));
  const weights = mapped[0].x.map((_,j) => {
    if (geometry!=='bundles') return 1;
    const axis = mapped.map(p=>p.x[j]);
    const variance = moments(axis).scale**2;
    return variance ? (0.02 + relevance(axis,y)) / variance : 0;
  });
  const fittedScalars = (geometry==='euclidean' ? d : 2*d) + (linear ? 1+d : labels.length + (geometry==='bundles' ? weights.length : 0));
  return (input: number[], leafSize: number) => {
    const q = geometry==='euclidean' ? input : project(input);
    if (classifier) return {...classifier(q),evidence:points.map(p=>p.id),receipt:undefined,
      fittedScalars:2*d+labels.length*(d+1)};
    if (linear && geometry==='linear') return {
      value:linear.slopes.reduce((s,w,j) => s+w*q[j],linear.average), probabilities:undefined,
      evidence:points.map(p=>p.id), receipt:undefined, fittedScalars
    };
    const distance = geometry==='euclidean'
      ? (x:number[]) => x.reduce((sum,v,j) => sum + (axes[j].scale ? ((v-q[j])/axes[j].scale)**2 : 0),0)
      : (x:number[]) => weights.reduce((sum,w,j) => sum + w*(x[j]-q[j])**2,0);
    const {evidence:neighbors,receipt} = scanEvidence(mapped,p => ({
      id:p.id, value:p.y, distance:distance(p.x)
    }),leafSize);
    const evidence = neighbors.map(p=>p.id);
    if (linear) {
      const byId=new Map(mapped.map(p=>[p.id,p.x]));
      const value=mean(neighbors.map(n=>linear.slopes.reduce((sum,w,j)=>sum+w*(q[j]-byId.get(n.id)![j]),Number(n.value))));
      return {value,probabilities:undefined,evidence,receipt,fittedScalars};
    }
    if (!labels.length) return {value:mean(neighbors.map(p=>p.value as number)), probabilities:undefined, evidence, receipt, fittedScalars};
    const probabilities = Object.fromEntries(labels.map(label => [label,
      (neighbors.filter(p=>p.value===label).length + prior.get(label)!)/(neighbors.length+1)]));
    const value = labels.reduce((best,label) => probabilities[label]>probabilities[best] ? label : best);
    return {value, probabilities, evidence, receipt, fittedScalars};
  };
}

export function completeObservation(input: unknown, options: {serial?: boolean; adaptive?: boolean} = {}) {
  const {columns,row,history} = readObservation(input);
  const visible = row.flatMap((v,i) => v === null ? [] : [i]);
  const query = visible.map(i=>row[i] as number);
  const predictions: FieldPrediction[] = [];
  const population = {workers:0,managers:0,created:0,retired:0,peak:1,remaining:1};
  for (const [i,cell] of row.entries()) {
    if (cell!==null) continue;
    const points = history.map(r=>({id:r.id,x:visible.map(j=>r.values[j] as number),y:r.values[i]}));
    const training = points.filter((_,j)=>j%5!==0), feedback = points.filter((_,j)=>j%5===0);
    let geometry: Geometry = 'euclidean';
    if (options.adaptive && training.length>=5) {
      const candidates: Geometry[] = ['euclidean','bundles'];
      if (typeof points[0].y==='number') candidates.push('linear','local-linear');
      else if (new Set(training.map(p=>p.y)).size<=32) candidates.push('discriminant');
      let lowest = Infinity;
      for (const candidate of candidates) {
        const predict = fit(training,candidate);
        let loss = 0;
        for (const p of feedback) {
          const guess = predict(p.x,512);
          if (typeof p.y==='number') loss += ((guess.value as number)-p.y)**2;
          else {
            const scores = Object.entries(guess.probabilities!);
            loss += 1 + scores.reduce((s,[key,v]) => s + v*v - (key===p.y ? 2*v : 0),0);
          }
        }
        if (loss<lowest) { lowest=loss; geometry=candidate; }
      }
    }
    const result = fit(points,geometry)(query,options.serial ? 512 : 32);
    if (result.receipt) {
      for (const key of ['workers','managers','created','retired'] as const) population[key] += result.receipt[key];
      population.peak = Math.max(population.peak,result.receipt.peak);
      population.remaining = result.receipt.remaining;
    }
    predictions.push({column:columns[i], value:result.value, probabilities:result.probabilities, geometry,
      fittedScalars:result.fittedScalars, evidence:result.evidence,
      feedbackCases:!options.adaptive || training.length<5 ? 0 : feedback.length});
  }
  return {predictions, historyRows:history.length, population};
}
