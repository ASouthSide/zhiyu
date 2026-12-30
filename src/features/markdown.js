import { state } from '../core/state.js';
import { markdown, renderNav } from './search.js';
import { fullDate, titleOf } from '../core/utils.js';
import { $, badge, icon } from '../core/dom.js';
import { touch } from '../core/storage.js';
import { renderList } from '../ui/list.js';
export function safeMarkdown(source){
  const fragment=document.createElement('template');
  fragment.innerHTML=markdown.parse(source,{async:false});
  const allowedTags=new Set('H1 H2 H3 H4 H5 H6 A P BUTTON UL OL LI INPUT BLOCKQUOTE STRONG EM DEL CODE PRE HR BR TABLE THEAD TBODY TD TH TR'.split(' '));
  for(const el of fragment.content.querySelectorAll('*')){
    if(!allowedTags.has(el.tagName)){el.replaceWith(document.createTextNode(el.textContent));continue}
    const allowed={A:['href','rel','target'],OL:['start'],BUTTON:['data-target','data-ref','class'],INPUT:['disabled','type','checked'],TD:['align'],TH:['align']}[el.tagName]||[];
    for(const attr of Array.from(el.attributes))if(!allowed.includes(attr.name))el.removeAttribute(attr.name);
    if(el.tagName==='A'&&!/^https?:\/\//i.test(el.getAttribute('href')||''))el.removeAttribute('href');
  }
  return fragment.content;
}

export function parseNoteFrontmatter(source){
  const match=/^\uFEFF?---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/.exec(source.slice(0,32772));
  if(!match||match[0].length>32768)return null;
  const entries=[],fields=Object.create(null);
  let field;
  const unquote=s=>{
    if(s.startsWith('"')&&s.endsWith('"')){
      try{return JSON.parse(s)}catch{return s}
    }
    return s.length>1&&s.startsWith("'")&&s.endsWith("'")?s.slice(1,-1).replace(/''/g,"'"):s;
  };
  for(const line of match[1].split(/\r?\n/)){
    if(!line.trim()||line.trimStart().startsWith('#'))continue;
    const item=/^\s*-\s+(.*)$/.exec(line);
    if(field&&item){
      field.values.push(unquote(item[1].trim()));continue;
    }
    const pair=/^([\p{L}\p{N}_][\p{L}\p{N}_ .-]{0,95}):(?:[ \t]+(.*))?$/u.exec(line);
    if(!pair)return null;
    const value=(pair[2]||'').trim();
    let values=value?[unquote(value)]:[];
    if(value.startsWith('[')&&value.endsWith(']')&&!value.startsWith('[[')){
      // Inline flow lists, with quoted commas kept inside each entry.
      values=(value.slice(1,-1).match(/"(?:[^"\\]|\\.)*"|'(?:[^']|'')*'|[^,"']+/g)||[])
        .map(s=>s.trim()).filter(Boolean).map(unquote);
    }
    field={key:pair[1].trim(),values};
    entries.push(field);
  }
  if(!entries.length)return null;
  for(const {key,values} of entries)fields[key.toLowerCase()]=values.join('、');
  const values=name=>entries.filter(f=>f.key.toLowerCase()===name).flatMap(f=>f.values);
  const tags=[...new Set(values('tags').map(s=>s.trim().replace(/^#+/,'')).filter(Boolean))];
  return {body:source.slice(match[0].length),fields,entries,title:fields.title||'',tags};
}

export function propertyCard(n,props,root){
  const labels=new Map([
    ['title','题名'],['authors','作者'],['author','作者'],['type','类型'],['journal','期刊'],
    ['year','年份'],['volume','卷'],['issue','期'],['pages','页码'],['doi','DOI'],['catalog','题录来源'],['pmid','PMID'],['pmcid','PMCID'],['pii','PII'],['tags','标签'],['name','名称'],['description','说明']
  ]);
  const card=document.createElement('dl');
  card.className='note-properties';
  card.setAttribute('aria-label','笔记属性');
  for(const {key,values} of props.entries){
    const kind=key.toLowerCase(),text=values.join('、');
    if(kind==='title'&&text===titleOf(n))continue;
    const row=document.createElement('div'),name=document.createElement('dt'),value=document.createElement('dd');
    name.textContent=labels.get(kind)||key;
    if(kind==='tags'&&props.tags.length){
      if(card.querySelector('.property-tags'))continue;
      row.className='property-tags';
      for(const tag of props.tags){
        if(n.tags.includes(tag)&&root.closest('.article')&&!state.editing&&!n.deleted){
          value.insertAdjacentHTML('beforeend',badge(tag));
        }else{
          const chip=document.createElement('span');chip.textContent='#'+tag;value.append(chip);
        }
        value.append(' ');
      }
    }else{
      if(kind==='doi')row.className='property-doi';
      value.textContent=text||'—';
    }
    row.append(name,value);card.append(row);
  }
  if(card.childElementCount)root.prepend(card);
}

export function renderQuote(el){
  const first=el.firstElementChild,marker=first?.firstChild;
  if(first?.tagName!=='P'||marker?.nodeType!==Node.TEXT_NODE||!/^\[!info\](?:\s|$)/i.test(marker.data)){
    el.insertAdjacentHTML('afterbegin',icon('Quote',22));return;
  }
  // Keep the Markdown nodes in both the heading and the callout body, so
  // wikilinks, tasks and source references keep their original handlers.
  marker.data=marker.data.slice(7).trimStart();
  const foldable=!state.query&&!el.querySelector('h1,h2,h3,h4');
  const box=document.createElement(foldable?'details':'blockquote');
  const head=document.createElement(foldable?'summary':'div');
  if(foldable)box.open=true;
  box.className='note-info';head.className='note-info-title';
  const title=document.createElement('span');
  while(first.firstChild&&first.firstChild.nodeName!=='BR')title.append(first.firstChild);
  if(!title.textContent.trim())title.textContent='信息';
  if(first.firstChild)first.firstChild.remove();
  if(!first.childNodes.length)first.remove();
  head.innerHTML=icon('Info',17);
  head.append(title);
  if(foldable)head.insertAdjacentHTML('beforeend',icon('ChevronDown',16));
  box.append(head,...el.childNodes);el.replaceWith(box);
}

export function taskPositions(body){
  const pos=[];let offset=0,fence='';
  for(const line of body.split('\n')){
    const marker=/^\s*(\`{3,}|~{3,})/.exec(line);
    if(marker){if(!fence)fence=marker[1];else if(marker[1].startsWith(fence))fence=''}
    if(!fence){
      const m=/^\s*(?:>\s*)*(?:[-*+]|\d+[.)])\s+\[([ xX])\]\s+/.exec(line);
      if(m)pos.push(offset+m[0].lastIndexOf('[')+1);
    }
    offset+=line.length+1;
  }
  return pos;
}

export function drawBody(n,root,props){
  if(n.format==='plain'||n.body.length>400000){
    root.textContent=n.body;root.classList.add('plaintext');return;
  }
  try{
    if(props===undefined)props=parseNoteFrontmatter(n.body);
    root.replaceChildren(safeMarkdown(props?props.body:n.body));
    if(props){
      const heading=root.firstElementChild;
      if(heading?.tagName==='H1'&&heading.textContent.trim()===titleOf(n)&&!heading.querySelector('a,button'))heading.remove();
      propertyCard(n,props,root);
    }
  }
  catch{root.textContent=n.body;root.classList.add('plaintext');return;}
  if(!n.body.trim())root.innerHTML='<p class="no-text">暂无内容</p>';
  root.querySelectorAll('button[data-target]').forEach(e=>{
    e.dataset.action='link';e.classList.toggle('missing',!state.data.notes.some(m=>!m.deleted&&titleOf(m)===e.dataset.target));
  });
  root.querySelectorAll('button[data-ref]').forEach(e=>{
    const id=e.dataset.ref;
    if(!/^[\w-]{1,100}$/.test(id)){e.replaceWith(e.textContent);return}
    e.dataset.action='local-reference';e.dataset.key=id;
    if(/^\d{1,3}$/.test(e.textContent)){
      e.classList.add('note-cite');
      e.setAttribute('aria-label','打开来源 '+e.textContent);
      e.title=titleOf(state.data.notes.find(m=>m.id===id&&!m.deleted)||{title:'找不到来源'});
    }
    e.classList.toggle('missing',!state.data.notes.some(m=>!m.deleted&&m.id===id));
  });
  root.querySelectorAll('blockquote').forEach(renderQuote);
  const checks=root.querySelectorAll('input[type=checkbox]');
  if(checks.length&&!n.deleted&&!state.editing){
    const pos=taskPositions(n.body);
    if(pos.length===checks.length)checks.forEach((el,i)=>{
      el.disabled=false;
      el.setAttribute('aria-label','完成任务 '+(i+1));
      el.onchange=()=>{
        const at=pos[i];
        n.body=n.body.slice(0,at)+(el.checked?'x':' ')+n.body.slice(at+1);
        touch(n);renderList();renderNav();
        if($('#date-value'))$('#date-value').textContent=fullDate(n.updated);
      };
    });
  }
  root.querySelectorAll('table').forEach(t=>{
    const wrap=document.createElement('div');wrap.className='table-scroll';t.replaceWith(wrap);wrap.append(t);
  });
  root.querySelectorAll('h1,h2,h3,h4').forEach((h,i)=>h.id='heading-'+i);
}