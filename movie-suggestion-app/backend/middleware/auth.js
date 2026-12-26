const jwt = require('jsonwebtoken');
const config = require('../config');
const db = require('../database');

// Checks the login token, and that the account still exists and hasn't been
// signed out everywhere since the token was made (token version).
function authenticateToken(req, res, next) {
  const authHeader = req.headers['authorization'] || '';
  const [scheme, token] = authHeader.split(' ');

  if (scheme !== 'Bearer' || !token) {
    return res.status(401).json({ error: 'Access token required' });
  }

  jwt.verify(token, config.jwtSecret, { algorithms: ['HS256'] }, (err, payload) => {
    if (err || payload.purpose) {
      // Media and calendar links carry a "purpose" and are not login tokens
      return res.status(401).json({ error: 'Invalid or expired token' });
    }
    db.getAsync('SELECT id, username, email, token_version, deleted_at FROM users WHERE id = ?', [payload.id])
      .then(user => {
        if (!user || user.deleted_at || (user.token_version || 0) !== (payload.tv || 0)) {
          return res.status(401).json({ error: 'Please log in again' });
        }
        req.user = { id: user.id, username: user.username, email: user.email };
        next();
      })
      .catch(next);
  });
}

module.exports = { authenticateToken };
