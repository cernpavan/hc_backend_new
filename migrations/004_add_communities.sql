-- Migration: Add Communities feature
-- Date: 2025-12-26
-- Description: Add communities table and link posts to communities

-- Create communities table
CREATE TABLE communities (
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

-- Create indexes for communities
CREATE UNIQUE INDEX communities_name_idx ON communities(name);
CREATE UNIQUE INDEX communities_slug_idx ON communities(slug);

-- Add community_id column to posts table (nullable for backward compatibility)
ALTER TABLE posts
ADD COLUMN community_id UUID REFERENCES communities(id) ON DELETE SET NULL;

-- Create index for community_id in posts
CREATE INDEX posts_community_id_idx ON posts(community_id);

-- Insert default communities
INSERT INTO communities (name, description, slug, icon, color) VALUES
  ('General Confessions', 'Share your general confessions and stories', 'general', '💬', '#6366f1'),
  ('Relationships', 'Stories about love, dating, and relationships', 'relationships', '❤️', '#ec4899'),
  ('Work & Career', 'Confessions about work, colleagues, and career', 'work-career', '💼', '#8b5cf6'),
  ('Family Matters', 'Share stories about family and relatives', 'family', '👨‍👩‍👧‍👦', '#f59e0b'),
  ('Fantasies', 'Share your deepest fantasies and desires', 'fantasies', '🔥', '#ef4444'),
  ('Late Night Thoughts', 'Midnight confessions and deep thoughts', 'late-night', '🌙', '#14b8a6');
