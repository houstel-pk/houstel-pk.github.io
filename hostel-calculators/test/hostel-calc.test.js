import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  allocate,
  prorateRent,
  splitBill,
  occupancy,
  profitability,
  settleDeposit,
  lateFee,
  formatPKR,
  parseDate,
} from '../src/hostel-calc.js';

test('allocate always adds up to the total', () => {
  assert.deepEqual(allocate(100, [1, 1, 1]), [34, 33, 33]);
  assert.deepEqual(allocate(10, [0, 1]), [0, 10]);
  for (let total = 0; total < 500; total += 37) {
    const parts = allocate(total, [3, 7, 11, 13]);
    assert.equal(parts.reduce((a, b) => a + b, 0), total);
  }
  assert.throws(() => allocate(10, [0, 0]), RangeError);
  assert.throws(() => allocate(10.5, [1]), RangeError);
});

test('parseDate rejects impossible dates', () => {
  assert.throws(() => parseDate('2026-02-30'), RangeError);
  assert.throws(() => parseDate('30/01/2026'), TypeError);
  assert.equal(parseDate('2026-01-01'), Date.UTC(2026, 0, 1));
});

test('prorateRent: half of a 30-day month', () => {
  const r = prorateRent({ monthlyRent: 15000, from: '2026-11-16', to: '2026-11-30' });
  assert.equal(r.days, 15);
  assert.equal(r.amount, 7500);
});

test('prorateRent: a full month costs exactly the monthly rent', () => {
  const r = prorateRent({ monthlyRent: 15000, from: '2026-02-01', to: '2026-02-28' });
  assert.equal(r.amount, 15000);
  assert.equal(r.months[0].full, true);
});

test('prorateRent: across two months, each month priced by its own length', () => {
  const r = prorateRent({ monthlyRent: 31000, from: '2026-01-22', to: '2026-02-07' });
  // Jan: 10 of 31 days = 10,000. Feb: 7 of 28 days = 7,750.
  assert.equal(r.days, 17);
  assert.deepEqual(r.months.map((m) => m.amount), [10000, 7750]);
  assert.equal(r.amount, 17750);
});

test('prorateRent: the 30-day rule', () => {
  const r = prorateRent({ monthlyRent: 18000, from: '2026-01-01', to: '2026-01-10', method: 'thirty' });
  assert.equal(r.amount, 6000);
});

test('prorateRent: leap year February', () => {
  const r = prorateRent({ monthlyRent: 29000, from: '2028-02-01', to: '2028-02-01' });
  assert.equal(r.amount, 1000);
});

test('prorateRent: month parts add up to the total', () => {
  const r = prorateRent({ monthlyRent: 17333, from: '2026-03-17', to: '2026-06-03' });
  assert.equal(r.months.reduce((a, m) => a + m.amount, 0), r.amount);
  assert.equal(r.months.length, 4);
});

test('prorateRent: bad range', () => {
  assert.throws(() => prorateRent({ monthlyRent: 1000, from: '2026-02-02', to: '2026-02-01' }), RangeError);
});

test('splitBill equal: remainder goes to the first person, sum is exact', () => {
  const r = splitBill({ total: 10000, shares: [{ name: 'A' }, { name: 'B' }, { name: 'C' }] });
  assert.deepEqual(r.shares.map((s) => s.amount), [3334, 3333, 3333]);
});

test('splitBill by days stayed', () => {
  const r = splitBill({
    total: 9000,
    mode: 'days',
    shares: [
      { name: 'Ali', days: 30 },
      { name: 'Bilal', days: 15 },
    ],
  });
  assert.deepEqual(r.shares.map((s) => s.amount), [6000, 3000]);
});

test('splitBill by sub-meter units with common use shared by headcount', () => {
  const r = splitBill({
    total: 30000,
    mode: 'units',
    meterUnits: 600,
    shares: [
      { name: 'Room 1', units: 200, people: 2 },
      { name: 'Room 2', units: 300, people: 3 },
    ],
  });
  // 100 common units split 2:3 -> 40 and 60. Room 1 = 240/600, Room 2 = 360/600.
  assert.equal(r.commonUnits, 100);
  assert.equal(r.ratePerUnit, 50);
  assert.deepEqual(r.shares.map((s) => s.amount), [12000, 18000]);
  assert.deepEqual(r.shares.map((s) => s.perPerson), [6000, 6000]);
});

test('splitBill rejects a main meter lower than the sub-meters', () => {
  assert.throws(
    () => splitBill({ total: 1000, mode: 'units', meterUnits: 10, shares: [{ units: 20 }] }),
    RangeError,
  );
});

test('occupancy and vacancy loss', () => {
  const r = occupancy({ beds: 40, occupiedBeds: 34, rentPerBed: 15000 });
  assert.equal(r.occupancyRate, 0.85);
  assert.equal(r.monthlyRevenue, 510000);
  assert.equal(r.vacancyLoss, 90000);
  assert.equal(r.yearlyVacancyLoss, 1080000);
  assert.equal(r.revenuePerAvailableBed, 12750);
});

test('profitability and break-even', () => {
  const r = profitability({
    beds: 40,
    rentPerBed: 16000,
    occupancyRate: 0.8,
    fixedCosts: { buildingRent: 250000, salaries: 90000, other: 40000 },
    variableCostPerResident: 1500,
    setupCost: 1200000,
  });
  // 32 residents: revenue 512,000; costs 380,000 + 48,000 = 428,000; profit 84,000.
  assert.equal(r.monthlyRevenue, 512000);
  assert.equal(r.monthlyCosts, 428000);
  assert.equal(r.monthlyProfit, 84000);
  // break-even = 380,000 / 14,500 = 26.2 residents -> 27 beds.
  assert.equal(r.breakEvenBeds, 27);
  assert.equal(r.paybackMonths, 15);
});

test('profitability: no break-even when each resident loses money', () => {
  const r = profitability({ beds: 10, rentPerBed: 1000, occupancyRate: 1, fixedCosts: { a: 1 }, variableCostPerResident: 2000 });
  assert.equal(r.breakEvenBeds, null);
  assert.equal(r.paybackMonths, null);
});

test('settleDeposit refund and still owed', () => {
  assert.deepEqual(settleDeposit({ deposit: 20000, unpaidRent: 5000, damages: 2000 }), {
    deposit: 20000,
    deductions: 7000,
    refund: 13000,
    stillOwed: 0,
  });
  assert.equal(settleDeposit({ deposit: 5000, unpaidRent: 8000 }).stillOwed, 3000);
});

test('lateFee rules', () => {
  const base = { amount: 15000, dueDate: '2026-12-05', paidDate: '2026-12-12' };
  assert.equal(lateFee({ ...base, rule: 'flat', value: 500 }).fee, 500);
  assert.equal(lateFee({ ...base, rule: 'perDay', value: 100, graceDays: 2 }).fee, 500);
  assert.equal(lateFee({ ...base, rule: 'percent', value: 5 }).fee, 750);
  assert.equal(lateFee({ ...base, rule: 'perDay', value: 100, cap: 300 }).fee, 300);
  assert.equal(lateFee({ ...base, paidDate: '2026-12-05', rule: 'flat', value: 500 }).fee, 0);
});

test('formatPKR', () => {
  assert.equal(formatPKR(125000), 'Rs 125,000');
  assert.equal(formatPKR(-50.4), '-Rs 50');
});
