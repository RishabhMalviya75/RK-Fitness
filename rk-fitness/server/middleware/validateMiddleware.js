const mongoose = require('mongoose');

const isPlainObject = (value) =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

const validateBody = (validator) => (req, res, next) => {
  const { value, errors } = validator(req.body);

  if (errors && errors.length > 0) {
    return res.status(400).json({ success: false, message: errors.join('; '), errors });
  }

  req.body = value;
  return next();
};

// Only mirrors keys the handler declared; anything else (e.g. `role`) is dropped.
const sanitizeBody = (allowedKeys = []) => (req, res, next) => {
  if (isPlainObject(req.body)) {
    req.body = allowedKeys.reduce((acc, key) => {
      if (req.body[key] !== undefined) acc[key] = req.body[key];
      return acc;
    }, {});
  }
  return next();
};

const validateObjectId = (paramName = 'id') => (req, res, next) => {
  if (!mongoose.isValidObjectId(req.params[paramName])) {
    return res.status(400).json({ success: false, message: `Invalid ${paramName}` });
  }
  return next();
};

module.exports = { validateBody, sanitizeBody, validateObjectId };
