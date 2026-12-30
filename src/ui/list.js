import { state } from '../core/state.js';
import { highlight, hits, snippet } from '../features/search.js';
import { $, caption, esc, icon, selectedAttr } from '../core/dom.js';
import { search, titleView } from '../core/env.js';
import { prefs } from '../core/prefs.js';
import { byFolder, folderName, shortDate, titleOf } from '../core/utils.js';
import { kindOf } from '../features/attachments.js';
import { orderGrip } from '../features/research.js';
import { thumbnail } from '../data/scenes.js';
export const emptyTexts={all:'还没有笔记',recent:'还没有浏览记录',star:'还没有收藏的笔记',folder:'文件夹里还没有笔记',tag:'这个标签下还没有笔记',trash:'回收站是空的'};

export function renderList(scroll=false){
  const list=hits(),total=list.length;
  $('#view-title').textContent=titleView();
  $('#view-title').title=titleView();
  $('#count').textContent=total;
  $('#hint').hidden=!!search.value;
  $('[data-action="clear-search"]').hidden=!search.value;
  $('#sort').hidden=['recent','trash'].includes(state.view);
  const manual=prefs.sort==='manual'&&!$('#sort').hidden;
  $('#sort').classList.toggle('manual',manual);
  $('#sort').title=manual?'手动排序 · 上下拖动笔记左侧手柄':'排序方式';
  $('#list-info').hidden=state.view!=='trash'||!state.data.notes.some(n=>n.deleted);
  $('#list-info').innerHTML='<span>手动清空前一直保留</span><button data-action="empty-trash">清空</button>';
  const container=$('#notes');
  const group=(symbol,title)=>`<div class="list-group">${icon(symbol,14)}<span>${title}</span></div>`;
  const useGroups=state.view!=='trash'&&state.view!=='recent'&&!state.query&&list.some(n=>n.pin);
  let markup=list.slice(0,state.pageCount).map((n,i)=>{
    const label=titleOf(n);
    const t=n.deleted||(state.view==='recent'?n.visited:prefs.sort==='created'?n.created:n.updated);
    const folder=byFolder(n.folder);
    const active=state.selected===n.id;
    const groupLabel=useGroups?(i===0?group('Pin','置顶笔记'):list[i-1].pin&&!n.pin?group('NotebookText','其他笔记'):''):'';
    const star=n.deleted?'':caption('Star','row-star',n.star?'取消收藏「'+label+'」':'收藏「'+label+'」','small row-star'+(n.star?' starred':''),`data-key="${n.id}" aria-pressed="${n.star}"`,16);
    const preview=!prefs.dense&&!active&&!state.query&&n.cover;
    return groupLabel+`<div class="note-line">
      <button class="note-item" data-action="note" data-key="${n.id}"${selectedAttr(active)} aria-label="${esc(label)}" title="${esc(label)}">
        <span class="item-heading">${!useGroups&&n.pin&&!n.deleted?icon('Pin',14):''}<span class="truncate">${highlight(label)}</span></span>
        <span class="item-description"><span class="item-snippet">${highlight(snippet(n))}</span>${preview?`<img class="list-thumb" data-index="${i}" alt="" loading="lazy" decoding="async" draggable="false">`:''}</span>
        <span class="item-meta"><span class="item-folder ${folder?.color||'slate'}">${icon('Folder',14)}<span class="truncate">${esc(folderName(n.folder))}</span></span>
          ${n.attachments?.length?`<span class="att-count">${icon(n.attachments.some(f=>kindOf(f)==='audio')?'AudioLines':'Paperclip',13)}${n.attachments.length}</span>`:''}
          <time>${shortDate(t)}</time></span>
      </button>${star}${manual?orderGrip(n.id,label,n.pin?'pinned':'normal'):''}
    </div>`;
  }).join('');
  if(total>state.pageCount)markup+='<button class="more-notes" data-action="more-notes">加载更多</button>';
  if(!total)markup=`<div class="empty-list">${icon(state.query?'SearchX':'Notebook',32)}<h3>${state.query?'未找到相关笔记':emptyTexts[state.view]}</h3>${state.query?'<button data-action="clear-search">清除搜索</button>':state.view==='star'?'<span>点击笔记右上角的星标即可收藏</span>':state.view==='trash'||state.view==='recent'?'':'<button data-action="new">新建笔记</button>'}</div>`;
  const y=container.scrollTop;
  container.innerHTML=markup;
  container.querySelectorAll('.list-thumb').forEach(img=>{img.src=thumbnail(list[Number(img.dataset.index)])});
  container.scrollTop=scroll?0:y;
}