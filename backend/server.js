const env = require('./config/env');
const { testConnection, closePool } = require('./config/db');
const app = require('./app');

let server = null;
let isShuttingDown = false;

async function gracefulShutdown(signal, exitFn = process.exit) {
  if (isShuttingDown) {
    return;
  }
  isShuttingDown = true;
  console.log(`Received ${signal}. Starting graceful shutdown...`);

  const forceExitTimer = setTimeout(() => {
    console.error('Forced shutdown after timeout.');
    exitFn(1);
  }, 10000);
  if (typeof forceExitTimer.unref === 'function') {
    forceExitTimer.unref();
  }

  try {
    if (server) {
      await new Promise((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      });
    }
    await closePool();
    clearTimeout(forceExitTimer);
    console.log('HTTP server and MySQL pool closed cleanly.');
    exitFn(0);
  } catch (err) {
    clearTimeout(forceExitTimer);
    console.error('Error during graceful shutdown:', err.message);
    exitFn(1);
  }
}

async function startServer() {
  try {
    await testConnection();
    console.log(`Connected to MySQL database "${env.db.database}" at ${env.db.host}:${env.db.port}`);

   server = app.listen(env.port, '0.0.0.0', () => {
      console.log(`Smart Attendance Dashboard running at http://localhost:${env.port}`);
    });

    process.once('SIGINT', () => gracefulShutdown('SIGINT'));
    process.once('SIGTERM', () => gracefulShutdown('SIGTERM'));
    return server;
  } catch (err) {
    console.error('Failed to start server:', err.message);
    process.exit(1);
  }
}

if (require.main === module) {
  startServer();
}

module.exports = {
  startServer,
  gracefulShutdown,
};
