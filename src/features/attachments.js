import JSZip from 'jszip';
import { state } from '../core/state.js';
import { bytesFrom64, fileDate, fileName, mimeType, pad, saveFile, titleOf, uid, validID } from '../core/utils.js';
import { $, $$, caption, esc, icon, toast } from '../core/dom.js';
import { aiButton, aiStatus, extension, fileSize, filesBytes, getFile, isDoc, openAssistant, stopAI } from './ai.js';
import { MB, bootstrap, fileMax, libraryBytes, libraryMax, persist, touch } from '../core/storage.js';
import { parseNoteFrontmatter } from './markdown.js';
import { ask, dialog, folderOptions, setCover } from '../ui/modal.js';
import { bibliographyRows, importBibliography } from './research.js';
import { listPane, modal, paper, readerPane, side } from '../core/dom-refs.js';
export { listPane, readerPane, side };
import { current } from '../core/env.js';
import { leaveEdit, openNote, viewNotes } from '../ui/actions.js';
import { renderNav } from './search.js';
import { renderList } from '../ui/list.js';
import { renderReader } from '../ui/reader.js';
export async function inflate(s){
  const stream=new Blob([bytesFrom64(s)]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Response(stream).arrayBuffer();
}

export async function startPDF(){
  if(state.pdfApi)return state.pdfApi;
  const entries=JSON.parse($('#resources').textContent);
  if(typeof DecompressionStream==='undefined')throw new Error('请使用新版浏览器导入 PDF。');
  if(!Map.prototype.getOrInsertComputed){
    for(const type of [Map,WeakMap]){
      Object.defineProperty(type.prototype,'getOrInsertComputed',{value:function(key,fn){if(!this.has(key))this.set(key,fn(key));return this.get(key)},configurable:true});
    }
  }
  const moduleFrom=async s=>{
    const url=URL.createObjectURL(new Blob([await inflate(s)],{type:'text/javascript'}));
    try{return await import(url)}finally{URL.revokeObjectURL(url)}
  };
  state.pdfMaps=JSON.parse(new TextDecoder().decode(await inflate(entries.maps)));
  await moduleFrom(entries.worker);
  state.pdfApi=await moduleFrom(entries.pdf);
  return state.pdfApi;
}

export async function extractPDF(file){
  let job;
  try{
    const api=await startPDF();
    class LocalData {
      async fetch({filename,kind}){
        if(kind==='cMapUrl'&&Object.hasOwn(state.pdfMaps,filename))return bytesFrom64(state.pdfMaps[filename]);
        throw Error('Unavailable local resource');
      }
    }
    job=api.getDocument({data:new Uint8Array(await file.arrayBuffer()),useWorkerFetch:false,useWasm:false,
      BinaryDataFactory:LocalData,isEvalSupported:false,disableFontFace:true,useSystemFonts:true,verbosity:0});
    const doc=await job.promise;
    const pages=[];
    for(let i=1;i<=doc.numPages;i++){
      const page=await doc.getPage(i);
      const info=await page.getTextContent();
      let text='';
      for(const part of info.items){
        if(!('str' in part))continue;
        text+=part.str+(part.hasEOL?'\n':'');
      }
      if(text.trim())pages.push(text.trim());
      page.cleanup();
    }
    if(!pages.length)throw Error('没有可提取的文字，扫描件需先做文字识别。');
    return pages.join('\n\n');
  }catch(e){
    if(e.name==='PasswordException')throw Error('请先解除 PDF 的密码保护。');
    if(e.message?.startsWith('没有可')||e.message?.startsWith('请使用'))throw e;
    console.warn('PDF import',e.name,e.message);
    throw Error('无法解析 PDF，请检查文件并使用新版 Chrome 或 Edge。');
  }finally{if(job)await job.destroy()}
}

export async function extractDocx(file){
  const zip=await JSZip.loadAsync(file);
  const xmlFile=zip.file('word/document.xml');
  if(!xmlFile)throw Error('未找到 Word 文档正文。');
  if(xmlFile._data?.uncompressedSize>36*1024*1024)throw Error('Word 正文过大，请分成多个文件。');
  const xml=await xmlFile.async('string');
  if(xml.includes('<!DOCTYPE'))throw Error('不支持带外部文档声明的文件。');
  const doc=new DOMParser().parseFromString(xml,'application/xml');
  if(doc.querySelector('parsererror'))throw Error('文档格式无效。');
  const paragraphs=Array.from(doc.getElementsByTagNameNS('*','p'));
  const body=paragraphs.map(p=>Array.from(p.getElementsByTagNameNS('*','*')).map(tag=>{
    if(tag.localName==='t')return tag.textContent;
    if(tag.localName==='tab')return '\t';
    if(tag.localName==='br')return '\n';
    return '';
  }).join('')).filter(x=>x.trim()).join('\n\n');
  if(!body)throw Error('没有可提取的文字。');return body;
}

export async function extractDocument(f,folder){
  const ext=f.name.split('.').pop().toLowerCase(), isMD=['markdown','md','mdown'].includes(ext);
  let title=f.name.replace(/\.[^.]*$/,'')||f.name,body='',tags=[];
  if(!isDoc(f))throw Error('不支持此文件格式。');
  if(f.size>fileMax)throw Error('单个文件不能超过 50 MB。');
  if(ext==='pdf')body=await extractPDF(f);
  else if(ext==='docx')body=await extractDocx(f);
  else if(ext==='xlsx'||ext==='pptx')body=await officeText(f,ext);
  else{
    const bytes=new Uint8Array(await f.arrayBuffer());
    const format=bytes[0]===255&&bytes[1]===254?'utf-16le':bytes[0]===254&&bytes[1]===255?'utf-16be':'utf-8';
    try{body=new TextDecoder(format,{fatal:true}).decode(bytes)}catch{body=new TextDecoder('gb18030').decode(bytes)}
    body=body.replace(/\r\n?/g,'\n');
    if(isMD){
      const top=/^\s*#\s+([^\n]+)\n+/.exec(body);
      const header=parseNoteFrontmatter(body);
      if(header){title=header.title||title;tags=header.tags}
      else if(top){title=top[1].trim();body=body.slice(top[0].length)}
    }
  }
  if(!body.trim()&&!isMD)throw Error('没有可导入的文字。');
  if(body.length>4000000)throw Error('文字超过 400 万字符，请拆分后导入。');
  const now=Date.now();
  return {id:uid(),title,body,folder,created:now,updated:now,visited:0,deleted:0,star:false,pin:false,cover:'',tags,format:isMD?'md':'plain'};
}

export function fileDialog(files){
  if(!files.length)return;
  const docs=files.filter(isDoc).length;
  const bibFile=bootstrap.research&&files.length===1&&['bib','bibtex','ris'].includes(extension(files[0].name));
  dialog('导入文档',`<div class="file-list">${files.slice(0,10).map(f=>`<span>${icon('FileText',16)}<span class="truncate">${esc(f.name)}</span></span>`).join('')}${files.length>10?'另有 '+(files.length-10)+' 个文件':''}</div>
    ${bibFile?'<button type="button" class="outlined" id="file-as-bib">'+icon('LibraryBig',16)+'改为导入题录</button>':''}
    <label class="form-label">导入到<select id="dest">${folderOptions(state.view==='folder'?state.key:'')}</select></label>
    <label class="ai-check import-original"><input type="checkbox" role="switch" id="keep-files" checked ${docs?'':'disabled'}>同时保留可提取文档的原件</label>
    <p class="desc">每份资料生成一篇笔记。支持提取 PDF 文字层、DOCX、PPTX、XLSX、CSV、TXT 和 Markdown。其他格式作为附件保留。单个文件最大 50 MB，全库附件上限 200 MB。</p>
    <div id="ai-status" role="status" hidden></div>`,'导入 '+files.length+' 个文件',()=>{
    const keep=$('#keep-files').checked;
    if(libraryBytes()+filesBytes(files.filter(f=>f.size<=fileMax&&(keep||!isDoc(f))))>libraryMax){
      aiStatus('附件总量将超过 200 MB。请取消保留原件或减少导入数量。');return false;
    }
    runImport(files,$('#dest').value,keep);return false;
  });
  if(bibFile)$('#file-as-bib').onclick=()=>importBibliography(bibliographyRows(),()=>fileDialog(files),files[0]);
}

export async function runImport(files,folder,keep){
  state.importing=true;
  dialog('正在导入','<p class="question" id="import-status"></p><progress value="0" max="'+files.length+'"></progress>');
  $('#dialog header button').hidden=true;
  const notes=[],errors=[];
  for(let i=0;i<files.length;i++){
    const f=files[i];
    $('#import-status').textContent=(i+1)+' / '+files.length+'  '+f.name;
    try{
      if(f.size>fileMax)throw Error('单个文件不能超过 50 MB。');
      const now=Date.now();
      let note={id:uid(),title:f.name,body:'',folder,created:now,updated:now,visited:0,deleted:0,star:false,pin:false,cover:'',tags:[],format:'md'};
      if(isDoc(f)){
        try{note=await extractDocument(f,folder)}
        catch(e){
          if(!keep)throw e;
          errors.push(f.name+' · 仅保存原件，未能提取正文。');
        }
      }
      if(keep||!isDoc(f))note.attachments=[await storeFile(f)];
      notes.push(note);
    }
    catch(e){errors.push(f.name+' · '+(e.message?.match(/[\u4e00-\u9fa5]/)?e.message:'解析失败，请检查文档格式。'))}
    $('progress').value=i+1;
  }
  state.importing=false;modal.close();
  if(notes.length){
    leaveEdit();
    state.data.notes.unshift(...notes);persist(notes);viewNotes('folder',folder,false,notes[0].id);openNote(notes[0].id);
  }
  if(errors.length)dialog('导入结果',`<p class="desc">已导入 ${notes.length} 篇笔记，有 ${errors.length} 项需要注意。</p>${errors.map(str=>'<p class="question">'+esc(str)+'</p>').join('')}`,'知道了');
  else toast('已导入 '+notes.length+' 篇笔记');
}

export function uploadCover(file){
  if(!file)return;
  if(!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>4*1024*1024){
    dialog('无法添加封面','<p>请选择不超过 4 MB 的 JPG、PNG 或 WebP 图片。</p>','知道了');return;
  }
  const fr=new FileReader();
  fr.onload=()=>{
    const test=new Image();
    test.onload=()=>setCover(fr.result);
    test.onerror=()=>dialog('无法添加封面','<p>该文件不是有效的图片。</p>','知道了');
    test.src=fr.result;
  };
  fr.readAsDataURL(file);
}

export const aiProviders={
  openai:{name:'OpenAI',base:'https://api.openai.com/v1',model:'gpt-4.1-mini'},
  deepseek:{name:'DeepSeek',base:'https://api.deepseek.com/v1',model:'deepseek-chat'},
  qwen:{name:'通义千问 · 阿里云百炼',base:'https://dashscope.aliyuncs.com/compatible-mode/v1',model:'qwen-plus'},
  openrouter:{name:'OpenRouter',base:'https://openrouter.ai/api/v1',model:'openai/gpt-4.1-mini'},
  ollama:{name:'Ollama · 本机',base:'http://127.0.0.1:11434/v1',model:''},
  lmstudio:{name:'LM Studio · 本机',base:'http://127.0.0.1:1234/v1',model:''},
  custom:{name:'自定义 · OpenAI 兼容',base:'',model:''}
};

export function kindOf(f){
  const mime=mimeType(f);
  if(/^image\/(jpe?g|png|gif|webp|bmp|avif)$/.test(mime))return 'image';
  if(mime.startsWith('audio/'))return 'audio';
  if(mime.startsWith('video/'))return 'video';
  return 'other';
}

export function attachmentIcon(f){
  return {audio:'FileAudio',image:'Image',video:'Video'}[kindOf(f)]||
    (['xlsx','xls','csv','tsv'].includes(extension(f.name))?'Sheet':isDoc(f)?'FileText':'File');
}

export function bytesOf(f){return f.blob||new Blob([bytesFrom64(f.content)],{type:f.type})}

export function encodeFile(blob){
  return new Promise((resolve,reject)=>{
    const reader=new FileReader();
    reader.onload=()=>resolve(reader.result.slice(reader.result.indexOf(',')+1));
    reader.onerror=()=>reject(Error('无法读取附件。'));
    reader.readAsDataURL(blob);
  });
}

export async function storeFile(file,name=file.name){
  if(file.size>fileMax)throw Error('单个文件不能超过 50 MB。');
  const type=mimeType({name,type:file.type});
  const body=file instanceof File?new Blob([await file.arrayBuffer()],{type}):file.slice(0,file.size,type);
  const encoded=state.storage==='local'?{content:await encodeFile(body)}:{blob:body};
  return {id:uid(),name,size:body.size,type,...encoded};
}

export function normalizeFiles(items){
  if(items===undefined)return [];
  if(!Array.isArray(items))throw Error('附件列表格式不正确。');
  const ids=new Set();
  return items.map(item=>{
    if(!item||!validID(item.id)||ids.has(item.id)||typeof item.name!=='string'||typeof item.type!=='string')throw Error('备份中的附件信息无效。');
    ids.add(item.id);
    const {id,name,size}=item,type=mimeType(item);
    if(!Number.isInteger(size)||size<0||size>fileMax)throw Error('附件大小超出限制。');
    if(item.blob instanceof Blob&&item.blob.size===size)return {id,name,size,type,blob:item.blob};
    if(typeof item.content!=='string'||item.content.length!==4*Math.ceil(size/3))throw Error('备份中有损坏的附件。');
    const bytes=bytesFrom64(item.content);
    if(bytes.length!==size)throw Error('附件长度不符。');
    return {id,name,size,type,...(state.storage==='local'?{content:item.content}:{blob:new Blob([bytes],{type})})};
  });
}

export function sameFiles(a,b){
  const left=a.attachments||[],right=b.attachments||[];
  return left.length===right.length&&left.every((f,i)=>f.id===right[i].id&&f.name===right[i].name&&f.size===right[i].size);
}

export function releaseFiles(){for(const url of state.stripURLs)URL.revokeObjectURL(url);state.stripURLs=[]}

export function releasePreview(){
  if(state.previewURL){URL.revokeObjectURL(state.previewURL);state.previewURL=null}
}

modal.addEventListener('close',()=>{if(!modal.open)releasePreview()});

export function fileStrip(n){
  if(!n.attachments?.length)return '';
  const list=n.attachments,first=list.find(f=>kindOf(f)==='audio');
  let player='';
  if(first){
    const url=URL.createObjectURL(bytesOf(first));state.stripURLs.push(url);
    player=`<div class="sound-line"><div class="sound-caption">${icon('AudioLines',16)}<button class="truncate" data-action="file-preview" data-key="${first.id}">${esc(first.name)}</button><span class="spacer"></span>${!n.deleted?`<button class="text-btn" data-action="transcribe" data-key="${first.id}">${icon('Sparkles',14)}转文字</button>`:''}</div><audio controls preload="metadata" src="${url}" aria-label="播放录音"></audio></div>`;
  }
  const docs=list.filter(f=>f!==first);
  return `<section class="file-strip">${player}<div class="file-pills">${docs.slice(0,3).map(f=>`<button data-action="file-preview" data-key="${f.id}" title="${esc(f.name)}">${icon(attachmentIcon(f),16)}<span class="truncate">${esc(f.name)}</span></button>`).join('')}
    <button data-action="attachments" class="see-files">${icon('Paperclip',15)}全部附件 · ${list.length}</button></div></section>`;
}

export function fileActions(f,n){
  return `<div class="file-actions">${kindOf(f)==='audio'&&!n.deleted?caption('Sparkles','transcribe','AI 转文字','small','data-key="'+f.id+'"',16):''}${caption('Download','file-down','下载原件','small','data-key="'+f.id+'"',16)}${!n.deleted?caption('Trash2','file-remove','移除附件','small','data-key="'+f.id+'"',16):''}</div>`;
}

export function attachmentsDialog(message=''){
  const n=current();if(!n)return;
  releasePreview();
  const items=n.attachments||[];
  dialog('笔记附件',`<p class="desc first">${esc(titleOf(n))} · ${items.length} 个文件 · ${fileSize(filesBytes(items))}</p>
    ${n.deleted?'':`<button class="drop-files" type="button" data-action="pick-files">${icon('CloudUpload',25)}<strong>添加文件或拖到这里</strong><span>支持各类文件，可多选，单个最大 50 MB</span></button>`}
    <div class="attachments-list">${items.map(f=>`<div class="attachment-line">
      <button type="button" data-action="file-preview" data-key="${f.id}" class="attachment-main"><span class="block-icon">${icon(attachmentIcon(f),18)}</span><span class="file-title"><b class="truncate" title="${esc(f.name)}">${esc(f.name)}</b><small>${fileSize(f.size)}</small></span></button>
      ${fileActions(f,n)}</div>`).join('')}</div>
    ${message?`<p class="ai-status" role="status">${esc(message)}</p>`:''}
    <div class="file-cap"><span>全库附件</span><span>${fileSize(libraryBytes())} / 200 MB</span></div>
    <div class="file-meter"><div style="width:${Math.min(100,libraryBytes()*100/libraryMax)}%"></div></div>
    <p class="desc">附件保存在本机，备份时包含原件。总结笔记时不会发送附件。</p>
    <div class="ai-actions">${n.deleted?'':`<button class="outlined" type="button" data-action="record">${icon('Mic',16)}录音</button>`}<span class="spacer"></span><button class="primary" type="button" data-action="close-dialog">完成</button></div>`,'',null,'wide files-modal');
}

export function fileRefresh(n){
  touch(n);renderNav();renderList();renderReader(true);
}

export async function attachFiles(files){
  const n=current();
  if(!n||n.deleted||state.importing||!files.length)return;
  if(files.some(f=>f.size>fileMax))return attachmentsDialog('有文件超过了 50 MB，请重新选择。');
  if(libraryBytes()+filesBytes(files)>libraryMax)return attachmentsDialog('全库附件将超过 200 MB。请先导出备份，整理附件和回收站。');
  state.importing=true;
  dialog('正在保存附件','<p class="desc first">正在读取 '+files.length+' 个文件…</p>');
  $('#dialog header button').hidden=true;
  try{
    const saved=[];for(const f of files)saved.push(await storeFile(f));
    n.attachments=[...(n.attachments||[]),...saved];fileRefresh(n);attachmentsDialog();
  }catch{attachmentsDialog('文件无法读取，请重新选择。')}
  finally{state.importing=false}
}

export function removeFile(id){
  const f=getFile(id),n=current();if(!f||n.deleted)return;
  ask('移除附件','是否从这篇笔记中移除「'+f.name+'」？移除后无法从回收站恢复。','移除',()=>{
    n.attachments=n.attachments.filter(item=>item!==f);fileRefresh(n);attachmentsDialog();return false;
  },true);
}

export function viewFile(id){
  const f=getFile(id),n=current();if(!f)return;
  releasePreview();
  const kind=kindOf(f),url=state.previewURL=URL.createObjectURL(bytesOf(f));
  $$('#paper audio').forEach(a=>a.pause());
  const content=kind==='image'?`<img src="${url}" alt="附件预览">`:kind==='audio'||kind==='video'?`<${kind} controls preload="metadata" src="${url}"></${kind}>`:
    `<div class="file-unknown">${icon(attachmentIcon(f),40)}<p>${isDoc(f)?'可提取正文，或下载原件查看完整内容。':'请下载原件后用对应应用打开。'}</p></div>`;
  dialog('附件详情',`<div class="file-heading"><div class="file-title"><b class="truncate">${esc(f.name)}</b><small>${fileSize(f.size)}</small></div>${fileActions(f,n)}</div>
    <div class="attachment-preview">${content}</div>
    <div class="ai-actions"><button type="button" class="flat-button" data-action="attachments">${icon('ArrowLeft',16)}全部附件</button><span class="spacer"></span>
    ${kind==='audio'&&!n.deleted?`<button class="primary" type="button" data-action="transcribe" data-key="${id}">${icon('Sparkles',15)}AI 转文字</button>`:''}
    ${isDoc(f)&&!n.deleted?aiButton('extract-attachment','提取正文','FileText','outlined')+aiButton('analyze-file','AI 整理','Sparkles','primary'):''}</div>
    <div id="ai-status" role="status" hidden></div>`,'',null,'ai-window file-preview-window');
  const extract=$('#extract-attachment');
  if(!extract)return;
  const analyze=$('#analyze-file');
  extract.onclick=()=>readDoc(false);
  analyze.onclick=()=>readDoc(true);
  async function readDoc(useAI){
    extract.disabled=analyze.disabled=true;extract.textContent='提取中…';
    try{
      const note=await extractDocument(new File([bytesOf(f)],f.name,{type:f.type}),n.folder);
      if(!modal.open||!extract.isConnected)return;
      const what=note.body||note.title;
      if(useAI){releasePreview();openAssistant(null,{name:f.name,text:what});return}
      dialog('提取正文',`<div class="extracted"></div><p class="desc">在本机提取了 ${what.length} 个字符，可追加至当前笔记并使用 AI 总结。</p>`,'追加到正文',()=>{
        n.body=[n.body,what].filter(Boolean).join('\n\n');fileRefresh(n);toast('已追加正文');
      });
      $('.extracted').textContent=what;
    }catch(e){if(extract.isConnected){aiStatus(e.message);extract.disabled=analyze.disabled=false;extract.textContent='重试'}}
  };
}

export async function officeText(file,ext){
  const zip=await JSZip.loadAsync(file);
  let remaining=48*MB;
  async function entry(name){
    const ref=zip.file(name);
    if(!ref)return null;
    remaining-=ref._data?.uncompressedSize||0;
    if(remaining<0)throw Error('文档展开后过大，请拆分后提取。');
    const xml=await ref.async('string');
    if(/<!DOCTYPE/i.test(xml))throw Error('文档含有不支持的外部声明。');
    const doc=new DOMParser().parseFromString(xml,'application/xml');
    if(doc.querySelector('parsererror'))throw Error('文档内容损坏。');
    return doc;
  }
  const nodes=(node,tag)=>Array.from(node?.getElementsByTagNameNS('*',tag)||[]);
  const text=node=>nodes(node,'t').map(t=>t.textContent).join('');
  const ordered=pattern=>Object.keys(zip.files).filter(f=>pattern.test(f)).sort((a,b)=>a.localeCompare(b,'en',{numeric:true}));
  const parts=[];
  if(ext==='pptx'){
    const names=ordered(/^ppt\/slides\/slide\d+\.xml$/);
    const layout=nodes(await entry('ppt/presentation.xml'),'sldId');
    const rel=nodes(await entry('ppt/_rels/presentation.xml.rels'),'Relationship');
    const map=new Map(rel.map(n=>[n.getAttribute('Id'),('ppt/'+n.getAttribute('Target')).replace(/^ppt\/\/ppt\//,'ppt/')]));
    const seq=layout.map(s=>map.get(s.getAttribute('r:id'))).filter(x=>names.includes(x));
    for(const name of (seq.length?seq:names)){
      const doc=await entry(name);
      const lines=nodes(doc,'p').map(text).filter(Boolean);
      if(lines.length)parts.push('第 '+(parts.length+1)+' 页\n'+lines.join('\n'));
    }
  }else{
    const strings=nodes(await entry('xl/sharedStrings.xml'),'si').map(text);
    const book=nodes(await entry('xl/workbook.xml'),'sheet');
    const rel=nodes(await entry('xl/_rels/workbook.xml.rels'),'Relationship');
    const names=ordered(/^xl\/worksheets\/sheet\d+\.xml$/);
    const span=new Map(rel.map(x=>[x.getAttribute('Id'),x.getAttribute('Target')?.replace(/^(?:\/?xl\/)?/,'xl/')]));
    const items=book.map(s=>({name:s.getAttribute('name'),path:span.get(s.getAttribute('r:id'))})).filter(s=>names.includes(s.path));
    let length=0;
    for(const s of (items.length?items:names.map((path,i)=>({path,name:'表 '+(i+1)})))){
      const rows=[];
      for(const row of nodes(await entry(s.path),'row')){
        const cells=[];
        for(const col of nodes(row,'c')){
          const raw=nodes(col,'v')[0]?.textContent||'',type=col.getAttribute('t');
          const value=type==='s'?(strings[+raw]||''):type==='inlineStr'?text(col):type==='b'?(raw==='1'?'TRUE':'FALSE'):raw;
          const letters=/^[A-Z]+/.exec(col.getAttribute('r')||'')?.[0]||'';
          const position=Array.from(letters).reduce((v,x)=>26*v+x.charCodeAt(0)-64,0)-1;
          if(position>cells.length&&position<1024)cells.length=position;
          length+=value.length+1;
          if(length>4000000)throw Error('表格内容过多，请先拆分文件。');
          cells.push(value);
        }
        const line=cells.join('\t');
        if(line.trim())rows.push(line);
      }
      if(rows.length)parts.push(s.name+'\n'+rows.join('\n'));
    }
  }
  if(!parts.length)throw Error('文档中没有可提取的文字。');
  return parts.join('\n\n');
}

export function closeModal(){
  if(state.recSession&&['live','paused','review','stopping'].includes(state.recSession.mode)&&
      !window.confirm('这段录音还未保存，确定要丢弃吗？'))return;
  stopAI();disposeRecorder();modal.close();
}

export function stopTracks(s){
  clearInterval(s.tick);s.stream?.getTracks().forEach(t=>t.stop());
  try{s.context?.close().catch(()=>{})}catch{}
}

export function disposeRecorder(){
  const s=state.recSession;if(!s)return;
  state.recSession=null;
  if(s.recorder&&s.recorder.state!=='inactive')try{s.recorder.stop()}catch{}
  stopTracks(s);
  if(s.url)URL.revokeObjectURL(s.url);
}

modal.addEventListener('close',()=>{if(!modal.open)disposeRecorder()});

window.addEventListener('pagehide',disposeRecorder);

window.addEventListener('beforeunload',e=>{if(state.recSession&&!['idle','waiting'].includes(state.recSession.mode)){e.preventDefault();e.returnValue=''}});

export function recordingTime(ms){
  const sec=Math.floor(ms/1000);
  return pad(Math.floor(sec/60))+':'+pad(sec%60);
}

export function recordDialog(){
  const n=current();if(!n||n.deleted)return;
  disposeRecorder();releasePreview();
  $$('#paper audio').forEach(a=>a.pause());
  state.recSession={mode:'idle',elapsed:0,bytes:0,parts:[],note:n};
  dialog('录音',`<div class="ai-file">${icon('FileText',16)}<span class="truncate">${esc(titleOf(n))}</span></div>
    <div class="rec-stage" id="rec-stage">
      <div class="rec-state" role="status" id="rec-state">准备录音</div>
      <div class="rec-time">00:00</div>
      <div class="levels" aria-hidden="true">${'<i></i>'.repeat(41)}</div>
      <div id="rec-controls"><button type="button" class="record-start" id="rec-start">${icon('Mic',18)}开始录音</button></div>
    </div>
    <p class="desc centered" id="rec-hint">点击开始后请求麦克风权限。录音先保存在本机，单段最多 24 MB。</p>
    <div id="ai-status" role="status" hidden></div>`,'',null,'wide recording');
  $('#rec-start').onclick=beginRecording;
  if(!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder){
    $('#rec-start').disabled=true;
    aiStatus('当前环境不支持录音。请下载文件，用新版 Chrome 或 Edge 在本机打开并允许使用麦克风。');
  }
}

export async function beginRecording(){
  const s=state.recSession;if(!s||s.mode!=='idle')return;
  if(libraryBytes()>=libraryMax)return aiStatus('附件已达到 200 MB。请先整理附件和回收站。');
  s.mode='waiting';$('#rec-start').disabled=true;$('#rec-state').textContent='等待麦克风授权';
  try{
    const stream=await navigator.mediaDevices.getUserMedia({audio:true,video:false});
    if(s!==state.recSession){stream.getTracks().forEach(t=>t.stop());return}
    s.stream=stream;
    const type=['audio/webm;codecs=opus','audio/mp4','audio/ogg;codecs=opus','audio/webm'].find(t=>MediaRecorder.isTypeSupported(t));
    const r=s.recorder=new MediaRecorder(stream,{...(type?{mimeType:type}:{}),audioBitsPerSecond:64000});
    s.max=Math.min(24*MB,libraryMax-libraryBytes());
    r.ondataavailable=e=>{
      if(s!==state.recSession||!e.data.size)return;
      s.parts.push(e.data);s.bytes+=e.data.size;
      if(s.bytes>=s.max-32768&&r.state!=='inactive'){
        s.limit=true;endRecording(s);
      }
    };
    r.onerror=()=>{if(state.recSession===s){recordDialog();aiStatus('麦克风录制中断。请检查设备并重试。')}};
    r.onstop=()=>{if(state.recSession===s)reviewRecording(s)};
    try{
      const ctx=s.context=new AudioContext();
      const meter=s.meter=ctx.createAnalyser();meter.fftSize=256;
      ctx.createMediaStreamSource(stream).connect(meter);
      s.samples=new Uint8Array(meter.fftSize);
    }catch{}
    s.start=new Date();s.since=performance.now();s.mode='live';r.start(500);
    $('#rec-controls').innerHTML=aiButton('rec-pause','暂停','Pause','outlined')+aiButton('rec-end','结束录音','Square','record-start');
    $('#rec-state').textContent='正在录音';$('#rec-stage').classList.add('live');
    $('#rec-hint').textContent='请保持页面打开。点击结束录音后可以试听和保存。';
    $('#rec-end').onclick=()=>endRecording(s);
    $('#rec-pause').onclick=()=>{
      if(s.mode==='live'){
        s.elapsed+=performance.now()-s.since;r.pause();s.mode='paused';
        $('#rec-state').textContent='已暂停';$('#rec-pause').innerHTML=icon('Play',16)+'继续';
      }else if(s.mode==='paused'){
        r.resume();s.since=performance.now();s.mode='live';
        $('#rec-state').textContent='正在录音';$('#rec-pause').innerHTML=icon('Pause',16)+'暂停';
      }
      $('#rec-stage').classList.toggle('live',s.mode==='live');
    };
    const bars=$$('.levels i'),levels=Array(bars.length).fill(4);
    s.tick=setInterval(()=>{
      if(s!==state.recSession||s.mode!=='live')return;
      $('.rec-time').textContent=recordingTime(s.elapsed+performance.now()-s.since);
      if(s.meter&&s.samples){
        s.meter.getByteTimeDomainData(s.samples);
        const rms=Math.sqrt(s.samples.reduce((sum,x)=>sum+(x-128)**2,0)/s.samples.length);
        levels.push(Math.min(54,4+5*rms));levels.shift();
        bars.forEach((el,i)=>el.style.height=levels[i]+'px');
      }
    },85);
  }catch(e){
    if(state.recSession!==s)return;
    recordDialog();
    aiStatus(e.name==='NotAllowedError'?'麦克风权限被拒绝。请在浏览器和系统设置中允许使用麦克风。':e.name==='NotFoundError'?'没有检测到可用的麦克风。':'录音无法启动，请检查麦克风是否被占用或改用支持录音的浏览器。');
  }
}

export function endRecording(s){
  if(s.mode==='live')s.elapsed+=performance.now()-s.since;
  s.mode='stopping';clearInterval(s.tick);
  $('#rec-state').textContent='正在生成录音…';
  if(s.recorder.state!=='inactive')s.recorder.stop();
  stopTracks(s);
}

export function reviewRecording(s){
  if(s.mode==='live')s.elapsed+=performance.now()-s.since;
  stopTracks(s);s.mode='review';
  if(!s.parts.length){recordDialog();aiStatus('没有录到有效的音频，请稍后再试。');return}
  const type=(s.recorder.mimeType||s.parts[0].type||'audio/webm').split(';')[0];
  const ext=type.includes('mp4')?'.m4a':type.includes('ogg')?'.ogg':'.webm';
  s.blob=new Blob(s.parts,{type});s.parts=[];s.url=URL.createObjectURL(s.blob);
  const title='录音 '+fileDate()+' '+[s.start.getHours(),s.start.getMinutes(),s.start.getSeconds()].map(pad).join('-');
  dialog('试听录音',`<div class="rec-review"><span>${icon('AudioLines',18)}${recordingTime(s.elapsed)} · ${fileSize(s.blob.size)}</span>
    <audio controls preload="metadata" src="${s.url}" aria-label="试听录音"></audio></div>
    <label class="form-label">录音名称<input id="rec-name" type="text" value="${title}" maxlength="85" autocomplete="off"></label>
    <p class="desc">${s.limit?'已达到录音大小限制，系统已停止录音。':''}保存为 ${ext} 附件后，可以回放、下载或选择联网转文字。</p>
    <div id="ai-status" role="status" hidden></div>
    <div class="ai-actions">${aiButton('rec-discard','放弃录音',null,'flat-button danger')}<span class="spacer"></span>${aiButton('rec-download','下载','Download','outlined')}${aiButton('rec-save','保存到笔记','Check','primary')}</div>`,'',null,'wide recording');
  const name=()=>fileName($('#rec-name').value.trim()||title).replace(/\.(webm|m4a|ogg)$/i,'')+ext;
  $('#rec-download').onclick=()=>saveFile(name(),s.blob,type);
  $('#rec-discard').onclick=closeModal;
  $('#rec-save').onclick=async()=>{
    const n=s.note;
    if(libraryBytes()+s.blob.size>libraryMax)return aiStatus('附件总量将超过 200 MB。请点击下载保留录音。');
    $('#rec-save').disabled=true;
    try{
      const f=await storeFile(s.blob,name());
      if(state.recSession!==s)return;
      n.attachments=[f,...(n.attachments||[])];
      if(!n.title.trim()&&state.creating===n.id)n.title=f.name.slice(0,-ext.length);
      disposeRecorder();modal.close();fileRefresh(n);paper.scrollTop=0;
      toast('录音已添加到笔记');
    }catch(e){aiStatus('保存失败，请先下载录音。');$('#rec-save').disabled=false}
  };
}

