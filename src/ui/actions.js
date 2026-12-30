import { state } from '../core/state.js';
import { app, current, search } from '../core/env.js';
import { commitTag, finishEdit } from '../features/editor.js';
import { persist } from '../core/storage.js';
import { exitDesk } from '../features/desk.js';
import { hits, renderNav } from '../features/search.js';
import { renderList } from './list.js';
import { renderReader } from './reader.js';
import { $ } from '../core/dom.js';
import { prefs, writePrefs } from '../core/prefs.js';
import { uid } from '../core/utils.js';
export function clearQuery(){search.value='';state.query='';state.pageCount=60;}

export function leaveEdit(){
  if(!state.editing)return;
  commitTag();
  const n=current();
  if(n&&state.creating===n.id&&!n.title.trim()&&!n.body.trim()&&!n.cover&&!n.tags.length&&!n.attachments?.length){
    state.data.notes=state.data.notes.filter(note=>note!==n);
    persist([],[n.id]);state.selected='';
  }
  state.editing=false;state.preview=false;state.creating='';
}

export function viewNotes(next='all',id='',preserve=false,target=''){
  exitDesk();leaveEdit();clearQuery();
  state.view=next;state.key=id;app.classList.remove('nav-open','detail','focus');
  const list=hits();
  state.selected=target||((preserve&&list.some(n=>n.id===state.selected))?state.selected:list[0]?.id)||'';
  state.pageCount=Math.max(60,list.findIndex(n=>n.id===state.selected)+10);
  renderNav();renderList(true);renderReader();
  if(target)reveal();
}

export function reveal(){
  const row=$('#notes .note-item[aria-current]');
  if(row)row.scrollIntoView({block:'nearest'});
}

export function openNote(id,link=false){
  exitDesk();
  if(state.editing&&id===state.selected){finishEdit();return}
  leaveEdit();
  const n=state.data.notes.find(m=>m.id===id);
  if(!n)return;
  if(link&&!hits().some(r=>r.id===id)){state.view='all';state.key='';clearQuery()}
  state.selected=id;
  if(!n.deleted){
    n.visited=Date.now();prefs.last=id;writePrefs();
    // Knowledge content is only committed when it changes.
    persist([n]);
  }
  app.classList.add('detail');app.classList.remove('nav-open');
  state.pageCount=Math.max(state.pageCount,hits().findIndex(m=>m===n)+10);
  renderNav();renderList();renderReader();reveal();
}

export function doSearch(){
  leaveEdit();state.query=search.value.trim();state.pageCount=60;
  const list=hits();
  state.selected=state.query?list[0]?.id||'':(list.some(n=>n.id===state.selected)?state.selected:list[0]?.id||'');
  app.classList.remove('detail','focus');renderList(true);renderReader();
}

export function newNote(template=null,title=''){
  exitDesk();
  const folder=state.view==='folder'?state.key:'',tags=template?.tags?[...template.tags]:state.view==='tag'?[state.key]:[];
  leaveEdit();clearQuery();
  if(!['folder','tag'].includes(state.view)){state.view='all';state.key=''}
  const now=Date.now();
  const n={id:uid(),title:title||'',body:template?.body||'',folder,tags,cover:'',created:now,updated:now,visited:now,pin:false,star:false,deleted:0,format:'md'};
  state.data.notes.unshift(n);state.creating=state.selected=n.id;state.editing=true;state.preview=false;
  prefs.last=n.id;writePrefs();
  persist([n]);
  app.classList.remove('nav-open');app.classList.add('detail');
  state.pageCount=Math.max(state.pageCount,hits().findIndex(m=>m===n)+10);
  renderNav();renderList(true);renderReader();
  reveal();$(title?'#editor':'#edit-title').focus();
}