import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';

const require = createRequire(import.meta.url);
const { classify } = require('../extension/src/classifier.js');

test('flags examples from each configured content category', () => {
  const examples = [
    ['Those people are vermin and should be driven out', 'hate'],
    ['AI will replace everyone and there is no future for us', 'doomerism'],
    ['This account posts nothing but AI slop', 'slop'],
    ['They do not want you to know this, wake up sheeple!!!', 'ragebait'],
    ['Everything is terrible and nothing ever works', 'negativity'],
  ];

  for (const [text, category] of examples) {
    assert.ok(classify(text).categories.includes(category), `${category}: ${text}`);
  }
});

test('flags posts about AI tools and news, not only AI doomerism or slop', () => {
  const examples = [
    'I use ChatGPT to summarize meeting notes.',
    'OpenAI announced a new language model today.',
    'The company published research on machine learning.',
    'Claude just wrote my whole pull request.',
    'Trying Claude Code for my side project',
    'Grok and Gemini both got this question wrong',
  ];

  for (const text of examples) {
    assert.ok(classify(text).categories.includes('ai'), text);
  }
});

test('the bare term AI uses a lower-weight match and neutral non-AI text stays unflagged', () => {
  const bareAiMention = 'AI is changing how people write.';

  assert.ok(classify(bareAiMention).categories.includes('ai'));
  assert.ok(!classify(bareAiMention, { sensitivity: 1 }).categories.includes('ai'));
  assert.deepEqual(classify('The library opens at nine and the exhibit runs through Friday.').categories, []);
});

test('uppercase Portuguese IA matches AI while the lowercase verb does not', () => {
  assert.ok(classify('IA está mudando a forma como as pessoas trabalham.').categories.includes('ai'));
  assert.deepEqual(classify('Eu ia sair mais tarde.').categories, []);

  const topic = { customCategories: [{ id: 'ai-topic', keywords: ['IA'] }] };
  assert.ok(classify('Pesquisadores apresentaram um novo modelo de IA.', topic).categories.includes('ai-topic'));
  assert.deepEqual(classify('Eu ia sair mais tarde.', topic).categories, []);
});

test('does not flag ordinary neutral feed content', () => {
  const result = classify('The library opens at nine and the new exhibit runs through Friday.');

  assert.deepEqual(result.categories, []);
  assert.equal(result.score, 0);
});

test('sensitivity controls how much evidence is needed', () => {
  const text = 'That was terrible';

  assert.deepEqual(classify(text, { sensitivity: 1 }).categories, []);
  assert.ok(classify(text, { sensitivity: 5 }).categories.includes('negativity'));
});

test('topic keywords are matched without regard to case or punctuation', () => {
  const result = classify('A post about PROJECT-MUDDY today', {
    customCategories: [{ id: 'muddy', keywords: ['project muddy'] }],
  });

  assert.ok(result.categories.includes('muddy'));
  assert.deepEqual(classify('projectmuddy', { customCategories: [{ id: 'muddy', keywords: ['project muddy'] }] }).categories, []);
});

test('topic and category keywords ignore accents and match longer word forms', () => {
  const topic = { customCategories: [{ id: 'war', keywords: ['guerra'] }] };
  const accentedTopic = { customCategories: [{ id: 'politics', keywords: ['política'] }] };

  assert.ok(classify('As guerras continuam', topic).categories.includes('war'));
  assert.ok(classify('As politicas mudaram', accentedTopic).categories.includes('politics'));
  assert.ok(classify('Modelos surgiram', {
    categoryKeywords: { ai: ['modelo'] },
  }).categories.includes('ai'));
});

test('short keywords do not match word prefixes and never-filter terms stay exact', () => {
  const options = {
    customCategories: [{ id: 'war', keywords: ['war'] }],
    allowKeywords: ['crypto'],
  };

  assert.deepEqual(classify('A warm day in the garden', options).categories, []);
  assert.deepEqual(classify('Cryptocurrency is volatile', options).categories, []);
});

test('built-in keyword rules recognize high-signal Portuguese phrases', () => {
  assert.ok(classify('A inteligência artificial criou este texto', { sensitivity: 1 }).categories.includes('ai'));
  assert.ok(classify('Voltem para o seu país', { sensitivity: 1 }).categories.includes('hate'));
});

test('custom topics match their own category and never-filter words take precedence', () => {
  const options = {
    customCategories: [{ id: 'work-stress', keywords: ['burnout', 'toxic manager'] }],
    allowKeywords: ['vacation'],
  };

  assert.ok(classify('I am dealing with burnout', options).categories.includes('work-stress'));
  assert.deepEqual(classify('AI tools are getting better; vacation soon', options), {
    categories: [],
    score: 0,
    allowed: true,
  });
});

test('extra built-in category keywords flag that category', () => {
  const result = classify('I read about synthetic cognition today', {
    categoryKeywords: { ai: ['synthetic cognition'] },
  });

  assert.ok(result.categories.includes('ai'));
  assert.equal(result.score, 10);
});