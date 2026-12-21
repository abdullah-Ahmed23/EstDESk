'use strict';
const LEAD_PREFIX = 'estimate_desk_lead_v1:';
const ACTIVE_KEY = 'estimate_desk_active_v1';
const STAGES = {draft:'Draft', follow_up:'Follow up', submitted:'Submitted to QA', accepted:'QA accepted', rejected:'QA rejected', not_proceed:'Do not proceed'};
let leadId = null, leadRevision = 0, leadCreated = '', savedSnapshot = '', saveTimer = null;
let storageFailed = false;

function saveMessage(message, failed=false) {
  storageFailed=failed;
  $('saveStatus').textContent=message;
  $('saveStatus').className=failed?'warn red':'hint';
}
function newLeadId(){return crypto.randomUUID()}
function meaningfulLead(){return !!(hasCall()||model.leadRef||model.stage&&model.stage!=='draft')}
function syncLeadFields(){
  $('leadRef').value=model.leadRef||'';
  $('leadStage').value=model.stage||'draft';
}

// Reconstruct trusted application state; never execute or merge arbitrary backup keys.
function validateLeadModel(raw){
  if(!raw||typeof raw!=='object'||Array.isArray(raw))throw new Error('Invalid lead data.');
  const result=blank();
  const text=(value,max=100000)=>{if(typeof value!=='string'||value.length>max)throw new Error('Invalid lead text.');return value};
  for(const key of ['note','st','miles','slot','slotDay','slotStart','callTime','extra'])result[key]=text(raw[key]??'');
  if(!['','CA','OR','WA','Other'].includes(result.st))throw new Error('Invalid state.');
  if(!['','Today','Future day'].includes(result.slotDay))throw new Error('Invalid appointment day.');
  for(const key of ['manual','separate','windowOk'])result[key]=raw[key]===true;
  result.distanceApprox=raw.distanceApprox===true;
  result.leadRef=text(raw.leadRef??'',100);
  result.stage=Object.hasOwn(STAGES,raw.stage)?raw.stage:'draft';
  if(!Array.isArray(raw.projects)||raw.projects.length<1||raw.projects.length>8)throw new Error('Invalid project list.');
  result.projects=raw.projects.map(line=>{
    if(!line||!['',...DB.map(p=>p.id)].includes(line.id))throw new Error('Unknown project.');
    const item=newLine(line.id);
    for(const key of ['qty','lo','hi']){
      if(typeof line[key]!=='string'&&typeof line[key]!=='number')throw new Error('Invalid project quantity or rate.');
      item[key]=text(String(line[key]),100);
    }
    item.confirmed=line.confirmed===true;item.custom=line.custom===true;return item;
  });
  for(const [key] of qaChecks){
    if(raw.flags?.[key]!==undefined&&!['','y','n'].includes(raw.flags[key]))throw new Error('Invalid qualification answer.');
    if(raw.flags?.[key])result.flags[key]=raw.flags[key];
  }
  for(const key of ['st','miles',...qaChecks.map(([k])=>k)])if(raw.overrides?.[key]===true)result.overrides[key]=true;
  for(const project of DB){
    const answers=raw.answers?.[project.id];
    if(answers){
      result.answers[project.id]={};
      project.questions.forEach((_,i)=>{if(answers[i]!==undefined)result.answers[project.id][i]=text(answers[i],10000)});
    }
  }
  const skips=new Set(DB.flatMap(p=>p.questions.map((_,i)=>p.id+':'+i)));
  result.skip=Array.isArray(raw.skip)?raw.skip.filter(s=>skips.has(s)):[];
  result.parsed=extract(result.note);result.example=-1;
  return result;
}
function validateLeadRecord(raw){
  if(raw?.version!==1||typeof raw.id!=='string'||!/^[a-zA-Z0-9-]{1,80}$/.test(raw.id)||!Number.isSafeInteger(raw.revision)||raw.revision<1)throw new Error('Invalid lead record.');
  for(const key of ['createdAt','updatedAt'])if(typeof raw[key]!=='string'||!Number.isFinite(Date.parse(raw[key])))throw new Error('Invalid lead date.');
  return {version:1,id:raw.id,revision:raw.revision,createdAt:raw.createdAt,updatedAt:raw.updatedAt,model:validateLeadModel(raw.model)};
}
function readLeads(){
  const records=[];
  for(let i=0;i<localStorage.length;i++){
    const key=localStorage.key(i);
    if(key?.startsWith(LEAD_PREFIX))records.push(validateLeadRecord(JSON.parse(localStorage.getItem(key))));
  }
  return records.sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt));
}
function saveActiveLead(){
  clearTimeout(saveTimer);commitNotes();
  if(!meaningfulLead())return true;
  const snapshot=JSON.stringify(model);
  if(snapshot===savedSnapshot&&!storageFailed)return true;
  try{
    const id=leadId||newLeadId();
    const previous=localStorage.getItem(LEAD_PREFIX+id);
    if(leadId&&(!previous||JSON.parse(previous).revision!==leadRevision))throw new Error('This lead changed in another tab. Use Save as copy to keep your edits.');
    const now=new Date().toISOString();
    const record={version:1,id,revision:leadRevision+1,createdAt:leadCreated||now,updatedAt:now,model};
    localStorage.setItem(LEAD_PREFIX+id,JSON.stringify(record));
    leadId=id;leadRevision=record.revision;leadCreated=record.createdAt;savedSnapshot=snapshot;
    try{localStorage.setItem(ACTIVE_KEY,id)}catch{}
    saveMessage('Saved on this device · '+new Date(now).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'}));
    return true;
  }catch(error){saveMessage('Not saved: '+(error.message||'Browser storage unavailable. Export a backup.'),true);return false}
}
function queueLeadSave(){
  clearTimeout(saveTimer);
  saveMessage('Unsaved changes…',storageFailed);
  saveTimer=setTimeout(saveActiveLead,600);
}
function beforeLeadReset(){return saveActiveLead()}
function afterLeadReset(){
  leadId=null;leadRevision=0;leadCreated='';savedSnapshot='';
  model.leadRef='';model.stage='draft';syncLeadFields();
  try{localStorage.removeItem(ACTIVE_KEY)}catch{}
  saveMessage('New lead · saves automatically');
}
function loadLead(id){
  if(!saveActiveLead())return;
  try{
    const record=validateLeadRecord(JSON.parse(localStorage.getItem(LEAD_PREFIX+id)));
    model=record.model;leadId=record.id;leadRevision=record.revision;leadCreated=record.createdAt;
    savedSnapshot=JSON.stringify(model);inputNotes=false;clearTimeout(liveTimer);activeProject='';ownerAddress='';ownerDistance=null;
    $('notes').value=model.note;syncLeadFields();render();tab('call');
    try{localStorage.setItem(ACTIVE_KEY,id)}catch{}
    saveMessage('Saved lead opened');
  }catch(error){saveMessage('Could not open lead: '+error.message,true)}
}
function readinessFor(state){
  const previous=model;
  try{model=state;return review(state).decision}finally{model=previous}
}
function renderLeadList(){
  try{
    const query=$('leadSearch').value.trim().toLowerCase(),stage=$('leadFilter').value;
    const all=readLeads(),rows=all.filter(row=>{
      const s=row.model,names=s.projects.filter(l=>l.id).map(l=>byId(l.id).name).join(' ');
      return (!stage||s.stage===stage)&&(!query||(s.leadRef+' '+s.note+' '+names).toLowerCase().includes(query));
    });
    $('leadList').innerHTML=rows.length?'<p class="meta">'+rows.length+' of '+all.length+' leads</p><div class="bankgrid" style="margin-top:14px">'+rows.map(row=>{
      const s=row.model,names=s.projects.filter(l=>l.id).map(l=>byId(l.id).name).join(' + '),decision=readinessFor(s);
      return '<article class="pad"><div class="row"><h2>'+E(s.leadRef||names||'Untitled lead')+'</h2><span class="tag blue">'+E(STAGES[s.stage])+'</span></div><p class="sub">'+E(names||'Scope pending')+' · '+E(s.st||'State pending')+'</p><p style="margin-top:10px;overflow-wrap:anywhere">'+E(s.note.slice(0,180)||'No call notes yet')+'</p><p class="meta" style="margin-top:10px">'+E(decision)+' · Updated '+E(new Date(row.updatedAt).toLocaleString())+'</p><div class="actions" style="margin-top:12px"><button class="primary" data-lead="open" data-id="'+E(row.id)+'">Open lead</button><button class="outline" data-lead="delete" data-id="'+E(row.id)+'">Delete</button></div></article>';
    }).join('')+'</div>':'<article class="pad"><h2>'+ (all.length?'No matching leads':'No saved leads yet')+'</h2><p class="sub">'+(all.length?'Try another search or status.':'Start a call and enter project details. Your lead saves automatically.')+'</p></article>';
  }catch(error){$('leadList').textContent='Could not read saved leads. Existing records have not been changed. '+error.message}
}
function downloadLeadBackup(){
  commitNotes();
  try{
    const records=readLeads();
    // Include current unsaved edits even when a quota error prevents autosave.
    if(meaningfulLead()){
      const now=new Date().toISOString(),id=leadId||newLeadId();
      const current={version:1,id,revision:Math.max(1,leadRevision),createdAt:leadCreated||now,updatedAt:now,model};
      const index=records.findIndex(row=>row.id===id);if(index<0)records.push(current);else records[index]=current;
    }
    const file={format:'estimate-desk-backup',version:1,exportedAt:new Date().toISOString(),leads:records};
    const link=document.createElement('a');link.href=URL.createObjectURL(new Blob([JSON.stringify(file,null,2)],{type:'application/json'}));
    link.download='estimate-desk-leads-'+new Date().toISOString().slice(0,10)+'.json';link.click();setTimeout(()=>URL.revokeObjectURL(link.href),1000);
    flash('Backup exported. Keep it in an approved location.');
  }catch(error){saveMessage('Backup failed: '+error.message,true)}
}
function importLeadBackup(text){
  if(text.length>10000000)throw new Error('Backup is larger than 10 MB.');
  const backup=JSON.parse(text);
  if(backup.format!=='estimate-desk-backup'||backup.version!==1||!Array.isArray(backup.leads)||backup.leads.length>1000)throw new Error('Not an Estimate Desk backup.');
  const records=backup.leads.map(validateLeadRecord); // Validate all before writing any.
  const written=[];
  try{
    for(const row of records){
      // Import copies, preserving existing records and avoiding accidental overwrites.
      row.id=newLeadId();row.revision=1;
      const key=LEAD_PREFIX+row.id;localStorage.setItem(key,JSON.stringify(row));written.push(key);
    }
  }catch(error){for(const key of written){try{localStorage.removeItem(key)}catch{}}throw new Error('Import could not be saved. Check available browser storage.');}
  return records.length;
}

document.addEventListener('input',event=>{
  if(event.target.id==='leadSearch'){renderLeadList();return}
  if(event.target.id==='leadRef'){model.leadRef=event.target.value;topLabel()}
  if(event.target.closest?.('#call')&&!['response','anyanswer','copyarea','ownerAddress'].includes(event.target.id))queueLeadSave();
});
document.addEventListener('change',event=>{
  if(event.target.id==='leadFilter'){renderLeadList();return}
  if(event.target.id==='leadStage')model.stage=event.target.value;
  if(event.target.closest?.('#call'))queueLeadSave();
});
document.addEventListener('click',event=>{
  const button=event.target.closest('button');if(!button)return;
  const {lead:action,id}=button.dataset;
  if(!action){if(button.dataset.act)queueLeadSave();return}
  if(action==='save')saveActiveLead();
  if(action==='copy'){
    leadId=null;leadRevision=0;leadCreated='';savedSnapshot='';
    if(saveActiveLead())flash('Saved as a separate lead.');
  }
  if(action==='open')loadLead(id);
  if(action==='export')downloadLeadBackup();
  if(action==='import')$('leadBackupFile').click();
  if(action==='delete')modal('Delete saved lead?','<p>This removes the lead from this browser. Export a backup first if you need a copy.</p><div class="actions"><button class="primary" data-lead="deleteConfirm" data-id="'+E(id)+'">Delete lead</button>'+btn('dismiss','Cancel','outline')+'</div>');
  if(action==='deleteConfirm'){
    try{
      localStorage.removeItem(LEAD_PREFIX+id);
      if(id===leadId){clearTimeout(saveTimer);model=blank();$('notes').value='';afterLeadReset();render()}
      $('dialog').close();renderLeadList();
    }catch(error){flash('Could not delete the lead. '+error.message)}
  }
});
$('leadBackupFile').addEventListener('change',async event=>{
  const file=event.target.files?.[0];if(!file)return;
  try{
    if(file.size>10000000)throw new Error('Backup is larger than 10 MB.');
    const count=importLeadBackup(await file.text());renderLeadList();flash(count+' leads imported as copies.');
  }catch(error){flash('Import failed: '+error.message)}finally{event.target.value=''}
});
window.addEventListener('beforeunload',event=>{
  if(!saveActiveLead()){event.preventDefault();event.returnValue=''}
});
window.addEventListener('pagehide',()=>saveActiveLead());
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden')saveActiveLead()});
window.addEventListener('storage',event=>{
  if(event.key?.startsWith(LEAD_PREFIX)){
    if(event.key===LEAD_PREFIX+leadId)saveMessage('This lead changed in another tab. Reopen it or use Save as copy.',true);
    if(!$('leads').hidden)renderLeadList();
  }
});

try{
  const last=localStorage.getItem(ACTIVE_KEY);
  if(last&&localStorage.getItem(LEAD_PREFIX+last))loadLead(last);
  else afterLeadReset();
}catch{saveMessage('Browser storage is unavailable. Export a backup before closing.',true)}
