const dotenv = require('dotenv');
const path = require('path');

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const requiredVars = [
  'DB_HOST',
  'DB_PORT',
  'DB_USER',
  'DB_PASSWORD',
  'DB_NAME',
  'DB_POOL_LIMIT',
  'JWT_SECRET',
];

const missingVars = requiredVars.filter((key) => {
  const value = process.env[key];
  return value === undefined || String(value).trim() === '';
});

if (missingVars.length > 0) {
  throw new Error(
    `Missing required environment variables: ${missingVars.join(', ')}. ` +
      'Copy .env.example to .env and configure all required settings.'
  );
}

function parseStrictInt(rawValue, name, min, max) {
  const trimmed = String(rawValue).trim();
  if (!/^\d+$/.test(trimmed)) {
    throw new Error(`${name} must be an integer between ${min} and ${max}.`);
  }
  const num = Number(trimmed);
  if (!Number.isSafeInteger(num) || num < min || num > max) {
    throw new Error(`${name} must be an integer between ${min} and ${max}.`);
  }
  return num;
}

const port = process.env.PORT !== undefined && String(process.env.PORT).trim() !== ''
  ? parseStrictInt(process.env.PORT, 'PORT', 1, 65535)
  : 5000;

const dbPort = parseStrictInt(process.env.DB_PORT, 'DB_PORT', 1, 65535);
const dbPoolLimit = parseStrictInt(process.env.DB_POOL_LIMIT, 'DB_POOL_LIMIT', 1, 100);
const jwtSecret = String(process.env.JWT_SECRET).trim();

module.exports = {
  port,
  nodeEnv: process.env.NODE_ENV || 'development',
  isProduction: process.env.NODE_ENV === 'production',
  db: {
    host: String(process.env.DB_HOST).trim(),
    port: dbPort,
    user: String(process.env.DB_USER).trim(),
    password: String(process.env.DB_PASSWORD),
    database: String(process.env.DB_NAME).trim(),
    connectionLimit: dbPoolLimit,
  },
  jwt: {
    secret: jwtSecret,
    expiresIn: process.env.JWT_EXPIRES_IN || '8h',
    cookieName: 'sad_token',
  },
};
