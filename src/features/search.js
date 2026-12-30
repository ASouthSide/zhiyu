import { Marked } from 'marked';
import { state } from '../core/state.js';
import { manualOrder, orderGrip, readingAbstract } from './research.js';
import { byFolder, folderName, normalized, shortDate, titleOf } from '../core/utils.js';
import { prefs } from '../core/prefs.js';
import { $, caption, esc, icon, selectedAttr } from '../core/dom.js';
import { app, isDesk, modal, paper, search, views } from '../core/env.js';
import { showStorage } from '../core/storage.js';
import { updateDesk } from './desk.js';
import { clearQuery, doSearch, openNote, reveal, viewNotes } from '../ui/actions.js';
import { renderList } from '../ui/list.js';
import { renderReader } from '../ui/reader.js';
import { dismissMenu, fullSearch } from '../ui/modal.js';
import { attachmentIcon } from './attachments.js';
export const searchCache=new WeakMap();

export function cleanText(n){
  if(n.format==='plain')return n.body;
  return n.body.replace(/!?\[([^\]\n]*)\]\([^\n)]*\)/g,'$1').replace(/^ {0,3}([#>*+-]+\s+|[0-9]+\.\s+|\`\`\`\S*)/gm,'').replace(/\[\[([^\]\n]+)\]\]/g,'$1').replace(/[*_~\`]/g,'');
}

export function cached(n){
  if(!searchCache.has(n)){
    const text=cleanText(n);
    const excerpt=n.format==='md'&&n.body.startsWith('---')?readingAbstract(n):'';
    const snippet=(excerpt||text).slice(0,650).replace(/\s+/g,' ').trim()||(n.attachments||[]).map(a=>a.name).join(' · ');
    const index=normalized([n.title,...n.tags,...(n.attachments||[]).map(a=>a.name),n.body].join(' '));
    searchCache.set(n,{snippet,index,words:(text.match(/[\u3400-\u9fff\uf900-\ufaff\u3041-\u30ff]|[a-zA-Z0-9\u00c0-\u024f]+|[\uac00-\ud7af]/gu)||[]).length});
  }
  return searchCache.get(n);
}

export const terms=(value=state.query)=>normalized(value.trim()).split(/\s+/).filter(Boolean).slice(0,20);

export function hits(value=state.query,scope=state.view){
  const words=terms(value);
  const matches=state.data.notes.filter(n=>{
    if((scope==='trash')!==!!n.deleted)return false;
    if(scope==='star'&&!n.star||scope==='recent'&&!n.visited||scope==='folder'&&n.folder!==state.key||scope==='tag'&&!n.tags.includes(state.key))return false;
    if(!words.length)return true;
    const c=cached(n).index,folder=normalized(folderName(n.folder));
    return words.every(w=>c.includes(w)||folder.includes(w)||w.startsWith('#')&&n.tags.some(t=>normalized(t).includes(w.slice(1))));
  });
  const titleSort=new Intl.Collator('zh-Hans-CN',{numeric:true});
  const manual=prefs.sort==='manual'?manualOrder('notes'):null;
  return matches.sort((a,b)=>{
    if(scope==='trash')return b.deleted-a.deleted;
    if(scope==='recent')return b.visited-a.visited;
    return (+b.pin)-(+a.pin)||(manual?manual(a,b):prefs.sort==='title'?titleSort.compare(titleOf(a),titleOf(b)):prefs.sort==='created'?b.created-a.created:b.updated-a.updated)||a.id.localeCompare(b.id);
  });
}

export function renderNav(){
  const active=state.data.notes.filter(n=>!n.deleted);
  const counts={all:active.length,star:active.filter(n=>n.star).length,trash:state.data.notes.length-active.length};
  $('#views').innerHTML=Object.entries(views).map(([v,[glyph,title]])=>`<button class="nav-row" data-action="view" data-key="${v}"${selectedAttr(!isDesk()&&state.view===v)}>${icon(glyph)}${title}<span class="counter">${counts[v]||''}</span></button>`).join('');
  const fs=state.data.folders.slice();
  if(active.some(n=>!n.folder)||state.view==='folder'&&!state.key)fs.push({id:'',color:'slate',name:'未分类'});
  $('#folders').hidden=state.foldersHidden;
  $('[data-action="toggle-folders"]').setAttribute('aria-expanded',String(!state.foldersHidden));
  $('#folders').innerHTML=fs.map(f=>`<div class="folder-row">
    <button class="nav-row" data-action="folder" data-key="${f.id}"${selectedAttr(state.view==='folder'&&state.key===f.id)}>
      <span class="folder-icon ${f.color}">${icon('Folder',18)}</span>
      <span class="truncate" title="${esc(f.name)}">${esc(f.name)}</span>
      <span class="counter">${active.filter(n=>n.folder===f.id).length}</span>
    </button>
    ${f.id?caption('Ellipsis','folder-menu','管理'+f.name,'folder-more small','data-key="'+f.id+'"'):''}${f.id&&state.data.folders.length>1?orderGrip(f.id,f.name):''}</div>`).join('')||'<button data-action="new-folder" class="muted-action">新建文件夹</button>';
  const map=new Map();
  active.forEach(n=>n.tags.forEach(tag=>map.set(tag,1+(map.get(tag)||0))));
  const tags=Array.from(map.keys()).sort((a,b)=>map.get(b)-map.get(a)||a.localeCompare(b,'zh'));
  $('#tag-cloud').hidden=state.tagsHidden;
  $('[data-action="toggle-tags"]').setAttribute('aria-expanded',String(!state.tagsHidden));
  $('#tag-cloud').innerHTML=(state.allTags?tags:tags.slice(0,6)).map(t=>`<button class="tag-item" data-action="tag" data-key="${esc(t)}"${selectedAttr(state.view==='tag'&&state.key===t)}>${icon('Hash',13)}<span class="truncate">${esc(t)}</span></button>`).join('')+
    (tags.length>6?`<button class="tag-item rest-tags" data-action="all-tags">${state.allTags?'收起':'+'+(tags.length-6)}</button>`:'')||
    '<span class="empty-tags">编辑笔记时可以添加标签</span>';
  showStorage();
  if(isDesk())updateDesk();
}

export function highlight(txt,value=state.query){
  const words=terms(value);
  if(!words.length)return esc(txt);
  const re=literalPattern(value);
  let html='',start=0;
  for(const match of txt.matchAll(re)){
    html+=esc(txt.slice(start,match.index))+'<mark>'+esc(match[0])+'</mark>';
    start=match.index+match[0].length;
  }
  return html+esc(txt.slice(start));
}

export function snippet(n,value=state.query){
  const s=cached(n).snippet;
  if(value)for(const word of terms(value)){
    if(!normalized(s.slice(0,65)).includes(word)){
      const i=normalized(n.body).indexOf(word);
      if(i>=0){
        const body=n.body.slice(Math.max(i-16,0),i+110);
        return (i>16?'…':'')+cleanText({body,format:n.format}).replace(/\s+/g,' ');
      }
    }
  }
  return s.slice(0,112)||'暂无内容';
}

export function literalPattern(value=state.query){
  const parts=terms(value).sort((a,b)=>b.length-a.length).map(x=>x.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'));
  return new RegExp(parts.join('|'),'igu');
}

export function resetMatches(){
  state.marks=[];state.activeMatch=0;
  $('#match-bar')?.remove();
  $('#qa-jump')?.remove();
}

export function highlightBody(root){
  if(!state.query||state.editing)return;
  const pattern=literalPattern(),walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);
  const nodes=[];
  for(let node=walker.nextNode();node;node=walker.nextNode()){
    pattern.lastIndex=0;
    if(pattern.test(node.textContent))nodes.push(node);
  }
  const cap=2500;
  for(const node of nodes){
    if(state.marks.length===cap)break;
    let last=0;
    const fragment=document.createDocumentFragment(),s=node.textContent;
    pattern.lastIndex=0;
    for(const match of s.matchAll(pattern)){
      fragment.append(s.slice(last,match.index));
      const el=document.createElement('mark');el.textContent=match[0];
      state.marks.push(el);fragment.append(el);last=match.index+match[0].length;
      if(state.marks.length===cap)break;
    }
    fragment.append(s.slice(last));node.replaceWith(fragment);
  }
  if(!state.marks.length)return;
  const bar=document.createElement('div');bar.id='match-bar';
  bar.innerHTML=icon('Search',14)+'<span class="truncate">'+esc(state.query)+'</span><span class="spacer"></span><span class="match-count">正文 <b id="match-num"></b> / '+state.marks.length+(state.marks.length===cap?'+':'')+'</span>'+
    caption('ChevronUp','prev-match','上一处匹配','small','',16)+caption('ChevronDown','next-match','下一处匹配','small','',16)+
    caption('X','clear-matches','结束搜索','small','',15);
  paper.before(bar);
  goMatch(0);
}

export function goMatch(delta){
  if(!state.marks.length)return;
  state.marks[state.activeMatch].classList.remove('current-match');
  state.activeMatch=(state.activeMatch+delta+state.marks.length)%state.marks.length;
  const target=state.marks[state.activeMatch];
  target.classList.add('current-match');
  $('#match-num').textContent=state.activeMatch+1;
  const rect=target.getBoundingClientRect(),bound=paper.getBoundingClientRect();
  if(delta||rect.top<bound.top||rect.bottom>bound.bottom-24)target.scrollIntoView({block:'center',inline:'nearest'});
}

export function finishSearch(){
  clearQuery();renderList();renderReader(true);reveal();
}

export const markdown=new Marked({gfm:true,breaks:true});

markdown.use({
  extensions:[{
    name:'noteRef',level:'inline',
    start(text){return text.indexOf('[[')},
    tokenizer(text){
      const m=/^\[\[([^\]\n]{1,300})\]\]/.exec(text);
      if(m)return {type:'noteRef',raw:m[0],target:m[1].trim()};
    },
    renderer({target}){return `<button class="wikilink" data-target="${esc(target)}">${esc(target)}</button>`}
  }],
  renderer:{
    html({text}){return esc(text)},
    image({text}){return '<em>〔图片 · '+esc(text||'未嵌入')+'〕</em>'},
    link({href,tokens}){
      const body=this.parser.parseInline(tokens);
      const ref=/^zhiyu:([\w-]{1,100})$/.exec(href);
      if(ref)return '<button class="wikilink" data-ref="'+ref[1]+'">'+body+'</button>';
      return /^https?:\/\/[^\s]+$/i.test(href)?`<a href="${esc(href)}" rel="noreferrer noopener" target="_blank">${body}</a>`:body;
    }
  }
});

export function retrievalTerms(question) {
  const normal = text => text.normalize('NFKC').toLowerCase();
  const query = normal(question.slice(0, 512))
    .replace(/请问|请帮我|告诉我|为什么|什么时候|哪一天|哪天|哪一日|几号|什么|怎样|如何|怎么(?:样)?|哪些|哪个|多少|是否|可以|能否|有没有|提到了?|总结一下|帮我|有哪些|需要|应该|关于|[的了吗呢呀]/g, ' ')
    .replace(/([\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]+)/gu, ' $1 ');
  const words = query.match(/[\p{L}\p{N}]+/gu) || [];
  const terms = new Map();
  for (const word of words) {
    if (terms.size >= 48) break;
    if (/^(?:a|an|are|and|about|can|do|does|for|how|i|in|is|my|of|on|or|please|the|to|what|when|where|which|why|with)$/u.test(word)) continue;
    if (!/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u.test(word)) {
      terms.set(word, 2);
      continue;
    }
    // Overlapping pairs keep Chinese keywords searchable even within a question
    // that has no spaces. An exact longer phrase scores an additional bonus.
    const chars = Array.from(word);
    if (chars.length === 1 && words.length === 1) terms.set(word, 1);
    if (chars.length > 2 && chars.length <= 20) terms.set(word, 2);
    for (let i = 1; i < chars.length && terms.size < 48; i++) terms.set(chars[i-1] + chars[i], 1);
  }
  return terms;
}

export function retrieveNotes(notes, question, limit = 6) {
  if (!Array.isArray(notes) || typeof question !== 'string' || !(limit > 0)) return [];
  const normal = text => text.normalize('NFKC').toLowerCase();
  const terms = retrievalTerms(question);
  if (!terms.size) return [];
  const patterns = Array.from(terms, ([term, weight]) => ({
    // Tokens contain only letters and digits. Match Latin words at boundaries,
    // so "API" matches "配置API" but not "capital".
    re: new RegExp(/^[a-z0-9]+$/.test(term) ? '\\b' + term + '\\b' : term, 'u'), weight
  }));
  const scoreText = value => {
    const text = normal(value);
    let score = 0;
    for (const {re, weight} of patterns) {
      const index = text.search(re);
      if (index < 0) continue;
      // Prefer a window with context on both sides rather than a clipped match.
      const center = 1 - Math.abs(index * 2 / text.length - 1);
      score += weight * (1 + center * 0.1);
    }
    return score;
  };

  const results = [];
  const size = 780, step = size / 2;
  for (const note of notes) {
    if (!note || note.deleted || typeof note.body !== 'string') continue;
    const body = note.body.replace(/<!--[\s\S]*?(?:-->|$)/g, '')
      .replace(/!?\[([^\[\]\n]*)\]\([^\n)]*\)/g, '$1')
      .replace(/^ {0,3}\[[^\]\n]+\]:[ \t]+.*$/gm, '').trim();
    if (!body) continue;
    const title = note.title?.trim() || '';
    const titleScore = scoreText(title) * 1.5;
    let best = 0, start = 0;
    for (let offset = 0; ; offset += step) {
      const from = Math.max(0, Math.min(offset, body.length - size));
      const text = body.slice(from, from + size);
      // A passing reference should not outrank the actual article it links to.
      const unlinked = text.replace(/\[\[[^\]\n]{1,300}\]\]/g, ' ');
      const score = text === unlinked ? scoreText(text) : .86*scoreText(unlinked) + .14*scoreText(text);
      if (score > best) { best = score; start = from; }
      if (from + size >= body.length) break;
    }
    // One incidental pair in a long multi-term question is weak evidence.
    if (!titleScore && (!best || (terms.size >= 7 && best < 1.2))) continue;
    let end = Math.min(start + size, body.length);
    // Never cut a surrogate pair at either edge of the excerpt.
    if (start && /[\udc00-\udfff]/.test(body[start])) start--;
    if (end < body.length && /[\udc00-\udfff]/.test(body[end])) end++;
    const excerpt = (start ? '…' : '') + body.slice(start, end).trim() + (end < body.length ? '…' : '');
    results.push({id: note.id, title: title || '无标题笔记', excerpt, score: best + titleScore});
  }
  results.sort((a, b) => b.score - a.score);
  // Avoid filling the source picker with incidental matches on common pairs.
  return results.slice(0, limit).filter(match => match.score >= 0.24 * results[0].score);
}

export function quickSearch(){
  dismissMenu();
  app.classList.remove('nav-open');
  modal.className='quick-search';
  modal.innerHTML=`<div class="quick-bar">
    <label for="quick-query" id="dialog-title" aria-label="搜索全部资料">${icon('Search',22)}</label>
    <input id="quick-query" type="text" role="combobox" aria-label="搜索全部资料" aria-autocomplete="list" aria-expanded="true" aria-controls="quick-results" maxlength="256" autocomplete="off" spellcheck="false" autofocus placeholder="搜索标题、正文、标签或附件名">
    <button id="quick-clear" hidden class="icon-button" aria-label="清除关键词">${icon('CircleX',17)}</button>
    <button aria-label="关闭搜索" data-action="close-dialog"><kbd>Esc</kbd><span>取消</span></button>
  </div>
  <div class="quick-heading"><span id="quick-count" role="status"></span><span>${icon('ShieldCheck',14)}本机搜索</span></div>
  <div id="quick-results" class="scroll" role="listbox" aria-label="匹配的资料"></div>
  <div class="quick-foot">
    <span><kbd>↑</kbd><kbd>↓</kbd> 选择 <kbd>Enter</kbd> 打开</span>
    <button id="quick-all">在全部笔记中查看${icon('ArrowRight',16)}</button>
  </div>`;
  const input=$('#quick-query'),list=$('#quick-results'),clear=$('#quick-clear');
  let rows=[],active=-1;
  function select(i,scroll=false){
    if(!rows.length)return;
    list.children[active]?.setAttribute('aria-selected','false');
    active=(i+rows.length)%rows.length;
    const row=list.children[active];
    row.setAttribute('aria-selected','true');
    input.setAttribute('aria-activedescendant',row.id);
    if(scroll)row.scrollIntoView({block:'nearest'});
  }
  function render(){
    const value=input.value.trim(),words=terms(value);
    const matches=hits(value);
    if(value){
      // Prefer exact titles and partial title matches while retaining the
      // normal library ordering for tied results.
      const exact=normalized(value),scores=new Map();
      for(const n of matches){
        const title=normalized(titleOf(n));
        scores.set(n,title===exact?Infinity:words.filter(w=>title.includes(w)).length);
      }
      matches.sort((a,b)=>scores.get(b)-scores.get(a));
    }else matches.sort((a,b)=>b.visited-a.visited||b.updated-a.updated);
    rows=matches.slice(0,value?20:6);
    clear.hidden=!input.value;
    $('#quick-count').textContent=value?'找到 '+matches.length+' 篇资料'+(matches.length>rows.length?' · 显示前 '+rows.length+' 篇':''):'最近浏览与更新';
    list.innerHTML=rows.map((n,i)=>{
      const folder=byFolder(n.folder),files=n.attachments||[];
      const file=files.find(f=>words.some(w=>normalized(f.name).includes(w)));
      const foundTags=n.tags.map(t=>'#'+t).filter(t=>words.some(w=>normalized(t).includes(w)));
      const excerpt=file?.name||foundTags.join('  ')||snippet(n,value);
      const glyph=files.length?attachmentIcon(file||files[0]):n.tags.includes('知识问答')?'MessagesSquare':'FileText';
      return `<div class="quick-item ${folder?.color||'slate'}" data-index="${i}" id="quick-row-${i}" role="option" aria-selected="false">
        <div class="quick-symbol">${icon(glyph,19)}</div>
        <div class="quick-copy">
          <b class="truncate">${highlight(titleOf(n),value)}</b>
          <span class="quick-meta"><span class="truncate">${highlight(folderName(n.folder),value)}</span><span class="truncate">${highlight(excerpt,value)}</span></span>
        </div>
        <time>${shortDate(n.updated)}</time>${icon('CornerDownLeft',17)}
      </div>`;
    }).join('') || `<div class="quick-empty" role="presentation">${icon('SearchX',30)}<b>${value?'未找到相关资料':'还没有资料'}</b>${value?'请检查关键词或减少搜索条件':'导入文件或新建笔记后即可搜索'}</div>`;
    list.scrollTop=0;active=-1;
    input.removeAttribute('aria-activedescendant');
    select(0);
  }
  function pick(i){
    const note=rows[i];
    if(!note)return;
    modal.close();
    search.value=state.query=input.value.trim();
    openNote(note.id,true);
  }
  input.oninput=e=>{if(!e.isComposing)render()};
  input.oncompositionend=render;
  input.onkeydown=e=>{
    if(e.isComposing)return;
    if(!['Escape','ArrowUp','ArrowDown','Enter'].includes(e.key))return;
    e.stopPropagation();e.preventDefault();
    if(e.key==='Escape')modal.close();
    else if(e.key==='Enter')pick(active);
    else select(active+(e.key==='ArrowDown'?1:-1),true);
  };
  list.onpointermove=e=>{
    const item=e.target.closest('.quick-item');
    if(e.pointerType==='mouse'&&item&&+item.dataset.index!==active)select(+item.dataset.index);
  };
  list.onclick=e=>{
    const item=e.target.closest('.quick-item');
    if(item)pick(+item.dataset.index);
  };
  clear.onclick=()=>{input.value='';render();input.focus()};
  $('#quick-all').onclick=()=>{
    modal.close();viewNotes('all');
    if(input.value.trim()){search.value=input.value.trim();doSearch()}
    fullSearch();
  };
  render();modal.showModal();input.focus();
}