import './styles/tokens.css';
import './styles/base.css';
import './styles/desk.css';
import './styles/research.css';
import './styles/polish.css';

import { state } from './core/state.js';
import { applyPrefs, prefs } from './core/prefs.js';
import { app, current, drawer, isDesk, modal, narrow, popup, search } from './core/env.js';
import { dialog, dismissMenu, doAction, focusMode, fullSearch } from './ui/modal.js';
import { commitTag, finishEdit, formatText, growEditor } from './features/editor.js';
import { attachFiles, closeModal, fileDialog, uploadCover } from './features/attachments.js';
import { doSearch, newNote, openNote, reveal } from './ui/actions.js';
import { $, $$, icon, toast } from './core/dom.js';
import { clearQuestion, enterDesk } from './features/desk.js';
import { importFromHash, restoreJSON, showBackup } from './features/portable.js';
import { renderList } from './ui/list.js';
import { bootstrap, initLibrary, showStorage } from './core/storage.js';
import { bindListOrders, bindResearch } from './features/research.js';
import { hits, renderNav } from './features/search.js';
import { renderReader } from './ui/reader.js';
import { bindLayout } from './ui/layout.js';
import { motion } from './ui/motion.js';
import { prepareOfflineShell } from './core/sw-client.js';
matchMedia('(prefers-color-scheme: dark)').addEventListener('change',applyPrefs);

window.addEventListener('beforeunload',e=>{
  if(state.storage==='memory'||state.pending){e.preventDefault();e.returnValue=''}
});

function bindEvents(){
  document.addEventListener('click',e=>{
    const btn=e.target.closest('[data-action]');
    if(!popup.hidden&&btn!==state.menuButton)dismissMenu();
    if(!btn||btn.disabled)return;
    e.preventDefault();
    doAction(btn.dataset.action,btn,btn.dataset.key||'');
  });
  document.addEventListener('pointerdown',e=>{
    if(!popup.hidden&&!popup.contains(e.target)&&!state.menuButton?.contains(e.target))dismissMenu();
  });
  document.addEventListener('scroll',e=>{
    if(!popup.hidden&&state.menuButton&&e.target!==document&&e.target.contains(state.menuButton))dismissMenu();
  },true);
  window.addEventListener('resize',()=>{dismissMenu();growEditor();if(!drawer())app.classList.remove('nav-open')});
  modal.addEventListener('click',e=>{
    const b=modal.getBoundingClientRect();
    if(!state.importing&&e.target===modal&&(e.clientX<b.x||e.clientX>b.right||e.clientY<b.y||e.clientY>b.bottom))closeModal();
  });
  modal.addEventListener('cancel',e=>{if(state.importing||state.recSession){e.preventDefault();if(state.recSession)closeModal()}});
  search.addEventListener('input',doSearch);
  if(/Mac|iPhone|iPad/.test(navigator.platform))$('#hint').textContent='⌘ K';
  document.addEventListener('keydown',e=>{
    if(modal.open||e.isComposing)return;
    if(isDesk()&&e.key==='Escape'&&!app.classList.contains('nav-open')&&popup.hidden&&$('#qa-results')&&!$('#qa-results').hidden){clearQuestion();return}
    const mod=e.ctrlKey||e.metaKey,key=e.key.toLowerCase();
    if(!popup.hidden){
      if(e.key==='Escape'){e.preventDefault();state.menuButton?.focus();dismissMenu();return}
      if(e.key==='ArrowDown'||e.key==='ArrowUp'){
        e.preventDefault();const items=$$('#menu button');
        const i=items.indexOf(document.activeElement);
        items[(i+(e.key==='ArrowDown'?1:items.length-1))%items.length]?.focus();return;
      }
      if(e.key==='Tab')dismissMenu();
    }
    if(e.key==='Escape'){
      if(app.classList.contains('nav-open'))app.classList.remove('nav-open');
      else if(app.classList.contains('focus'))focusMode(false);
      else if(search===document.activeElement){search.value='';doSearch();search.blur()}
      else if(!state.editing&&narrow())app.classList.remove('detail');
      return;
    }
    if(search===document.activeElement&&e.key==='Enter'&&state.selected){e.preventDefault();search.blur();openNote(state.selected);return}
    if(!mod)return;
    if(key==='k'){e.preventDefault();dismissMenu();fullSearch()}
    else if(key==='n'&&e.altKey){e.preventDefault();newNote()}
    else if(key==='e'&&current()&&!current().deleted&&!state.editing){
      e.preventDefault();app.classList.add('detail');doAction('edit');
    }
    else if(key==='enter'&&state.editing){e.preventDefault();finishEdit()}
    else if(key==='s'){
      e.preventDefault();
      if(state.storage==='memory')showBackup();
      else{if(state.editing)commitTag();toast(state.pending?'正在保存到本地':'已保存到本地')}
    }
    else if(['b','i'].includes(key)&&e.target.id==='editor'&&current().format==='md'){
      e.preventDefault();formatText(key==='b'?1:2)
    }
  });
  for(const [id,fn] of [['documents',a=>fileDialog(a)],['add-files',attachFiles],['restore-file',a=>restoreJSON(a[0])],['cover-file',a=>uploadCover(a[0])]]){
    $('#'+id).onchange=e=>{const chosen=Array.from(e.target.files);e.target.value='';if(chosen.length)fn(chosen)};
  }
  let depth=0;
  document.addEventListener('dragover',e=>{if(e.dataTransfer.types.includes('Files'))e.preventDefault()});
  document.addEventListener('dragenter',e=>{
    if(!e.dataTransfer.types.includes('Files')||modal.open)return;
    depth++;$('#drop-hint').hidden=false;
  });
  document.addEventListener('dragleave',()=>{if(--depth<=0){depth=0;$('#drop-hint').hidden=true}});
  document.addEventListener('drop',e=>{
    if(!e.dataTransfer.files.length)return;
    e.preventDefault();depth=0;$('#drop-hint').hidden=true;
    if(!modal.open)fileDialog(Array.from(e.dataTransfer.files));
    else if(modal.classList.contains('files-modal'))attachFiles(Array.from(e.dataTransfer.files));
  });
  $('#notes').addEventListener('scroll',()=>{
    const l=$('#notes');
    if(!l.classList.contains('sorting')&&l.scrollHeight-l.clientHeight-l.scrollTop<120&&$('.more-notes')){
      state.pageCount+=60;renderList();
    }
  });
}

async function boot(){
  state.appSource='<!doctype html>\n'+document.documentElement.outerHTML;
  applyPrefs();
  $$('i[data-icon]').forEach(el=>el.outerHTML=icon(el.dataset.icon));
  $('[data-action="toggle-nav"]').innerHTML=icon('PanelLeft',18);
  showStorage();
  try{
    await initLibrary();
    bindResearch();
    state.selected=hits().find(n=>n.id===prefs.last)?.id||hits()[0]?.id||'';
    renderNav();renderList();renderReader();bindEvents();bindLayout();bindListOrders();
    if(location.hash!=='#notes'&&(location.hash==='#desk'||prefs.start==='desk'||(!prefs.last&&!prefs.start)))enterDesk();
    else if(state.selected&&prefs.last)reveal();
    motion.bind();
    if(bootstrap.hosted)prepareOfflineShell();
    importFromHash();
  }catch(error){
    console.error(error);
    dialog('未能打开知识库','<p>浏览器无法读取本地笔记，请尝试在新版 Chrome 或 Edge 中重新打开文件。原数据未被覆盖。</p>');
  }
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot);
else boot();