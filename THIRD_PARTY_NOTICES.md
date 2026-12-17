# Third-party notices

Calm Feed uses the following separately licensed components. The setup process downloads the model and browser runtime into `extension/models/` and `extension/vendor/`; these generated files are not committed to this repository.

| Component | License | Source |
| --- | --- | --- |
| Transformers.js (`@huggingface/transformers` 4.3.2) | Apache-2.0 | [Hugging Face Transformers.js](https://github.com/huggingface/transformers.js) |
| ONNX Runtime Web (`onnxruntime-web`, included by Transformers.js) | MIT | [ONNX Runtime](https://github.com/microsoft/onnxruntime) |
| `Xenova/paraphrase-multilingual-MiniLM-L12-v2` model | Apache-2.0 | [Hugging Face model card](https://huggingface.co/Xenova/paraphrase-multilingual-MiniLM-L12-v2) |

The model download is pinned to a specific revision in `scripts/setup-model.js`. Refer to each upstream project for its complete license text and any applicable notices. The npm dependency lockfile records the versions and licenses of npm packages.