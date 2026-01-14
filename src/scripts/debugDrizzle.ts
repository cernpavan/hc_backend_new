import { neon, NeonQueryFunction } from '@neondatabase/serverless';
import dotenv from 'dotenv';
import { and, desc, eq, gte, sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/neon-http';
import * as schema from '../db/schema.js';

dotenv.config();

const connection = neon(process.env.DATABASE_URL!);
const db = drizzle(connection as NeonQueryFunction<boolean, boolean>, { schema });

const DAY_IN_MS = 86400000;

async function debugDrizzleFeed() {
    try {
        const page = 1;
        const limit = 15;
        const offset = (page - 1) * limit;

        console.log('\n🔧 Debug Info:');
        console.log('Page:', page);
        console.log('Limit:', limit);
        console.log('Offset:', offset);

        const oneDayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);
        console.log('oneDayAgo:', oneDayAgo.toISOString());

        // Test 1: Query WITHOUT offset (should work)
        console.log('\n📝 Test 1: Without offset/limit...');
        const test1 = await db.query.posts.findMany({
            where: and(
                eq(schema.posts.isDeleted, false),
                eq(schema.posts.isSoftDeleted, false),
                gte(schema.posts.createdAt, oneDayAgo)
            ),
            orderBy: [desc(schema.posts.createdAt)],
            with: {
                author: {
                    columns: {
                        id: true,
                        username: true,
                    },
                },
            },
        });
        console.log('Result count:', test1.length);

        // Test 2: Query WITH offset (might be broken)
        console.log('\n📝 Test 2: With offset=0, limit=15...');
        const test2 = await db.query.posts.findMany({
            where: and(
                eq(schema.posts.isDeleted, false),
                eq(schema.posts.isSoftDeleted, false),
                gte(schema.posts.createdAt, oneDayAgo)
            ),
            orderBy: [desc(schema.posts.createdAt)],
            offset: 0,
            limit: 15,
            with: {
                author: {
                    columns: {
                        id: true,
                        username: true,
                    },
                },
            },
        });
        console.log('Result count:', test2.length);

        // Test 3: Query WITH offset but no time filter (like relatable)
        console.log('\n📝 Test 3: With offset but no time filter...');
        const test3 = await db.query.posts.findMany({
            where: and(
                eq(schema.posts.isDeleted, false),
                eq(schema.posts.isSoftDeleted, false)
            ),
            orderBy: [desc(schema.posts.reactionRelatable), desc(schema.posts.createdAt)],
            offset: 0,
            limit: 15,
            with: {
                author: {
                    columns: {
                        id: true,
                        username: true,
                    },
                },
            },
        });
        console.log('Result count:', test3.length);

        // Test 4: Query WITH offset + SQL orderBy (like trending)
        console.log('\n📝 Test 4: With offset + SQL orderBy...');
        const test4 = await db.query.posts.findMany({
            where: and(
                eq(schema.posts.isDeleted, false),
                eq(schema.posts.isSoftDeleted, false),
                gte(schema.posts.createdAt, oneDayAgo)
            ),
            orderBy: [
                desc(
                    sql`${schema.posts.upvotes} + ${schema.posts.commentCount} * 2 + ${schema.posts.reactionRelatable} + ${schema.posts.reactionHot} + ${schema.posts.reactionFeltThis}`
                ),
                desc(schema.posts.createdAt),
            ],
            offset: 0,
            limit: 15,
            with: {
                author: {
                    columns: {
                        id: true,
                        username: true,
                    },
                },
            },
        });
        console.log('Result count:', test4.length);

        // Test 5: Check if the SQL orderBy with division causes issues
        console.log('\n📝 Test 5: With complex SQL orderBy (division)...');
        const sevenDaysAgo = new Date(Date.now() - 7 * DAY_IN_MS);
        const test5 = await db.query.posts.findMany({
            where: and(
                eq(schema.posts.isDeleted, false),
                eq(schema.posts.isSoftDeleted, false),
                gte(schema.posts.createdAt, sevenDaysAgo)
            ),
            orderBy: [
                desc(
                    sql`(${schema.posts.upvotes} + ${schema.posts.commentCount} * 2 + ${schema.posts.reactionRelatable} + ${schema.posts.reactionHot} + ${schema.posts.reactionFeltThis}) / (1.0 + EXTRACT(EPOCH FROM (NOW() - ${schema.posts.createdAt})) / 21600.0)`
                ),
                desc(schema.posts.createdAt),
            ],
            offset: 0,
            limit: 15,
            with: {
                author: {
                    columns: {
                        id: true,
                        username: true,
                    },
                },
            },
        });
        console.log('Result count:', test5.length);

    } catch (error) {
        console.error('Error:', error);
    }
}

debugDrizzleFeed();
