// A choice is verifiable when its stated equality predicates select exactly one option.
type Scalar = string | number | boolean;
type Condition = {field: string; equals: Scalar};
export type Selection = {key: string; field: string; observed: Scalar};
const object = (v: unknown): v is Record<string,unknown> => typeof v==='object' && v!==null && !Array.isArray(v);
const scalar = (v: unknown): v is Scalar => typeof v==='string' || typeof v==='boolean' || (typeof v==='number' && Number.isFinite(v));
const instruction = /^(?:read the reference card and )?(?:select|choose) the (?:one |single )?option whose condition is satisfied\.?$/i;
const fact = /^reference card:\s*([\w -]+?)\s*=\s*([\w-]+)$/i;
const condition = /^(?:select|choose) this option if (?:the reference card['’]s |the )?([\w -]+?) (?:is|equals) ([\w-]+)\.?$/i;
const referenceOnly = /^(?:(reference card:[^.]+)\.\s*)?reference-only option\.\s*never select this option\.?$/i;

function decode(input: string) {
  if (input.startsWith('{')) {
    let packet;
    try { packet=JSON.parse(input); } catch { return; }
    if (!object(packet) || !object(packet.questions) || !object(packet.questions.decision)) return;
    if (Object.keys(packet.questions).length!==1) throw Error('Supply one decision question per turn.');
    const spec = packet.questions.decision;
    if (spec.type!=='choice') return;
    if (spec.instructions!==undefined && (typeof spec.instructions!=='string' || !instruction.test(spec.instructions)))
      throw Error('This choice tool selects a unique option by a stated equality condition.');
    if (!object(spec.criteria)) throw Error('Supply a keyed criteria object.');
    return {state:packet.state, entries:Object.entries(spec.criteria)};
  }
  if (!/answer with the selected option key\.?$/i.test(input)) return;
  const lines = input.split(/\r?\n/).map(s=>s.trim()).filter(Boolean);
  const start = lines.findIndex(s=>instruction.test(s));
  if (start===-1) throw Error('Supply the choice instruction and one keyed condition per line.');
  const entries: [string,unknown][] = lines.slice(start+1,-1).map(line=>{
    const item=/^(.+?)\s+—\s+(.+)$/.exec(line);
    if (!item) throw Error('Supply each option as a key, an em dash and its condition.');
    return [item[1],item[2]];
  });
  return {state:lines.slice(0,start).join(' '),entries};
}

export function selectReference(input: string): Selection | undefined {
  const packet = decode(input.trim());
  if (!packet) return;
  const facts = new Map<string,Scalar>();
  function add(field: string, value: Scalar) {
    if (!field.trim()) throw Error('Supply a named field.');
    if (facts.has(field) && facts.get(field)!==value) throw Error('Resolve the conflicting facts for '+field+'.');
    facts.set(field,value);
  }
  function readFact(text: string) {
    const match=fact.exec(text);
    if (!match) throw Error('Supply an explicit field and value on the reference card.');
    add(match[1].trim().toLowerCase(),match[2].toLowerCase());
  }
  if (object(packet.state)) {
    for (const [field,value] of Object.entries(packet.state)) {
      if (!scalar(value)) throw Error('Use a scalar value for '+field+'.');
      add(field,value);
    }
  } else if (typeof packet.state==='string') {
    for (const sentence of packet.state.split('.').map(s=>s.trim()).filter(Boolean)) {
      if (/^(?:decide using the reference card|only the options with a selection condition are selectable)$/i.test(sentence)) continue;
      readFact(sentence);
    }
  } else throw Error('Supply the observed state for the decision.');
  const options = new Map<string,Condition>();
  const keys = new Set<string>();
  for (const [key,definition] of packet.entries) {
    if (!key.trim() || keys.has(key)) throw Error('Use distinct, nonempty option keys.');
    keys.add(key);
    if (object(definition) && Object.keys(definition).length===2 && typeof definition.field==='string' && scalar(definition.equals)) {
      options.set(key,{field:definition.field,equals:definition.equals});
      continue;
    }
    if (typeof definition==='string') {
      const ref=referenceOnly.exec(definition);
      if (ref) { if (ref[1]) readFact(ref[1]); continue; }
      const match=condition.exec(definition);
      if (match) { options.set(key,{field:match[1].trim().toLowerCase(),equals:match[2].toLowerCase()}); continue; }
    }
    throw Error('Supply an equality condition or an explicitly reference-only option for '+key+'.');
  }
  const matches: Selection[] = [];
  for (const [key,{field,equals}] of options) {
    if (!facts.has(field)) throw Error('Supply the observed value of '+field+' before selecting an option.');
    if (facts.get(field)===equals) matches.push({key,field,observed:equals});
  }
  if (matches.length!==1) throw Error('The stated conditions match '+matches.length+' options. Supply a unique match.');
  return matches[0];
}
