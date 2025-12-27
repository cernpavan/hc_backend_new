import dotenv from 'dotenv';
import { neon } from '@neondatabase/serverless';

dotenv.config();

const sql = neon(process.env.DATABASE_URL!);

async function migrate() {
  try {
    console.log('Checking if avatar column exists...');

    // Check if column exists
    const check = await sql`
      SELECT column_name FROM information_schema.columns
      WHERE table_name = 'users' AND column_name = 'avatar'
    `;

    if (check.length > 0) {
      console.log('✓ Avatar column already exists!');
      return;
    }

    console.log('Adding avatar column...');

    // Add the avatar column
    await sql`ALTER TABLE users ADD COLUMN avatar VARCHAR(10) DEFAULT '😎' NOT NULL`;

    console.log('✓ Avatar column added successfully!');
  } catch (error: any) {
    console.error('✗ Migration error:', error.message);
    process.exit(1);
  }
}

migrate();
