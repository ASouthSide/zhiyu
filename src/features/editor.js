import { state } from '../core/state.js';
import { fileDate, folderName, titleOf } from '../core/utils.js';
import { app, modal, paper, popup } from '../core/dom-refs.js';
import { current, narrow } from '../core/env.js';
import { coverMarkup, coverSource, renderBar, renderReader } from '../ui/reader.js';
import { $, $$, caption, esc, icon } from '../core/dom.js';
import { fileStrip } from './attachments.js';
import { cached, hits, renderNav } from './search.js';
import { touch } from '../core/storage.js';
import { renderList } from '../ui/list.js';
import { pickLink } from '../ui/modal.js';
import { clearQuery, leaveEdit, reveal, viewNotes } from '../ui/actions.js';
import { drawBody } from './markdown.js';
export const templates={
  meeting:{name:'会议纪要',glyph:'Users',body:'## 会议信息\n\n- 时间  '+fileDate()+'\n- 参与人  \n\n## 讨论要点\n\n- \n\n## 最终决定\n\n- \n\n## 后续行动\n\n- [ ] 事项 · 负责人 · 截止时间\n'},
  reading:{name:'读书笔记',glyph:'BookOpen',body:'## 基本信息\n\n- 书名  \n- 作者  \n- 阅读日期  '+fileDate()+'\n\n## 核心观点\n\n\n## 摘录\n\n> \n\n## 我的思考\n\n\n## 可以尝试的行动\n\n- [ ] '},
  review:{name:'每周复盘',glyph:'ListChecks',body:'## 本周完成\n\n- \n\n## 遇到的困难\n\n\n## 收获与反思\n\n\n## 下周计划\n\n- [ ] \n- [ ] \n- [ ] '}
};

export const actions=[
  ['Heading2','标题','## '],['Bold','粗体','**','**'],['Italic','斜体','*','*'],['Strikethrough','删除线','~~','~~'],null,
  ['List','无序列表','- '],['ListOrdered','有序列表','1. '],['ListChecks','任务清单','- [ ] '],['Quote','引用','> '],null,
  ['Code','行内代码','`','`'],['Link2','网页链接','[','](https://)'],['FileSymlink','关联笔记','[[',']]']
];

export function buildEditor(n){
  paper.innerHTML=`<article class="article writing">
    ${coverMarkup(n)}
    <input id="edit-title" class="article-title" aria-label="笔记标题" placeholder="无标题笔记" autocomplete="off" value="${esc(n.title)}">
    <div class="attributes">
    <button type="button" class="choose-folder" data-action="move">${icon('Folder',15)}<span class="truncate">${esc(folderName(n.folder))}</span>${icon('ChevronDown',14)}</button>
    <div id="edit-tags"></div>
    <input id="add-tag" placeholder="＋ 添加标签" maxlength="32" aria-label="添加标签" list="saved-tags" autocomplete="off">
    <datalist id="saved-tags">${[...new Set(state.data.notes.filter(m=>!m.deleted).flatMap(m=>m.tags))].map(t=>'<option value="'+esc(t)+'"></option>').join('')}</datalist>
    </div>
    ${fileStrip(n)}<div class="format-bar${n.format==='plain'?' plain-mode':''}" role="toolbar" aria-label="编辑格式">
    ${actions.map((tuple,i)=>tuple?caption(tuple[0],'format',tuple[1],'small'+(i>=8?' extra-format':''),'data-key="'+i+'"',17):'<span class="tool-divider'+(i>4?' extra-format':'')+'"></span>').join('')}
    <span class="spacer"></span><button class="mode" data-action="toggle-format">${n.format==='plain'?'纯文本':'Markdown'}${icon('ChevronDown',13)}</button>
    ${caption('ChevronsDown','expand-formats','展开更多格式和文本模式','small format-toggle','aria-expanded="false"',17)}</div>
    <div class="editor-col">
      <div id="hl" aria-hidden="true"></div>
      <textarea id="editor" spellcheck="false" aria-label="笔记正文" placeholder="从这里开始记录…" rows="10"></textarea>
    </div>
    <div class="write-bottom"><span id="words"></span><span class="desktop-hint">Ctrl + Enter 完成</span></div>
    </article>`;
  renderEditTags();
  const ed=$('#editor');ed.value=n.body;
  $('#edit-title').oninput=e=>{n.title=e.target.value;onEdit(n);updateLiveTitle(n);if(state.splitNote&&/^\uFEFF?---/.test(n.body))queueLivePreview(n)};
  bindWriting(ed,n);
  $('#add-tag').onkeydown=e=>{
    if(e.isComposing)return;
    if(['Enter',',','，'].includes(e.key)){e.preventDefault();commitTag()}
    if(e.key==='Backspace'&&!e.target.value&&n.tags.length){n.tags.pop();renderEditTags();onEdit(n)}
  };
  $('#add-tag').onblur=commitTag;
  $('#add-tag').onchange=commitTag;
  $$('.format-bar button[data-action="format"]').forEach(btn=>{
    btn.disabled=n.format==='plain';btn.onmousedown=e=>e.preventDefault();
  });
  $('.format-toggle').onmousedown=e=>e.preventDefault();
  growEditor();
}

export function growEditor(){
  const ed=$('#editor');
  if(!ed)return;
  const scroll=paper.scrollTop;
  const height=ed.style.height;
  ed.style.height='1px';ed.style.height=ed.scrollHeight+5+'px';
  if(height)paper.scrollTop=scroll;
  const count=cached(current()).words;
  $('#words').textContent=count.toLocaleString('zh-CN')+' 字'+(count?' · 约 '+Math.ceil(count/350)+' 分钟':'');
}

export function renderEditTags(){
  $('#edit-tags').innerHTML=current().tags.map(tag=>`<button class="badge" data-action="remove-tag" title="移除标签" data-key="${esc(tag)}">${esc(tag)}${icon('X',12)}</button>`).join('');
}

export function commitTag(){
  const input=$('#add-tag'), n=current();
  if(!state.editing||!input||!n||!input.value.trim())return;
  const tags=input.value.split(/[,，、\n]/).map(x=>x.trim().replace(/^#+/,'').trim()).filter(Boolean);
  input.value='';
  n.tags=[...new Set([...n.tags,...tags])];renderEditTags();onEdit(n);
}

export function onEdit(n){
  touch(n);
  clearTimeout(state.editTimer);
  state.editTimer=setTimeout(()=>{renderList();renderNav()},190);
}

export function formatText(i,linkedTitle){
  const ed=$('#editor');
  if(!ed)return;
  let [name,label,left,right]=actions[i];
  if(name==='FileSymlink'&&linkedTitle==null)return pickLink();
  ed.focus();
  let from=ed.selectionStart, to=ed.selectionEnd,txt=linkedTitle||ed.value.slice(from,to);
  let inserted;
  let selectStart=from,selectEnd=to;
  if(right){
    if(!txt)txt=label;
    inserted=left+txt+right;
    selectStart=from+left.length;
    selectEnd=selectStart+txt.length;
    if(linkedTitle)selectStart=selectEnd=from+inserted.length;
  }else{
    from=ed.value.lastIndexOf('\n',from-1)+1;
    inserted=ed.value.slice(from,to).split('\n').map((line,j)=>(left==='1. '?j+1+'. ':left)+line).join('\n');
    selectStart=selectEnd=from+inserted.length;
  }
  replaceWritingRange(ed,from,to,inserted,selectStart,selectEnd);
}

export function finishEdit(){
  leaveEdit();const n=current();
  if(n&&!hits().includes(n)){state.view='all';state.key='';clearQuery()}
  if(!n)state.selected=hits()[0]?.id||'';
  if(!state.selected)app.classList.remove('detail','focus');
  renderNav();renderList();renderReader();reveal();
}

export function toggleStar(n){
  n.star=!n.star;touch(n,false);
  if(state.view==='star'&&!n.star)return viewNotes('star');
  renderBar();renderNav();renderList();
}

export function hlInline(text) {
  const tokens=/`[^`]{1,500}`|\*\*[^*]{1,500}\*\*|\*(?!\s)[^*]{1,400}\*|~~[^~]{1,400}~~|\[\[[^\]]{1,300}\]\]|\[[^\]]{1,500}\]\([^\s)]{1,2000}\)/g;
  const out=[];
  let from=0;
  for(const match of text.matchAll(tokens)){
    out.push(esc(text.slice(from,match.index)));
    const token=match[0],s=esc(token);
    if(token[0]==='`')out.push('<span class="t-code">'+s+'</span>');
    else if(token.startsWith('**'))out.push('<span class="t-mark">**</span><span class="t-bold">'+s.slice(2,-2)+'</span><span class="t-mark">**</span>');
    else if(token[0]==='*')out.push('<span class="t-mark">*</span><span class="t-italic">'+s.slice(1,-1)+'</span><span class="t-mark">*</span>');
    else if(token[0]==='~')out.push('<span class="t-strike">'+s+'</span>');
    else if(token.startsWith('[['))out.push('<span class="t-link">'+s+'</span>');
    else {
      const i=s.indexOf('](');
      out.push('<span class="t-mark">[</span><span class="t-link">'+s.slice(1,i)+'</span><span class="t-mark">](</span><span class="t-url">'+s.slice(i+2,-1)+'</span><span class="t-mark">)</span>');
    }
    from=match.index+token.length;
  }
  return out.join('')+esc(text.slice(from));
}

export function writingFence(raw){
  return /^ {0,3}(`{3,}|~{3,})/.exec(raw)?.[1]||'';
}

export function highlightWriting(src) {
  const out=[];
  let fence='';
  for(const raw of src.split('\n')){
    const marker=writingFence(raw);
    if(marker){
      if(!fence)fence=marker;
      else if(marker.startsWith(fence))fence='';
      out.push('<span class="t-fence">'+esc(raw)+'</span>');continue;
    }
    if(fence){out.push('<span class="t-code">'+esc(raw)+'</span>');continue}
    const h=raw.match(/^(#{1,6})(\s.*)?$/);
    if(h){out.push('<span class="t-h"><span class="t-mark">'+h[1]+'</span>'+esc(h[2]||'')+'</span>');continue}
    if(/^\s*([-*_])(\s*\1){2,}\s*$/.test(raw)){out.push('<span class="t-hr">'+esc(raw)+'</span>');continue}
    if(/^\s*>/.test(raw)){out.push('<span class="t-quote">'+esc(raw)+'</span>');continue}
    const lm=raw.match(/^(\s*)([-*+]|\d+[.)])(\s.*)?$/);
    if(lm){out.push(esc(lm[1])+'<span class="t-mark">'+esc(lm[2])+'</span>'+hlInline(lm[3]||''));continue}
    out.push(hlInline(raw));
  }
  return out.join('\n')+'\n';
}

export function paintHighlight(ta,n){
  const hl=$('#hl'),col=ta.parentNode;
  // Skip the mirror entirely during IME input and for very large documents.
  const enabled=n.format==='md'&&ta.value.length<=80000&&!col.classList.contains('composing');
  col.classList.toggle('painted',enabled);
  if(!enabled){hl.replaceChildren();return}
  hl.innerHTML=highlightWriting(ta.value);
  hl.scrollTop=ta.scrollTop;
}

export function replaceWritingRange(ta,start,end,text,selStart,selEnd=selStart){
  ta.focus({preventScroll:true});
  ta.setSelectionRange(start,end);
  let ok=false;
  try{ok=document.execCommand('insertText',false,text)}catch{}
  if(!ok){ta.setRangeText(text,start,end,'end');ta.oninput()}
  if(selStart!=null)ta.setSelectionRange(selStart,selEnd);
}

export function indentBlock(ta,outdent){
  const s=ta.selectionStart,e=ta.selectionEnd;
  const lineStart=ta.value.slice(0,s).lastIndexOf('\n')+1;
  const block=ta.value.slice(lineStart,e);
  const suffix=block.endsWith('\n')?'\n':'';
  const lines=suffix?block.slice(0,-1):block;
  const out=(outdent?lines.replace(/^(\t|  ?)/gm,''):lines.replace(/^/gm,'  '))+suffix;
  if(out!==block)replaceWritingRange(ta,lineStart,e,out,s===e?lineStart+out.length:lineStart,lineStart+out.length);
}

export function linkSelection(ta){
  const s=ta.selectionStart,e=ta.selectionEnd,sel=ta.value.slice(s,e)||'链接文字';
  const ins='['+sel+'](https://)',urlStart=s+ins.length-9;
  replaceWritingRange(ta,s,e,ins,urlStart,urlStart+8);
}

export function writingKeys(e){
  const ta=e.currentTarget;
  if(e.isComposing||e.keyCode===229||ta.parentNode.classList.contains('composing'))return;
  if((e.metaKey||e.ctrlKey)&&e.shiftKey&&e.key.toLowerCase()==='k'&&current()?.format==='md'){
    // Ctrl+K belongs to the library search here.
    e.preventDefault();e.stopPropagation();linkSelection(ta);return;
  }
  if(e.metaKey||e.ctrlKey||e.altKey)return;
  if(e.key==='Escape'&&!state.splitNote){ta.blur();return}
  const pos=ta.selectionStart;
  if(e.key==='Tab'){
    e.preventDefault();
    if(!e.shiftKey&&pos===ta.selectionEnd)replaceWritingRange(ta,pos,pos,'  ',pos+2);
    else indentBlock(ta,e.shiftKey);
    return;
  }
  if(e.key!=='Enter'||e.shiftKey||pos!==ta.selectionEnd||current()?.format!=='md')return;
  const lineStart=ta.value.slice(0,pos).lastIndexOf('\n')+1;
  const line=ta.value.slice(lineStart,pos);
  const li=line.match(/^(\s*)([-*+]|\d{1,9}[.)])\s+(\[[ xX]\]\s+)?(.*)$/);
  const bq=line.match(/^(\s*)>\s?(.*)$/);
  if(!li&&!bq)return;
  // Avoid continuing example lists inside code blocks.
  let fence='';
  for(const m of ta.value.slice(0,lineStart).matchAll(/^ {0,3}(`{3,}|~{3,})/gm)){
    if(!fence)fence=m[1];else if(m[1].startsWith(fence))fence='';
  }
  if(fence)return;
  e.preventDefault();
  const indent=li?li[1]:bq[1];
  if(!(li?li[4]:bq[2]).trim()&&(!ta.value[pos]||ta.value[pos]==='\n')){
    replaceWritingRange(ta,lineStart,pos,indent,lineStart+indent.length);return;
  }
  const marker=li?(/^\d/.test(li[2])?(parseInt(li[2],10)+1)+li[2].slice(-1):li[2]):'>';
  const next='\n'+indent+marker+' '+(li?.[3]?'[ ] ':'');
  replaceWritingRange(ta,pos,pos,next,pos+next.length);
}

export function bindWriting(ta,n){
  const hl=$('#hl');
  ta.addEventListener('keydown',writingKeys);
  ta.addEventListener('scroll',()=>{hl.scrollTop=ta.scrollTop});
  for(const name of ['compositionstart','compositionend'])ta.addEventListener(name,()=>{
    ta.parentNode.classList.toggle('composing',name==='compositionstart');
    paintHighlight(ta,n);
  });
  ta.oninput=()=>{
    n.body=ta.value;onEdit(n);growEditor();paintHighlight(ta,n);
    if(state.splitNote===n)queueLivePreview(n);
  };
  paintHighlight(ta,n);
  if(state.splitNote===n)mountLivePreview(n);
}

export function writingModes(){
  // The original actions toggle modes. Only the inactive segments should
  // dispatch one, so activating the selected mode never closes it.
  const segment=(id,label,glyph,title,action)=>`<button type="button" class="${id}-btn" aria-label="${label}" title="${title}" aria-pressed="${!action}"${action?' data-action="'+action+'"':''}>${icon(glyph,16)}<span>${label}</span></button>`;
  return `<div class="writing-modes" role="group" aria-label="写作视图">
    ${segment('write','编辑','SquarePen','编辑正文',state.preview?'preview':state.splitNote?'split-writing':'')}
    ${segment('split','分栏','Columns2','分栏编辑与实时预览',state.splitNote?'':'split-writing')}
    ${segment('read','预览','Eye','预览排版',state.preview?'':'preview')}
  </div>`;
}

export function resetWritingView(){
  clearTimeout(state.livePreviewTimer);
  $('#live-reading')?.remove();
  if(!state.editing||state.preview||state.splitNote!==current()||narrow())state.splitNote=null;
  app.classList.toggle('writing-split',!!state.splitNote);
}

export function updateLiveTitle(n){
  const el=$('#live-title');
  if(el)el.textContent=titleOf(n);
}

export function syncLivePreview(){
  const target=$('#preview-scroll');
  if(!state.splitNote||!state.linkScrolling||!target)return;
  const max=paper.scrollHeight-paper.clientHeight;
  target.scrollTop=max>0?paper.scrollTop/max*(target.scrollHeight-target.clientHeight):0;
}

export function renderLivePreview(n){
  const pane=$('#preview');
  if(!pane||n!==state.splitNote)return;
  pane.classList.remove('plaintext');
  drawBody(n,pane);
  syncLivePreview();
}

export function queueLivePreview(n){
  clearTimeout(state.livePreviewTimer);
  state.livePreviewTimer=setTimeout(()=>renderLivePreview(n),n.body.length>60000?300:90);
}

export function mountLivePreview(n){
  const panel=document.createElement('aside');
  panel.id='live-reading';
  panel.setAttribute('aria-label','实时预览');
  panel.innerHTML=`<div class="live-head">
    ${icon('BookOpen',17)}实时预览
    <button type="button" id="link-scroll" aria-pressed="${state.linkScrolling}" title="跟随左侧编辑区滚动">同步滚动<span aria-hidden="true" class="sync-track"></span></button></div>
    <div id="preview-scroll" class="scroll" tabindex="0">
      <article class="live-paper">
        ${n.cover?'<img class="live-cover" alt="" src="'+coverSource(n)+'">':''}
        <h1 id="live-title"></h1>
        <div id="preview" class="prose"></div>
      </article>
    </div>`;
  paper.after(panel);
  $('#link-scroll').onclick=e=>{
    state.linkScrolling=!state.linkScrolling;
    e.currentTarget.setAttribute('aria-pressed',String(state.linkScrolling));
    syncLivePreview();
  };
  updateLiveTitle(n);renderLivePreview(n);
}

export function toggleSplitWriting(){
  if(!state.editing||!current()||narrow())return;
  const ratio=paper.scrollTop/Math.max(1,paper.scrollHeight-paper.clientHeight);
  if(state.preview){
    state.preview=false;state.splitNote=current();renderReader();
  }else{
    state.splitNote=state.splitNote?null:current();
    resetWritingView();renderBar();
    if(state.splitNote)mountLivePreview(state.splitNote);
  }
  growEditor();
  paper.scrollTop=ratio*(paper.scrollHeight-paper.clientHeight);
  $('#editor').focus({preventScroll:true});
  syncLivePreview();
}

paper.addEventListener('scroll',syncLivePreview,{passive:true});

matchMedia('(max-width: 760px)').addEventListener('change',e=>{
  if(e.matches&&state.splitNote){resetWritingView();renderBar();growEditor()}
});

document.addEventListener('keydown',e=>{
  if(!state.splitNote||modal.open||!popup.hidden||e.isComposing)return;
  if(e.key==='Escape'){
    e.preventDefault();e.stopPropagation();toggleSplitWriting();
  }else if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'&&!e.shiftKey)toggleSplitWriting();
},true);