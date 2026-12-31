import 'dotenv/config';
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { getSql, closeDb } from './index.js';

const __dirname = dirname(fileURLToPath(import.meta.url));

async function init() {
  const schemaPath = join(__dirname, '..', '..', 'sql', 'schema.sql');
  const ddl = await readFile(schemaPath, 'utf8');
  const sql = getSql();
  await sql.unsafe(ddl);
  console.log('Database initialized successfully from sql/schema.sql (14 tables ready).');
}

init()
  .catch((err) => {
    console.error('Database init failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await closeDb();
  });
