import { z } from 'zod';
import { AppDataSchema } from './appStateSchema.js';
import { validateState } from './validateState.js';
// Every top-level workspace field may change. Derived from the schema so a new field can
// never be saved locally but refused here (the client sends each field that differs).
export const WORKSPACE_FIELDS = Object.freeze(Object.keys(AppDataSchema.shape));
const fields = WORKSPACE_FIELDS;
const schema = z
  .object({
    version: z.number().int().nonnegative(),
    changes: z
      .array(z.object({ field: z.enum(fields), value: z.unknown() }).strict())
      .max(fields.length),
  })
  .strict();

export function applyWorkspaceChanges(current, request) {
  const parsed = schema.safeParse(request);
  if (
    !parsed.success ||
    new Set(parsed.data.changes.map((x) => x.field)).size !== parsed.data.changes.length
  )
    throw Object.assign(new Error('Invalid workspace changes'), { status: 400 });
  if (parsed.data.version !== current.version)
    throw Object.assign(new Error('Version conflict'), { status: 409, body: current });
  if (!current.data) throw new Error('Encrypted workspace has not been initialized');
  const next = structuredClone(current.data);
  for (const change of parsed.data.changes) next.data[change.field] = change.value;
  return validateState(next);
}
