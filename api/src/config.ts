// All settings come from environment variables: locally from api/.env,
// in Azure from the Container App's settings (written by Terraform).
// The code never contains a password.
import path from 'node:path';

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing environment variable ${name}`);
  return value;
}

export const config = {
  port: Number(process.env.PORT ?? 8080),
  // Which websites may call this API from a browser (CORS), comma separated
  allowedOrigins: (process.env.ALLOWED_ORIGIN ?? 'http://localhost:5173').split(','),
  // Run migrations + seed when the server starts (used in Azure)
  runMigrations: process.env.RUN_MIGRATIONS === 'true',
  // Folder with migrations/ and seed/ (repo's db/ folder locally, /app/db in Docker)
  dbDir: process.env.DB_DIR ?? path.resolve('../db'),
  // Entra ID: public identifiers (not secrets) used to validate tokens
  entra: {
    tenantId: required('ENTRA_TENANT_ID'),
    apiClientId: required('API_CLIENT_ID'),
  },
  // AWS S3 for word-list uploads. The access key itself is read by the AWS
  // SDK from AWS_ACCESS_KEY_ID / AWS_SECRET_ACCESS_KEY, which in Azure come
  // from Key Vault (never from code or plain settings).
  aws: {
    region: process.env.AWS_REGION ?? 'eu-central-1',
    uploadBucket: process.env.UPLOAD_BUCKET ?? '',
  },
  db: {
    server: required('DB_SERVER'),
    database: required('DB_NAME'),
    // "sql" = user + password (local Docker), "entra" = managed identity (Azure)
    auth: process.env.DB_AUTH === 'entra' ? 'entra' : 'sql',
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    // Local SQL Server in Docker uses a self-signed certificate
    trustServerCertificate: process.env.DB_TRUST_CERT === 'true',
  },
};
