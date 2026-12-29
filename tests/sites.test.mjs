import assert from 'node:assert/strict';
import test from 'node:test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { detect, extractText, isNestedPost, permalink } = require('../extension/src/sites.js');
const { classify } = require('../extension/src/classifier.js');

test('detects X legacy and rewritten posts and extracts text from both', () => {
  const x = detect('x.com');

  assert.ok(x);
  assert.equal(x.id, 'x');
  assert.match(x.postSelector, /article\[data-testid="tweet"\]/);
  assert.match(x.postSelector, /main article/);
  assert.equal(x.outermostOnly, true);

  const legacyText = 'Claude is an AI assistant that can help write code.';
  const legacy = {
    querySelector(selector) {
      if (selector === '[data-testid="tweetText"]') return { textContent: legacyText };
      return null;
    },
  };
  assert.equal(extractText(x, legacy), legacyText);

  const newText = 'Claude Code builds software from a prompt.';
  const rewritten = {
    querySelector(selector) {
      if (selector === 'div[dir="auto"].whitespace-pre-wrap') return { textContent: newText };
      return null;
    },
  };
  assert.equal(extractText(x, rewritten), newText);
});

test('skips quote posts nested inside an X post', () => {
  const x = detect('x.com');
  const outer = { parentElement: null };
  const inner = { parentElement: outer };
  const candidates = new Set([outer, inner]);

  assert.equal(isNestedPost(x, outer, candidates), false);
  assert.equal(isNestedPost(x, inner, candidates), true);
});

test('finds an X permalink from the wrapper data-href in the rewritten app', () => {
  const x = detect('x.com');
  const element = {
    querySelector: () => null,
    closest(selector) {
      assert.match(selector, /data-href/);
      return { getAttribute: (name) => name === 'data-href' ? '/someone/status/123' : null };
    },
  };

  assert.equal(permalink(x, element), '/someone/status/123');
});

test('detects LinkedIn and its activity, article, and legacy post selectors', () => {
  const linkedin = detect('www.linkedin.com');

  assert.ok(linkedin);
  assert.equal(linkedin.id, 'linkedin');
  assert.equal(linkedin.outermostOnly, true);
  assert.match(linkedin.postSelector, /data-urn\^="urn:li:activity:"/);
  assert.match(linkedin.postSelector, /data-id\^="urn:li:activity:"/);
  assert.match(linkedin.postSelector, /\[data-testid="mainFeed"\] \[role="listitem"\]/);
  assert.match(linkedin.postSelector, /\[role="listitem"\]:has\(\[data-testid="expandable-text-box"\]\)/);
  assert.match(linkedin.postSelector, /main article/);
  assert.match(linkedin.postSelector, /feed-shared-update-v2/);
});

test('extracts LinkedIn feed text from expandable text boxes and classifies AI posts', () => {
  const linkedin = detect('linkedin.com');
  const text = 'Claude is an AI assistant that can help write and analyze code.';
  const element = {
    querySelector(selector) {
      if (selector === '[data-testid="expandable-text-box"]') {
        return { textContent: text, getAttribute: () => null };
      }
      return null;
    },
  };

  assert.equal(extractText(linkedin, element), text);
  assert.ok(classify(text).categories.includes('ai'));
});

test('identifies nested candidate posts so only the outer post is scanned', () => {
  const linkedin = detect('linkedin.com');
  const outer = { parentElement: null };
  const inner = { parentElement: outer };
  const candidates = new Set([outer, inner]);

  assert.equal(isNestedPost(linkedin, outer, candidates), false);
  assert.equal(isNestedPost(linkedin, inner, candidates), true);
  assert.equal(isNestedPost(detect('reddit.com'), inner, candidates), false);
});

test('finds a post permalink using the site-specific selector', () => {
  const linkedin = detect('linkedin.com');
  const element = {
    querySelector(selector) {
      assert.match(selector, /feed\/update|posts/);
      return { href: 'https://www.linkedin.com/feed/update/urn:li:activity:123/' };
    },
  };

  assert.equal(permalink(linkedin, element), 'https://www.linkedin.com/feed/update/urn:li:activity:123/');
});

test('extracts YouTube lockup titles and classifies AI-related video titles', () => {
  const youtube = detect('www.youtube.com');
  const title = 'Build Your Own AI Software Factory with Claude Code';
  const element = {
    innerText: 'ZazenCodes 439 mil views 2 months ago',
    querySelector(selector) {
      if (selector === '.ytLockupMetadataViewModelTitle') return { textContent: title, getAttribute: () => null };
      return null;
    },
  };

  assert.match(youtube.postSelector, /ytd-video-card-renderer/);
  assert.match(youtube.postSelector, /ytd-grid-video-renderer/);
  assert.match(youtube.postSelector, /ytd-playlist-video-renderer/);
  assert.match(youtube.postSelector, /ytd-rich-grid-media/);
  const extracted = extractText(youtube, element);
  assert.match(extracted, /Claude Code/);
  assert.ok(classify(extracted).categories.includes('ai'));
});

test('extracts a YouTube title stored only in a title attribute', () => {
  const youtube = detect('youtube.com');
  const title = 'Build Your Own AI Software Factory with Claude Code';
  const element = {
    innerText: 'ZazenCodes 439 mil views 2 months ago',
    querySelector(selector) {
      if (selector === 'h3[title]') {
        return { textContent: '', getAttribute: (name) => name === 'title' ? title : null };
      }
      return null;
    },
  };

  const extracted = extractText(youtube, element);
  assert.match(extracted, /Claude Code/);
  assert.ok(classify(extracted).categories.includes('ai'));
});