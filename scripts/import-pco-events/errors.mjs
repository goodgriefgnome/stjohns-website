// Copied from goodgriefgnome/cloudflare-planning-center-calendar e97bece (MIT).
// Errors that carry a short safe code, so logs never contain secrets or response bodies.
const CODES = new Set(['PCO_CREDENTIALS_MISSING', 'PCO_RESPONSE_INVALID', 'EVENT_DATA_INVALID', 'CALENDAR_EMPTY']);

export class CalendarError extends Error {
  constructor(code, detail) {
    super(detail ? `${code}: ${detail}` : code);
    this.code = code;
  }
}

export function diagnosticCode(error, fallback = 'IMPORT_FAILED') {
  // Return only application-owned identifiers. Never expose exception messages,
  // request URLs, response bodies, secrets, or arbitrary error.code properties.
  const code = error instanceof CalendarError ? error.code : null;
  return CODES.has(code) || /^PCO_HTTP_[1-5]\d{2}$/.test(code || '') ? code : fallback;
}
