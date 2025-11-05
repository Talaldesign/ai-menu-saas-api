import { Pool } from 'pg';

let _control: Pool | null = null;
export function controlPlane() {
  if (_control) return _control;
  const url = process.env.CONTROL_PLANE_DB!;
  _control = new Pool({
    connectionString: url,
    ssl: { rejectUnauthorized: false }
  });
  return _control;
}

const tenantPools: Record<string, Pool> = {};

export function getTenantPool(cfg: {
  host: string; port?: number; db: string; user: string; password: string; ssl?: boolean
}) {
  const key = `${cfg.host}:${cfg.port || 6543}/${cfg.db}:${cfg.user}`;
  if (tenantPools[key]) return tenantPools[key];
  const pool = new Pool({
    host: cfg.host,
    port: cfg.port || 6543,
    database: cfg.db,
    user: cfg.user,
    password: cfg.password,
    ssl: cfg.ssl === false ? false : { rejectUnauthorized: false },
    max: 5,
    idleTimeoutMillis: 10000
  });
  tenantPools[key] = pool;
  return pool;
}
