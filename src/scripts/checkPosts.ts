import { neon } from '@neondatabase/serverless';
import dotenv from 'dotenv';

dotenv.config();

const sql = neon(process.env.DATABASE_URL!);

async function checkPosts() {
    try {
        // Check total posts
        const totalResult = await sql`SELECT COUNT(*) as total FROM posts WHERE is_deleted = false`;
        console.log('\n📊 Total Posts:', totalResult[0].total);

        // Check recent posts
        const recentPosts = await sql`
      SELECT id, LEFT(content, 100) as content_preview, created_at, upvotes, 
             reaction_relatable, reaction_hot, comment_count
      FROM posts 
      WHERE is_deleted = false 
      ORDER BY created_at DESC 
      LIMIT 5
    `;

        console.log('\n📝 Recent Posts:');
        recentPosts.forEach((post, i) => {
            console.log(`\n${i + 1}. Created: ${post.created_at}`);
            console.log(`   Content: ${post.content_preview}...`);
            console.log(`   Upvotes: ${post.upvotes}, Relatable: ${post.reaction_relatable}, Hot: ${post.reaction_hot}, Comments: ${post.comment_count}`);
        });

        // Check posts in last 24 hours (for trending)
        const last24h = await sql`
      SELECT COUNT(*) as total 
      FROM posts 
      WHERE is_deleted = false 
      AND created_at >= NOW() - INTERVAL '24 hours'
    `;
        console.log('\n⏰ Posts in last 24 hours (for /trending):', last24h[0].total);

        // Check posts in last 7 days (for default /feed)
        const last7d = await sql`
      SELECT COUNT(*) as total 
      FROM posts 
      WHERE is_deleted = false 
      AND created_at >= NOW() - INTERVAL '7 days'
    `;
        console.log('📅 Posts in last 7 days (for /feed):', last7d[0].total);

    } catch (error) {
        console.error('Error:', error);
    }
}

checkPosts();
