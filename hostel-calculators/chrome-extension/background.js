import { CITIES, cityUrl, parseQuery, SEARCH_URL } from './lib/cities.js';

const label = (name, kind) => (kind === 'all' ? `Hostels in ${name}` : `${kind === 'boys' ? 'Boys' : 'Girls'} hostels in ${name}`);
const escapeXml = (s) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[c]);

chrome.omnibox.setDefaultSuggestion({ description: 'Find hostels on Houstel.pk: type a city, e.g. "girls lahore"' });

chrome.omnibox.onInputChanged.addListener((text, suggest) => {
  const q = parseQuery(text);
  const matches = q ? [q] : [];
  if (!q && text.trim()) {
    const t = text.trim().toLowerCase();
    for (const [name, slug] of CITIES) if (name.toLowerCase().includes(t)) matches.push({ name, slug, kind: 'all' });
  }
  const out = [];
  for (const m of matches.slice(0, 3)) {
    for (const kind of m.kind === 'all' ? ['all', 'boys', 'girls'] : [m.kind]) {
      out.push({ content: cityUrl(m.slug, kind), description: escapeXml(label(m.name, kind)) });
    }
  }
  suggest(out.slice(0, 6));
});

chrome.omnibox.onInputEntered.addListener((text, disposition) => {
  let url;
  if (/^https:\/\/houstel\.pk\//.test(text)) url = text;
  else {
    const q = parseQuery(text);
    url = q ? cityUrl(q.slug, q.kind) : SEARCH_URL;
  }
  if (disposition === 'currentTab') chrome.tabs.update({ url });
  else chrome.tabs.create({ url, active: disposition === 'newForegroundTab' });
});
