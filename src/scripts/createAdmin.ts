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

const createAdmin = async () => {
  try {
    // Check if admin already exists
    const existingAdmin = await db.query.admins.findFirst({
      where: eq(schema.admins.role, 'admin'),
    });

    if (existingAdmin) {
      console.log('\n✅ Admin already exists:');
      console.log(`   Username: ${existingAdmin.username}`);
      console.log(`   Email: ${existingAdmin.email}`);
      console.log(`   Name: ${existingAdmin.name}`);
      console.log(`   Role: ${existingAdmin.role}`);
      console.log('\n⚠️  To see the password, you need to check your database or reset it.\n');
      process.exit(0);
    }

    // Get admin details from command line arguments or use defaults
    const username = process.argv[2] || 'admin';
    const password = process.argv[3] || 'admin123';
    const email = process.argv[4] || 'admin@hindiconfession.com';
    const name = process.argv[5] || 'Admin User';

    // Hash password
    const saltRounds = parseInt(process.env.BCRYPT_SALT_ROUNDS || '12');
    const hashedPassword = await bcrypt.hash(password, saltRounds);

    // Create admin
    const [admin] = await db
      .insert(schema.admins)
      .values({
        username,
        password: hashedPassword,
        email,
        name,
        role: 'admin',
        canDeletePosts: true,
        canBanUsers: true,
        canManageReports: true,
        canViewAnalytics: true,
        canManageSubadmins: true,
      })
      .returning();

    console.log('\n✅ Admin created successfully!');
    console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
    console.log(`   Username: ${admin.username}`);
    console.log(`   Password: ${password}`);
    console.log(`   Email: ${admin.email}`);
    console.log(`   Name: ${admin.name}`);
    console.log(`   Role: ${admin.role}`);
    console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
    console.log('\n⚠️  Please change the password after first login!\n');

    process.exit(0);
  } catch (error: any) {
    console.error('\n❌ Error creating admin:');
    if (error.code === '23505') {
      console.error('   Admin with this username or email already exists!');
    } else {
      console.error('   ', error.message);
    }
    console.log('\n');
    process.exit(1);
  }
};

// Run the script
createAdmin();
