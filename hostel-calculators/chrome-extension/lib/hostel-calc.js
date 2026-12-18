/**
 * hostel-calc: small, dependency-free calculators for hostels and shared rentals.
 *
 * Every money result is in whole currency units (rupees by default) and every split
 * adds back up to the exact total, so a hostel never over- or under-charges by a rupee.
 *
 * Dates are plain 'YYYY-MM-DD' strings and are handled in UTC, so the result is the
 * same in every timezone (no "saved a day early" surprises).
 *
 * MIT License. Made by Houstel.pk (https://houstel.pk).
 */

const DAY_MS = 86400000;

/** Parse 'YYYY-MM-DD' into a UTC timestamp at midnight. Throws on bad input. */
export function parseDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new TypeError(`Expected a date like 2026-01-31, got ${JSON.stringify(value)}`);
  }
  const [y, m, d] = value.split('-').map(Number);
  const t = Date.UTC(y, m - 1, d);
  const check = new Date(t);
  if (check.getUTCFullYear() !== y || check.getUTCMonth() !== m - 1 || check.getUTCDate() !== d) {
    throw new RangeError(`${value} is not a real calendar date`);
  }
  return t;
}

/** Format a UTC timestamp back to 'YYYY-MM-DD'. */
export function formatDate(t) {
  return new Date(t).toISOString().slice(0, 10);
}

/** Number of days in the month of a UTC timestamp. */
export function daysInMonth(t) {
  const d = new Date(t);
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
}

function assertNumber(name, value, { min = 0, integer = false } = {}) {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new TypeError(`${name} must be a number`);
  }
  if (value < min) throw new RangeError(`${name} must be at least ${min}`);
  if (integer && !Number.isInteger(value)) throw new RangeError(`${name} must be a whole number`);
}

/**
 * Split `total` into whole units in proportion to `weights`, using the largest
 * remainder method so the parts always add up to exactly `total`.
 * Ties on the remainder go to the earlier entry, so the result is deterministic.
 */
export function allocate(total, weights) {
  assertNumber('total', total, { integer: true });
  if (!Array.isArray(weights) || weights.length === 0) throw new RangeError('weights must be a non-empty array');
  weights.forEach((w, i) => assertNumber(`weights[${i}]`, w));
  const sum = weights.reduce((a, b) => a + b, 0);
  if (sum === 0) throw new RangeError('at least one weight must be above zero');

  const exact = weights.map((w) => (total * w) / sum);
  const parts = exact.map(Math.floor);
  let left = total - parts.reduce((a, b) => a + b, 0);
  const order = exact
    .map((x, i) => ({ i, frac: x - Math.floor(x) }))
    .sort((a, b) => b.frac - a.frac || a.i - b.i);
  for (let k = 0; left > 0; k++, left--) parts[order[k % order.length].i] += 1;
  return parts;
}

/**
 * Rent for part of a month, or for any stay that starts or ends mid-month.
 *
 * @param {object} o
 * @param {number} o.monthlyRent  rent for one full month
 * @param {string} o.from         first day charged, 'YYYY-MM-DD' (inclusive)
 * @param {string} o.to           last day charged, 'YYYY-MM-DD' (inclusive)
 * @param {'actual'|'thirty'} [o.method='actual']
 *   'actual': each month's days cost monthlyRent / days in that month (Feb days cost more than Jan days).
 *   'thirty': every day costs monthlyRent / 30, a common simple rule.
 * @returns {{days:number, amount:number, months:Array<{month:string, days:number, daysInMonth:number, full:boolean, amount:number}>}}
 */
export function prorateRent({ monthlyRent, from, to, method = 'actual' }) {
  assertNumber('monthlyRent', monthlyRent);
  if (method !== 'actual' && method !== 'thirty') throw new RangeError("method must be 'actual' or 'thirty'");
  const start = parseDate(from);
  const end = parseDate(to);
  if (end < start) throw new RangeError('to must be on or after from');

  const months = [];
  let cursor = start;
  while (cursor <= end) {
    const d = new Date(cursor);
    const dim = daysInMonth(cursor);
    const monthEnd = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), dim);
    const segEnd = Math.min(monthEnd, end);
    const days = Math.round((segEnd - cursor) / DAY_MS) + 1;
    const full = days === dim;
    const exact = full ? monthlyRent : method === 'actual' ? (monthlyRent * days) / dim : (monthlyRent * days) / 30;
    months.push({ month: formatDate(cursor).slice(0, 7), days, daysInMonth: dim, full, exact });
    cursor = segEnd + DAY_MS;
  }
  // Round once on the total, then share the rounding between months so they still add up.
  const amount = Math.round(months.reduce((a, m) => a + m.exact, 0));
  const parts = amount > 0 ? allocate(amount, months.map((m) => m.exact)) : months.map(() => 0);
  return {
    days: months.reduce((a, m) => a + m.days, 0),
    amount,
    months: months.map(({ exact, ...m }, i) => ({ ...m, amount: parts[i] })),
  };
}

/**
 * Split a shared bill (electricity, gas, internet, water) between people.
 *
 * @param {object} o
 * @param {number} o.total  bill amount, whole units
 * @param {Array<{name:string, days?:number, units?:number, people?:number}>} o.shares
 * @param {'equal'|'days'|'units'} [o.mode='equal']
 *   'equal': everyone pays the same.
 *   'days':  in proportion to days each person stayed in the billing period.
 *   'units': in proportion to each room's sub-meter units. If `meterUnits` (the main
 *            meter reading) is larger than the sub-meters added together, the difference
 *            is common use (corridors, motor, kitchen) and is shared by headcount.
 * @param {number} [o.meterUnits] main meter units for the period ('units' mode only)
 * @returns {{mode:string, total:number, commonUnits:number, ratePerUnit:number|null, shares:Array<{name:string, amount:number, perPerson:number}>}}
 */
export function splitBill({ total, shares, mode = 'equal', meterUnits }) {
  assertNumber('total', total, { integer: true });
  if (!Array.isArray(shares) || shares.length === 0) throw new RangeError('shares must be a non-empty array');
  const people = shares.map((s, i) => {
    const p = s.people ?? 1;
    assertNumber(`shares[${i}].people`, p, { min: 1, integer: true });
    return p;
  });

  let weights;
  let commonUnits = 0;
  let ratePerUnit = null;
  if (mode === 'equal') {
    weights = people;
  } else if (mode === 'days') {
    weights = shares.map((s, i) => {
      assertNumber(`shares[${i}].days`, s.days);
      return s.days * people[i];
    });
  } else if (mode === 'units') {
    const units = shares.map((s, i) => {
      assertNumber(`shares[${i}].units`, s.units);
      return s.units;
    });
    const subTotal = units.reduce((a, b) => a + b, 0);
    const main = meterUnits ?? subTotal;
    assertNumber('meterUnits', main);
    if (main < subTotal) throw new RangeError('meterUnits is less than the sub-meters added together; check the readings');
    if (main === 0) throw new RangeError('no units were used');
    commonUnits = main - subTotal;
    const headcount = people.reduce((a, b) => a + b, 0);
    weights = units.map((u, i) => u + (commonUnits * people[i]) / headcount);
    ratePerUnit = total / main;
  } else {
    throw new RangeError("mode must be 'equal', 'days' or 'units'");
  }

  const amounts = allocate(total, weights);
  return {
    mode,
    total,
    commonUnits,
    ratePerUnit,
    shares: shares.map((s, i) => ({
      name: s.name ?? `Share ${i + 1}`,
      amount: amounts[i],
      perPerson: Math.round(amounts[i] / people[i]),
    })),
  };
}

/**
 * Occupancy and the money that empty beds cost.
 * @param {{beds:number, occupiedBeds:number, rentPerBed:number}} o
 */
export function occupancy({ beds, occupiedBeds, rentPerBed }) {
  assertNumber('beds', beds, { min: 1, integer: true });
  assertNumber('occupiedBeds', occupiedBeds, { integer: true });
  assertNumber('rentPerBed', rentPerBed);
  if (occupiedBeds > beds) throw new RangeError('occupiedBeds cannot be more than beds');
  const rate = occupiedBeds / beds;
  const revenue = Math.round(occupiedBeds * rentPerBed);
  const potential = Math.round(beds * rentPerBed);
  return {
    occupancyRate: rate,
    emptyBeds: beds - occupiedBeds,
    monthlyRevenue: revenue,
    potentialRevenue: potential,
    vacancyLoss: potential - revenue,
    yearlyVacancyLoss: (potential - revenue) * 12,
    revenuePerAvailableBed: Math.round(revenue / beds),
  };
}

/**
 * Monthly profit and break-even for a hostel.
 *
 * @param {object} o
 * @param {number} o.beds
 * @param {number} o.rentPerBed          monthly rent of one bed
 * @param {number} o.occupancyRate       0..1, share of beds that are filled on average
 * @param {Object<string, number>} o.fixedCosts   monthly costs that do not change with residents
 *        (building rent, salaries, internet, maintenance...)
 * @param {number} [o.variableCostPerResident=0]  monthly cost that grows with each resident (food, utilities)
 * @param {number} [o.otherIncomePerResident=0]   e.g. mess charge, laundry
 * @param {number} [o.setupCost=0]       one-time cost (advance, furniture, renovation) for payback
 */
export function profitability({
  beds,
  rentPerBed,
  occupancyRate,
  fixedCosts,
  variableCostPerResident = 0,
  otherIncomePerResident = 0,
  setupCost = 0,
}) {
  assertNumber('beds', beds, { min: 1, integer: true });
  assertNumber('rentPerBed', rentPerBed);
  assertNumber('occupancyRate', occupancyRate);
  if (occupancyRate > 1) throw new RangeError('occupancyRate is a share between 0 and 1');
  assertNumber('variableCostPerResident', variableCostPerResident);
  assertNumber('otherIncomePerResident', otherIncomePerResident);
  assertNumber('setupCost', setupCost);
  const fixed = Object.entries(fixedCosts ?? {}).reduce((sum, [k, v]) => {
    assertNumber(`fixedCosts.${k}`, v);
    return sum + v;
  }, 0);

  const residents = beds * occupancyRate;
  const marginPerResident = rentPerBed + otherIncomePerResident - variableCostPerResident;
  const revenue = residents * (rentPerBed + otherIncomePerResident);
  const costs = fixed + residents * variableCostPerResident;
  const profit = revenue - costs;

  const breakEvenResidents = marginPerResident > 0 ? fixed / marginPerResident : Infinity;
  return {
    residents: Math.round(residents * 10) / 10,
    monthlyRevenue: Math.round(revenue),
    monthlyCosts: Math.round(costs),
    fixedCosts: Math.round(fixed),
    monthlyProfit: Math.round(profit),
    yearlyProfit: Math.round(profit * 12),
    profitMargin: revenue > 0 ? profit / revenue : 0,
    breakEvenBeds: Number.isFinite(breakEvenResidents) ? Math.ceil(breakEvenResidents - 1e-9) : null,
    breakEvenOccupancy: Number.isFinite(breakEvenResidents) ? breakEvenResidents / beds : null,
    paybackMonths: setupCost > 0 && profit > 0 ? Math.ceil(setupCost / profit) : null,
  };
}

/**
 * What is left of a security deposit when a resident leaves.
 * A positive `refund` is paid back; a positive `stillOwed` is what the resident still has to pay.
 */
export function settleDeposit({ deposit, unpaidRent = 0, unpaidBills = 0, damages = 0, otherDeductions = 0 }) {
  for (const [k, v] of Object.entries({ deposit, unpaidRent, unpaidBills, damages, otherDeductions })) assertNumber(k, v);
  const deductions = unpaidRent + unpaidBills + damages + otherDeductions;
  const balance = Math.round(deposit - deductions);
  return {
    deposit: Math.round(deposit),
    deductions: Math.round(deductions),
    refund: Math.max(balance, 0),
    stillOwed: Math.max(-balance, 0),
  };
}

/**
 * Late fee on a payment made after its due date.
 *
 * @param {object} o
 * @param {number} o.amount     amount that was due
 * @param {string} o.dueDate    'YYYY-MM-DD'
 * @param {string} o.paidDate   'YYYY-MM-DD'
 * @param {number} [o.graceDays=0]   days after the due date with no fee
 * @param {'flat'|'perDay'|'percent'} o.rule
 * @param {number} o.value      flat fee, fee per late day, or percent of amount
 * @param {number} [o.cap]      highest fee allowed
 */
export function lateFee({ amount, dueDate, paidDate, graceDays = 0, rule, value, cap }) {
  assertNumber('amount', amount);
  assertNumber('graceDays', graceDays, { integer: true });
  assertNumber('value', value);
  const daysLate = Math.max(0, Math.round((parseDate(paidDate) - parseDate(dueDate)) / DAY_MS));
  const chargeable = Math.max(0, daysLate - graceDays);
  let fee = 0;
  if (chargeable > 0) {
    if (rule === 'flat') fee = value;
    else if (rule === 'perDay') fee = value * chargeable;
    else if (rule === 'percent') fee = (amount * value) / 100;
    else throw new RangeError("rule must be 'flat', 'perDay' or 'percent'");
  } else if (!['flat', 'perDay', 'percent'].includes(rule)) {
    throw new RangeError("rule must be 'flat', 'perDay' or 'percent'");
  }
  if (cap !== undefined) {
    assertNumber('cap', cap);
    fee = Math.min(fee, cap);
  }
  fee = Math.round(fee);
  return { daysLate, chargeableDays: chargeable, fee, totalDue: Math.round(amount) + fee };
}

/** Format a number as rupees, e.g. 'Rs 125,000'. */
export function formatPKR(n) {
  const sign = n < 0 ? '-' : '';
  return `${sign}Rs ${Math.round(Math.abs(n)).toLocaleString('en-US')}`;
}
