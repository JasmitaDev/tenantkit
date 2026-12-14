class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const asyncHandler = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

const notFound = (req, res, next) => next(new ApiError(404, `Route not found: ${req.originalUrl}`));

// eslint-disable-next-line no-unused-vars
const errorHandler = (err, req, res, next) => {
  let status = err.status || 500;
  let message = err.message || 'Server error';
  if (err.name === 'ZodError') {
    status = 400;
    message = err.errors.map((e) => `${e.path.join('.')}: ${e.message}`).join(', ');
  } else if (err.name === 'SequelizeUniqueConstraintError') {
    status = 409;
    message = `Already exists: ${err.errors.map((e) => e.path).join(', ')}`;
  } else if (err.name === 'SequelizeValidationError') {
    status = 400;
    message = err.errors.map((e) => e.message).join(', ');
  }
  if (status === 500) console.error(err);
  res.status(status).json({ success: false, message });
};

module.exports = { ApiError, asyncHandler, notFound, errorHandler };
