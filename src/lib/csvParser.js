import Papa from 'papaparse';
import { ParsedCSVSchema } from './validation';
import { defaultVendorMatcher, normalizeText, normalizeVendorKey } from './vendorKnowledge';

const PROFILE_REGISTRY = [
  {
    id: 'normalized-csv',
    label: 'Normalized CSV',
    source: 'master',
    requiredGroups: [['date'], ['description'], ['amount'], ['category'], ['subcategory']],
    optionalGroups: [['flow'], ['type'], ['currency'], ['reference']],
    datePriority: ['date'],
    amountPriority: ['amount'],
    currencyPriority: ['currency'],
    descriptionPriority: ['description'],
    typePriority: ['type'],
    referencePriority: ['reference'],
  },
  {
    id: 'revolut-personal-raw',
    label: 'Revolut Personal CSV',
    source: 'revolut-personal',
    requiredGroups: [
      ['description'],
      ['amount', 'amount_payment'],
      ['date_completed', 'date_started', 'date'],
    ],
    optionalGroups: [
      ['type'],
      ['currency', 'currency_payment', 'currency_original'],
      ['reference'],
      ['state'],
    ],
    datePriority: ['date_completed', 'date_started', 'date'],
    amountPriority: ['amount', 'amount_payment'],
    currencyPriority: ['currency', 'currency_payment', 'currency_original'],
    descriptionPriority: ['description'],
    typePriority: ['type'],
    referencePriority: ['reference'],
  },
  {
    id: 'revolut-business-transaction',
    label: 'Revolut Business Transaction Statement CSV',
    source: 'revolut-business-transaction',
    requiredGroups: [
      ['description'],
      ['type'],
      ['amount', 'amount_payment', 'amount_original'],
      [
        'date_completed_local',
        'date_completed_utc',
        'date_completed',
        'date_started_local',
        'date_started_utc',
        'date_started',
      ],
    ],
    optionalGroups: [
      ['currency_payment', 'currency_original', 'currency'],
      ['reference'],
      ['account'],
    ],
    datePriority: [
      'date_completed_local',
      'date_completed_utc',
      'date_completed',
      'date_started_local',
      'date_started_utc',
      'date_started',
    ],
    amountPriority: ['amount_payment', 'amount', 'amount_original'],
    currencyPriority: ['currency_payment', 'currency', 'currency_original'],
    descriptionPriority: ['description'],
    typePriority: ['type'],
    referencePriority: ['reference'],
  },
  {
    id: 'revolut-business-expense',
    label: 'Revolut Business Expense CSV',
    source: 'revolut-business-expense',
    requiredGroups: [
      ['description'],
      ['amount_payment'],
      ['currency_payment'],
      ['type'],
      [
        'date_completed_local',
        'date_completed_utc',
        'date_completed',
        'date_started_local',
        'date_started_utc',
        'date_started',
      ],
    ],
    optionalGroups: [['amount_original'], ['currency_original'], ['reference'], ['category']],
    datePriority: [
      'date_completed_local',
      'date_completed_utc',
      'date_completed',
      'date_started_local',
      'date_started_utc',
      'date_started',
    ],
    amountPriority: ['amount_payment', 'amount_original'],
    currencyPriority: ['currency_payment', 'currency_original'],
    descriptionPriority: ['description'],
    typePriority: ['type'],
    referencePriority: ['reference'],
  },
];

const HEADER_ALIASES = {
  date: ['date'],
  date_started: ['started date'],
  date_completed: ['completed date'],
  date_started_utc: [
    'transaction started utc',
    'started date utc',
    'tranzactie initiata utc',
    'transaccion iniciada utc',
    'zacatek transakce utc',
  ],
  date_completed_utc: [
    'transaction completed utc',
    'completed date utc',
    'tranzactie finalizata utc',
    'transaccion completada utc',
    'transakce byla dokoncena utc',
  ],
  date_started_local: [
    'transaction started timezone set in your appearance settings',
    'transaction started local time',
    'tranzactie initiata fuse orar setat in setarile tale de aspect',
    'se ha iniciado la transaccion segun la zona horaria configurada en apariencia',
    'zacatek transakce casove pasmo je nastaveno v nastaveni vzhled',
  ],
  date_completed_local: [
    'transaction completed local time',
    'transaction completed timezone set in your appearance settings',
    'tranzactie finalizata se afiseaza ora setata in aspect din setarile tale',
    'transaccion completada zona horaria configurada en apariencia',
    'transakce byla dokoncena casove pasmo je nastaveno ve vasem nastaveni vzhled',
  ],
  description: [
    'description',
    'transaction description',
    'expense description',
    'merchant',
    'reference',
    'descriere tranzactie',
    'descriere cheltuiala',
    'descripcion de la transaccion',
    'descripcion de gasto',
    'popis transakce',
    'popis vydaju',
  ],
  amount: ['amount'],
  amount_payment: [
    'amount payment currency',
    'importe divisa de pago',
    'suma moneda plata',
    'castka mena platby',
  ],
  amount_original: [
    'orig amount orig currency',
    'original amount original currency',
    'importe orig divisa orig',
    'suma initiala moneda initiala',
    'puv castka puv mena',
  ],
  currency: ['currency'],
  currency_payment: [
    'payment currency',
    'moneda de pago',
    'moneda de plata',
    'moneda plata',
    'mena platby',
  ],
  currency_original: [
    'base currency',
    'original currency',
    'moneda origen',
    'moneda origine',
    'moneda initiala',
    'puvodni mena',
  ],
  type: ['type', 'transaction type', 'tipul tranzactiei', 'tipo de transaccion', 'typ transakce'],
  reference: [
    'reference',
    'id',
    'transaction id',
    'expense id',
    'id tranzactie',
    'id cheltuiala',
    'identificador de transaccion',
    'id de gasto',
    'id transakce',
    'id vydaje',
  ],
  flow: ['flow'],
  category: [
    'category',
    'expense category name',
    'nume categorie de cheltuieli',
    'nombre de la categoria de gasto',
    'nazev kategorie vydaju',
  ],
  subcategory: ['subcategory'],
  account: ['account'],
  state: ['state', 'status'],
};

function normalizeHeader(value) {
  return normalizeText(value);
}

function normalizeDate(rawValue) {
  const value = String(rawValue || '').trim();
  if (!value) return '';

  const direct = value.substring(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(direct)) return direct;

  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return '';

  const year = parsed.getFullYear();
  const month = String(parsed.getMonth() + 1).padStart(2, '0');
  const day = String(parsed.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

// One lone separator followed by exactly three digits (1.234 or 1,234) is a thousands group
// in one number style and a decimal fraction in the other. A leading zero or a leading
// group longer than three digits rules the thousands reading out, so those are not ambiguous.
export const AMBIGUOUS_AMOUNT_REASON = 'ambiguous amount (decide in the review)';
const AMBIGUOUS_AMOUNT = /^-?[1-9]\d{0,2}[.,]\d{3}$/;

function normalizeAmountText(rawValue) {
  const text = String(rawValue || '');
  return {
    // Accounting notation: (12.50) is a negative amount.
    isParenthesized: /\(.*\)/.test(text),
    normalized: text.replace(/[^\d,.-]/g, ''),
  };
}

// Which character this one cell proves to be the decimal separator, or null when the cell
// says nothing (no separator, or the ambiguous 1.234 shape).
export function amountDecimalHint(rawValue) {
  if (typeof rawValue === 'number') return null;
  const { normalized } = normalizeAmountText(rawValue);
  const lastComma = normalized.lastIndexOf(',');
  const lastDot = normalized.lastIndexOf('.');
  if (lastComma !== -1 && lastDot !== -1) return lastComma > lastDot ? ',' : '.';
  const separator = lastComma !== -1 ? ',' : lastDot !== -1 ? '.' : null;
  if (!separator) return null;
  const occurrences = normalized.split(separator).length - 1;
  // Repeated separator (1.234.567) is a thousands separator, so the other one is the decimal.
  if (occurrences > 1) return separator === '.' ? ',' : '.';
  if (AMBIGUOUS_AMOUNT.test(normalized)) return null;
  return /^-?\d*[.,]\d+$/.test(normalized) ? separator : null;
}

// Returns a number, NaN for text that is not an amount, or { ambiguous: [thousands, decimal] }
// when the cell has two readings and `decimal` (the file's decimal separator) does not decide.
function parseAmount(rawValue, decimalSeparator = null) {
  if (typeof rawValue === 'number') return rawValue;
  const { isParenthesized, normalized: rawNormalized } = normalizeAmountText(rawValue);
  let normalized = rawNormalized;

  if (AMBIGUOUS_AMOUNT.test(normalized)) {
    const separator = normalized.includes(',') ? ',' : '.';
    const sign = isParenthesized ? -1 : 1;
    const asThousands = sign * Number.parseFloat(normalized.replace(separator, ''));
    const asDecimal = sign * Number.parseFloat(normalized.replace(separator, '.'));
    if (!decimalSeparator) return { ambiguous: [asThousands, asDecimal] };
    return decimalSeparator === separator ? asDecimal : asThousands;
  }

  const lastComma = normalized.lastIndexOf(',');
  const lastDot = normalized.lastIndexOf('.');
  if (lastComma !== -1 && lastDot !== -1) {
    // Both separators present: whichever comes last is the decimal point.
    const [decimal, thousands] = lastComma > lastDot ? [',', '.'] : ['.', ','];
    normalized = normalized.split(thousands).join('').replace(decimal, '.');
  } else {
    // A lone separator is a decimal point when it is the only one and does not form the
    // ambiguous 1.234 shape (handled above). Several of the same separator can only be
    // thousands separators (1.234.567).
    const separator = lastComma !== -1 ? ',' : '.';
    const occurrences = normalized.split(separator).length - 1;
    normalized =
      occurrences > 1 ? normalized.split(separator).join('') : normalized.replace(',', '.');
  }

  // Anything left that is not a plain number (1.2.3, 12-34, 5-) is rejected, not truncated.
  if (!/^-?(\d+\.?\d*|\.\d+)$/.test(normalized)) return Number.NaN;
  const amount = Number.parseFloat(normalized);
  if (!Number.isFinite(amount)) return Number.NaN;
  return isParenthesized ? -Math.abs(amount) : amount;
}

function normalizeType(type, desc) {
  const rawType = normalizeText(type);
  const rawDesc = normalizeText(desc);

  if (rawType.includes('cash')) return 'Cash Withdrawal';
  if (rawType.includes('transfer') || rawDesc.includes('bank transfer')) return 'Bank Transfer';
  if (rawType.includes('exchange')) return 'Exchange';
  if (rawType.includes('card')) return 'Card Payment';
  if (rawType.includes('top up') || rawDesc.includes('top up')) return 'Top Up';
  if (rawType.includes('refund') || rawDesc.includes('refund') || rawDesc.includes('reversal'))
    return 'Refund';
  if (rawType.includes('chargeback')) return 'Chargeback';
  return String(type || '').trim();
}

function buildHeaderLookup(columns) {
  const actualByCanonical = {};
  const recognizedHeaders = new Set();

  for (const column of columns) {
    const normalized = normalizeHeader(column);
    let matched = false;

    for (const [canonical, aliases] of Object.entries(HEADER_ALIASES)) {
      if (aliases.some((alias) => normalizeHeader(alias) === normalized)) {
        actualByCanonical[canonical] ||= [];
        actualByCanonical[canonical].push(column);
        recognizedHeaders.add(column);
        matched = true;
      }
    }

    if (!matched && normalized === 'transaction type') {
      actualByCanonical.type ||= [];
      actualByCanonical.type.push(column);
      recognizedHeaders.add(column);
    }
  }

  return {
    actualByCanonical,
    recognizedHeaders,
    unrecognizedHeaders: columns.filter((column) => !recognizedHeaders.has(column)),
  };
}

function hasAnyHeaderGroup(headerLookup, group) {
  return group.some((canonical) => (headerLookup.actualByCanonical[canonical] || []).length > 0);
}

function detectProfile(columns) {
  const headerLookup = buildHeaderLookup(columns);
  const normalizedProfile = PROFILE_REGISTRY.find((profile) => profile.id === 'normalized-csv');
  const personalProfile = PROFILE_REGISTRY.find((profile) => profile.id === 'revolut-personal-raw');
  const businessTransactionProfile = PROFILE_REGISTRY.find(
    (profile) => profile.id === 'revolut-business-transaction',
  );
  const businessExpenseProfile = PROFILE_REGISTRY.find(
    (profile) => profile.id === 'revolut-business-expense',
  );

  const normalizedMatched = normalizedProfile.requiredGroups.every((group) =>
    hasAnyHeaderGroup(headerLookup, group),
  );
  const personalMatched = personalProfile.requiredGroups.every((group) =>
    hasAnyHeaderGroup(headerLookup, group),
  );
  const businessTransactionMatched = businessTransactionProfile.requiredGroups.every((group) =>
    hasAnyHeaderGroup(headerLookup, group),
  );
  const businessExpenseMatched = businessExpenseProfile.requiredGroups.every((group) =>
    hasAnyHeaderGroup(headerLookup, group),
  );

  const hasExpandedBusinessColumns =
    hasAnyHeaderGroup(headerLookup, ['account']) ||
    hasAnyHeaderGroup(headerLookup, ['amount_payment']) ||
    hasAnyHeaderGroup(headerLookup, ['currency_payment']) ||
    hasAnyHeaderGroup(headerLookup, [
      'date_started_utc',
      'date_started_local',
      'date_completed_utc',
      'date_completed_local',
    ]);

  const hasExpenseSpecificColumns =
    hasAnyHeaderGroup(headerLookup, ['amount_original']) ||
    hasAnyHeaderGroup(headerLookup, ['currency_original']);

  let profile = null;
  if (normalizedMatched) {
    profile = normalizedProfile;
  } else if (businessExpenseMatched && hasExpenseSpecificColumns) {
    profile = businessExpenseProfile;
  } else if (businessTransactionMatched && hasExpandedBusinessColumns) {
    profile = businessTransactionProfile;
  } else if (personalMatched) {
    profile = personalProfile;
  }

  return {
    profile,
    headerLookup,
  };
}

function findFirstMapped(row, headerLookup, canonicalKeys) {
  for (const canonicalKey of canonicalKeys) {
    const actualHeaders = headerLookup.actualByCanonical[canonicalKey] || [];
    for (const header of actualHeaders) {
      const value = row[header];
      if (value !== undefined && value !== null && String(value).trim() !== '') {
        return { key: canonicalKey, value };
      }
    }
  }
  return null;
}

function getFirstMappedValue(row, headerLookup, canonicalKeys) {
  return findFirstMapped(row, headerLookup, canonicalKeys)?.value ?? '';
}

export function categorizeTransactionDetailed(description, amount, customVendors = {}) {
  return defaultVendorMatcher.classifyVendor(description, amount, customVendors);
}

export function categorizeTransaction(description, amount, customVendors = {}) {
  const result = categorizeTransactionDetailed(description, amount, customVendors);
  return [result.category, result.subcategory];
}

function categorizeNormalizedTransaction(description, amount, type, customVendors) {
  const normalizedType = normalizeType(type, description);
  const lowerType = normalizeText(normalizedType);

  if (amount > 0 && (lowerType.includes('refund') || lowerType.includes('chargeback'))) {
    return {
      category: 'Refunds',
      subcategory: 'Refunds',
      matchedVendor: 'Refund',
      matchedAlias: normalizedType,
      matchSource: 'system',
      confidence: 'high',
    };
  }

  if (lowerType.includes('transfer')) {
    return {
      category: 'Transfers',
      subcategory: 'Transfers',
      matchedVendor: 'Transfer',
      matchedAlias: normalizedType,
      matchSource: 'system',
      confidence: 'high',
    };
  }

  // Moving money between your own currency balances is neither income nor spending.
  if (lowerType.includes('exchange')) {
    return {
      category: 'Transfers',
      subcategory: 'Transfers',
      matchedVendor: 'Currency exchange',
      matchedAlias: normalizedType,
      matchSource: 'system',
      confidence: 'high',
    };
  }

  if (lowerType.includes('top up')) {
    return {
      category: 'Savings',
      subcategory: 'Top Up',
      matchedVendor: 'Top Up',
      matchedAlias: normalizedType,
      matchSource: 'system',
      confidence: 'high',
    };
  }

  if (lowerType.includes('cash')) {
    return {
      category: 'Cash',
      subcategory: 'Cash Withdrawal',
      matchedVendor: 'Cash Withdrawal',
      matchedAlias: normalizedType,
      matchSource: 'system',
      confidence: 'high',
    };
  }

  return categorizeTransactionDetailed(description, amount, customVendors);
}

export function categorizeTransactionRecord(transaction, customVendors = {}) {
  return categorizeNormalizedTransaction(
    transaction?.desc,
    Number(transaction?.amt) || 0,
    transaction?.type,
    customVendors,
  );
}

function buildWarnings(profile, headerLookup) {
  const warnings = [];
  const warningSet = new Set();
  const validationCategories = {};

  function pushWarning(message) {
    if (!warningSet.has(message)) {
      warningSet.add(message);
      warnings.push(message);
    }
  }

  function tagValidation(category) {
    validationCategories[category] = (validationCategories[category] || 0) + 1;
  }

  if (headerLookup.unrecognizedHeaders.length > 0) {
    pushWarning(
      `Unrecognized columns ignored: ${headerLookup.unrecognizedHeaders.slice(0, 5).join(', ')}${headerLookup.unrecognizedHeaders.length > 5 ? ', ...' : ''}`,
    );
    tagValidation('unrecognized-columns');
  }

  if (headerLookup.unrecognizedHeaders.length > 0 && headerLookup.recognizedHeaders.size > 0) {
    pushWarning(
      'Partially recognized header set detected. Parsed using the closest supported profile.',
    );
    tagValidation('partial-header-match');
  }

  if (
    hasAnyHeaderGroup(headerLookup, ['date_started_utc']) &&
    hasAnyHeaderGroup(headerLookup, ['date_started_local'])
  ) {
    pushWarning(
      'Both UTC and local started-date columns detected. Local/completed dates are preferred when available.',
    );
    tagValidation('multiple-date-sources');
  }

  if (
    hasAnyHeaderGroup(headerLookup, ['date_completed_utc']) &&
    hasAnyHeaderGroup(headerLookup, ['date_completed_local'])
  ) {
    pushWarning(
      'Both UTC and local completed-date columns detected. Local completed dates are preferred when available.',
    );
    tagValidation('multiple-date-sources');
  }

  if (
    hasAnyHeaderGroup(headerLookup, ['amount_payment']) &&
    hasAnyHeaderGroup(headerLookup, ['amount_original'])
  ) {
    pushWarning(
      'Both payment and original amount columns detected. Payment amount is used for analytics.',
    );
    tagValidation('multiple-amount-sources');
  }

  if (
    hasAnyHeaderGroup(headerLookup, ['currency_payment']) &&
    hasAnyHeaderGroup(headerLookup, ['currency_original'])
  ) {
    pushWarning(
      'Both payment and original currency columns detected. Payment currency is preferred when available.',
    );
    tagValidation('multiple-currency-sources');
  }

  if (profile.id === 'normalized-csv' && !hasAnyHeaderGroup(headerLookup, ['flow'])) {
    pushWarning(
      'Normalized CSV is missing an explicit Flow column. Flow will fall back to amount sign.',
    );
    tagValidation('flow-derived-from-sign');
  }

  return {
    warnings,
    validationCategories,
  };
}

function buildVendorObservation(transaction, classification) {
  if (classification.matchSource !== 'none') return null;

  return {
    normalizedDescription: normalizeVendorKey(transaction.desc),
    rawDescription: transaction.desc,
    amountAbs: Math.abs(transaction.amt),
    count: 1,
    firstSeenAt: transaction.date,
    lastSeenAt: transaction.date,
    suggestedCandidates: classification.candidateSuggestions || [],
  };
}

export function mergeVendorObservations(observations) {
  const merged = new Map();

  for (const observation of observations.filter(Boolean)) {
    const existing = merged.get(observation.normalizedDescription);
    if (!existing) {
      merged.set(observation.normalizedDescription, {
        ...observation,
      });
      continue;
    }

    const sampleSet = new Set(
      [existing.rawDescription, observation.rawDescription].filter(Boolean),
    );
    const preferredSuggestionMap = new Map(
      [...existing.suggestedCandidates, ...observation.suggestedCandidates]
        .sort((a, b) => a.score - b.score)
        .map((candidate) => [`${candidate.canonicalName}:${candidate.alias}`, candidate]),
    );

    merged.set(observation.normalizedDescription, {
      normalizedDescription: observation.normalizedDescription,
      rawDescription: [...sampleSet][0],
      amountAbs: existing.amountAbs + observation.amountAbs,
      count: existing.count + observation.count,
      firstSeenAt:
        existing.firstSeenAt < observation.firstSeenAt
          ? existing.firstSeenAt
          : observation.firstSeenAt,
      lastSeenAt:
        existing.lastSeenAt > observation.lastSeenAt ? existing.lastSeenAt : observation.lastSeenAt,
      suggestedCandidates: [...preferredSuggestionMap.values()].slice(0, 3),
    });
  }

  return [...merged.values()].sort((a, b) => b.amountAbs - a.amountAbs);
}

function buildTransaction(row, profile, headerLookup, customVendors, rowIndex, amountContext = {}) {
  const state = String(getFirstMappedValue(row, headerLookup, ['state']) || '').trim();
  if (profile.source.startsWith('revolut') && state && normalizeText(state) !== 'completed') {
    return { error: { rowNumber: rowIndex, reason: 'non-completed transaction skipped' } };
  }

  const rawDate = getFirstMappedValue(row, headerLookup, profile.datePriority);
  const date = normalizeDate(rawDate);
  const desc = String(
    getFirstMappedValue(row, headerLookup, profile.descriptionPriority) || '',
  ).trim();
  const amountHit = findFirstMapped(row, headerLookup, profile.amountPriority);
  const parsedAmount =
    amountContext.amountOverride !== undefined
      ? amountContext.amountOverride
      : parseAmount(amountHit?.value ?? '', amountContext.decimalSeparator);
  if (typeof parsedAmount === 'object' && parsedAmount.ambiguous) {
    // Two readings: build a complete candidate for each so the user can pick one.
    const candidates = parsedAmount.ambiguous.map((amountOverride) => ({
      amountOverride,
      built: buildTransaction(row, profile, headerLookup, customVendors, rowIndex, {
        amountOverride,
      }),
    }));
    const failed = candidates.find(({ built }) => built.error);
    if (failed) return failed.built;
    return {
      ambiguous: {
        rowNumber: rowIndex,
        rawAmount: String(amountHit?.value ?? '').trim(),
        currency: candidates[0].built.transaction.currency,
        candidates: candidates.map(({ amountOverride, built }) => ({
          amount: amountOverride,
          transaction: built.transaction,
          vendorObservation: built.vendorObservation,
        })),
      },
    };
  }
  const amount = parsedAmount;
  const rawType = getFirstMappedValue(row, headerLookup, profile.typePriority);
  const type = normalizeType(rawType, desc);
  const currencyHit = findFirstMapped(row, headerLookup, profile.currencyPriority);
  const currency = String(currencyHit?.value ?? '')
    .trim()
    .toUpperCase();
  // Profiles with several amount/currency columns pick each independently; record which
  // columns were used so the currency audit can spot an amount and currency from different columns.
  // If the currency column that pairs with the amount's column holds the same code, the row is
  // consistent, so record that column.
  let currencySource = currencyHit?.key;
  const pairedCurrencyKey = amountHit && amountHit.key.replace(/^amount/, 'currency');
  if (currencySource && pairedCurrencyKey && pairedCurrencyKey !== currencySource) {
    const paired = findFirstMapped(row, headerLookup, [pairedCurrencyKey]);
    if (paired && String(paired.value).trim().toUpperCase() === currency) {
      currencySource = pairedCurrencyKey;
    }
  }
  const sources =
    profile.currencyPriority.length > 1
      ? {
          ...(amountHit && { amountSource: amountHit.key }),
          ...(currencySource && { currencySource }),
        }
      : {};
  const importedRef = String(
    getFirstMappedValue(row, headerLookup, profile.referencePriority) || '',
  ).trim();
  const startedAt = String(getFirstMappedValue(row, headerLookup, ['date_started']) || '').trim();
  const completedAt = String(
    getFirstMappedValue(row, headerLookup, ['date_completed']) || '',
  ).trim();
  const ref =
    importedRef ||
    (profile.id === 'revolut-personal-raw' && (completedAt || startedAt)
      ? `revolut:${completedAt || startedAt}|${startedAt}`
      : '');

  if (!date) {
    return { error: { rowNumber: rowIndex, reason: 'missing or invalid date' } };
  }
  if (!desc) {
    return { error: { rowNumber: rowIndex, reason: 'missing description' } };
  }
  if (Number.isNaN(amount)) {
    return { error: { rowNumber: rowIndex, reason: 'invalid amount' } };
  }
  if (amount === 0) {
    return { error: { rowNumber: rowIndex, reason: 'zero-value transaction skipped' } };
  }

  let cat = String(getFirstMappedValue(row, headerLookup, ['category']) || '').trim();
  let sub = String(getFirstMappedValue(row, headerLookup, ['subcategory']) || '').trim();
  const flowRaw = String(getFirstMappedValue(row, headerLookup, ['flow']) || '').trim();
  const flow = flowRaw || (amount > 0 ? 'Credit' : 'Debit');
  let classification = {
    matchedVendor: undefined,
    matchedAlias: undefined,
    matchedVendorId: undefined,
    matchedRegion: undefined,
    matchSource: 'none',
    matchStrategy: 'none',
    confidence: 'none',
  };

  const hasImportedCategory = cat && sub && cat !== 'nan' && sub !== 'nan';
  let baseCat = cat;
  let baseSub = sub;

  if (!hasImportedCategory) {
    const baseClassification = categorizeNormalizedTransaction(desc, amount, type, {});
    baseCat = baseClassification.category;
    baseSub = baseClassification.subcategory;
    cat = baseCat;
    sub = baseSub;
    classification = baseClassification;
  }

  const customClassification = categorizeNormalizedTransaction(desc, amount, type, customVendors);
  if (customClassification.matchSource === 'custom') {
    cat = customClassification.category;
    sub = customClassification.subcategory;
    classification = customClassification;
  }

  return {
    transaction: {
      date,
      desc,
      cat,
      sub,
      baseCat,
      baseSub,
      amt: amount,
      flow,
      type,
      ym: date.substring(0, 7),
      currency: currency || undefined,
      ref: ref || undefined,
      source: profile.source,
      ...sources,
      matchedVendor: classification.matchedVendor,
      matchedAlias: classification.matchedAlias,
      matchedVendorId: classification.matchedVendorId,
      matchedRegion: classification.matchedRegion,
      matchSource: classification.matchSource,
      matchStrategy: classification.matchStrategy,
      confidence: classification.confidence,
    },
    vendorObservation: buildVendorObservation(
      {
        date,
        desc,
        amt: amount,
      },
      classification,
    ),
  };
}

export function parseCSV(file, customVendors = {}) {
  return new Promise((resolve, reject) => {
    Papa.parse(file, {
      header: true,
      skipEmptyLines: true,
      complete: (results) => {
        const data = results.data;
        if (data.length === 0) {
          resolve({
            transactions: [],
            rejectedRows: [],
            summary: {
              detectedProfileId: 'empty',
              detectedProfileLabel: 'Empty CSV',
              totalRows: 0,
              processedRows: 0,
              skippedRows: 0,
              warnings: [],
              skippedReasonCounts: {},
              skippedDetails: [],
            },
          });
          return;
        }

        const columns = Object.keys(data[0]);
        const { profile, headerLookup } = detectProfile(columns);

        if (!profile) {
          reject(
            new Error(
              `Unknown CSV format. Validation category: unsupported-file-shape. Columns: ${columns.join(', ')}`,
            ),
          );
          return;
        }

        const { warnings, validationCategories } = buildWarnings(profile, headerLookup);
        const parserWarnings = [
          ...new Set(
            (results.errors || []).map((error) => {
              const row = Number.isInteger(error.row) ? ` (data row ${error.row + 1})` : '';
              return `CSV parser: ${error.message}${row}`;
            }),
          ),
        ];
        warnings.push(...parserWarnings);
        if (parserWarnings.length > 0) {
          validationCategories['parser-warning'] = parserWarnings.length;
        }
        const processed = [];
        const vendorObservations = [];
        const rejectedRows = [];
        const skippedDetails = [];
        const skippedReasonCounts = {};
        const ambiguousRows = [];

        // Decide the number style once for the whole file from the amounts that can only be
        // read one way. No clue, or clues that disagree, means no guess: 1.234 rows are held
        // back for the user to decide.
        const decimalHints = new Set();
        for (const row of data) {
          const hint = amountDecimalHint(
            findFirstMapped(row, headerLookup, profile.amountPriority)?.value,
          );
          if (hint) decimalHints.add(hint);
        }
        let decimalSeparator = null;
        if (decimalHints.size === 1) {
          decimalSeparator = [...decimalHints][0];
        } else if (decimalHints.size === 0 && profile.source.startsWith('revolut')) {
          // Revolut exports write a dot decimal and no thousands separator.
          decimalSeparator = '.';
        }

        for (const [index, row] of data.entries()) {
          const result = buildTransaction(row, profile, headerLookup, customVendors, index + 2, {
            decimalSeparator,
          });
          if (result.ambiguous) {
            ambiguousRows.push(result.ambiguous);
            const reason = AMBIGUOUS_AMOUNT_REASON;
            rejectedRows.push({ rowNumber: result.ambiguous.rowNumber, reason });
            skippedDetails.push(`Row ${result.ambiguous.rowNumber}: ${reason}`);
            skippedReasonCounts[reason] = (skippedReasonCounts[reason] || 0) + 1;
            validationCategories['ambiguous-amount'] =
              (validationCategories['ambiguous-amount'] || 0) + 1;
            continue;
          }
          if (result.error) {
            rejectedRows.push(result.error);
            skippedDetails.push(`Row ${result.error.rowNumber}: ${result.error.reason}`);
            const reason = result.error.reason;
            skippedReasonCounts[reason] = (skippedReasonCounts[reason] || 0) + 1;
            if (reason.includes('invalid amount')) {
              validationCategories['suspicious-amount'] =
                (validationCategories['suspicious-amount'] || 0) + 1;
            } else if (reason.includes('invalid date')) {
              validationCategories['suspicious-date'] =
                (validationCategories['suspicious-date'] || 0) + 1;
            } else if (reason.includes('missing description')) {
              validationCategories['missing-description'] =
                (validationCategories['missing-description'] || 0) + 1;
            } else if (reason.includes('zero-value')) {
              validationCategories['zero-value-row'] =
                (validationCategories['zero-value-row'] || 0) + 1;
            } else if (reason.includes('non-completed')) {
              validationCategories['non-completed-transaction'] =
                (validationCategories['non-completed-transaction'] || 0) + 1;
            }
            continue;
          }
          processed.push(result.transaction);
          if (result.vendorObservation) {
            vendorObservations.push(result.vendorObservation);
          }
        }

        if (ambiguousRows.length > 0) {
          const count = `${ambiguousRows.length} amount${ambiguousRows.length === 1 ? '' : 's'}`;
          warnings.push(
            decimalHints.size > 1
              ? `This file mixes number styles (such as 1.234,56 and 1,234.56), so ${count} like 1.234 could not be read safely.`
              : `No other amount in this file shows its number style, so ${count} like 1.234 could not be read safely.`,
          );
          warnings.push('Choose a reading for each of them in the review before importing.');
        }

        const payload = {
          transactions: processed,
          rejectedRows,
          summary: {
            detectedProfileId: profile.id,
            detectedProfileLabel: profile.label,
            totalRows: data.length,
            processedRows: processed.length,
            skippedRows: skippedDetails.length,
            warnings,
            skippedReasonCounts,
            skippedDetails,
            validationCategories,
            unknownVendorCount: vendorObservations.length,
          },
          vendorObservations: mergeVendorObservations(vendorObservations),
        };

        const validated = ParsedCSVSchema.safeParse(payload);
        if (!validated.success) {
          reject(validated.error);
          return;
        }

        // Not part of the persisted schema: only the import screen uses it.
        resolve(ambiguousRows.length > 0 ? { ...validated.data, ambiguousRows } : validated.data);
      },
      error: (error) => {
        reject(error);
      },
    });
  });
}

// The key uses the currency the row was imported with (baseCurrency), so a manual
// currency correction does not change identity: re-imports still dedupe and
// category overrides still match.
// Identity uses the imported currency, so a manual currency override never changes it.
const importedCurrency = (t) => (t.baseCurrency !== undefined ? t.baseCurrency : t.currency);

export function txKey(t) {
  return [t.date, t.desc, t.amt, t.type, t.flow, importedCurrency(t) || '', t.ref || ''].join('|');
}

function legacyTxKey(t) {
  return [t.date, t.desc, t.amt, t.type, t.flow, importedCurrency(t) || ''].join('|');
}

export function analyzeTransactionImport(existing, incoming) {
  const existingReferenceKeys = new Set(
    existing.filter((transaction) => transaction.ref).map(txKey),
  );
  const remainingLegacyCounts = new Map();
  for (const transaction of existing.filter((candidate) => !candidate.ref)) {
    const key = legacyTxKey(transaction);
    remainingLegacyCounts.set(key, (remainingLegacyCounts.get(key) || 0) + 1);
  }
  const seenIncomingKeys = new Set();
  const acceptedTransactions = [];
  const duplicateTransactions = [];
  let existingDuplicateCount = 0;
  let fileDuplicateCount = 0;

  for (const transaction of incoming) {
    const key = txKey(transaction);
    const legacyKey = legacyTxKey(transaction);
    const remainingLegacyCount = remainingLegacyCounts.get(legacyKey) || 0;
    let duplicateSource = null;

    if (transaction.ref && existingReferenceKeys.has(key)) {
      duplicateSource = 'existing';
    } else if (remainingLegacyCount > 0) {
      duplicateSource = 'existing';
      remainingLegacyCounts.set(legacyKey, remainingLegacyCount - 1);
    } else if (seenIncomingKeys.has(key)) {
      duplicateSource = 'file';
    }

    seenIncomingKeys.add(key);
    if (duplicateSource) {
      duplicateTransactions.push({ transaction, duplicateSource });
      if (duplicateSource === 'existing') existingDuplicateCount += 1;
      else fileDuplicateCount += 1;
      continue;
    }

    acceptedTransactions.push(transaction);
  }

  return {
    acceptedTransactions,
    duplicateTransactions,
    duplicateCount: duplicateTransactions.length,
    existingDuplicateCount,
    fileDuplicateCount,
  };
}

export function mergeTransactions(existing, newTxns) {
  const { acceptedTransactions } = analyzeTransactionImport(existing, newTxns);
  return [...existing, ...acceptedTransactions].sort((a, b) => a.date.localeCompare(b.date));
}
