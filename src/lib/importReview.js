import Papa from 'papaparse';
import {
  AMBIGUOUS_AMOUNT_REASON,
  analyzeTransactionImport,
  mergeVendorObservations,
} from './csvParser';

export const MAX_CSV_FILE_BYTES = 10 * 1024 * 1024;

const TEMPLATE_ROWS = [
  {
    Date: '2026-01-05',
    Description: 'Example Grocery Store',
    Category: 'Groceries',
    Subcategory: 'Supermarket',
    Amount: -125.5,
    Flow: 'Debit',
    Type: 'Card Payment',
    Currency: 'RON',
    Reference: 'example-001',
  },
];

export const NORMALIZED_CSV_TEMPLATE = Papa.unparse(TEMPLATE_ROWS);

export function validateCsvFile(file) {
  if (!file) throw new Error('Choose a CSV file first.');
  if (!file.name.toLowerCase().endsWith('.csv')) {
    throw new Error('Choose a file with the .csv extension.');
  }
  if (file.size === 0) throw new Error('This CSV file is empty.');
  if (file.size > MAX_CSV_FILE_BYTES) {
    throw new Error('This CSV is larger than the 10 MB import limit.');
  }
}

function safeBaseName(fileName) {
  return (
    fileName
      .replace(/\.csv$/i, '')
      .replace(/[^a-z0-9_-]+/gi, '-')
      .replace(/^-+|-+$/g, '') || 'transactions'
  );
}

export class ImportReview {
  // `decisions` maps a CSV row number to the chosen reading (index into that row's
  // candidates). Rows without a decision stay out of the import and in the rejected report.
  constructor({ fileName, parsedResult, existingTransactions, decisions = {} }) {
    this.fileName = fileName;
    this.parsedResult = parsedResult;
    this.existingTransactions = existingTransactions;
    this.decisions = decisions;
    this.ambiguousRows = parsedResult.ambiguousRows || [];
    this.resolvedRows = this.ambiguousRows.filter((row) => this.decisions[row.rowNumber] != null);
    this.chosen = this.resolvedRows.map((row) => row.candidates[this.decisions[row.rowNumber]]);
    this.analysis = analyzeTransactionImport(existingTransactions, [
      ...parsedResult.transactions,
      ...this.chosen.map((candidate) => candidate.transaction),
    ]);
  }

  decide(rowNumber, candidateIndex) {
    const decisions = { ...this.decisions };
    if (candidateIndex == null) delete decisions[rowNumber];
    else decisions[rowNumber] = candidateIndex;
    return new ImportReview({
      fileName: this.fileName,
      parsedResult: this.parsedResult,
      existingTransactions: this.existingTransactions,
      decisions,
    });
  }

  get unresolvedAmbiguousRows() {
    return this.ambiguousRows.filter((row) => this.decisions[row.rowNumber] == null);
  }

  get acceptedTransactions() {
    return this.analysis.acceptedTransactions;
  }

  get vendorObservations() {
    return mergeVendorObservations([
      ...this.parsedResult.vendorObservations,
      ...this.chosen.map((candidate) => candidate.vendorObservation).filter(Boolean),
    ]);
  }

  // The parser's summary counts every ambiguous row as skipped. Rows the user has decided
  // are no longer skipped, so take them out of the skipped figures.
  get summary() {
    const base = this.parsedResult.summary;
    const resolved = new Set(this.resolvedRows.map((row) => row.rowNumber));
    if (resolved.size === 0) return base;
    const skippedReasonCounts = { ...base.skippedReasonCounts };
    skippedReasonCounts[AMBIGUOUS_AMOUNT_REASON] -= resolved.size;
    if (skippedReasonCounts[AMBIGUOUS_AMOUNT_REASON] <= 0) {
      delete skippedReasonCounts[AMBIGUOUS_AMOUNT_REASON];
    }
    const validationCategories = { ...base.validationCategories };
    validationCategories['ambiguous-amount'] -= resolved.size;
    if (validationCategories['ambiguous-amount'] <= 0)
      delete validationCategories['ambiguous-amount'];
    return {
      ...base,
      skippedRows: base.skippedRows - resolved.size,
      skippedReasonCounts,
      validationCategories,
      skippedDetails: base.skippedDetails.filter(
        (detail) =>
          ![...resolved].some(
            (rowNumber) => detail === `Row ${rowNumber}: ${AMBIGUOUS_AMOUNT_REASON}`,
          ),
      ),
    };
  }

  get canCommit() {
    return this.acceptedTransactions.length > 0;
  }

  get counts() {
    return {
      ready: this.acceptedTransactions.length,
      duplicates: this.analysis.duplicateCount,
      invalid: this.summary.skippedRows,
      total: this.summary.totalRows,
    };
  }

  get finalSummary() {
    return {
      ...this.summary,
      processedRows: this.acceptedTransactions.length,
      duplicateRows: this.analysis.duplicateCount,
      existingDuplicateRows: this.analysis.existingDuplicateCount,
      fileDuplicateRows: this.analysis.fileDuplicateCount,
    };
  }

  get rejectedRows() {
    const resolved = new Set(this.resolvedRows.map((row) => row.rowNumber));
    const ambiguousByRow = new Map(this.ambiguousRows.map((row) => [row.rowNumber, row]));
    const invalidRows = (this.parsedResult.rejectedRows || [])
      .filter(
        ({ rowNumber, reason }) => !(reason === AMBIGUOUS_AMOUNT_REASON && resolved.has(rowNumber)),
      )
      .map(({ rowNumber, reason }) => {
        const ambiguous = reason === AMBIGUOUS_AMOUNT_REASON ? ambiguousByRow.get(rowNumber) : null;
        const sample = ambiguous?.candidates[0].transaction;
        return {
          status: ambiguous ? 'Needs decision' : 'Invalid',
          row: rowNumber,
          date: sample?.date ?? '',
          description: sample?.desc ?? '',
          // The text exactly as it is in the file, so the report can be fixed and re-imported.
          amount: ambiguous?.rawAmount ?? '',
          currency: sample?.currency ?? '',
          reason,
        };
      });

    const duplicateRows = this.analysis.duplicateTransactions.map(
      ({ transaction, duplicateSource }) => ({
        status: 'Duplicate',
        row: '',
        date: transaction.date,
        description: transaction.desc,
        amount: transaction.amt,
        currency: transaction.currency || '',
        reason: duplicateSource === 'existing' ? 'Already imported' : 'Repeated in file',
      }),
    );

    return [...invalidRows, ...duplicateRows];
  }

  get reportFilename() {
    return `${safeBaseName(this.fileName)}-import-review.csv`;
  }

  toRejectedCsv() {
    return Papa.unparse(this.rejectedRows, {
      columns: ['status', 'row', 'date', 'description', 'amount', 'currency', 'reason'],
      escapeFormulae: true,
    });
  }
}
