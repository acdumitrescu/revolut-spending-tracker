import { describe, expect, it } from 'vitest';
import { AMBIGUOUS_AMOUNT_REASON, parseCSV } from '../lib/csvParser';
import { ImportReview } from '../lib/importReview';

const HEADER = 'Date,Description,Amount,Category,Subcategory,Flow,Type,Currency,Reference';
const parse = (text) => parseCSV(new File([text], 'synthetic.csv', { type: 'text/csv' }));
const row = (i, amount) =>
  `2026-07-0${i},Synthetic Row ${i},"${amount}",Food,Groceries,,card payment,RON,amb-${i}`;

async function review() {
  const parsedResult = await parse(
    [HEADER, row(1, '45'), row(2, '1.234'), row(3, '2,500')].join('\n'),
  );
  return new ImportReview({ fileName: 'synthetic.csv', parsedResult, existingTransactions: [] });
}

describe('ImportReview with ambiguous amounts', () => {
  it('leaves undecided rows out of the import and in the rejected report', async () => {
    const r = await review();
    expect(r.acceptedTransactions.map((t) => t.amt)).toEqual([45]);
    expect(r.unresolvedAmbiguousRows).toHaveLength(2);
    expect(r.counts).toMatchObject({ ready: 1, invalid: 2, total: 3 });
    expect(r.rejectedRows.map((x) => [x.status, x.row, x.amount])).toEqual([
      ['Needs decision', 3, '1.234'],
      ['Needs decision', 4, '2,500'],
    ]);
    expect(r.toRejectedCsv()).toContain('1.234');
  });

  it('imports the reading the user picks and updates the counts', async () => {
    const r = (await review()).decide(3, 0).decide(4, 1);
    expect(r.acceptedTransactions.map((t) => t.amt).sort((a, b) => a - b)).toEqual([2.5, 45, 1234]);
    expect(r.unresolvedAmbiguousRows).toHaveLength(0);
    expect(r.counts).toMatchObject({ ready: 3, invalid: 0 });
    expect(r.rejectedRows).toEqual([]);
    expect(r.finalSummary).toMatchObject({ processedRows: 3, skippedRows: 0 });
    expect(r.finalSummary.skippedReasonCounts[AMBIGUOUS_AMOUNT_REASON]).toBeUndefined();
    expect(r.finalSummary.skippedDetails).toEqual([]);
  });

  it('lets a decision be undone and does not change the parsed result', async () => {
    const first = await review();
    const decided = first.decide(3, 0);
    expect(decided.decide(3, null).acceptedTransactions.map((t) => t.amt)).toEqual([45]);
    expect(first.parsedResult.transactions).toHaveLength(1);
    expect(first.parsedResult.summary.skippedRows).toBe(2);
  });

  it('still drops a chosen row that duplicates one already in the app', async () => {
    const parsedResult = await parse([HEADER, row(2, '1.234'), row(3, '2,500')].join('\n'));
    const first = new ImportReview({ fileName: 's.csv', parsedResult, existingTransactions: [] });
    const existing = first.decide(2, 0).acceptedTransactions;
    const again = new ImportReview({
      fileName: 's.csv',
      parsedResult,
      existingTransactions: existing,
    }).decide(2, 0);
    expect(again.acceptedTransactions).toEqual([]);
    expect(again.counts.duplicates).toBe(1);
  });
});
