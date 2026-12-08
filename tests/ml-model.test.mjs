import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const require = createRequire(import.meta.url);
const { env, pipeline } = await import('@huggingface/transformers');
const { buildPrototypes, classifyEmbedding } = require('../extension/src/ml-core.js');
const modelRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../extension/models');
const modelFile = resolve(modelRoot, 'Xenova/all-MiniLM-L6-v2/onnx/model_quantized.onnx');

test('the local MiniLM model classifies paraphrased content and leaves neutral text alone', {
  skip: !existsSync(modelFile) && 'Run `npm run setup` to download the local MiniLM model.',
}, async () => {
  env.allowLocalModels = true;
  env.allowRemoteModels = false;
  env.localModelPath = `${modelRoot}/`;

  const extractor = await pipeline('feature-extraction', 'Xenova/all-MiniLM-L6-v2', {
    dtype: 'q8',
    device: 'cpu',
  });
  const embed = async (texts) => {
    const output = await extractor(texts, { pooling: 'mean', normalize: true });
    const width = output.dims[1];
    return texts.map((_, index) => Array.from(output.data.slice(index * width, (index + 1) * width)));
  };
  const prototypes = await buildPrototypes(embed);
  const samples = [
    ['The citizens of that faith should not be allowed equal rights.', 'hate'],
    ['A company released a conversational assistant that answers questions and writes code.', 'ai'],
    ['Machine intelligence will make human work irrelevant, leaving our species with no role in society.', 'doomerism'],
    ['The timeline is overflowing with repetitive synthetic filler produced at scale.', 'slop'],
    ['This headline exaggerates a routine event to provoke furious replies.', 'ragebait'],
    ['There is little worth hoping for because each day brings another setback.', 'negativity'],
  ];
  const neutral = 'My sister visited a local art museum on Sunday and enjoyed the landscape exhibit.';
  const results = await embed([...samples.map(([text]) => text), neutral]);

  for (const [index, [text, category]] of samples.entries()) {
    const result = classifyEmbedding(results[index], prototypes);
    assert.ok(result.categories.includes(category), `${category}: ${text}; got ${result.categories}`);
  }
  assert.deepEqual(classifyEmbedding(results.at(-1), prototypes).categories, []);
});