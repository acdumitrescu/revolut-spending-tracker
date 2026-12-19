/*
 * Workspace upgrade steps shared by the app and the server (Plan 5, Phase 2). Each step is a
 * pure function from version N to N+1 and never mutates its input. The server needs them too:
 * in encrypted mode it applies field changes onto the stored envelope, which may be older.
 */
import { HOLDING_V2_DEFAULTS, WEALTH_DEFAULTS, kindFromAssetClass } from './wealthSchema.js';

const isPlainObject = (value) =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value);

/** v1 -> v2: investment sections (empty) and holding kinds derived from the asset class. */
export function v1ToV2(state) {
  const data = isPlainObject(state.data) ? state.data : {};
  const holdings = Array.isArray(data.portfolioHoldings) ? data.portfolioHoldings : null;
  return {
    ...state,
    schemaVersion: 2,
    data: {
      ...structuredClone(WEALTH_DEFAULTS),
      ...data,
      ...(holdings
        ? {
            portfolioHoldings: holdings.map((holding) =>
              isPlainObject(holding)
                ? {
                    ...HOLDING_V2_DEFAULTS,
                    ...holding,
                    kind: holding.kind ?? kindFromAssetClass(holding.assetClass),
                  }
                : holding,
            ),
          }
        : {}),
    },
  };
}

/** Steps from version 1 upwards. Version 0 (unversioned) is handled in src/lib/migrations.js. */
export const VERSIONED_MIGRATIONS = Object.freeze([
  Object.freeze({ from: 1, to: 2, migrate: v1ToV2 }),
]);

/** Brings a versioned envelope up to `currentVersion`; anything else is returned unchanged. */
export function upgradeEnvelope(value, currentVersion) {
  if (!isPlainObject(value) || !Number.isSafeInteger(value.schemaVersion)) return value;
  let state = value;
  while (state.schemaVersion < currentVersion) {
    const step = VERSIONED_MIGRATIONS.find((candidate) => candidate.from === state.schemaVersion);
    if (!step) return state;
    state = step.migrate(state);
  }
  return state;
}
