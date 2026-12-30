import { state } from '../core/state.js';
import { prefs, writePrefs } from '../core/prefs.js';
import { app, desk, drawer, isDesk, modal, narrow, paper } from '../core/env.js';
import { $, $$ } from '../core/dom.js';
import { results } from '../features/portable.js';
import { listPane, readerPane } from '../features/attachments.js';
import { applyAppearance } from './layout.js';
export const motion=(()=>{
  const reduce=matchMedia('(prefers-reduced-motion: reduce)');
  const enabled=()=>!document.hidden&&prefs.motion!==false&&!reduce.matches&&!!Element.prototype.animate;
  const running=new Set(),held=new Map(),presses=new WeakMap();
  function play(el,id,frames,duration,easing='linear',fill='none',delay=0){
    if(!enabled()||!el?.isConnected)return;
    const name='zhiyu-'+id;
    for(const a of running)if(a.id===name&&a.effect.target===el)a.cancel();
    const a=el.animate(frames,{duration,easing,fill,delay,id:name});
    running.add(a);
    const clean=()=>running.delete(a);
    a.oncancel=clean;
    if(fill!=='forwards')a.onfinish=clean;
    return a;
  }
  // Unit mass under a spring and velocity-proportional damping. Sample the
  // analytic response so the compositor can run it without a per-frame JS loop.
  function spring(x,v,to,omega,damping){
    const drag=omega*damping,freq=omega*Math.sqrt(1-damping*damping);
    const a=x-to,b=(v+drag*a)/freq;
    return ms=>{
      const t=ms/1000,fade=Math.exp(-drag*t),c=Math.cos(freq*t),s=Math.sin(freq*t);
      const offset=fade*(a*c+b*s);
      return {x:to+offset,v:fade*freq*(b*c-a*s)-drag*offset};
    };
  }
  function sample(curve,ms,final,draw){
    const n=Math.ceil(ms/10);
    return Array.from({length:n+1},(_,i)=>draw(i===n?final:curve(i*ms/n).x));
  }
  function pressure(el,down,cancel=false){
    const old=presses.get(el);
    let {x,v}=old&&old.a.playState!=='idle'?old.curve(old.a.currentTime||0):{x:0,v:0};
    old?.a.cancel();presses.delete(el);
    if(!enabled()||!el.isConnected)return;
    // Even a tap faster than one refresh frame has a short compression stroke.
    if(!down&&!cancel&&x<.58)v=Math.max(v,(.76-x)*64);
    const curve=down?spring(x,v,1,66,.91):spring(x,Math.max(-20,Math.min(47,v)),0,34,cancel ? .89 : .54);
    const ms=down?85:320;
    const width=el.offsetWidth;
    const stretch=el.closest('.qa-tabs,.writing-modes,.ai-options,.ai-modes') ? .04 :
      Math.min(.036,Math.max(.012,2/Math.max(width,44)));
    const frames=sample(curve,ms,down?1:0,f=>({
      scale:(1-f*stretch)+' '+(1-f*(width>180 ? .02 : .043)),
      translate:'0 '+(f*1.2)+'px'
    }));
    const a=play(el,'press',frames,ms,'linear',down?'forwards':'none');
    if(!a)return;
    presses.set(el,{a,curve});
    a.addEventListener('finish',()=>{
      if(!down&&presses.get(el)?.a===a)presses.delete(el);
    });
  }
  function press(e,key){
    if(!enabled()||held.has(key))return;
    const button=e.target.closest('button:not(:disabled):not(#shade),summary,.scope');
    if(!button||button.matches('[aria-disabled=true],.writing-modes [aria-pressed=true]'))return;
    held.set(key,button);pressure(button,true);
  }
  function release(key,cancel=false){
    const el=held.get(key);
    if(!el)return;
    held.delete(key);
    if(![...held.values()].includes(el))pressure(el,false,cancel);
  }
  function stop(){
    held.clear();
    for(const a of running){presses.delete(a.effect.target);a.cancel()}
    retire();flushNotes();settleLake();
    lakeStart=dialogBox=null;pills.clear();returning=false;
    clearTimeout(drawerTimer);app.classList.remove('drawer-leaving');
    $$('.moving-pill,.rail-motion').forEach(pill=>pill.remove());
    running.clear();
  }
  function pop(el,sign=1){
    play(el,'toggle',sample(spring(0,0,1,30,.5),360,1,x=>({
      scale:String(.65+.35*x),rotate:(sign*22*(x-1))+'deg'
    })),360);
  }
  const glide='cubic-bezier(.22,1,.36,1)';
  const clamp=(value,low=0,high=1)=>Math.max(low,Math.min(high,value));
  // Resume from the same sample even if the destination was rebuilt by renderBar.
  function position(track,x){
    if(!track||track.a.playState==='idle')return {x,v:0};
    if(track.a.playState==='finished')return {x:track.end,v:0};
    return track.curve(track.a.currentTime||0);
  }
  const arrivals=new WeakMap();
  function enter(el,dir=1,vertical=false,distance=24){
    if(!enabled()||!el?.getClientRects().length)return;
    const old=arrivals.get(el);
    const moving=old&&old.vertical===vertical&&old.a.playState==='running';
    // Replacing text mid-flight shouldn't briefly erase the whole reading pane.
    const from=moving?position(old,0):{x:dir*distance,v:0};
    const x=moving?clamp(from.x,-distance,distance):from.x;
    const alpha=moving?Math.max(.54,Number(getComputedStyle(el).opacity)):.22;
    const curve=spring(x,clamp(from.v,-170,170),0,27,.89),ms=moving?215:255;
    const a=play(el,'page',sample(curve,ms,0,v=>({
      translate:vertical?'0 '+v+'px':v+'px 0',
      opacity:1-(1-alpha)*clamp(Math.abs(v)/(Math.abs(x)||1))**2
    })),ms);
    arrivals.set(el,{curve,a,end:0,vertical});
  }
  function stagger(root,selector){
    if(!enabled())return;
    const rows=[...root.querySelectorAll(selector)].slice(0,6).filter(e=>e.offsetWidth);
    rows.forEach((el,i)=>play(el,'card',[
      {opacity:.74,transform:'translateY('+(4+i)+'px)'},
      {opacity:1,transform:'translateY(0px)'}
    ],170,glide,'backwards',i*13));
  }

  // Only defer disposal of the existing read-only panes. The note state, save,
  // focus and destination are committed synchronously. No document is copied.
  let disposal=null,passage=null;
  function flushNotes(){
    const clear=disposal;disposal=null;
    if(clear&&isDesk())clear();
  }
  function holdNotes(clear){
    if(!enabled()||!last||last.desk||last.editing||last.focus||document.hidden)return clear();
    disposal=clear;
  }
  function retire(){
    if(!passage)return;
    const old=passage;passage=null;
    for(const a of old.effects)a.cancel();
    old.edge?.remove();
    for(const el of old.panes){
      el.classList.remove('leaving-pane','sheet-face','sheet-base');
      if(old.outgoing.includes(el))el.inert=false;
    }
    if(old.home&&old.end===0)flushNotes();
  }
  // One shared spring drives BOTH surfaces. 0 = the parent, 1 = the child.
  // Reversal uses position and velocity, with no timer, clone or input lock.
  function exchange(base,top,forward,kind){
    const home=base===desk,tabs=kind==='tabs',wide=kind==='wide';
    const panes=[base,...top],dest=forward?1:0;
    const same=passage&&passage.kind===kind&&panes.every((e,i)=>e===passage.panes[i]);
    const {x,v}=position(same?passage:null,1-dest);
    retire();
    if(!enabled()||panes.some(el=>!el?.isConnected)){if(home)flushNotes();return}
    const outgoing=forward?[base]:top;
    for(const el of outgoing){el.inert=true;el.classList.add('leaving-pane')}
    if(!tabs){
      base.classList.add('sheet-base');
      top[0].classList.add('sheet-face');
    }
    const ms=Math.round((wide?340:tabs?310:355)*(.68+.32*Math.min(1,Math.abs(dest-x))));
    const curve=spring(x,clamp(v,-4,4),dest,(wide?21:tabs?25:22)*(same?1.12:1),.93);
    const effects=panes.map(el=>{
      const parent=el===base;
      const frames=sample(curve,ms,dest,f=>{
        const t=clamp(f);
        if(wide){
          // The lake recedes as one opaque surface across BOTH desktop columns.
          // A shared reveal edge prevents overlapping glyphs in either theme.
          const r=(18*Math.sin(Math.PI*t))+'px';
          return parent?{translate:-26*t+'px 0',clipPath:'inset(0 '+100*t+'% 0 0 round 0 '+r+' '+r+' 0)'}:
            {translate:34*(1-t)+'px 0',opacity:.85+.15*t};
        }
        if(tabs)return {translate:((parent?-t:1-t)*106)+'% 0'};
        // A full-width foreground sheet uncovers its slower parent on return.
        return parent?{translate:(-24*t)+'% 0',opacity:1-.16*t}:
          {translate:(100*(1-t))+'% 0'};
      });
      return play(el,outgoing.includes(el)?'departure':'page',frames,ms,'linear','both');
    });
    let edge;
    if(wide){
      edge=document.createElement('i');edge.className='sheet-edge';
      edge.setAttribute('aria-hidden','true');app.append(edge);
      effects.push(play(edge,'edge',sample(curve,ms,dest,f=>{
        const t=clamp(f);
        return {transform:'translateX(calc('+(-100*t)+'% - '+26*t+'px))',opacity:Math.sin(Math.PI*t)};
      }),ms,'linear','both'));
    }
    const run=passage={kind,home,panes,outgoing,curve,edge,effects,a:effects[0],end:dest};
    const finish=()=>{if(passage===run)retire()};
    run.a.addEventListener('finish',finish);run.a.addEventListener('cancel',finish);
  }

  // Read the current lake and form bounds before changing the search layout.
  // Use a temporary clip instead of animating height or scaling the user's text.
  let lakeStart=null,lakeMove=null;
  function beforeSearch(){
    if(!enabled()||!isDesk()||desk.scrollTop>65)return;
    const lake=$('.ask-lake'),form=$('.ask-form');
    const rect=lake.getBoundingClientRect(),field=form.getBoundingClientRect();
    const height=lakeMove?position(lakeMove,rect.height).x:rect.height;
    lakeStart={height,x:field.left-rect.left,y:field.top-rect.top};
  }
  function settleLake(){
    if(lakeMove){
      const move=lakeMove;lakeMove=null;
      move.effects.forEach(a=>a.cancel());
      move.lake.classList.remove('lake-resize');
      move.lake.style.removeProperty('--lake-height');
      move.lake.style.removeProperty('--lake-shift');
    }
  }
  function moveLake(show){
    const start=lakeStart;lakeStart=null;
    const velocity=position(lakeMove,0).v;
    settleLake();
    const content=show?results:$('#desk-home');
    if(!start)return enter(content,show?1:-1,true,16);
    const lake=$('.ask-lake'),form=$('.ask-form');
    const rect=lake.getBoundingClientRect(),field=form.getBoundingClientRect();
    const dx=start.x-(field.left-rect.left),dy=start.y-(field.top-rect.top);
    const end=rect.height,delta=start.height-end,height=Math.max(end,start.height);
    if(Math.abs(delta)<2)return enter(content,show?1:-1,true,12);
    const ms=330,curve=spring(start.height,clamp(velocity,-430,430),end,23,.94);
    lake.style.setProperty('--lake-height',height+'px');
    lake.style.setProperty('--lake-shift',(end-height)+'px');
    lake.classList.add('lake-resize');
    const mask=sample(curve,ms,end,h=>({clipPath:'inset(0 0 '+Math.max(0,height-h)+'px 0 round '+(show?15:18)+'px)'}));
    const effects=[
      play(lake,'lake',mask,ms,'linear','both'),
      play(form,'anchor',sample(curve,ms,end,h=>({translate:dx*(h-end)/delta+'px '+dy*(h-end)/delta+'px'})),ms),
      play(content,'page',sample(curve,ms,end,h=>({
        translate:'0 '+(h-end)+'px',opacity:1-.65*clamp((h-end)/delta)
      })),ms)
    ];
    if(!show)for(const child of [$('.ask-title'),$('#suggestions')])
      effects.push(play(child,'caption',[{opacity:0,translate:'0 -6px'},{opacity:1,translate:'0 0'}],180,glide,'backwards',112));
    const art=lake.querySelector('.isle');
    if(desk.clientWidth<=760&&art){
      const frames=[{opacity:1,translate:'0 0'},{opacity:0,translate:'10px -9px'}];
      effects.push(play(art,'coast',show?frames:frames.reverse(),200,glide,'both'));
    }
    const move=lakeMove={lake,curve,effects,a:effects[0],end};
    const done=()=>{if(lakeMove===move)settleLake()};
    move.a.addEventListener('finish',done);move.a.addEventListener('cancel',done);
  }

  function fold(el,change){
    if(!enabled()||!el?.offsetWidth)return change();
    const height=el.getBoundingClientRect().height;
    for(const a of running)if(a.id==='zhiyu-fold'&&a.effect.target===el)a.cancel();
    change();
    const end=el.getBoundingClientRect().height;
    if(Math.abs(height-end)<2)return;
    play(el,'fold',[{height:height+'px',overflow:'clip'},{height:end+'px',overflow:'clip'}],
      450,'cubic-bezier(.34,1.3,.64,1)');
  }

  const groupNames=['.writing-modes','.qa-tabs','.ai-modes','.ai-options','.practice-tabs'];
  const pills=new Map();
  function state(){
    const dialog=modal.open?modal.className+' '+($('#dialog-title')?.textContent||''):'';
    const step=dialog?$$('.ref-progress span').findIndex(s=>s.hasAttribute('aria-current')):-1;
    return {
      drawer:app.classList.contains('nav-open'),desk:isDesk(),results:!results.hidden,pane:state.qa?.pane,
      detail:narrow()&&app.classList.contains('detail'),
      focus:app.classList.contains('focus'),closed:app.classList.contains('nav-closed'),
      view: state.view,key: state.key,selected: state.selected,query: state.query,editing: state.editing,mode:state.preview?2:state.splitNote?1:0,
      dialog,step,
      groups:groupNames.map(g=>$$(g+' button').findIndex(b=>b.getAttribute('aria-pressed')==='true'))
    };
  }
  // Animate the glass highlight in tray coordinates. The center and width
  // have separate springs, so the leading edge stretches gently on takeoff.
  // Offsets stay valid when the toolbar is re-created during a mode change.
  function indicator(group,from,to){
    const buttons=$$(group+' button'),a=buttons[from],b=buttons[to];
    if(!a?.offsetWidth||!b?.offsetWidth)return;
    const tray=b.parentElement,old=pills.get(group),box=el=>({
      x:el.offsetLeft+el.offsetWidth/2,y:el.offsetTop,w:el.offsetWidth,h:el.offsetHeight
    });
    const start=box(a),end=box(b);
    const resume=old&&old.width===tray.clientWidth&&old.to===from&&old.a.playState==='running';
    const now=resume?old.at(old.a.currentTime||0):{...start,v:0};
    if(old){old.a.cancel();old.pill.remove()}
    const pill=document.createElement('i');
    pill.className='moving-pill';pill.setAttribute('aria-hidden','true');
    Object.assign(pill.style,{top:'0',left:'0',height:end.h+'px',width:end.w+'px'});
    tray.append(pill);
    const speed=clamp(now.v,-700,700);
    const center=spring(now.x,speed,end.x,25,.81);
    const top=spring(now.y,0,end.y,25,.86);
    const width=spring(now.w,0,end.w,25,.87),height=spring(now.h,0,end.h,25,.87);
    const stretch=clamp(Math.abs(now.x-end.x)*.17,0,Math.min(24,end.w*.26));
    const ms=355;
    const at=t=>{
      const {x,v}=center(t);
      const swell=Math.sin(Math.PI*Math.min(1,t/216))**2;
      return {x,v,y:top(t).x,w:width(t).x+stretch*swell,h:height(t).x*(1-.043*swell)};
    };
    const frames=Array.from({length:37},(_,i)=>{
      const q=i===36?end:at(ms*i/36);
      return {transform:'translate('+(q.x-end.w/2)+'px,'+(q.y+(q.h-end.h)/2)+'px) scale('+(q.w/end.w)+','+(q.h/end.h)+')'};
    });
    const ani=play(pill,'pill',frames,ms,'linear','both');
    pills.set(group,{a:ani,pill,at,width:tray.clientWidth,to});
    const finish=()=>{
      if(pills.get(group)?.a===ani)pills.delete(group);
      ani.cancel();pill.remove();
    };
    ani.addEventListener('finish',finish,{once:true});ani.addEventListener('cancel',finish,{once:true});
    // Keep the icon in place, with a brief tactile acknowledgement of selection.
    if(group==='.qa-tabs'||group==='.ai-modes')pop(b.querySelector('svg'),to>from?1:-1);
  }

  // Preserve the anchor of a dialog as its inner routes change. Animate the
  // surface separately from its current form. Never retain password fields.
  let dialogBox;
  function beforeDialog(){
    dialogBox=enabled()&&modal.open?modal.getBoundingClientRect():null;
  }
  function shiftDialog(p,n,back){
    const reverse=p.step>=0&&n.step>=0&&p.step!==n.step?n.step<p.step:
      back||modal.matches('.bibliography')||p.dialog.includes('ai-config');
    const form=modal.querySelector('form');
    if(!form)return;
    const prev=dialogBox;dialogBox=null;
    if(prev?.width&&prev.height){
      const sx=clamp(prev.width/modal.offsetWidth,.935,Math.min(1.075,(innerWidth-8)/modal.offsetWidth));
      const sy=clamp(prev.height/modal.offsetHeight,.925,Math.min(1.09,(innerHeight-8)/modal.offsetHeight));
      if(Math.abs(sx-1)+Math.abs(sy-1)>.003){
        play(modal,'resize',sample(spring(0,0,1,24,.88),300,1,t=>({
          scale:(sx+(1-sx)*t)+' '+(sy+(1-sy)*t)
        })),300);
      }
    }
    const body=form.querySelector('.dialog-body');
    enter(body,reverse?-1:1,false,narrow()?32:22);
    if(p.dialog!==n.dialog)enter($('#dialog-title'),reverse?-1:1,false,12);
    if(n.step>=0)pop($('.ref-progress [aria-current] b'),reverse?-1:1);
  }

  // Align to the newly rendered rows, not stale coordinates from before a
  // sidebar resize. Retain the moving highlight's position on quick reversals.
  function rail(p){
    const root=$('#nav-scroll');
    if(drawer()||!root.offsetWidth)return;
    const active=root.querySelector('.nav-row[aria-current]');
    const old=[...root.querySelectorAll('.nav-row')].find(el=>
      p.desk?el.id==='desk-link':p.view==='folder'?el.dataset.action==='folder'&&el.dataset.key===p.key:
        el.dataset.action==='view'&&el.dataset.key===p.view);
    const lastMark=root.querySelector('.rail-motion');
    const origin=(lastMark||old)?.getBoundingClientRect();
    if(lastMark){lastMark.getAnimations().forEach(a=>a.cancel());lastMark.remove()}
    if(!origin?.height||!active?.offsetWidth||active===old)return;
    const rect=active.getBoundingClientRect(),bounds=root.getBoundingClientRect();
    const delta=origin.top-rect.top;
    if(!delta||rect.bottom<bounds.top||rect.top>bounds.bottom)return;
    const mark=document.createElement('i');
    mark.className='rail-motion';mark.setAttribute('aria-hidden','true');
    Object.assign(mark.style,{
      top:rect.top-bounds.top+root.scrollTop+'px',height:active.offsetHeight+'px',
      left:rect.left-bounds.left+'px',width:active.offsetWidth+'px'
    });
    root.appendChild(mark);
    const curve=spring(delta,0,0,24,.81);
    const move=play(mark,'rail',sample(curve,345,0,x=>{
      const stretch=Math.sin(Math.PI*Math.min(1,Math.abs(x/delta)));
      return {transform:'translateY('+x+'px) scaleY('+(1+.16*stretch)+')'};
    }),345);
    const done=()=>mark.remove();
    move.addEventListener('finish',done);move.addEventListener('cancel',done);
  }

  let last,returning=false,drawerTimer;
  // Follow visual order, including after the user reorders their folders.
  function orderOf(s){
    return $$('#nav-scroll [data-action]').findIndex(el=>
      s.desk?el.id==='desk-link':s.view==='folder'||s.view==='tag'?
        el.dataset.action===s.view&&el.dataset.key===s.key:
        el.dataset.action==='view'&&el.dataset.key===s.view);
  }
  function track(){
    const p=last,n=state(),back=returning;last=n;returning=false;
    if(!enabled()||!p)return;
    if(n.drawer!==p.drawer){
      clearTimeout(drawerTimer);
      app.classList.toggle('drawer-leaving',!n.drawer&&drawer());
      if(!n.drawer)drawerTimer=setTimeout(()=>app.classList.remove('drawer-leaving'),310);
    }
    const changed=n.view!==p.view||n.key!==p.key;
    if(n.desk!==p.desk||changed)rail(p);
    const switched=!!(n.dialog&&p.dialog&&(n.dialog!==p.dialog||n.step!==p.step));
    if(switched)shiftDialog(p,n,back);
    for(let i=0;i<groupNames.length;i++){
      const a=p.groups[i],b=n.groups[i];
      if(a<0||b<0||a===b||switched)continue;
      indicator(groupNames[i],a,b);
      if(groupNames[i]==='.practice-tabs')enter($('.exercise'),b>a?1:-1,false,16);
    }
    if(n.desk!==p.desk){
      lakeStart=null;settleLake();
      if(n.desk&&!disposal){
        retire();enter(desk,-1);
      }else{
        const mobile=narrow();
        const panels=mobile?[(n.desk?p.detail:n.detail)?readerPane:listPane]:[listPane,readerPane];
        exchange(desk,panels,!n.desk,mobile?'stack':'wide');
      }
    }else if(n.desk){
      if(n.results!==p.results){
        retire();moveLake(n.results);
        stagger(desk,n.results?'.qa-source,.qa-output':'.collection,.lab-tool');
      }else if(n.pane!==p.pane&&n.results&&$('.qa-tabs')?.offsetWidth){
        settleLake();
        exchange($('.qa-sources'),[$('.qa-output')],n.pane==='answer','tabs');
      }
    }else if(n.detail!==p.detail){
      exchange(listPane,[readerPane],n.detail,'stack');
    }else if(changed){
      const dir=orderOf(n)<orderOf(p)?-1:1;
      enter($('#notes'),dir,true,15);
      if(n.selected!==p.selected||!n.selected)enter(paper,back?-1:dir,!back&&!narrow(),18);
    }else if(n.selected!==p.selected&&n.query===p.query){
      const ids=$$('#notes .note-item').map(b=>b.dataset.key);
      const a=ids.indexOf(p.selected),b=ids.indexOf(n.selected);
      const follow=back||!!$('#qa-jump');
      enter(paper,back?-1:!follow&&a>=0&&b>=0&&a>b?-1:1,!follow&&!narrow(),follow?31:18);
    }else if(n.editing!==p.editing){
      enter(paper,n.editing?1:-1,true,13);
    }else if(n.mode!==p.mode){
      enter(paper,n.mode>p.mode?1:-1,false,19);
      if(n.mode===1)enter($('#live-reading'),1,false,32);
    }else if(n.focus!==p.focus)enter(readerPane,n.focus?-1:1);
    if(n.closed!==p.closed&&!drawer()&&!n.focus){
      retire();
      enter(n.desk?$('#desk-page'):listPane,n.closed?1:-1,false,24);
    }
    if(disposal&&!passage)flushNotes();
  }

  function bind(){
    last=state();
    const observer=new MutationObserver(track);
    observer.observe(app,{attributes:true,attributeFilter:['class']});
    for(const node of [paper,$('#reader-bar'),$('#views')])observer.observe(node,{childList:true});
    observer.observe(results,{attributes:true,subtree:true,attributeFilter:['data-pane','hidden']});
    observer.observe(modal,{attributes:true,subtree:true,attributeFilter:['aria-pressed','open','class']});
    const reset=()=>{stop();last=state()};
    reduce.addEventListener('change',reset);
    matchMedia('(max-width:1050px)').addEventListener('change',()=>app.classList.remove('drawer-leaving'));
    window.addEventListener('blur',stop);
    window.addEventListener('pagehide',stop);
    document.addEventListener('visibilitychange',reset);
    window.addEventListener('beforeprint',stop);
    let viewport=innerWidth;
    window.addEventListener('resize',()=>{
      if(viewport!==innerWidth){viewport=innerWidth;reset()}
    });
    matchMedia('(max-width:760px)').addEventListener('change',reset);
    document.addEventListener('pointerdown',e=>{
      if(e.button===0&&e.isPrimary)press(e,e.pointerId);
    },true);
    document.addEventListener('pointerup',e=>release(e.pointerId),true);
    document.addEventListener('pointercancel',e=>release(e.pointerId,true),true);
    document.addEventListener('keydown',e=>{
      if(!e.repeat&&!e.isComposing&&(e.key===' '||e.key==='Enter'))press(e,e.key);
    },true);
    document.addEventListener('keyup',e=>release(e.key),true);
    document.addEventListener('focusout',()=>{release(' ',true);release('Enter',true)},true);
    document.addEventListener('change',e=>{
      if(e.target.id==='motion-setting'){
        prefs.motion=e.target.checked;writePrefs();applyAppearance();reset();
      }else if(e.target.matches('.qa-source input[type=checkbox],.prose input[type=checkbox],.swatches input,.bib-entry input,.import-record input,#bib-all')){
        pop(e.target,e.target.checked?1:-1);
      }
    },true);
    document.addEventListener('click',e=>{
      if(!enabled())return;
      const btn=e.target.closest('button');
      if(!btn)return;
      returning=!!btn.closest('#qa-jump')||btn.matches('[id$="-back"],#ref-return,#paper-cancel,#bib-cancel,#bib-edit,#ai-edit,#ai-files');
      const action=btn.dataset.action,k=btn.dataset.key;
      if(action==='star'||action==='row-star'||action==='density'){
        // The toolbar and list can be rebuilt by this click. Animate the
        // replacement icon, not a node that was detached by the renderer.
        const region=btn.closest('#desk,#reader,#browser');
        requestAnimationFrame(()=>{
          const dest=region&&[...region.querySelectorAll('button[data-action]')].find(b=>b.dataset.action===action&&b.dataset.key===k);
          if(dest)pop(dest.querySelector('svg'),dest.getAttribute('aria-pressed')==='true'?1:-1);
        });
      }
    },true);
  }
  function settle(row,delta){
    if(!enabled())return;
    play(row,'settle',sample(spring(delta,0,0,28,.79),305,0,y=>({transform:'translateY('+y+'px)'})),305);
  }
  return {bind,fold,settle,holdNotes,flushNotes,beforeSearch,beforeDialog};
})();