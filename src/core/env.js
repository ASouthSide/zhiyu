import { state } from './state.js';
import { $ } from './dom.js';
import { folderName } from './utils.js';
import { app, desk, modal, paper, popup, search } from './dom-refs.js';
export { app, desk, modal, paper, popup, search };

export function narrow(){return matchMedia('(max-width: 760px)').matches;}

export function drawer(){return matchMedia('(max-width: 1050px)').matches;}

export function current(){return state.data.notes.find(n=>n.id===state.selected);}

export const views={all:['NotebookText','全部笔记'],star:['Star','我的收藏'],recent:['History','最近浏览'],trash:['Trash2','回收站']};

export function titleView(){return state.view==='folder'?folderName(state.key):state.view==='tag'?'# '+state.key:views[state.view][1];}

export function isDesk(){return !desk.hidden;}