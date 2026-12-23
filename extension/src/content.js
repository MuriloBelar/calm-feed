(() => {
  // Re-injection after an extension update replaces the previous instance.
  if (globalThis.__calmFeedContent) globalThis.__calmFeedContent.stop();

  const api = chrome;
  const site = CalmFeedSites.detect(location.hostname);
  if (!site) return;

  const minimumTextLength = 12;
  const batchSize = 10;
  let settings = CalmFeedSettings.normalize();
  let seenText = new WeakMap();
  let revealed = new WeakSet();
  let semanticFailures = new WeakMap();
  const historyKeys = new WeakMap();
  const flagged = new Set();
  let scanTimer = null;
  let retryTimer = null;
  let lastReportedCount = -1;
  let observer = null;
  let stopped = false;

  function alive() {
    if (stopped) return false;
    try {
      if (api.runtime.id) return true;
    } catch {
      // The extension was reloaded; this context is orphaned.
    }
    stop();
    return false;
  }

  function send(message) {
    if (!alive()) return Promise.resolve(null);
    return api.runtime.sendMessage(message).catch(() => {
      alive();
      return null;
    });
  }

  function stop() {
    if (stopped) return;
    stopped = true;
    if (observer) observer.disconnect();
    clearTimeout(scanTimer);
    clearTimeout(retryTimer);
    document.removeEventListener('click', handleClick, true);
    try {
      api.runtime.onMessage.removeListener(handleMessage);
      api.storage.onChanged.removeListener(handleStorageChange);
    } catch {
      // The extension context may already be invalidated.
    }
    if (globalThis.__calmFeedContent === instance) delete globalThis.__calmFeedContent;
  }

  const instance = { stop };
  globalThis.__calmFeedContent = instance;

  function clear(element) {
    if (!flagged.delete(element)) return;
    element.classList.remove('calm-feed-hidden', 'calm-feed-blurred');
    if (element.dataset.calmFeedTitle) element.setAttribute('title', element.dataset.calmFeedTitle);
    else if (element.dataset.calmFeedTitle !== undefined) element.removeAttribute('title');
    delete element.dataset.calmFeed;
    delete element.dataset.calmFeedTitle;
  }

  function apply(element, text, result, layer) {
    const categories = result.categories.filter((category) => settings.categories[category]);
    if (!categories.length || revealed.has(element) || flagged.has(element)) return;

    flagged.add(element);
    element.dataset.calmFeed = categories.join(' ');
    if (settings.mode === 'blur') {
      element.dataset.calmFeedTitle = element.getAttribute('title') || '';
      const excerpt = text.replace(/\s+/g, ' ').trim();
      const title = excerpt.length > 140 ? `${excerpt.slice(0, 137)}…` : excerpt;
      element.setAttribute('title', `Calm Feed (${categories.join(', ')}): ${title} — click to reveal`);
      element.classList.add('calm-feed-blurred');
    } else {
      element.classList.add('calm-feed-hidden');
    }

    // Re-applying after a settings change is not a new sighting.
    const recorded = historyKeys.get(element);
    if (settings.historyEnabled && (!recorded || recorded.text !== text)) {
      historyKeys.set(element, { text, key: send({
        type: 'recordBlocked',
        site: site.id,
        pageUrl: location.href,
        permalink: CalmFeedSites.permalink(site, element),
        text,
        categories,
        score: result.score,
        layer,
        mode: settings.mode,
      }).then((response) => response && response.key) });
    }
  }

  function reveal(element) {
    revealed.add(element);
    clear(element);
    const recorded = historyKeys.get(element);
    if (recorded) recorded.key.then((key) => key && send({ type: 'markRevealed', key }));
  }

  function reportCount() {
    if (flagged.size === lastReportedCount) return;
    lastReportedCount = flagged.size;
    send({ type: 'stats', count: flagged.size });
  }

  function retrySemantic(items) {
    let delay = 0;
    for (const { element, text } of items) {
      if (!element.isConnected) continue;
      const previous = semanticFailures.get(element);
      const attempts = previous && previous.text === text ? previous.attempts : 0;
      if (attempts >= 3) continue;
      semanticFailures.set(element, { text, attempts: attempts + 1 });
      seenText.delete(element);
      delay = Math.max(delay, 1500 * (attempts + 1));
    }
    if (!delay) return;
    if (retryTimer) clearTimeout(retryTimer);
    retryTimer = setTimeout(() => {
      retryTimer = null;
      scan();
    }, delay);
  }

  async function classifySemantic(items) {
    for (let index = 0; index < items.length; index += batchSize) {
      const batch = items.slice(index, index + batchSize);
      const response = await send({ type: 'classify', texts: batch.map((item) => item.text) });
      if (!alive()) return;
      const results = response && Array.isArray(response.results) ? response.results : [];
      const failed = [];

      batch.forEach(({ element, text }, resultIndex) => {
        // Skip results for posts whose text changed while the request was in flight.
        if (!settings.enabled || seenText.get(element) !== text) return;
        const result = results[resultIndex];
        if (result) {
          semanticFailures.delete(element);
          apply(element, text, result, result.layer);
        } else {
          failed.push({ element, text });
        }
      });
      if (failed.length) retrySemantic(failed);
      reportCount();
    }
  }

  function scan() {
    if (!alive()) return;
    for (const element of flagged) {
      if (!element.isConnected) flagged.delete(element);
    }
    if (!settings.enabled || !settings.sites[site.id]) {
      reportCount();
      return;
    }

    const semantic = settings.mlEnabled;
    const pending = [];
    const candidates = document.querySelectorAll(site.postSelector);
    const candidateSet = site.outermostOnly ? new Set(candidates) : null;
    for (const element of candidates) {
      if (candidateSet && CalmFeedSites.isNestedPost(site, element, candidateSet)) continue;
      const text = CalmFeedSites.extractText(site, element);
      const previous = seenText.get(element);
      if (previous === text) continue;
      if (previous !== undefined) {
        // The site reused this element for a different post.
        clear(element);
        revealed.delete(element);
        semanticFailures.delete(element);
      }
      seenText.set(element, text);
      if (text.length < minimumTextLength) continue;

      const result = CalmFeedClassifier.classify(text, settings);
      if (result.allowed) continue;
      if (result.categories.some((category) => settings.categories[category])) {
        apply(element, text, result, 'keywords');
      } else if (semantic) {
        pending.push({ element, text });
      }
    }

    if (pending.length) classifySemantic(pending);
    reportCount();
  }

  function scheduleScan() {
    if (scanTimer || !alive()) return;
    scanTimer = setTimeout(() => {
      scanTimer = null;
      scan();
    }, 200);
  }

  function handleClick(event) {
    if (!alive()) return;
    const element = event.composedPath().find((node) => node.classList && node.classList.contains('calm-feed-blurred'));
    if (!element) return;
    event.preventDefault();
    event.stopPropagation();
    reveal(element);
    reportCount();
  }

  function handleMessage(message, sender, sendResponse) {
    if (!alive() || !message) return false;
    if (message.type === 'revealAll') [...flagged].forEach(reveal);
    if (message.type === 'getPageStats' || message.type === 'revealAll') {
      reportCount();
      sendResponse({ count: flagged.size, site: site.id });
    }
    return false;
  }

  function filterSettingsKey(value) {
    const { historyEnabled, ...filterSettings } = value;
    return JSON.stringify(filterSettings);
  }

  function handleStorageChange(changes, area) {
    if (area !== 'local' || !changes.settings || !alive()) return;
    const nextSettings = CalmFeedSettings.normalize(changes.settings.newValue);
    const filterChanged = filterSettingsKey(nextSettings) !== filterSettingsKey(settings);
    settings = nextSettings;
    if (!filterChanged) return;
    [...flagged].forEach(clear);
    clearTimeout(retryTimer);
    retryTimer = null;
    seenText = new WeakMap();
    revealed = new WeakSet();
    semanticFailures = new WeakMap();
    scan();
  }

  document.addEventListener('click', handleClick, true);
  api.runtime.onMessage.addListener(handleMessage);
  api.storage.onChanged.addListener(handleStorageChange);

  CalmFeedSettings.load(api).then((loaded) => {
    if (!alive()) return;
    settings = loaded;
    scan();
    observer = new MutationObserver(scheduleScan);
    observer.observe(document.documentElement, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
      attributeFilter: ['title', 'aria-label'],
    });
  }).catch(() => alive());
})();
