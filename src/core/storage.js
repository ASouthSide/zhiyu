import { state } from './state.js';
import { $, toast } from './dom.js';
import { knownColors, rgbaCover, validID } from './utils.js';
import { palettes } from '../data/scenes.js';
import { encodeFile, normalizeFiles } from '../features/attachments.js';
import { app } from './env.js';
import { starterLibrary } from '../data/starter.js';
import { prefs, readPrefs } from './prefs.js';
import { searchCache } from '../features/search.js';
import { filesBytes } from '../features/ai.js';
import { bootstrap, storageKey } from './bootstrap.js';
export { bootstrap, storageKey };

export function normalizeData(data){
  if(![1,2].includes(data?.version)||!Array.isArray(data.notes)||!Array.isArray(data.folders))throw new Error('请选择知屿导出的 JSON 备份。');
  const folderIds=new Set(), ids=new Set();
  const folders=data.folders.map(f=>{
    if(!f||!validID(f.id)||folderIds.has(f.id)||typeof f.name!=='string'||!f.name.trim())throw new Error('备份中的文件夹信息不完整。');
    folderIds.add(f.id);
    return {id:f.id,name:f.name.trim(),color:knownColors.includes(f.color)?f.color:'blue'};
  });
  const notes=data.notes.map(n=>{
    if(!n||!validID(n.id)||ids.has(n.id)||typeof n.title!=='string'||typeof n.body!=='string'||!Array.isArray(n.tags)||n.tags.some(x=>typeof x!=='string'))throw new Error('备份中有无法识别的笔记。');
    ids.add(n.id);
    const time=(v,fallback=0)=>Number.isFinite(v)&&v>0&&v<8.64e15?v:fallback;
    return {id:n.id,title:n.title,body:n.body,folder:folderIds.has(n.folder)?n.folder:'',tags:[...new Set(n.tags.filter(Boolean))],
      created:time(n.created,Date.now()),updated:time(n.updated,Date.now()),visited:time(n.visited),pin:!!n.pin,star:!!n.star,
      deleted:time(n.deleted),format:n.format==='plain'?'plain':'md',
      cover:(typeof n.cover==='string'&&(Object.hasOwn(palettes,n.cover)||rgbaCover(n.cover)))?n.cover:'',
      sample:!!n.sample,attachments:normalizeFiles(n.attachments)};
  });
  const order={};
  for(const scope of ['notes','papers']){
    const list=data.order?.[scope];
    if(Array.isArray(list))order[scope]=[...new Set(list.filter(id=>ids.has(id)))];
  }
  return {version:1,folders,notes,order};
}

export function showStorage(){
  const temporary=state.storage==='memory',busy=state.storage==='loading'||state.pending>0;
  const msg=state.conflict?'有版本冲突，请导出':temporary?'临时模式，请备份':busy?'正在保存…':'已保存到本地';
  app.classList.toggle('warning',temporary||state.conflict);
  $('#storage-state').innerHTML=`<span class="dot ${temporary||state.conflict?'orange':busy?'busy':''}"></span>${msg}`;
  if($('#save-status')) $('#save-status').textContent=msg;
}

export function storageIssue(isConflict=false){
  state.conflict=isConflict; state.storage='memory'; showStorage();
  toast(isConflict?'另一窗口已修改知识库。请先导出当前备份，刷新后再合并。':'浏览器未能保存更改，请在关闭前导出备份。','warn');
}

export function openDatabase(){
  return new Promise((resolve,reject)=>{
    const req=indexedDB.open(storageKey,1);
    req.onupgradeneeded=()=>{req.result.createObjectStore('notes',{keyPath:'id'});req.result.createObjectStore('meta')};
    req.onerror=()=>reject(req.error||Error());
    req.onblocked=()=>reject(Error('blocked'));
    req.onsuccess=()=>{
      state.db=req.result;
      state.db.onversionchange=()=>{state.db.close();storageIssue(true)};
      const tx=state.db.transaction(['meta','notes'],'readonly');
      const info=tx.objectStore('meta').get('catalog'), rows=tx.objectStore('notes').getAll();
      tx.oncomplete=()=>{
        if(!info.result){resolve(null);return}
        state.revision=info.result.revision;
        resolve({version:1,folders:info.result.folders,notes:rows.result,order:info.result.order});
      };
      tx.onabort=()=>reject(tx.error);
    };
  });
}

export async function initLibrary(){
  let stored;
  try{
    stored=await openDatabase();state.storage='idb';

  }catch{
    try{
      const raw=localStorage.getItem(storageKey+'.fallback');
      stored=raw?JSON.parse(raw):null;
      state.storage='local';
    }catch{state.storage='memory'}
  }
  if(!stored&&state.storage==='idb'){
    try{
      const raw=localStorage.getItem(storageKey+'.fallback');
      if(raw)bootstrap.data=JSON.parse(raw);
    }catch{}
  }
  state.data=normalizeData(stored||bootstrap.data||starterLibrary());
  if(state.data.order.notes?.length&&!readPrefs().sort)prefs.sort='manual';
  if(!stored)persist([],[],true);
  if(state.storage==='memory')storageIssue();
  showStorage();
}

export function persist(changed=[],removed=[],all=false){
  if(removed.length&&state.data.order){
    const gone=new Set(removed);
    for(const scope of Object.keys(state.data.order))state.data.order[scope]=state.data.order[scope].filter(id=>!gone.has(id));
  }
  if(state.storage==='memory'||state.storage==='loading') return;
  try{
    if(state.storage==='local'){
      localStorage.setItem(storageKey+'.fallback',JSON.stringify(state.data));return;
    }
    const expect=state.revision++;
    const rows=structuredClone(all?state.data.notes:changed), folders=structuredClone(state.data.folders),order=structuredClone(state.data.order);
    const tx=state.db.transaction(['meta','notes'],'readwrite');
    const meta=tx.objectStore('meta'),notes=tx.objectStore('notes');
    const current=meta.get('catalog');
    state.pending++;showStorage();
    let mismatch=false;
    current.onsuccess=()=>{
      if((current.result?.revision||0)!==expect){mismatch=true;tx.abort();return;}
      if(all)notes.clear();
      for(const id of removed)notes.delete(id);
      for(const row of rows)notes.put(row);
      meta.put({version:1,revision:expect+1,folders,order},'catalog');
    };
    tx.oncomplete=()=>{state.pending--;showStorage()};
    tx.onabort=()=>{state.pending--;if(state.storage!=='memory')storageIssue(mismatch)};
  }catch{storageIssue()}
}

export function touch(n,updateTime=true){
  if(updateTime)n.updated=Date.now();
  n.sample=false;
  searchCache.delete(n);
  persist([n]);
}

export const MB=1048576,fileMax=50*MB,libraryMax=200*MB;

export const libraryBytes=(notes=state.data.notes)=>notes.reduce((sum,n)=>sum+filesBytes(n.attachments),0);

export async function portableData(){
  const snapshot=structuredClone(state.data);
  for(const note of snapshot.notes){
    for(const f of note.attachments||[]){
      snapshot.version=2;
      if(f.blob){f.content=await encodeFile(f.blob);delete f.blob}
    }
  }
  return snapshot;
}