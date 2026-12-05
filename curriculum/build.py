from pathlib import Path
import csv, hashlib, json, sqlite3, shutil, re
from collections import Counter, defaultdict
from graph import install_inquiries, audit_branches, organize_subjects

ROOT=Path(__file__).resolve().parent
INPUT=ROOT/'source'
OUT=ROOT/'release'
OUT.mkdir(exist_ok=True)
VERSION='1.2.0'
FIELDS={'MUS':'Music and poetry','GYM':'Gymnastic and movement','NUM':'Arithmetic and mathematical reasoning','PLN':'Plane geometry','SOL':'Solid geometry','AST':'Astronomy and historical astrology','HAR':'Harmonics','LAN':'Language and rhetoric','DIA':'Dialectic and civic judgment'}

def rows(path, columns):
    values=[]
    for i,line in enumerate((INPUT/path).read_text().splitlines(),1):
        if not line.strip(): continue
        row=line.split('|')
        assert len(row)==columns and all(x.strip() for x in row),(path,i)
        values.append(row)
    return values

def write(name,obj):
    (OUT/name).write_text(json.dumps(obj,ensure_ascii=False,indent=2)+'\n')

def jsonl(name,items):
    (OUT/name).write_text(''.join(json.dumps(item,ensure_ascii=False,separators=(',',':'))+'\n' for item in items))

def digest(b):return hashlib.sha256(b).hexdigest()

source_rows=rows('sources.tsv',5)+rows('depth-sources.tsv',5)+rows('expanded-sources.tsv',5)
sources={i:{'id':i,'title':t,'publisher':p,'locator':l,'url':u} for i,t,p,l,u in source_rows}
assert len(sources)==len(source_rows), 'duplicate source ID'
records={};edges=[];pairs=set();adj=defaultdict(set);case_ids=[];lessons=[]
for file in ('arts.tsv','number-space.tsv','sky-sound.tsv','language-dialectic.tsv','formation.tsv','deep-lessons.tsv','deep-space.tsv','deep-interpretation.tsv','expanded-lessons.tsv'):
    for i,t,q,rule,example,boundary,src,related,tags in rows(file,9):
        assert i not in records and i[:3] in FIELDS
        records[i]={'id':i,'type':'lesson','disciplines':[i[:3]],'title':t,'question':q,'explanation':rule,'worked_example':example,'boundary':boundary,'source_ids':src.split(),'keywords':tags}
        lessons.append(i)

def connect(a,b,k,why,kind='concept',evidence=''):
    assert a in records and b in records and a!=b,(a,b)
    key=tuple(sorted([a,b]));assert key not in pairs, key
    pairs.add(key);adj[a].add(b);adj[b].add(a)
    edges.append({'from':a,'to':b,'relation':k,'rationale':why,'edge_set':kind,'evidence_record':evidence or a})

for a,b,k,w in rows('relations.tsv',4)+rows('depth-transfers.tsv',4)+rows('expanded-relations.tsv',4):connect(a,b,k,w)
subjects,subject_rows,subject_lessons=organize_subjects(json.loads((INPUT/'subjects.json').read_text()),FIELDS,lessons)
branches={}
for key,field,name,question,sequence,first,second in rows('branches.tsv',7):
    nodes=sequence.split()
    assert len(nodes)==3 and len(set(nodes))==3 and all(n in records and n.startswith(field) for n in nodes)
    branches[key]={'id':key,'discipline':field,'name':name,'question':question,'sequence':nodes}
    for a,b,why in zip(nodes,nodes[1:],[first,second]):connect(a,b,'develops_into',why)
application_notes={}
for line in ((INPUT/'application-reasons.tsv').read_text()+'\n'+(INPUT/'deep-application.tsv').read_text()).strip().splitlines():
    if not line.strip():continue
    i,*notes=line.split('|'); application_notes[i]=dict(n.split(':',1) for n in notes)
for i,domains,t,scenario,reason,change,decision,boundary,concepts,tags in rows('inquiries.tsv',10)+rows('deep-inquiries.tsv',10):
    ds=domains.split(); cs=concepts.split(); assert i not in records and set(ds)<=set(FIELDS) and set(cs)<=set(lessons)
    # Include every discipline from the explicitly cited concepts in the case catalogue.
    ds=list(dict.fromkeys(ds+[c[:3] for c in cs])); src=list(dict.fromkeys(s for c in cs for s in records[c]['source_ids']))
    records[i]={'id':i,'type':'inquiry','disciplines':ds,'title':t,'situation':scenario,'reasoning':reason,'changed_observation':change,'revised_judgment':decision,'boundary':boundary,'source_ids':src,'concept_ids':cs,'keywords':tags};case_ids.append(i)
    assert set(application_notes[i])==set(cs),i
    for c in cs:connect(i,c,'applies_concept',application_notes[i][c],'application',i)

bridges={}
for line in (INPUT/'case-bridges.tsv').read_text().splitlines():
    i,*notes=line.split('|')
    bridges[i]=[(*note.split(':',1)[0].split(),note.split(':',1)[1]) for note in notes]
inquiry_audits=install_inquiries(records,edges,case_ids,bridges,connect)
paths_by_field=audit_branches(branches,records,case_ids,edges)
for i,r in records.items():
    assert set(r['source_ids'])<=sources.keys() and r['source_ids']
    r['related_ids']=sorted(adj[i]); r['version']=VERSION
    p=[r[k] for k in ('question','explanation','worked_example','situation','reasoning','changed_observation','revised_judgment','boundary') if k in r]
    r['text']='\n\n'.join(p);r['content_sha256']=digest(json.dumps({k:v for k,v in r.items() if k!='version'},sort_keys=True,ensure_ascii=False).encode())

entries=[records[i] for i in sorted(lessons)+sorted(case_ids)]
for p in sources.values():assert p['url'].startswith('https://')
assert set(sources)=={s for r in entries for s in r['source_ids']}, 'unused source'

def components(nodes,links):
    neighbors={n:set() for n in nodes}
    for e in links:neighbors[e['from']].add(e['to']);neighbors[e['to']].add(e['from'])
    unseen=set(nodes); sizes=[]
    while unseen:
        work=[unseen.pop()];size=0
        while work:
            n=work.pop();size+=1; new=neighbors[n]&unseen;unseen-=new;work.extend(new)
        sizes.append(size)
    return {'nodes':len(nodes),'unique_pairs':len(links),'connected_components':len(sizes),'component_sizes':sorted(sizes,reverse=True),'isolates':sorted(n for n,ns in neighbors.items() if not ns),'minimum_degree':min(map(len,neighbors.values())),'average_degree':round(2*len(links)/len(nodes),3)}

c_edges=[e for e in edges if e['edge_set']=='concept'];core=components(lessons,c_edges);full=components(records,edges)
assert core['connected_components']==1 and core['unique_pairs']>core['nodes'] and full['connected_components']==1 and full['unique_pairs']>full['nodes']
field_pairs=Counter(tuple(sorted([e['from'][:3],e['to'][:3]])) for e in c_edges if e['from'][:3]!=e['to'][:3]);cross=sum(field_pairs.values())
report={'version':VERSION,'lessons':len(lessons),'inquiries':len(case_ids),'sources':len(sources),'concept_graph':core,'whole_graph':full,'cross_discipline_concept_pairs':cross,'discipline_pair_counts':{'–'.join(k):v for k,v in sorted(field_pairs.items())},'per_discipline_lessons':dict(sorted(Counter(i[:3] for i in lessons).items())),'relation_types':dict(sorted(Counter(e['relation'] for e in edges).items())),'counting_rule':'Distinct unordered node pairs, with one stated relationship per pair. Sources, hyperlinks, query fixtures, self-links and reverse duplicates are excluded. Inquiries are counted only in the whole graph.'}
report['study_branches']=len(branches)
report['branches_by_discipline']=paths_by_field
report['inquiry_graphs']=inquiry_audits
report['inquiries_passing_local_rule']=sum(v['explained_links_used']>v['nodes'] for v in inquiry_audits.values())
report['subject_catalog']={
    'subfields':sum(map(len,subjects.values())),
    'subject_groups':len(subject_rows)-sum(map(len,subjects.values())),
    'lesson_topics':len(subject_lessons),
    'groups_per_discipline':dict(Counter(row[2] for row in subject_rows)),
}
write('branches.json',branches)
write('subjects.json',subjects)
probes=[{'id':i,'query':q,'relevant_ids':a.split(),'answer':answer,'qualification':c} for i,q,a,answer,c in rows('probes.tsv',5)+rows('deep-probes.tsv',5)]; assert all(set(p['relevant_ids'])<=set(records) for p in probes)
jsonl('records.jsonl',entries);jsonl('relationships.jsonl',edges);jsonl('evaluation.jsonl',probes);write('sources.json',sources);write('disciplines.json',FIELDS);write('coverage.json',report)

# One normal BlogPost per passage, compatible with both search and citation-aware continuation.
posts=[]
for r in entries:
    body=r['text']+'\n\n'+' · '.join('['+sources[s]['title']+']('+sources[s]['url']+')' for s in r['source_ids'])
    posts.append({'id':'curriculum-'+r['id'].lower(),'slug':'curriculum-'+r['id'].lower(),'title':r['title'],'date':'2026-12-04','category':'Distillation','summary':r.get('question',r.get('situation')),'body':body,'revision':r['content_sha256'],'externalRef':{'label':sources[r['source_ids'][0]]['title'],'url':sources[r['source_ids'][0]]['url']}})
write('retrieval-posts.json',posts)
path=OUT/'curriculum.sqlite3'
if path.exists():path.unlink()
con=sqlite3.connect(path);con.executescript('''PRAGMA foreign_keys=ON;
CREATE TABLE records(id TEXT PRIMARY KEY,kind TEXT NOT NULL,title TEXT NOT NULL,body TEXT NOT NULL,keywords TEXT NOT NULL,record_json TEXT NOT NULL);
CREATE TABLE sources(id TEXT PRIMARY KEY,title TEXT NOT NULL,publisher TEXT NOT NULL,locator TEXT NOT NULL,url TEXT NOT NULL);
CREATE TABLE record_sources(record_id TEXT REFERENCES records,source_id TEXT REFERENCES sources,PRIMARY KEY(record_id,source_id));
CREATE TABLE disciplines(id TEXT PRIMARY KEY,name TEXT NOT NULL);
CREATE TABLE record_disciplines(record_id TEXT REFERENCES records,discipline_id TEXT REFERENCES disciplines,PRIMARY KEY(record_id,discipline_id));
CREATE TABLE relationships(from_id TEXT REFERENCES records,to_id TEXT REFERENCES records,relation TEXT NOT NULL,rationale TEXT NOT NULL,edge_set TEXT NOT NULL,evidence_id TEXT REFERENCES records,PRIMARY KEY(from_id,to_id));
CREATE INDEX relations_in ON relationships(to_id);
CREATE TABLE study_branches(id TEXT PRIMARY KEY,name TEXT NOT NULL,discipline TEXT REFERENCES disciplines,question TEXT NOT NULL);
CREATE TABLE branch_stages(branch_id TEXT REFERENCES study_branches,stage INTEGER,record_id TEXT REFERENCES records,PRIMARY KEY(branch_id,stage));
CREATE TABLE subjects(id TEXT PRIMARY KEY,parent_id TEXT REFERENCES subjects,discipline_id TEXT NOT NULL REFERENCES disciplines,title TEXT NOT NULL);
CREATE TABLE subject_lessons(subject_id TEXT NOT NULL REFERENCES subjects,lesson_id TEXT NOT NULL UNIQUE REFERENCES records,PRIMARY KEY(subject_id,lesson_id));
CREATE TABLE inquiry_bridges(inquiry_id TEXT REFERENCES records,from_id TEXT REFERENCES records,to_id TEXT REFERENCES records,rationale TEXT NOT NULL,PRIMARY KEY(inquiry_id,from_id,to_id));
CREATE VIRTUAL TABLE corpus_fts USING fts5(id UNINDEXED,title,keywords,body,tokenize='unicode61 remove_diacritics 2');''')
con.executemany('INSERT INTO disciplines VALUES (?,?)',FIELDS.items());con.executemany('INSERT INTO sources VALUES (?,?,?,?,?)',[(s['id'],s['title'],s['publisher'],s['locator'],s['url']) for s in sources.values()]);
for r in entries:
    con.execute('INSERT INTO records VALUES (?,?,?,?,?,?)',(r['id'],r['type'],r['title'],r['text'],r['keywords'],json.dumps(r,ensure_ascii=False)));con.execute('INSERT INTO corpus_fts VALUES (?,?,?,?)',(r['id'],r['title'],r['keywords'],r['text']));con.executemany('INSERT INTO record_sources VALUES (?,?)',[(r['id'],s) for s in r['source_ids']]);con.executemany('INSERT INTO record_disciplines VALUES (?,?)',[(r['id'],s) for s in r['disciplines']]);
con.executemany('INSERT INTO subjects VALUES (?,?,?,?)',subject_rows)
con.executemany('INSERT INTO subject_lessons VALUES (?,?)',subject_lessons)
for b in branches.values():
    con.execute('INSERT INTO study_branches VALUES (?,?,?,?)',(b['id'],b['name'],b['discipline'],b['question']))
    con.executemany('INSERT INTO branch_stages VALUES (?,?,?)',[(b['id'],j,k) for j,k in enumerate(b['sequence'],1)])
for case in case_ids:
    con.executemany('INSERT INTO inquiry_bridges VALUES (?,?,?,?)',[(case,b['from'],b['to'],b['rationale']) for b in records[case]['case_bridges']])
con.executemany('INSERT INTO relationships VALUES (?,?,?,?,?,?)',[(e['from'],e['to'],e['relation'],e['rationale'],e['edge_set'],e['evidence_record']) for e in edges]);con.commit();assert con.execute('PRAGMA integrity_check').fetchone()==('ok',) and not con.execute('PRAGMA foreign_key_check').fetchall();con.close()
if (INPUT/'the-education-of-a-swarm.md').exists():shutil.copyfile(INPUT/'the-education-of-a-swarm.md',OUT/'the-education-of-a-swarm.md')
print(json.dumps(report,indent=2))
