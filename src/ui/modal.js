import { state } from '../core/state.js';
import { app, current, drawer, isDesk, modal, paper, popup, search } from '../core/env.js';
import { $, $$, esc, icon, toast } from '../core/dom.js';
import { motion } from './motion.js';
import { byFolder, fileName, folderName, knownColors, normalized, saveFile, titleOf, uid } from '../core/utils.js';
import { bootstrap, libraryBytes, libraryMax, persist, touch } from '../core/storage.js';
import { finishSearch, goMatch, quickSearch, renderNav } from '../features/search.js';
import { renderBar, renderReader } from './reader.js';
import { renderList } from './list.js';
import { doSearch, newNote, openNote, reveal, viewNotes } from './actions.js';
import { landscape, palettes } from '../data/scenes.js';
import { bibliographyRows, citationRecord, importBibliography, markdownPractice, openBibliography, openRefCheck, paperLookup, readingDialog, shareQR, studyReading } from '../features/research.js';
import { filesBytes, getFile, openAISettings, openAssistant } from '../features/ai.js';
import { inlineStar, showOutline, showSettings, smoothMove, switchDensity, switchTheme, updatePaneSizes } from './layout.js';
import { enterDesk, openReference, renderRecent, returnToReading } from '../features/desk.js';
import { exportHtml, exportLibrary, exportNote, showBackup, showLegacyImport } from '../features/portable.js';
import { actions, commitTag, finishEdit, formatText, growEditor, onEdit, renderEditTags, templates, toggleSplitWriting, toggleStar } from '../features/editor.js';
import { showLocalPrivacy } from '../core/sw-client.js';
import { prefs, writePrefs } from '../core/prefs.js';
import { attachmentsDialog, bytesOf, closeModal, recordDialog, removeFile, viewFile } from '../features/attachments.js';
export function dismissMenu(){
  popup.hidden=true;popup.innerHTML='';
  if(state.menuButton)state.menuButton.setAttribute('aria-expanded','false');
  state.menuButton=null;
}

export function opt(glyph,label,action,val='',checked=false,danger=false){
  return `<button role="menuitem" data-action="${action}" data-key="${esc(val)}" class="${danger?'danger':''}">${icon(glyph,16)}<span class="truncate">${esc(label)}</span>${checked?icon('Check',16):''}</button>`;
}

export function menu(anchor,html,align='end',w=196){
  if(!popup.hidden&&state.menuButton===anchor){dismissMenu();return;}
  dismissMenu();
  state.menuButton=anchor;anchor.setAttribute('aria-expanded','true');
  const box=anchor.getBoundingClientRect();
  popup.innerHTML=html;popup.hidden=false;
  popup.style.width=w+'px';
  const rect=popup.getBoundingClientRect(), x=align==='end'?box.right-rect.width:box.left;
  let y=box.bottom+7;
  if(y+rect.height>innerHeight-8)y=box.top-rect.height-7;
  popup.style.left=Math.round(Math.max(10,Math.min(innerWidth-rect.width-10,x)))+'px';
  popup.style.top=Math.round(Math.max(8,y))+'px';
  popup.scrollTop=0;
  if(anchor.matches(':focus-visible'))popup.querySelector('button')?.focus();
}

export function dialog(title,body,submit='',fn,cls='',danger=false){
  dismissMenu();
  motion.beforeDialog();
  modal.className=cls;
  modal.innerHTML=`<form novalidate>
    <header><h2 id="dialog-title">${esc(title)}</h2><button class="icon-button" type="button" aria-label="关闭" data-action="close-dialog">${icon('X',19)}</button></header>
    <section class="dialog-body">${body}</section>
    ${submit?`<footer><button type="button" class="flat-button" data-action="close-dialog">取消</button><button class="primary ${danger?'red-action':''}" type="submit">${esc(submit)}</button></footer>`:''}</form>`;
  modal.querySelector('form').onsubmit=e=>{
    e.preventDefault();
    if(!submit)return;
    if(fn?.()!==false&&modal.open)modal.close();
  };
  if(!modal.open)modal.showModal();
  modal.scrollTop=0;
  modal.querySelector('[autofocus]')?.focus();
}

export function ask(title,question,yes,fn,danger=false){
  dialog(title,'<p class="question">'+esc(question)+'</p>',yes,fn,'confirm',danger);
}

export function dialogRow(symbol,title,sub,action,key='',disabled=false){
  return `<button type="button" class="dialog-row" data-action="${action}" data-key="${esc(key)}" ${disabled?'disabled':''}>
    <span class="block-icon">${icon(symbol,19)}</span><span class="row-copy"><b>${esc(title)}</b><small>${esc(sub)}</small></span>${icon('ChevronRight',16)}</button>`;
}

export function folderOptions(id,withUnfiled=true){
  return [...state.data.folders,...(withUnfiled?[{id:'',name:'未分类'}]:[])].map(f=>`<option value="${f.id}" ${f.id===id?'selected':''}>${esc(f.name)}</option>`).join('');
}

export function editFolder(id='',move=false){
  const item=byFolder(id);
  dialog(item?'编辑文件夹':'新建文件夹',`<label class="form-label">文件夹名称<input type="text" id="folder-input" placeholder="输入文件夹名称" value="${esc(item?.name||'')}" maxlength="40" autocomplete="off" autofocus></label>
    <div id="err" role="alert"></div>
    <div class="form-label">文件夹颜色</div>
    <div class="swatches">${knownColors.map((color,i)=>`<label class="${color}"><input type="radio" value="${color}" name="color" aria-label="${['紫色','蓝色','绿色','橙色','粉色','红色','灰色'][i]}" ${(item?.color||'violet')===color?'checked':''}><span>${icon('Check',15)}</span></label>`).join('')}</div>`,
    item?'保存':'创建',()=>{
      const name=$('#folder-input').value.trim(),color=$('[name="color"]:checked').value;
      if(!name||name==='未分类'||state.data.folders.some(f=>f.id!==id&&normalized(f.name)===normalized(name))){
        $('#err').textContent=name?'该名称已被使用，请更换名称。':'请填写文件夹名称。';$('#folder-input').focus();return false;
      }
      const f=item||{id:uid()};
      f.name=name;f.color=color;
      if(!item)state.data.folders.push(f);
      persist();
      if(move)moveNote(f.id);
      else{state.foldersHidden=false;renderNav();renderBar();renderList();toast(item?'已更新文件夹':'已创建「'+name+'」')}
    });
}

export function removeFolder(id){
  const f=byFolder(id);
  ask('删除文件夹','删除「'+f.name+'」后，其中的笔记会移到“未分类”，内容将全部保留。','删除文件夹',()=>{
    const moved=state.data.notes.filter(n=>n.folder===id);
    moved.forEach(n=>{n.folder='';n.sample=false});
    state.data.folders=state.data.folders.filter(x=>x.id!==id);
    persist(moved);
    if(state.view==='folder'&&state.key===id)viewNotes('all','',true);
    else{renderNav();renderBar();renderList();if(state.editing)renderReader(true)}
    toast('文件夹已删除');
  },true);
}

export function moveNote(folder){
  const n=current();
  n.folder=folder;touch(n,false);
  if(state.view==='folder'&&state.key!==folder)state.key=folder;
  renderNav();renderList();renderBar();
  if($('.choose-folder span'))$('.choose-folder span').textContent=folderName(folder);
  toast('已移至「'+folderName(folder)+'」');
}

export function coverDialog(){
  const n=current();
  dialog('笔记封面',`<div class="scenes">${Object.entries(palettes).map(([id,p])=>`<button type="button" data-action="set-cover" data-key="${id}" class="scene ${n.cover===id?'chosen':''}"><img alt="" src="${landscape(id)}"><span>${p[0]}${n.cover===id?icon('Check',15):''}</span></button>`).join('')}</div>
    <div class="row-controls"><button type="button" class="outlined" data-action="upload-cover">${icon('ImagePlus',16)}本地图片</button>${n.cover?'<button type="button" class="flat-button danger" data-action="set-cover">移除封面</button>':''}</div>
    <small class="desc">支持 JPG、PNG、WebP 图片，最大 4 MB。</small>`,'',null,'wide');
}

export function setCover(value){
  const n=current();n.cover=value;touch(n);
  if(modal.open)modal.close();
  renderNav();renderList();renderReader();
}

export function pickLink(){
  const ed=$('#editor');state.targetSelection=[ed.selectionStart,ed.selectionEnd];
  dialog('关联笔记',`<input type="search" id="find-note" placeholder="查找笔记标题" aria-label="查找笔记标题" autofocus>
    <div class="pick-list"></div>`);
  const input=$('#find-note');
  function list(){
    const q=normalized(input.value.trim());
    $('.pick-list').innerHTML=state.data.notes.filter(m=>m!==current()&&!m.deleted&&normalized(titleOf(m)).includes(q)).sort((a,b)=>b.updated-a.updated)
    .map(m=>`<button type="button" data-action="insert-link" data-key="${m.id}">${icon('FileText',16)}<span class="truncate">${esc(titleOf(m))}</span></button>`).join('')||'<p class="desc">没有匹配的笔记</p>';
  }
  input.oninput=list;list();
}

export function helpDialog(){
  dialog('使用指南',`<div class="help">
  <h3>向知识库提问</h3><p>在工作台输入问题，选择文件夹或全部资料。先在本机按关键词查找片段。只有点击确认发送，AI 才能收到问题和勾选的片段。可点击回答中的编号回到原文。录音需先转写并写入正文。</p>
  <h3>写作与导出</h3><p>编辑 Markdown 时可在宽屏开启分栏，边写边看排版。Tab 与 Shift + Tab 可调整缩进，Ctrl + Shift + K 插入网页链接，Esc 退出分栏。笔记菜单中可导出独立 HTML 阅读页。</p>
  <h3>调整布局</h3><p>在桌面上拖动导航栏或笔记列表的右边缘调整宽度，双击分隔线复原。列表右上角可切换摘要和紧凑视图。打开笔记后，点击“目录”跳到对应章节。</p>
  <h3>拖动排序与二维码</h3><p>在笔记列表或文献库的排序菜单中选择“拖动排序”，拖动左侧手柄，或聚焦手柄后用方向键上下移动。置顶笔记单独排序。侧栏文件夹可直接拖动左侧手柄。打开笔记的“更多操作”可生成二维码，仅编码预览框中的内容。</p>
  <h3>随手记录</h3><p>点击“新建笔记”开始写作。输入标签后按回车确认。正文支持 Markdown，选择工具栏的关联笔记按钮，或用两对方括号包住已有笔记的完整标题。请尽量使用唯一的标题，改名后记得更新关联。</p>
  <h3>找到资料</h3><p>在工作台按 Ctrl + K 快速搜索，按上下方向键选择，回车打开笔记，Esc 返回。可搜索标题、正文、文件夹、标签和附件名。用空格分开多个关键词，查找同时包含这些词的笔记。</p>
  <h3>AI 总结与优化</h3><p>从笔记工具栏打开 AI 助手，选择要做的事。先在设置里连接自己的 API。编辑时选中部分正文可只处理该段。发送前可查看范围和服务地址，云端处理需要联网，可能产生费用。生成结果由你决定是否采用。密钥仅在当前页面临时使用。</p>
  <h3>离线保存</h3><p>笔记自动保存在当前浏览器的本地存储中。原 HTML 文件不会被改写。更换浏览器、移动文件、退出隐私窗口或清除数据，都可能无法再看到笔记。请定期通过“导入与备份”保存副本。备份含回收站且没有加密，请妥善保管。</p>
  <h3>常用快捷键</h3>${[['全库搜索','Ctrl + K'],['新建笔记','Ctrl + Alt + N'],['编辑笔记','Ctrl + E'],['完成编辑','Ctrl + Enter'],['退出专注模式','Esc']].map(([text,k])=>`<div>${text}<kbd>${k}</kbd></div>`).join('')}
  <small>Mac 上可用 ⌘ 替代 Ctrl。</small></div>`);
}

export function trashNote(n){
  const prev=state.view,prevKey=state.key;
  n.deleted=Date.now();touch(n,false);
  viewNotes(state.view,state.key);
  toast('已移至回收站','',()=>{
    if(!state.data.notes.includes(n))return;
    n.deleted=0;persist([n]);viewNotes(prev,prevKey,false,n.id);
  });
}

export function permanent(list,clear){
  ask(clear?'清空回收站':'永久删除',clear?'确认永久删除回收站中的 '+list.length+' 篇笔记？删除后无法恢复。':'确认永久删除「'+titleOf(list[0])+'」？删除后无法恢复。',clear?'清空回收站':'永久删除',()=>{
    const ids=new Set(list.map(n=>n.id));
    state.data.notes=state.data.notes.filter(n=>!ids.has(n.id));persist([],[...ids]);viewNotes('trash');toast('已永久删除');
  },true);
}

export function showNoteMenu(btn,n){
  const hs=$$('.prose h1,.prose h2,.prose h3,.prose h4');
  menu(btn,opt(n.pin?'PinOff':'Pin',n.pin?'取消置顶':'置顶笔记','pin')+
    opt('FolderInput','移动到文件夹','move')+opt('Image',n.cover?'更换封面':'添加封面','cover')+
    (hs.length?opt('ListTree','笔记目录','toc'):'')+
    '<hr>'+opt('CopyPlus','创建副本','duplicate')+opt('Download','导出 '+(n.format==='md'?'Markdown':'TXT'),'download-note')+
    (bootstrap.research&&citationRecord(n)?opt('BookOpenText','分析论文','paper-study'):'')+
    opt('QrCode','生成二维码','note-qr')+opt('FileCode2','导出阅读页 HTML','export-html')+opt('Printer','打印或另存为 PDF','print')+'<hr>'+opt('Trash2','移至回收站','trash','',false,true));
}

export function noteDuplicate(n){
  const d={...n,attachments:(n.attachments||[]).map(a=>({...a})),tags:[...n.tags],title:titleOf(n)+' · 副本',id:uid(),updated:Date.now(),created:Date.now(),visited:Date.now(),sample:false,pin:false,star:false};
  if(libraryBytes()+filesBytes(d.attachments)>libraryMax)return toast('复制后附件总量会超过 200 MB。','warn');
  state.data.notes.unshift(d);persist([d]);viewNotes('all','',false,d.id);openNote(d.id);toast('已创建副本');
}

export function fullSearch(){
  if(isDesk())return quickSearch();
  if(state.view!=='all'){
    const value=search.value;
    viewNotes('all','',true);
    search.value=value;doSearch();
  }
  app.classList.remove('nav-open','detail','focus');search.focus();search.select();
}

export function focusMode(on){
  app.classList.toggle('focus',on);updatePaneSizes();
  renderBar();
}

export function doAction(action,btn,k){
  const n=current();
  switch(action){
    case 'local-reference':openReference(k);break;
    case 'desk-filter':state.recentType=k;renderRecent();break;
    case 'desk-recent':openNote(k,true);break;
    case 'back-qa':enterDesk(true);break;
    case 'legacy-import':showLegacyImport();break;
    case 'split-writing':toggleSplitWriting();break;
    case 'export-html':exportHtml(n);break;
    case 'desk':enterDesk(false);break;
    case 'toggle-nav':app.classList.toggle(drawer()?'nav-open':'nav-closed');updatePaneSizes();growEditor();break;
    case 'theme-toggle':switchTheme();break;
    case 'density':switchDensity();break;
    case 'go-top':paper.scrollTo({top:0,behavior:smoothMove()});break;
    case 'row-star':inlineStar(k);break;
    case 'hide-nav':app.classList.remove('nav-open');break;
    case 'toggle-folders':state.foldersHidden=!state.foldersHidden;renderNav();break;
    case 'toggle-tags':state.tagsHidden=!state.tagsHidden;renderNav();break;
    case 'all-tags':state.allTags=!state.allTags;renderNav();break;
    case 'view':viewNotes(k);break;
    case 'home':enterDesk();break;
    case 'folder':case 'tag':viewNotes(action,k);break;
    case 'note':openNote(k);break;
    case 'more-notes':state.pageCount+=60;renderList();break;
    case 'new':newNote();break;
    case 'new-menu':menu(btn,opt('FilePlus','空白笔记','new')+opt('Mic','新建录音笔记','new-record')+'<hr>'+Object.entries(templates).map(([id,t])=>opt(t.glyph,t.name,'template',id)).join('')+'<hr>'+opt('Import','导入文档','import'));break;
    case 'template':newNote(templates[k]);break;
    case 'new-folder':editFolder();break;
    case 'new-reading':readingDialog(k);break;
    case 'md-practice':markdownPractice();break;
    case 'ref-check':openRefCheck();break;
    case 'bibliography':openBibliography();break;
    case 'lookup-paper':paperLookup(bibliographyRows(),()=>openBibliography());break;
    case 'import-citations':importBibliography(bibliographyRows(),()=>openBibliography());break;
    case 'local-info':showLocalPrivacy();break;
    case 'folder-new':viewNotes('folder',k);newNote();break;
    case 'folder-menu':menu(btn,opt('FilePlus','新建笔记','folder-new',k)+(bootstrap.research?opt('NotebookPen','新建阅读笔记','new-reading',k):'')+'<hr>'+opt('Pencil','编辑文件夹','edit-folder',k)+opt('Trash2','删除文件夹','delete-folder',k,false,true),'start',165);break;
    case 'edit-folder':editFolder(k);break;
    case 'delete-folder':removeFolder(k);break;
    case 'prev-match':goMatch(-1);break;
    case 'next-match':goMatch(1);break;
    case 'clear-matches':finishSearch();break;
    case 'clear-search':search.value='';doSearch();search.focus();break;
    case 'global-search':fullSearch();break;
    case 'sort':menu(btn,[['updated','Clock3','最近更新'],['created','CalendarDays','最近创建'],['title','ArrowDownAZ','标题排序'],['manual','GripVertical','拖动排序']].map(([id,g,label])=>opt(g,label,'set-sort',id,id===prefs.sort)).join(''),'end',172);break;
    case 'set-sort':prefs.sort=k;writePrefs();renderList(true);break;
    case 'back':if(state.editing)finishEdit();app.classList.remove('detail','focus');break;
    case 'star':toggleStar(n);break;
    case 'pin':n.pin=!n.pin;touch(n,false);renderList(true);reveal();toast(n.pin?'笔记已置顶':'已取消置顶');break;
    case 'focus':focusMode(!app.classList.contains('focus'));break;
    case 'edit':state.editing=true;state.preview=false;renderReader();$('#editor').focus({preventScroll:true});break;
    case 'preview':commitTag();state.preview=!state.preview;renderReader();break;
    case 'done':finishEdit();break;
    case 'note-menu':showNoteMenu(btn,n);break;
    case 'paper-study':studyReading(n);break;
    case 'note-qr':{
      const record=citationRecord(n);
      shareQR(record?[record]:[],null,n);break;
    }
    case 'move':dialog('移动到文件夹',`<div class="pick-list folders-pick">${[...state.data.folders,{id:'',name:'未分类',color:'slate'}].map(f=>`<button type="button" data-action="move-to" data-key="${f.id}"><span class="folder-icon ${f.color}">${icon('Folder',17)}</span><span class="truncate">${esc(f.name)}</span>${n.folder===f.id?icon('Check',16):''}</button>`).join('')}</div><button type="button" class="flat-button" data-action="move-new">${icon('Plus',15)}新建文件夹</button>`);break;
    case 'move-to':modal.close();moveNote(k);break;
    case 'move-new':editFolder('',true);break;
    case 'cover':coverDialog();break;
    case 'set-cover':setCover(k);break;
    case 'upload-cover':$('#cover-file').click();break;
    case 'toc':showOutline();break;
    case 'heading':modal.close();$('#'+k)?.scrollIntoView({block:'start',behavior:smoothMove()});break;
    case 'format':formatText(+k);break;
    case 'expand-formats':{
      const opened=btn.closest('.format-bar').classList.toggle('expanded');
      btn.setAttribute('aria-expanded',String(opened));
      btn.title=opened?'收起格式工具栏':'展开更多格式和文本模式';
      btn.setAttribute('aria-label',btn.title);
      break;
    }
    case 'toggle-format':menu(btn,opt('Type','纯文本','mode','plain',n.format==='plain')+opt('FileText','Markdown','mode','md',n.format==='md'),'end',165);break;
    case 'mode':n.format=k;touch(n);renderReader(true);break;
    case 'insert-link':modal.close();$('#editor').focus();$('#editor').setSelectionRange(...state.targetSelection);formatText(actions.findIndex(a=>a?.[0]==='FileSymlink'),titleOf(state.data.notes.find(m=>m.id===k)));break;
    case 'remove-tag':n.tags=n.tags.filter(t=>t!==k);renderEditTags();onEdit(n);break;
    case 'link':{
      const name=btn.dataset.target;
      const dest=state.data.notes.find(m=>!m.deleted&&titleOf(m)===name);
      if(dest)openReference(dest.id);
      else ask('新建关联笔记','未找到「'+name+'」，要创建这篇笔记吗？','创建',()=>newNote(null,name));
      break;
    }
    case 'follow':if(btn.closest('#qa-jump')?.trail?.length)returnToReading(btn.closest('#qa-jump'));else openReference(k);break;
    case 'duplicate':noteDuplicate(n);break;
    case 'print':window.print();break;
    case 'trash':trashNote(n);break;
    case 'to-trash':viewNotes('trash','',true);break;
    case 'restore-note':n.deleted=0;touch(n,false);viewNotes('trash');toast('笔记已恢复到「'+folderName(n.folder)+'」');break;
    case 'purge':permanent([n],false);break;
    case 'empty-trash':permanent(state.data.notes.filter(m=>m.deleted),true);break;
    case 'clear-samples':ask('移除示例笔记','仅将未修改的示例笔记移至回收站，你编写或修改过的笔记会保留。','移入回收站',()=>{
      const samples=state.data.notes.filter(m=>m.sample&&!m.deleted);samples.forEach(m=>m.deleted=Date.now());persist(samples);
      viewNotes('all','',true);toast('示例笔记已移至回收站')
    },true);break;
    case 'download-note':exportNote(n);break;
    case 'backup':showBackup();break;
    case 'import':$('#documents').click();break;
    case 'restore-file':$('#restore-file').click();break;
    case 'export-json':exportLibrary(false);break;
    case 'portable':exportLibrary(true);break;
    case 'help':helpDialog();break;
    case 'settings':showSettings();break;
    case 'attachments':attachmentsDialog();break;
    case 'new-record':newNote();recordDialog();break;
    case 'record':recordDialog();break;
    case 'pick-files':$('#add-files').click();break;
    case 'file-down':{const f=getFile(k);if(f)saveFile(fileName(f.name),bytesOf(f),f.type);break}
    case 'file-remove':removeFile(k);break;
    case 'file-preview':viewFile(k);break;
    case 'transcribe':openAssistant(getFile(k));break;
    case 'ai':openAssistant();break;
    case 'ai-settings':openAISettings();break;
    case 'close-dialog':closeModal();break;
  }
}