const metricContainer = document.getElementById('metrics');
const status = document.getElementById('status');
const search = document.getElementById('search');
let recentRecords = [];
let loading = false;
let loadAgain = false;
let refreshTimer = null;

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function renderMetrics(summary) {
  const metrics = [
    ['Unique posts', summary.totals.records],
    ['Filtered sightings', summary.totals.sightings],
    ['Revealed by you', summary.totals.revealed],
  ];
  metricContainer.replaceChildren(...metrics.map(([label, count]) => {
    const card = element('article', 'metric-card');
    card.append(element('p', 'metric-label', label), element('p', 'metric-value', Number(count).toLocaleString()));
    return card;
  }));
}

function renderBars(containerId, entries) {
  const container = document.getElementById(containerId);
  if (!entries.length) {
    container.replaceChildren(element('p', 'empty-chart', 'No filtered posts yet.'));
    return;
  }
  const maximum = Math.max(...entries.map((entry) => entry.count), 1);
  container.replaceChildren(...entries.map((entry) => {
    const row = element('div', 'bar-row');
    const label = element('span', 'bar-label', entry.label);
    const track = element('div', 'bar-track');
    const fill = element('div', 'bar-fill');
    fill.style.width = `${Math.max(3, (entry.count / maximum) * 100)}%`;
    track.append(fill);
    row.append(label, track, element('span', 'bar-count', entry.count.toLocaleString()));
    return row;
  }));
}

function renderDays(entries) {
  const container = document.getElementById('dailyChart');
  const days = entries.slice(-30);
  if (!days.length) {
    container.replaceChildren(element('p', 'empty-chart', 'No daily data yet.'));
    return;
  }
  const maximum = Math.max(...days.map((entry) => entry.count), 1);
  container.replaceChildren(...days.map((entry) => {
    const column = element('div', 'daily-column');
    const bar = element('div', 'daily-bar');
    bar.style.height = `${Math.max(2, (entry.count / maximum) * 100)}%`;
    bar.title = `${entry.day}: ${entry.count} unique post(s)`;
    column.append(bar, element('span', 'daily-date', entry.day.slice(5)));
    return column;
  }));
}

function renderTerms(entries) {
  const container = document.getElementById('topTerms');
  if (!entries.length) {
    container.replaceChildren(element('p', 'empty-chart', 'Terms will appear as posts are filtered.'));
    return;
  }
  container.replaceChildren(...entries.slice(0, 16).map((entry) => {
    const chip = element('span', 'term-chip');
    chip.append(document.createTextNode(entry.term), element('span', '', entry.count));
    return chip;
  }));
}

function safeLink(permalink) {
  try {
    const url = new URL(permalink);
    return ['http:', 'https:'].includes(url.protocol) ? url.href : '';
  } catch {
    return '';
  }
}

function renderRecords(query = '') {
  const body = document.getElementById('records');
  const normalizedQuery = query.trim().toLowerCase();
  const matching = recentRecords.filter((record) => [
    record.text, record.site, ...(record.categories || []), record.layer,
  ].join(' ').toLowerCase().includes(normalizedQuery));
  document.getElementById('recordCount').textContent = `Showing ${matching.length.toLocaleString()} of ${recentRecords.length.toLocaleString()} most recent records.`;
  if (!matching.length) {
    const row = element('tr');
    const cell = element('td', 'muted', recentRecords.length ? 'No recent records match your search.' : 'No filtered posts have been saved yet.');
    cell.colSpan = 6;
    row.append(cell);
    body.replaceChildren(row);
    return;
  }

  body.replaceChildren(...matching.map((record) => {
    const row = element('tr');
    const seenAt = record.lastSeen ? new Date(record.lastSeen).toLocaleString() : '—';
    row.append(element('td', '', seenAt), element('td', '', record.site || '—'));
    const categories = element('td');
    for (const category of record.categories || []) categories.append(element('span', 'category-pill', category));
    row.append(categories, element('td', '', record.layer || '—'));
    const postCell = element('td');
    const href = safeLink(record.permalink);
    const post = element(href ? 'a' : 'span', 'record-text' + (href ? ' record-link' : ''), record.text || '');
    post.title = record.text || '';
    if (href) {
      post.href = href;
      post.target = '_blank';
      post.rel = 'noopener noreferrer';
    }
    postCell.append(post);
    row.append(postCell, element('td', '', record.revealed ? 'Yes' : 'No'));
    return row;
  }));
}

async function load() {
  if (loading) {
    loadAgain = true;
    return;
  }
  loading = true;
  status.textContent = 'Loading your local history…';
  try {
    const records = await CalmFeedHistoryStore.all();
    const summary = CalmFeedHistory.summarize(records);
    const recent = CalmFeedHistoryStore.sortAndPage(records, { limit: 250 });
    recentRecords = recent.records || [];
    renderMetrics(summary);
    renderBars('categoryChart', summary.byCategory || []);
    renderBars('siteChart', summary.bySite || []);
    renderBars('layerChart', summary.byLayer || []);
    renderDays(summary.byDay || []);
    renderTerms(summary.topTerms || []);
    renderRecords(search.value);
    status.textContent = `${Number(recent.total || 0).toLocaleString()} unique post(s) stored locally.`;
  } catch (error) {
    status.textContent = `Could not load history: ${error.message || String(error)}`;
  } finally {
    loading = false;
    if (loadAgain) {
      loadAgain = false;
      load();
    }
  }
}

function scheduleLoad() {
  clearTimeout(refreshTimer);
  refreshTimer = setTimeout(() => {
    refreshTimer = null;
    load();
  }, 150);
}

async function exportRecords() {
  const format = document.getElementById('exportFormat').value;
  const response = await CalmFeedHistoryStore.export(format);
  const blob = new Blob([response.data], { type: format === 'csv' ? 'text/csv;charset=utf-8' : 'application/x-ndjson;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = element('a');
  link.href = url;
  link.download = `calm-feed-history-${new Date().toISOString().slice(0, 10)}.${format === 'csv' ? 'csv' : 'jsonl'}`;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

search.addEventListener('input', () => renderRecords(search.value));
document.getElementById('refresh').addEventListener('click', () => load());
document.getElementById('export').addEventListener('click', () => {
  exportRecords().catch((error) => { status.textContent = `Could not export history: ${error.message || String(error)}`; });
});
document.getElementById('clear').addEventListener('click', async () => {
  if (!confirm('Delete all saved Calm Feed history? This cannot be undone.')) return;
  const button = document.getElementById('clear');
  button.disabled = true;
  try {
    await CalmFeedHistoryStore.clear();
    await load();
    status.textContent = 'History cleared.';
  } catch (error) {
    status.textContent = `Could not clear history: ${error.message || String(error)}`;
  } finally {
    button.disabled = false;
  }
});

const extensionApi = globalThis.browser || globalThis.chrome;
if (extensionApi && extensionApi.runtime && extensionApi.runtime.onMessage) {
  extensionApi.runtime.onMessage.addListener((message) => {
    if (message && message.type === 'historyChanged') scheduleLoad();
  });
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') scheduleLoad();
});

load();