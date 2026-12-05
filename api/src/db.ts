import sql from 'mssql';
import { config } from './config.js';

// A connection pool keeps a few database connections open and lends them to
// requests. Opening a new connection per request would be slow.
let pool: sql.ConnectionPool | undefined;

export async function getPool(database = config.db.database): Promise<sql.ConnectionPool> {
  if (pool && database === config.db.database) return pool;

  const p = new sql.ConnectionPool({
    server: config.db.server,
    database,
    user: config.db.user,
    password: config.db.password,
    options: {
      encrypt: true, // always use TLS to the database
      trustServerCertificate: config.db.trustServerCertificate,
    },
  });
  await p.connect();
  if (database === config.db.database) pool = p;
  return p;
}

export { sql };
