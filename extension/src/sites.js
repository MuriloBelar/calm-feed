(function (root) {
  const sites = [
    {
      id: 'x',
      hosts: ['x.com', 'twitter.com'],
      postSelector: 'article[data-testid="tweet"], article[role="article"], main article',
      outermostOnly: true,
      textSelectors: [
        '[data-testid="tweetText"]',
        'div[dir="auto"].whitespace-pre-wrap',
        '[data-testid="card.wrapper"]',
      ],
      permalinkSelector: 'a[href*="/status/"]',
      permalinkAncestorSelector: '[data-href*="/status/"]',
    },
    {
      id: 'linkedin',
      hosts: ['linkedin.com'],
      postSelector: [
        '[data-testid="mainFeed"] [role="listitem"]',
        '[role="listitem"]:has([data-testid="expandable-text-box"])',
        '[data-urn^="urn:li:activity:"]',
        '[data-id^="urn:li:activity:"]',
        'main article',
        'main [role="article"]',
        'div.feed-shared-update-v2',
        'article.comments-comment-entity',
        'article.comments-comment-item',
      ].join(', '),
      outermostOnly: true,
      permalinkSelector: 'a[href*="/feed/update/"] , a[href*="/posts/"], a[href*="urn:li:activity:"]',
      textSelectors: [
        '[data-testid="expandable-text-box"]',
        '.update-components-text',
        '.feed-shared-inline-show-more-text',
        '.update-components-article__title',
        '.comments-comment-item__main-content',
        '.comments-comment-entity__content',
      ],
    },
    {
      id: 'reddit',
      hosts: ['reddit.com'],
      postSelector: 'shreddit-post, shreddit-comment, div.thing[data-fullname]',
      attributes: ['post-title'],
      permalinkSelector: 'a[href*="/comments/"]',
      textSelectors: [
        '[slot="title"]',
        '[slot="text-body"]',
        '[slot="comment"]',
        'a.title',
        '.usertext-body',
      ],
    },
    {
      id: 'youtube',
      hosts: ['youtube.com'],
      postSelector: [
        'ytd-rich-item-renderer',
        'ytd-video-card-renderer',
        'ytd-grid-video-renderer',
        'ytd-playlist-video-renderer',
        'ytd-rich-grid-media',
        'ytd-video-renderer',
        'ytd-compact-video-renderer',
        'ytd-reel-item-renderer',
        'ytd-comment-thread-renderer',
        'ytd-post-renderer',
        'yt-lockup-view-model',
        'ytm-rich-item-renderer',
        'ytm-video-with-context-renderer',
        'ytm-compact-video-renderer',
        'ytm-comment-thread-renderer',
      ].join(', '),
      permalinkSelector: 'a#video-title, a#video-title-link, a[href*="watch?v="], a[href*="/shorts/"]',
      textSelectors: [
        '#video-title',
        '.ytLockupMetadataViewModelTitle',
        'h3[title]',
        'a#video-title-link',
        'yt-formatted-string#video-title',
        '.yt-lockup-metadata-view-model__title',
        '.yt-lockup-metadata-view-model-wiz__title',
        '#description-text',
        '#content-text',
        '.media-item-headline',
        '.comment-text',
        '#post-text',
      ],
      attributeSelectors: [
        ['.ytLockupMetadataViewModelTitle', 'title'],
        ['h3[title]', 'title'],
        ['a#video-title-link', 'title'],
        ['a#video-title-link', 'aria-label'],
        ['yt-formatted-string#video-title', 'title'],
        ['yt-formatted-string#video-title', 'aria-label'],
      ],
    },
  ];

  function detect(hostname) {
    return sites.find((site) => site.hosts.some((host) => hostname === host || hostname.endsWith(`.${host}`))) || null;
  }

  function extractText(site, element) {
    const parts = [];

    for (const attribute of site.attributes || []) {
      const value = element.getAttribute(attribute);
      if (value) parts.push(value);
    }
    for (const selector of site.textSelectors) {
      const match = element.querySelector(selector);
      const value = match && (match.textContent || match.getAttribute('title') || match.getAttribute('aria-label'));
      if (value) parts.push(value);
    }

    for (const [selector, attribute] of site.attributeSelectors || []) {
      const match = element.querySelector(selector);
      const value = match && match.getAttribute(attribute);
      if (value) parts.push(value);
    }

    const extracted = [...new Set(parts.map((part) => part.replace(/\s+/g, ' ').trim()).filter(Boolean))]
      .join('\n')
      .slice(0, 3000);
    if (extracted.length >= 12) return extracted;

    const fallback = element.innerText || element.textContent || '';
    return [...new Set([extracted, fallback].map((part) => part.replace(/\s+/g, ' ').trim()).filter(Boolean))]
      .join('\n')
      .slice(0, 3000);
  }

  function isNestedPost(site, element, candidates) {
    if (!site.outermostOnly || !candidates) return false;
    let ancestor = element.parentElement;
    while (ancestor) {
      if (candidates.has(ancestor)) return true;
      ancestor = ancestor.parentElement;
    }
    return false;
  }

  function absoluteUrl(value) {
    if (!value) return '';
    try {
      return new URL(value, globalThis.location && globalThis.location.href).href;
    } catch {
      return value;
    }
  }

  function permalink(site, element) {
    if (!element || !element.querySelector) return '';
    const link = site.permalinkSelector && element.querySelector(site.permalinkSelector);
    if (link) {
      const href = link.href || (link.getAttribute && link.getAttribute('href'));
      if (href) return absoluteUrl(href);
    }
    if (site.permalinkAncestorSelector && element.closest) {
      const wrapper = element.closest(site.permalinkAncestorSelector);
      const href = wrapper && wrapper.getAttribute('data-href');
      if (href) return absoluteUrl(href);
    }
    return '';
  }

  const exported = { sites, detect, extractText, isNestedPost, permalink };
  if (typeof module !== 'undefined' && module.exports) module.exports = exported;
  root.CalmFeedSites = exported;
})(globalThis);
