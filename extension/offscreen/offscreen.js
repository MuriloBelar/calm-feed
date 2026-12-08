import '../src/ml-engine.js';

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message && message.type === 'offscreenMlClassify' && Array.isArray(message.texts)) {
    globalThis.CalmFeedML.classifyTexts(message.texts.slice(0, 30), message.options)
      .then((results) => sendResponse({ results }))
      .catch((error) => sendResponse({ error: error.message || String(error) }));
    return true;
  }
  if (message && message.type === 'offscreenMlStatus') sendResponse(globalThis.CalmFeedML.getStatus());
  return false;
});
