interface Calculation { fields: string[]; compute: (v: Record<string,number|string>) => string | undefined }
const format=(n:number)=>Number(n.toPrecision(7)).toLocaleString('en-US',{maximumSignificantDigits:7,useGrouping:false});
const numeric=(v:Record<string,number|string>,key:string)=>Number(v[key]);
const calculations: Record<string,Calculation> = {
  MUS01:{fields:['bpm'],compute(v){const rate=numeric(v,'bpm');if(rate>0)return 'At '+format(rate)+' named beats per minute, one beat takes 60 ÷ '+format(rate)+' = '+format(60/rate)+' seconds. Identify the note value that receives the beat.';}},
  GYM11:{fields:['mass_kg','reaction_n'],compute(v){const m=numeric(v,'mass_kg'),r=numeric(v,'reaction_n');if(m>0&&r>=0)return 'Using 9.8 m/s² and an upward-positive axis, the vertical net force is '+format(r-9.8*m)+' N. The vertical acceleration is '+format((r-9.8*m)/m)+' m/s². Instantaneous velocity remains undetermined.';}},
  NUM10:{fields:['base','sensitivity','false_positive'],compute(v){const b=numeric(v,'base'),s=numeric(v,'sensitivity'),f=numeric(v,'false_positive');if([b,s,f].every(x=>x>=0&&x<=1)){const positive=b*s+(1-b)*f;if(!positive)return 'The supplied rates predict no positive signals, so the conditional fraction among positives is undefined.';return 'Expected true positives per observation are '+format(b*s)+' and all positives per observation are '+format(positive)+'. The fraction of signals from the target is '+format(100*b*s/positive)+'%.';}}},
  PLN12:{fields:['angle_deg'],compute(v){const a=numeric(v,'angle_deg');if(Number.isFinite(a))return 'The ordered reflections give a rotation of '+format(2*a)+'° about the intersection, measured in the orientation of the supplied angle. Reversing their order gives '+format(-2*a)+'°.';}},
  SOL12:{fields:['faces','boundary_edges'],compute(v){const f=numeric(v,'faces'),b=numeric(v,'boundary_edges'),e=(3*f+b)/2;if(!Number.isSafeInteger(f)||f<1||!Number.isSafeInteger(b)||b<0||b>3*f)return;if(!Number.isInteger(e))return 'These counts would require '+format(e)+' edges. A fractional edge is inconsistent with the stated triangular surface model.';return 'The faces contribute '+format(3*f)+' incidences. Counting boundary edges once and interior edges twice gives E = (3F + B)/2 = '+format(e)+' edges. The counts alone do not determine shape.';}},
  AST12:{fields:['rest_nm','observed_nm'],compute(v){const base=numeric(v,'rest_nm'),measured=numeric(v,'observed_nm');if(base<=0||measured<=0)return;const shift=(measured-base)/base;if(Math.abs(shift)>.01)return 'The fractional wavelength shift is '+format(shift)+'. This reading tool uses a low-speed approximation only for absolute shifts up to 0.01. Use a relativistic model for a velocity estimate here.';return 'The fractional wavelength shift is '+format(shift)+'. Using c ≈ 300000 km/s, the radial velocity is approximately '+format(300000*shift)+' km/s with recession positive. Identification and wavelength calibration must hold.';}},
  HAR11:{fields:['rate_hz','samples'],compute(v){const rate=numeric(v,'rate_hz'),n=numeric(v,'samples');if(rate>0&&Number.isSafeInteger(n)&&n>0)return 'The acquired duration is '+format(n/rate)+' s. Unpadded Fourier bin spacing is '+format(rate/n)+' Hz. This figure alone cannot establish two resolved peaks.';}},
  LAN11:{fields:['final_sound'],compute(v){const category=String(v.final_sound).toLowerCase();const suffix:Record<string,string>={sibilant:'an extra syllable ending in /z/',voiced_nonsibilant:'/z/',voiceless_nonsibilant:'/s/'};if(suffix[category])return 'For a regular English plural after a '+category.replaceAll('_',' ')+' final sound, predict '+suffix[category]+'. Check an actual spoken response for the word and variety in question.';}},
  DIA12:{fields:['hours','weight_a','weight_b'],compute(v){const h=numeric(v,'hours'),a=numeric(v,'weight_a'),b=numeric(v,'weight_b');if(h>=0&&a>=0&&b>=0&&a+b>0)return 'Under the stated proportional rule the two groups receive '+format(h*a/(a+b))+' and '+format(h*b/(a+b))+' hours respectively. The arithmetic implements the weights. A public justification for those weights remains a separate judgment.';}}
};
export function applyRule(id:string,args:string,previous:Record<string,number|string>={}) {
  const rule=calculations[id];
  if(!rule)return {reply:'Executable examples in this edition use '+Object.keys(calculations).join(', ')+'.',values:{}};
  const values={...previous};
  const pieces=args.trim().split(/[\s,]+/).filter(Boolean);
  for(const piece of pieces){
    const pair=/^([a-z_]+)=([-+.\w]+)$/i.exec(piece);
    if(!pair||!rule.fields.includes(pair[1].toLowerCase()))return {reply:'Use '+id+' with these named inputs: '+rule.fields.join(', ')+'.',values:previous};
    const key=pair[1].toLowerCase(),value=pair[2];
    if(key!=='final_sound'&&(!/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(value)||!Number.isFinite(Number(value))))return {reply:'Give a finite number for '+key+'.',values:previous};
    values[key]=key==='final_sound'?value:Number(value);
  }
  const missing=rule.fields.filter(key=>values[key]===undefined);
  if(missing.length)return {reply:'Supply '+missing.join(' and ')+' for '+id+'.',values};
  const reply=rule.compute(values);
  return {reply:reply??'The input values are outside the domain of '+id+'. Expected fields: '+rule.fields.join(', ')+'.',values:reply?values:previous};
}

// Only bind a natural correction when its quantity and explicit unit identify one active input.
const quantities: Record<string,[RegExp,RegExp]> = {
  rest_nm: [/^(?:rest|reference)(?: wavelength)?$/, /^nm$/],
  observed_nm: [/^(?:observation|observed wavelength|measured wavelength)$/, /^nm$/],
  mass_kg: [/^mass$/, /^kg$/], reaction_n: [/^(?:reaction|reaction force)$/, /^n$/],
  bpm: [/^(?:tempo|beat rate)$/, /^bpm$/], angle_deg: [/^(?:angle|mirror angle)$/, /^(?:°|deg|degrees?)$/],
  rate_hz: [/^(?:sampling rate|sample rate)$/, /^hz$/], samples: [/^(?:record length|sample count)$/, /^samples?$/],
  hours: [/^(?:available time|total time|duration)$/, /^(?:h|hours?)$/],
};
export function correctedQuantity(id:string, value:string, unit:string, name:string):string|undefined {
  const field=calculations[id]?.fields.find(key=>quantities[key]?.[0].test(name) && quantities[key][1].test(unit));
  return field ? field+'='+value : undefined;
}
