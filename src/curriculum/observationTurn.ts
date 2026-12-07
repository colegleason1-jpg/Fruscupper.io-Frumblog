import type {DialogueTurn} from '../theta0/conversation';
import {completeObservation, readObservation, type Cell, type Observation, type FieldPrediction} from '../theta0/observation';

function score(p: FieldPrediction, observed: Cell) {
  if (typeof p.value==='number' && typeof observed==='number') {
    return {column:p.column,predicted:p.value,observed,absoluteError:Math.abs(p.value-observed)};
  }
  const probabilities = Object.entries(p.probabilities ?? {});
  const brier = probabilities.reduce((sum,[key,v]) => sum + (v-Number(key===observed))**2,0) +
    Number(!probabilities.some(([key])=>key===observed));
  return {column:p.column,predicted:p.value,observed,correct:p.value===observed,brier};
}
export type OutcomeScore = ReturnType<typeof score>;

export function observationTurn(command: string, text: string | undefined, earlier: DialogueTurn | undefined,
  previous: Observation | undefined, taxonomy: string, name?: string): DialogueTurn {
  const base = {taxonomyUsed:taxonomy,actions:[],sources:[],matches:[],corrections:[]};
  const clarify = (reply:string): DialogueTurn => ({label:'Table completion',name,alternatives:[],trace:[],
    response:{...base,intent:'clarify',reply}});
  if (!text) return clarify('Use Complete row followed by JSON, for example: {"columns":["x","y"],"history":[{"id":"a","values":[1,2]},{"id":"b","values":[2,4]},{"id":"c","values":[3,6]},{"id":"d","values":[4,8]},{"id":"e","values":[5,10]}],"row":[6,null]}. Use Fit row for adaptive geometry. After prediction, use Observe row {"id":"f","values":[6,12]} to score the outcome.');
  try {
    const payload = JSON.parse(text);
    if (command==='observe row') {
      if (!previous) return clarify('Complete a partial row first so I can compare its predictions with the outcome.');
      const known = previous.history.find(r=>r.id===payload?.id);
      const history = known ? previous.history.map(r=>r===known ? payload : r) : [...previous.history,payload];
      const table = readObservation({...previous,history});
      if (known && known.values.some((v,i)=>v!==payload.values[i]))
        return clarify('Resolve conflicting observations for source '+known.id+'.');
      if (previous.row.some((v,i) => v!==null && v!==payload.values[i]))
        return clarify('The outcome differs from the visible coordinates of the earlier query. Supply its matching observation.');
      const predictions = earlier?.response.completion?.predictions;
      if (!predictions) {
        if (earlier?.focus?.kind==='observation' && earlier.focus.outcomeId===payload.id) return {...earlier,name};
        return clarify('Complete the next partial row before recording another outcome.');
      }
      const outcome = predictions.map(p=>score(p,payload.values[table.columns.indexOf(p.column)]));
      const trace = outcome.map(p => p.column+': predicted '+p.predicted+', observed '+p.observed+
        (p.absoluteError===undefined ? ', Brier loss '+p.brier : ', absolute error '+p.absoluteError));
      return {name,label:'Observed outcome',focus:{kind:'observation',table,outcomeId:payload.id},alternatives:[],trace,
        response:{...base,intent:'math',outcome,reply:trace.join('\n')+'\n'+
          (known ? 'This source was already in history. ' : '')+'History now contains '+table.history.length+' distinct rows.'}};
    }
    if (Array.isArray(payload) && !previous) return clarify('Supply complete table history before using a row alone.');
    const table = readObservation(Array.isArray(payload) ? {...previous,row:payload} : payload);
    const completion = completeObservation(table,{adaptive:command==='fit row'});
    const reply = completion.predictions.map(p => p.column+' = '+p.value).join('\n');
    return {name,label:'Completed row',focus:{kind:'observation',table},alternatives:[],
      response:{...base,intent:'math',reply,completion},
      trace:['Evidence readers: '+completion.population.workers+' worker calls, '+completion.population.managers+
        ' manager calls, '+completion.population.peak+' peak active, '+completion.population.retired+
        ' retired children, '+completion.population.remaining+' root remaining.', ...completion.predictions.map(p => p.column+' used '+p.geometry+' ('+p.fittedScalars+' fitted scalars) with '+completion.historyRows+' historical rows. Evidence: '+
        ((p.geometry==='linear' || p.geometry==='discriminant') ? 'all history rows' : p.evidence.join(', ')))]};
  } catch (error) {
    return clarify(error instanceof SyntaxError ? 'Supply valid JSON after the row command.' :
      error instanceof Error ? error.message : 'The row could not be completed.');
  }
}
