import bcrypt from 'bcryptjs';
import dotenv from 'dotenv';
import { neon, NeonQueryFunction } from '@neondatabase/serverless';
import { drizzle } from 'drizzle-orm/neon-http';
import { eq } from 'drizzle-orm';
import * as schema from '../db/schema.js';

dotenv.config();

const connectionString = process.env.DATABASE_URL;

if (!connectionString) {
  console.error('DATABASE_URL environment variable is not set');
  process.exit(1);
}

const sql = neon(connectionString);
const db = drizzle(sql as NeonQueryFunction<boolean, boolean>, { schema });

const resetAdminPassword = async () => {
  try {
    const username = process.argv[2] || 'admin';
    const newPassword = process.argv[3] || 'Admin@123';

    const admin = await db.query.admins.findFirst({
      where: eq(schema.admins.username, username),
    });

    if (!admin) {
      console.log(`\n❌ Admin with username "${username}" not found!\n`);
      process.exit(1);
    }

    // Hash password
    const saltRounds = parseInt(process.env.BCRYPT_SALT_ROUNDS || '12');
    const hashedPassword = await bcrypt.hash(newPassword, saltRounds);

    await db
      .update(schema.admins)
      .set({
        password: hashedPassword,
        updatedAt: new Date(),
      })
      .where(eq(schema.admins.id, admin.id));

    console.log('\n✅ Password reset successfully!');
    console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
    console.log(`   Username: ${admin.username}`);
    console.log(`   New Password: ${newPassword}`);
    console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
    console.log('\n⚠️  Please change this password after login!\n');

    process.exit(0);
  } catch (error: any) {
    console.error('\n❌ Error resetting password:', error.message, '\n');
    process.exit(1);
  }
};

resetAdminPassword();
