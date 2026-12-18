# Hostel Calculators

Free, open-source calculators for hostels and shared rentals, and the small JavaScript
library behind them.

**Use them online:** https://houstel-pk.github.io/hostel-calculators/

| Calculator | What it answers |
|---|---|
| [Prorated rent](https://houstel-pk.github.io/hostel-calculators/rent-proration.html) | Rent for a part month when someone moves in or out mid-month |
| [Electricity bill splitter](https://houstel-pk.github.io/hostel-calculators/bill-splitter.html) | One bill split by sub-meter units, days stayed or equally, with common use shared by headcount |
| [Occupancy](https://houstel-pk.github.io/hostel-calculators/occupancy.html) | Occupancy rate and the rent lost to empty beds |
| [Profit and break-even](https://houstel-pk.github.io/hostel-calculators/hostel-profit.html) | Monthly profit, beds needed to break even, payback time of the setup cost |
| [Deposit refund](https://houstel-pk.github.io/hostel-calculators/deposit-refund.html) | What to return from a security deposit at check-out |
| [Late fee](https://houstel-pk.github.io/hostel-calculators/late-fee.html) | A late rent fee with grace days and a cap |

Everything runs in the browser. Nothing you type is sent anywhere, and there are no
trackers or cookies.

## Why another calculator?

Small hostels and shared flats settle these sums by hand every month, and the
arguments are usually about one or two rupees or one or two days. These calculators are
built around three rules:

1. **Splits add up exactly.** Rupees are shared with the largest remainder method, so the
   shares always total the bill. Nobody pays for a rounding error.
2. **Dates are calendar dates.** `'2026-02-01'` means 1 February everywhere. The library
   works in UTC internally, so results do not shift by a day in UTC+5.
3. **Each month is priced by its own length** (or by a 30-day rule, if your hostel uses it).

## The library

`src/hostel-calc.js` is a single ES module with no dependencies. Node 18+ or any modern
browser.

```js
import { prorateRent, splitBill, profitability } from './src/hostel-calc.js';

prorateRent({ monthlyRent: 31000, from: '2026-01-22', to: '2026-02-07' });
// { days: 17, amount: 17750, months: [
//   { month: '2026-01', days: 10, daysInMonth: 31, full: false, amount: 10000 },
//   { month: '2026-02', days: 7,  daysInMonth: 28, full: false, amount: 7750 } ] }

splitBill({
  total: 30000,
  mode: 'units',
  meterUnits: 600, // main meter; 100 units more than the rooms = common use
  shares: [
    { name: 'Room 1', units: 200, people: 2 },
    { name: 'Room 2', units: 300, people: 3 },
  ],
});
// Room 1 pays 12,000 (6,000 each), Room 2 pays 18,000 (6,000 each)

profitability({
  beds: 40, rentPerBed: 16000, occupancyRate: 0.8,
  fixedCosts: { buildingRent: 250000, salaries: 90000, other: 40000 },
  variableCostPerResident: 1500, setupCost: 1200000,
});
// monthlyProfit 84,000, breakEvenBeds 27, paybackMonths 15
```

### API

| Function | Input | Returns |
|---|---|---|
| `prorateRent` | `monthlyRent`, `from`, `to` (inclusive, `YYYY-MM-DD`), `method: 'actual' \| 'thirty'` | `days`, `amount`, per-month breakdown |
| `splitBill` | `total`, `shares[{name, units?, days?, people?}]`, `mode: 'equal' \| 'days' \| 'units'`, `meterUnits?` | each share's `amount` and `perPerson`, `ratePerUnit`, `commonUnits` |
| `occupancy` | `beds`, `occupiedBeds`, `rentPerBed` | `occupancyRate`, `vacancyLoss`, `revenuePerAvailableBed`, ... |
| `profitability` | `beds`, `rentPerBed`, `occupancyRate` (0 to 1), `fixedCosts{}`, `variableCostPerResident?`, `otherIncomePerResident?`, `setupCost?` | `monthlyProfit`, `profitMargin`, `breakEvenBeds`, `breakEvenOccupancy`, `paybackMonths` |
| `settleDeposit` | `deposit`, `unpaidRent?`, `unpaidBills?`, `damages?`, `otherDeductions?` | `refund` or `stillOwed` |
| `lateFee` | `amount`, `dueDate`, `paidDate`, `rule: 'flat' \| 'perDay' \| 'percent'`, `value`, `graceDays?`, `cap?` | `daysLate`, `fee`, `totalDue` |
| `allocate` | whole `total`, `weights[]` | integer parts that add up to `total` |
| `formatPKR` | number | `'Rs 125,000'` |

Invalid input (an impossible date, a negative bed count, a main meter that reads less than
the rooms) throws a `TypeError` or `RangeError` with a plain message, which the web pages
show next to the form.

## Chrome extension

[`chrome-extension/`](chrome-extension) holds a small Manifest V3 extension with the two most used calculators
(prorated rent, bill splitting) and a hostel finder for 16 Pakistani cities. Type `hostel` and a space in the address
bar, then a city: `hostel girls lahore`. It requests no permissions and collects no data
([privacy policy](https://houstel-pk.github.io/hostel-calculators/chrome-extension-privacy.html)).

To try it: open `chrome://extensions`, turn on Developer mode, click "Load unpacked" and pick the
`chrome-extension` folder.

## Run the tests

```bash
npm test   # node --test, no install needed
```

## Typical rents used on the profit page

The city presets on the profit calculator are median monthly seat rents from the
[Houstel.pk hostel rent report](https://houstel.pk/hostel-rents) (December 2026), built
from live, priced rooms in verified hostels. Rents change, so check the report for the
current figures.

## About

Made by [Houstel.pk](https://houstel.pk), a hostel finder for students and working people in
Pakistan and [hostel management software](https://houstel.pk/hostel-management-system) for
owners. Issues and pull requests are welcome.

MIT License.
