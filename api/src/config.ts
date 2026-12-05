// All settings come from environment variables: locally from api/.env,
// in Azure from the Container App's settings (secrets via Key Vault).
// The code never contains a password.
function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing environment variable ${name}`);
  return value;
}

export const config = {
  port: Number(process.env.PORT ?? 8080),
  db: {
    server: required('DB_SERVER'),
    database: required('DB_NAME'),
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    // Local SQL Server in Docker uses a self-signed certificate
    trustServerCertificate: process.env.DB_TRUST_CERT === 'true',
  },
};
