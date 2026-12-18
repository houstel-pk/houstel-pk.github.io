import { prorateRent, splitBill, formatPKR as rs } from './lib/hostel-calc.js';
import { CITIES, cityUrl, SEARCH_URL, CALCULATORS_URL, withUtm } from './lib/cities.js';

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// Inputs are remembered on this device only (localStorage of the extension page).
const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage blocked: still works */ } },
};

function localDate(offsetMonths = 0, endOfMonth = false) {
  const d = new Date();
  const t = endOfMonth ? new Date(d.getFullYear(), d.getMonth() + 1 + offsetMonths, 0) : d;
  return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
}

function open(url) {
  chrome.tabs.create({ url });
  window.close();
}

// Tabs
function show(tab) {
  document.querySelectorAll('nav button').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.tab === tab)));
  document.querySelectorAll('section[role=tabpanel]').forEach((s) => { s.hidden = s.id !== `tab-${tab}`; });
  store.set('tab', tab);
}
document.querySelectorAll('nav button').forEach((b) => b.addEventListener('click', () => show(b.dataset.tab)));
show(store.get('tab', 'find'));

// Links
const links = { search: SEARCH_URL, calculators: CALCULATORS_URL, home: withUtm('https://houstel.pk/') };
document.querySelectorAll('[data-open]').forEach((a) => a.addEventListener('click', (e) => {
  e.preventDefault();
  open(links[a.dataset.open]);
}));

// Find a hostel
const city = $('#city');
city.innerHTML = CITIES.map(([name, slug]) => `<option value="${slug}">${name}</option>`).join('');
const saved = store.get('find', { city: 'lahore', kind: 'all' });
city.value = saved.city;
document.querySelector(`input[name=kind][value=${saved.kind}]`).checked = true;
$('#find').addEventListener('submit', (e) => {
  e.preventDefault();
  const kind = new FormData(e.target).get('kind');
  store.set('find', { city: city.value, kind });
  open(cityUrl(city.value, kind));
});

// Generic live form
function live(form, out, render, key, skip = []) {
  const restore = store.get(key, null);
  if (restore) for (const [k, v] of Object.entries(restore)) if (form.elements[k] && !skip.includes(k)) form.elements[k].value = v;
  const run = () => {
    store.set(key, Object.fromEntries(new FormData(form)));
    try { out.innerHTML = render(form.elements); } catch (err) { out.innerHTML = `<span class="error">${esc(err.message)}</span>`; }
  };
  form.addEventListener('input', run);
  form.addEventListener('change', run);
  form.addEventListener('submit', (e) => e.preventDefault());
  run();
}

const n = (el) => Number(String(el.value).replace(/,/g, '').trim() || 0);

// Prorated rent
$('#r-from').value = localDate();
$('#r-to').value = localDate(0, true);
live($('#rent'), $('#rent-out'), (f) => {
  const r = prorateRent({ monthlyRent: n(f.rent), from: f.from.value, to: f.to.value, method: f.method.value });
  const rows = r.months.length > 1
    ? `<table>${r.months.map((m) => `<tr><td>${m.month}</td><td class="n">${m.days} days</td><td class="n">${rs(m.amount)}</td></tr>`).join('')}</table>`
    : '';
  return `<div class="muted">Rent for ${r.days} day${r.days === 1 ? '' : 's'}</div><div class="big">${rs(r.amount)}</div>${rows}`;
}, 'rent', ['from', 'to']);

// Split a bill
const hint = () => { $('#b-hint').textContent = { days: 'name, days', units: 'name, units', equal: 'name' }[$('#b-mode').value]; };
$('#b-mode').addEventListener('change', hint);
live($('#bill'), $('#bill-out'), (f) => {
  const mode = f.mode.value;
  const shares = f.rows.value.split('\n').map((l) => l.trim()).filter(Boolean).map((line, i) => {
    const [name, x] = line.split(/[,\t]/).map((s) => s.trim());
    const v = Number(x);
    if (mode !== 'equal' && !(v >= 0)) throw new Error(`Line ${i + 1}: add a number after the name, e.g. "${name || 'Ali'}, 30"`);
    return mode === 'units' ? { name, units: v } : mode === 'days' ? { name, days: v } : { name };
  });
  const r = splitBill({ total: Math.round(n(f.total)), shares, mode });
  return `<div class="muted">Each pays (adds up to ${rs(r.total)})</div>
    <table>${r.shares.map((s) => `<tr><td>${esc(s.name)}</td><td class="n">${rs(s.amount)}</td></tr>`).join('')}</table>`;
}, 'bill');
hint();
