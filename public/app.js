/* Lazarus — Cerberus Network recruitment relay. No build step, no framework. */
(() => {
  'use strict';

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));

  const SAMPLE = { nation: 'Marrow', leader: 'Vex' };
  const TOKENS = [
    { token: '\\(nation)', label: 'Nation' },
    { token: '\\(leader)', label: 'Leader' },
    { token: '\\(alliance)', label: 'Alliance' },
    { token: '\\(alliance_url)', label: 'Alliance link' },
  ];

  const TAX_RESOURCES = [
    'money', 'food', 'coal', 'oil', 'uranium', 'lead', 'iron',
    'bauxite', 'gasoline', 'munitions', 'steel', 'aluminum',
  ];
  const TAX_LABELS = {
    money: 'Cash', food: 'Food', coal: 'Coal', oil: 'Oil', uranium: 'Uranium',
    lead: 'Lead', iron: 'Iron', bauxite: 'Bauxite', gasoline: 'Gasoline',
    munitions: 'Munitions', steel: 'Steel', aluminum: 'Aluminum',
  };
  const TAX_COLORS = [
    '#ff6b1a', '#8fe3b0', '#7fb4ff', '#ffd166', '#ff8a47', '#c99bff',
    '#69d2c8', '#e8edf2', '#b8c2cf', '#ff5a3c', '#9b8cff', '#7bd389',
  ];

  const LOCK_BLOCK = /<lock\b[^>]*>[\s\S]*?<\/lock\s*>/gi;

  const countLocks = (text) => (text.match(/<lock\b/gi) || []).length;

  const stripLocks = (html) => html.replace(LOCK_BLOCK, '').replace(/<lock\b[^>]*\/?>/gi, '');

  const lockLabels = (text) => [...text.matchAll(/<lock\b[^>]*>/gi)].map((match, index) => {
    const attribute = /data-lock\s*=\s*"([^"]*)"/i.exec(match[0]) ||
      /title\s*=\s*"([^"]*)"/i.exec(match[0]);
    return attribute ? attribute[1] : `Lock ${index + 1}`;
  });

  const state = {
    app: null,
    config: null,
    campaigns: [],
    view: 'console',
    polling: null,
    previewTimer: null,
    refreshing: false,
    offline: false,
    knownLocks: [],
    knownLocksInitialized: false,
    templates: [],
    editorMode: 'single',
    activeTemplate: 0,
    tax: {
      data: null,
      selected: new Set(),
      range: '30d',
      kind: 'all',
      chart: 'cash',
      loading: false,
    },
  };

  /* ── helpers ─────────────────────────────────────────────────────────── */

  const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[char]));

  const nationLink = (name, nationId) => {
    const id = Number(nationId);
    const label = esc(name || '—');
    if (!Number.isInteger(id) || id <= 0) return label;

    return `<a class="nation-link" href="https://politicsandwar.com/nation/id=${id}" ` +
      `target="_blank" rel="noopener noreferrer">${label}</a>`;
  };

  const fmtTime = (timestamp) => new Date(timestamp).toLocaleTimeString([], {
    hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false,
  });

  const fmtDay = (timestamp) => new Date(timestamp).toLocaleDateString([], {
    month: 'short', day: '2-digit',
  });

  const fmtNumber = (value) => Number(value || 0).toLocaleString('en-US');

  const fmtDue = (dueAt) => {
    const remaining = Math.max(0, dueAt - Date.now());
    if (remaining <= 0) return 'due now';
    const minutes = Math.floor(remaining / 60000);
    const seconds = Math.floor((remaining % 60000) / 1000);
    return minutes > 0 ? `${minutes}m ${String(seconds).padStart(2, '0')}s` : `${seconds}s`;
  };

  const truncate = (value, length = 64) => {
    const text = String(value ?? '');
    return text.length > length ? `${text.slice(0, length - 1)}…` : text;
  };

  async function api(path, options = {}) {
    const response = await fetch(path, {
      method: options.method || 'GET',
      headers: options.body ? { 'Content-Type': 'application/json' } : undefined,
      body: options.body ? JSON.stringify(options.body) : undefined,
      cache: 'no-store',
    });

    const text = await response.text();
    let data = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = null;
    }

    if (!response.ok) {
      throw new Error((data && data.error) || `Request failed (${response.status})`);
    }

    return data;
  }

  function toast(message, kind = 'ok') {
    const host = $('#toasts');
    const element = document.createElement('div');
    element.className = `toast is-${kind}`;
    element.textContent = message;
    host.appendChild(element);

    setTimeout(() => {
      element.style.opacity = '0';
      element.style.transform = 'translateY(6px)';
      element.style.transition = 'opacity .2s, transform .2s';
      setTimeout(() => element.remove(), 220);
    }, 4200);
  }

  function flashSaved(target) {
    if (!target) return;
    target.textContent = 'SAVED';
    target.classList.add('is-on');
    setTimeout(() => target.classList.remove('is-on'), 1800);
  }

  function emptyState(title, sub) {
    return `<div class="empty">${esc(title)}<span>${esc(sub)}</span></div>`;
  }

  /* ── templates ───────────────────────────────────────────────────────── */

  const activeTemplate = () => state.templates[state.activeTemplate] || null;

  const templateReady = (templateId) =>
    (state.app?.templates || []).find((template) => template.id === templateId)?.ready ?? true;

  function syncTemplateFromForm() {
    if (!state.config?.multiTemplateEnabled || state.editorMode !== 'multi') return;

    const template = activeTemplate();
    if (!template) return;

    template.subject = $('#subject').value;
    template.html = $('#messageHtml').value;

    const weight = Number.parseInt($('#templateWeight').value, 10);
    template.weight = Number.isFinite(weight) ? Math.min(100, Math.max(1, weight)) : 1;
  }

  function renderTemplateBar() {
    const enabled = Boolean(state.config?.multiTemplateEnabled);
    const bar = $('#templateBar');
    if (!bar) return;

    bar.classList.toggle('hidden', !enabled);
    if (!enabled) return;

    $$('.seg-btn', bar).forEach((button) => {
      button.classList.toggle('is-active', button.dataset.templateMode === state.editorMode);
    });

    const tabs = $('#templateTabs');
    tabs.innerHTML = state.templates.map((template, index) => `
      <button class="template-tab${index === state.activeTemplate ? ' is-active' : ''}"
              type="button" data-template-index="${index}"
              title="${esc(template.name)}">
        <span class="template-dot ${templateReady(template.id) ? 'is-ready' : 'is-blocked'}"></span>
        ${esc(template.id.toUpperCase())}
      </button>`).join('');
    tabs.classList.toggle('hidden', state.editorMode !== 'multi');

    $('#templateWeightWrap').classList.toggle('hidden', state.editorMode !== 'multi');
    const template = activeTemplate();
    if (template) $('#templateWeight').value = template.weight;
  }

  function loadTemplate(index) {
    syncTemplateFromForm();

    if (!state.templates.length) return;
    state.activeTemplate = Math.max(0, Math.min(index, state.templates.length - 1));

    const template = activeTemplate();
    if (!template) return;

    $('#subject').value = template.subject || '';
    $('#messageHtml').value = template.html || '';
    $('#templateWeight').value = template.weight || 1;
    state.knownLocks = lockLabels(`${template.html}\n${template.subject}`);
    state.knownLocksInitialized = true;

    updateSubjectCount();
    updateLockState();
    renderPreview();
    renderTemplateBar();
  }

  function setEditorMode(mode) {
    if (!state.config?.multiTemplateEnabled) return;
    if (mode !== 'single' && mode !== 'multi') return;

    syncTemplateFromForm();
    state.editorMode = mode;

    if (mode === 'multi' && state.templates.length) {
      loadTemplate(state.activeTemplate);
      return;
    }

    $('#subject').value = state.config.messageSubject || '';
    $('#messageHtml').value = state.config.messageHTML || '';
    state.knownLocks = lockLabels(`${state.config.messageHTML}\n${state.config.messageSubject}`);
    updateSubjectCount();
    updateLockState();
    renderPreview();
    renderTemplateBar();
  }

  /* ── boot ────────────────────────────────────────────────────────────── */

  document.addEventListener('DOMContentLoaded', boot);

  async function boot() {
    bindNav();
    bindViewActions();
    bindComposer();
    bindSettings();
    bindTaxes();
    bindSetup();
    buildTokenRow();

    try {
      state.config = await api('/api/config');
      applyConfigToForms();
    } catch (error) {
      toast(`Could not load configuration: ${error.message}`, 'error');
    }

    await refresh();
    if (!state.config?.hasApiKey) openSetup();

    const initial = location.hash.replace('#', '');
    if (['console', 'composer', 'telemetry', 'taxes', 'transmissions', 'settings'].includes(initial)) {
      showView(initial);
    }

    window.addEventListener('hashchange', () => {
      const view = location.hash.replace('#', '');
      if (view && view !== state.view) showView(view);
    });

    state.polling = setInterval(() => {
      if (!document.hidden) refresh().catch(() => undefined);
    }, 5000);

    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) refresh().catch(() => undefined);
    });
  }

  /* ── navigation ──────────────────────────────────────────────────────── */

  function bindNav() {
    $$('.nav-item').forEach((button) => {
      button.addEventListener('click', () => showView(button.dataset.view));
    });
  }

  function showView(view) {
    state.view = view;

    if (location.hash !== `#${view}`) {
      history.replaceState(null, '', `#${view}`);
    }

    $$('.nav-item').forEach((button) => {
      button.classList.toggle('is-active', button.dataset.view === view);
    });

    $$('.view').forEach((panel) => {
      panel.classList.toggle('hidden', panel.dataset.viewPanel !== view);
    });

    if (view === 'telemetry') loadCampaigns().catch((error) => toast(error.message, 'error'));
    if (view === 'taxes') loadTaxes().catch((error) => toast(error.message, 'error'));
    if (view === 'composer') schedulePreview();
  }

  /* ── data refresh + render ───────────────────────────────────────────── */

  async function refresh() {
    if (state.refreshing) return;
    state.refreshing = true;

    try {
      state.app = await api('/api/appData');
      state.offline = false;
      renderStatus();
      renderConsole();
      renderWarnings();
      renderRecent();
      renderSentLog();
      renderTracking();
      updateLockState();
      renderTemplateBar();
    } catch (error) {
      if (!state.offline) {
        toast('Relay link lost. Is the server still running?', 'error');
        state.offline = true;
      }
      $('#relayStatus').dataset.state = 'down';
      $('#relayStatusText').textContent = 'Link down';
    } finally {
      state.refreshing = false;
    }
  }

  function renderStatus() {
    const app = state.app;
    if (!app) return;

    $('#version').textContent = `v${app.serverVersion}`;

    const multi = Boolean(state.config?.multiTemplateEnabled);
    const templateBlocked = multi &&
      (app.templates || []).some((template) => !template.ready);
    const locked = templateBlocked ||
      (!multi && ((app.locks?.count ?? 0) > 0 || app.placeholders));

    $('#relayStatus').dataset.state = locked ? 'locked' : (app.applicationOn ? 'on' : 'off');
    $('#relayStatusText').textContent = locked ?
      (multi ? 'Templates locked' : 'Template locked') :
      (app.applicationOn ? 'Relay online' : 'Relay offline');

    const toggle = $('#relayToggle');
    toggle.setAttribute('aria-checked', String(app.applicationOn));
    $('#relayValue').textContent = app.applicationOn ? 'ON' : 'OFF';
    $('#relayValue').style.color = app.applicationOn ? 'var(--orange)' : 'var(--white)';

    if (locked) {
      $('#relaySub').textContent = multi ?
        'One or more templates are not ready. Open Composer and clear every slot.' :
        ((app.locks?.count ?? 0) > 0 ?
          `Template locked (${app.locks.count}). Remove the <lock> blocks in Composer.` :
          'Template still contains REPLACE_WITH_INVITE.');
    } else if (app.applicationOn) {
      $('#relaySub').textContent = app.lastSweep.at ?
        `Watching the feed. Last sweep ${fmtTime(app.lastSweep.at)}.` :
        'Watching the feed. First sweep is starting.';
    } else {
      $('#relaySub').textContent = 'Sweep and send loops are paused.';
    }

    const sweepButton = $('#sweepBtn');
    sweepButton.disabled = locked;
    sweepButton.title = locked ? 'Template locked — remove the locks first.' : '';
  }

  function renderConsole() {
    const app = state.app;
    if (!app) return;

    const quota = app.apiDetails || { used: 0, max: 0, remaining: 0 };
    if (quota.max > 0) {
      $('#quotaValue').textContent = fmtNumber(quota.remaining);
      $('#quotaFill').style.width = `${Math.max(0, Math.min(100, (quota.remaining / quota.max) * 100))}%`;
      $('#quotaSub').textContent = `${fmtNumber(quota.used)} of ${fmtNumber(quota.max)} requests used.`;
    } else {
      $('#quotaValue').textContent = '—';
      $('#quotaFill').style.width = '0%';
      $('#quotaSub').textContent = 'Awaiting the first sweep.';
    }

    const queue = app.queue || [];
    $('#queueValue').textContent = fmtNumber(queue.length);
    $('#queueMeta').textContent = `${queue.length} waiting`;
    $('#messagedValue').textContent = fmtNumber(app.messagedToday || 0);

    const sweep = app.lastSweep || {};
    $('#sweepMeta').textContent = sweep.at ?
      `${fmtTime(sweep.at)} · ${sweep.found} found · ${sweep.queued} queued` :
      'No sweep yet';

    const queueBody = queue.length ?
      queue.map((entry) => `
        <tr>
          <td class="strong">${nationLink(entry.nation, entry.nation_id)}</td>
          <td class="mono dim">#${esc(entry.nation_id)}</td>
          <td>${esc(entry.leader)}</td>
          <td>${esc(entry.templateName || '—')}</td>
          <td class="num mono">${fmtNumber(entry.score)}</td>
          <td class="num mono">${fmtDue(entry.dueAt)}</td>
        </tr>`).join('') :
      `<tr><td colspan="6">${emptyState(
          'No nations in the queue',
          'Run a sweep, or switch the relay on and let the loop find new nations.',
      )}</td></tr>`;

    $('#queueTable').innerHTML = `
      <div class="table-wrap">
        <table>
          <thead><tr><th>Nation</th><th>ID</th><th>Leader</th><th>Template</th><th class="num">Score</th><th class="num">Sends in</th></tr></thead>
          <tbody>${queueBody}</tbody>
        </table>
      </div>`;
  }

  function renderWarnings() {
    const host = $('#warnings');
    const warnings = state.app?.warnings || [];

    if (!warnings.length) {
      host.classList.add('hidden');
      host.innerHTML = '';
      return;
    }

    host.classList.remove('hidden');
    host.innerHTML = warnings.map((warning) => `<span>${esc(warning)}</span>`).join('');
  }

  function renderRecent() {
    const messages = (state.app?.sentMessages || []).slice(-6).reverse();

    const body = messages.length ?
      messages.map((message) => {
        const nation = message.nation || {};
        return `
          <tr class="${message.successful ? '' : 'row-error'}">
            <td class="mono dim">${fmtTime(message.sentTimeMilliseconds)}</td>
            <td class="strong">${nationLink(nation.nation, nation.nation_id)}</td>
            <td>${statusChip(message)}</td>
            <td class="dim" title="${esc(message.error || '')}">
              ${esc(truncate(message.error || (message.test ? 'Manual test transmission' : 'Delivered'), 36))}
            </td>
          </tr>`;
      }).join('') :
      `<tr><td colspan="4">${emptyState('No transmissions yet', 'Queued messages appear here once the relay sends them.')}</td></tr>`;

    $('#recentTable').innerHTML = `
      <div class="table-wrap">
        <table>
          <thead><tr><th>Time</th><th>Nation</th><th>Status</th><th>Note</th></tr></thead>
          <tbody>${body}</tbody>
        </table>
      </div>`;
  }

  function renderSentLog() {
    const messages = (state.app?.sentMessages || []).slice().reverse();
    $('#sentMeta').textContent = `${messages.length} this session`;

    const body = messages.length ?
      messages.map((message) => {
        const nation = message.nation || {};
        return `
          <tr class="${message.successful ? '' : 'row-error'}">
            <td class="mono dim">${fmtTime(message.sentTimeMilliseconds)}</td>
            <td class="strong">${nationLink(nation.nation, nation.nation_id)}</td>
            <td class="mono dim">#${esc(nation.nation_id ?? '—')}</td>
            <td>${esc(nation.leader || '—')}</td>
            <td>${esc(message.templateName || '—')}</td>
            <td>${statusChip(message)}</td>
            <td class="dim" title="${esc(message.error || '')}">${esc(truncate(message.error || '—', 72))}</td>
          </tr>`;
      }).join('') :
      `<tr><td colspan="7">${emptyState('No transmissions this session', 'Send a test from the composer or let the queue drain.')}</td></tr>`;

    $('#sentTable').innerHTML = `
      <div class="table-wrap">
        <table>
          <thead><tr><th>Time</th><th>Nation</th><th>ID</th><th>Leader</th><th>Template</th><th>Status</th><th>Detail</th></tr></thead>
          <tbody>${body}</tbody>
        </table>
      </div>`;
  }

  function statusChip(message) {
    if (message.test && message.successful) return '<span class="chip is-dim">test</span>';
    if (message.successful) return '<span class="chip is-ok">delivered</span>';
    return '<span class="chip is-bad">failed</span>';
  }

  /* ── console actions ─────────────────────────────────────────────────── */

  function bindViewActions() {
    $('#relayToggle').addEventListener('click', async () => {
      const next = !(state.app && state.app.applicationOn);
      try {
        await api('/api/setApplicationState', { method: 'POST', body: { applicationOn: next } });
        toast(next ? 'Relay online. Sweeping the feed.' : 'Relay offline. Loops paused.');
        await refresh();
      } catch (error) {
        toast(error.message, 'error');
      }
    });

    $('#sweepBtn').addEventListener('click', async (event) => {
      const button = event.currentTarget;
      button.disabled = true;
      button.textContent = 'Sweeping…';
      try {
        const result = await api('/api/sweep', { method: 'POST' });
        if (result.ok) {
          toast(`Sweep complete: ${result.found} new, ${result.queued} queued, ${result.cooldown} in cooldown.`);
        } else {
          toast(result.error || 'Sweep failed.', 'error');
        }
        await refresh();
      } catch (error) {
        toast(error.message, 'error');
      } finally {
        button.disabled = false;
        button.textContent = 'Run sweep';
      }
    });

    $('#clearQueueBtn').addEventListener('click', async () => {
      try {
        const result = await api('/api/queue/clear', { method: 'POST' });
        toast(`Queue cleared (${result.cleared} dropped).`);
        await refresh();
      } catch (error) {
        toast(error.message, 'error');
      }
    });
  }

  /* ── composer ────────────────────────────────────────────────────────── */

  function bindComposer() {
    const subject = $('#subject');
    const body = $('#messageHtml');

    subject.addEventListener('input', () => {
      schedulePreview();
      updateSubjectCount();
      updateLockState();
    });
    body.addEventListener('input', () => {
      schedulePreview();
      updateLockState();
    });

    body.addEventListener('keydown', (event) => {
      if (event.key !== 'Tab') return;
      event.preventDefault();
      const start = body.selectionStart;
      const end = body.selectionEnd;
      body.value = `${body.value.slice(0, start)}  ${body.value.slice(end)}`;
      body.selectionStart = body.selectionEnd = start + 2;
    });

    $('#saveComposerBtn').addEventListener('click', () => saveConfig($('#saveState')));
    $('#testSendBtn').addEventListener('click', sendTest);

    $('#templateModeToggle').addEventListener('click', (event) => {
      const button = event.target.closest('[data-template-mode]');
      if (button) setEditorMode(button.dataset.templateMode);
    });

    $('#templateTabs').addEventListener('click', (event) => {
      const button = event.target.closest('[data-template-index]');
      if (button) loadTemplate(Number(button.dataset.templateIndex));
    });

    $('#templateWeight').addEventListener('input', () => {
      const template = activeTemplate();
      if (!template) return;
      const weight = Number.parseInt($('#templateWeight').value, 10);
      template.weight = Number.isFinite(weight) ? Math.min(100, Math.max(1, weight)) : 1;
    });

    $('#lockList').addEventListener('click', (event) => {
      const row = event.target.closest('.lock-item');
      if (!row || row.classList.contains('is-done')) return;

      const label = row.dataset.lock || row.querySelector('.lock-check')?.dataset.lock;
      if (label) completeLock(label);
    });
  }

  function buildTokenRow() {
    const host = $('#tokenRow');
    host.innerHTML = TOKENS.map((entry) =>
      `<button type="button" class="token" data-token="${esc(entry.token)}" title="${esc(entry.token)}">${esc(entry.label)}</button>`,
    ).join('');

    host.addEventListener('click', (event) => {
      const button = event.target.closest('.token');
      if (!button) return;
      insertToken(button.dataset.token);
    });
  }

  function insertToken(token) {
    const body = $('#messageHtml');
    const start = body.selectionStart ?? body.value.length;
    const end = body.selectionEnd ?? body.value.length;
    body.value = `${body.value.slice(0, start)}${token}${body.value.slice(end)}`;
    body.selectionStart = body.selectionEnd = start + token.length;
    body.focus();
    schedulePreview();
  }

  function schedulePreview() {
    clearTimeout(state.previewTimer);
    state.previewTimer = setTimeout(renderPreview, 220);
  }

  function renderPreview() {
    const raw = $('#messageHtml').value;
    // Keep the lock notes visible in the preview, but drop the custom tags.
    const html = raw.replace(/<\/?lock\b[^>]*>/gi, '');
    const alliance = state.config?.allianceName || 'Cerberus';
    const allianceUrl = state.config?.allianceId ?
      `https://politicsandwar.com/alliance/id=${encodeURIComponent(state.config.allianceId)}` :
      'https://politicsandwar.com/alliance/rankings/';

    const replaced = html
        .split('\\(nation)').join(SAMPLE.nation)
        .split('\\(leader)').join(SAMPLE.leader)
        .split('\\(alliance)').join(alliance)
        .split('\\(alliance_url)').join(allianceUrl);

    const doc = `<!doctype html><html><head><meta charset="utf-8">
      <style>
        :root { color-scheme: light; }
        html, body { margin: 0; }
        body {
          background: #e9ecef;
          color: #1a1d21;
          font: 14px/1.55 "Segoe UI", system-ui, -apple-system, sans-serif;
        }
        .sheet { max-width: 720px; min-height: 320px; margin: 0 auto; padding: 26px 28px; background: #fff; }
        p { margin: 0 0 12px; }
        ul, ol { margin: 0 0 12px 20px; padding: 0; }
        a { color: #0b5cad; }
        img { max-width: 100%; }
        strong { font-weight: 600; }
        .stamp {
          margin-bottom: 18px; padding-bottom: 12px; border-bottom: 1px solid #e2e5e9;
          color: #8a9099; font: 600 9px/1 "Segoe UI", sans-serif;
          letter-spacing: .22em; text-transform: uppercase;
        }
      </style></head>
      <body><div class="sheet"><div class="stamp">Preview · sample recipient ${esc(SAMPLE.nation)}</div>${replaced}</div></body>
    </html>`;

    const frame = $('#preview');
    frame.onload = fitPreview;
    frame.srcdoc = doc;

    setTimeout(fitPreview, 80);
    setTimeout(fitPreview, 400);

    $('#previewMeta').textContent = countLocks(raw) > 0 ?
      'review notes · not sent' :
      trackingLabel();
  }

  function fitPreview() {
    const frame = $('#preview');
    if (!frame || !frame.contentDocument) return;

    const height = frame.contentDocument.documentElement.scrollHeight;
    frame.style.height = `${Math.min(980, Math.max(340, height))}px`;
  }

  function updateSubjectCount() {
    const raw = $('#subject').value;
    const expanded = raw
        .split('\\(nation)').join(SAMPLE.nation)
        .split('\\(leader)').join(SAMPLE.leader)
        .split('\\(alliance)').join(state.config?.allianceName || 'Cerberus')
        .split('\\(alliance_url)').join('https://politicsandwar.com/alliance/rankings/')
        .replace(/\s+/g, ' ')
        .trim();

    const count = expanded.length;
    const counter = $('#subjectCount');

    counter.textContent = `${count} / 50`;
    counter.classList.toggle('is-over', count > 50);
    counter.title = count > 50 ? 'P&W will reject this; Lazarus trims it at send.' : '';
  }

  function updateLockState() {
    const multi = Boolean(state.config?.multiTemplateEnabled);
    const template = multi ? activeTemplate() : null;
    const html = $('#messageHtml').value;
    const subject = $('#subject').value;
    const current = lockLabels(`${html}\n${subject}`);

    for (const label of current) {
      if (!state.knownLocks.includes(label)) state.knownLocks.push(label);
    }

    const present = new Set(current);
    const total = state.knownLocks.length;
    const remaining = current.length;
    const savedCount = multi ? 0 : (state.app?.locks?.count ?? 0);
    const editorPlaceholder = /REPLACE_WITH_INVITE|REPLACE_ME/i.test(stripLocks(html));
    const savedPlaceholder = multi ? false : Boolean(state.app?.placeholders);
    const savedTemplate = multi ?
      (state.app?.templates || []).find((entry) => entry.id === template?.id) :
      null;
    const savedBlocked = Boolean(savedTemplate && !savedTemplate.ready);
    const anyBlocked = multi && (state.app?.templates || []).some((entry) => !entry.ready);
    const unsaved = remaining === 0 && savedCount > 0;
    const ready = remaining === 0 && savedCount === 0 && total > 0 && !savedBlocked;

    const banner = $('#lockBanner');
    banner.classList.toggle('hidden', total === 0 && savedCount === 0 && !savedBlocked);
    banner.classList.toggle('is-ready', ready);
    banner.classList.toggle('is-unsaved', unsaved || savedBlocked);

    $('#lockBadge').textContent = savedBlocked ?
      'Blocked' :
      (remaining > 0 ? 'Locked' : (unsaved ? 'Unsaved' : 'Ready'));
    $('#lockCount').textContent = savedBlocked ?
      `${template?.name || 'Template'} is not ready` :
      (remaining > 0 ?
        `${remaining} of ${total} locks remaining` :
        (unsaved ? 'Locks cleared — save to apply' : 'All locks cleared'));
    $('#lockMeta').textContent = savedBlocked ?
      'sending blocked' :
      (remaining > 0 ? 'sending disabled' : (unsaved ? 'save required' : (editorPlaceholder ? 'placeholder present' : 'ready')));

    $('#lockFoot').textContent = savedBlocked ?
      `Fix: ${savedTemplate.issues.join(', ')}.` :
      (remaining > 0 ?
        'Clearing a lock removes its block and saves the transmission.' :
        (unsaved ?
          'Save the transmission to re-enable sending.' :
          (editorPlaceholder ?
            'Replace REPLACE_WITH_INVITE before sending.' :
            (multi ? `Editing ${template?.name || 'template'}. All three slots must be ready.` : 'Sending is enabled.'))));

    $('#lockList').innerHTML = state.knownLocks.map((label) => {
      const done = !present.has(label);

      return `<li class="lock-item${done ? ' is-done' : ''}" data-lock="${esc(label)}">
        <button type="button" class="lock-check" data-lock="${esc(label)}" ${done ? 'disabled' : ''} aria-label="${done ? 'Completed' : 'Clear'}: ${esc(label)}">${done ? '✓' : '○'}</button>
        <span class="lock-label">${esc(label)}</span>
      </li>`;
    }).join('');

    const testButton = $('#testSendBtn');
    const locked = remaining > 0 || savedCount > 0 || editorPlaceholder ||
      savedPlaceholder || anyBlocked;

    testButton.disabled = locked;
    testButton.title = locked ? 'Clear all locks and save before sending.' : '';
  }

  async function completeLock(label) {
    const html = $('#messageHtml').value;
    const escaped = label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const pattern = new RegExp(
        `<lock\\b[^>]*data-lock="${escaped}"[^>]*>[\\s\\S]*?<\\/lock\\s*>`,
        'i',
    );
    const next = html.replace(pattern, '');

    if (next === html) {
      toast('Could not find that lock block; edit it by hand.', 'error');
      return;
    }

    $('#messageHtml').value = next;
    updateLockState();
    renderPreview();
    toast(`Lock cleared: ${label}`);
    await saveConfig(null, {quiet: true});
  }

  function trackingLabel() {
    const tracking = state.app?.tracking;
    if (!tracking || !tracking.enabled) return 'tracking off';
    return tracking.reachable ? `tracking · ${tracking.baseUrl}` : 'tracking unreachable';
  }

  async function sendTest() {
    const locks = countLocks($('#messageHtml').value) + countLocks($('#subject').value);
    if (locks > 0) {
      toast(`Template is locked (${locks}). Remove the <lock> blocks first.`, 'error');
      return;
    }

    const id = Number.parseInt($('#testNationId').value, 10);
    if (!Number.isInteger(id) || id <= 0) {
      toast('Enter a valid nation ID first.', 'error');
      return;
    }

    const button = $('#testSendBtn');
    button.disabled = true;
    button.textContent = 'Transmitting…';

    try {
      const result = await api('/api/sendMessage', {
        method: 'POST',
        body: {
          nationID: id,
          nationName: $('#testNationName').value || 'Test Nation',
          leaderName: $('#testLeaderName').value || 'Test Leader',
          templateId: state.editorMode === 'multi' ? activeTemplate()?.id : undefined,
        },
      });

      if (result.ok) {
        toast('Test transmission delivered.');
        await refresh();
        if (state.view === 'transmissions') renderSentLog();
      } else {
        toast(result.error || 'Test transmission failed.', 'error');
      }
    } catch (error) {
      toast(error.message, 'error');
    } finally {
      button.disabled = false;
      button.textContent = 'Transmit test';
    }
  }

  /* ── configuration ───────────────────────────────────────────────────── */

  function bindSettings() {
    $('#saveSettingsBtn').addEventListener('click', () => saveConfig($('#saveStateSettings')));

    $('#multiTemplateEnabled').addEventListener('change', () => {
      const enabled = $('#multiTemplateEnabled').checked;
      $('#multiState').textContent = enabled ?
        `Multi · ${$('#templateMode').value}` :
        'Single';
    });

    $('#templateMode').addEventListener('change', () => {
      if ($('#multiTemplateEnabled').checked) {
        $('#multiState').textContent = `Multi · ${$('#templateMode').value}`;
      }
    });

    $('#copyTrackingBtn').addEventListener('click', async () => {
      const value = $('#trackingUrl').textContent || '';
      try {
        await navigator.clipboard.writeText(value);
        toast('Tracking origin copied.');
      } catch {
        toast('Clipboard blocked by the browser.', 'error');
      }
    });

    $('#createCampaignBtn').addEventListener('click', createCampaign);
    $('#campaignName').addEventListener('keydown', (event) => {
      if (event.key === 'Enter') createCampaign();
    });
  }

  function applyConfigToForms() {
    const config = state.config;
    if (!config) return;

    const previousTemplate = state.activeTemplate;

    state.templates = (config.templates || []).map((template) => ({...template}));
    state.activeTemplate = Math.min(previousTemplate, Math.max(0, state.templates.length - 1));
    state.editorMode = config.multiTemplateEnabled ? 'multi' : 'single';

    $('#subject').value = config.messageSubject || '';
    $('#messageHtml').value = config.messageHTML || '';

    $('#multiTemplateEnabled').checked = Boolean(config.multiTemplateEnabled);
    $('#templateMode').value = config.templateMode || 'even';
    $('#multiState').textContent = config.multiTemplateEnabled ?
      `Multi · ${config.templateMode || 'even'}` :
      'Single';

    if (config.multiTemplateEnabled && state.templates.length) {
      const template = activeTemplate();
      $('#subject').value = template.subject || '';
      $('#messageHtml').value = template.html || '';
      $('#templateWeight').value = template.weight || 1;
      state.knownLocks = lockLabels(`${template.subject}\n${template.html}`);
    } else {
      state.knownLocks = lockLabels(`${config.messageHTML}\n${config.messageSubject}`);
    }

    state.knownLocksInitialized = true;
    updateSubjectCount();
    updateLockState();
    renderTemplateBar();

    $('#allianceName').value = config.allianceName || '';
    $('#allianceId').value = config.allianceId || '';
    $('#publicBaseUrl').value = config.publicBaseUrl || '';
    $('#analyticsEnabled').checked = Boolean(config.analyticsEnabled);
    $('#behindProxy').checked = Boolean(config.behindProxy);
    $('#apiKey').value = '';

    const keyInput = $('#apiKey');
    keyInput.placeholder = config.hasApiKey ?
      `Stored key ${config.apiKeyMasked} — paste to replace` :
      'Paste a Politics & War API key';

    $('#keyState').textContent = config.hasApiKey ? `Configured ${config.apiKeyMasked}` : 'Not configured';
    $('#keyState').className = `panel-meta ${config.hasApiKey ? '' : 'is-off'}`;

    setSelect('#sweepInterval', config.updatePeriodMilliseconds);
    setSelect('#queueTime', config.queueTime);

    $('#setupAllianceName').value = config.allianceName || 'Cerberus';
    $('#setupAllianceId').value = config.allianceId || '';
    $('#setupBaseUrl').value = config.publicBaseUrl || '';

    renderPreview();
    renderTracking();
  }

  function setSelect(selector, value) {
    const select = $(selector);
    const stringValue = String(value);
    if (!Array.from(select.options).some((option) => option.value === stringValue)) {
      const option = document.createElement('option');
      option.value = stringValue;
      option.textContent = `${Math.round(Number(value) / 60000)} minutes`;
      select.appendChild(option);
    }
    select.value = stringValue;
  }

  function collectConfig(extra = {}) {
    syncTemplateFromForm();
    const multi = $('#multiTemplateEnabled').checked;

    return {
      apiKey: $('#apiKey').value.trim(),
      allianceName: $('#allianceName').value.trim(),
      allianceId: $('#allianceId').value.trim(),
      publicBaseUrl: $('#publicBaseUrl').value.trim(),
      messageSubject: multi ? state.config.messageSubject : $('#subject').value,
      messageHTML: multi ? state.config.messageHTML : $('#messageHtml').value,
      templates: state.templates.map((template) => ({...template})),
      multiTemplateEnabled: multi,
      templateMode: $('#templateMode').value,
      analyticsEnabled: $('#analyticsEnabled').checked,
      behindProxy: $('#behindProxy').checked,
      updatePeriodMilliseconds: Number($('#sweepInterval').value),
      queueTime: Number($('#queueTime').value),
      ...extra,
    };
  }

  async function saveConfig(savedTarget, options = {}) {
    try {
      await api('/api/config', { method: 'POST', body: collectConfig() });
      state.config = await api('/api/config');
      applyConfigToForms();
      flashSaved(savedTarget);
      if (!options.quiet) toast('Configuration saved.');
      await refresh();
    } catch (error) {
      toast(error.message, 'error');
    }
  }

  function renderTracking() {
    const tracking = state.app?.tracking;
    if (!tracking) return;

    $('#trackingUrl').textContent = tracking.baseUrl;
    $('#trackingState').textContent = tracking.enabled ?
      'Active' :
      (state.config?.analyticsEnabled ?
        (state.config?.behindProxy ? 'Unreachable' : 'Proxy required') :
        'Off');
    $('#previewMeta').textContent = countLocks($('#messageHtml').value) > 0 ?
      'review notes · not sent' :
      trackingLabel();
  }

  /* ── taxes ───────────────────────────────────────────────────────────── */

  const fmtMoney = (value) => `$${fmtNumber(Math.round(Number(value) || 0))}`;

  const fmtQty = (value) => {
    const number = Number(value) || 0;
    return number.toLocaleString('en-US', {
      maximumFractionDigits: Number.isInteger(number) ? 0 : 2,
    });
  };

  const compactNumber = (value) => {
    const number = Number(value) || 0;
    if (Math.abs(number) >= 1e9) return `${(number / 1e9).toFixed(1)}B`;
    if (Math.abs(number) >= 1e6) return `${(number / 1e6).toFixed(1)}M`;
    if (Math.abs(number) >= 1e3) return `${(number / 1e3).toFixed(0)}K`;
    return `${Math.round(number)}`;
  };

  const taxDayLabel = (date) => new Date(`${date}T12:00:00`).toLocaleDateString([], {
    month: 'short', day: 'numeric',
  });

  function bindTaxes() {
    $('#taxRefreshBtn').addEventListener('click', () => loadTaxes(true));

    $('#taxRange').addEventListener('change', () => {
      state.tax.range = $('#taxRange').value;
      loadTaxes();
    });

    $('#taxKind').addEventListener('change', () => {
      state.tax.kind = $('#taxKind').value;
      loadTaxes();
    });

    $('#taxChartType').addEventListener('change', () => {
      state.tax.chart = $('#taxChartType').value;
      renderTaxChart();
    });

    $('#taxMemberTable').addEventListener('change', (event) => {
      const input = event.target.closest('[data-tax-member]');
      if (!input) return;

      if (input.checked) state.tax.selected.add(input.dataset.taxMember);
      else state.tax.selected.delete(input.dataset.taxMember);

      $('#taxMemberMeta').textContent =
        `${state.tax.selected.size} / ${state.tax.data?.byMember.length || 0} selected`;
      renderTaxChart();
    });
  }

  async function loadTaxes(force = false) {
    if (state.tax.loading) return;

    state.tax.loading = true;
    const button = $('#taxRefreshBtn');
    button.disabled = true;
    button.textContent = 'Loading…';

    try {
      const query = `?range=${encodeURIComponent(state.tax.range)}` +
        `&kind=${encodeURIComponent(state.tax.kind)}` +
        (force ? '&refresh=1' : '');
      const data = await api(`/api/taxes${query}`);
      state.tax.data = data;

      const valid = new Set((data.byMember || []).map((member) => String(member.id)));
      state.tax.selected = new Set(
          [...state.tax.selected].filter((id) => valid.has(id)),
      );
      if (state.tax.selected.size === 0) {
        for (const id of valid) state.tax.selected.add(id);
      }

      $('#taxError').classList.add('hidden');
      $('#taxError').textContent = '';
      renderTaxes();
    } catch (error) {
      $('#taxError').classList.remove('hidden');
      $('#taxError').textContent = error.message;
      toast(error.message, 'error');
    } finally {
      state.tax.loading = false;
      button.disabled = false;
      button.textContent = 'Refresh from API';
    }
  }

  function renderTaxes() {
    const data = state.tax.data;
    if (!data) return;

    const rangeLabel = data.range === '24h' ? 'today' :
      (data.range === '7d' ? 'last 7 days' : 'last 30 days');

    $('#taxCash').textContent = fmtMoney(data.summary.cash);
    $('#taxCashSub').textContent = `${data.summary.count} bank record(s) · ${rangeLabel}.`;
    $('#taxRecords').textContent = fmtNumber(data.summary.count);
    $('#taxRecordsSub').textContent = data.kind === 'all' ?
      'Taxes, deposits, and other bank records.' :
      `${data.kind} records only.`;
    $('#taxMembers').textContent = fmtNumber(data.summary.members);
    $('#taxKinds').textContent = `${fmtNumber(data.summary.taxes)} / ${fmtNumber(data.summary.deposits)}`;
    $('#taxKindsSub').textContent = `${fmtNumber(data.summary.other)} other · tax-id or note classified.`;
    $('#taxWindow').textContent = `Cerberus (${data.allianceId || '—'}) · ${rangeLabel}`;
    $('#taxMeta').textContent = data.stale ?
      'Stale cache' :
      `Updated ${fmtTime(data.fetchedAt)}`;

    if (data.error) {
      $('#taxError').classList.remove('hidden');
      $('#taxError').textContent = data.error;
    }

    renderTaxMembers();
    renderTaxChart();
    renderTaxResources();
    renderTaxRecords();
  }

  function renderTaxMembers() {
    const data = state.tax.data;
    const members = data?.byMember || [];
    $('#taxMemberMeta').textContent =
      `${state.tax.selected.size} / ${members.length} selected`;

    if (members.length === 0) {
      $('#taxMemberTable').innerHTML = emptyState(
          'No members in range',
          'Incoming bank records from alliance members appear here.',
      );
      return;
    }

    const rows = members.map((member) => `
      <tr>
        <td><input type="checkbox" data-tax-member="${esc(member.id)}"
          ${state.tax.selected.has(String(member.id)) ? 'checked' : ''}
          aria-label="Include ${esc(member.name)} in chart"></td>
        <td class="strong">${nationLink(member.name, member.id)}
          <div class="mono dim">${esc(member.leader || '—')}</div></td>
        <td class="num mono">${fmtMoney(member.cash)}</td>
        <td class="num mono">${fmtNumber(member.count)}</td>
      </tr>`).join('');

    $('#taxMemberTable').innerHTML = `
      <div class="table-wrap">
        <table>
          <thead><tr><th></th><th>Member</th><th class="num">Cash</th><th class="num">Records</th></tr></thead>
          <tbody>${rows}</tbody>
        </table>
      </div>`;
  }

  function renderTaxChart() {
    const data = state.tax.data;
    const host = $('#taxChart');
    const legend = $('#taxLegend');
    if (!data) return;

    const records = (data.records || [])
        .filter((record) => state.tax.selected.has(String(record.senderId)));

    const mode = state.tax.chart;
    $('#taxChartTitle').textContent = mode === 'cash' ? 'Cash flow' : 'Resources';
    $('#taxChartMeta').textContent = `${records.length} record(s) · selected members`;

    if (records.length === 0) {
      host.innerHTML = emptyState(
          'Nothing to chart',
          'Select at least one member with records in this range.',
      );
      legend.innerHTML = '';
      return;
    }

    const days = new Map();

    for (const record of records) {
      const date = record.date.slice(0, 10);
      const day = days.get(date) ?? {
        date,
        cash: 0,
        resources: Object.fromEntries(TAX_RESOURCES.map((resource) => [resource, 0])),
      };

      day.cash += record.resources.money;
      for (const resource of TAX_RESOURCES) {
        day.resources[resource] += record.resources[resource];
      }
      days.set(date, day);
    }

    const ordered = [...days.values()].sort((a, b) => a.date.localeCompare(b.date));
    let series = [];

    if (mode === 'cash') {
      series = [{
        label: 'Cash',
        color: TAX_COLORS[0],
        values: ordered.map((day) => day.cash),
      }];
    } else {
      const totals = TAX_RESOURCES
          .filter((resource) => resource !== 'money')
          .map((resource) => ({
            resource,
            total: ordered.reduce((sum, day) => sum + day.resources[resource], 0),
          }))
          .filter((entry) => entry.total > 0)
          .sort((a, b) => b.total - a.total)
          .slice(0, 6);

      series = totals.map((entry, index) => ({
        label: TAX_LABELS[entry.resource],
        color: TAX_COLORS[(index + 1) % TAX_COLORS.length],
        values: ordered.map((day) => day.resources[entry.resource]),
      }));
    }

    if (series.length === 0) {
      host.innerHTML = emptyState('No resource activity', 'No tax or deposit resources in this range.');
      legend.innerHTML = '';
      return;
    }

    const width = 820;
    const height = 300;
    const pad = {left: 62, right: 18, top: 18, bottom: 36};
    const plotWidth = width - pad.left - pad.right;
    const plotHeight = height - pad.top - pad.bottom;
    const max = Math.max(1, ...series.flatMap((entry) => entry.values));
    const x = (index) => ordered.length === 1 ?
      pad.left + plotWidth / 2 :
      pad.left + (index / (ordered.length - 1)) * plotWidth;
    const y = (value) => pad.top + plotHeight - (value / max) * plotHeight;

    let svg = `<svg viewBox="0 0 ${width} ${height}" role="img" aria-label="${esc(mode)} chart">`;

    for (let step = 0; step <= 4; step += 1) {
      const value = (max / 4) * step;
      const lineY = y(value);
      svg += `<line x1="${pad.left}" y1="${lineY}" x2="${width - pad.right}" y2="${lineY}" class="tax-grid"/>`;
      svg += `<text x="${pad.left - 8}" y="${lineY + 3}" text-anchor="end" class="tax-axis">` +
        `${esc(mode === 'cash' ? `$${compactNumber(value)}` : compactNumber(value))}</text>`;
    }

    const labelStep = Math.max(1, Math.ceil(ordered.length / 8));
    ordered.forEach((day, index) => {
      if (index % labelStep !== 0 && index !== ordered.length - 1) return;
      svg += `<text x="${x(index)}" y="${height - 12}" text-anchor="middle" class="tax-axis">` +
        `${esc(taxDayLabel(day.date))}</text>`;
    });

    if (mode === 'cash') {
      const points = series[0].values.map((value, index) => `${x(index)},${y(value)}`).join(' ');
      svg += `<polygon points="${pad.left},${pad.top + plotHeight} ${points} ` +
        `${x(ordered.length - 1)},${pad.top + plotHeight}" fill="rgba(255,107,26,.12)"/>`;
      svg += `<polyline points="${points}" fill="none" stroke="${series[0].color}" stroke-width="2.5"/>`;
    } else {
      for (const entry of series) {
        const points = entry.values.map((value, index) => `${x(index)},${y(value)}`).join(' ');
        svg += `<polyline points="${points}" fill="none" stroke="${entry.color}" stroke-width="2"/>`;
      }
    }

    series.forEach((entry) => {
      entry.values.forEach((value, index) => {
        if (value === 0) return;
        const label = mode === 'cash' ? fmtMoney(value) : `${fmtQty(value)} ${entry.label}`;
        svg += `<circle cx="${x(index)}" cy="${y(value)}" r="2.5" fill="${entry.color}">` +
          `<title>${esc(taxDayLabel(ordered[index].date))}: ${esc(label)}</title></circle>`;
      });
    });

    svg += '</svg>';
    host.innerHTML = svg;

    legend.innerHTML = series.map((entry) =>
      `<span><i style="background:${entry.color}"></i>${esc(entry.label)}</span>`).join('');
  }

  function renderTaxResources() {
    const data = state.tax.data;
    const resources = data?.summary.resources || {};
    const rows = TAX_RESOURCES.filter((resource) => resource !== 'money')
        .map((resource) => `
          <tr>
            <td>${esc(TAX_LABELS[resource])}</td>
            <td class="num mono">${fmtQty(resources[resource])}</td>
          </tr>`).join('');

    $('#taxResourceTable').innerHTML = `
      <div class="table-wrap">
        <table>
          <thead><tr><th>Resource</th><th class="num">Collected</th></tr></thead>
          <tbody>${rows}</tbody>
        </table>
      </div>`;
  }

  function renderTaxRecords() {
    const data = state.tax.data;
    const records = (data?.records || []).slice(0, 120);
    $('#taxRecordMeta').textContent = `${data?.summary.count || 0} record(s)`;

    if (records.length === 0) {
      $('#taxRecordTable').innerHTML = emptyState(
          'No bank records',
          'Nothing was collected from members in this range.',
      );
      return;
    }

    const rows = records.map((record) => {
      const kindClass = record.kind === 'tax' ? 'is-ok' : 'is-dim';
      const resourceText = TAX_RESOURCES
          .filter((resource) => resource !== 'money' && record.resources[resource] > 0)
          .map((resource) => `${fmtQty(record.resources[resource])} ${TAX_LABELS[resource]}`)
          .join(' · ') || '—';

      return `
        <tr>
          <td class="mono dim">${fmtDay(record.timestamp)} ${fmtTime(record.timestamp)}</td>
          <td class="strong">${nationLink(record.senderName, record.senderId)}</td>
          <td><span class="chip ${kindClass}">${esc(record.kind)}</span></td>
          <td class="num mono">${record.resources.money > 0 ? fmtMoney(record.resources.money) : '—'}</td>
          <td class="dim" title="${esc(record.note)}">${esc(resourceText)}</td>
          <td class="mono dim">${esc(record.note || '—')}</td>
        </tr>`;
    }).join('');

    $('#taxRecordTable').innerHTML = `
      <div class="table-wrap">
        <table>
          <thead><tr><th>When</th><th>Member</th><th>Kind</th><th class="num">Cash</th><th>Resources</th><th>Note</th></tr></thead>
          <tbody>${rows}</tbody>
        </table>
      </div>`;
  }

  /* ── telemetry ───────────────────────────────────────────────────────── */

  async function loadCampaigns() {
    state.campaigns = await api('/api/campaigns');
    renderCampaigns();
  }

  function renderCampaigns() {
    const campaigns = state.campaigns || [];
    const totals = campaigns.reduce((sum, campaign) => sum + (campaign.reads || 0), 0);
    $('#trackingMeta').textContent = `${campaigns.length} campaign(s) · ${totals} reads`;

    const body = campaigns.length ?
      campaigns.map((campaign) => `
        <tr>
          <td class="strong">${esc(campaign.name)}</td>
          <td class="mono dim">${fmtDay(campaign.createdTime)}</td>
          <td class="num">${fmtNumber(campaign.sentCount)}</td>
          <td class="num">${fmtNumber(campaign.opens ?? campaign.messagePixel?.readCount)}</td>
          <td class="num">${fmtNumber(campaign.linkReads)}</td>
          <td class="num">${campaign.openRate ?? 0}%</td>
          <td class="num">${campaign.clickRate ?? 0}%</td>
        </tr>`).join('') :
      `<tr><td colspan="7">${emptyState('No campaigns yet', 'Create one, then enable telemetry in settings to track opens and clicks.')}</td></tr>`;

    $('#campaignTable').innerHTML = `
      <div class="table-wrap">
        <table>
          <thead><tr><th>Campaign</th><th>Created</th><th class="num">Sent</th><th class="num">Opens</th><th class="num">Clicks</th><th class="num">Open rate</th><th class="num">Click rate</th></tr></thead>
          <tbody>${body}</tbody>
        </table>
      </div>`;

    const byTemplate = new Map();

    for (const campaign of campaigns) {
      for (const template of campaign.templates || []) {
        const entry = byTemplate.get(template.id) ?? {
          id: template.id,
          name: template.name,
          sent: 0,
          opens: 0,
          clicks: 0,
        };

        entry.sent += template.sent || 0;
        entry.opens += template.opens || 0;
        entry.clicks += template.clicks || 0;
        byTemplate.set(template.id, entry);
      }
    }

    const templateRows = [...byTemplate.values()].sort((a, b) => a.id.localeCompare(b.id));
    $('#templateStatsMeta').textContent = `${templateRows.length} slot(s) with activity`;

    const templateBody = templateRows.length ?
      templateRows.map((template) => `
        <tr>
          <td class="strong">${esc(template.name)} <span class="mono dim">${esc(template.id.toUpperCase())}</span></td>
          <td class="num">${fmtNumber(template.sent)}</td>
          <td class="num">${fmtNumber(template.opens)}</td>
          <td class="num">${fmtNumber(template.clicks)}</td>
          <td class="num">${template.sent > 0 ? Math.round((template.opens / template.sent) * 100) : 0}%</td>
        </tr>`).join('') :
      `<tr><td colspan="5">${emptyState('No template activity yet', 'Per-template opens appear once multi-template sends carry tracking.')}</td></tr>`;

    $('#templateTable').innerHTML = `
      <div class="table-wrap">
        <table>
          <thead><tr><th>Template</th><th class="num">Sent</th><th class="num">Opens</th><th class="num">Clicks</th><th class="num">Open rate</th></tr></thead>
          <tbody>${templateBody}</tbody>
        </table>
      </div>`;
  }

  async function createCampaign() {
    const name = $('#campaignName').value.trim();
    if (!name) {
      toast('Name the campaign first.', 'error');
      return;
    }

    const button = $('#createCampaignBtn');
    button.disabled = true;

    try {
      await api('/api/campaigns', { method: 'POST', body: { name } });
      $('#campaignName').value = '';
      toast(`Campaign "${name}" created.`);
      await loadCampaigns();
    } catch (error) {
      toast(error.message, 'error');
    } finally {
      button.disabled = false;
    }
  }

  /* ── setup overlay ───────────────────────────────────────────────────── */

  function bindSetup() {
    $('#setupLaterBtn').addEventListener('click', closeSetup);
    $('#setupForm').addEventListener('submit', async (event) => {
      event.preventDefault();

      const button = $('#setupSubmitBtn');
      button.disabled = true;
      button.textContent = 'Initializing…';

      try {
        await api('/api/config', {
          method: 'POST',
          body: {
            apiKey: $('#setupApiKey').value.trim(),
            allianceName: $('#setupAllianceName').value.trim() || 'Cerberus',
            allianceId: $('#setupAllianceId').value.trim(),
            publicBaseUrl: $('#setupBaseUrl').value.trim(),
            messageSubject: state.config?.messageSubject,
            messageHTML: state.config?.messageHTML,
            analyticsEnabled: state.config?.analyticsEnabled || false,
            updatePeriodMilliseconds: state.config?.updatePeriodMilliseconds,
            queueTime: state.config?.queueTime,
          },
        });

        state.config = await api('/api/config');
        applyConfigToForms();
        closeSetup();
        toast('Relay initialized. Cerberus Network is listening.');
        await refresh();
      } catch (error) {
        toast(error.message, 'error');
      } finally {
        button.disabled = false;
        button.textContent = 'Initialize relay';
      }
    });
  }

  function openSetup() {
    const overlay = $('#setup');
    overlay.classList.remove('hidden');
    setTimeout(() => $('#setupApiKey').focus(), 50);
  }

  function closeSetup() {
    $('#setup').classList.add('hidden');
  }
})();
