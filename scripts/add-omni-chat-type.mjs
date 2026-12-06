import pg from 'pg';
import { config } from 'dotenv';

config();

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });

try {
  // ADD VALUE IF NOT EXISTS is idempotent, so this is safe to re-run
  await pool.query("ALTER TYPE integration_type ADD VALUE IF NOT EXISTS 'omni_chat'");
  await pool.query("ALTER TYPE widget_type ADD VALUE IF NOT EXISTS 'omni_chat'");
  console.log('Migration completed successfully - added omni_chat integration and widget types');
} catch (e) {
  console.error('Error:', e.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
