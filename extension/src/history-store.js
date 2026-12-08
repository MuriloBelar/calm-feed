(function (root, factory) {
  const historyStore = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = historyStore;
  root.CalmFeedHistoryStore = historyStore;
})(globalThis, function () {
  const historyLimit = 20_000;
  const historyDatabase = 'calm-feed';
  const historyObjectStore = 'blocked';
  let historyDatabasePromise;

  function openDatabase() {
    if (historyDatabasePromise) return historyDatabasePromise;
    historyDatabasePromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(historyDatabase, 1);
      request.onupgradeneeded = () => {
        const database = request.result;
        const store = database.objectStoreNames.contains(historyObjectStore)
          ? request.transaction.objectStore(historyObjectStore)
          : database.createObjectStore(historyObjectStore, { keyPath: 'key' });
        if (!store.indexNames.contains('firstSeen')) store.createIndex('firstSeen', 'firstSeen');
        if (!store.indexNames.contains('lastSeen')) store.createIndex('lastSeen', 'lastSeen');
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => {
        historyDatabasePromise = null;
        reject(request.error || new Error('Unable to open local history'));
      };
    });
    return historyDatabasePromise;
  }

  function transactionCompletion(transaction) {
    return new Promise((resolve, reject) => {
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error || new Error('History transaction failed'));
      transaction.onabort = () => reject(transaction.error || new Error('History transaction was aborted'));
    });
  }

  async function save(message, sender = {}, settings = {}) {
    if (settings.historyEnabled === false) return { saved: false, reason: 'disabled' };
    const text = String(message.text || '').trim().slice(0, 3000);
    if (!text) return { saved: false, reason: 'empty' };

    const record = CalmFeedHistory.makeRecord({
      site: message.site,
      pageUrl: message.pageUrl || (sender.tab && sender.tab.url) || sender.url || '',
      permalink: message.permalink,
      text,
      categories: message.categories,
      score: message.score,
      layer: message.layer,
      mode: message.mode,
    });
    const database = await openDatabase();
    const transaction = database.transaction(historyObjectStore, 'readwrite');
    const store = transaction.objectStore(historyObjectStore);
    const existingRequest = store.get(record.key);
    existingRequest.onsuccess = () => {
      const existing = existingRequest.result;
      store.put(existing ? CalmFeedHistory.mergeRecord(existing, record) : record);
      const countRequest = store.count();
      countRequest.onsuccess = () => {
        let excess = countRequest.result - historyLimit;
        if (excess <= 0) return;
        const cursorRequest = store.index('firstSeen').openCursor();
        cursorRequest.onsuccess = (event) => {
          const cursor = event.target.result;
          if (!cursor || excess <= 0) return;
          cursor.delete();
          excess -= 1;
          cursor.continue();
        };
      };
    };
    await transactionCompletion(transaction);
    return { saved: true, key: record.key };
  }

  async function markRevealed(key) {
    if (!key) return { updated: false };
    const database = await openDatabase();
    const transaction = database.transaction(historyObjectStore, 'readwrite');
    const store = transaction.objectStore(historyObjectStore);
    const request = store.get(String(key));
    let updated = false;
    request.onsuccess = () => {
      if (!request.result) return;
      store.put(Object.assign({}, request.result, { revealed: true, revealedAt: new Date().toISOString() }));
      updated = true;
    };
    await transactionCompletion(transaction);
    return { updated };
  }

  async function all() {
    const database = await openDatabase();
    const transaction = database.transaction(historyObjectStore, 'readonly');
    const completion = transactionCompletion(transaction);
    const request = transaction.objectStore(historyObjectStore).getAll();
    const recordsPromise = new Promise((resolve, reject) => {
      request.onsuccess = () => resolve(request.result || []);
      request.onerror = () => reject(request.error || new Error('Unable to read local history'));
    });
    const [records] = await Promise.all([recordsPromise, completion]);
    return records;
  }

  function sortAndPage(records, { limit = 250, offset = 0 } = {}) {
    const sorted = [...records].sort((left, right) => String(right.lastSeen).localeCompare(String(left.lastSeen)));
    const safeOffset = Math.max(0, Math.floor(Number(offset) || 0));
    const safeLimit = Math.min(historyLimit, Math.max(1, Math.floor(Number(limit) || 250)));
    return { records: sorted.slice(safeOffset, safeOffset + safeLimit), total: sorted.length };
  }

  async function clear() {
    const database = await openDatabase();
    const transaction = database.transaction(historyObjectStore, 'readwrite');
    transaction.objectStore(historyObjectStore).clear();
    await transactionCompletion(transaction);
    return { cleared: true };
  }

  async function exportRecords(format) {
    const records = sortAndPage(await all(), { limit: historyLimit }).records;
    const data = format === 'csv'
      ? CalmFeedHistory.toCSV(records)
      : CalmFeedHistory.toJSONL(records);
    return { data, count: records.length };
  }

  return { save, markRevealed, all, clear, export: exportRecords, sortAndPage };
});