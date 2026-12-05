import { execFileSync } from 'node:child_process';
import { readFile, mkdir, writeFile, copyFile } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';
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
await writeFile(join(fits,'second-sweep/fitted.json'),gunzipSync(await readFile(join(checkpoint,'second-sweep.json.gz'))));
python('check_bytes.py');
python('prepare.py','validation',data);
if(mode==='refit'){
  node('retrieve.mjs','validation',corpus,data);
  python('score_text.py','fit',corpus,data,fits);
  python('lock.py',fits,data);
  if(!(await readFile(join(fits,'fit-lock.json'))).equals(await readFile(join(checkpoint,'fit-lock.json'))))throw Error('Refit did not reproduce the published lock');
}else{
  await writeFile(join(fits,'fitted.json'),gunzipSync(await readFile(join(checkpoint,'fitted.json.gz'))));
  await copyFile(join(checkpoint,'fit-lock.json'),join(fits,'fit-lock.json'));
}
python('prepare.py','test',data);
node('retrieve.mjs','test',corpus,data);
python('score_text.py','test',corpus,data,fits);
node('cooperation.mjs','test',corpus,out,join(fits,'fit-lock.json'));
python('decision_report.py','test',out);
node('model-resources.mjs',join(out,'risk-resources.json'));
