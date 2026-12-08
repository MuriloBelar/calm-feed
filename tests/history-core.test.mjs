import assert from 'node:assert/strict';
import test from 'node:test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { makeRecord, mergeRecord, summarize, toCSV, toJSONL } = require('../extension/src/history-core.js');

test('records have a stable key for the same site and normalized text', () => {
  const first = makeRecord({ site: 'reddit', text: 'A useful post\nwith details' }, '2026-01-02T03:04:05.000Z');
  const second = makeRecord({ site: 'reddit', text: ' a useful post with   details ' }, '2026-01-03T03:04:05.000Z');
  const otherSite = makeRecord({ site: 'x', text: 'A useful post with details' }, '2026-01-02T03:04:05.000Z');

  assert.equal(first.key, second.key);
  assert.notEqual(first.key, otherSite.key);
});

test('repeat sightings merge into one record and retain its first seen time', () => {
  const first = makeRecord({ site: 'linkedin', text: 'A filtered post', categories: ['hate'], layer: 'keywords' }, '2026-01-02T03:04:05.000Z');
  const repeated = mergeRecord(first, {
    ...makeRecord({ site: 'linkedin', text: 'A filtered post', categories: ['ragebait'], layer: 'llm' }, '2026-01-04T03:04:05.000Z'),
  });

  assert.equal(repeated.sightings, 2);
  assert.equal(repeated.firstSeen, '2026-01-02T03:04:05.000Z');
  assert.equal(repeated.lastSeen, '2026-01-04T03:04:05.000Z');
  assert.deepEqual(repeated.categories.sort(), ['hate', 'ragebait']);
});

test('summarizes records by category, site, layer, day and top terms', () => {
  const records = [
    makeRecord({ site: 'reddit', text: 'Hateful comment with anger', categories: ['hate', 'ragebait'], layer: 'keywords' }, '2026-01-02T03:04:05.000Z'),
    makeRecord({ site: 'x', text: 'Anger about a hateful post', categories: ['hate'], layer: 'llm' }, '2026-01-03T03:04:05.000Z'),
  ];
  records[0].sightings = 3;
  records[0].revealed = true;

  const result = summarize(records);
  assert.equal(result.totals.records, 2);
  assert.equal(result.totals.sightings, 4);
  assert.equal(result.totals.revealed, 1);
  assert.deepEqual(result.byCategory.find((entry) => entry.label === 'hate'), { label: 'hate', count: 4 });
  assert.ok(result.bySite.some((entry) => entry.label === 'reddit' && entry.count === 3));
  assert.ok(result.byLayer.some((entry) => entry.label === 'llm' && entry.count === 1));
  assert.equal(result.byDay.length, 2);
  assert.ok(result.topTerms.some((entry) => entry.term === 'anger'));
});

test('exports CSV with escaping and JSONL that round-trips records', () => {
  const record = makeRecord({ site: 'x', text: 'A post, with "quotes"\nand a newline', categories: ['hate'], layer: 'keywords' }, '2026-01-02T03:04:05.000Z');
  const csv = toCSV([record]);
  const jsonl = toJSONL([record]);

  assert.match(csv, /"A post, with ""quotes""\nand a newline"/);
  assert.deepEqual(JSON.parse(jsonl), record);
});