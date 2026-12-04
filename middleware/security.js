const { HttpError } = require('../lib/errors');

// Browsers cannot send application/json from a cross-site HTML form, so requiring it on
// state-changing requests blocks form-based CSRF. SameSite=Lax session cookies add a second layer.
function requireJson(req, res, next) {
  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
    const hasBody = Number(req.headers['content-length']) > 0 || Boolean(req.headers['transfer-encoding']);
    // A DELETE with no body is ordinary REST and cannot be sent cross-site by an HTML form.
    if (req.method === 'DELETE' && !hasBody) return next();
    if (!req.is('application/json')) return next(new HttpError(415, 'Requests must be sent as application/json.'));
  }
  return next();
}

function requireAdmin(req, res, next) {
  if (!req.session || !req.session.user) return next(new HttpError(401, 'Please sign in to continue.'));
  if (req.session.user.role !== 'ADMIN') return next(new HttpError(403, 'Administrator access is required.'));
  return next();
}

module.exports = { requireJson, requireAdmin };
