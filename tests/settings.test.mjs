import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';

const require = createRequire(import.meta.url);
require('../extension/src/settings.js');
const { normalize, toProfile, fromProfile, enabledCategories, semanticKey } = globalThis.CalmFeedSettings;

test('on-device MiniLM and history are enabled by default', () => {
  const settings = normalize();

  assert.equal(settings.mlEnabled, true);
  assert.equal(settings.historyEnabled, true);
  assert.equal('llmEnabled' in settings, false);
  assert.equal('llmModel' in settings, false);
  assert.equal('ollamaUrl' in settings, false);
  assert.deepEqual(enabledCategories(settings), ['ai', 'hate', 'doomerism', 'slop', 'ragebait', 'negativity']);
});

test('semantic key ignores keyword, mode, and allow-list edits', () => {
  const settings = normalize({
    categories: { ai: true, hate: false },
    customCategories: [{ id: 'sports', label: 'Sports', keywords: ['football'], examples: ['A sports post'] }],
  });
  const edited = normalize({
    ...settings,
    mode: 'blur',
    categoryKeywords: { ai: ['Claude'] },
    allowKeywords: ['family'],
    customCategories: settings.customCategories.map((topic) => ({ ...topic, keywords: ['basketball'] })),
  });

  assert.equal(semanticKey(edited), semanticKey(settings));
});

test('semantic key changes for sensitivity, example, and category-toggle edits', () => {
  const settings = normalize({
    categories: { ai: true, hate: false },
    customCategories: [{ id: 'sports', label: 'Sports', examples: ['A sports post'] }],
  });

  assert.notEqual(semanticKey(normalize({ ...settings, sensitivity: settings.sensitivity + 1 })), semanticKey(settings));
  assert.notEqual(semanticKey(normalize({
    ...settings,
    customCategories: settings.customCategories.map((topic) => ({ ...topic, examples: ['A different sports post'] })),
  })), semanticKey(settings));
  assert.notEqual(semanticKey(normalize({
    ...settings,
    customCategories: settings.customCategories.map((topic) => ({ ...topic, label: 'Other sports' })),
  })), semanticKey(settings));
  assert.notEqual(semanticKey(normalize({ ...settings, categories: { ...settings.categories, ai: false } })), semanticKey(settings));
  assert.notEqual(semanticKey(normalize({ ...settings, mlEnabled: false })), semanticKey(settings));
});

test('normalizes custom topics, never-filter words, site preferences, and category defaults', () => {
  const settings = normalize({
    customCategories: [
      { label: 'Work Stress', description: 'Posts about workplace stress', keywords: [' burnout ', 'burnout'], examples: ['A work example'] },
      { id: 'ai', label: 'Built-in collision', keywords: ['duplicate'] },
      { label: 'Work Stress', keywords: ['second'] },
      ...Array.from({ length: 22 }, (_, index) => ({ label: `Topic ${index}`, keywords: [`topic ${index}`] })),
    ],
    allowKeywords: ['  vacation  ', 'vacation', '', 42],
    sites: { reddit: false },
  });

  assert.equal(settings.customCategories.length, 20);
  assert.equal(settings.customCategories[0].id, 'work-stress');
  assert.deepEqual(settings.customCategories[0].keywords, ['burnout']);
  assert.notEqual(settings.customCategories[1].id, 'ai');
  assert.equal(settings.categories['work-stress'], true);
  assert.deepEqual(settings.allowKeywords, ['vacation', '42']);
  assert.deepEqual(settings.sites, { x: true, linkedin: true, reddit: false, youtube: true });
});

test('drops unknown and obsolete fields, including legacy LLM settings', () => {
  const settings = normalize({
    backendUrl: 'http://127.0.0.1:8787',
    apiToken: 'secret',
    categoryExamples: { ai: ['x'] },
    categoryKeywords: { ai: [' Claude ', 'claude', ''], unknown: ['ignored'] },
    llmModel: 'my-org/model_v2:latest',
    llmEnabled: true,
    ollamaUrl: 'http://localhost:11434',
    backendEnabled: true,
  });

  assert.equal('backendUrl' in settings, false);
  assert.equal('apiToken' in settings, false);
  assert.equal('categoryExamples' in settings, false);
  assert.equal('llmEnabled' in settings, false);
  assert.equal('llmModel' in settings, false);
  assert.equal('ollamaUrl' in settings, false);
  assert.deepEqual(settings.categoryKeywords, { ai: ['Claude'] });
});

test('migrates settings saved by the previous version', () => {
  const settings = normalize({
    customKeywords: ['crypto scam'],
    categories: { custom: false, ai: false },
  });

  assert.deepEqual(settings.customCategories, [
    { id: 'custom', label: 'Custom keywords', description: '', keywords: ['crypto scam'], examples: [] },
  ]);
  assert.equal(settings.categories.custom, false);
  assert.equal(settings.categories.ai, false);
  // Normalizing again is stable and does not duplicate the migrated topic.
  assert.deepEqual(normalize(settings), settings);
});

test('profiles share filters and discard legacy machine-specific LLM settings', () => {
  const settings = normalize({
    categories: { ai: false },
    categoryKeywords: { ai: ['Claude'] },
    customCategories: [{ label: 'Sports', description: 'Sports updates', keywords: ['football'] }],
    allowKeywords: ['family'],
    sites: { youtube: false },
  });
  const profile = toProfile({ ...settings, ollamaUrl: 'http://localhost:9999', llmModel: 'private/model:1' });
  const imported = fromProfile(JSON.stringify(profile));

  assert.equal(profile.calmFeedProfile, 1);
  assert.equal('ollamaUrl' in profile.settings, false);
  assert.equal('llmModel' in profile.settings, false);
  assert.equal('ollamaUrl' in imported, false);
  assert.equal('llmModel' in imported, false);
  assert.equal(imported.categories.ai, false);
  assert.deepEqual(imported.categoryKeywords, { ai: ['Claude'] });
  assert.equal(imported.customCategories[0].id, 'sports');
  assert.deepEqual(imported.allowKeywords, ['family']);
  assert.equal(imported.sites.youtube, false);
  assert.throws(() => fromProfile('{"calmFeedProfile":2}'), /profile/i);
  assert.throws(() => fromProfile('not json'), /JSON/);
});
