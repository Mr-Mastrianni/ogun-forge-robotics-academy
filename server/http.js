// Small helpers shared by the API functions.

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export function json(res, status, body) {
  res.setHeader('Cache-Control', 'no-store');
  return res.status(status).json(body);
}

export function readBody(req) {
  let body = req.body;
  if (typeof body === 'string') {
    try {
      body = JSON.parse(body);
    } catch {
      body = {};
    }
  }
  return body && typeof body === 'object' ? body : {};
}

/** Text from user input: trimmed, length-capped, or '' when missing. */
export function text(v, max) {
  return typeof v === 'string' ? v.trim().slice(0, max) : '';
}

export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

/** Run a handler, turning thrown HttpErrors into JSON responses and hiding other errors. */
export function route(fn) {
  return async (req, res) => {
    try {
      await fn(req, res);
    } catch (err) {
      if (err instanceof HttpError) return json(res, err.status, { ok: false, error: err.message, ...(err.fields ? { fields: err.fields } : {}) });
      console.error(err);
      return json(res, 500, { ok: false, error: 'Something went wrong on our side. Please try again.' });
    }
  };
}
