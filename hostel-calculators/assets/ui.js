import {
  prorateRent,
  splitBill,
  occupancy,
  profitability,
  settleDeposit,
  lateFee,
  formatPKR as rs,
} from '../src/hostel-calc.js';

const $ = (sel, root = document) => root.querySelector(sel);
const num = (name, form) => {
  const v = form.elements[name]?.value.replace(/,/g, '').trim();
  return v === '' || v === undefined ? 0 : Number(v);
};
const pct = (x) => `${(x * 100).toFixed(1).replace(/\.0$/, '')}%`;
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const dl = (pairs) => `<dl>${pairs.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl>`;

function today(offsetDays = 0) {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  // Local calendar date, not toISOString (which would shift a day in UTC+ zones).
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Re-run `render` whenever the form changes; show errors instead of results. */
function live(form, out, render) {
  const run = () => {
    try {
      out.innerHTML = render(form);
    } catch (e) {
      out.innerHTML = `<p class="error">${esc(e.message)}</p>`;
    }
  };
  form.addEventListener('input', run);
  form.addEventListener('change', run);
  form.addEventListener('submit', (e) => e.preventDefault());
  run();
  return run;
}

const pages = {
  proration(form, out) {
    if (!form.elements.from.value) form.elements.from.value = today();
    if (!form.elements.to.value) {
      const d = new Date();
      const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
      form.elements.to.value = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${last}`;
    }
    live(form, out, (f) => {
      const r = prorateRent({
        monthlyRent: num('rent', f),
        from: f.elements.from.value,
        to: f.elements.to.value,
        method: f.elements.method.value,
      });
      const rows = r.months
        .map((m) => `<tr><td>${m.month}</td><td class="n">${m.days} of ${m.daysInMonth}${m.full ? ' (full)' : ''}</td><td class="n">${rs(m.amount)}</td></tr>`)
        .join('');
      return `<p class="note">Rent to charge</p><p class="big">${rs(r.amount)}</p>
        <p class="note">for ${r.days} day${r.days === 1 ? '' : 's'}</p>
        <table><thead><tr><th>Month</th><th class="n">Days</th><th class="n">Rent</th></tr></thead><tbody>${rows}</tbody></table>`;
    });
  },

  bills(form, out) {
    const list = $('#people');
    const tpl = $('#person-row');
    const unitsOnly = () => form.elements.mode.value === 'units';
    const daysOnly = () => form.elements.mode.value === 'days';
    const sync = () => {
      $('#meter-wrap').hidden = !unitsOnly();
      $('#col-head-x').textContent = unitsOnly() ? 'Units' : daysOnly() ? 'Days stayed' : '';
      list.querySelectorAll('.r').forEach((row) => {
        row.querySelector('[name=x]').hidden = !(unitsOnly() || daysOnly());
      });
    };
    const add = (name = '', x = '', people = '1') => {
      const row = tpl.content.firstElementChild.cloneNode(true);
      row.querySelector('[name=pname]').value = name;
      row.querySelector('[name=x]').value = x;
      row.querySelector('[name=people]').value = people;
      row.querySelector('button').addEventListener('click', () => {
        if (list.children.length > 1) row.remove();
        run();
      });
      list.appendChild(row);
      sync();
    };
    $('#add').addEventListener('click', () => {
      add(`Room ${list.children.length + 1}`);
      run();
    });
    form.elements.mode.addEventListener('change', sync);
    add('Room 1', '120', '2');
    add('Room 2', '90', '3');
    add('Room 3', '150', '2');
    const run = live(form, out, (f) => {
      const mode = f.elements.mode.value;
      const shares = [...list.querySelectorAll('.r')].map((row, i) => {
        const x = Number(row.querySelector('[name=x]').value || 0);
        const s = { name: row.querySelector('[name=pname]').value || `Room ${i + 1}`, people: Number(row.querySelector('[name=people]').value || 1) };
        if (mode === 'units') s.units = x;
        if (mode === 'days') s.days = x;
        return s;
      });
      const meter = f.elements.meter.value === '' ? undefined : num('meter', f);
      const r = splitBill({ total: Math.round(num('total', f)), shares, mode, meterUnits: mode === 'units' ? meter : undefined });
      const rows = r.shares
        .map((s, i) => `<tr><td>${esc(s.name)}</td><td class="n">${shares[i].people}</td><td class="n">${rs(s.amount)}</td><td class="n">${rs(s.perPerson)}</td></tr>`)
        .join('');
      const extra = mode === 'units'
        ? dl([
            ['Rate per unit', `Rs ${r.ratePerUnit.toFixed(2)}`],
            ['Common units (shared by headcount)', r.commonUnits.toLocaleString('en-US')],
          ])
        : '';
      return `<p class="note">Total split</p><p class="big">${rs(r.total)}</p>${extra}
        <table><thead><tr><th>Room / person</th><th class="n">People</th><th class="n">Pays</th><th class="n">Each</th></tr></thead><tbody>${rows}</tbody></table>
        <p class="note">The shares add up to the bill exactly; any leftover rupee goes to the first rows.</p>`;
    });
    sync();
  },

  occupancy(form, out) {
    live(form, out, (f) => {
      const r = occupancy({ beds: num('beds', f), occupiedBeds: num('occupied', f), rentPerBed: num('rent', f) });
      return `<p class="note">Occupancy</p><p class="big">${pct(r.occupancyRate)}</p>${dl([
        ['Empty beds', r.emptyBeds],
        ['Rent coming in each month', rs(r.monthlyRevenue)],
        ['Rent if every bed was full', rs(r.potentialRevenue)],
        ['Lost to empty beds each month', rs(r.vacancyLoss)],
        ['Lost to empty beds in a year', rs(r.yearlyVacancyLoss)],
        ['Rent per available bed', rs(r.revenuePerAvailableBed)],
      ])}`;
    });
  },

  profit(form, out) {
    const city = form.elements.city;
    city.addEventListener('change', () => {
      if (city.value) form.elements.rent.value = city.value;
    });
    live(form, out, (f) => {
      const r = profitability({
        beds: num('beds', f),
        rentPerBed: num('rent', f),
        occupancyRate: Math.min(num('occ', f), 100) / 100,
        fixedCosts: {
          buildingRent: num('building', f),
          salaries: num('salaries', f),
          utilities: num('utilities', f),
          other: num('other', f),
        },
        variableCostPerResident: num('perResident', f),
        otherIncomePerResident: num('extraIncome', f),
        setupCost: num('setup', f),
      });
      const good = r.monthlyProfit >= 0;
      return `<p class="note">Monthly ${good ? 'profit' : 'loss'}</p>
        <p class="big ${good ? 'good' : 'bad'}">${rs(r.monthlyProfit)}</p>${dl([
          ['Residents on average', r.residents],
          ['Income each month', rs(r.monthlyRevenue)],
          ['Costs each month', rs(r.monthlyCosts)],
          ['Profit margin', pct(r.profitMargin)],
          ['Yearly profit', rs(r.yearlyProfit)],
          ['Beds to fill to break even', r.breakEvenBeds === null ? 'never at this rent' : `${r.breakEvenBeds} beds (${pct(r.breakEvenOccupancy)} full)`],
          ['Months to earn back the setup cost', r.paybackMonths === null ? 'n/a' : r.paybackMonths],
        ])}`;
    });
  },

  deposit(form, out) {
    live(form, out, (f) => {
      const r = settleDeposit({
        deposit: num('deposit', f),
        unpaidRent: num('rent', f),
        unpaidBills: num('bills', f),
        damages: num('damages', f),
        otherDeductions: num('other', f),
      });
      const owes = r.stillOwed > 0;
      return `<p class="note">${owes ? 'Resident still owes' : 'Refund to the resident'}</p>
        <p class="big ${owes ? 'bad' : 'good'}">${rs(owes ? r.stillOwed : r.refund)}</p>${dl([
          ['Deposit held', rs(r.deposit)],
          ['Total deductions', rs(r.deductions)],
        ])}<p class="note">Give the resident a written list of each deduction with the refund.</p>`;
    });
  },

  latefee(form, out) {
    if (!form.elements.due.value) form.elements.due.value = today(-7);
    if (!form.elements.paid.value) form.elements.paid.value = today();
    live(form, out, (f) => {
      const capRaw = f.elements.cap.value.trim();
      const r = lateFee({
        amount: num('amount', f),
        dueDate: f.elements.due.value,
        paidDate: f.elements.paid.value,
        graceDays: num('grace', f),
        rule: f.elements.rule.value,
        value: num('value', f),
        cap: capRaw === '' ? undefined : Number(capRaw),
      });
      return `<p class="note">Late fee</p><p class="big ${r.fee ? 'bad' : 'good'}">${rs(r.fee)}</p>${dl([
        ['Days late', r.daysLate],
        ['Days charged (after grace)', r.chargeableDays],
        ['Total to collect', rs(r.totalDue)],
      ])}`;
    });
  },
};

const which = document.body.dataset.calc;
if (pages[which]) pages[which]($('#f'), $('#out'));
