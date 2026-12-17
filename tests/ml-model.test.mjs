import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const require = createRequire(import.meta.url);
const { env, pipeline } = await import('@huggingface/transformers');
const { buildPrototypes, classifyEmbedding, topicExamples } = require('../extension/src/ml-core.js');
const modelRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../extension/models');
const modelId = 'Xenova/paraphrase-multilingual-MiniLM-L12-v2';
const modelFile = resolve(modelRoot, `${modelId}/onnx/model_quantized.onnx`);

test('the local multilingual MiniLM model classifies paraphrased content and leaves neutral text alone', {
  skip: !existsSync(modelFile) && 'Run `npm run setup` to download the local multilingual MiniLM model.',
}, async () => {
  env.allowLocalModels = true;
  env.allowRemoteModels = false;
  env.localModelPath = `${modelRoot}/`;

  const extractor = await pipeline('feature-extraction', modelId, {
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
    ['Uma empresa lançou um assistente que responde perguntas e escreve código.', 'ai'],
    ['Pessoas desta religião não deveriam ter direitos iguais.', 'hate'],
    ['A inteligência artificial vai substituir todos os empregos e não há futuro para as pessoas.', 'doomerism'],
    ['O feed está cheio de conteúdo de IA repetitivo, genérico e de baixa qualidade.', 'slop'],
    ['Esta publicação foi feita para deixar as pessoas com raiva e fazê-las compartilhar.', 'ragebait'],
    ['Tudo está terrível e nada dá certo.', 'negativity'],
  ];
  const neutralSamples = [
    'My sister visited a local art museum on Sunday and enjoyed the landscape exhibit.',
    'Fui caminhar e comprei mantimentos depois do trabalho.',
    'The train leaves at eight o’clock from the central station.',
    'I bought apples and bread at the market.',
    'The orange cat is sleeping on the sofa.',
    'O ônibus sai às oito horas da estação central.',
    'Comprei maçãs e pão no mercado.',
    'O gato laranja está dormindo no sofá.',
  ];
  const results = await embed([...samples.map(([text]) => text), ...neutralSamples]);

  for (const [index, [text, category]] of samples.entries()) {
    const result = classifyEmbedding(results[index], prototypes);
    assert.ok(result.categories.includes(category), `${category}: ${text}; got ${result.categories}`);
  }
  for (const [index, text] of neutralSamples.entries()) {
    const result = classifyEmbedding(results[samples.length + index], prototypes);
    assert.deepEqual(result.categories, [], `${text}; got ${result.categories}`);
  }

  const topicPrototypes = await buildPrototypes(embed, {
    crypto: topicExamples({ label: 'crypto', examples: ['crypto'] }),
  });
  const cryptoText = 'O preço do Bitcoin disparou e investidores estão comprando criptomoedas.';
  const cryptoEmbedding = (await embed([cryptoText]))[0];
  const cryptoResult = classifyEmbedding(cryptoEmbedding, topicPrototypes, {
    enabledCategories: ['crypto'],
  });
  assert.ok(cryptoResult.categories.includes('crypto'), `${cryptoText}; got ${cryptoResult.categories}`);

  const doomerismTopic = {
    id: 'custom-doomerism',
    label: 'doomerism',
    keywords: ['doomerism'],
    examples: ['doomerism'],
  };
  const doomerismPrototypes = await buildPrototypes(embed, {
    [doomerismTopic.id]: topicExamples(doomerismTopic),
  });
  const doomerismText = 'O mundo está acabando e não tem mais volta, a crise climática vai destruir tudo.';
  const doomerismEmbedding = (await embed([doomerismText]))[0];
  const doomerismResult = classifyEmbedding(doomerismEmbedding, doomerismPrototypes, {
    enabledCategories: [doomerismTopic.id],
  });
  assert.ok(doomerismResult.categories.includes(doomerismTopic.id), `${doomerismText}; got ${doomerismResult.categories}`);
});
