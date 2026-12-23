importScripts('settings.js', 'history-core.js', 'history-store.js');

const api = chrome;
const contentScripts = ['src/settings.js', 'src/classifier.js', 'src/sites.js', 'src/content.js'];
const minilmModel = 'Xenova/paraphrase-multilingual-MiniLM-L12-v2';
const cacheLimit = 2000;
const cache = new Map();
let settingsPromise = null;
let offscreenCreation = null;
let cachedSemanticKey = null;

function getSettings() {
  if (!settingsPromise) settingsPromise = CalmFeedSettings.load(api);
  return settingsPromise;
}

async function hasOffscreenDocument() {
  const contexts = await api.runtime.getContexts({ contextTypes: ['OFFSCREEN_DOCUMENT'] });
  return contexts.length > 0;
}

async function ensureOffscreenDocument() {
  if (await hasOffscreenDocument()) return;
  if (!offscreenCreation) {
    offscreenCreation = api.offscreen.createDocument({
      url: 'offscreen/offscreen.html',
      reasons: ['WORKERS'],
      justification: 'Run the on-device text classifier without a visible page',
    }).catch(async (error) => {
      if (!await hasOffscreenDocument()) throw error;
    }).finally(() => {
      offscreenCreation = null;
    });
  }
  await offscreenCreation;
}

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitForOffscreenReady() {
  const deadline = Date.now() + 5000;
  let lastError = null;
  while (Date.now() < deadline) {
    try {
      const response = await api.runtime.sendMessage({ type: 'offscreenMlStatus' });
      if (response && typeof response === 'object') return;
    } catch (error) {
      lastError = error;
    }
    await wait(50);
  }
  throw lastError || new Error('On-device MiniLM did not become ready');
}

async function classifyWithMiniLM(texts, settings) {
  await ensureOffscreenDocument();
  await waitForOffscreenReady();
  const response = await api.runtime.sendMessage({
    type: 'offscreenMlClassify',
    texts,
    options: {
      sensitivity: settings.sensitivity,
      enabledCategories: CalmFeedSettings.enabledCategories(settings),
      customCategories: settings.customCategories,
    },
  });
  if (!response || !Array.isArray(response.results)) throw new Error((response && response.error) || 'Invalid MiniLM response');
  return response.results;
}

// On-device MiniLM handles posts that do not match the keyword rules.
async function classifySemantic(texts, settings) {
  if (settings.mlEnabled) {
    try {
      return { results: await classifyWithMiniLM(texts, settings), layer: 'minilm' };
    } catch (error) {
      return { error: error.message || String(error) };
    }
  }
  return { error: 'No semantic classifier is available' };
}

// Returns one entry per text: { categories, score, layer } or null when unclassified.
async function classify(texts) {
  const settings = await getSettings();
  const semanticKey = CalmFeedSettings.semanticKey(settings);
  if (semanticKey !== cachedSemanticKey) {
    cache.clear();
    cachedSemanticKey = semanticKey;
  }
  if (!CalmFeedSettings.enabledCategories(settings).length) return { results: texts.map(() => null) };

  const results = texts.map((text) => cache.get(text) || null);
  const missing = [...new Set(texts.filter((text, index) => !results[index]))];
  if (!missing.length) return { results };

  const response = await classifySemantic(missing, settings);
  if (!response.results) return { results, error: response.error };

  missing.forEach((text, index) => {
    const result = Object.assign({ categories: [], score: 0 }, response.results[index], { layer: response.layer });
    cache.set(text, result);
    if (cache.size > cacheLimit) cache.delete(cache.keys().next().value);
  });
  return { results: texts.map((text) => cache.get(text) || null) };
}

async function health() {
  const settings = await getSettings();
  const ml = !settings.mlEnabled
    ? { status: 'disabled', model: minilmModel, error: null }
    : await hasOffscreenDocument().then((exists) => (exists
      ? api.runtime.sendMessage({ type: 'offscreenMlStatus' })
      : { status: 'not-loaded', model: minilmModel, error: null }));
  return { ml };
}

function notifyHistoryChanged() {
  api.runtime.sendMessage({ type: 'historyChanged' }).catch(() => {});
}

async function recordBlocked(message, sender) {
  const result = await CalmFeedHistoryStore.save(message, sender, await getSettings());
  if (result.saved) notifyHistoryChanged();
  return result;
}

async function markRevealed(message) {
  const result = await CalmFeedHistoryStore.markRevealed(message.key);
  if (result.updated) notifyHistoryChanged();
  return result;
}

const handlers = {
  classify: (message) => classify((Array.isArray(message.texts) ? message.texts : []).slice(0, 30).map(String)),
  health,
  recordBlocked,
  markRevealed,
};

api.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message) return false;
  if (message.type === 'stats' && sender.tab) {
    const text = message.count > 0 ? String(Math.min(message.count, 999)) : '';
    api.action.setBadgeText({ tabId: sender.tab.id, text }).catch(() => {});
    return false;
  }
  const handler = handlers[message.type];
  if (!handler) return false;
  handler(message, sender)
    .then(sendResponse)
    .catch((error) => sendResponse({ error: error.message || String(error) }));
  return true;
});

api.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local' || !changes.settings) return;
  settingsPromise = null;
});

// After an install or update, pages that are already open would otherwise keep the stale script.
api.runtime.onInstalled.addListener(async () => {
  const matches = api.runtime.getManifest().content_scripts[0].matches;
  const tabs = await api.tabs.query({ url: matches }).catch(() => []);
  await Promise.all(tabs.map(async (tab) => {
    try {
      await api.scripting.insertCSS({ target: { tabId: tab.id }, files: ['src/content.css'] });
      await api.scripting.executeScript({ target: { tabId: tab.id }, files: contentScripts });
    } catch {
      // The tab navigated away or cannot be scripted.
    }
  }));
});
