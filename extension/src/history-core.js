(function (root, factory) {
  const historyCore = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = historyCore;
  root.CalmFeedHistory = historyCore;
})(globalThis, function () {
  const csvColumns = [
    'key', 'site', 'firstSeen', 'lastSeen', 'sightings', 'categories', 'score', 'layer', 'mode',
    'revealed', 'pageUrl', 'permalink', 'text', 'revealedAt',
  ];
  const stopWords = new Set([
    'about', 'after', 'again', 'also', 'and', 'are', 'because', 'been', 'before', 'being', 'between',
    'but', 'can', 'could', 'did', 'does', 'for', 'from', 'have', 'here', 'into', 'just', 'more', 'most',
    'not', 'our', 'out', 'over', 'should', 'some', 'than', 'that', 'the', 'their', 'them', 'there',
    'these', 'they', 'this', 'those', 'through', 'too', 'under', 'very', 'was', 'were', 'what', 'when',
    'where', 'which', 'who', 'will', 'with', 'would', 'you', 'your',
  ]);

  function timestamp(value) {
    const date = value instanceof Date ? value : new Date(value || Date.now());
    return Number.isNaN(date.getTime()) ? new Date().toISOString() : date.toISOString();
  }

  function normalizeText(text) {
    return String(text || '').trim().replace(/\s+/g, ' ').toLowerCase();
  }

  function hash(text) {
    let first = 0x811c9dc5;
    let second = 0x9e3779b9;
    for (let index = 0; index < text.length; index += 1) {
      const code = text.charCodeAt(index);
      first = Math.imul(first ^ code, 0x01000193);
      second = Math.imul(second ^ code, 0x85ebca6b);
    }
    return `${(first >>> 0).toString(16).padStart(8, '0')}${(second >>> 0).toString(16).padStart(8, '0')}`;
  }

  function makeRecord(data = {}, now = new Date()) {
    const site = String(data.site || 'unknown');
    const text = String(data.text || '').slice(0, 3000);
    const seenAt = timestamp(now);
    const score = Number(data.score);
    return {
      key: `${site}:${hash(normalizeText(text))}`,
      site,
      pageUrl: String(data.pageUrl || ''),
      permalink: String(data.permalink || ''),
      text,
      categories: [...new Set((Array.isArray(data.categories) ? data.categories : []).map(String))],
      score: Number.isFinite(score) ? score : 0,
      layer: String(data.layer || 'unknown'),
      mode: data.mode === 'blur' ? 'blur' : 'hide',
      firstSeen: seenAt,
      lastSeen: seenAt,
      sightings: 1,
      revealed: false,
      revealedAt: null,
    };
  }

  function mergeRecord(existing, incoming) {
    return Object.assign({}, existing, incoming, {
      key: existing.key,
      firstSeen: existing.firstSeen,
      lastSeen: incoming.lastSeen || existing.lastSeen,
      sightings: (Number(existing.sightings) || 1) + (Number(incoming.sightings) || 1),
      categories: [...new Set([...(existing.categories || []), ...(incoming.categories || [])])],
      score: Math.max(Number(existing.score) || 0, Number(incoming.score) || 0),
      revealed: existing.revealed === true || incoming.revealed === true,
      revealedAt: existing.revealedAt || incoming.revealedAt || null,
    });
  }

  function groupedCounts(entries) {
    return [...entries.entries()]
      .map(([label, count]) => ({ label, count }))
      .sort((left, right) => right.count - left.count || left.label.localeCompare(right.label));
  }

  function summarize(records = []) {
    const byCategory = new Map();
    const bySite = new Map();
    const byLayer = new Map();
    const byDay = new Map();
    const terms = new Map();
    let sightings = 0;
    let revealed = 0;

    for (const record of records) {
      const weight = Math.max(1, Number(record.sightings) || 1);
      sightings += weight;
      if (record.revealed) revealed += 1;
      bySite.set(record.site || 'unknown', (bySite.get(record.site || 'unknown') || 0) + weight);
      byLayer.set(record.layer || 'unknown', (byLayer.get(record.layer || 'unknown') || 0) + weight);
      for (const category of new Set(record.categories || [])) {
        byCategory.set(category, (byCategory.get(category) || 0) + weight);
      }

      const day = String(record.firstSeen || '').slice(0, 10) || 'unknown';
      byDay.set(day, (byDay.get(day) || 0) + 1);
      for (const term of normalizeText(record.text).match(/[\p{L}\p{N}]{3,}/gu) || []) {
        if (stopWords.has(term)) continue;
        terms.set(term, (terms.get(term) || 0) + weight);
      }
    }

    return {
      totals: { records: records.length, sightings, revealed },
      byCategory: groupedCounts(byCategory),
      bySite: groupedCounts(bySite),
      byLayer: groupedCounts(byLayer),
      byDay: [...byDay.entries()].map(([day, count]) => ({ day, count })).sort((a, b) => a.day.localeCompare(b.day)),
      topTerms: [...terms.entries()]
        .map(([term, count]) => ({ term, count }))
        .sort((a, b) => b.count - a.count || a.term.localeCompare(b.term))
        .slice(0, 20),
    };
  }

  function csvValue(value) {
    const text = Array.isArray(value) ? value.join('|') : String(value ?? '');
    return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  }

  function toCSV(records = []) {
    return [csvColumns.join(','), ...records.map((record) => csvColumns.map((column) => csvValue(record[column])).join(','))].join('\r\n');
  }

  function toJSONL(records = []) {
    return records.map((record) => JSON.stringify(record)).join('\n');
  }

  return { makeRecord, mergeRecord, summarize, toCSV, toJSONL };
});