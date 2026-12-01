// Local-only ArchEcho research administration. Public GitHub Pages has no write endpoints.
import http from 'node:http';
import { readFile, writeFile, mkdir, rename, readdir } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { validateData, mergePapers, parseCSV, parseBibTeX, toCSV, toBibTeX, importProjectPapers, toProjectCSV } from './research-core.mjs';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const dir = join(root,'src/data/research');
const noteDir = join(root,'src/content/ResearchNotes');
const stageDir = join(root,'src/content/ResearchStages');
const projectDir = join(root,'src/content/ResearchProjects');
const backups = join(root,'.research-backups');
const names = ['papers','people','projects','records','stages'];
const port = Number(process.env.ARCHECHO_ADMIN_PORT || 4178);
if (!Number.isInteger(port) || port < 1024 || port > 65535) throw Error('Invalid port');
const shell = await readFile(join(root,'scripts/research-admin.html'),'utf8');
const read = async () => Object.fromEntries(await Promise.all(names.map(async n => [n,JSON.parse(await readFile(join(dir,n+'.json'),'utf8'))])));
const json = (res,code,body) => { res.writeHead(code,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(body)); };
const atomic = async(path, data) => { const temp=path+'.tmp-'+randomUUID();await writeFile(temp,data,{flag:'wx'});await rename(temp,path); };
const validateId = id => typeof id === 'string' && /^[A-Za-z0-9_-]{1,100}$/.test(id);
const safeNote = (type,id) => join(type==='record'?noteDir:type==='stage'?stageDir:projectDir,id+'.md');
async function snapshot() {
  await mkdir(backups,{recursive:true});
  const file = join(backups,new Date().toISOString().replaceAll(':','-')+'-'+randomUUID().slice(0,8)+'.json');
  await writeFile(file,JSON.stringify(await read(),null,2));
  return file;
}
async function update(dataset) {
  const errors=validateData(dataset);
  if(errors.length) throw Error('Validation failed: '+errors.join('; '));
  await snapshot();
  // Write only files changed, after the full relational model validates.
  for(const name of names) {
    const path=join(dir,name+'.json');
    const next=JSON.stringify(dataset[name],null,2)+'\n';
    if(await readFile(path,'utf8')!==next) await atomic(path,next);
  }
}
async function receive(req,limit=16*1024*1024) {
  let size=0,chunks=[];
  for await(const buf of req) {size+=buf.length;if(size>limit)throw Error('Request too large');chunks.push(buf);}
  return Buffer.concat(chunks).toString('utf8');
}
async function handle(req,res) {
  const url = new URL(req.url,'http://localhost:'+port);
  // No CORS, no remote Host or Origin. Explicitly limit access to same-origin localhost.
  const allowed = ['127.0.0.1:'+port,'localhost:'+port,'[::1]:'+port];
  if(!allowed.includes(req.headers.host||''))return json(res,403,{error:'Local host only'});
  if(req.headers.origin && !['http://127.0.0.1:'+port,'http://localhost:'+port,'http://[::1]:'+port].includes(req.headers.origin))return json(res,403,{error:'Origin denied'});
  if(req.method==='GET' && url.pathname==='/') {res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self'; img-src 'self' data:"});return res.end(shell);}
  if(req.method==='GET'&&url.pathname==='/research-core.mjs'){res.writeHead(200,{'Content-Type':'text/javascript; charset=utf-8','Cache-Control':'no-store'});return res.end(await readFile(join(root,'scripts/research-core.mjs'),'utf8'));}
  if(req.method==='GET'&&url.pathname==='/admin.js'){res.writeHead(200,{'Content-Type':'text/javascript; charset=utf-8','Cache-Control':'no-store'});return res.end(await readFile(join(root,'scripts/research-admin-client.mjs'),'utf8'));}
  if(req.method==='GET'&&url.pathname==='/api/data')return json(res,200,await read());
  if(req.method==='GET'&&url.pathname==='/api/backup')return json(res,200,{data:await read(),exportedAt:new Date().toISOString()});
  if(req.method==='GET'&&url.pathname==='/api/notes'){
    const output={records:{},stages:{},projects:{}};
    for(const [kind,location] of [['records',noteDir],['stages',stageDir],['projects',projectDir]]) for(const file of await readdir(location)){if(file.endsWith('.md'))output[kind][file.slice(0,-3)]=await readFile(join(location,file),'utf8');}
    return json(res,200,output);
  }
  if(req.method==='GET'&&url.pathname==='/api/export'){
    const format=url.searchParams.get('format')||'json',data=await read();
    let body,type='application/json',filename='research.json';
    if(format==='json')body=JSON.stringify(data,null,2);
    else if(format==='csv'){body=toCSV(data.papers);type='text/csv; charset=utf-8';filename='papers.csv';}
    else if(format==='bib'){body=toBibTeX(data.papers);type='text/plain; charset=utf-8';filename='papers.bib';}
    else if(format==='project-csv') {
      body=toProjectCSV(data,url.searchParams.get('project')||'');
      type='text/csv; charset=utf-8'; filename='project-papers.csv';
    }
    else return json(res,400,{error:'Unknown export format'});
    res.writeHead(200,{'Content-Type':type,'Content-Disposition':'attachment; filename="'+filename+'"','Cache-Control':'no-store'});return res.end(body);
  }
  if(req.method!=='POST')return json(res,404,{error:'Not found'});
  const body=await receive(req);
  let input;
  try{input=JSON.parse(body);}catch{return json(res,400,{error:'Expected JSON'});}
  if(url.pathname==='/api/save') {await update(input);return json(res,200,{ok:true});}
  if(url.pathname==='/api/import-project'){
    const data=await read();
    if (!input || !input.projectId || typeof input.content !== 'string') return json(res,400,{error:'Project and file required'});
    const rows=input.format==='csv'?parseCSV(input.content):input.format==='bib'?parseBibTeX(input.content):input.format==='json'?JSON.parse(input.content):null;
    if(!Array.isArray(rows))return json(res,400,{error:'Import must contain an array of papers'});
    const result=importProjectPapers(data,{projectId:input.projectId,rows,defaultPersonId:input.defaultPersonId||''});
    await update(result.data);
    return json(res,200,{ok:true,addedPapers:result.addedPapers,skippedPapers:result.skippedPapers,assigned:result.assigned,skippedAssignments:result.skippedAssignments,updatedSessions:result.updatedSessions});
  }
  if(url.pathname==='/api/import'){
    const data=await read();
    const parsed=input.format==='csv'?parseCSV(input.content):input.format==='bib'?parseBibTeX(input.content):input.format==='json'?JSON.parse(input.content):null;
    if(parsed===null) return json(res,400,{error:'Unknown import format'});
    if(input.format==='json'&&!Array.isArray(parsed)) {
      // A complete backup restores all metadata; a wrapper with only papers is an import.
      const isBackup=['papers','people','projects','records','stages'].every(key=>Array.isArray(parsed?.[key]));
      if(isBackup) {
        if(input.projectId)return json(res,400,{error:'Full backups cannot be imported into a single project'});
        const errors=validateData(parsed);
        if(errors.length)return json(res,400,{error:errors.join('; ')});
        await update(parsed);return json(res,200,{ok:true,imported:'full backup'});
      }
    }
    const incoming=Array.isArray(parsed)?parsed:(Array.isArray(parsed?.papers)?parsed.papers:null);
    if(!incoming)return json(res,400,{error:'Expected a paper array or complete backup'});
    if(input.projectId) {
      const result=importProjectPapers(data,{projectId:input.projectId,rows:incoming,defaultPersonId:input.defaultPersonId||''});
      await update(result.data);
      return json(res,200,{ok:true,addedPapers:result.addedPapers,skippedPapers:result.skippedPapers,assigned:result.assigned,skippedAssignments:result.skippedAssignments,updatedSessions:result.updatedSessions});
    }
    if(incoming.some(row=>row && typeof row.session==='string' && row.session.trim()))
      return json(res,400,{error:'File contains Session information. Please select a project before importing.'});
    const result=mergePapers(data.papers,incoming);
    await update({...data,papers:result.papers});
    return json(res,200,{ok:true,added:result.added,skipped:result.skipped});
  }
  if(url.pathname==='/api/note'){
    const {type,id,content}=input;
    if(!['record','stage','project'].includes(type)||!validateId(id)||typeof content!=='string'||content.length>2_000_000)return json(res,400,{error:'Invalid note'});
    const data=await read();
    if(!(type==='record'?data.records:type==='stage'?data.stages:data.projects).some(x=>x.id===id))return json(res,400,{error:'Unknown record/stage'});
    await snapshot();
    const path=safeNote(type,id);
    // Protect existing note contents before replacement.
    try {
      const previous=await readFile(path,'utf8');
      await mkdir(backups,{recursive:true});
      await writeFile(join(backups,new Date().toISOString().replaceAll(':','-')+'-'+id+'-'+randomUUID().slice(0,8)+'.md'),previous);
    } catch(e) { if(e.code!=='ENOENT') throw e; }
    await mkdir(type==='record'?noteDir:type==='stage'?stageDir:projectDir,{recursive:true});
    await atomic(path,content);
    return json(res,200,{ok:true});
  }
  return json(res,404,{error:'Unknown API'});
}
const server=http.createServer(async(req,res)=>{try{await handle(req,res);}catch(e){json(res,400,{error:e.message});}});
server.listen(port,'127.0.0.1',()=>console.log('ArchEcho local administration: http://127.0.0.1:'+port));
