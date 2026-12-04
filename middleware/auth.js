const { HttpError } = require('../lib/errors');

function requireAuth(req, res, next) {
  if (!req.session || !req.session.user) {
    return next(new HttpError(401, 'Please sign in to continue.'));
  }
  return next();
}

module.exports = { requireAuth };
