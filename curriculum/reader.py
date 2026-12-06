from pathlib import Path
import json, html
root=Path(__file__).resolve().parent; out=root/'release'
rows=[json.loads(l) for l in (out/'records.jsonl').read_text().splitlines()]; edges=[json.loads(l) for l in (out/'relationships.jsonl').read_text().splitlines()]
sources=json.loads((out/'sources.json').read_text()); fields=json.loads((out/'disciplines.json').read_text()); cov=json.loads((out/'coverage.json').read_text());
branches=json.loads((out/'branches.json').read_text())
subjects=json.loads((out/'subjects.json').read_text())
keys=('question','explanation','worked_example','situation','reasoning','changed_observation','revised_judgment','boundary'); labels=('Question','Principle','Worked example','Situation','Reasoning','Changed observation','Revised judgment','Limit or counterexample'); headings=dict(zip(keys,labels));
compact={r['id']:{k:v for k,v in r.items() if k not in ['related_ids','version','text']} for r in rows};payload={'version':cov['version'],'disciplines':fields,'subjects':subjects,'branches':branches,'records':compact,'relationships':edges,'sources':sources,'coverage':cov};(out/'corpus.json').write_text(json.dumps(payload,ensure_ascii=False,separators=(',',':'))+'\n')
md=['# A common education','', 'The foundational curriculum for THETA‑0, version '+cov['version']+'.','','Each lesson includes a question, an explanation, a worked example and the limit of the inference. The inquiries connect disciplines and then change an observation.','','## Contents','']
for i,v in fields.items():md.append('- '+v+' ('+str(cov['per_discipline_lessons'][i])+')')
md+=['- Cross-disciplinary inquiries ('+str(cov['inquiries'])+')','']
md+=['## Subjects by discipline','']

def subject_lines(groups, depth=0):
    for group in groups:
        yield '  '*depth+'- '+group['title']
        if 'children' in group:
            yield from subject_lines(group['children'], depth+1)
        else:
            for lesson in group['lessons']:
                yield '  '*(depth+1)+'- '+lesson+' · '+compact[lesson]['title']

for field, groups in subjects.items():
    md+=['### '+fields[field],'',*subject_lines(groups),'']
md+=['## Study branches','']
for b in branches.values():
    md+=['**'+b['name']+'** · '+b['question'], '', ' → '.join(b['sequence'])+' · '+str(len(b['inquiry_ids']))+' applicable inquiries','']
for domain in list(fields)+['X']:
    md+=['## '+fields.get(domain,'Cross-disciplinary inquiries'),'']
    for r in rows:
        if (domain=='X' and r['type']=='inquiry') or (r['type']=='lesson' and r['disciplines'][0]==domain):
            md+=['### '+r['id']+' · '+r['title'],'']
            for k in keys:
                if k in r:md+=['**'+headings[k]+'**','',''+r[k],'']
            if r.get('case_bridges'):
                a=cov['inquiry_graphs'][r['id']]
                md+=['**Relationships used in this inquiry** · '+str(a['explained_links_used'])+' distinct links across '+str(a['nodes'])+' nodes','']
                md+=['- '+e['from']+' ↔ '+e['to']+' · '+e['rationale'] for e in r['case_bridges']]+['']
            md+=[' · '.join('['+sources[s]['title']+']('+sources[s]['url']+')' for s in r['source_ids']),'']
(out/'curriculum.md').write_text('\n'.join(md));
html_page='''<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>A common education • THETA‑0 curriculum</title><style>
:root{color-scheme:light;--ink:#1c2823;--paper:#f9f8f1;--tint:#e8eee7;--line:#cbd3c9;--green:#1d553b}*{box-sizing:border-box}body{margin:0;background:var(--paper);color:var(--ink);font:16px/1.55 system-ui,sans-serif}header,main{max-width:1120px;margin:auto;padding:1.3rem clamp(1rem,4vw,3rem)}header{border-bottom:1px solid var(--line)}h1,h2,h3{font-family:Georgia,serif;font-weight:500;line-height:1.15}h1{font-size:clamp(2rem,5vw,3.6rem);margin:.15em 0}header p{margin:.4rem 0}.layout{display:grid;grid-template-columns:minmax(230px,33%) minmax(0,1fr);gap:clamp(1rem,4vw,3rem)}input,select,button{font:inherit}input,select{width:100%;padding:.55rem;border:1px solid #8b998e;border-radius:.25rem;background:white;color:var(--ink);margin:.18rem 0 .5rem}label,.meta,summary{font-size:.87rem;font-weight:600}.results{padding:0;list-style:none;max-height:49vh;overflow:auto;border-top:1px solid var(--line)}.results a,.rel a{color:var(--green);text-decoration:underline;text-underline-offset:.18rem}.results li{border-bottom:1px solid var(--line)}.results a{display:block;padding:.4rem .3rem}.results a[aria-current]{background:var(--tint);font-weight:650}article{min-width:0}h2{font-size:clamp(1.65rem,4vw,2.65rem);margin:.25rem 0 1rem}h3{font-size:1.28rem;margin:1.3rem 0 .2rem}p{margin:.2rem 0 1rem}li{margin:.25rem 0}.meta{color:#47574e}.rel li{margin:.65rem 0}.source{word-break:break-word}a{color:var(--green)}details{margin:1rem 0}summary{cursor:pointer}.skip{position:absolute;left:-9999px}.skip:focus{left:1rem;background:white}.rationale{display:block;font-size:.9rem} @media(max-width:720px){.layout{display:block}header,main{padding:1rem}.results{max-height:17vh}article{margin-top:1.25rem}}@media print{aside,.skip,header p{display:none}.layout{display:block}body{background:white}}
</style><a class="skip" href="#entry">Skip to the selected record</a><header><p class="meta">THETA‑0 · FOUNDATIONAL CURRICULUM <span id="version"></span></p><h1>A common education</h1><p id="count"></p></header><main class="layout"><aside aria-label="Find a record"><label for="search">Search the curriculum</label><input id="search" type="search" placeholder="A term, question, or record ID"><label for="field">Discipline</label><select id="field"><option value="">All disciplines</option></select><label for="subject">Subject</label><select id="subject"><option value="">All subjects</option></select><label for="branch">Study branch</label><select id="branch"><option value="">All branches</option></select><label for="kind">Record type</label><select id="kind"><option value="">All records</option><option value="lesson">Lessons</option><option value="inquiry">Cross-disciplinary inquiries</option></select><div class="meta" id="hits" aria-live="polite"></div><ul class="results" id="results"></ul></aside><article id="entry" tabindex="-1" aria-live="polite"></article></main><script type="application/json" id="data">DATAHERE</script><script>
const data=JSON.parse(document.getElementById('data').textContent), records=Object.values(data.records), el=id=>document.getElementById(id);const subjectIndex = new Map();
const lessonPaths = new Map();
function indexSubjects(groups, ancestors) {
  const descendants = new Set();
  for (const group of groups) {
    const path = [...ancestors, group.title];
    const lessons = group.children ? indexSubjects(group.children, path) : new Set(group.lessons);
    if (!group.children) for (const id of lessons) lessonPaths.set(id, path);
    subjectIndex.set(group.id, lessons);
    for (const lesson of lessons) descendants.add(lesson);
  }
  return descendants;
}
for (const [field, groups] of Object.entries(data.subjects)) indexSubjects(groups, [data.disciplines[field]]);
function listSubjects() {
  const select = el('subject');
  const previous = select.value;
  select.replaceChildren(new Option('All subjects', ''));
  function appendGroups(groups, container, depth) {
    for (const group of groups) {
      container.append(new Option('  '.repeat(depth) + group.title, group.id));
      if (group.children) appendGroups(group.children, container, depth + 1);
    }
  }
  for (const [field, groups] of Object.entries(data.subjects)) {
    if (el('field').value && field !== el('field').value) continue;
    const container = document.createElement('optgroup');
    container.label = data.disciplines[field];
    appendGroups(groups, container, 0);
    select.append(container);
  }
  if (Array.from(select.options).some(option => option.value === previous)) select.value = previous;
}
const names={question:'Question',explanation:'Principle',worked_example:'Worked example',situation:'Situation',reasoning:'Reasoning',changed_observation:'Changed observation',revised_judgment:'Revised judgment',boundary:'Limit or counterexample'};const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));const attr=s=>esc(s);const words=s=>s.toLowerCase().normalize('NFKD').match(/[a-z0-9]+/g)||[];const stop=new Set('a an and are as at be by can do does for from how i in into is it me my of on or our the to we what which who why with would'.split(' '));const tokens=s=>words(s).filter(t=>!stop.has(t));const corpus=records.map(r=>({r,title:tokens(r.title+' '+r.keywords+' '+r.id),body:tokens([...Object.keys(names).map(k=>r[k]||''),...(lessonPaths.get(r.id)||[])].join(' '))}));const freq=new Map();for(const row of corpus){for(const w of new Set([...row.title,...row.body]))freq.set(w,(freq.get(w)||0)+1)}function rank(text){const terms=tokens(text);return corpus.map(({r,title,body})=>{let n=0;for(const t of terms){const w=Math.log(1+records.length/(1+(freq.get(t)||0)));n+=w*((title.includes(t)?4:0)+(body.includes(t)?1:0))}return {r,n}}).filter(x=>!terms.length||x.n>0).sort((a,b)=>b.n-a.n||a.r.id.localeCompare(b.r.id))}function selected(){let id=location.hash.slice(1).toUpperCase();return data.records[id]?id:'MUS04'}function list(){const id=selected(),field=el('field').value,kind=el('kind').value,branch=data.branches[el('branch').value],subject=subjectIndex.get(el('subject').value);const matches=rank(el('search').value).map(x=>x.r).filter(r=>(!field||r.disciplines.includes(field))&&(!kind||r.type===kind)&&(!subject||subject.has(r.id)||r.concept_ids?.some(id=>subject.has(id)))&&(!branch||branch.sequence.includes(r.id)||branch.inquiry_ids.includes(r.id)));el('hits').textContent=matches.length+' matching records';el('results').innerHTML=matches.map(r=>'<li><a href="#'+attr(r.id)+'" '+(id===r.id?'aria-current="true"':'')+'>'+esc(r.title)+'</a></li>').join('')}
function show(){const id=selected(),r=data.records[id];let out='<div class="meta">'+esc(r.id+' · '+(lessonPaths.get(r.id)||r.disciplines.map(d=>data.disciplines[d])).join(' / '))+'</div><h2>'+esc(r.title)+'</h2>';for(const [k,label] of Object.entries(names))if(r[k])out+='<h3>'+esc(label)+'</h3><p>'+esc(r[k])+'</p>';const anchor=n=>'<a href="#'+attr(n)+'">'+esc(data.records[n].title)+'</a>';if(r.study_paths)for(const path of r.study_paths){const b=data.branches[path.branch];out+='<details open><summary>'+esc(b.name)+' · stage '+path.stage+' of 3</summary><p>'+esc(b.question)+'</p><ol>'+b.sequence.map(n=>'<li>'+anchor(n)+'</li>').join('')+'</ol></details>'}if(r.case_bridges){const a=data.coverage.inquiry_graphs[id];out+='<h3>How the concepts meet</h3><p>'+a.explained_links_used+' distinct relationships across '+a.nodes+' nodes. '+a.application_links+' connect this inquiry to a concept. The other '+a.concept_links_used+' connect the concepts in this case.</p><ul class="rel">'+r.case_bridges.map(b=>'<li>'+anchor(b.from)+' ↔ '+anchor(b.to)+'<span class="rationale">'+esc(b.rationale)+'</span></li>').join('')+'</ul>'}const links=data.relationships.filter(e=>e.from===id||e.to===id);out+='<details open><summary>Connections ('+links.length+')</summary><ul class="rel">'+links.map(e=>{let other=e.from===id?e.to:e.from;return '<li><a href="#'+attr(other)+'">'+esc(other+' · '+data.records[other].title)+'</a><span class="rationale">'+esc(e.rationale)+'</span></li>'}).join('')+'</ul></details>';out+='<details open><summary>Sources ('+r.source_ids.length+')</summary><ul>'+r.source_ids.map(i=>{const s=data.sources[i];return '<li class="source"><a href="'+attr(s.url)+'" target="_blank" rel="noopener noreferrer">'+esc(s.title)+'</a> · '+esc(s.publisher)+'<span class="rationale">'+esc(s.locator)+'</span></li>'}).join('')+'</ul></details>';el('entry').innerHTML=out;list()}
el('version').textContent='· V'+data.version;el('count').textContent=records.length+' records · '+data.relationships.length+' distinct connections · '+Object.keys(data.sources).length+' sources';for(const [code,name] of Object.entries(data.disciplines)){const o=document.createElement('option');o.value=code;o.textContent=name;el('field').append(o)}for(const b of Object.values(data.branches)){const o=document.createElement('option');o.value=b.id;o.textContent=b.name;el('branch').append(o)}listSubjects();el('field').addEventListener('input',()=>{listSubjects();list()});for(const id of ['search','subject','branch','kind'])el(id).addEventListener('input',list);window.addEventListener('hashchange',()=>{show();if(matchMedia('(max-width:720px)').matches)el('entry').scrollIntoView()});show();</script></html>'''
(out/'reader.html').write_text(html_page.replace('DATAHERE',(out/'corpus.json').read_text().replace('<','\\u003c')))
