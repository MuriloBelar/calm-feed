import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';

const require = createRequire(import.meta.url);
const { buildPrototypes, classifyEmbedding, createEmbeddingCache, exampleSets, topicExamples } = require('../extension/src/ml-core.js');
require('../extension/src/settings.js');

function close(left, right) {
  return Math.abs(left - right) < 0.0001;
}

test('builds labelled example embeddings and recognizes a close hate-speech match', async () => {
  const prototypes = await buildPrototypes(async (texts) => texts.map((text) => (
    exampleSets.hate.includes(text) ? [1, 0] : [0, 1]
  )));

  const result = classifyEmbedding([1, 0], prototypes, { enabledCategories: ['hate'] });

  assert.deepEqual(result.categories, ['hate']);
  assert.equal(result.score, 10);
});

test('includes custom topic examples in embedding prototypes', async () => {
  const customText = 'My custom topic example';
  const prototypes = await buildPrototypes(
    async (texts) => texts.map((text) => (text === customText ? [0, 1] : [1, 0])),
    { 'work-stress': [customText] },
  );

  assert.deepEqual(prototypes.categories['work-stress'], [[0, 1]]);
  assert.deepEqual(classifyEmbedding([0, 1], prototypes, { enabledCategories: ['work-stress'] }).categories, ['work-stress']);
});

test('adds English and Portuguese label sentences to custom topic examples', () => {
  const examples = topicExamples({ label: 'Crypto', examples: ['crypto'] });

  assert.equal(examples.length, 7);
  assert.ok(examples.includes('Content related to Crypto.'));
  assert.ok(examples.includes('Conteúdo relacionado a Crypto.'));
});

test('custom doomerism topics reuse the built-in meaning examples', () => {
  const examples = topicExamples({ label: 'Doomerism', keywords: ['doom'], examples: ['doomerism'] });
  const keywordExamples = topicExamples({ label: 'My topic', keywords: ['catastrofismo'] });

  for (const example of exampleSets.doomerism) {
    assert.ok(examples.includes(example), example);
    assert.ok(keywordExamples.includes(example), example);
  }
});

test('appends additional examples to built-in embedding prototypes', async () => {
  const extraExample = 'A post about a custom AI product';
  const prototypes = await buildPrototypes(
    async (texts) => texts.map((text) => (text === extraExample ? [0, 1] : [1, 0])),
    { ai: [extraExample] },
  );

  assert.equal(prototypes.categories.ai.length, exampleSets.ai.length + 1);
  assert.deepEqual(prototypes.categories.ai.at(-1), [0, 1]);
});

test('includes examples of posts discussing AI tools, research, and companies', () => {
  assert.ok(exampleSets.ai.length >= 6);
  assert.ok(exampleSets.ai.some((text) => /assistant|tool/i.test(text)));
  assert.ok(exampleSets.ai.some((text) => /research|model/i.test(text)));
  assert.ok(exampleSets.ai.some((text) => /company|startup/i.test(text)));
});

test('neutral examples and disabled categories do not get flagged', () => {
  const prototypes = {
    categories: { hate: [[1, 0]], doomerism: [[0, 1]] },
    neutral: [[0, 1]],
  };

  assert.deepEqual(classifyEmbedding([0, 1], prototypes).categories, []);
  assert.deepEqual(classifyEmbedding([1, 0], prototypes, { enabledCategories: ['doomerism'] }).categories, []);
});

test('higher sensitivity lowers the similarity threshold', () => {
  const prototypes = {
    categories: { hate: [[1, 0]] },
    neutral: [[-1, 0]],
  };
  const textEmbedding = [0.55, Math.sqrt(1 - 0.55 ** 2)];

  assert.deepEqual(classifyEmbedding(textEmbedding, prototypes, { sensitivity: 1 }).categories, []);
  assert.deepEqual(classifyEmbedding(textEmbedding, prototypes, { sensitivity: 5 }).categories, ['hate']);
  assert.ok(close(classifyEmbedding([1, 0], prototypes).score, 10));
});

test('embedding cache embeds only new unique texts and preserves input order and duplicates', async () => {
  const calls = [];
  const embed = createEmbeddingCache(async (texts) => {
    calls.push(texts);
    return texts.map((text) => [text.length]);
  });

  assert.deepEqual(await embed(['a', 'bb', 'a']), [[1], [2], [1]]);
  assert.deepEqual(await embed(['bb', 'ccc', 'a']), [[2], [3], [1]]);
  assert.deepEqual(calls, [['a', 'bb'], ['ccc']]);
});

test('embedding cache reuses prototype and post vectors across rescans', async () => {
  const calls = [];
  const embed = createEmbeddingCache(async (texts) => {
    calls.push(...texts);
    return texts.map(() => [1, 0]);
  });

  await buildPrototypes(embed, { custom: ['Old custom example'] });
  calls.length = 0;
  await buildPrototypes(embed, { custom: ['New custom example'] });
  await embed(['A feed post']);
  await embed(['A feed post']);

  assert.deepEqual(calls, ['New custom example', 'A feed post']);
});

test('embedding cache evicts least-recently-used entries beyond its limit', async () => {
  const calls = [];
  const embed = createEmbeddingCache(async (texts) => {
    calls.push(texts);
    return texts.map((text) => [text.length]);
  }, 2);

  await embed(['a', 'bb']);
  await embed(['a']);
  await embed(['ccc']);
  await embed(['bb']);

  assert.deepEqual(calls, [['a', 'bb'], ['ccc'], ['bb']]);
});

test('embedding cache returns every vector when a batch exceeds its limit', async () => {
  const embed = createEmbeddingCache(async (texts) => texts.map((text) => [text.length]), 2);

  assert.deepEqual(await embed(['a', 'bb', 'ccc']), [[1], [2], [3]]);
});

test('embedding cache does not retain partial results when embedding fails', async () => {
  let shouldFail = true;
  const calls = [];
  const embed = createEmbeddingCache(async (texts) => {
    calls.push(texts);
    if (shouldFail) throw new Error('embedding failed');
    return texts.map((text) => [text.length]);
  });

  await assert.rejects(embed(['a', 'bb']), /embedding failed/);
  shouldFail = false;
  assert.deepEqual(await embed(['a', 'bb']), [[1], [2]]);
  assert.deepEqual(calls, [['a', 'bb'], ['a', 'bb']]);
});

test('on-device ML is enabled by default and can be turned off', () => {
  assert.equal(globalThis.CalmFeedSettings.normalize().mlEnabled, true);
  assert.equal(globalThis.CalmFeedSettings.normalize().categories.ai, true);
  assert.equal(globalThis.CalmFeedSettings.normalize({ mlEnabled: false }).mlEnabled, false);
});