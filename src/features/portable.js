import { state } from '../core/state.js';
import { $, esc, icon, toast } from '../core/dom.js';
import { bytesFrom64, fileDate, fileName, fullDate, normalized, saveFile, titleOf, uid } from '../core/utils.js';
import { drawBody, parseNoteFrontmatter } from './markdown.js';
import { ask, dialog, dialogRow } from '../ui/modal.js';
import { bootstrap, fileMax, libraryBytes, libraryMax, normalizeData, persist, portableData } from '../core/storage.js';
import { modal } from '../core/env.js';
import { sameFiles } from './attachments.js';
import { leaveEdit, newNote, viewNotes } from '../ui/actions.js';
import { prefs, writePrefs } from '../core/prefs.js';
import { forgetQA } from './desk.js';
import { renderNav } from './search.js';
import { renderList } from '../ui/list.js';
export function exportHtml(n){
  if(!n)return;
  const title=esc(titleOf(n)),root=document.createElement('div');
  drawBody({...n,deleted:true},root);
  root.querySelectorAll('button').forEach(el=>el.replaceWith(el.textContent));
  root.querySelectorAll('svg').forEach(el=>el.remove());
  root.querySelectorAll('input').forEach(el=>el.disabled=true);
  const doc=`<!doctype html><html lang="zh-CN"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<meta name="referrer" content="no-referrer"><title>${title}</title>
<style>
body{max-width:760px;margin:clamp(20px,6vw,65px) auto;padding:0 6vw 40px;font:17px/1.95 -apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif;color:#263650;background:#fff;overflow-wrap:anywhere}
header{border-bottom:1px solid #dce3ef;padding-bottom:12px;margin-bottom:24px}
h1,h2,h3,h4{line-height:1.45;color:#17213a;break-after:avoid}
header h1{font-size:clamp(25px,5vw,36px);margin:0 0 9px}time{color:#63738f;font-size:13px}
pre,code,th{background:#f3f6fa}pre{padding:14px 16px;border-radius:10px;overflow:auto}code{padding:.12em .35em;border-radius:5px;font-size:.9em}
blockquote{margin:1em 0;padding:.15em 1.3em;border-left:3px solid #7798ff;background:#f0f4ff}
a{color:#3756d2;text-underline-offset:4px}
.table-scroll{overflow:auto}table{border-collapse:collapse;width:100%}th,td{padding:.35em .65em;border:1px solid #dce3ef}
.plaintext{white-space:pre-wrap}input{accent-color:#4565e2}
@media print{body{color:#111;max-width:none;font-size:11pt;padding:0;margin:0}pre{white-space:pre-wrap}tr,blockquote{break-inside:avoid}}
</style></head><body><article><header><h1>${title}</h1><time>${esc(fullDate(n.updated))}</time></header>
<div class="${root.classList.contains('plaintext')?'plaintext':'content'}">${root.innerHTML}</div></article></body></html>`;
  saveFile(fileName(titleOf(n))+' · 阅读版.html',doc,'text/html;charset=utf-8');
}

export function exportNote(n){
  const md=n.format==='md';
  const title=titleOf(n);
  const body=md&&!parseNoteFrontmatter(n.body)?'# '+title+'\n\n'+n.body:n.body;
  saveFile(fileName(title)+(md?'.md':'.txt'),body,md?'text/markdown;charset=utf-8':'text/plain;charset=utf-8');
}

export function showBackup(){
  const active=state.data.notes.filter(n=>!n.deleted).length;
  const label=active+' 篇笔记，'+state.data.folders.length+' 个文件夹，回收站中有 '+(state.data.notes.length-active)+' 篇笔记。';
  dialog('导入与备份',`<p class="desc first">${esc(label)}</p>
    ${bootstrap.hosted?dialogRow('ShieldCheck','本地存储与隐私','查看资料保存位置和离线缓存状态','local-info'):''}
    ${dialogRow('FileUp','导入资料文件','文档、表格、演示、图片、音视频及其他附件','import')}
    ${dialogRow('NotepadText','迁移 offline-notes','读取原版笔记或选取其 JSON 数据','legacy-import')}
    ${dialogRow('FolderOpen','恢复 JSON 备份','合并到当前知识库，或使用备份替换已有数据','restore-file')}
    <hr>
    ${dialogRow('Download','导出 JSON 备份','保存全部笔记、附件、录音、文件夹与回收站','export-json')}
    ${dialogRow('FileCode2','导出离线 HTML 副本','将应用与当前全部数据打包，可在另一台电脑打开','portable')}
    <p class="info-box">${icon('ShieldCheck',17)}<span>${state.storage==='memory'?'当前更改仅临时保留，请立即导出备份。':'更改保存在此浏览器中，原文件不会自动更新。'}清理浏览器数据或换设备前请先导出，备份文件未经加密。</span></p>`,'',null,'wide');
}

export async function exportLibrary(portable){
  if(state.importing)return;
  state.importing=true;
  dialog('正在生成备份','<p class="desc first">正在打包笔记、附件和录音，请稍候…</p>');
  $('#dialog header button').hidden=true;
  try{
    const snapshot=await portableData();
    saveLibraryFile(portable,snapshot);
  }catch{dialog('备份失败','<p>无法打包附件。请检查可用内存后重试。原数据已保留。</p>','关闭')}
  finally{state.importing=false}
}

export function saveLibraryFile(portable,snapshot){
  if(portable){
    const json=JSON.stringify({lib:uid(),data:snapshot,...(bootstrap.research?{research:bootstrap.research}:{})}).replace(/</g,'\\u003c').replace(/>/g,'\\u003e').replace(/&/g,'\\u0026');
    const page=state.appSource.replace(/(<script id="library" type="application\/json">)[\s\S]*?(?=<\/script>)/,(_,start)=>start+json);
    if(!page.includes(json)){modal.close();toast('生成副本失败，请导出 JSON 备份。','warn');return}
    saveFile((bootstrap.research?'知屿个人科研助手-':'知屿知识库-')+fileDate()+'.html',page,'text/html;charset=utf-8');
  }else{
    saveFile('知屿备份-'+fileDate()+'.json',JSON.stringify({...snapshot,exportedAt:new Date().toISOString()},null,2),'application/json;charset=utf-8');
  }
  modal.close();toast('已生成'+(portable?'离线副本':'完整备份')+'，请检查下载文件');
}

export function mergeLibrary(other){
  const map=new Map();
  const folders=state.data.folders.slice(),notes=state.data.notes.slice();
  for(const f of other.folders){
    let dest=folders.find(x=>x.name===f.name);
    if(!dest){dest={...f,id:uid()};folders.push(dest)}
    map.set(f.id,dest.id);
  }
  // Reuse existing identical records, reserve fresh IDs for collisions, and
  // resolve saved Q&A links against the destination IDs, not the source library.
  const used=new Set(notes.map(n=>n.id)),ids=new Map(),pending=[];
  for(const n of other.notes){
    let id=n.id;
    while(used.has(id))id=uid();
    ids.set(n.id,id);used.add(id);
  }
  const translate=n=>n.format!=='md'?n.body:n.body.replace(/\]\(zhiyu:([a-zA-Z0-9_-]{1,100})\)/g,
    (link,id)=>ids.has(id)?'](zhiyu:'+ids.get(id)+')':link);
  const linked=n=>n.format==='md'&&n.body.includes('](zhiyu:');
  for(const n of other.notes.slice().sort((a,b)=>Number(linked(a))-Number(linked(b))||a.created-b.created)){
    const folder=map.get(n.folder)||'',body=translate(n);
    const existing=notes.find(m=>m.title===n.title&&m.body===body&&m.folder===folder&&m.cover===n.cover&&
      JSON.stringify(m.tags)===JSON.stringify(n.tags)&&m.star===n.star&&m.pin===n.pin&&!!m.deleted===!!n.deleted&&m.format===n.format&&sameFiles(m,n));
    if(existing){ids.set(n.id,existing.id);continue}
    const dest={...n,id:ids.get(n.id),body,folder,sample:false};
    notes.push(dest);pending.push([n,dest]);
  }
  for(const [n,dest] of pending)dest.body=translate(n);
  const added=pending.length;
  if(libraryBytes(notes)>libraryMax)throw Error('合并后附件将超过 200 MB，请先整理已有附件。');
  const order={...state.data.order};
  for(const scope of ['notes','papers']){
    const incoming=other.order?.[scope];
    if(!incoming?.length)continue;
    const prior=order[scope]||[];
    const addedIds=new Set(pending.map(([,n])=>n.id));
    const translated=incoming.map(id=>ids.get(id)).filter(id=>addedIds.has(id));
    order[scope]=[...new Set([...prior,...translated])];
  }
  state.data={version:1,folders,notes,order};
  return added;
}

export async function restoreJSON(f){
  if(!f)return;
  try{
    const loaded=normalizeData(JSON.parse((await f.text()).replace(/^\uFEFF/,'')));
    if(libraryBytes(loaded.notes)>libraryMax)throw Error('备份中的附件超过 200 MB。');
    const ready=replace=>{
      leaveEdit();let count;
      if(replace){
        state.data=loaded;count=state.data.notes.length;
        if(state.data.order.notes?.length)prefs.sort='manual';
        if(state.data.order.papers?.length)prefs.paperSort='manual';
      }
      else try{count=mergeLibrary(loaded)}catch(e){dialog('无法合并','<p>'+esc(e.message)+'</p>','关闭');return false}
      forgetQA();persist([],[],true);prefs.last='';writePrefs();viewNotes();
      toast(replace?'已恢复 '+count+' 篇笔记':'已合并 '+count+' 篇新笔记');
    };
    dialog('恢复备份',`<p class="desc first">${esc(f.name)} 包含 ${loaded.notes.length} 篇笔记（含回收站）和 ${loaded.folders.length} 个文件夹。</p>
      <label class="radio-option"><input type="radio" name="restore-mode" value="merge" checked><span><b>合并到当前知识库</b><small>保留现有笔记，跳过内容与属性相同的副本。</small></span></label>
      <label class="radio-option"><input type="radio" name="restore-mode" value="replace"><span><b>替换当前知识库</b><small>清除当前内容，完整恢复所选备份。</small></span></label>`,'继续',()=>{
      if($('[name="restore-mode"]:checked').value==='merge')return ready(false);
      ask('确认替换全部数据？','当前 '+state.data.notes.length+' 篇笔记（含回收站）将被备份内容替换。请确认已另存需要保留的更改，此操作无法撤销。','替换全部数据',()=>ready(true),true);
      return false;
    });
  }catch(e){
    dialog('无法恢复备份','<p class="question">'+esc(e instanceof SyntaxError?'文件不是有效的 JSON 备份。':e.message)+' 当前知识库没有改变。</p>','知道了');
  }
}

export function showLegacyImport(){
  const STORE='offline-notes-v1';
  const now=Date.now();
  function legacyTitle(body){
    // Use the first non-blank line without splitting large documents into arrays.
    let line=(body.trimStart().split(/\r?\n/,1)[0]||'').slice(0,240);
    line=line.replace(/^#{1,6}\s+/,'').replace(/^\s*[-*+]\s+/,'')
      .replace(/^\s*\d+\.\s+/,'').replace(/^\s*>\s?/,'').replace(/[*_`]/g,'');
    return [...line.trim()].slice(0,96).join('')||'无标题笔记';
  }
  function time(value,fallback){
    if(typeof value==='string'&&/^\d+$/.test(value))value=Number(value);
    return Number.isFinite(value)&&value>0&&value<8.64e15?value:fallback;
  }
  function sanitizeNote(n){
    if(!n||typeof n.body!=='string'||!n.body.trim())return null;
    const created=time(n.created,time(n.updated,now));
    return {title:legacyTitle(n.body),body:n.body,created,updated:time(n.updated,created),
      format:'md',visited:0,deleted:0,star:false,pin:false,sample:false,cover:'',tags:[],attachments:[]};
  }
  const names=new Set(state.data.folders.map(f=>normalized(f.name)));
  let folderName='Offline Notes';
  for(let i=2;names.has(normalized(folderName));i++)folderName='Offline Notes '+i;
  let rows=[],active=null,request=0;
  dialog('从 Offline Notes 迁移',`
    <p class="desc first">从当前浏览器读取原版笔记，或选择原版的 JSON 数据。单篇 .md 文件可通过“导入资料文件”添加。</p>
    <div class="row-controls">
      <button type="button" class="outlined" id="legacy-browser">${icon('HardDrive',16)}本机数据</button>
      <button type="button" class="outlined" id="legacy-pick">${icon('FileUp',16)}选择 JSON</button>
      <input type="file" id="legacy-file" accept=".json,application/json" hidden>
    </div>
    <p id="legacy-status" class="desc" role="status"></p>
    <div id="legacy-preview" class="file-list" hidden></div>
    <p class="info-box">${icon('ShieldCheck',16)}<span>确认后，新笔记将放入独立文件夹“${esc(folderName)}”。原始内容保留在本机，已有笔记不会被覆盖。正文完全相同的笔记会跳过，包括回收站中的副本。</span></p>`,
    '确认导入',commit,'wide');
  const file=$('#legacy-file'),status=$('#legacy-status'),list=$('#legacy-preview');
  const submit=modal.querySelector('button[type="submit"]');
  function reset(message){
    rows=[];active=null;
    list.hidden=true;list.replaceChildren();
    status.textContent=message;
    submit.disabled=true;submit.textContent='确认导入';
  }
  function preview(raw,source){
    let input;
    try{
      input=JSON.parse(raw.replace(/^\uFEFF/,''));
      if(typeof input?.[STORE]==='string')input=JSON.parse(input[STORE]);
    }catch{return reset('无法读取 JSON，请选择原版 Offline Notes 数据。')}
    if(input?.folders||input?.version){
      return reset('如果是知屿备份，请返回“导入与备份”，选择“恢复 JSON 备份”。');
    }
    const notes=Array.isArray(input)?input:input?.notes;
    if(!Array.isArray(notes))return reset('找不到笔记列表，请选择原版 Offline Notes 数据。');
    // Keep the full body including headings, whitespace and original line endings.
    const seen=new Set(state.data.notes.map(n=>n.body));
    let duplicates=0,invalid=0;
    for(const original of notes){
      const n=sanitizeNote(original);
      if(!n){invalid++;continue}
      if(seen.has(n.body)){duplicates++;continue}
      seen.add(n.body);rows.push(n);
      if(typeof input.activeId==='string'&&original.id===input.activeId)active=n;
    }
    status.textContent=source+' · 可导入 '+rows.length+' 篇，重复 '+duplicates+' 篇，空白或无效 '+invalid+' 篇。';
    if(!rows.length)return;
    list.innerHTML=rows.slice(0,20).map(n=>`<span>${icon('FileText',15)}<span class="truncate">${esc(n.title)}</span></span>`).join('')+
      (rows.length>20?'<span>另有 '+(rows.length-20)+' 篇</span>':'');
    list.hidden=false;
    if(state.storage==='memory')status.textContent+=' 当前处于临时模式，关闭前请导出备份。';
    submit.disabled=false;submit.textContent=(state.storage==='memory'?'临时导入 ':'导入 ')+rows.length+' 篇';
  }
  function loadBrowser(){
    ++request;
    reset('此位置没有原版数据。请使用原来的浏览器和文件位置，或选择本地 JSON。');
    let raw;
    try{raw=localStorage.getItem(STORE)}
    catch{return reset('浏览器限制了本机数据读取，可以选择本地 JSON。')}
    if(raw)preview(raw,'本机数据');
  }
  function commit(){
    if(submit.disabled||!rows.length)return false;
    submit.disabled=true;
    // Never trust foreign identifiers. Imported records must be new, even when
    // the original notebook used the same identifier as an existing note.
    const used=new Set([...state.data.notes,...state.data.folders].map(n=>n.id));
    const fresh=()=>{let id;do{id=uid()}while(used.has(id));used.add(id);return id};
    const folder={id:fresh(),name:folderName,color:'teal'};
    for(const n of rows){n.id=fresh();n.folder=folder.id}
    state.data.folders.push(folder);
    state.data.notes=rows.concat(state.data.notes);
    persist(rows);
    state.foldersHidden=false;
    if(state.editing){renderNav();renderList()}
    else viewNotes('folder',folder.id,false,(active||rows[0]).id);
    if(state.storage==='memory')toast('已临时添加 '+rows.length+' 篇笔记，关闭前请导出备份。','warn');
    else toast('已添加 '+rows.length+' 篇笔记到“'+folder.name+'”');
  }
  $('#legacy-browser').onclick=loadBrowser;
  $('#legacy-pick').onclick=()=>file.click();
  file.onchange=async()=>{
    const f=file.files[0];file.value='';
    if(!f)return;
    const ticket=++request;
    reset('正在读取文件…');
    if(f.size>fileMax)return reset('文件超过 50 MB，请拆分后导入。');
    const currentRequest=()=>request===ticket&&file.isConnected&&modal.open;
    let text;
    try{text=await f.text()}
    catch{if(currentRequest())reset('无法读取文件，请重新选择。');return}
    if(currentRequest())preview(text,f.name);
  };
  loadBrowser();
}

export function importFromHash(){
  const m=location.hash.match(/^#md(64)?=([\s\S]+)$/);
  if(!m)return;
  let text;
  try{
    if(m[2].length>2000000)throw Error();
    const part=decodeURIComponent(m[2]);
    text=m[1]?new TextDecoder('utf-8',{fatal:true}).decode(bytesFrom64(part)):part;
    if(!text.trim())throw Error();
  }catch{return toast('链接中的 Markdown 无法读取，或内容过大。请改用文件导入。','warn')}
  try{history.replaceState(null,'',location.href.split('#')[0])}catch{}
  dialog('从链接导入 Markdown',`<p class="desc first">链接中的内容如下。确认后会在本机新建一篇笔记。</p><pre class="extracted">${esc(text.slice(0,2500))}${text.length>2500?'…':''}</pre>`,'导入新笔记',()=>{
    const top=/^\s*#\s+([^\n]+)(?:\n+|$)/.exec(text);
    newNote({body:top?text.slice(top[0].length):text},top?top[1].trim():'链接笔记');
  });
}

import { question, results, scope } from '../core/dom-refs.js';
export { question, results, scope };