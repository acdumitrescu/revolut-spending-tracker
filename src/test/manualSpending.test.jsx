import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { appReducer, createInitialAppData, createPersistedAppState } from '../lib/appState';
import { mergeTransactions } from '../lib/csvParser';
import { resolveDashboardPeriod, selectSpent } from '../lib/dashboard';
import { buildManualSpending, isManualSpending } from '../lib/manualSpending';
import { getMonthlyExpense } from '../lib/selectors';
import { sanitizePersistedAppState } from '../lib/validation';
import ManualSpendingForm from '../components/ManualSpendingForm';
import Transactions from '../pages/Transactions';

// Synthetic data only.
const fields = {
  date: '2026-11-10',
  amount: '12,50',
  currency: 'RON',
  category: 'Groceries',
  account: 'Cash',
  note: 'market',
};

describe('buildManualSpending', () => {
  it('builds a Debit that every spending view counts', () => {
    const txn = buildManualSpending(fields);
    expect(txn).toMatchObject({
      date: '2026-11-10',
      ym: '2026-11',
      desc: 'Cash · market',
      cat: 'Groceries',
      manualCat: 'Groceries',
      amt: -12.5,
      flow: 'Debit',
      currency: 'RON',
      source: 'manual',
    });
    expect(isManualSpending(txn)).toBe(true);
    expect(getMonthlyExpense([txn], '2026-11')).toBe(12.5);
  });

  it('rejects unusable input with a readable message', () => {
    expect(() => buildManualSpending({ ...fields, date: '2026-02-31' })).toThrow('valid date');
    expect(() => buildManualSpending({ ...fields, amount: '0' })).toThrow();
    expect(() => buildManualSpending({ ...fields, amount: '-5' })).toThrow('positive');
    expect(() => buildManualSpending({ ...fields, amount: '1.234' })).toThrow('two decimals');
    expect(() => buildManualSpending({ ...fields, currency: 'XXX' })).toThrow('currency');
    expect(() => buildManualSpending({ ...fields, category: ' ' })).toThrow('category');
  });

  it('keeps two identical entries when merged with an import', () => {
    const a = buildManualSpending(fields);
    const b = buildManualSpending(fields);
    expect(a.ref).not.toBe(b.ref);
    expect(mergeTransactions([a], [b])).toHaveLength(2);
  });

  it('passes the persisted-state validation', () => {
    const data = { ...createInitialAppData(), transactions: [buildManualSpending(fields)] };
    const state = createPersistedAppState(data);
    expect(sanitizePersistedAppState(state).data.transactions).toHaveLength(1);
  });
});

describe('manual spending in app state', () => {
  const base = createPersistedAppState(createInitialAppData());

  it('adds, counts on the Overview, and removes only manual rows', () => {
    const txn = buildManualSpending(fields);
    const imported = {
      date: '2026-11-11',
      ym: '2026-11',
      desc: 'Synthetic Shop',
      cat: 'Shopping',
      sub: '',
      amt: -20,
      flow: 'Debit',
      type: 'Card Payment',
      currency: 'RON',
      ref: 'abc',
    };
    let state = appReducer(base, { type: 'set_transactions', transactions: [imported] });
    state = appReducer(state, { type: 'add_manual_spending', transaction: txn });
    expect(state.data.transactions).toHaveLength(2);

    const period = resolveDashboardPeriod({ kind: 'this-month', now: '2026-11-16' });
    expect(selectSpent(state.data, period).current).toBe(32.5);

    const wrong = appReducer(state, { type: 'remove_manual_spending', ref: 'abc' });
    expect(wrong.data.transactions).toHaveLength(2);

    const removed = appReducer(state, { type: 'remove_manual_spending', ref: txn.ref });
    expect(removed.data.transactions.map((row) => row.ref)).toEqual(['abc']);
    expect(selectSpent(removed.data, period).current).toBe(20);
  });
});

describe('ManualSpendingForm', () => {
  it('submits the typed values and shows validation errors', () => {
    const onAdd = vi.fn((values) => buildManualSpending(values));
    render(<ManualSpendingForm onAdd={onAdd} onClose={() => {}} />);
    fireEvent.change(screen.getByLabelText('Amount'), { target: { value: '7.5' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add spending' }));
    expect(onAdd).toHaveBeenCalledWith(expect.objectContaining({ amount: '7.5', currency: 'RON' }));
    expect(screen.getByRole('status').textContent).toMatch(/Added Cash/);

    fireEvent.change(screen.getByLabelText('Amount'), { target: { value: 'abc' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add spending' }));
    expect(screen.getByRole('alert').textContent).toMatch(/positive amount/);
  });
});

const rows = [buildManualSpending(fields)];
const addManualSpending = vi.fn();
const removeManualSpending = vi.fn();
let readOnly = false;

vi.mock('../lib/AppContext', () => ({
  useAppContext: () => ({
    data: { displayCurrency: 'RON', fxRates: { EUR: 5, USD: 4 }, transactions: rows },
    updateTransactionCategory: vi.fn(),
    clearTransactionCategoryOverride: vi.fn(),
    setTransactionCurrency: vi.fn(),
    setTransactionsCurrency: vi.fn(),
    addManualSpending,
    removeManualSpending,
    readOnly,
  }),
}));

describe('Transactions page', () => {
  const renderPage = () =>
    render(
      <MemoryRouter initialEntries={['/app/activity/transactions']}>
        <Transactions />
      </MemoryRouter>,
    );

  it('opens the form, tags manual rows and deletes them', () => {
    readOnly = false;
    renderPage();
    expect(screen.getByText('Added by hand')).toBeTruthy();
    expect(screen.queryByText('Use vendor mapping')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Add spending' }));
    expect(screen.getByRole('form', { name: 'Add spending' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Delete Cash/ }));
    expect(removeManualSpending).toHaveBeenCalledWith(rows[0].ref);
  });

  it('offers no editing on a read-only phone copy', () => {
    readOnly = true;
    renderPage();
    expect(screen.queryByRole('button', { name: 'Add spending' })).toBeNull();
    expect(screen.queryByRole('button', { name: /Delete Cash/ })).toBeNull();
  });
});
