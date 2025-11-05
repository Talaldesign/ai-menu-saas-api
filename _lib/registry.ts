import { controlPlane } from './db.js';

export async function fetchOrgBySlug(slug: string) {
  const sql = `
    select id, slug, name, plan,
           db_host, db_port, db_name, db_user, db_password, db_ssl
    from organizations
    where slug = $1
    limit 1
  `;
  const { rows } = await controlPlane().query(sql, [slug]);
  if (!rows.length) throw new Error('ORG_NOT_FOUND');
  const r = rows[0];
  return {
    id: r.id, slug: r.slug, name: r.name, plan: r.plan,
    db_host: r.db_host, db_port: r.db_port, db_name: r.db_name,
    db_user: r.db_user, db_password: r.db_password, db_ssl: r.db_ssl
  };
}
