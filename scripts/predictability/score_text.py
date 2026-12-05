import argparse
import hashlib
import json
import math
import os
import resource
import time
from itertools import product
from pathlib import Path
import numpy as np

from byte_model import Counts, distributions, events, record_bytes, MAX_ORDER

ORDERS = range(1, MAX_ORDER+1)
STRENGTHS = (0.25,0.5,1.,2.,4.,8.,16.,32.,64.,128.,256.,512.)
MIXES = (0.,0.015625,0.03125,0.0625,0.125,0.1875,0.25,0.375,0.5,0.625,0.75,0.875,1.)
SOURCES = ("curriculum","curriculum_and_dispatches")
TEMPERATURES = (0.02,0.04,0.08,0.16,0.32,0.64,1.28)
FROZEN = "916448fff56522d5d68854dccea454bf02fd7576bb08603b038ce8ddfdba14cf"
PROBES = "edfcbb77a81f6fe00901a5bb3f2cb6ef2ba49ed9aaf574c8e60e377c8f31f215"
def digest(p): return hashlib.sha256(p.read_bytes()).hexdigest()
def read(p): return json.loads(p.read_text())
def write(p,value): p.write_text(json.dumps(value,sort_keys=True,indent=2,allow_nan=False)+"\n")
def metrics(nll,count): return {"events":count,"nats":float(nll),"bits_per_event":float(nll/count/math.log(2)),"perplexity":math.exp(nll/count)}
def key(params): return (params["source"],params["order"],params["strength"],params["mix"])
def config(t): return dict(zip(("source","order","strength","mix"),t))
def nll(p): return -float(np.log(p).sum(dtype=np.float64))
def score_record(scores,temperature,gold):
    z=np.array(scores,dtype=np.float64)/temperature
    logz=float(np.logaddexp.reduce(z-z.max())+z.max())
    return logz-z[gold]

def record_fit(questions,routes):
    output={}
    for arm in ("fuzzy","study"):
        rows=[]
        for temp in TEMPERATURES:
            loss=sum(score_record(routes["prompts"][q["id"]][arm],temp,routes["alphabet"].index(q["relevant_ids"][0])) for q in questions)
            rows.append({"temperature":temp,**metrics(loss,len(questions))})
        output[arm]={"temperature":min(rows,key=lambda v:(v["nats"],v["temperature"]))["temperature"],"grid":rows}
    return output

def record_final(questions,routes,fit):
    output={}
    target_ids=routes["alphabet"]
    for arm in ("fuzzy","study","uniform"):
        temperature=1 if arm=="uniform" else fit[arm]["temperature"]
        for label,t in [("calibrated",temperature),("unscaled",1)] if arm!="uniform" else [("control",1)]:
            rows=[]
            for q in questions:
                values=routes["prompts"][q["id"]].get(arm,[0]*len(target_ids))
                index=target_ids.index(q["relevant_ids"][0])
                raw=score_record(values,t,index); winner=target_ids[int(np.argmax(values))]
                rows.append({"id":q["id"],"target":target_ids[index],"winner":winner,"loss":float(raw),"bytes":1,
                             "canonical_hit":winner==target_ids[index],"accepted_hit":winner in q["relevant_ids"]})
            output[arm+"_"+label]={**metrics(sum(r["loss"] for r in rows),len(rows)),"temperature":t,"rows":rows,
                                   "top1_canonical":sum(r["canonical_hit"] for r in rows),"top1_any":sum(r["accepted_hit"] for r in rows)}
    return output

def interval(rows,baseline):
    assert [r["id"] for r in rows]==[r["id"] for r in baseline]
    rng=np.random.default_rng(20261205)
    idx=rng.integers(0,len(rows),(2000,len(rows)))
    delta=np.array([r["loss"]-b["loss"] for r,b in zip(rows,baseline)])
    units=np.array([r["bytes"] for r in rows])
    values=delta[idx].sum(axis=1)/units[idx].sum(axis=1)/math.log(2)
    return {"delta_bits_per_event":float(delta.sum()/units.sum()/math.log(2)),
            "paired_95_percentile_interval":[float(v) for v in np.quantile(values,[.025,.975])]}

def train(corpus,dispatches):
    docs={i:record_bytes(row) for i,row in corpus["records"].items()}
    published=["\n\n".join(p[k] for k in ("title","summary","body") if p[k]).encode() for p in dispatches["posts"]]
    core=list(docs.values()); counts={SOURCES[0]:Counts.train(core), SOURCES[1]:Counts.train(core+published)}
    return docs,counts,{"curriculum_training_bytes":sum(map(len,core)),"additional_dispatch_training_bytes":sum(map(len,published))}

def text_results(items,routes,docs,counts,configs,per_item, route_name="ids"):
    totals={c:0. for c in configs}
    detail={c:[] for c in configs} if per_item else None
    number=0
    for item in items:
        expected=item['target'].encode('utf8'); number+=len(expected)
        sample=events(expected,(item['prompt']+'\n').encode())
        neighbors=routes["prompts"][item["id"]][route_name]
        local=Counts.train([docs[i] for i in neighbors]).components(sample) if neighbors and any(c[3] for c in configs) else None
        global_parts={s:counts[s].components(sample) for s in {c[0] for c in configs}}
        # Scores for all configurations on this document use the same features and target bytes.
        by_strength=sorted({c[2] for c in configs})
        for strength in by_strength:
            local_p=distributions(local,strength) if local is not None else None
            for source,parts in global_parts.items():
                global_p=distributions(parts,strength)
                for c in configs:
                    s,order,k,mix=c
                    if s!=source or k!=strength:continue
                    p=global_p[order]
                    if mix and local_p is not None:p=(1-mix)*p+mix*local_p[order]
                    loss=nll(p);totals[c]+=loss
                    if per_item: detail[c].append({"id":item["id"],"bytes":len(expected),"loss":loss})
    return {c:{**metrics(v,number),**({"rows":detail[c]} if per_item else {})} for c,v in totals.items()}

def winner(rows):
    return min(rows,key=lambda row:(row["nats"],row["order"],row["mix"],SOURCES.index(row["source"]),row["strength"]))

def run(mode,corpus_dir,data_dir,out):
    corpus_file=corpus_dir/'corpus.json'; probes_file=corpus_dir/'evaluation.jsonl'
    assert digest(corpus_file)==FROZEN and digest(probes_file)==PROBES
    out.mkdir(exist_ok=True,parents=True)
    split='validation' if mode=='fit' else 'test'
    routes_file=data_dir/('routes-'+split+'.json');wiki_file=data_dir/('wiki-'+split+'.json')
    routes=read(routes_file);wiki=read(wiki_file);corpus=read(corpus_file);dispatches=read(data_dir/'dispatches.json')
    questions=[json.loads(l) for i,l in enumerate(probes_file.read_text().splitlines()) if i%2==(0 if mode=='fit' else 1)]
    cases=[{'id':q['id'],'prompt':q['query'],'target':q['answer']+'\n'+q['qualification']} for q in questions]
    sets={'curriculum':cases,'wikitext':wiki}
    docs,counts,training=train(corpus,dispatches)
    shared={"corpus_sha256":FROZEN,"probes_sha256":PROBES,"dispatches_sha256":digest(data_dir/'dispatches.json'),
            "dispatches_revision":dispatches['revision'],"training":training,"pipeline":"theta-predictability-v1",
            "data_sha256":digest(wiki_file),"routes_sha256":digest(routes_file)}
    if mode=='fit':
        grid=list(product(SOURCES,ORDERS,STRENGTHS,MIXES))
        result={**shared,"record":record_fit(questions,routes),"text":{}}
        for name,items in sets.items():
            scores=text_results(items,routes,docs,counts,grid,False)
            rows=[{**config(c),**row} for c,row in scores.items()]
            result['text'][name]={'grid':rows,'configurations':len(rows),'selected':{},'next_best_nats_gap':0.}
            selected=result['text'][name]['selected']
            groups={'assisted':rows,'standalone':[r for r in rows if r['mix']==0],
                    'without_dispatches':[r for r in rows if r['source']==SOURCES[0]],
                    'with_dispatches':[r for r in rows if r['source']==SOURCES[1]]}
            for label,group in groups.items():selected[label]=config(key(winner(group)))
            losses=sorted(r['nats'] for r in rows);result['text'][name]['next_best_nats_gap']=losses[1]-losses[0]
        first=read(out/'first-sweep'/'fitted.json')
        for name in sets:
            current={key(row):row['nats'] for row in result['text'][name]['grid']}
            errors=[abs(current[key(row)]-row['nats']) for row in first['text'][name]['grid']]
            if max(errors)>1.e-6:raise ValueError('First grid changed on '+name+': '+str(max(errors)))
            result['text'][name]['first_sweep_max_nats_difference']=max(errors)
        if (out/'second-sweep'/'fitted.json').exists():
            second=read(out/'second-sweep'/'fitted.json')
            for name in sets:
                current={key(row):row['nats'] for row in result['text'][name]['grid']}
                difference=max(abs(current[key(row)]-row['nats']) for row in second['text'][name]['grid'])
                if difference>1.e-6:raise ValueError('Changed second-sweep result')
                result['text'][name]['second_sweep_max_nats_difference']=difference
        write(out/'fitted.json',result)
        return
    locked=read(out/'fit-lock.json')
    if locked['fitted_sha256']!=digest(out/'fitted.json') or locked['source_sha256']['score_text.py']!=digest(Path(__file__)):
        raise ValueError('Test replay requires the frozen fit and evaluator')
    fit=read(out/'fitted.json')
    assert fit['dispatches_sha256']==shared['dispatches_sha256'] and fit['corpus_sha256']==FROZEN
    result={**shared,"fit_sha256":digest(out/'fitted.json'),"record":record_final(questions,routes,fit['record']),"text":{}}
    result['record_paired']=interval(result['record']['study_calibrated']['rows'],result['record']['fuzzy_calibrated']['rows'])
    for name,items in sets.items():
        chosen=fit['text'][name]['selected']; cfg={n:key(c) for n,c in chosen.items()}
        s,k,b,_=cfg['assisted'];cfg['same_settings_without_retrieval']=(s,k,b,0.)
        cfg['unigram']=(s,0,1.,0.)
        first=read(out/'first-sweep'/'fitted.json')
        cfg['first_sweep_assisted']=key(first['text'][name]['selected']['assisted'])
        scores=text_results(items,routes,docs,counts,list(dict.fromkeys(cfg.values())),True)
        report={n:{**config(c),**scores[c],"learned_count_storage":counts[c[0]].footprint(c[1])} for n,c in cfg.items()}
        c=cfg['assisted']
        team=text_results(items,routes,docs,counts,[c],True,route_name='team_ids')[c]
        report['eight_resident_retrieval']={**config(c),**team,'learned_count_storage':counts[c[0]].footprint(c[1])}
        total=sum(len(v['target'].encode()) for v in items)
        report['uniform']={**metrics(total*math.log(256),total),"alphabet":256}
        for primary,baseline in [('assisted','standalone'),('assisted','same_settings_without_retrieval'),('with_dispatches','without_dispatches'),('eight_resident_retrieval','assisted')]:
            report[primary+'_vs_'+baseline]=interval(report[primary]['rows'],report[baseline]['rows'])
        result['text'][name]=report
    write(out/'text-and-retrieval.json',result)

if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('mode',choices=['fit','test'])
    for arg in ['corpus','data','out']:p.add_argument(arg,type=Path)
    args=p.parse_args(); w=time.perf_counter(); cpu=time.process_time()
    run(args.mode,args.corpus,args.data,args.out)
    write(args.out/('resource-'+args.mode+'.json'),{"wall_seconds":time.perf_counter()-w,"cpu_seconds":time.process_time()-cpu,
          "peak_rss_kib":resource.getrusage(resource.RUSAGE_SELF).ru_maxrss,"numpy":np.__version__,"threads_env":os.getenv("OPENBLAS_NUM_THREADS")})
    print(args.mode,'finished')
