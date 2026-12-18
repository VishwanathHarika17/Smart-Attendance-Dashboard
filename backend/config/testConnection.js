const { pool, testConnection, closePool } = require('./db');

async function runDatabaseCheck() {
  try {
    const info = await testConnection();
    console.log(
      `Connected to MySQL ${info.mysqlVersion} (database: ${info.databaseName})`
    );

    const [tables] = await pool.query('SHOW TABLES');
    console.log(`Tables found (${tables.length}):`);
    tables.forEach((row) => {
      const tableName = Object.values(row)[0];
      console.log(` - ${tableName}`);
    });
  } catch (err) {
    console.error('Database connection test failed:', err.message);
    process.exitCode = 1;
  } finally {
    await closePool();
  }
}

runDatabaseCheck();
