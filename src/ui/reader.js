import { state } from '../core/state.js';
import { app, current, paper } from '../core/env.js';
import { $, badge, caption, esc, icon } from '../core/dom.js';
import { folderName, fullDate, rgbaCover, titleOf } from '../core/utils.js';
import { buildEditor, resetWritingView, writingModes } from '../features/editor.js';
import { fileStrip, readerPane, releaseFiles } from '../features/attachments.js';
import { showStorage } from '../core/storage.js';
import { landscape, palettes } from '../data/scenes.js';
import { cached, highlightBody, resetMatches } from '../features/search.js';
import { currentHeadings, updateReading } from './layout.js';
import { emptyTexts } from './list.js';
import { drawBody, parseNoteFrontmatter } from '../features/markdown.js';
export function renderBar(){
  const n=current(),focused=app.classList.contains('focus');
  const left=`<button data-action="back" class="icon-button mobile-back" title="返回列表" aria-label="返回列表">${icon('ChevronLeft',22)}</button>
    <button class="breadcrumb home" data-action="home" title="我的知识库">${icon('LibraryBig',17)}<span>我的知识库</span></button>`;
  const place=n?`<span class="crumb-sep">${icon('ChevronRight',14)}</span><button class="breadcrumb place" data-action="${n.deleted?'to-trash':'move'}" title="${n.deleted?'回收站':'移动到其他文件夹'}"><span class="truncate">${esc(n.deleted?'回收站':folderName(n.folder))}</span>${state.editing?icon('ChevronDown',14):''}</button>
    <button class="breadcrumb current-title" data-action="toc" title="打开笔记目录">${icon('TableOfContents',17)}<span class="truncate">${esc(titleOf(n))}</span></button>`:'';
  const quick=`<button class="icon-button file-btn" data-action="attachments" title="添加与管理附件" aria-label="添加与管理附件">${icon('Paperclip',18)}<span class="mobile-label">附件</span>${n?.attachments?.length?'<i class="has-files"></i>':''}</button>
      <button class="icon-button" data-action="record" title="录音" aria-label="录音">${icon('Mic',18)}<span class="mobile-label">录音</span></button>`;
  const aiButton=`<button class="ai-trigger" data-action="ai" aria-label="AI 助手" title="AI 总结与优化">${icon('Sparkles',16)}<span>AI<span class="ai-trigger-long"> 助手</span></span></button>`;
  const dock=`<div class="quick-tools">${quick}<span class="tool-divider"></span>${aiButton}${state.editing?
    writingModes():
    `<button class="primary edit-action" data-action="edit" title="编辑笔记 (Ctrl + E)">${icon('SquarePen',16)}编辑</button>`}</div>`;
  let actions='';
  if(n&&state.editing) {
    actions=`<span id="save-status"></span>${dock}
      <button class="primary compact" data-action="done" title="完成编辑 (Ctrl + Enter)">${icon('Check',16)}完成</button>`;
  }else if(n?.deleted){
    actions=`<button class="outlined" data-action="restore-note">${icon('RotateCcw',15)}恢复</button>${caption('Trash2','purge','永久删除','danger')}`;
  }else if(n){
    actions=`${dock}${caption('Star','star',n.star?'取消收藏':'收藏笔记',n.star?'starred':'','aria-pressed="'+n.star+'"',18)}
      ${caption(focused?'Minimize2':'Maximize2','focus',focused?'退出专注模式':'专注阅读','desktop-focus')}
      ${caption('Ellipsis','note-menu','更多操作','more-button','',21)}`;
  }
  readerPane.classList.toggle('has-tools',!!n&&!n.deleted);
  const modeFocused=document.activeElement?.closest('.writing-modes');
  $('#reader-bar').innerHTML=`<div class="crumbs">${left}${place}</div><div class="reader-actions">${actions}</div>`;
  if(modeFocused)$('.writing-modes [aria-pressed=true]')?.focus({preventScroll:true});
  showStorage();
}

export function coverSource(n){return Object.hasOwn(palettes,n.cover)?landscape(n.cover):rgbaCover(n.cover)?n.cover:''}

export function coverMarkup(n){
  if(!n.cover)return state.editing&&!state.preview?`<button class="add-cover" data-action="cover">${icon('ImagePlus',15)}添加封面</button>`:'';
  return `<div class="cover"> <img src="${coverSource(n)}" alt="${esc(palettes[n.cover]?.[0]||'笔记封面')}" draggable="false">
    ${n.deleted||state.preview?'':`<button data-action="cover" class="cover-edit">${icon('Image',14)}更换封面</button>`}</div>`;
}

export function renderReader(keep=false){
  releaseFiles();resetMatches();
  resetWritingView();
  readerPane.classList.remove('deep','has-headings');requestAnimationFrame(updateReading);
  const y=paper.scrollTop,n=current();
  renderBar();
  app.classList.toggle('editing',state.editing);
  if(!n){
    paper.innerHTML=`<div class="no-note">${icon(state.query?'SearchX':'BookOpen',44)}<h2>${state.query?'没有匹配的笔记':emptyTexts[state.view]}</h2>
      <span>${state.query?'试试其他关键词，或在全部笔记中搜索。':state.view==='trash'?'移入回收站的笔记可以在这里恢复。':'从左侧选择一篇笔记，或记录新的想法。'}</span>
      ${state.query?(state.view==='all'?'<button class="outlined" data-action="clear-search">清除搜索</button>':'<button class="outlined" data-action="global-search">搜索全部笔记</button>'):state.view==='trash'?'':'<button class="outlined" data-action="new">'+icon('Plus',16)+'新建笔记</button>'}</div>`;
    return;
  }
  if(state.editing&&!state.preview){
    buildEditor(n);
  }else{
    const inbound=state.data.notes.filter(m=>m!==n&&!m.deleted&&m.format==='md'&&m.body.includes('[['+titleOf(n)+']]'));
    const props=n.format==='md'&&n.body.length<=400000?parseNoteFrontmatter(n.body):null;
    const tags=props?n.tags.filter(t=>!props.tags.includes(t)):n.tags;
    paper.innerHTML=`<article class="article">
      ${coverMarkup(n)}
      <h1 class="article-title">${esc(titleOf(n))}</h1>
      <div class="metadata">
        <span class="date" title="更新于 ${esc(new Date(n.updated).toLocaleString('zh-CN'))}">${icon('CalendarDays',15)}<span id="date-value">${fullDate(n.updated)}</span></span>
        <span class="words">${icon('FileText',15)}${cached(n).words.toLocaleString('zh-CN')} 字</span>
        <span class="minutes">${icon('Clock3',15)}约 ${Math.max(1,Math.ceil(cached(n).words/350))} 分钟</span>
        ${tags.length?'<span class="meta-divider"></span><span class="meta-tags">'+tags.map(t=>badge(t)).join('')+'</span>':''}
        <button id="outline-btn" data-action="toc" title="浏览笔记目录" hidden>${icon('TableOfContents',16)}目录</button>
      </div>
      ${fileStrip(n)}<div class="prose"></div>
      ${inbound.length&&!state.preview&&!n.deleted?`<section class="refs"><h3>${icon('Link2',16)}提及这篇笔记</h3>${inbound.map(m=>`<button data-action="follow" data-key="${m.id}">${icon('FileText',15)}${esc(titleOf(m))}</button>`).join('')}</section>`:''}
      </article>`;
    drawBody(n,$('.prose'),props);currentHeadings();
  }
  paper.scrollTop=keep?y:0;
  if(!state.editing)highlightBody($('.prose'));
}