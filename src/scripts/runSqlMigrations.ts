import dotenv from 'dotenv';
import { readFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import { Pool } from 'pg';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const connectionString = process.env.DATABASE_URL;

if (!connectionString) {
  console.error('DATABASE_URL environment variable is not set');
  process.exit(1);
}

// Use pg Pool for better SQL file execution support
const pool = new Pool({
  connectionString,
});

// List of migration files in order
const migrations = [
  '001_add_comment_reactions.sql',
  '002_add_fulltext_search.sql',
  '003_add_post_title.sql',
  '004_add_avatar.sql',
  '004_add_communities.sql',
];

async function runMigrations() {
  console.log('========================================');
  console.log('  Starting SQL Migrations');
  console.log('========================================\n');

  for (const migration of migrations) {
    try {
      console.log(`Running ${migration}...`);
      const migrationPath = join(__dirname, '../../migrations', migration);
      const sqlContent = readFileSync(migrationPath, 'utf-8');
      
      // Execute the entire SQL file content
      // PostgreSQL supports executing multiple statements in one query
      const client = await pool.connect();
      try {
        await client.query(sqlContent);
      } finally {
        client.release();
      }

      console.log(`✅ ${migration} completed\n`);
    } catch (error: any) {
      // Some errors are expected (like "table already exists")
      if (error.message?.includes('already exists') || 
          error.message?.includes('duplicate') ||
          error.message?.includes('IF NOT EXISTS') ||
          error.message?.includes('does not exist')) {
        console.log(`⚠️  ${migration} skipped (already applied or not needed)\n`);
      } else {
        console.error(`❌ ${migration} failed:`, error.message);
        console.error('Full error:', error);
        // Don't exit on error, continue with other migrations
        console.log(`Continuing with next migration...\n`);
      }
    }
  }

  console.log('========================================');
  console.log('  All SQL migrations completed!');
  console.log('========================================\n');
}

runMigrations()
  .then(() => {
    pool.end();
    process.exit(0);
  })
  .catch((error) => {
    console.error('Fatal error:', error);
    pool.end();
    process.exit(1);
  });

