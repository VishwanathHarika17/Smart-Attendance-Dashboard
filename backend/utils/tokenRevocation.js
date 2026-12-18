const crypto = require('crypto');

/**
 * In-memory token revocation store (no schema changes required).
 * Note: Revocations apply to the running Node.js process; a persistent table
 * or shared store (e.g., Redis) would be needed for multi-instance persistence.
 */
const revokedJtis = new Map(); // jti -> expiresAtMs
const userInvalidatedBeforeMs = new Map(); // userId -> timestampMs

const cleanupTimer = setInterval(() => {
  const now = Date.now();
  for (const [jti, expiresAtMs] of revokedJtis.entries()) {
    if (now >= expiresAtMs) {
      revokedJtis.delete(jti);
    }
  }
}, 10 * 60 * 1000);

if (typeof cleanupTimer.unref === 'function') {
  cleanupTimer.unref();
}

function generateTokenId() {
  return crypto.randomUUID();
}

function revokeToken(decoded, fallbackTtlMs = 8 * 60 * 60 * 1000) {
  if (!decoded || !decoded.jti) return;
  const expiresAtMs = decoded.exp ? decoded.exp * 1000 : Date.now() + fallbackTtlMs;
  revokedJtis.set(decoded.jti, expiresAtMs);
}

function invalidateUserTokensBefore(userId, cutoffMs = Date.now()) {
  userInvalidatedBeforeMs.set(Number(userId), cutoffMs);
}

function isTokenRevoked(decoded) {
  if (!decoded) return true;

  if (decoded.jti && revokedJtis.has(decoded.jti)) {
    return true;
  }

  const cutoffMs = userInvalidatedBeforeMs.get(Number(decoded.userId));
  if (cutoffMs !== undefined) {
    const issuedAtMs =
      typeof decoded.issuedAtMs === 'number'
        ? decoded.issuedAtMs
        : typeof decoded.iat === 'number'
        ? decoded.iat * 1000
        : 0;
    if (issuedAtMs <= cutoffMs) {
      return true;
    }
  }

  return false;
}

module.exports = {
  generateTokenId,
  revokeToken,
  invalidateUserTokensBefore,
  isTokenRevoked,
};
