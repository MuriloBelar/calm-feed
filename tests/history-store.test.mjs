import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';

const source = await readFile(new URL('../extension/src/history-store.js', import.meta.url), 'utf8');
const insightsSource = await readFile(new URL('../extension/insights/insights.js', import.meta.url), 'utf8');

function loadStore() {
  const context = vm.createContext({});
  vm.runInContext(source, context, { filename: 'history-store.js' });
  return context.CalmFeedHistoryStore;
}

test('history store exposes the operations needed by the worker and Insights page', () => {
  const store = loadStore();

  for (const method of ['save', 'markRevealed', 'all', 'clear', 'export', 'sortAndPage']) {
    assert.equal(typeof store[method], 'function', `${method} should be available`);
  }
});

test('history store sorts records newest-first and applies safe pagination', () => {
  const { sortAndPage } = loadStore();
  const records = [
    { key: 'older', lastSeen: '2026-01-01T00:00:00.000Z' },
    { key: 'newest', lastSeen: '2026-01-03T00:00:00.000Z' },
    { key: 'middle', lastSeen: '2026-01-02T00:00:00.000Z' },
  ];

  assert.deepEqual(Array.from(sortAndPage(records, { limit: 1, offset: 1 }).records, ({ key }) => key), ['middle']);
  assert.equal(sortAndPage(records, { limit: -1, offset: -1 }).records.length, 1);
  assert.deepEqual(Array.from(records, ({ key }) => key), ['older', 'newest', 'middle']);
});

test('Insights loads history without depending on a background message response', async () => {
  const elements = new Map();
  const createElement = () => ({
    style: {},
    value: '',
    children: [],
    listeners: {},
    append(...children) { this.children.push(...children); },
    addEventListener(type, listener) { this.listeners[type] = listener; },
    replaceChildren(...children) { this.children = children; },
  });
  const documentListeners = {};
  const document = {
    body: createElement(),
    visibilityState: 'visible',
    addEventListener(type, listener) { documentListeners[type] = listener; },
    getElementById(id) {
      if (!elements.has(id)) elements.set(id, createElement());
      return elements.get(id);
    },
    createElement,
  };
  let loadCount = 0;
  let historyChangedListener;
  const context = vm.createContext({
    document,
    chrome: { runtime: { onMessage: { addListener(listener) { historyChangedListener = listener; } } } },
    setTimeout(callback) { callback(); return 1; },
    clearTimeout() {},
    CalmFeedHistory: {
      summarize: () => ({
        totals: { records: 0, sightings: 0, revealed: 0 },
        byCategory: [], bySite: [], byLayer: [], byDay: [], topTerms: [],
      }),
    },
    CalmFeedHistoryStore: {
      all: async () => { loadCount += 1; return []; },
      sortAndPage: () => ({ records: [], total: 0 }),
    },
  });

  vm.runInContext(insightsSource, context, { filename: 'insights.js' });
  await new Promise((resolve) => setImmediate(resolve));

  assert.equal(document.getElementById('status').textContent, '0 unique post(s) stored locally.');
  assert.equal(loadCount, 1);
  document.getElementById('refresh').listeners.click();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(loadCount, 2);
  historyChangedListener({ type: 'historyChanged' });
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(loadCount, 3);
  assert.equal(typeof documentListeners.visibilitychange, 'function');
});