import { z } from 'zod';
import { SUPPORTED_DISPLAY_CURRENCIES } from './stateConstants.js';

/*
 * Investment ("wealth") data brought over from Ledgerline (Plan 5, Phase 2). Shapes follow
 * Ledgerline's model so its calculations port unchanged; brokers are referred to by name, as
 * SSB's portfolio holdings already do (`holding.broker`).
 */

const IsoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD');
const Currency = z.enum(SUPPORTED_DISPLAY_CURRENCIES);

/** What a holding is. Market kinds have a ticker; the others are balances or contracts. */
export const HOLDING_KINDS = [
  'stock',
  'etf',
  'fund',
  'bond',
  'deposit',
  'pension',
  'crypto',
  'other',
];
export const MARKET_HOLDING_KINDS = ['stock', 'etf', 'fund', 'crypto'];

/** Best guess of the kind from SSB's free-text asset class (used to migrate older holdings). */
export function kindFromAssetClass(assetClass) {
  const value = String(assetClass || '')
    .trim()
    .toLowerCase();
  if (/^(stock|stocks|share|shares|equity|equities|actiuni)$/.test(value)) return 'stock';
  if (/etf/.test(value)) return 'etf';
  if (/fund|fond/.test(value)) return 'fund';
  if (/bond|obliga|titluri|treasury/.test(value)) return 'bond';
  if (/deposit|depozit/.test(value)) return 'deposit';
  if (/pension|pensie|pilon|pillar/.test(value)) return 'pension';
  if (/crypto|bitcoin|btc|eth/.test(value)) return 'crypto';
  return value ? 'other' : 'stock';
}

/** A broker or account provider, and how its gains are taxed in Romania. */
export const BrokerSchema = z.object({
  name: z.string().trim().min(1).max(80),
  residence: z.enum(['foreign', 'romanian']).default('foreign'),
});

export const INVESTMENT_TRANSACTION_TYPES = [
  'buy',
  'sell',
  'dividend',
  'interest',
  'tax',
  'fee',
  'deposit',
  'withdrawal',
  'transfer',
];

export const InvestmentTransactionSchema = z
  .object({
    id: z.string().min(1).max(80),
    /** Broker name, matching `holding.broker`. */
    broker: z.string().trim().min(1).max(80),
    date: IsoDate,
    type: z.enum(INVESTMENT_TRANSACTION_TYPES),
    symbol: z.string().trim().max(32).default(''),
    quantity: z.number().finite().nonnegative().nullable().default(null),
    price: z.number().finite().nonnegative().nullable().default(null),
    /** Cash effect on the account in `currency`: negative for buys, fees and taxes. */
    amount: z.number().finite(),
    currency: Currency,
    source: z.enum(['manual', 'xtb']).default('manual'),
    /** For tax rows: withheld abroad, or Romanian tax already withheld by the broker. */
    taxKind: z.enum(['foreign', 'romanian']).nullable().default(null),
    /** Broker's own operation id, used to skip duplicates on re-import. */
    externalId: z.string().max(80).nullable().default(null),
    notes: z.string().max(2000).default(''),
  })
  .refine(
    (t) => (t.type === 'buy' || t.type === 'sell' ? t.quantity !== null && t.quantity > 0 : true),
    { message: 'Buys and sells need a quantity', path: ['quantity'] },
  );

/** Answers to the risk questionnaire (question id → chosen option score 1–5). */
export const RiskProfileSchema = z.object({
  answers: z.record(z.string().max(40), z.number().int().min(1).max(5)),
  completedAt: z.string().max(40),
});

/** Target share of growth assets and the drift allowed before rebalancing. */
export const AllocationTargetSchema = z.object({
  growthShare: z.number().min(0).max(1),
  band: z.number().min(0.01).max(0.25),
});

/** Inputs for the life plan. Money in RON per month, today's prices (real terms). */
export const LifePlanSchema = z.object({
  birthYear: z.number().int().min(1920).max(2020),
  retirementAge: z.number().int().min(40).max(80),
  lifeExpectancy: z.number().int().min(60).max(110),
  netSalary: z.number().min(0).max(1e7),
  salaryGrowth: z.number().min(-0.05).max(0.1),
  spending: z.number().min(0).max(1e7),
  retirementSpending: z.number().min(0).max(1e7),
  statePension: z.number().min(0).max(1e7),
  realReturn: z.number().min(-0.05).max(0.15),
});

/** Editable Romanian tax rates; null means "use the built-in defaults". */
export const TaxRulesSchema = z.object({
  dividendRate: z.number().min(0).max(1),
  interestRate: z.number().min(0).max(1),
  foreignGainRate: z.number().min(0).max(1),
  roBrokerLongRate: z.number().min(0).max(1),
  roBrokerShortRate: z.number().min(0).max(1),
  cassRate: z.number().min(0).max(1),
  /** Gross minimum wage per tax year (the value in force on 1 January). */
  minimumWage: z.record(z.string().regex(/^\d{4}$/), z.number().positive()),
});

/** One line of the change history. */
export const ChangeItemSchema = z.object({
  collection: z.string().max(40),
  id: z.string().max(80),
  action: z.enum(['added', 'changed', 'removed']),
  name: z.string().max(200),
  fields: z.array(z.string().max(60)).max(60),
});

export const ChangeEntrySchema = z.object({
  id: z.string().min(1).max(80),
  /** ISO timestamp. */
  at: z.string().max(40),
  label: z.string().max(200),
  counts: z.object({
    added: z.number().int().nonnegative(),
    changed: z.number().int().nonnegative(),
    removed: z.number().int().nonnegative(),
  }),
  items: z.array(ChangeItemSchema).max(60),
  /** Earlier versions of what the change touched; dropped for older entries. */
  undo: z
    .object({
      added: z.record(z.string(), z.array(z.string())),
      before: z.record(z.string(), z.array(z.unknown())),
      singletons: z.record(z.string(), z.unknown()),
    })
    .nullable()
    .default(null),
  undoneAt: z.string().max(40).nullable().default(null),
});

/** Workspace fields added in schema version 2, with their empty values. */
export const WEALTH_DEFAULTS = Object.freeze({
  brokers: [],
  investmentTransactions: [],
  riskProfile: null,
  allocationTarget: null,
  lifePlan: null,
  taxRules: null,
  changeLog: [],
});

/** Holding fields added in schema version 2. */
export const HOLDING_V2_DEFAULTS = Object.freeze({
  annualRate: null,
  maturityDate: null,
  pensionPillar: null,
  notes: '',
});
