const api = chrome;
let settings = CalmFeedSettings.normalize();

function save() {
  return api.storage.local.set({ settings });
}

async function activeTab() {
  const [tab] = await api.tabs.query({ active: true, currentWindow: true });
  return tab;
}

async function refreshStats() {
  const stats = document.getElementById('stats');
  const tab = await activeTab();
  const response = tab && await api.tabs.sendMessage(tab.id, { type: 'getPageStats' }).catch(() => null);
  stats.textContent = response
    ? `${response.count} item(s) filtered on this page.`
    : 'Open X, LinkedIn, Reddit or YouTube.';
}

function bind(id, property, read) {
  const input = document.getElementById(id);
  input[input.type === 'checkbox' ? 'checked' : 'value'] = settings[property];
  input.addEventListener('change', () => {
    settings[property] = read(input);
    save();
  });
}

function render() {
  bind('enabled', 'enabled', (input) => input.checked);
  bind('mode', 'mode', (input) => input.value);
  bind('sensitivity', 'sensitivity', (input) => Number(input.value));

  const container = document.getElementById('categories');
  for (const category of CalmFeedSettings.allCategories(settings)) {
    const label = document.createElement('label');
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.checked = settings.categories[category.id];
    input.addEventListener('change', () => {
      settings.categories[category.id] = input.checked;
      save();
    });
    label.append(input, ` ${category.label}`);
    container.append(label);
  }
}

document.getElementById('reveal').addEventListener('click', async () => {
  const tab = await activeTab();
  if (tab) await api.tabs.sendMessage(tab.id, { type: 'revealAll' }).catch(() => {});
  refreshStats();
});
document.getElementById('options').addEventListener('click', () => api.runtime.openOptionsPage());
document.getElementById('insights').addEventListener('click', () => {
  api.tabs.create({ url: api.runtime.getURL('insights/insights.html') });
});

CalmFeedSettings.load(api).then((loaded) => {
  settings = loaded;
  render();
  refreshStats();
});
