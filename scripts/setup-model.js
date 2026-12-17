const { createWriteStream } = require('node:fs');
const { copyFile, mkdir, rename, rm, stat } = require('node:fs/promises');
const { dirname, join, resolve } = require('node:path');
const { Readable } = require('node:stream');
const { pipeline } = require('node:stream/promises');

const root = resolve(__dirname, '..');
const modelRevision = '2c4055b12046f11709e9df2c122e59ffbdc2f900';
const modelId = 'Xenova/paraphrase-multilingual-MiniLM-L12-v2';
const modelDirectory = join(root, 'extension', 'models', modelId);
const modelFiles = [
  'config.json',
  'special_tokens_map.json',
  'tokenizer.json',
  'tokenizer_config.json',
  'onnx/model_quantized.onnx',
];
const vendorDirectory = join(root, 'extension', 'vendor');
const vendorFiles = [
  ['node_modules/@huggingface/transformers/dist/transformers.min.js', 'transformers.min.js'],
  ['node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.jsep.mjs', 'ort-wasm-simd-threaded.jsep.mjs'],
  ['node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.jsep.wasm', 'ort-wasm-simd-threaded.jsep.wasm'],
];

async function exists(file) {
  try {
    return (await stat(file)).size > 0;
  } catch {
    return false;
  }
}

async function download(relativePath) {
  const destination = join(modelDirectory, relativePath);
  if (await exists(destination)) {
    console.log(`Already present: ${relativePath}`);
    return;
  }

  const url = `https://huggingface.co/${modelId}/resolve/${modelRevision}/${relativePath}`;
  const response = await fetch(url, { redirect: 'follow' });
  if (!response.ok || !response.body) {
    throw new Error(`Could not download ${relativePath}: HTTP ${response.status}`);
  }

  await mkdir(dirname(destination), { recursive: true });
  const temporary = `${destination}.download-${process.pid}`;
  try {
    await pipeline(Readable.fromWeb(response.body), createWriteStream(temporary));
    await rename(temporary, destination);
    console.log(`Downloaded: ${relativePath}`);
  } catch (error) {
    await rm(temporary, { force: true });
    throw error;
  }
}

async function main() {
  await mkdir(vendorDirectory, { recursive: true });
  for (const [source, filename] of vendorFiles) {
    await copyFile(join(root, source), join(vendorDirectory, filename));
  }

  for (const relativePath of modelFiles) {
    await download(relativePath);
  }

  console.log(`Local model and browser runtime are ready for ${modelId}.`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});