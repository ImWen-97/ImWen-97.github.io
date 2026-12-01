import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanDOI, mergePapers, parseBibTeX, parseCSV, progress, validateData, toCSV } from '../scripts/research-core.mjs';

test('DOI and title deduplication across imports', () => {
  const base=[{id:'p1',title:'Large Language Models',doi:'10.123/ABC',authors:[],venue:'',year:2026}];
  const result=mergePapers(base,[{title:'Large-Language Models',doi:'https://doi.org/10.123/ABC'},{title:'New Work',doi:'10.444/b'}]);
  assert.equal(result.added,1); assert.equal(result.skipped,1); assert.equal(result.papers.length,2);
  assert.equal(cleanDOI('https://doi.org/10.1/ABC'),'10.1/abc');
});
test('CSV quoted cells and BibTeX nested titles', () => {
  assert.equal(parseCSV('title,abstract\n"One, Two","A ""quote"""\n')[0].title,'One, Two');
  assert.equal(parseBibTeX('@inproceedings{x, title={Hello {PIM}}, author={A and B}, year={2026}}')[0].title,'Hello {PIM}');
  assert.match(toCSV([{title:'A,B'}]),/'A,B'/.source.replaceAll("'",'"'));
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
