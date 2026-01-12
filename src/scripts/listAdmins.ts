import dotenv from 'dotenv';
import { neon, NeonQueryFunction } from '@neondatabase/serverless';
import { drizzle } from 'drizzle-orm/neon-http';
import { desc } from 'drizzle-orm';
import * as schema from '../db/schema.js';

dotenv.config();

const connectionString = process.env.DATABASE_URL;

if (!connectionString) {
  console.error('DATABASE_URL environment variable is not set');
  process.exit(1);
}

const sql = neon(connectionString);
const db = drizzle(sql as NeonQueryFunction<boolean, boolean>, { schema });

const listAdmins = async () => {
  try {
    const admins = await db.query.admins.findMany({
      columns: {
        password: false,
      },
      orderBy: [desc(schema.admins.createdAt)],
    });

    if (admins.length === 0) {
      console.log('\n⚠️  No admins found in the database.');
      console.log('   Run: npm run create-admin\n');
      process.exit(0);
    }

    console.log('\n📋 Admin Users:');
    console.log('━'.repeat(100));

    admins.forEach((admin, index) => {
      console.log(`\n${index + 1}. ${admin.name} (${admin.role.toUpperCase()})`);
      console.log(`   Username: ${admin.username}`);
      console.log(`   Email: ${admin.email}`);
      console.log(`   Phone: ${admin.phone || 'Not set'}`);
      console.log(`   Active: ${admin.isActive ? 'Yes' : 'No'}`);
      console.log(`   Last Login: ${admin.lastLogin?.toLocaleString() || 'Never'}`);
      console.log(`   Permissions:`);
      console.log(`     - Delete Posts: ${admin.canDeletePosts ? '✓' : '✗'}`);
      console.log(`     - Ban Users: ${admin.canBanUsers ? '✓' : '✗'}`);
      console.log(`     - Manage Reports: ${admin.canManageReports ? '✓' : '✗'}`);
      console.log(`     - View Analytics: ${admin.canViewAnalytics ? '✓' : '✗'}`);
      console.log(`     - Manage Subadmins: ${admin.canManageSubadmins ? '✓' : '✗'}`);
      console.log(`   Created: ${admin.createdAt?.toLocaleString()}`);
    });

    console.log('\n' + '━'.repeat(100));
    console.log(`Total: ${admins.length} admin(s)\n`);

    process.exit(0);
  } catch (error: any) {
    console.error('\n❌ Error listing admins:', error.message, '\n');
    process.exit(1);
  }
};

listAdmins();
