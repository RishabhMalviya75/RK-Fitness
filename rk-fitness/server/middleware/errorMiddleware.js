const notFound = (req, res) => {
  res.status(404).json({
    success: false,
    message: 'Route not found',
  });
};

// eslint-disable-next-line no-unused-vars
const errorHandler = (err, req, res, next) => {
  // Default to 500, but explicitly read the status code that Express or another
  // middleware may have already set (e.g. 400 from json() parse failure).
  // Note: res.statusCode can be 0/undefined in edge cases, so we guard against that.
  let statusCode = res.statusCode !== undefined && res.statusCode >= 400 ? res.statusCode : 500;
  let message = err.message || 'Internal server error';

  if (err.name === 'ValidationError') {
    statusCode = 400;
    message = Object.values(err.errors)
      .map((detail) => detail.message)
      .join('; ');
  } else if (err.name === 'CastError') {
    statusCode = 400;
    message = `Invalid ${err.path}`;
  } else if (err.code === 11000) {
    statusCode = 409;
    const field = Object.keys(err.keyPattern || {}).join(', ') || 'value';
    message = `Duplicate ${field}`;
  } else if (err.name === 'JsonWebTokenError' || err.message === 'Not allowed by CORS') {
    statusCode = err.name === 'JsonWebTokenError' ? 401 : 403;
  }

  if (process.env.NODE_ENV !== 'production') {
    console.error(`[error] ${statusCode} ${message}`);
  }

  res.status(statusCode).json({
    success: false,
    message: statusCode >= 500 && process.env.NODE_ENV === 'production' ? 'Internal server error' : message,
  });
};

module.exports = { notFound, errorHandler };
