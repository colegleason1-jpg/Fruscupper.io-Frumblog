"""Score the frozen true class after prediction. Bootstrap whole paired episodes."""
import argparse,json,math
from collections import Counter
from pathlib import Path
import numpy as np

def summary(rows, names):
    report={}; arrays={}
    targets=np.array([r["truth"] for r in rows])
    for name in names:
        a=np.array([r[name] for r in rows])
        probs=a[:,[1,3]]
        if not np.all((probs>0)&(probs<=1)):raise ValueError("Invalid probability")
        loss=-np.log(probs)
        correct=a[:,[0,2]]==targets[:,None]
        report[name]={"initial_ppl":math.exp(loss[:,0].mean()),"final_ppl":math.exp(loss[:,1].mean()),
                      "initial_bpd":float(loss[:,0].mean()/math.log(2)),"final_bpd":float(loss[:,1].mean()/math.log(2)),
                      "initial_correct":int(correct[:,0].sum()),"final_correct":int(correct[:,1].sum()),
                      "revisions":int((a[:,0]!=a[:,2]).sum()),"corrected":int((~correct[:,0]&correct[:,1]).sum()),
                      "regressed":int((correct[:,0]&~correct[:,1]).sum())}
        arrays[name]=loss/math.log(2)
    random=np.random.default_rng(20261205); indices=random.integers(0,len(rows),(2000,len(rows)))
    paired={}
    def comparison(name,d):
        paired[name]={"delta_bits":float(d.mean()),"paired_95_percentile_interval":[float(v) for v in np.quantile(d[indices].mean(1),[.025,.975])]}
    for width in (8,40,100):
        for control in ('serial','isolated_'+str(width)):
            comparison('shared_'+str(width)+'_vs_'+control,arrays['shared_'+str(width)][:,1]-arrays[control][:,1])
    comparison('serial_final_vs_initial',arrays['serial'][:,1]-arrays['serial'][:,0])
    return {"episodes":len(rows),"true_class_counts":dict(Counter(int(i) for i in targets)),"arms":report,"paired":paired}

if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('split',choices=['development','test']);p.add_argument('out',type=Path);args=p.parse_args()
    rows=[json.loads(line) for line in (args.out/('decision-'+args.split+'.jsonl')).read_text().splitlines()]
    arms=[k for k in rows[0] if k not in ('family','id','truth')]
    result=summary(rows,arms)
    result['families']={f:summary([r for r in rows if r['family']==f],arms) for f in dict.fromkeys(r['family'] for r in rows)}
    (args.out/('decision-summary-'+args.split+'.json')).write_text(json.dumps(result,indent=2,sort_keys=True)+'\n')
