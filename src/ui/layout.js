import { state } from '../core/state.js';
import { applyPrefs, prefs, writePrefs } from '../core/prefs.js';
import { $, $$, esc, icon, selectedAttr } from '../core/dom.js';
import { listPane, readerPane } from '../features/attachments.js';
import { growEditor } from '../features/editor.js';
import { renderList } from './list.js';
import { reveal, viewNotes } from './actions.js';
import { app, current, drawer, narrow, paper } from '../core/env.js';
import { dialog, dialogRow, dismissMenu } from './modal.js';
import { renderBar } from './reader.js';
import { pad, titleOf } from '../core/utils.js';
import { touch } from '../core/storage.js';
import { renderNav } from '../features/search.js';
import { thumbnail } from '../data/scenes.js';
import { aiSettingLabel } from '../features/ai.js';
export function applyAppearance(){
  const night=document.documentElement.dataset.theme==='dark';
  document.documentElement.dataset.navigation=prefs.navigation==='paper'?'paper':'ink';
  document.documentElement.dataset.reading=prefs.reading==='serif'?'serif':'sans';
  const width=prefs.measure==='narrow'?670:prefs.measure==='wide'?1090:865;
  document.documentElement.style.setProperty('--measure',width+'px');
  const toggle=$('.theme-btn'),density=$('#density');
  document.documentElement.dataset.motion=prefs.motion===false?'off':'on';
  toggle.title=night?'切换为浅色':'切换为深色';
  toggle.setAttribute('aria-checked',String(night));
  listPane.classList.toggle('dense',!!prefs.dense);
  density.innerHTML=icon(prefs.dense?'LayoutList':'Rows3',18);
  density.title=prefs.dense?'显示笔记摘要':'切换到紧凑列表';
  density.setAttribute('aria-label',density.title);
  density.setAttribute('aria-pressed',String(!!prefs.dense));
  updatePaneSizes();
}

export function changeDisplay(name,value){
  prefs[name]=value;writePrefs();applyPrefs();
  if(state.editing)growEditor();
  requestAnimationFrame(updateReading);
}

export function switchTheme(){
  changeDisplay('theme',document.documentElement.dataset.theme==='dark'?'light':'dark');
}

export function switchDensity(){
  changeDisplay('dense',!prefs.dense);
  renderList();reveal();
}

export function updatePaneSizes(){
  const vw=document.documentElement.clientWidth;
  const bounds=(x,min,max)=>Math.max(min,Math.min(Math.round(x),max));
  const navMax=Math.min(320,vw-750);
  const sidebar=bounds(prefs.navWidth||bounds(vw*.168,211,262),196,navMax);
  const hidden=drawer()||app.classList.contains('nav-closed');
  const listMax=Math.min(490,vw-(hidden?0:sidebar)-462);
  const notes=bounds(prefs.listWidth||bounds(vw*.248,286,406),265,listMax);
  app.style.setProperty('--nav-w',sidebar+'px');
  app.style.setProperty('--list-w',notes+'px');
  for(const bar of $$('.pane-handle')){
    const nav=bar.dataset.pane==='nav';
    bar.setAttribute('aria-valuenow',nav?sidebar:notes);
    bar.setAttribute('aria-valuemin',nav?196:265);
    bar.setAttribute('aria-valuemax',Math.max(nav?196:265,nav?navMax:listMax));
  }
}

export function bindLayout(){
  const adjust=(bar,width)=>{
    const prop=bar.dataset.pane+'Width';
    if(width==null)delete prefs[prop];
    else prefs[prop]=Math.min(+bar.getAttribute('aria-valuemax'),Math.max(+bar.getAttribute('aria-valuemin'),width));
    updatePaneSizes();
  };
  for(const bar of $$('.pane-handle')){
    bar.onpointerdown=e=>{
      if(e.button!==0)return;
      e.preventDefault();dismissMenu();
      bar.setPointerCapture(e.pointerId);
      const start=e.clientX, size=bar.parentElement.offsetWidth;
      bar.classList.add('dragging');document.body.classList.add('resizing');
      bar.onpointermove=ev=>adjust(bar,size+ev.clientX-start);
      bar.onlostpointercapture=()=>{
        bar.onpointermove=null;bar.classList.remove('dragging');document.body.classList.remove('resizing');writePrefs();growEditor();updateReading();
      };
    };
    bar.ondblclick=()=>{adjust(bar,null);writePrefs();growEditor();updateReading()};
    bar.onkeydown=e=>{
      if(e.key==='Enter')return bar.ondblclick();
      if(!['ArrowLeft','ArrowRight'].includes(e.key))return;
      e.preventDefault();
      adjust(bar,bar.parentElement.offsetWidth+(e.key==='ArrowLeft'?-12:12));
      writePrefs();growEditor();updateReading();
    };
  }
  paper.addEventListener('scroll',updateReading,{passive:true});
  const observer=new ResizeObserver(()=>{updateReading()});
  observer.observe(paper);
  const responsive=()=>{
    updatePaneSizes();
    if(narrow()&&state.editing)app.classList.add('detail');
    if(narrow()&&app.classList.contains('focus')){app.classList.remove('focus');app.classList.add('detail');renderBar()}
  };
  window.addEventListener('resize',responsive);
  responsive();
}

export function updateReading(){
  const progress=$('#read-progress'),top=$('#go-top'),scrolled=paper.scrollTop;
  const height=paper.scrollHeight-paper.clientHeight;
  const ratio=height>1?Math.min(1,Math.max(0,scrolled/height)):0;
  progress.style.transform='scaleX('+ratio+')';
  top.hidden=scrolled<Math.min(paper.clientHeight*.7,385);
  const title=$('.article-title');
  readerPane.classList.toggle('deep',!!title&&!state.editing&&scrolled>title.offsetTop+title.offsetHeight);
}

export function smoothMove(){
  return prefs.motion===false||matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth';
}

export function showOutline(){
  const sections=$$('.prose h1,.prose h2,.prose h3,.prose h4');
  if(!sections.length)return;
  const first=Math.min(...sections.map(h=>Number(h.tagName[1])));
  const active=sections.filter(h=>h.getBoundingClientRect().top<=paper.getBoundingClientRect().top+50).at(-1);
  dialog('笔记目录',`<div class="outline-book">${icon('FileText',16)}<span class="truncate">${esc(titleOf(current()))}</span><small>${sections.length} 节</small></div>
      <div class="pick-list article-nav">${sections.map((h,i)=>`<button type="button" data-action="heading" data-key="${h.id}" style="--level:${Number(h.tagName[1])-first}"${selectedAttr(h===active)}><small>${pad(i+1)}</small><span>${esc(h.textContent)}</span></button>`).join('')}</div>`,'',null,'outline-dialog');
  const item=$('.article-nav [aria-current]');if(item)item.scrollIntoView({block:'nearest'});
}

export function inlineStar(id){
  const note=state.data.notes.find(n=>n.id===id);
  if(!note||note.deleted)return;
  note.star=!note.star;touch(note,false);
  if(state.view==='star'&&!note.star&&note===current()&&!state.editing)return viewNotes('star');
  renderList();renderNav();if(current()===note)renderBar();
}

export function currentHeadings(){
  const headings=!!$('.prose h1,.prose h2,.prose h3,.prose h4');
  readerPane.classList.toggle('has-headings',headings);
  const outline=$('#outline-btn');if(outline)outline.hidden=!headings;
}

export function settingsChoice(key,id,label,values,initial){
  const selected=prefs[key]??initial;
  return `<label class="pref-row">${label}<span class="pref-value"><select data-pref="${key}" id="${id}">${Object.entries(values).map(([k,v])=>`<option value="${k}" ${String(selected)===k?'selected':''}>${v}</option>`).join('')}</select>${icon('ChevronDown',14)}</span></label>`;
}

export function showSettings(){
  const samples=state.data.notes.filter(n=>n.sample&&!n.deleted);
  dialog('设置',`<section class="pref-look"><h3>外观与阅读</h3>
      <div class="pref-sample" aria-hidden="true">
        <div class="pref-side">${icon('BookOpen',17)}<i></i><i></i><i></i></div>
        <div class="pref-sheet"><img alt="" src="${thumbnail({cover:'lake'})}"><span>山高月小，水落石出。</span><i></i></div>
      </div>
      <div class="pref-grid">
        ${settingsChoice('theme','theme','主题',{light:'浅色',dark:'深色',system:'跟随系统'},'light')}
        ${settingsChoice('navigation','navigation','侧栏样式',{ink:'深蓝山景',paper:'跟随主题'},'ink')}
      </div>
      <div class="pref-grid typography">
        ${settingsChoice('reading','reading-font','正文字体',{sans:'系统黑体',serif:'宋体 / 衬线'},'sans')}
        ${settingsChoice('size','font-size','字号',{15:'15 px',16:'16 px',18:'18 px',20:'20 px'},16)}
        ${settingsChoice('measure','measure','阅读宽度',{narrow:'窄',normal:'标准',wide:'宽'},'normal')}
      </div>
      <label class="motion-option">交互动效<small>${matchMedia('(prefers-reduced-motion: reduce)').matches?'系统已减少动态效果':'切换与按压反馈'}</small>
        <input id="motion-setting" type="checkbox" role="switch" aria-label="交互动效" ${prefs.motion===false?'':'checked'}>
      </label>
    </section>
    <section class="pref-tools"><h3>工具与数据</h3>
      ${dialogRow('Sparkles','AI 服务',aiSettingLabel(),'ai-settings')}
      ${dialogRow('HardDrive','导入与备份','管理资料、录音和本地备份','backup')}
      ${dialogRow('Keyboard','使用指南','快捷键、笔记链接与离线存储','help')}
      ${samples.length?dialogRow('Trash2','移除示例笔记','将 '+samples.length+' 篇未修改的示例移入回收站','clear-samples'):''}
    </section>
    <div class="pref-about"><span>知屿 · 知识工作台 2.0</span><span>基于 offline-notes</span></div>`,'',null,'preferences wide');
  $$('#dialog [data-pref]').forEach(field=>{
    field.onchange=()=>changeDisplay(field.dataset.pref,field.value);
  });
}