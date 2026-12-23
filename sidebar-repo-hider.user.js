// ==UserScript==
// @name         GitHub 首页仓库管理
// @namespace    https://github.com/shenlijun/github-sidebar-repo-hider
// @version      1.0.0
// @description  隐藏首页侧栏中选定的仓库，可逐项恢复或全部重置。
// @match        https://github.com/*
// @grant        GM_getValue
// @grant        GM_setValue
// @run-at       document-idle
// ==/UserScript==

(() => {
  'use strict';

  let editing = false;
  let pending = false;
  const style = document.createElement('style');
  style.textContent = '.srh-hidden {display:none!important} .srh-action {margin:2px 6px}';
  const toolbar = document.createElement('div');
  const button = (label, action) => {
    const el = document.createElement('button');
    el.type = 'button';
    el.className = 'btn btn-sm srh-action';
    el.textContent = label;
    el.onclick = action;
    return el;
  };
  const storageKey = () => 'hidden:' + (document.querySelector('meta[name="user-login"]')?.content || 'local');
  const hidden = () => new Set(GM_getValue(storageKey(), []));
  const edit = button('编辑', () => {
    editing = !editing;
    render();
  });
  const reset = button('全部恢复', () => {
    GM_setValue(storageKey(), []);
    render();
  });
  toolbar.append(edit, reset);

  function render() {
    if (!/^\/(?:dashboard\/?)?$/.test(location.pathname)) {
      editing = false;
      toolbar.remove();
      return;
    }
    const panel = document.querySelector('react-partial[partial-name="dashboard-repositories"]')
      || document.querySelector('ul.js-dashboard-repos-list');
    if (!panel) return;
    if (!style.isConnected) document.head.append(style);
    if (panel.previousElementSibling !== toolbar) panel.before(toolbar);
    const names = hidden();
    const label = editing ? '完成' : '编辑';
    if (edit.textContent !== label) edit.textContent = label;
    reset.hidden = !editing || !names.size;
    for (const link of panel.querySelectorAll('li > a[href], li a[data-hovercard-type="repository"]')) {
      const url = new URL(link.href);
      if (url.origin !== location.origin || !/^\/[\w.-]+\/[\w.-]+\/?$/.test(url.pathname)) continue;
      const name = url.pathname.slice(1).replace(/\/$/, '').toLowerCase();
      const row = link.closest('li');
      row.classList.toggle('srh-hidden', names.has(name) && !editing);
      let action = row.querySelector(':scope > .srh-action');
      if (!editing) {
        action?.remove();
        continue;
      }
      if (!action) {
        action = button('', () => {
          const saved = hidden();
          const current = action.dataset.repo;
          if (saved.has(current)) saved.delete(current);
          else saved.add(current);
          GM_setValue(storageKey(), [...saved]);
          render();
        });
        row.append(action);
      }
      action.dataset.repo = name;
      const text = names.has(name) ? '恢复' : '隐藏';
      if (action.textContent !== text) action.textContent = text;
    }
  }

  function schedule() {
    if (pending) return;
    pending = true;
    requestAnimationFrame(() => {
      pending = false;
      render();
    });
  }
  new MutationObserver(schedule).observe(document.documentElement, {subtree: true, childList: true});
  document.addEventListener('turbo:load', schedule);
  render();
})();
