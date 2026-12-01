import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, mkdir, readFile, readdir, writeFile, copyFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

test('localhost manager persists records, notes, backups and imports, rejecting invalid references', { timeout: 15000 }, async t => {
  const tmp = await mkdtemp(join(tmpdir(), 'archecho-admin-'));
  const source = resolve(import.meta.dirname, '..');
  const scriptDir = join(tmp,'scripts');
  const metaDir = join(tmp,'src/data/research');
  const noteDir = join(tmp,'src/content/ResearchNotes');
  const stageDir = join(tmp,'src/content/ResearchStages');
  const projectDir = join(tmp,'src/content/ResearchProjects');
  await Promise.all([scriptDir,metaDir,noteDir,stageDir,projectDir].map(x=>mkdir(x,{recursive:true})));
  for(const name of ['research-admin.mjs','research-core.mjs','research-admin.html','research-admin-client.mjs'])
    await copyFile(join(source,'scripts',name),join(scriptDir,name));
  // The manager is intentionally ESM; give the isolated project the same module mode.
  await writeFile(join(tmp,'package.json'),JSON.stringify({type:'module'}));
  for(const name of ['papers','people','projects','records','stages']) await writeFile(join(metaDir,name+'.json'),'[]\n');
  const port=43000+Math.floor(Math.random()*10000);
  const child=spawn(process.execPath,[join(scriptDir,'research-admin.mjs')],{
    env:{...process.env,ARCHECHO_ADMIN_PORT:String(port)},stdio:'pipe'
  });
  let output='';
  child.stderr.on('data',d=>{output+=String(d);});
  child.stdout.on('data',d=>{output+=String(d);});
  t.after(async()=>{
    child.kill();
    await rm(tmp,{recursive:true,force:true});
  });
  const base='http://127.0.0.1:'+port;
  let healthy=false;
  for(let i=0;i<40;i++){
    try{const response=await fetch(base+'/api/data');if(response.ok){healthy=true;break;}}catch{ /* server startup polling */ }
    await new Promise(resolve=>setTimeout(resolve,100));
  }
  assert.equal(healthy,true,'admin failed to start: '+output);
  const post=async(path,data)=>{
    const response=await fetch(base+path,{
      method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify(data)
    });
    return {status:response.status,body:await response.json()};
  };
  const data={
    papers:[{id:'paper-a',title:'A Verified Test Paper',authors:['Author A'],venue:'TestConf',year:2026,doi:'10.123/example',abstract:'',paperUrl:'',codeUrl:''}],
    people:[{id:'person-a',name:'Researcher A'}],
    projects:[{id:'project-a',title:'TestConf 2026',kind:'conference',memberIds:['person-a'],archived:false}],
    records:[{id:'record-a',paperId:'paper-a',scope:'daily',personId:'person-a',status:'reading',tags:['PIM']}],
    stages:[{id:'stage-a',projectId:'project-a',personId:'person-a'}]
  };
  assert.equal((await post('/api/save',data)).status,200);
  assert.deepEqual(JSON.parse(await readFile(join(metaDir,'papers.json'),'utf8')),data.papers);
  assert.equal((await post('/api/note',{type:'record',id:'record-a',content:'## 核心问题\n\nContent'})).status,200);
  assert.equal((await post('/api/note',{type:'stage',id:'stage-a',content:'## 阶段总结'})).status,200);
  assert.equal((await post('/api/note',{type:'project',id:'project-a',content:'## 综合总结'})).status,200);
  assert.match(await readFile(join(noteDir,'record-a.md'),'utf8'),/核心问题/);
  assert.match(await readFile(join(stageDir,'stage-a.md'),'utf8'),/阶段总结/);
  assert.match(await readFile(join(projectDir,'project-a.md'),'utf8'),/综合总结/);
  assert.ok((await readdir(join(tmp,'.research-backups'))).length>0);
  const notes=await (await fetch(base+'/api/notes')).json();
  assert.equal(notes.records['record-a'],'## 核心问题\n\nContent');
  assert.equal(notes.projects['project-a'],'## 综合总结');
  const bad=structuredClone(data);bad.records[0].paperId='missing';
  assert.equal((await post('/api/save',bad)).status,400);
  assert.equal(JSON.parse(await readFile(join(metaDir,'records.json'),'utf8'))[0].paperId,'paper-a');
  const added=await post('/api/import',{format:'csv',content:'title,doi,year\nAnother Paper,10.456/b,2026\nA Verified Test Paper,10.123/example,2026\n'});
  assert.equal(added.status,200);
  assert.equal(added.body.added,1);
  assert.equal(added.body.skipped,1);
  const exported=await (await fetch(base+'/api/export?format=json')).json();
  assert.equal(exported.papers.length,2);
  const withSession = structuredClone(data);
  withSession.projects[0].paperSessions={'paper-a':'Session 4: Memory'};
  assert.equal((await post('/api/save',withSession)).status,200);
  const projectCsv=await (await fetch(base+'/api/export?format=project-csv&project=project-a')).text();
  assert.match(projectCsv,/session,personId/);
  const projectImport=await post('/api/import-project',{
    projectId:'project-a',format:'csv',
    content:'title,doi,session,personId,status,tags\nA Verified Test Paper,10.123/example,Session 4: Memory,person-a,reading,PIM\nAnother Paper,10.456/b,Session 5: Systems,person-a,todo,LLM\n'
  });
  assert.equal(projectImport.status,200);
  assert.equal(projectImport.body.assigned,2);
  const loaded=await (await fetch(base+'/api/data')).json();
  assert.equal(loaded.projects[0].paperSessions['paper-a'],'Session 4: Memory');
  assert.equal(loaded.records.filter(r=>r.scope==='project').length,2);
  // Global batch imports can associate Sessions and assignments with the chosen project.
  const globalCsv=await post('/api/import',{
    projectId:'project-a',format:'csv',
    content:'title,doi,session,personId\\nA Verified Test Paper,10.123/example,Session 6: PIM,person-a\\nNew Global Paper,10.567/c,Session 7: MoE,person-a\\n'
  });
  assert.equal(globalCsv.status,200);
  assert.equal(globalCsv.body.addedPapers,1);
  assert.equal(globalCsv.body.updatedSessions,2);
  assert.equal(globalCsv.body.assigned,1); // Existing assignment stays deduplicated.
  const repeated=await post('/api/import',{
    projectId:'project-a',format:'json',
    content:JSON.stringify([{title:'New Global Paper',doi:'10.567/c',session:'Session 7: MoE'}]),
    defaultPersonId:'person-a'
  });
  assert.equal(repeated.status,200);
  assert.equal(repeated.body.addedPapers,0);
  assert.equal(repeated.body.assigned,0);
  const globalBib=await post('/api/import',{
    projectId:'project-a',format:'bib',
    content:'@article{fourth, title={Bib Session Paper}, doi={10.456/d}, session={Session 8: Architecture}}'
  });
  assert.equal(globalBib.status,200);
  assert.equal(globalBib.body.updatedSessions,1);
  const afterGlobal=await (await fetch(base+'/api/data')).json();
  assert.equal(afterGlobal.projects[0].paperSessions['paper-a'],'Session 6: PIM');
  assert.equal(afterGlobal.papers.length,4);
  assert.equal(afterGlobal.records.filter(r=>r.scope==='project').length,4);
  assert.equal((await post('/api/import',{format:'csv',content:'title,session\\nDiscard Me,Session 9\\n'})).status,400);
  assert.equal((await post('/api/import',{projectId:'project-a',format:'json',content:JSON.stringify(afterGlobal)})).status,400);
  const finalData=await (await fetch(base+'/api/data')).json();
  assert.deepEqual(finalData,afterGlobal); // Rejected imports never overwrite data.
  const forbidden=await fetch(base+'/api/data',{headers:{Origin:'http://malicious.example'}});
  assert.equal(forbidden.status,403);
});
