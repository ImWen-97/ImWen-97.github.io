// Shared data rules for the local research manager. No network or database required.
export const statuses = ['todo', 'reading', 'done'];
export const cleanDOI = input => String(input ?? '').trim().replace(/^https?:\/\/(?:dx\.)?doi\.org\//i, '').replace(/^doi:\s*/i, '').toLowerCase();
export const cleanTitle = input => String(input ?? '').normalize('NFKC').toLowerCase().replace(/[\p{P}\p{S}\s]+/gu, '');
export const uniqueTags = tags => [...new Set((Array.isArray(tags) ? tags : String(tags || '').split(/[,，;；]/)).map(t => String(t).trim()).filter(Boolean))];
export const emptyData = () => ({ papers: [], people: [], projects: [], records: [], stages: [] });
const text = v => typeof v === 'string' && v.trim().length > 0;
const validID = v => typeof v === 'string' && /^[a-zA-Z0-9_-]{1,100}$/.test(v);
const array = v => Array.isArray(v);
export const recordKey = r => [r.paperId, r.scope, r.scope === 'project' ? r.projectId : '', r.personId || ''].join('|');
export function validateData(data) {
  const errors = [];
  for (const name of ['papers', 'people', 'projects', 'records', 'stages']) if (!array(data?.[name])) errors.push(name + ' must be an array');
  if (errors.length) return errors;
  const index = {};
  for (const name of ['papers', 'people', 'projects', 'records', 'stages']) {
    const seen = new Set();
    index[name] = new Set();
    for (const [i, item] of data[name].entries()) {
      if (!item || !validID(item.id)) errors.push(name + '[' + i + '] invalid id');
      else { if (seen.has(item.id)) errors.push(name + ': duplicate id ' + item.id); seen.add(item.id); index[name].add(item.id); }
    }
  }
  const dois = new Set(), titles = new Set();
  for (const [i,p] of data.papers.entries()) {
    if (!text(p.title)) errors.push('papers[' + i + '] missing title');
    if (p.titleZh !== undefined && typeof p.titleZh !== 'string') errors.push('papers[' + i + '] Chinese title must be string');
    if (p.authors !== undefined && !array(p.authors)) errors.push('papers[' + i + '] authors must be array');
    if (p.year !== undefined && p.year !== null && (!Number.isInteger(p.year) || p.year < 1800 || p.year > 2200)) errors.push('papers[' + i + '] invalid year');
    const doi = cleanDOI(p.doi), title = cleanTitle(p.title);
    if (doi && dois.has(doi)) errors.push('duplicate DOI: ' + doi);
    if (title && titles.has(title)) errors.push('duplicate title: ' + p.title);
    if (doi) dois.add(doi); if (title) titles.add(title);
  }
  for (const p of data.people) if (!text(p.name)) errors.push('person missing name: ' + p.id);
  for (const p of data.projects) {
    if (!text(p.title)) errors.push('project missing title: ' + p.id);
    if (!['conference','journal','topic'].includes(p.kind)) errors.push('project kind invalid: ' + p.id);
    if (!array(p.memberIds) || p.memberIds.some(id => !index.people.has(id))) errors.push('project memberIds invalid: ' + p.id);
    if (p.deadline && !/^\d{4}-\d{2}-\d{2}$/.test(p.deadline)) errors.push('project deadline invalid: ' + p.id);
    // Sessions belong to a project + paper, not the global paper or individual assignee.
    if (p.paperSessions !== undefined) {
      if (!p.paperSessions || typeof p.paperSessions !== 'object' || Array.isArray(p.paperSessions))
        errors.push('project paperSessions invalid: ' + p.id);
      else for (const [paperId, session] of Object.entries(p.paperSessions)) {
        if (!index.papers.has(paperId)) errors.push('project session paper missing: ' + p.id + '/' + paperId);
        if (typeof session !== 'string' || !session.trim() || session.length > 200 || session !== session.trim())
          errors.push('project session name invalid: ' + p.id + '/' + paperId);
      }
    }
  }
  const seenRecords = new Set();
  for (const r of data.records) {
    if (!index.papers.has(r.paperId)) errors.push('record paper missing: ' + r.id);
    if (r.personId && !index.people.has(r.personId)) errors.push('record person missing: ' + r.id);
    if (!['daily', 'project'].includes(r.scope)) errors.push('record scope invalid: ' + r.id);
    if (r.scope === 'project' && !index.projects.has(r.projectId)) errors.push('record project missing: ' + r.id);
    if (r.scope === 'daily' && r.projectId) errors.push('daily record has projectId: ' + r.id);
    if (!statuses.includes(r.status)) errors.push('record status invalid: ' + r.id);
    if (!array(r.tags)) errors.push('record tags invalid: ' + r.id);
    const key = recordKey(r);
    if (seenRecords.has(key)) errors.push('duplicate assignment: ' + key);
    seenRecords.add(key);
  }
  const seenStages = new Set();
  for (const s of data.stages) {
    if (!index.projects.has(s.projectId) || !index.people.has(s.personId)) errors.push('stage reference invalid: ' + s.id);
    const key = s.projectId + '|' + s.personId;
    if (seenStages.has(key)) errors.push('duplicate stage: ' + key);
    seenStages.add(key);
  }
  return errors;
}
export function progress(records) {
  const total = records.length;
  const done = records.filter(r => r.status === 'done').length;
  return { total, done, percent: total ? Math.round(done * 100 / total) : 0 };
}
export function mergePapers(existing, incoming) {
  const result = existing.map(p => ({ ...p }));
  const byDoi = new Map(), byTitle = new Map();
  result.forEach((p,i) => { if (cleanDOI(p.doi)) byDoi.set(cleanDOI(p.doi), i); byTitle.set(cleanTitle(p.title), i); });
  let added = 0, skipped = 0;
  for (const input of incoming) {
    if (!input || !text(input.title)) { skipped++; continue; }
    const doi = cleanDOI(input.doi), title = cleanTitle(input.title);
    if ((doi && byDoi.has(doi)) || byTitle.has(title)) { skipped++; continue; }
    const paper = { id: (typeof input.id === 'string' && validID(input.id) && !result.some(p => p.id === input.id)) ? input.id : crypto.randomUUID(), title: String(input.title).trim(), titleZh: String(input.titleZh || '').trim(), authors: Array.isArray(input.authors) ? input.authors.map(String) : String(input.authors || '').split(/\s+and\s+|;/i).map(x => x.trim()).filter(Boolean), venue: String(input.venue || input.journal || input.booktitle || ''), year: input.year ? Number(input.year) : null, doi, abstract: String(input.abstract || ''), paperUrl: String(input.paperUrl || input.url || ''), codeUrl: String(input.codeUrl || '') };
    result.push(paper); if (doi) byDoi.set(doi,result.length-1); byTitle.set(title,result.length-1); added++;
  }
  return { papers: result, added, skipped };
}
export function parseCSV(source) {
  const rows=[]; let row=[],cell='',quoted=false;
  for (let i=0;i<source.length;i++){
    const c=source[i];
    if(c === '"' && quoted && source[i+1] === '"'){cell+='"';i++;}
    else if(c === '"') quoted=!quoted;
    else if(c === ',' && !quoted){row.push(cell);cell='';}
    else if((c === '\n'||c==='\r') && !quoted){if(c==='\r'&&source[i+1]==='\n')i++;row.push(cell);if(row.some(Boolean))rows.push(row);row=[];cell='';}
    else cell+=c;
  }
  row.push(cell);if(row.some(Boolean))rows.push(row);
  const header=(rows.shift()||[]).map(x=>x.trim().replace(/^\uFEFF/,''));
  return rows.map(line=>Object.fromEntries(header.map((key,i)=>[key,line[i]||''])));
}
export function toCSV(papers) {
  const fields=['id','title','titleZh','authors','venue','year','doi','abstract','paperUrl','codeUrl'];
  const esc = val => '"' + String(Array.isArray(val) ? val.join('; ') : (val ?? '')).replaceAll('"','""') + '"';
  return [fields.join(','),...papers.map(p=>fields.map(f=>esc(p[f])).join(','))].join('\r\n')+'\r\n';
}
// Brace-balanced BibTeX parsing (supports nested braces and quoted values).
export function parseBibTeX(src) {
  const found=[];const entry=/@([a-zA-Z]+)\s*\{/g;let m;
  while((m=entry.exec(src))){
    if(m[1].toLowerCase()==='comment'||m[1].toLowerCase()==='string'||m[1].toLowerCase()==='preamble') continue;
    let i=entry.lastIndex, depth=1, payload='';
    for(;i<src.length && depth;i++){if(src[i]==='{')depth++;else if(src[i]==='}')depth--;if(depth)payload+=src[i];}
    entry.lastIndex=i;
    const keyEnd=payload.indexOf(',');if(keyEnd<0)continue;
    const fields={}, body=payload.slice(keyEnd+1);
    let pos=0;
    while(pos<body.length){
      const fm=/\s*,?\s*([a-zA-Z][\w-]*)\s*=\s*/y;fm.lastIndex=pos;const f=fm.exec(body);
      if(!f)break;pos=fm.lastIndex;
      let value='';
      if(body[pos]==='{'){let level=1;pos++;while(pos<body.length&&level){const c=body[pos++];if(c==='{')level++;else if(c==='}')level--;if(level)value+=c;}}
      else if(body[pos]==='"'){pos++;while(pos<body.length&&body[pos]!=='"')value+=body[pos++];pos++;}
      else {while(pos<body.length&&body[pos]!==',')value+=body[pos++];value=value.trim();}
      fields[f[1].toLowerCase()]=value.trim();
    }
    found.push({title:fields.title||'',titleZh:fields.titlezh||'',authors:(fields.author||'').split(/\s+and\s+/i).filter(Boolean),venue:fields.booktitle||fields.journal||'',year:fields.year?Number(fields.year):null,doi:fields.doi||'',abstract:fields.abstract||'',paperUrl:fields.url||'',codeUrl:fields.code||'',session:fields.session||''});
  }
  return found;
}
export function toBibTeX(papers) {
  return papers.map((p,i)=>'@article{paper'+(i+1)+',\n'+[
    ['title',p.title],['titleZh',p.titleZh],['author',(p.authors||[]).join(' and ')],['journal',p.venue],['year',p.year],['doi',p.doi],['abstract',p.abstract],['url',p.paperUrl]
  ].filter(([,v])=>v).map(([k,v])=>'  '+k+' = {'+String(v).replaceAll(/[{}]/g,'')+'}').join(',\n')+'\n}').join('\n\n')+'\n';
}


// Session names are optional and may be shared by papers only within the same project.
export const normalizeSession = name => String(name ?? '').trim().replace(/\s+/g, ' ');
export const sessionForPaper = (project, paperId) => project?.paperSessions?.[paperId] || '';
export const sessionSort = (a, b) => a.localeCompare(b, 'zh-CN', {numeric: true, sensitivity: 'base'});

export function importProjectPapers(data, {projectId, rows, defaultPersonId = ''}) {
  const project = data.projects.find(x => x.id === projectId);
  if (!project) throw Error('Unknown project');
  if (!Array.isArray(rows)) throw Error('Expected a list of papers');
  if (rows.some(row => !row || typeof row.title !== 'string' || !row.title.trim()))
    throw Error('Every imported row must include a paper title');
  const result = mergePapers(data.papers, rows);
  const updated = {
    ...data,
    papers: result.papers,
    projects: data.projects.map(p => p.id === projectId ? {
      ...p, paperSessions: { ...(p.paperSessions || {}) }
    } : p),
    records: [...data.records],
  };
  const target = updated.projects.find(p => p.id === projectId);
  const byDoi = new Map(updated.papers.filter(p => cleanDOI(p.doi)).map(p => [cleanDOI(p.doi), p.id]));
  const byTitle = new Map(updated.papers.map(p => [cleanTitle(p.title), p.id]));
  const sessionInImport = new Map();
  let assigned = 0, skippedAssignments = 0, updatedSessions = 0;
  for (const row of rows) {
    const paperId = byDoi.get(cleanDOI(row.doi)) || byTitle.get(cleanTitle(row.title));
    if (!paperId) throw Error('Could not match imported paper: ' + row.title);
    const session = normalizeSession(row.session);
    if (session) {
      if (session.length > 200) throw Error('Session name too long: ' + session);
      const seen = sessionInImport.get(paperId);
      if (seen && seen !== session) throw Error('Conflicting Sessions for paper: ' + row.title);
      sessionInImport.set(paperId, session);
      if (target.paperSessions[paperId] !== session) {
        target.paperSessions[paperId] = session;
        updatedSessions++;
      }
    }
    const rawPeople = row.personIds || row.personId || defaultPersonId;
    const people = String(rawPeople ?? '').split(/[;,，；]/).map(p => p.trim()).filter(Boolean);
    const assignees = [...new Set(people.length ? people : [''])];
    const status = String(row.status || 'todo').trim();
    const tags = uniqueTags(row.tags || '');
    for (const personId of assignees) {
      if (updated.records.some(r => r.scope === 'project' && r.projectId === projectId && r.paperId === paperId && (r.personId || '') === personId)) {
        skippedAssignments++; continue;
      }
      updated.records.push({
        id: crypto.randomUUID(), scope: 'project', projectId, paperId,
        ...(personId ? {personId} : {}), status, tags, updatedAt: new Date().toISOString(),
      });
      assigned++;
    }
  }
  const errors = validateData(updated);
  if (errors.length) throw Error(errors.join('; '));
  return {data: updated, addedPapers: result.added, skippedPapers: result.skipped, assigned, skippedAssignments, updatedSessions};
}

export function toProjectCSV(data, projectId) {
  const project = data.projects.find(p => p.id === projectId);
  if (!project) throw Error('Unknown project');
  const byId = new Map(data.papers.map(p => [p.id, p]));
  const fields = ['title','titleZh','authors','venue','year','doi','abstract','paperUrl','codeUrl','session','personId','status','tags'];
  const quote = value => '"' + String(Array.isArray(value) ? value.join('; ') : (value ?? '')).replaceAll('"','""') + '"';
  const rows = data.records.filter(r => r.scope === 'project' && r.projectId === projectId).map(r => {
    const p = byId.get(r.paperId);
    return {...p, session: sessionForPaper(project, r.paperId), personId: r.personId || '', status: r.status, tags: r.tags};
  });
  return [fields.join(','), ...rows.map(row => fields.map(f => quote(row[f])).join(','))].join('\r\n') + '\r\n';
}
