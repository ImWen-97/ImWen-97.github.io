import {validateData,uniqueTags} from './research-core.mjs';
// This module is served locally. No external packages and no browser storage.
const $=id=>document.getElementById(id);
let data,notes,tab='papers',editing=null;
const definitions={
  papers:[['title','英文标题'],['titleZh','中文标题（阅读后手动填写）'],['authors','作者（; 分隔）'],['venue','会议 / 期刊'],['year','年份'],['doi','DOI'],['abstract','摘要','textarea'],['paperUrl','原文链接'],['codeUrl','代码链接']],
  people:[['name','姓名'],['description','备注']],
  projects:[['title','专项名称'],['kind','类别','kind'],['description','描述','textarea'],['deadline','截止日期','date'],['memberIds','成员（多选）','members'],['archived','归档','bool'],['paperSessions','论文 Session（在专项列表中单独编辑）','sessionInfo']],
  records:[['paperId','论文','paper'],['scope','任务类型','scope'],['projectId','所属专项','project'],['personId','负责人','person'],['status','状态','status'],['tags','标签（; 分隔）']],
  stages:[['projectId','所属专项','project'],['personId','负责人','person']]
};
const txt=(s)=>String(s??'');
const nameOf=(collection,id)=>data[collection].find(x=>x.id===id)?.title||data[collection].find(x=>x.id===id)?.name||id||'';
const fieldsFor=(type)=>definitions[type];
function message(s,error=false){
  const active=$('editor').open?$('editorMessage'):$('noteEditor').open?$('noteMessage'):$('message');
  active.textContent=s;
  if(active===$('message'))active.classList.toggle('error',error);
  else if(!error) { $('editorMessage').textContent=''; $('noteMessage').textContent=''; $('message').textContent=s; }
}
function closeDialogs(){for(const id of ['editor','noteEditor'])if($(id).open)$(id).close();}
function openDialog(id){closeDialogs();$('editorMessage').textContent='';$('noteMessage').textContent='';$(id).showModal();}
async function api(path,payload){
  const res=await fetch(path,payload===undefined?undefined:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
  const obj=await res.json();if(!res.ok)throw Error(obj.error||'Request failed');return obj;
}
async function load(){
  data=await api('/api/data');notes=await api('/api/notes');
  const projectSelected=$('importProject').value;
  const globalProjectSelected=$('globalImportProject').value;
  const personSelected=$('importPerson').value;
  const globalPersonSelected=$('globalImportPerson').value;
  $('importProject').replaceChildren(new Option('选择专项',''),...data.projects.map(p=>new Option(p.title,p.id)));
  $('importProject').value=projectSelected;
  $('globalImportProject').replaceChildren(new Option('仅导入论文库（无 Session）',''),...data.projects.map(p=>new Option(p.title,p.id)));
  $('globalImportProject').value=globalProjectSelected;
  $('importPerson').replaceChildren(new Option('未分配',''),...data.people.map(p=>new Option(p.name,p.id)));
  $('importPerson').value=personSelected;
  $('globalImportPerson').replaceChildren(new Option('未分配',''),...data.people.map(p=>new Option(p.name,p.id)));
  $('globalImportPerson').value=globalPersonSelected;
  $('globalImportPerson').disabled=!$('globalImportProject').value;
  render();
}
function title(entry,type){
  return type==='papers'?entry.title:type==='people'?entry.name:type==='projects'?entry.title:type==='records'?nameOf('papers',entry.paperId)+' · '+(entry.scope==='daily'?'日常':nameOf('projects',entry.projectId))+' · '+nameOf('people',entry.personId):nameOf('projects',entry.projectId)+' · '+nameOf('people',entry.personId);
}
function render(){
  $('listing').hidden=tab==='backup';$('backup').hidden=tab!=='backup';closeDialogs();
  document.querySelectorAll('[data-tab]').forEach(b=>b.classList.toggle('active',b.dataset.tab===tab));
  if(tab==='backup')return;
  $('items').replaceChildren();
  for(const item of data[tab].filter(x=>{
    const search=$('filter').value.toLowerCase();
    return (title(x,tab)+' '+(tab==='papers'?x.titleZh||'':tab==='records'?(data.papers.find(p=>p.id===x.paperId)?.titleZh||'')+' '+(x.scope==='project'?nameOf('projects',x.projectId):''):'')).toLowerCase().includes(search);
  })){
    const row=document.createElement('div');row.className='item';
    const summary=document.createElement('div');const bold=document.createElement('strong');bold.textContent=title(item,tab);
    const paper=tab==='papers'?item:tab==='records'?data.papers.find(p=>p.id===item.paperId):null;
    summary.append(bold);
    if(paper?.titleZh){const zh=document.createElement('div');zh.className='item-title-zh';zh.textContent=paper.titleZh;summary.append(zh);}
    const meta=document.createElement('div');meta.className='item-meta';
    if(tab==='records')meta.textContent=(item.scope==='project'?nameOf('projects',item.projectId):(paper?.venue||'日常调研'))+' · '+item.status+' · '+(item.tags||[]).join(', ');
    else if(tab==='papers')meta.textContent=[item.venue,item.year].filter(Boolean).join(' · ');
    else meta.textContent=item.id;
    summary.append(meta);
    const actions=document.createElement('div');const edit=document.createElement('button');edit.textContent='编辑';edit.onclick=()=>openEdit(item.id);actions.append(edit);
    if(tab==='records'||tab==='stages'){
      const note=document.createElement('button');note.textContent='Markdown 总结';note.onclick=()=>openNote(item.id,tab==='records'?'record':'stage');actions.append(note);
    }
    if(tab==='projects'){
      const summary=document.createElement('button');summary.textContent='综合总结';summary.onclick=()=>openNote(item.id,'project');actions.append(summary);
      const sessions=document.createElement('button');sessions.textContent='Session 分组';sessions.onclick=()=>openSessionEditor(item.id);actions.append(sessions);
      const assign=document.createElement('button');assign.textContent='批量分配';assign.onclick=()=>batch(item.id);actions.append(assign);
    }
    row.append(summary,actions);$('items').append(row);
  }
}
function selectOptions(kind){
  if(kind==='paper')return [['','请选择论文'],...data.papers.map(x=>[x.id,x.title])];
  if(kind==='person')return [['','未分配'],...data.people.map(x=>[x.id,x.name])];
  if(kind==='project')return [['','无专项'],...data.projects.map(x=>[x.id,x.title])];
  if(kind==='scope')return [['daily','日常调研'],['project','专项调研']];
  if(kind==='kind')return [['conference','会议'],['journal','期刊'],['topic','研究主题']];
  if(kind==='status')return [['todo','待调研'],['reading','调研中'],['done','已完成']];
  return [];
}
function openEdit(id){
  editing=id;
  const existing=data[tab].find(x=>x.id===id)||{};
  $('save').hidden=false;$('sessionSave')?.remove();
  $('editTitle').textContent=(id?'编辑':'新增')+' · '+({papers:'论文',people:'人员',projects:'专项',records:'调研任务',stages:'阶段总结'}[tab]);
  $('fields').replaceChildren();
  for(const [key,label,kind] of fieldsFor(tab)){
    const wrapper=document.createElement('div');wrapper.className='field';
    const caption=document.createElement('label');caption.textContent=label;
    let control;
    if(['paper','person','project','kind','scope','status'].includes(kind)){
      control=document.createElement('select');
      for(const [value,display] of selectOptions(kind)){const opt=document.createElement('option');opt.value=value;opt.textContent=display;control.append(opt);}
      control.value=txt(existing[key]|| (kind==='scope'?'daily':kind==='kind'?'conference':kind==='status'?'todo':''));
    }else if(kind==='members'){
      control=document.createElement('div');
      control.className='member-options';
      for(const member of data.people){const row=document.createElement('label');const cb=document.createElement('input');cb.type='checkbox';cb.value=member.id;cb.checked=(existing.memberIds||[]).includes(member.id);row.append(cb,document.createTextNode(' '+member.name+' '));control.append(row);}
    }else if(kind==='sessionInfo'){
      control=document.createElement('p');control.className='muted';control.textContent='返回专项列表，点击“Session 分组”维护论文对应 Session';
    }else if(kind==='bool'){
      control=document.createElement('input');control.type='checkbox';control.checked=!!existing[key];
    }else if(kind==='textarea'){control=document.createElement('textarea');control.value=txt(existing[key]);}
    else {control=document.createElement('input');control.type=kind==='date'?'date':'text';control.value=Array.isArray(existing[key])?existing[key].join('; '):txt(existing[key]);}
    control.dataset.field=key;wrapper.append(caption,control);$('fields').append(wrapper);
  }
  $('remove').hidden=!id;
  openDialog('editor');
}
function saveEntry(){
  const original=editing?data[tab].find(x=>x.id===editing):null;
  const entry={...original,id:editing||crypto.randomUUID()};
  for(const [key, ,kind] of fieldsFor(tab)){
    const ctrl=$('fields').querySelector('[data-field="'+key+'"]');
    if(kind==='sessionInfo')continue;
    if(kind==='members')entry[key]=[...ctrl.querySelectorAll('input:checked')].map(x=>x.value);
    else if(kind==='bool')entry[key]=ctrl.checked;
    else if(key==='authors')entry[key]=ctrl.value.split(';').map(x=>x.trim()).filter(Boolean);
    else if(key==='tags')entry[key]=uniqueTags(ctrl.value);
    else if(key==='year')entry[key]=ctrl.value?Number(ctrl.value):null;
    else entry[key]=ctrl.value.trim();
  }
  if(tab==='papers')entry.doi=entry.doi||'';
  if(tab==='records'){
    if(entry.scope==='daily')delete entry.projectId;
    if(!entry.personId)delete entry.personId;
    entry.updatedAt=new Date().toISOString();
  }
  if(tab==='stages')entry.updatedAt=new Date().toISOString();
  return entry;
}
async function save(){
  const entry=saveEntry();
  const updated=structuredClone(data);
  const index=updated[tab].findIndex(x=>x.id===entry.id);
  if(index>=0)updated[tab][index]=entry;else updated[tab].push(entry);
  const errors=validateData(updated);
  if(errors.length)throw Error(errors.join('\n'));
  await api('/api/save',updated);data=updated;editing=null;message('已保存至项目 JSON 文件。提交 Git 后才会公开更新。');render();
}
async function remove(){
  if(!editing||!confirm('确认删除此条记录？有关联时会阻止删除。'))return;
  const updated=structuredClone(data);
  updated[tab]=updated[tab].filter(x=>x.id!==editing);
  const errors=validateData(updated);if(errors.length)throw Error(errors.join('\n'));
  await api('/api/save',updated);data=updated;editing=null;message('已删除记录。Markdown 总结文件如有需要请手动处理。');render();
}
function openSessionEditor(projectId){
  const project=data.projects.find(p=>p.id===projectId);
  const assignedIds=[...new Set(data.records.filter(r=>r.scope==='project'&&r.projectId===projectId).map(r=>r.paperId))];
  const allIds=[...new Set([...assignedIds,...Object.keys(project.paperSessions||{})])];
  $('editTitle').textContent='Session 分组 · '+project.title;
  $('fields').replaceChildren();
  const names=[...new Set(Object.values(project.paperSessions||{}))].sort();
  const suggestions=document.createElement('p');suggestions.className='muted';
  suggestions.textContent='按论文归属设置 Session。留空为未分组。当前 Session：'+(names.join(' / ')||'暂无');
  $('fields').append(suggestions);
  for(const paperId of allIds){
    const wrapper=document.createElement('div');wrapper.className='field';
    const label=document.createElement('label');label.textContent=nameOf('papers',paperId);
    const control=document.createElement('input');control.dataset.sessionPaper=paperId;control.value=project.paperSessions?.[paperId]||'';
    control.setAttribute('list','session-names');control.placeholder='例如 Session 3: Memory Systems';
    wrapper.append(label,control);$('fields').append(wrapper);
  }
  const list=document.createElement('datalist');list.id='session-names';
  names.forEach(name=>{const opt=document.createElement('option');opt.value=name;list.append(opt);});
  $('fields').append(list);
  $('remove').hidden=true;$('save').hidden=true;
  const old=$('sessionSave');if(old)old.remove();
  const button=document.createElement('button');button.id='sessionSave';button.textContent='保存 Session 映射';
  button.onclick=async()=>{
    try{
      const updated=structuredClone(data);
      const target=updated.projects.find(p=>p.id===projectId);
      const mapping={...(target.paperSessions||{})};
      for(const field of $('fields').querySelectorAll('[data-session-paper]')){
        const value=field.value.trim().replace(/\s+/g,' ');
        if(value)mapping[field.dataset.sessionPaper]=value;
        else delete mapping[field.dataset.sessionPaper];
      }
      target.paperSessions=mapping;
      const errors=validateData(updated);
      if(errors.length)throw Error(errors.join('\n'));
      await api('/api/save',updated);data=updated;message('Session 分组已保存至 JSON 文件。');render();
    }catch(e){message(e.message,true);}
  };
  $('editor').querySelector('.actions').prepend(button);
  openDialog('editor');
}
function openNote(id,type){
  editing=id;
  $('noteHeading').textContent=(type==='record'?'论文调研总结':type==='stage'?'专项阶段总结':'专项综合总结')+' · '+id;
  $('noteEditor').dataset.kind=type;
  $('noteContent').value=(type==='record'?notes.records:type==='stage'?notes.stages:notes.projects)[id]||'## 核心问题\n\n## 核心洞察\n\n## 解决方法\n\n## 实验结论\n\n## 研究局限\n\n## 研究启发\n\n';
  $('noteFile').value='';openDialog('noteEditor');
}
async function saveNote(){
  const type=$('noteEditor').dataset.kind,id=editing,content=$('noteContent').value;
  await api('/api/note',{type,id,content});
  (type==='record'?notes.records:type==='stage'?notes.stages:notes.projects)[id]=content;
  $('noteEditor').close();message('Markdown 总结已写入磁盘文件。');
}
async function batch(projectId=null){
  if(!data.papers.length){message('请先导入论文。',true);return;}
  const paperIds=prompt('输入论文 ID，多个用英文逗号分隔。留空表示本次取消。');
  if(!paperIds)return;
  const who=prompt('请输入负责人 ID；多个负责人用逗号分隔；留空表示未分配。');
  if(who===null)return;
  const papers=paperIds.split(',').map(s=>s.trim()).filter(Boolean),people=who.split(',').map(s=>s.trim()).filter(Boolean);
  const actualPeople=people.length?people:[''];
  const updated=structuredClone(data);let added=0;
  for(const paperId of papers)for(const personId of actualPeople){
    if(updated.records.some(r=>r.paperId===paperId&&r.scope===(projectId?'project':'daily')&&(!projectId||r.projectId===projectId)&&(r.personId||'')===personId))continue;
    updated.records.push({id:crypto.randomUUID(),paperId,scope:projectId?'project':'daily',...(projectId?{projectId}:{}),...(personId?{personId}:{}),status:'todo',tags:[],updatedAt:new Date().toISOString()});added++;
  }
  const errors=validateData(updated);if(errors.length)throw Error(errors.join('\n'));
  await api('/api/save',updated);data=updated;message('批量分配完成：新增 '+added+' 条记录。');render();
}
for(const button of document.querySelectorAll('[data-tab]'))button.addEventListener('click',()=>{tab=button.dataset.tab;$('filter').value='';$('sessionSave')?.remove();$('save').hidden=false;render();});
$('filter').addEventListener('input',render);$('add').onclick=()=>openEdit(null);
$('cancel').onclick=()=>{$('editor').close();$('sessionSave')?.remove();$('save').hidden=false};$('closeNote').onclick=()=>{$('noteEditor').close()};
$('editor').addEventListener('close',()=>{$('sessionSave')?.remove();$('save').hidden=false});
$('importNoteFile').onclick=async()=>{
  try{
    const file=$('noteFile').files[0];if(!file)throw Error('请选择 .md 文件');
    if(!/\.(md|markdown)$/i.test(file.name))throw Error('只支持 Markdown（.md / .markdown）文件');
    if(file.size>2_000_000)throw Error('文件不能超过 2 MB');
    const content=await file.text();
    if($('noteContent').value.trim() && !confirm('导入将替换编辑器当前内容。尚未保存的修改会丢失，确定继续？'))return;
    $('noteContent').value=content;
    $('noteMessage').textContent='已载入 '+file.name+'。点击「保存 Markdown 至文件」后才会写入项目。';
  }catch(e){$('noteMessage').textContent=e.message;}
};
$('save').onclick=()=>save().catch(e=>message(e.message,true));$('remove').onclick=()=>remove().catch(e=>message(e.message,true));
$('saveNote').onclick=()=>saveNote().catch(e=>message(e.message,true));
$('bulkDaily').onclick=()=>batch().catch(e=>message(e.message,true));
$('mergeTags').onclick=async()=>{
 try{
   const before=prompt('要合并的旧标签名称（精确匹配）');if(before===null||!before.trim())return;
   const after=prompt('合并到哪个标签？');if(after===null||!after.trim())return;
   const updated=structuredClone(data);
   const source=before.trim(),target=after.trim();
   let affected=0;
   for(const record of updated.records){
     if(record.tags.includes(source)){record.tags=uniqueTags(record.tags.map(t=>t===source?target:t));affected++;}
   }
   if(!affected)throw Error('未找到该标签');
   if(!confirm('将 '+affected+' 条记录中的「'+source+'」合并为「'+target+'」，确定保存？'))return;
   await api('/api/save',updated);data=updated;render();message('标签合并完成，共修改 '+affected+' 条记录。');
 }catch(e){message(e.message,true)}
};
$('validate').onclick=()=>{const errs=validateData(data);message(errs.length?errs.join('\n'):'数据引用与唯一性校验通过',!!errs.length)};
$('projectImport').onclick=async()=>{
  try{
    const file=$('projectFile').files[0];if(!file)throw Error('请选择论文文件');
    const projectId=$('importProject').value;if(!projectId)throw Error('请选择专项');
    const ext=file.name.toLowerCase(),format=ext.endsWith('.csv')?'csv':ext.endsWith('.bib')||ext.endsWith('.bibtex')?'bib':'json';
    const result=await api('/api/import-project',{projectId,format,content:await file.text(),defaultPersonId:$('importPerson').value});
    await load();message('专项导入完成：新增论文 '+result.addedPapers+'，新增任务 '+result.assigned+'，更新 Session '+result.updatedSessions);
  }catch(e){message(e.message,true);}
};
$('exportProject').onclick=()=>{
  const id=$('importProject').value;if(!id){message('请选择专项',true);return;}
  location.href='/api/export?format=project-csv&project='+encodeURIComponent(id);
};
$('globalImportProject').addEventListener('change',()=>{
  $('globalImportPerson').disabled=!$('globalImportProject').value;
});
$('import').onclick=async()=>{
  try{
    const file=$('file').files[0];if(!file)throw Error('请选择文件');
    const ext=file.name.toLowerCase(),format=ext.endsWith('.csv')?'csv':ext.endsWith('.bib')||ext.endsWith('.bibtex')?'bib':'json';
    const projectId=$('globalImportProject').value;
    const content=await file.text();
    if(format==='json'&&!projectId){
      // Only full backups replace metadata. A JSON array is a regular paper import.
      let parsed;
      try{parsed=JSON.parse(content)}catch{/* The server will report a malformed JSON file. */}
      if(parsed&&!Array.isArray(parsed)&&['papers','people','projects','records','stages'].every(key=>Array.isArray(parsed[key]))
         &&!confirm('完整 JSON 备份将替换现有全部调研数据。确定继续？'))return;
    }
    const result=await api('/api/import',{
      format,content,projectId,
      defaultPersonId:projectId?$('globalImportPerson').value:''
    });
    await load();
    if(result.imported==='full backup')message('完整备份恢复完成。');
    else if(projectId)message('专项导入完成：新增论文 '+result.addedPapers+'，复用论文 '+result.skippedPapers+'，新增任务 '+result.assigned+'，跳过重复任务 '+result.skippedAssignments+'，更新 Session '+result.updatedSessions);
    else message('论文库导入完成：新增论文 '+result.added+'，跳过重复论文 '+result.skipped);
  }catch(e){message(e.message,true)}
};
await load().catch(e=>message(e.message,true));
