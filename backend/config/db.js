const mysql = require('mysql2/promise');
const env = require('./env');

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1']);
const isLocalDevelopment =
  !env.isProduction && LOCAL_HOSTS.has(env.db.host.toLowerCase());

const poolConfig = {
  host: env.db.host,
  port: env.db.port,
  user: env.db.user,
  password: env.db.password,
  database: env.db.database,
  waitForConnections: true,
  connectionLimit: env.db.connectionLimit,
  queueLimit: 0,
  dateStrings: true,
  timezone: 'Z',
};

if (isLocalDevelopment) {
  // Needed for MySQL 8 caching_sha2_password over non-TLS localhost connections
  poolConfig.allowPublicKeyRetrieval = true;
}

if (!isLocalDevelopment) {
  poolConfig.ssl = {
    rejectUnauthorized: true,
    minVersion: 'TLSv1.2',
  };
}

const pool = mysql.createPool(poolConfig);

/**
 * Verifies database connectivity and returns the active database & MySQL version.
 */
async function testConnection() {
  const connection = await pool.getConnection();
  try {
    await connection.ping();
    const [[info]] = await connection.query(
      'SELECT DATABASE() AS databaseName, VERSION() AS mysqlVersion'
    );
    return info;
  } finally {
    connection.release();
  }
}

async function closePool() {
  await pool.end();
}

module.exports = {
  pool,
  testConnection,
  closePool,
};
