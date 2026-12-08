export class HttpError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
  }
}

export const notFound = (what = 'Resource') => new HttpError(404, 'not_found', `${what} not found`);
export const unauthorized = () => new HttpError(401, 'unauthorized', 'Sign in required');

/** Converts a PostgREST / Postgres error into an HttpError. */
export function fromDbError(err: { code?: string; message: string; details?: string | null }): HttpError {
  switch (err.code) {
    case '23505':
      return new HttpError(409, 'conflict', 'This item already exists', err.details ?? undefined);
    case '23503':
      return new HttpError(400, 'invalid_reference', 'A referenced item does not exist');
    case '23514':
    case '22P02':
      return new HttpError(400, 'invalid_value', err.message);
    case '42501':
      return new HttpError(403, 'forbidden', 'Not allowed');
    case 'P0002':
      return new HttpError(404, 'not_found', err.message);
    case '40001':
      return new HttpError(409, 'conflict', err.message);
    case 'PGRST116':
      return new HttpError(404, 'not_found', 'Resource not found');
    default:
      return new HttpError(500, 'db_error', 'Database error', err.message);
  }
}

/** Throws on a Supabase error and returns the data otherwise. */
export function unwrap<T>(res: { data: T | null; error: { code?: string; message: string; details?: string | null } | null }): T {
  if (res.error) throw fromDbError(res.error);
  return res.data as T;
}

/** Like unwrap, for queries that must return a row (.single()). */
export function unwrapOne<T = Record<string, unknown>>(res: {
  data: unknown;
  error: { code?: string; message: string; details?: string | null } | null;
}): T {
  if (res.error) throw fromDbError(res.error);
  if (res.data === null || res.data === undefined) throw notFound();
  return res.data as T;
}
