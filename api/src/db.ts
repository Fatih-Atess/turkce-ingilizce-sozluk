import sql from 'mssql';
import { config } from './config.js';

// A connection pool keeps a few database connections open and lends them to
// requests. Opening a new connection per request would be slow.
let pool: sql.ConnectionPool | undefined;

function connectionConfig(database: string): sql.config {
  const base = {
    server: config.db.server,
    database,
    // A paused free Azure SQL database can take up to a minute to wake up
    connectionTimeout: 60_000,
    options: {
      encrypt: true, // always use TLS to the database
      trustServerCertificate: config.db.trustServerCertificate,
    },
  };

  if (config.db.auth === 'entra') {
    // Azure: no password. The container's managed identity gets a token from
    // Entra ID and presents it to Azure SQL. The identity is chosen by the
    // AZURE_CLIENT_ID environment variable that Terraform sets.
    return { ...base, authentication: { type: 'azure-active-directory-default', options: { clientId: process.env.AZURE_CLIENT_ID } } };
  }

  // Local Docker SQL Server: classic user + password from api/.env
  return { ...base, user: config.db.user, password: config.db.password };
}

export async function getPool(database = config.db.database): Promise<sql.ConnectionPool> {
  if (pool && database === config.db.database) return pool;
  const p = new sql.ConnectionPool(connectionConfig(database));
  await p.connect();
  if (database === config.db.database) pool = p;
  return p;
}

export { sql };
