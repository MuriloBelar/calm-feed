(function (root) {
  const builtinCategories = [
    { id: 'ai', label: 'All AI content' },
    { id: 'hate', label: 'Hate speech' },
    { id: 'doomerism', label: 'AI doomerism' },
    { id: 'slop', label: 'AI slop' },
    { id: 'ragebait', label: 'Ragebait' },
    { id: 'negativity', label: 'Negativity' },
  ];
  const siteLabels = { x: 'X / Twitter', linkedin: 'LinkedIn', reddit: 'Reddit', youtube: 'YouTube' };
  const maxTopics = 20;
  const defaults = {
    enabled: true,
    mode: 'hide',
    sensitivity: 3,
    categories: Object.fromEntries(builtinCategories.map(({ id }) => [id, true])),
    sites: Object.fromEntries(Object.keys(siteLabels).map((id) => [id, true])),
    customCategories: [],
    categoryKeywords: {},
    allowKeywords: [],
    mlEnabled: true,
    historyEnabled: true,
  };

  function cleanList(value, limit = 100, itemLength = 200) {
    if (!Array.isArray(value)) return [];
    const seen = new Set();
    return value.map((item) => String(item).trim().slice(0, itemLength))
      .filter((item) => {
        const key = item.toLowerCase();
        if (!item || seen.has(key)) return false;
        seen.add(key);
        return true;
      })
      .slice(0, limit);
  }

  function slugify(value) {
    return String(value || '')
      .normalize('NFKD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40);
  }

  function normalizeTopics(value) {
    if (!Array.isArray(value)) return [];
    const usedIds = new Set(builtinCategories.map(({ id }) => id));
    const topics = [];

    for (const topic of value) {
      if (topics.length >= maxTopics) break;
      if (!topic || typeof topic !== 'object') continue;
      const label = String(topic.label || '').trim().slice(0, 80);
      const baseId = slugify(topic.id || label);
      if (!label || !baseId) continue;
      let id = baseId;
      for (let suffix = 2; usedIds.has(id); suffix += 1) id = `${baseId.slice(0, 36)}-${suffix}`;
      usedIds.add(id);
      topics.push({
        id,
        label,
        description: String(topic.description || '').trim().slice(0, 300),
        keywords: cleanList(topic.keywords, 50),
        examples: cleanList(topic.examples, 20, 500),
      });
    }
    return topics;
  }

  function normalizeCategoryKeywords(value) {
    const lists = {};
    if (!value || typeof value !== 'object' || Array.isArray(value)) return lists;
    for (const { id } of builtinCategories) {
      const entries = cleanList(value[id], 50);
      if (entries.length) lists[id] = entries;
    }
    return lists;
  }

  function clampSensitivity(value) {
    const number = Number(value);
    return Number.isFinite(number) ? Math.min(5, Math.max(1, Math.round(number))) : defaults.sensitivity;
  }

  // Older versions had a global "Custom keywords" list; it becomes a regular topic.
  function migrate(value) {
    const migrated = Object.assign({}, value);
    const legacyKeywords = cleanList(migrated.customKeywords);
    const topics = Array.isArray(migrated.customCategories) ? migrated.customCategories : [];
    if (legacyKeywords.length && !topics.some((topic) => topic && topic.id === 'custom')) {
      migrated.customCategories = [
        { id: 'custom', label: 'Custom keywords', keywords: legacyKeywords },
        ...topics,
      ];
    }
    return migrated;
  }

  function normalize(input) {
    const value = migrate(input && typeof input === 'object' ? input : {});
    const customCategories = normalizeTopics(value.customCategories);
    const savedCategories = value.categories && typeof value.categories === 'object' ? value.categories : {};
    const savedSites = value.sites && typeof value.sites === 'object' ? value.sites : {};
    const categoryIds = [...builtinCategories.map(({ id }) => id), ...customCategories.map(({ id }) => id)];

    return {
      enabled: value.enabled !== false,
      mode: value.mode === 'blur' ? 'blur' : 'hide',
      sensitivity: clampSensitivity(value.sensitivity),
      categories: Object.fromEntries(categoryIds.map((id) => [id, savedCategories[id] !== false])),
      sites: Object.fromEntries(Object.keys(siteLabels).map((id) => [id, savedSites[id] !== false])),
      customCategories,
      categoryKeywords: normalizeCategoryKeywords(value.categoryKeywords),
      allowKeywords: cleanList(value.allowKeywords),
      mlEnabled: value.mlEnabled !== false,
      historyEnabled: value.historyEnabled !== false,
    };
  }

  function enabledCategories(settings) {
    return Object.keys(settings.categories).filter((id) => settings.categories[id]);
  }

  function semanticKey(settings) {
    const value = normalize(settings);
    return JSON.stringify({
      mlEnabled: value.mlEnabled,
      sensitivity: value.sensitivity,
      enabledCategories: enabledCategories(value),
      customCategories: Object.fromEntries(value.customCategories.map(({ id, label, examples }) => [id, { label, examples }])),
    });
  }

  function allCategories(settings) {
    return [...builtinCategories, ...settings.customCategories.map(({ id, label }) => ({ id, label }))];
  }

  function toProfile(value) {
    const shared = normalize(value);
    return { calmFeedProfile: 1, settings: shared };
  }

  function fromProfile(value) {
    let profile = value;
    try {
      if (typeof profile === 'string') profile = JSON.parse(profile);
    } catch {
      throw new Error('Invalid Calm Feed profile JSON');
    }
    if (!profile || profile.calmFeedProfile !== 1 || !profile.settings || typeof profile.settings !== 'object') {
      throw new Error('Unsupported or invalid Calm Feed profile');
    }
    return normalize(profile.settings);
  }

  async function load(api) {
    const stored = await api.storage.local.get('settings');
    return normalize(stored && stored.settings);
  }

  root.CalmFeedSettings = {
    builtinCategories,
    siteLabels,
    maxTopics,
    defaults,
    normalize,
    enabledCategories,
    semanticKey,
    allCategories,
    toProfile,
    fromProfile,
    load,
  };
})(globalThis);
