import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanDOI, mergePapers, parseBibTeX, parseCSV, progress, validateData, toCSV, importProjectPapers, toProjectCSV, sessionForPaper, normalizeSession } from '../scripts/research-core.mjs';

test('DOI and title deduplication across imports', () => {
  const base=[{id:'p1',title:'Large Language Models',doi:'10.123/ABC',authors:[],venue:'',year:2026}];
  const result=mergePapers(base,[{title:'Large-Language Models',doi:'https://doi.org/10.123/ABC'},{title:'New Work',doi:'10.444/b'}]);
  assert.equal(result.added,1); assert.equal(result.skipped,1); assert.equal(result.papers.length,2);
  assert.equal(cleanDOI('https://doi.org/10.1/ABC'),'10.1/abc');
});
test('CSV quoted cells and BibTeX nested titles', () => {
  assert.equal(parseCSV('title,abstract\n"One, Two","A ""quote"""\n')[0].title,'One, Two');
  assert.equal(parseBibTeX('@inproceedings{x, title={Hello {PIM}}, author={A and B}, year={2026}}')[0].title,'Hello {PIM}');
  assert.ok(toCSV([{title:'A,B'}]).includes('"A,B"'));
});
test('same paper in daily and multiple projects and people stays separate', () => {
  const data={
    papers:[{id:'p',title:'A Paper',authors:[]}],
    people:[{id:'a',name:'A'},{id:'b',name:'B'}],
    projects:[{id:'isca',title:'ISCA',kind:'conference',memberIds:['a','b']},{id:'micro',title:'MICRO',kind:'conference',memberIds:['a']}],
    records:[
      {id:'r1',paperId:'p',scope:'daily',personId:'a',status:'todo',tags:[]},
      {id:'r2',paperId:'p',scope:'project',projectId:'isca',personId:'a',status:'done',tags:['PIM']},
      {id:'r3',paperId:'p',scope:'project',projectId:'micro',personId:'b',status:'reading',tags:[]},
    ], stages:[],
  };
  assert.deepEqual(validateData(data),[]);
  assert.deepEqual(progress(data.records),{done:1,total:3,percent:33});
  data.records.push({...data.records[1],id:'r4'});
  assert.match(validateData(data).join(' '),/duplicate assignment/);
});


test('project sessions are scoped and optional, not global paper properties', () => {
  const initial = {
    papers: [{id:'p1',title:'Shared Paper',authors:[]}],
    people:[{id:'u1',name:'Researcher'}],
    projects:[
      {id:'isca',title:'ISCA',kind:'conference',memberIds:['u1'],paperSessions:{p1:'Session 2: Memory'}},
      {id:'micro',title:'MICRO',kind:'conference',memberIds:['u1'],paperSessions:{p1:'Session 5: Accelerators'}},
      {id:'legacy',title:'Legacy',kind:'topic',memberIds:[]}
    ],
    records:[
      {id:'r1',paperId:'p1',scope:'project',projectId:'isca',personId:'u1',status:'todo',tags:[]},
      {id:'r2',paperId:'p1',scope:'project',projectId:'micro',personId:'u1',status:'done',tags:[]}
    ], stages:[]
  };
  assert.deepEqual(validateData(initial),[]);
  assert.equal(sessionForPaper(initial.projects[0],'p1'),'Session 2: Memory');
  assert.equal(sessionForPaper(initial.projects[1],'p1'),'Session 5: Accelerators');
  assert.equal(sessionForPaper(initial.projects[2],'p1'),'');
  assert.equal(normalizeSession(' Session   3 '),'Session 3');
  initial.projects[0].paperSessions.bad='Unknown';
  assert.match(validateData(initial).join('; '),/session paper missing/);
});

test('CSV project import merges papers but isolates sessions, assignments, and exports', () => {
  const base={
    papers:[{id:'p1',title:'Existing Paper',doi:'10.1/a',authors:[],venue:'',year:2026}],
    people:[{id:'u1',name:'Researcher 1'},{id:'u2',name:'Researcher 2'}],
    projects:[{id:'isca',title:'ISCA 2026',kind:'conference',memberIds:['u1','u2']},{id:'micro',title:'MICRO 2026',kind:'conference',memberIds:['u1','u2'],paperSessions:{p1:'Session M'}}],
    records:[],stages:[]
  };
  const result=importProjectPapers(base,{projectId:'isca',rows:[
    {title:'Existing Paper',doi:'https://doi.org/10.1/a',session:'Session 1: Computing',personIds:'u1;u2'},
    {title:'New Paper',doi:'10.2/b',session:'Session 2: Memory',personId:'u2'}
  ]});
  assert.equal(result.addedPapers,1);
  assert.equal(result.assigned,3);
  assert.equal(result.updatedSessions,2);
  assert.equal(result.data.papers.length,2);
  assert.equal(result.data.projects[1].paperSessions.p1,'Session M');
  assert.equal(result.data.records.filter(x=>x.projectId==='isca').length,3);
  assert.deepEqual(validateData(result.data),[]);
  const csv=toProjectCSV(result.data,'isca');
  assert.match(csv,/Session 1: Computing/);
  assert.match(csv,/Session 2: Memory/);
  assert.equal(result.data.papers[0].session,undefined);
  assert.throws(()=>importProjectPapers(base,{projectId:'isca',rows:[{title:'New Paper',personId:'missing'}]}),/record person missing/);
  assert.throws(()=>importProjectPapers(base,{projectId:'isca',rows:[
    {title:'Existing Paper',doi:'10.1/a',session:'Session 1'},
    {title:'Existing Paper',doi:'10.1/a',session:'Session 2'}
  ]}),/Conflicting Sessions/);
});

test('optional Chinese titles survive CSV, BibTeX and project imports without changing English identity', () => {
  const input='title,titleZh,doi,session\nEnglish Paper,中文论文标题,10.9876/title,Session 1\n';
  const rows=parseCSV(input);
  assert.equal(rows[0].titleZh,'中文论文标题');
  const original={papers:[],people:[],projects:[{id:'p',title:'TestConf',kind:'conference',memberIds:[]}],records:[],stages:[]};
  const imported=importProjectPapers(original,{projectId:'p',rows});
  assert.equal(imported.data.papers[0].titleZh,'中文论文标题');
  assert.deepEqual(validateData(imported.data),[]);
  assert.match(toCSV(imported.data.papers),/titleZh/);
  assert.match(toCSV(imported.data.papers),/中文论文标题/);
  assert.match(toProjectCSV(imported.data,'p'),/中文论文标题/);
  assert.equal(parseBibTeX('@article{a, title={English Paper}, titleZh={中文论文标题}}')[0].titleZh,'中文论文标题');
  const invalid=structuredClone(imported.data);
  invalid.papers[0].titleZh=42;
  assert.match(validateData(invalid).join('; '),/Chinese title must be string/);
});
