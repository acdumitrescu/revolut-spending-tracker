import { SUPPORTED_DISPLAY_CURRENCIES } from './fx';

// Spending paid outside Revolut (cash, other banks) typed in by hand. It is stored as an
// ordinary Debit transaction, so every spending view (Overview, Monthly, categories, budgets)
// counts it with no special case. `source: 'manual'` and a `manual:<id>` ref mark it.
// The ref also keeps two identical entries (same day, text and amount) from being merged as
// duplicates by the CSV import rules.

export const MANUAL_SOURCE = 'manual';
const MANUAL_REF_PREFIX = 'manual:';
const DATE_KEY = /^(\d{4})-(\d{2})-(\d{2})$/;
const AMOUNT = /^\d+([.,]\d{1,2})?$/;

export const MANUAL_SPENDING_CATEGORIES = [
  'Cash',
  'Groceries',
  'Food & Dining',
  'Transport',
  'Shopping',
  'Health',
  'Entertainment',
  'Bills & Utilities',
  'Other',
];

export function isManualSpending(transaction) {
  return (
    transaction?.source === MANUAL_SOURCE &&
    typeof transaction.ref === 'string' &&
    transaction.ref.startsWith(MANUAL_REF_PREFIX)
  );
}

function isRealDate(value) {
  const match = DATE_KEY.exec(value || '');
  if (!match) return false;
  const [, year, month, day] = match.map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
  );
}

function newId() {
  return (
    globalThis.crypto?.randomUUID?.() ||
    `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
  );
}

/**
 * Builds the transaction for one hand-typed expense. Throws an Error with a message fit for the
 * form when the input is not usable. `amount` is a positive number or string ("12.50", "12,5").
 */
export function buildManualSpending({ date, amount, currency, category, account, note, id } = {}) {
  if (!isRealDate(date)) throw new Error('Enter a valid date.');
  const text = String(amount ?? '').trim();
  if (!AMOUNT.test(text)) throw new Error('Enter a positive amount with at most two decimals.');
  const value = Number(text.replace(',', '.'));
  if (!(value > 0)) throw new Error('The amount must be more than zero.');
  if (!SUPPORTED_DISPLAY_CURRENCIES.includes(currency)) throw new Error('Choose a currency.');
  const cat = String(category || '').trim();
  if (!cat) throw new Error('Choose a category.');

  // The account name leads the description: "Cash · market".
  const where = String(account || '').trim();
  const what = String(note || '').trim();
  const desc = [where, what].filter(Boolean).join(' · ') || cat;
  const cents = Math.round(value * 100);

  return {
    date,
    desc,
    cat,
    sub: '',
    manualCat: cat,
    manualSub: '',
    amt: -cents / 100,
    flow: 'Debit',
    type: 'Manual',
    ym: date.slice(0, 7),
    currency,
    ref: `${MANUAL_REF_PREFIX}${id || newId()}`,
    source: MANUAL_SOURCE,
  };
}
