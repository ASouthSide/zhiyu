const libraryNode = document.querySelector('#library');
export const bootstrap = JSON.parse(libraryNode.textContent);
export const storageKey =
  'zhiyu.v1.' +
  bootstrap.lib +
  (bootstrap.hosted ? '.' + location.pathname.replace(/index\.html$/, '') : '');
export const appVersion = document.querySelector('meta[name="application-version"]')?.content || '2.2.0';
export const newsKey = storageKey + '.release';
