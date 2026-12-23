// ==UserScript==
// @name         GitHub 首页仓库管理
// @namespace    https://github.com/shenlijun/github-sidebar-repo-hider
// @version      1.2.0
// @description  自动展开、手动排列、隐藏和恢复 GitHub 首页侧栏中的仓库。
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
  const moreSelector = 'button[data-testid="dynamic-side-panel-items-show-more"], button[data-telemetry-action="global.nav.load_more"]';
  style.textContent += 'react-partial[partial-name="dashboard-repositories"] li:has(> button[data-testid="dynamic-side-panel-items-show-more"]), react-partial[partial-name="dashboard-repositories"] button[data-testid="dynamic-side-panel-items-show-more"] {display:none!important}';
  const requestedCount = new WeakMap();

  function expandRepositories(panel) {
    const more = panel.querySelector(moreSelector);
    if (!more || more.disabled || more.getAttribute('aria-disabled') === 'true') return;
    const count = panel.querySelectorAll('li > a[href], li a[data-hovercard-type="repository"]').length;
    // Wait for new rows before requesting another page from the same control.
    if (requestedCount.get(more) === count) return;
    requestedCount.set(more, count);
    more.click();
  }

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

  let dragged = null;
  const orderKey = () => storageKey().replace(/^hidden:/, 'order:');

  function move(row, target) {
    if (!editing || !target || row === target || row.parentElement !== target.parentElement) return;
    const names = [...row.parentElement.children].filter(el => el.dataset.srhRepo)
      .map(el => el.dataset.srhRepo);
    const order = [...new Set([...GM_getValue(orderKey(), []), ...names])];
    const from = order.indexOf(row.dataset.srhRepo);
    const to = order.indexOf(target.dataset.srhRepo);
    order.splice(to, 0, order.splice(from, 1)[0]);
    GM_setValue(orderKey(), order);
    render();
  }

  function sortControls(row) {
    const controls = document.createElement('span');
    controls.className = 'srh-sort';
    const handle = document.createElement('span');
    handle.textContent = '⠿';
    handle.title = '拖到目标仓库以调整顺序';
    handle.style.cursor = 'grab';
    handle.draggable = true;
    handle.ondragstart = event => {
      dragged = row;
      event.dataTransfer.effectAllowed = 'move';
      event.dataTransfer.setData('text/plain', row.dataset.srhRepo);
    };
    handle.ondragend = () => { dragged = null; };
    controls.append(handle);
    for (const [offset, symbol, title] of [[-1, '↑', '上移'], [1, '↓', '下移']]) {
      const arrow = button(symbol, () => {
        const rows = [...row.parentElement.children].filter(el => el.dataset.srhRepo);
        move(row, rows[rows.indexOf(row) + offset]);
      });
      arrow.title = title;
      arrow.setAttribute('aria-label', title);
      controls.append(arrow);
    }
    return controls;
  }

  // A sibling group can also contain GitHub controls. Only swap repository slots.
  function applyOrder(rows, rank) {
    const sorted = [...rows].sort((a, b) =>
      (rank.get(a.dataset.srhRepo) ?? Infinity) - (rank.get(b.dataset.srhRepo) ?? Infinity));
    const slots = rows.map((row, index) => {
      if (row === sorted[index]) return null;
      const slot = document.createComment('repo');
      row.replaceWith(slot);
      return slot;
    });
    slots.forEach((slot, index) => slot?.replaceWith(sorted[index]));
  }

  for (const type of ['dragover', 'drop']) {
    document.addEventListener(type, event => {
      const target = event.target.closest?.('li[data-srh-repo]');
      if (!editing || !dragged || !target || target.parentElement !== dragged.parentElement) return;
      event.preventDefault();
      if (type === 'drop') {
        move(dragged, target);
        dragged = null;
      }
    });
  }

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
    expandRepositories(panel);
    if (panel.previousElementSibling !== toolbar) panel.before(toolbar);
    const groups = new Map();
    const rank = new Map(GM_getValue(orderKey(), []).map((name, index) => [name, index]));
    const names = hidden();
    const label = editing ? '完成' : '编辑';
    if (edit.textContent !== label) edit.textContent = label;
    reset.hidden = !editing || !names.size;
    for (const link of panel.querySelectorAll('li > a[href], li a[data-hovercard-type="repository"]')) {
      const url = new URL(link.href);
      if (url.origin !== location.origin || !/^\/[\w.-]+\/[\w.-]+\/?$/.test(url.pathname)) continue;
      const name = url.pathname.slice(1).replace(/\/$/, '').toLowerCase();
      const row = link.closest('li');
      const parent = row.parentElement;
      if (!groups.has(parent)) groups.set(parent, new Set());
      groups.get(parent).add(row);
      row.dataset.srhRepo = name;
      const sort = row.querySelector(':scope > .srh-sort');
      if (editing && !sort) row.append(sortControls(row));
      if (!editing) sort?.remove();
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
    if (rank.size) for (const rows of groups.values()) applyOrder([...rows], rank);
  }

  function schedule() {
    if (pending) return;
    pending = true;
    requestAnimationFrame(() => {
      pending = false;
      render();
    });
  }
  new MutationObserver(schedule).observe(document.documentElement, {subtree: true, childList: true, attributes: true, attributeFilter: ['disabled', 'aria-disabled']});
  document.addEventListener('turbo:load', schedule);
  render();
})();
