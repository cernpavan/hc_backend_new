import { neon } from '@neondatabase/serverless';
import dotenv from 'dotenv';

dotenv.config();

const sql = neon(process.env.DATABASE_URL!);

async function debugFeed() {
    try {
        // Check current DB time and post timestamps
        const timeCheck = await sql`
      SELECT 
        created_at,
        NOW() as db_now,
        NOW() - INTERVAL '24 hours' as one_day_ago,
        NOW() - INTERVAL '7 days' as seven_days_ago,
        created_at >= NOW() - INTERVAL '24 hours' as within_24h,
        created_at >= NOW() - INTERVAL '7 days' as within_7d
      FROM posts 
      WHERE is_deleted = false
      LIMIT 5
    `;

        console.log('\n📊 Time Check:');
        console.log(JSON.stringify(timeCheck, null, 2));

        // Check what the query returns with and without time filter
        const withFilter = await sql`
      SELECT id, created_at
      FROM posts 
      WHERE is_deleted = false 
        AND is_soft_deleted = false 
        AND created_at >= NOW() - INTERVAL '24 hours'
      ORDER BY created_at DESC
      LIMIT 15
      OFFSET 0
    `;

        console.log('\n📝 With 24h filter:', withFilter.length, 'posts');

        const withoutFilter = await sql`
      SELECT id, created_at
      FROM posts 
      WHERE is_deleted = false 
        AND is_soft_deleted = false 
      ORDER BY created_at DESC
      LIMIT 15
      OFFSET 0
    `;

        console.log('📝 Without time filter:', withoutFilter.length, 'posts');

        // Test with JavaScript Date
        const oneDayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);
        console.log('\n📅 JavaScript oneDayAgo:', oneDayAgo.toISOString());

        const jsDateFilter = await sql`
      SELECT id, created_at
      FROM posts 
      WHERE is_deleted = false 
        AND is_soft_deleted = false 
        AND created_at >= ${oneDayAgo}
      ORDER BY created_at DESC
      LIMIT 15
      OFFSET 0
    `;

        console.log('📝 With JS Date filter:', jsDateFilter.length, 'posts');

    } catch (error) {
        console.error('Error:', error);
    }
}

debugFeed();
