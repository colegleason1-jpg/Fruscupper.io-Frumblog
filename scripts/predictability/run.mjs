import { execFileSync } from 'node:child_process';
import { readFile, mkdir, copyFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { resolve,join } from 'node:path';
import { fileURLToPath } from 'node:url';
const [mode,handoffDir,workDir]=process.argv.slice(2);
if (!['refit','replay'].includes(mode)||!handoffDir||!workDir) throw Error('Usage: npm run backtest:predictability -- refit|replay <handoff-repo> <work-directory>');
const repo=fileURLToPath(new URL('../../',import.meta.url));
const handoff=resolve(handoffDir), work=resolve(workDir), data=join(work,'datasets'),fits=join(work,'fits'),out=join(work,'results');
const corpus=join(handoff,'curriculum/v1.1'), checkpoint=join(handoff,'curriculum/predictability-v1');
const env={...process.env,OPENBLAS_NUM_THREADS:'1',PYTHONDONTWRITEBYTECODE:'1'};
await Promise.all([data,join(fits,'first-sweep'),join(fits,'second-sweep'),out].map(dir=>mkdir(dir,{recursive:true})));
const scripts='scripts/predictability/';
const python=(name,...args)=>execFileSync(process.env.PYTHON??'python3',[scripts+name,...args],{cwd:repo,env,stdio:'inherit'});
const node=(name,...args)=>execFileSync(process.execPath,['--import','tsx',scripts+name,...args],{cwd:repo,env,stdio:'inherit'});
await copyFile(join(checkpoint,'dispatches.json'),join(data,'dispatches.json'));
await copyFile(join(checkpoint,'first-sweep.json'),join(fits,'first-sweep/fitted.json'));
python('check_bytes.py');
python('prepare.py','validation',data);
const lock=JSON.parse(await readFile(join(checkpoint,'fit-lock.json'),'utf8'));
const cached=await readFile(join(fits,'fitted.json')).catch(error=>{if(error.code==='ENOENT')return null;throw error;});
if(mode==='refit' || !cached || createHash('sha256').update(cached).digest('hex')!==lock.fitted_sha256) {
  node('retrieve.mjs','validation',corpus,data);
  await mkdir(join(fits,'second-sweep/first-sweep'),{recursive:true});
  await copyFile(join(checkpoint,'first-sweep.json'),join(fits,'second-sweep/first-sweep/fitted.json'));
  python('prior_grid.py',join(checkpoint,'second-grid.json'),corpus,data,join(fits,'second-sweep'));
  python('score_text.py','fit',corpus,data,fits);
  python('lock.py',fits,data);
  if(!(await readFile(join(fits,'fit-lock.json'))).equals(await readFile(join(checkpoint,'fit-lock.json'))))throw Error('Refit did not reproduce the published lock');
}else{
  await copyFile(join(checkpoint,'fit-lock.json'),join(fits,'fit-lock.json'));
}
python('prepare.py','test',data);
node('retrieve.mjs','test',corpus,data);
python('score_text.py','test',corpus,data,fits);
node('cooperation.mjs','test',corpus,out,join(fits,'fit-lock.json'));
python('decision_report.py','test',out);
node('model-resources.mjs',join(out,'risk-resources.json'));
