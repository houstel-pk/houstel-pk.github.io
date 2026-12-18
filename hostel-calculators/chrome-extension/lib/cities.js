// Cities with hostel pages on Houstel.pk (slug = URL part).
export const CITIES = [
  ['Lahore', 'lahore'], ['Islamabad', 'islamabad'], ['Karachi', 'karachi'], ['Rawalpindi', 'rawalpindi'],
  ['Multan', 'multan'], ['Faisalabad', 'faisalabad'], ['Peshawar', 'peshawar'], ['Hyderabad', 'hyderabad'],
  ['Bahawalpur', 'bahawalpur'], ['Sargodha', 'sargodha'], ['Abbottabad', 'abbottabad'], ['Sukkur', 'sukkur'],
  ['Gujranwala', 'gujranwala'], ['Sialkot', 'sialkot'], ['Quetta', 'quetta'], ['Dera Ghazi Khan', 'dera-ghazi-khan'],
];

const UTM = 'utm_source=chrome-extension&utm_medium=referral&utm_campaign=hostel-calc';
export const withUtm = (url) => url + (url.includes('?') ? '&' : '?') + UTM;

/** 'all' | 'boys' | 'girls' -> Houstel.pk city list URL. */
export function cityUrl(slug, kind = 'all') {
  const page = kind === 'boys' ? 'boys-hostels' : kind === 'girls' ? 'girls-hostels' : 'hostels';
  return withUtm(`https://houstel.pk/pakistan/${slug}/${page}`);
}

export const SEARCH_URL = withUtm('https://houstel.pk/ai-search-results');
export const CALCULATORS_URL = 'https://houstel-pk.github.io/hostel-calculators/';

/** Read free text like "girls lahore" or "isb boys" into { slug, name, kind } (or null). */
export function parseQuery(text) {
  const t = text.toLowerCase();
  const kind = /\bgirl|\bfemale|\bwomen|\bladies/.test(t) ? 'girls' : /\bboy|\bmale\b|\bmen\b/.test(t) ? 'boys' : 'all';
  const words = t.replace(/\b(girls?|boys?|female|male|women|men|ladies|hostels?|in|near|for)\b/g, ' ').trim();
  const alias = { isb: 'islamabad', khi: 'karachi', lhr: 'lahore', pindi: 'rawalpindi', rwp: 'rawalpindi', fsd: 'faisalabad', psh: 'peshawar', dgk: 'dera-ghazi-khan' };
  const key = alias[words] ?? words;
  if (!key) return null;
  const hit = CITIES.find(([name, slug]) => slug === key || name.toLowerCase().startsWith(key) || slug.startsWith(key.replace(/\s+/g, '-')));
  return hit ? { name: hit[0], slug: hit[1], kind } : null;
}
