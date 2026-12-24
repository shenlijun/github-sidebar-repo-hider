// ==UserScript==
// @name         GitHub 首页仓库管理
// @namespace    https://github.com/shenlijun/github-sidebar-repo-hider
// @version      1.4.0
// @description  手动添加、自动展开、排列、隐藏和恢复 GitHub 首页侧栏中的仓库。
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
    const count = [...panel.querySelectorAll(links)].filter(link => !link.closest('[data-srh-custom]')).length;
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
  const edit = button('', () => {
    editing = !editing;
    render();
  });
  const svgNS = 'http://www.w3.org/2000/svg';
  const icon = document.createElementNS(svgNS, 'svg');
  icon.setAttribute('viewBox', '0 0 16 16');
  icon.setAttribute('width', '16');
  icon.setAttribute('height', '16');
  icon.setAttribute('fill', 'none');
  icon.setAttribute('stroke', 'currentColor');
  icon.setAttribute('stroke-width', '1.25');
  icon.setAttribute('stroke-linecap', 'round');
  icon.setAttribute('aria-hidden', 'true');
  const lines = document.createElementNS(svgNS, 'path');
  lines.setAttribute('d', 'M5.4 4a2.2 2.2 0 1 1-4.4 0 2.2 2.2 0 0 1 4.4 0 M8 4h7 M5.4 12a2.2 2.2 0 1 1-4.4 0 2.2 2.2 0 0 1 4.4 0 M8 12h7');
  icon.append(lines);
  edit.append(icon);
  const reset = button('全部恢复', () => {
    GM_setValue(storageKey(), []);
    render();
  });
  function repoName(value) {
    const path = value.trim().replace(/^https:\/\/github\.com\//i, '')
      .replace(/[?#].*$/, '').replace(/\/$/, '');
    if (!/^[a-z0-9][a-z0-9_-]*\/[\w.-]+$/i.test(path) || /\/\.{1,2}$/.test(path)) return '';
    return path;
  }
  const customKey = () => storageKey().replace(/^hidden:/, 'custom:');
  const customNames = () => GM_getValue(customKey(), []);
  const add = button('添加仓库', () => {
    const input = window.prompt('输入 所有者/仓库名 或 GitHub 仓库链接');
    if (input === null) return;
    const name = repoName(input);
    if (!name) {
      window.alert('请输入完整的 GitHub 仓库地址或 所有者/仓库名。');
      return;
    }
    const id = name.toLowerCase();
    const saved = customNames();
    if (!saved.some(entry => entry.toLowerCase() === id)) GM_setValue(customKey(), [...saved, name]);
    const invisible = hidden();
    if (invisible.delete(id)) GM_setValue(storageKey(), [...invisible]);
    render();
  });
  toolbar.append(edit, add, reset);

  const links = 'li > a[href], li a[data-hovercard-type="repository"]';
  const emptyList = document.createElement('ul');

  function syncCustom(panel, saved) {
    const missing = new Map(saved.map(name => [name.toLowerCase(), name]));
    let list = panel.matches('ul') ? panel : null;
    let sample;
    for (const link of panel.querySelectorAll(links)) {
      const row = link.closest('li');
      if (row.hasAttribute('data-srh-custom') || link.origin !== location.origin) continue;
      const name = repoName(link.href);
      if (!name) continue;
      missing.delete(name.toLowerCase());
      list ??= row.parentElement;
      sample ??= link;
    }
    list ??= emptyList;
    if (list === emptyList && missing.size && emptyList.parentElement !== panel) panel.append(emptyList);
    for (const row of panel.querySelectorAll('li[data-srh-custom]')) {
      if (row.parentElement !== list || !missing.delete(row.dataset.srhCustom)) row.remove();
    }
    for (const [id, name] of missing) {
      const row = document.createElement('li');
      const link = document.createElement('a');
      row.dataset.srhCustom = id;
      if (sample) {
        row.className = sample.closest('li').className;
        link.className = sample.className;
      }
      link.href = '/' + name;
      const owner = name.split('/')[0];
      const avatar = document.createElement('img');
      avatar.width = avatar.height = 16;
      avatar.alt = '';
      avatar.style.cssText = 'flex:none;margin-inline:0;border-radius:50%;vertical-align:middle';
      avatar.addEventListener('error', () => {
        const fallback = document.createElement('span');
        fallback.setAttribute('aria-hidden', 'true');
        fallback.style.cssText = 'display:inline-grid;place-items:center;flex:none;margin-inline:0;width:16px;height:16px;border-radius:50%;background:var(--bgColor-muted,#8883);font-size:11px';
        fallback.textContent = owner[0].toUpperCase();
        avatar.replaceWith(fallback);
      }, { once: true });
      avatar.src = 'https://avatars.githubusercontent.com/' + encodeURIComponent(owner) + '?s=32';
      const label = document.createElement('span');
      label.textContent = name;
      link.style.display = 'flex';
      link.style.alignItems = 'center';
      link.style.gap = '8px';
      link.append(avatar, label);
      row.append(link);
      list.append(row);
    }
    if (emptyList.isConnected && !emptyList.childElementCount) emptyList.remove();
  }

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
      edit.remove();
      toolbar.remove();
      return;
    }
    const panel = document.querySelector('react-partial[partial-name="dashboard-repositories"]')
      || document.querySelector('ul.js-dashboard-repos-list');
    if (!panel) return;
    if (!style.isConnected) document.head.append(style);
    expandRepositories(panel);
    if (panel.previousElementSibling !== toolbar) panel.before(toolbar);
    const search = panel.querySelector('button[data-testid="dynamic-side-panel-items-search-button"]');
    if (search) {
      edit.className = search.className;
      for (const attr of ['data-component', 'data-size', 'data-variant', 'data-no-visuals']) {
        if (search.hasAttribute(attr)) edit.setAttribute(attr, search.getAttribute(attr));
      }
      if (search.previousElementSibling !== edit) search.before(edit);
    } else if (edit.parentElement !== toolbar) {
      toolbar.prepend(edit);
    }
    toolbar.hidden = Boolean(search) && !editing;
    add.hidden = !editing;
    const saved = customNames();
    syncCustom(panel, saved);
    const custom = new Set(saved.map(name => name.toLowerCase()));
    const groups = new Map();
    const rank = new Map(GM_getValue(orderKey(), []).map((name, index) => [name, index]));
    const names = hidden();
    const label = editing ? '完成' : '编辑';
    edit.title = label;
    edit.setAttribute('aria-label', label);
    edit.setAttribute('aria-pressed', String(editing));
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
      const controls = row.querySelector(':scope > .srh-sort');
      if (controls) {
        const remove = controls.querySelector('[data-srh-remove]');
        if (custom.has(name) && !remove) {
          const forget = button('移除', () => {
            GM_setValue(customKey(), customNames().filter(entry => entry.toLowerCase() !== row.dataset.srhRepo));
            render();
          });
          forget.dataset.srhRemove = '';
          forget.title = '移除手动添加记录';
          controls.append(forget);
        } else if (!custom.has(name)) remove?.remove();
      }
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
