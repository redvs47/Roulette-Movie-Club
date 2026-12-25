const jwt = require('jsonwebtoken');
const config = require('../config');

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
    req.user = { id: payload.id, username: payload.username, email: payload.email };
    next();
  });
}

module.exports = { authenticateToken };
