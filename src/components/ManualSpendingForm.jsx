import { useState } from 'react';
import { X } from 'lucide-react';
import { SUPPORTED_DISPLAY_CURRENCIES } from '../lib/fx';
import { MANUAL_SPENDING_CATEGORIES } from '../lib/manualSpending';

function todayKey() {
  const now = new Date();
  const pad = (value) => String(value).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/**
 * Form for spending that is not in a Revolut CSV (cash, other banks). `onAdd(fields)` throws an
 * Error with a readable message when the input is not valid; the form shows it.
 */
export default function ManualSpendingForm({ defaultCurrency = 'RON', onAdd, onClose }) {
  const [date, setDate] = useState(todayKey);
  const [amount, setAmount] = useState('');
  const [currency, setCurrency] = useState(
    SUPPORTED_DISPLAY_CURRENCIES.includes(defaultCurrency) ? defaultCurrency : 'RON',
  );
  const [category, setCategory] = useState('Cash');
  const [account, setAccount] = useState('Cash');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [added, setAdded] = useState('');

  const submit = (event) => {
    event.preventDefault();
    try {
      const transaction = onAdd({ date, amount, currency, category, account, note });
      setError('');
      setAdded(`Added ${transaction.desc} on ${transaction.date}.`);
      setAmount('');
      setNote('');
    } catch (problem) {
      setAdded('');
      setError(problem.message);
    }
  };

  return (
    <form className="card manual-spending-form" aria-label="Add spending" onSubmit={submit}>
      <div className="manual-spending-heading">
        <div>
          <h3>Add spending by hand</h3>
          <p className="section-note">
            For cash and accounts that are not in your Revolut CSV. It counts in the Overview,
            Monthly, categories and budgets like any other expense.
          </p>
        </div>
        <button type="button" className="btn" aria-label="Close add spending" onClick={onClose}>
          <X size={14} />
        </button>
      </div>
      <div className="manual-spending-fields">
        <label>
          Date
          <input
            className="input"
            type="date"
            value={date}
            onChange={(event) => setDate(event.target.value)}
            required
          />
        </label>
        <label>
          Amount
          <input
            className="input"
            inputMode="decimal"
            placeholder="0.00"
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
            required
          />
        </label>
        <label>
          Currency
          <select
            className="input"
            value={currency}
            onChange={(event) => setCurrency(event.target.value)}
          >
            {SUPPORTED_DISPLAY_CURRENCIES.map((code) => (
              <option key={code} value={code}>
                {code}
              </option>
            ))}
          </select>
        </label>
        <label>
          Category
          <select
            className="input"
            value={category}
            onChange={(event) => setCategory(event.target.value)}
          >
            {MANUAL_SPENDING_CATEGORIES.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Account
          <input
            className="input"
            value={account}
            maxLength={40}
            placeholder="Cash, other bank…"
            onChange={(event) => setAccount(event.target.value)}
          />
        </label>
        <label>
          Note
          <input
            className="input"
            value={note}
            maxLength={120}
            placeholder="Optional"
            onChange={(event) => setNote(event.target.value)}
          />
        </label>
      </div>
      {error ? (
        <p role="alert" className="manual-spending-error">
          {error}
        </p>
      ) : null}
      {added ? <p role="status">{added}</p> : null}
      <div>
        <button className="btn btn-primary" type="submit">
          Add spending
        </button>
      </div>
    </form>
  );
}
