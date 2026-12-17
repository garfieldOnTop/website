export class HttpError extends Error {
  constructor(status, message, extra = {}) {
    super(message);
    this.status = status;
    this.extra = extra;
  }
}

export const badRequest = (message, extra) => new HttpError(400, message, extra);
export const notFound = (message = 'Not found') => new HttpError(404, message);
export const conflict = (message, extra) => new HttpError(409, message, extra);
export const tooMany = (message = 'Too many attempts. Please wait and try again.', retryAfter = 60) =>
  new HttpError(429, message, { retryAfter });
