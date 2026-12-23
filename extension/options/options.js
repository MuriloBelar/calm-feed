const api = chrome;
const $ = (id) => document.getElementById(id);
const lines = (value) => value.split('\n');
let settings = CalmFeedSettings.normalize();
let lastSaved = null;
let dirty = false;
let editVersion = 0;
let saveQueue = Promise.resolve();

function element(tag, properties = {}, children = []) {
  const node = Object.assign(document.createElement(tag), properties);
  node.append(...children);
  return node;
}

function checkbox(label, checked, data) {
  const input = element('input', { type: 'checkbox', checked });
  Object.assign(input.dataset, data);
  return element('label', {}, [input, ` ${label}`]);
}

function textField(label, input) {
  return element('label', { className: 'field' }, [label, input]);
}

function readForm() {
  const value = {
    enabled: $('enabled').checked,
    mode: $('mode').value,
    sensitivity: Number($('sensitivity').value),
    categories: {
      ...settings.categories,
      ...Object.fromEntries([...document.querySelectorAll('[data-category]')]
        .map((input) => [input.dataset.category, input.checked])),
    },
    sites: Object.fromEntries([...document.querySelectorAll('[data-site]')]
      .map((input) => [input.dataset.site, input.checked])),
    customCategories: settings.customCategories,
    categoryKeywords: Object.fromEntries([...document.querySelectorAll('[data-category-keywords]')]
      .map((input) => [input.dataset.categoryKeywords, lines(input.value)])),
    allowKeywords: lines($('allowKeywords').value),
    mlEnabled: $('mlEnabled').checked,
    historyEnabled: $('historyEnabled').checked,
  };
  settings = CalmFeedSettings.normalize(value);
}

async function save() {
  const version = editVersion;
  readForm();
  const serialized = JSON.stringify(settings);
  const snapshot = settings;
  const pendingSave = saveQueue.catch(() => {}).then(async () => {
    if (serialized !== lastSaved) {
      await api.storage.local.set({ settings: snapshot });
      lastSaved = serialized;
    }
  });
  saveQueue = pendingSave;
  await pendingSave;
  renderCategories();
  if (version === editVersion) dirty = false;
  $('saved').textContent = dirty ? 'Unsaved changes.' : 'Saved.';
}

function renderCategories() {
  $('categoryPreferences').replaceChildren(...CalmFeedSettings.builtinCategories
    .map(({ id, label }) => checkbox(label, settings.categories[id], { category: id })));
}

function markDirty() {
  dirty = true;
  editVersion += 1;
  $('saved').textContent = 'Unsaved changes.';
}

function renderTopic(topic, index) {
  const label = element('span', { className: 'topic-chip__label', textContent: topic.label });
  const remove = element('button', {
    type: 'button',
    className: 'topic-chip__remove',
    textContent: '×',
    ariaLabel: `Remove ${topic.label}`,
  });
  remove.addEventListener('click', async () => {
    readForm();
    settings.customCategories.splice(index, 1);
    settings = CalmFeedSettings.normalize(settings);
    markDirty();
    render();
    await save();
  });
  return element('span', { className: 'topic-chip' }, [label, remove]);
}

function render() {
  $('enabled').checked = settings.enabled;
  $('mode').value = settings.mode;
  $('sensitivity').value = settings.sensitivity;
  renderCategories();
  $('sitePreferences').replaceChildren(...Object.entries(CalmFeedSettings.siteLabels)
    .map(([id, label]) => checkbox(label, settings.sites[id], { site: id })));
  $('customCategories').replaceChildren(...settings.customCategories.map(renderTopic));
  const atTopicLimit = settings.customCategories.length >= CalmFeedSettings.maxTopics;
  $('topicInput').disabled = atTopicLimit;
  $('addCategory').disabled = atTopicLimit;
  $('builtinKeywords').replaceChildren(...CalmFeedSettings.builtinCategories.map(({ id, label }) => {
    const input = element('textarea', { rows: 2, value: (settings.categoryKeywords[id] || []).join('\n') });
    input.dataset.categoryKeywords = id;
    return textField(label, input);
  }));
  $('allowKeywords').value = settings.allowKeywords.join('\n');
  $('mlEnabled').checked = settings.mlEnabled;
  $('historyEnabled').checked = settings.historyEnabled;
}

function describeHealth(response) {
  if (!response || response.error) return `Could not check: ${(response && response.error) || 'no response'}.`;
  const { ml } = response;
  const mlText = {
    disabled: 'On-device MiniLM is off.',
    'not-loaded': 'On-device MiniLM loads on first use.',
    loading: 'On-device MiniLM is loading.',
    ready: 'On-device MiniLM ready.',
  }[ml.status] || `On-device MiniLM error: ${ml.error || 'run npm run setup'}.`;
  return mlText;
}

$('form').addEventListener('input', (event) => {
  if (event.target !== $('topicInput')) markDirty();
});
$('form').addEventListener('change', (event) => {
  if (event.target === $('topicInput')) return;
  markDirty();
  save();
});
$('form').addEventListener('submit', (event) => event.preventDefault());

$('test').addEventListener('click', async () => {
  await save();
  $('testResult').textContent = 'Testing…';
  const response = await api.runtime.sendMessage({ type: 'health' }).catch((error) => ({ error: error.message }));
  $('testResult').textContent = describeHealth(response);
});

async function addTopic() {
  const input = $('topicInput');
  const label = input.value.trim();
  const status = $('topicStatus');
  if (!label) {
    status.textContent = 'Enter a word or phrase first.';
    input.focus();
    return;
  }
  if (settings.customCategories.some((topic) => topic.label.toLowerCase() === label.toLowerCase())) {
    status.textContent = 'That topic is already in your list.';
    input.select();
    return;
  }
  if (settings.customCategories.length >= CalmFeedSettings.maxTopics) {
    status.textContent = `You can add up to ${CalmFeedSettings.maxTopics} topics.`;
    render();
    return;
  }

  readForm();
  settings.customCategories.push({ label, description: '', keywords: [label], examples: [label] });
  settings = CalmFeedSettings.normalize(settings);
  input.value = '';
  status.textContent = `${label} added.`;
  markDirty();
  render();
  await save();
  if (!input.disabled) input.focus();
}

$('addCategory').addEventListener('click', addTopic);
$('topicInput').addEventListener('keydown', (event) => {
  if (event.key === 'Enter') {
    event.preventDefault();
    addTopic();
  }
});
$('topicInput').addEventListener('input', () => { $('topicStatus').textContent = ''; });

$('openInsights').addEventListener('click', () => {
  api.tabs.create({ url: api.runtime.getURL('insights/insights.html') });
});

$('exportProfile').addEventListener('click', () => {
  readForm();
  const profile = CalmFeedSettings.toProfile(settings);
  const blob = new Blob([`${JSON.stringify(profile, null, 2)}\n`], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  element('a', { href: url, download: 'calm-feed-profile.json' }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  $('profileStatus').textContent = 'Profile exported.';
});

$('importProfile').addEventListener('click', () => $('profileFile').click());
$('profileFile').addEventListener('change', async (event) => {
  const file = event.target.files[0];
  if (!file) return;
  try {
    settings = CalmFeedSettings.fromProfile(await file.text());
    render();
    await save();
    $('profileStatus').textContent = 'Profile imported.';
  } catch (error) {
    $('profileStatus').textContent = `Could not import profile: ${error.message}`;
  } finally {
    event.target.value = '';
  }
});

$('resetDefaults').addEventListener('click', async () => {
  if (!confirm('Reset all filters to their defaults? Your topics and keywords will be removed.')) return;
  settings = CalmFeedSettings.normalize();
  render();
  await save();
  $('profileStatus').textContent = 'Preferences reset to defaults.';
});

window.addEventListener('pagehide', () => { if (dirty) save(); });

CalmFeedSettings.load(api).then((loaded) => {
  settings = loaded;
  lastSaved = JSON.stringify(settings);
  dirty = false;
  render();
});
