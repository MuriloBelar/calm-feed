const api = chrome;
const $ = (id) => document.getElementById(id);
const lines = (value) => value.split('\n');
let settings = CalmFeedSettings.normalize();
let saveTimer = null;
let lastSaved = null;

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
    categories: Object.fromEntries([...document.querySelectorAll('[data-category]')]
      .map((input) => [input.dataset.category, input.checked])),
    sites: Object.fromEntries([...document.querySelectorAll('[data-site]')]
      .map((input) => [input.dataset.site, input.checked])),
    customCategories: [...document.querySelectorAll('[data-topic-index]')].map((editor) => {
      const field = (name) => editor.querySelector(`[data-topic-field="${name}"]`).value;
      return {
        id: settings.customCategories[Number(editor.dataset.topicIndex)]?.id,
        label: field('label'),
        description: field('description'),
        keywords: lines(field('keywords')),
        examples: lines(field('examples')),
      };
    }),
    categoryKeywords: Object.fromEntries([...document.querySelectorAll('[data-category-keywords]')]
      .map((input) => [input.dataset.categoryKeywords, lines(input.value)])),
    allowKeywords: lines($('allowKeywords').value),
    mlEnabled: $('mlEnabled').checked,
    historyEnabled: $('historyEnabled').checked,
  };
  // Keep the toggle state of topics so a renamed topic stays enabled or disabled.
  for (const topic of value.customCategories) {
    if (topic.id && value.categories[topic.id] === undefined) value.categories[topic.id] = settings.categories[topic.id];
  }
  settings = CalmFeedSettings.normalize(value);
}

async function save() {
  clearTimeout(saveTimer);
  saveTimer = null;
  readForm();
  const serialized = JSON.stringify(settings);
  if (serialized !== lastSaved) {
    await api.storage.local.set({ settings });
    lastSaved = serialized;
  }
  renderCategories();
  $('saved').textContent = 'Saved.';
}

// Re-rendered on save so renamed topics show their new name in the category list.
function renderCategories() {
  $('categoryPreferences').replaceChildren(...CalmFeedSettings.allCategories(settings)
    .map(({ id, label }) => checkbox(label, settings.categories[id], { category: id })));
}

function scheduleSave() {
  $('saved').textContent = 'Saving…';
  clearTimeout(saveTimer);
  saveTimer = setTimeout(save, 400);
}

function renderTopic(topic, index) {
  const legend = element('legend', { textContent: topic.label });
  const fields = [
    ['label', 'Topic name', 'input', topic.label],
    ['description', 'Description (optional note)', 'textarea', topic.description],
    ['keywords', 'Keywords (one per line)', 'textarea', topic.keywords.join('\n')],
    ['examples', 'Example posts (one per line, optional)', 'textarea', topic.examples.join('\n')],
  ].map(([name, label, tag, value]) => {
    const input = element(tag, { value: value || '' });
    input.dataset.topicField = name;
    if (tag === 'textarea') input.rows = name === 'description' ? 2 : 3;
    if (name === 'label') input.addEventListener('input', () => { legend.textContent = input.value || 'Untitled topic'; });
    return textField(label, input);
  });
  const remove = element('button', { type: 'button', className: 'quiet', textContent: 'Remove topic' });
  remove.addEventListener('click', async () => {
    readForm();
    settings.customCategories.splice(index, 1);
    render();
    await save();
  });
  const editor = element('fieldset', { className: 'topic-editor' }, [legend, ...fields, remove]);
  editor.dataset.topicIndex = String(index);
  return editor;
}

function render() {
  $('enabled').checked = settings.enabled;
  $('mode').value = settings.mode;
  $('sensitivity').value = settings.sensitivity;
  renderCategories();
  $('sitePreferences').replaceChildren(...Object.entries(CalmFeedSettings.siteLabels)
    .map(([id, label]) => checkbox(label, settings.sites[id], { site: id })));
  $('customCategories').replaceChildren(...settings.customCategories.map(renderTopic));
  $('addCategory').disabled = settings.customCategories.length >= CalmFeedSettings.maxTopics;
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

$('form').addEventListener('input', scheduleSave);
$('form').addEventListener('change', scheduleSave);
$('form').addEventListener('submit', (event) => event.preventDefault());

$('test').addEventListener('click', async () => {
  await save();
  $('testResult').textContent = 'Testing…';
  const response = await api.runtime.sendMessage({ type: 'health' }).catch((error) => ({ error: error.message }));
  $('testResult').textContent = describeHealth(response);
});

$('addCategory').addEventListener('click', async () => {
  readForm();
  let number = settings.customCategories.length + 1;
  while (settings.customCategories.some(({ label }) => label === `New topic ${number}`)) number += 1;
  settings.customCategories.push({ label: `New topic ${number}`, description: '', keywords: [], examples: [] });
  settings = CalmFeedSettings.normalize(settings);
  render();
  await save();
  document.querySelector('[data-topic-index]:last-of-type [data-topic-field="label"]')?.select();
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

// Save pending edits if the tab is closed during the debounce window.
window.addEventListener('pagehide', () => { if (saveTimer) save(); });

CalmFeedSettings.load(api).then((loaded) => {
  settings = loaded;
  lastSaved = JSON.stringify(settings);
  render();
});
