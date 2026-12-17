import { env, pipeline } from '../vendor/transformers.min.js';
import './ml-core.js';

const modelId = 'Xenova/paraphrase-multilingual-MiniLM-L12-v2';
const wasmBase = chrome.runtime.getURL('vendor/');
const wasm = env.backends.onnx.wasm || (env.backends.onnx.wasm = {});
wasm.wasmPaths = {
  mjs: `${wasmBase}ort-wasm-simd-threaded.jsep.mjs`,
  wasm: `${wasmBase}ort-wasm-simd-threaded.jsep.wasm`,
};
wasm.numThreads = 1;
// Everything ships inside the extension. The Cache API rejects chrome-extension:// URLs,
// so caching would only log "Failed to cache ..." warnings.
env.useWasmCache = false;
env.useBrowserCache = false;
env.allowLocalModels = true;
env.allowRemoteModels = false;
env.localModelPath = chrome.runtime.getURL('models/');

let state = 'not-loaded';
let loadError = null;
let extractorPromise;
const prototypeCache = new Map();
let cachedEmbedTexts = null;

function getExtractor() {
  if (!extractorPromise) {
    state = 'loading';
    extractorPromise = pipeline('feature-extraction', modelId, { dtype: 'q8', device: 'wasm' }).then((extractor) => {
      state = 'ready';
      return extractor;
    }, (error) => {
      state = 'error';
      loadError = error.message || String(error);
      throw error;
    });
  }
  return extractorPromise;
}

async function embed(extractor, texts) {
  const vectors = [];
  for (let index = 0; index < texts.length; index += 20) {
    const batch = texts.slice(index, index + 20);
    const output = await extractor(batch, { pooling: 'mean', normalize: true });
    const width = output.dims[output.dims.length - 1];
    if (!width || output.data.length !== batch.length * width) throw new Error('MiniLM returned an invalid embedding tensor');
    for (let item = 0; item < batch.length; item += 1) {
      vectors.push(Array.from(output.data.subarray(item * width, (item + 1) * width)));
    }
  }
  return vectors;
}

function getCachedEmbedder(extractor) {
  if (!cachedEmbedTexts) {
    cachedEmbedTexts = CalmFeedMLCore.createEmbeddingCache((texts) => embed(extractor, texts));
  }
  return cachedEmbedTexts;
}

function getPrototypes(extractor, customCategories = []) {
  const extraSets = Object.fromEntries(customCategories
    .filter((topic) => topic && typeof topic.id === 'string')
    .map((topic) => [topic.id, CalmFeedMLCore.topicExamples(topic)]));
  const signature = JSON.stringify(extraSets);
  if (!prototypeCache.has(signature)) {
    prototypeCache.clear();
    prototypeCache.set(signature, CalmFeedMLCore.buildPrototypes(getCachedEmbedder(extractor), extraSets)
      .catch((error) => {
        prototypeCache.delete(signature);
        throw error;
      }));
  }
  return prototypeCache.get(signature);
}

async function classifyTexts(texts, options = {}) {
  const extractor = await getExtractor();
  const embedTexts = getCachedEmbedder(extractor);
  const prototypes = await getPrototypes(extractor, options.customCategories);
  const vectors = await embedTexts(texts.map((text) => String(text).slice(0, 5000)));
  return vectors.map((vector) => CalmFeedMLCore.classifyEmbedding(vector, prototypes, options));
}

function getStatus() {
  return { status: state, model: modelId, error: loadError };
}

globalThis.CalmFeedML = { classifyTexts, getStatus };
