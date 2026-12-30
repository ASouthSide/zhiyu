import { state } from './state.js';
import { dialog } from '../ui/modal.js';
import { appVersion, newsKey } from './bootstrap.js';
import { wasHere } from './prefs.js';
import { modal, question } from './dom-refs.js';
import { $, esc, icon, toast } from './dom.js';
import { isDesk } from './env.js';
import { showBackup } from '../features/portable.js';
export function releaseInfo(){
  dialog('知屿 '+appVersion+' 更新说明',`<div class="help">
    <h3>往返切换</h3><p>工作台、列表和正文分层切换。快速返回时，动画从当前位置接续。问答页签和编辑模式的选中标记会跟随选择移动。</p>
    <h3>文献与阅读</h3><p>从文献库进入对照阅读、链接导入或格式检查，再点返回，页面会按相反方向切换。双链和引用仍可逐层返回原位。</p>
    <h3>按自己的习惯使用</h3><p>可在“设置 → 外观与阅读”关闭交互动效。系统的“减少动态效果”优先。</p>
    <h3>本机资料</h3><p>本次更新沿用原来的浏览器资料库。请在同一设备、同一浏览器配置和原网址打开。更换设备或清除网站数据前，请先导出备份。</p>
    </div>`,'知道了',null,'wide');
}

export function releaseNotice(available=''){
  const ready=!!available;
  const mark=()=>{try{localStorage.setItem(newsKey,appVersion)}catch{}};
  if(!ready){
    let seen;
    try{seen=localStorage.getItem(newsKey)}catch{return}
    if(seen===appVersion)return;
    if(!seen&&!wasHere&&!state.data.notes.length){mark();return}
  }
  const existing=$('#release-note');
  if(existing?.dataset.release===(available||appVersion))return;
  const note=document.createElement('aside');
  note.id='release-note';note.setAttribute('aria-label','版本更新');
  note.dataset.release=available||appVersion;
  note.innerHTML=`<span class="release-art">${icon(ready?'RefreshCw':'Sparkles',17)}</span>
    <div role="status"><b>${ready?'新版 '+esc(available)+' 已就绪':'已更新至 '+esc(appVersion)}</b><span>${ready?'完成手头工作后再刷新。':'笔记、问答与文献支持双向切换动效。'}</span></div>
    <button id="release-read">${ready?'刷新更新':'查看变化'}${icon('ChevronRight',14)}</button>
    <button class="icon-button" id="release-later" title="${ready?'稍后更新':'关闭提示'}" aria-label="${ready?'稍后更新':'关闭提示'}">${icon('X',16)}</button>`;
  if(existing)existing.replaceWith(note);else $('#desk-home').prepend(note);
  const dismiss=()=>{if(!ready)mark();note.remove()};
  $('#release-later').onclick=dismiss;
  $('#release-read').onclick=()=>{
    if(!ready){dismiss();releaseInfo();return}
    if(state.storage==='memory'||state.conflict)return toast('请先导出当前资料的备份，再手动刷新。','warn');
    if(state.pending||state.editing||state.importing||state.recSession||modal.open||state.aiJob||state.qa||question.value.trim())
      return toast('请先完成当前操作并确认内容已保存，再刷新。','warn');
    if(state.aiConnection)return toast('刷新会清除临时 AI 连接。请确认已保存配置后手动刷新。','warn');
    location.reload();
  };
  if(!isDesk()&&state.storage!=='memory'&&!state.editing&&!modal.open)
    toast(ready?'新版已就绪，可在工作台刷新。':'知屿已更新至 '+appVersion+'，可在工作台查看变化。');
}

export function listenForRelease(sw){
  function ask(){sw.controller?.postMessage('zhiyu:version')}
  sw.addEventListener('message',e=>{
    const v=e.data?.version;
    if(e.source!==sw.controller||e.data?.type!=='zhiyu:version'||typeof v!=='string'||!/^\d{1,5}\.\d{1,5}\.\d{1,5}$/.test(v))return;
    const newer=v.split('.').map(Number),here=appVersion.split('.').map(Number);
    const i=newer.findIndex((x,j)=>x!==here[j]);
    if(i!==-1&&newer[i]>here[i])releaseNotice(v);
  });
  sw.addEventListener('controllerchange',ask);
  ask();
}

export async function prepareOfflineShell(){
  releaseNotice();
  if(!window.isSecureContext||!navigator.serviceWorker||location.protocol==='file:')return;
  state.shellStatus='正在缓存空白应用页面，完成后可离线重新打开本站。';
  try{
    listenForRelease(navigator.serviceWorker);
    const registration=await navigator.serviceWorker.register('./sw.js',{scope:'./',updateViaCache:'none'});
    // A resumed tab may have stayed open between releases. Check only the
    // same-origin worker, never the library, and never reload automatically.
    let checked=Date.now();
    document.addEventListener('visibilitychange',()=>{
      if(!document.hidden&&navigator.onLine&&Date.now()-checked>15*60*1000){
        checked=Date.now();registration.update().catch(()=>{});
      }
    });
    await Promise.race([navigator.serviceWorker.ready,new Promise((_,reject)=>setTimeout(reject,18000))]);
    state.shellStatus='空白应用页面已缓存。此浏览器可断网重新打开本站，缓存可能被系统清理。';
  }catch{state.shellStatus='页面缓存不可用。需要断网重开时，请导出离线 HTML 副本。'}
  if($('#shell-status'))$('#shell-status').textContent=state.shellStatus;
}

export function showLocalPrivacy(){
  dialog('本地存储与隐私',`<div class="help">
    <h3>你的资料放在哪里</h3>
    <p>文件、笔记、录音、已保存的分析结果和排序只写入当前浏览器，不会同步到网站仓库。共用同一浏览器配置的使用者能访问同一份资料。</p>
    <p class="info-box">${icon('HardDrive',16)}<span>${state.storage==='memory'?'目前只能临时保存，关闭前请立即导出。':state.storage==='idb'?'当前使用浏览器的 IndexedDB。':'当前使用浏览器的 localStorage。'}清除网站数据、换设备或换网址前，请备份。</span></p>
    <button type="button" id="release-history" class="outlined">知屿 ${esc(appVersion)} · 查看更新说明 ${icon('ChevronRight',15)}</button>
    <h3>断网使用</h3><p id="shell-status">${esc(state.shellStatus)}</p>
    <h3>联网范围</h3>
    <p>托管平台可能记录页面访问。关键词检索、二维码和离线摘句均在本机处理。主动查询论文时会向文献服务发送编号。只有确认调用 AI 或转写时才会发送相应内容给所选服务商。</p>
    </div>`,'导入与备份',()=>{showBackup();return false},'wide');
  $('#release-history').onclick=releaseInfo;
}

modal.addEventListener('close',()=>{
  if(!modal.open&&modal.classList.contains('ref-check'))modal.replaceChildren();
});