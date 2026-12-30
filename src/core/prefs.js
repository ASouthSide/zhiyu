import { state } from './state.js';
import { bootstrap, storageKey } from './bootstrap.js';
import { applyAppearance } from '../ui/layout.js';
export const prefs={sort:'updated',theme:'light',size:16,last:'',...readPrefs()};
export const wasHere=bootstrap.hosted&&!!prefs.start;

export function readPrefs(){
  let saved={};
  try{saved=JSON.parse(localStorage.getItem(storageKey+'.prefs'))||{}}catch{}
  try{saved.last=sessionStorage.getItem(storageKey+'.last')??saved.last}catch{}
  return saved;
}

export function writePrefs(){
  try{sessionStorage.setItem(storageKey+'.last',prefs.last||'')}catch{}
  try{if(!state.conflict)localStorage.setItem(storageKey+'.prefs',JSON.stringify(prefs))}catch{}
}

export function applyPrefs(){
  document.documentElement.dataset.theme=prefs.theme==='dark'||(prefs.theme==='system'&&matchMedia('(prefers-color-scheme: dark)').matches)?'dark':'light';
  applyAppearance();
  document.documentElement.style.setProperty('--font-size',([15,16,18,20].includes(+prefs.size)?+prefs.size:16)+'px');
}