"""Record settings and input/evaluator identities before authorizing final-data reads."""
import hashlib, json, sys
from pathlib import Path

def sha(path):return hashlib.sha256(path.read_bytes()).hexdigest()

def freeze(root, fit_dir, data_dir):
    fit_path=fit_dir/'fitted.json'
    fit=json.loads(fit_path.read_text())
    if any(v['configurations']!=6240 for v in fit['text'].values()):raise ValueError('The complete development grid is required')
    files=['prepare.py','byte_model.py','score_text.py','retrieve.mjs','cooperation.mjs','environments.json','PROTOCOL.md','DEVELOPMENT-EXTENSION.md','FINAL-SEARCH.md']
    runfiles={f:sha(root/f) for f in files}
    for f in ['src/curriculum/evidenceExchange.ts','src/curriculum/study.ts']:
        runfiles[f]=sha(root.parents[1]/f)
    data={'dispatches.json':sha(data_dir/'dispatches.json'),'wiki-validation-identity.json':sha(data_dir/'wiki-validation-identity.json')}
    selected={}
    for env,block in fit['text'].items():
        champion=block['selected']['assisted']
        winner=next(r for r in block['grid'] if all(r[k]==v for k,v in champion.items()))
        selected[env]={'selected':block['selected'],'dev_ppl':winner['perplexity'],'candidates':block['configurations'],
                       'next_best_total_nats_gap':block['next_best_nats_gap'],'old_grids_reproduced':block['first_sweep_max_nats_difference']==0 and block['second_sweep_max_nats_difference']==0}
    lock={'fitted_sha256':sha(fit_path),'source_sha256':runfiles,'snapshot_sha256':data,'selected':selected,
          'record_temperatures':{k:v['temperature'] for k,v in fit['record'].items()},
          'curriculum_sha256':fit['corpus_sha256'],'probes_sha256':fit['probes_sha256']}
    dest=fit_dir/'fit-lock.json'
    result=(json.dumps(lock,sort_keys=True,indent=2)+'\n').encode()
    if dest.exists() and dest.read_bytes()!=result: raise ValueError('Existing fit lock differs; use a new version')
    dest.write_bytes(result);print('Fit lock',sha(dest))
if __name__=='__main__':freeze(Path(__file__).resolve().parent,Path(sys.argv[1]),Path(sys.argv[2]))
