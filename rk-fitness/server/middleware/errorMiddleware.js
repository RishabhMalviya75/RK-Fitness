const notFound = (req, res) => {
  res.status(404).json({
    success: false,
    message: 'Route not found',
  });
};

// Body-parser errors carry status/type and, for syntax errors, the raw body on `err.body`.
// Only a fixed, safe message is ever returned: the parser's own message can include a
// fragment of the request body or an internal file path.
const BODY_PARSER_MESSAGES = {
  'entity.parse.failed': 'Malformed JSON in request body',
  'entity.too.large': 'Request body exceeds the 1 MB limit',
  'entity.verify.failed': 'Request body could not be verified',
  'encoding.unsupported': 'Unsupported request body encoding',
  'charset.unsupported': 'Unsupported request body charset',
  'request.aborted': 'Request body was aborted',
  'request.size.invalid': 'Request body size is invalid',
};

const resolveStatus = (err, res) => {
  for (const candidate of [err && err.status, err && err.statusCode, res.statusCode]) {
    if (Number.isInteger(candidate) && candidate >= 400 && candidate <= 599) return candidate;
  }
  return 500;
};

// eslint-disable-next-line no-unused-vars
const errorHandler = (err, req, res, next) => {
  let statusCode = resolveStatus(err, res);
  let message;

  if (err && err.name === 'ValidationError') {
    statusCode = 400;
    message = Object.values(err.errors)
      .map((detail) => detail.message)
      .join('; ');
  } else if (err && err.name === 'CastError') {
    statusCode = 400;
    message = `Invalid ${err.path}`;
  } else if (err && err.code === 11000) {
    statusCode = 409;
    const field = Object.keys(err.keyPattern || {}).join(', ') || 'value';
    message = `Duplicate ${field}`;
  } else if (err && (err.name === 'JsonWebTokenError' || err.name === 'TokenExpiredError')) {
    statusCode = 401;
    message = err.name === 'TokenExpiredError' ? 'Token expired' : 'Not authorized, token failed';
  } else if (err && err.message === 'Not allowed by CORS') {
    statusCode = 403;
    message = 'Not allowed by CORS';
  } else if (err && BODY_PARSER_MESSAGES[err.type]) {
    message = BODY_PARSER_MESSAGES[err.type];
  } else if (err && err.name === 'SyntaxError' && err.body !== undefined) {
    // Fallback for older body-parser versions that did not set `type`.
    statusCode = 400;
    message = 'Malformed JSON in request body';
  } else {
    // Application errors are returned directly by controllers. Anything that reaches this
    // handler is unexpected, so its message is never exposed.
    message = statusCode >= 500 ? 'Internal server error' : 'Request could not be processed';
  }

  // Never log the raw parser message or the request body: either can contain secrets or
  // personal data. The status and sanitized message are enough to investigate.
  if (process.env.NODE_ENV !== 'production') {
    console.error(`[error] ${statusCode} ${message}`);
  }

  res.status(statusCode).json({
    success: false,
    message,
  });
};

module.exports = { notFound, errorHandler };
