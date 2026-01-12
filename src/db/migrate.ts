import { neon } from '@neondatabase/serverless';
import dotenv from 'dotenv';

dotenv.config();

const connectionString = process.env.DATABASE_URL;

if (!connectionString) {
  console.error('DATABASE_URL environment variable is not set');
  process.exit(1);
}

const sql = neon(connectionString);

const migrate = async () => {
  console.log('Starting database migration...\n');

  try {
    // Create enums
    console.log('Creating enums...');

    await sql`
      DO $$ BEGIN
        CREATE TYPE user_role AS ENUM ('user', 'admin', 'subadmin');
      EXCEPTION WHEN duplicate_object THEN null;
      END $$;
    `;

    await sql`
      DO $$ BEGIN
        CREATE TYPE language AS ENUM ('hindi', 'english', 'punjabi');
      EXCEPTION WHEN duplicate_object THEN null;
      END $$;
    `;

    await sql`
      DO $$ BEGIN
        CREATE TYPE theme AS ENUM ('light', 'dark');
      EXCEPTION WHEN duplicate_object THEN null;
      END $$;
    `;

    await sql`
      DO $$ BEGIN
        CREATE TYPE admin_role AS ENUM ('admin', 'subadmin');
      EXCEPTION WHEN duplicate_object THEN null;
      END $$;
    `;

    await sql`
      DO $$ BEGIN
        CREATE TYPE post_tag AS ENUM (
          'sexual-confession', 'fantasy-kinks', 'relationship-affair',
          'guilt-regret', 'cheating', 'one-night-story',
          'adult-advice', 'dark-thoughts', 'curiosity-question'
        );
      EXCEPTION WHEN duplicate_object THEN null;
      END $$;
    `;

    await sql`
      DO $$ BEGIN
        CREATE TYPE nsfw_level AS ENUM ('normal', 'explicit', 'extreme');
      EXCEPTION WHEN duplicate_object THEN null;
      END $$;
    `;

    await sql`
      DO $$ BEGIN
        CREATE TYPE mood AS ENUM ('horny', 'lonely', 'guilty', 'curious', 'happy');
      EXCEPTION WHEN duplicate_object THEN null;
      END $$;
    `;

    await sql`
      DO $$ BEGIN
        CREATE TYPE advice_mode AS ENUM ('want-advice', 'just-sharing');
      EXCEPTION WHEN duplicate_object THEN null;
      END $$;
    `;

    await sql`
      DO $$ BEGIN
        CREATE TYPE expiry_option AS ENUM ('24h', '7d', '30d', 'never');
      EXCEPTION WHEN duplicate_object THEN null;
      END $$;
    `;

    await sql`
      DO $$ BEGIN
        CREATE TYPE reaction_type AS ENUM ('relatable', 'hot', 'feltThis', 'curious', 'sad', 'tooMuch');
      EXCEPTION WHEN duplicate_object THEN null;
      END $$;
    `;

    await sql`
      DO $$ BEGIN
        CREATE TYPE vote_type AS ENUM ('upvote', 'downvote');
      EXCEPTION WHEN duplicate_object THEN null;
      END $$;
    `;

    await sql`
      DO $$ BEGIN
        CREATE TYPE report_reason AS ENUM (
          'minors', 'non-consensual', 'extreme-abuse', 'spam',
          'fake-stories', 'personal-data', 'threats', 'other'
        );
      EXCEPTION WHEN duplicate_object THEN null;
      END $$;
    `;

    await sql`
      DO $$ BEGIN
        CREATE TYPE report_status AS ENUM ('pending', 'reviewed', 'action-taken', 'dismissed');
      EXCEPTION WHEN duplicate_object THEN null;
      END $$;
    `;

    await sql`
      DO $$ BEGIN
        CREATE TYPE report_target_type AS ENUM ('post', 'comment', 'user');
      EXCEPTION WHEN duplicate_object THEN null;
      END $$;
    `;

    console.log('Enums created successfully!\n');

    // Create users table
    console.log('Creating users table...');
    await sql`
      CREATE TABLE IF NOT EXISTS users (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        username VARCHAR(20) NOT NULL UNIQUE,
        password VARCHAR(255) NOT NULL,
        email VARCHAR(255),
        role user_role NOT NULL DEFAULT 'user',
        language language NOT NULL DEFAULT 'english',
        age_verified BOOLEAN NOT NULL DEFAULT false,
        terms_accepted BOOLEAN NOT NULL DEFAULT false,
        show_nsfw BOOLEAN NOT NULL DEFAULT false,
        theme theme NOT NULL DEFAULT 'dark',
        is_banned BOOLEAN NOT NULL DEFAULT false,
        is_shadow_banned BOOLEAN NOT NULL DEFAULT false,
        ban_reason TEXT,
        ban_expiry TIMESTAMP,
        username_changes_left INTEGER NOT NULL DEFAULT 3,
        last_login TIMESTAMP,
        created_at TIMESTAMP NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMP NOT NULL DEFAULT NOW()
      );
    `;

    await sql`CREATE INDEX IF NOT EXISTS users_username_idx ON users(username);`;
    await sql`CREATE INDEX IF NOT EXISTS users_email_idx ON users(email);`;
    await sql`CREATE INDEX IF NOT EXISTS users_created_at_idx ON users(created_at);`;
    console.log('Users table created!\n');

    // Create user_device_info table
    console.log('Creating user_device_info table...');
    await sql`
      CREATE TABLE IF NOT EXISTS user_device_info (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        ip VARCHAR(45),
        country VARCHAR(100),
        region VARCHAR(100),
        city VARCHAR(100),
        browser VARCHAR(100),
        os VARCHAR(100),
        device VARCHAR(100),
        timestamp TIMESTAMP NOT NULL DEFAULT NOW()
      );
    `;
    await sql`CREATE INDEX IF NOT EXISTS device_info_user_id_idx ON user_device_info(user_id);`;
    console.log('User device info table created!\n');

    // Create posts table
    console.log('Creating posts table...');
    await sql`
      CREATE TABLE IF NOT EXISTS posts (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        author_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        author_alias VARCHAR(50),
        content TEXT NOT NULL,
        content_translated_hindi TEXT,
        content_translated_punjabi TEXT,
        content_translated_english TEXT,
        images JSONB DEFAULT '[]',
        tags JSONB NOT NULL DEFAULT '[]',
        nsfw_level nsfw_level NOT NULL DEFAULT 'normal',
        mood mood,
        advice_mode advice_mode NOT NULL DEFAULT 'just-sharing',
        expiry_option expiry_option NOT NULL DEFAULT 'never',
        expires_at TIMESTAMP,
        is_story BOOLEAN NOT NULL DEFAULT false,
        story_parts JSONB DEFAULT '[]',
        upvotes INTEGER NOT NULL DEFAULT 0,
        downvotes INTEGER NOT NULL DEFAULT 0,
        reaction_relatable INTEGER NOT NULL DEFAULT 0,
        reaction_hot INTEGER NOT NULL DEFAULT 0,
        reaction_felt_this INTEGER NOT NULL DEFAULT 0,
        reaction_curious INTEGER NOT NULL DEFAULT 0,
        reaction_sad INTEGER NOT NULL DEFAULT 0,
        reaction_too_much INTEGER NOT NULL DEFAULT 0,
        comment_count INTEGER NOT NULL DEFAULT 0,
        is_deleted BOOLEAN NOT NULL DEFAULT false,
        is_locked BOOLEAN NOT NULL DEFAULT false,
        is_soft_deleted BOOLEAN NOT NULL DEFAULT false,
        deleted_by_id UUID REFERENCES users(id),
        deleted_at TIMESTAMP,
        created_at TIMESTAMP NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMP NOT NULL DEFAULT NOW()
      );
    `;

    await sql`CREATE INDEX IF NOT EXISTS posts_author_id_idx ON posts(author_id);`;
    await sql`CREATE INDEX IF NOT EXISTS posts_created_at_idx ON posts(created_at);`;
    await sql`CREATE INDEX IF NOT EXISTS posts_expires_at_idx ON posts(expires_at);`;
    await sql`CREATE INDEX IF NOT EXISTS posts_deleted_idx ON posts(is_deleted, is_soft_deleted);`;
    console.log('Posts table created!\n');

    // Create comments table
    console.log('Creating comments table...');
    await sql`
      CREATE TABLE IF NOT EXISTS comments (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        post_id UUID NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
        author_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        content TEXT NOT NULL,
        content_translated_hindi TEXT,
        content_translated_punjabi TEXT,
        content_translated_english TEXT,
        parent_comment_id UUID REFERENCES comments(id) ON DELETE CASCADE,
        upvotes INTEGER NOT NULL DEFAULT 0,
        downvotes INTEGER NOT NULL DEFAULT 0,
        is_deleted BOOLEAN NOT NULL DEFAULT false,
        is_soft_deleted BOOLEAN NOT NULL DEFAULT false,
        deleted_by_id UUID REFERENCES users(id),
        deleted_at TIMESTAMP,
        created_at TIMESTAMP NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMP NOT NULL DEFAULT NOW()
      );
    `;

    await sql`CREATE INDEX IF NOT EXISTS comments_post_id_idx ON comments(post_id);`;
    await sql`CREATE INDEX IF NOT EXISTS comments_author_id_idx ON comments(author_id);`;
    await sql`CREATE INDEX IF NOT EXISTS comments_parent_comment_idx ON comments(parent_comment_id);`;
    await sql`CREATE INDEX IF NOT EXISTS comments_created_at_idx ON comments(created_at);`;
    console.log('Comments table created!\n');

    // Create reactions table
    console.log('Creating reactions table...');
    await sql`
      CREATE TABLE IF NOT EXISTS reactions (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        post_id UUID NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
        reaction_type reaction_type,
        vote_type vote_type,
        created_at TIMESTAMP NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMP NOT NULL DEFAULT NOW(),
        UNIQUE(user_id, post_id)
      );
    `;

    await sql`CREATE INDEX IF NOT EXISTS reactions_post_reaction_idx ON reactions(post_id, reaction_type);`;
    console.log('Reactions table created!\n');

    // Create comment_reactions table
    console.log('Creating comment_reactions table...');
    await sql`
      CREATE TABLE IF NOT EXISTS comment_reactions (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        comment_id UUID NOT NULL REFERENCES comments(id) ON DELETE CASCADE,
        vote_type vote_type NOT NULL,
        created_at TIMESTAMP NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMP NOT NULL DEFAULT NOW(),
        UNIQUE(user_id, comment_id)
      );
    `;
    await sql`CREATE INDEX IF NOT EXISTS comment_reactions_comment_vote_idx ON comment_reactions(comment_id, vote_type);`;
    console.log('Comment reactions table created!\n');

    // Create reports table
    console.log('Creating reports table...');
    await sql`
      CREATE TABLE IF NOT EXISTS reports (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        reporter_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        target_type report_target_type NOT NULL,
        target_post_id UUID REFERENCES posts(id) ON DELETE CASCADE,
        target_comment_id UUID REFERENCES comments(id) ON DELETE CASCADE,
        target_user_id UUID REFERENCES users(id) ON DELETE CASCADE,
        reason report_reason NOT NULL,
        details TEXT,
        status report_status NOT NULL DEFAULT 'pending',
        reviewed_by_id UUID REFERENCES users(id),
        reviewed_at TIMESTAMP,
        action_taken TEXT,
        created_at TIMESTAMP NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMP NOT NULL DEFAULT NOW()
      );
    `;

    await sql`CREATE INDEX IF NOT EXISTS reports_status_idx ON reports(status);`;
    await sql`CREATE INDEX IF NOT EXISTS reports_reporter_idx ON reports(reporter_id);`;
    await sql`CREATE INDEX IF NOT EXISTS reports_target_post_idx ON reports(target_post_id);`;
    await sql`CREATE INDEX IF NOT EXISTS reports_target_user_idx ON reports(target_user_id);`;
    await sql`CREATE INDEX IF NOT EXISTS reports_created_at_idx ON reports(created_at);`;
    console.log('Reports table created!\n');

    // Create admins table
    console.log('Creating admins table...');
    await sql`
      CREATE TABLE IF NOT EXISTS admins (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        username VARCHAR(20) NOT NULL UNIQUE,
        password VARCHAR(255) NOT NULL,
        name VARCHAR(100) NOT NULL,
        email VARCHAR(255) NOT NULL UNIQUE,
        phone VARCHAR(20),
        role admin_role NOT NULL DEFAULT 'subadmin',
        can_delete_posts BOOLEAN NOT NULL DEFAULT true,
        can_ban_users BOOLEAN NOT NULL DEFAULT true,
        can_manage_reports BOOLEAN NOT NULL DEFAULT true,
        can_view_analytics BOOLEAN NOT NULL DEFAULT false,
        can_manage_subadmins BOOLEAN NOT NULL DEFAULT false,
        is_active BOOLEAN NOT NULL DEFAULT true,
        last_login TIMESTAMP,
        created_by_id UUID REFERENCES admins(id),
        created_at TIMESTAMP NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMP NOT NULL DEFAULT NOW()
      );
    `;

    await sql`CREATE UNIQUE INDEX IF NOT EXISTS admins_username_idx ON admins(username);`;
    await sql`CREATE UNIQUE INDEX IF NOT EXISTS admins_email_idx ON admins(email);`;
    console.log('Admins table created!\n');

    // Create communities table
    console.log('Creating communities table...');
    await sql`
      CREATE TABLE IF NOT EXISTS communities (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        name VARCHAR(100) NOT NULL UNIQUE,
        description TEXT,
        slug VARCHAR(100) NOT NULL UNIQUE,
        icon VARCHAR(50),
        color VARCHAR(20),
        post_count INTEGER NOT NULL DEFAULT 0,
        created_at TIMESTAMP NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMP NOT NULL DEFAULT NOW()
      );
    `;

    await sql`CREATE UNIQUE INDEX IF NOT EXISTS communities_name_idx ON communities(name);`;
    await sql`CREATE UNIQUE INDEX IF NOT EXISTS communities_slug_idx ON communities(slug);`;
    console.log('Communities table created!\n');

    // Create tags table
    console.log('Creating tags table...');
    await sql`
      CREATE TABLE IF NOT EXISTS tags (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        slug VARCHAR(100) NOT NULL UNIQUE,
        name VARCHAR(100) NOT NULL,
        name_hindi VARCHAR(100),
        name_punjabi VARCHAR(100),
        description TEXT,
        color VARCHAR(20) DEFAULT '#6366f1',
        post_count INTEGER NOT NULL DEFAULT 0,
        is_active BOOLEAN NOT NULL DEFAULT true,
        created_at TIMESTAMP NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMP NOT NULL DEFAULT NOW()
      );
    `;

    await sql`CREATE UNIQUE INDEX IF NOT EXISTS tags_slug_idx ON tags(slug);`;
    await sql`CREATE INDEX IF NOT EXISTS tags_active_idx ON tags(is_active);`;
    console.log('Tags table created!\n');

    // Add title column to posts if it doesn't exist
    console.log('Adding title column to posts...');
    await sql`
      DO $$ BEGIN
        ALTER TABLE posts ADD COLUMN IF NOT EXISTS title VARCHAR(200);
      EXCEPTION WHEN duplicate_column THEN null;
      END $$;
    `;

    // Add community_id column to posts if it doesn't exist
    await sql`
      DO $$ BEGIN
        ALTER TABLE posts ADD COLUMN IF NOT EXISTS community_id UUID REFERENCES communities(id) ON DELETE SET NULL;
      EXCEPTION WHEN duplicate_column THEN null;
      END $$;
    `;
    await sql`CREATE INDEX IF NOT EXISTS posts_community_id_idx ON posts(community_id);`;
    console.log('Posts table updated with title and community_id!\n');

    // Insert default tags if none exist
    console.log('Inserting default tags...');
    await sql`
      INSERT INTO tags (slug, name, name_hindi, name_punjabi, description, color) VALUES
        ('sexual-confession', 'Sexual Confession', 'यौन कन्फेशन', 'ਜਿਨਸੀ ਇਕਰਾਰ', 'Intimate confessions and experiences', '#ef4444'),
        ('fantasy-kinks', 'Fantasy / Kinks', 'फैंटसी / किंक्स', 'ਫੈਂਟਸੀ', 'Fantasies and desires', '#f97316'),
        ('relationship-affair', 'Relationship', 'रिश्ता / अफेयर', 'ਰਿਸ਼ਤਾ', 'Relationship stories and experiences', '#ec4899'),
        ('guilt-regret', 'Guilt / Regret', 'अपराधबोध / पछतावा', 'ਦੋਸ਼ / ਪਛਤਾਵਾ', 'Things you feel guilty about', '#8b5cf6'),
        ('cheating', 'Cheating', 'धोखा / बेवफाई', 'ਧੋਖਾ', 'Stories about infidelity', '#dc2626'),
        ('one-night-story', 'One Night Story', 'एक रात की कहानी', 'ਇੱਕ ਰਾਤ ਦੀ ਕਹਾਣੀ', 'One-time encounters', '#f59e0b'),
        ('adult-advice', 'Adult Advice', 'वयस्क सलाह', 'ਬਾਲਗ ਸਲਾਹ', 'Seeking or sharing advice', '#10b981'),
        ('dark-thoughts', 'Dark Thoughts', 'गहरे विचार', 'ਹਨੇਰੇ ਵਿਚਾਰ', 'Deep and dark thoughts', '#6366f1'),
        ('curiosity-question', 'Curiosity / Question', 'जिज्ञासा / सवाल', 'ਉਤਸੁਕਤਾ / ਸਵਾਲ', 'Questions and curiosities', '#0ea5e9')
      ON CONFLICT (slug) DO NOTHING;
    `;
    console.log('Default tags inserted!\n');

    // Create updated_at trigger function
    console.log('Creating updated_at trigger...');
    await sql`
      CREATE OR REPLACE FUNCTION update_updated_at_column()
      RETURNS TRIGGER AS $$
      BEGIN
        NEW.updated_at = NOW();
        RETURN NEW;
      END;
      $$ language 'plpgsql';
    `;

    // Create triggers for each table
    await sql`DROP TRIGGER IF EXISTS update_users_updated_at ON users`;
    await sql`CREATE TRIGGER update_users_updated_at BEFORE UPDATE ON users FOR EACH ROW EXECUTE FUNCTION update_updated_at_column()`;

    await sql`DROP TRIGGER IF EXISTS update_posts_updated_at ON posts`;
    await sql`CREATE TRIGGER update_posts_updated_at BEFORE UPDATE ON posts FOR EACH ROW EXECUTE FUNCTION update_updated_at_column()`;

    await sql`DROP TRIGGER IF EXISTS update_comments_updated_at ON comments`;
    await sql`CREATE TRIGGER update_comments_updated_at BEFORE UPDATE ON comments FOR EACH ROW EXECUTE FUNCTION update_updated_at_column()`;

    await sql`DROP TRIGGER IF EXISTS update_reactions_updated_at ON reactions`;
    await sql`CREATE TRIGGER update_reactions_updated_at BEFORE UPDATE ON reactions FOR EACH ROW EXECUTE FUNCTION update_updated_at_column()`;

    await sql`DROP TRIGGER IF EXISTS update_comment_reactions_updated_at ON comment_reactions`;
    await sql`CREATE TRIGGER update_comment_reactions_updated_at BEFORE UPDATE ON comment_reactions FOR EACH ROW EXECUTE FUNCTION update_updated_at_column()`;

    await sql`DROP TRIGGER IF EXISTS update_reports_updated_at ON reports`;
    await sql`CREATE TRIGGER update_reports_updated_at BEFORE UPDATE ON reports FOR EACH ROW EXECUTE FUNCTION update_updated_at_column()`;

    await sql`DROP TRIGGER IF EXISTS update_admins_updated_at ON admins`;
    await sql`CREATE TRIGGER update_admins_updated_at BEFORE UPDATE ON admins FOR EACH ROW EXECUTE FUNCTION update_updated_at_column()`;

    await sql`DROP TRIGGER IF EXISTS update_communities_updated_at ON communities`;
    await sql`CREATE TRIGGER update_communities_updated_at BEFORE UPDATE ON communities FOR EACH ROW EXECUTE FUNCTION update_updated_at_column()`;

    await sql`DROP TRIGGER IF EXISTS update_tags_updated_at ON tags`;
    await sql`CREATE TRIGGER update_tags_updated_at BEFORE UPDATE ON tags FOR EACH ROW EXECUTE FUNCTION update_updated_at_column()`;

    console.log('Triggers created!\n');

    console.log('========================================');
    console.log('  Migration completed successfully!');
    console.log('========================================\n');

  } catch (error) {
    console.error('Migration failed:', error);
    process.exit(1);
  }
};

migrate();
