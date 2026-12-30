import { state } from './state.js';
import { extension, mediaMimes } from '../features/ai.js';
export function uid(){return crypto.randomUUID?.() || Date.now().toString(36)+Math.random().toString(36).slice(2);}

export function pad(n){return String(n).padStart(2,'0');}

export function titleOf(n){return n.title.trim()||'无标题笔记';}

export function fileDate(){const d=new Date();return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());}

export function shortDate(t){
  const d=new Date(t), today=new Date();
  const days=Math.round((new Date(today.getFullYear(),today.getMonth(),today.getDate())-new Date(d.getFullYear(),d.getMonth(),d.getDate()))/86400000);
  if(!days) return '今天 '+pad(d.getHours())+':'+pad(d.getMinutes());
  if(days===1)return '昨天';
  return (today.getFullYear()!==d.getFullYear()? d.getFullYear()+'年':'')+(d.getMonth()+1)+'月'+d.getDate()+'日';
}

export function fullDate(t) {
  let d=new Date(t);
  return d.getFullYear()+'年'+(d.getMonth()+1)+'月'+d.getDate()+'日';
}

export const knownColors=['violet','blue','teal','gold','pink','red','slate'];

export function rgbaCover(x){return typeof x==='string'&&/^data:image\/(png|jpeg|webp);base64,[a-zA-Z0-9+/]+=*$/.test(x);}

export function validID(x){return typeof x==='string'&&/^[A-Za-z0-9_-]{1,100}$/.test(x);}

export function byFolder(id){return state.data.folders.find(f=>f.id===id);}

export function folderName(id){return byFolder(id)?.name||'未分类';}

export function normalized(s){return s.normalize('NFKC').toLocaleLowerCase();}

export function fileName(s){return s.replace(/[\\/:*?"<>|\u0000-\u001f]/g,'_').trim().slice(0,110)||'未命名'}

export function saveFile(filename,content,type){
  const blob=new Blob([content],{type});
  const url=URL.createObjectURL(blob);
  const a=document.createElement('a');
  a.href=url;a.download=filename;document.body.append(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),30000);
}

export function bytesFrom64(s){return Uint8Array.from(atob(s),c=>c.charCodeAt(0))}

export function mimeType(f){
  const raw=(f.type||'').split(';')[0].toLowerCase();
  const ext=extension(f.name);
  return raw!=='application/octet-stream'&&/^[\w.+-]+\/[\w.+-]+$/.test(raw)?raw:Object.hasOwn(mediaMimes,ext)?mediaMimes[ext]:'application/octet-stream';
}