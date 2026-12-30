import { icons } from '../data/icons.js';
export function $(selector){return document.querySelector(selector);}

export function $$(selector){return Array.from(document.querySelectorAll(selector));}

export function esc(value){return String(value??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));}

export function icon(name,size=18){return `<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" class="ico i-${name}">${icons[name]||''}</svg>`;}

export function toast(message,kind='',undo){
  const el=document.createElement('div');
  el.className='toast '+kind;
  el.innerHTML=icon(kind==='warn'?'CircleAlert':'CheckCircle2',18)+'<span>'+esc(message)+'</span>';
  if(undo){
    const button=document.createElement('button'); button.textContent='撤销';
    button.onclick=()=>{el.remove();undo()};el.append(button);
  }
  $('#toasts').replaceChildren(el);
  setTimeout(()=>el.remove(),kind==='warn'||undo?6000:2700);
}

export function caption(name,action,label,cls='',extra='',size=18){return `<button class="icon-button ${cls}" data-action="${action}" title="${esc(label)}" aria-label="${esc(label)}" ${extra}>${icon(name,size)}</button>`;}

export function badge(tag,action='tag'){return `<button class="badge" data-action="${action}" data-key="${esc(tag)}">${icon('Hash',13)}${esc(tag)}</button>`;}

export function selectedAttr(on){return on?' aria-current="true"':''}