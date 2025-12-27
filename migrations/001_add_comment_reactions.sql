-- Migration: Add comment_reactions table for comment voting
-- Created: 2025-12-25

-- Create comment_reactions table
CREATE TABLE IF NOT EXISTS comment_reactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  comment_id UUID NOT NULL REFERENCES comments(id) ON DELETE CASCADE,
  vote_type vote_type NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);

-- Create unique index to ensure one vote per user per comment
CREATE UNIQUE INDEX IF NOT EXISTS comment_reactions_user_comment_unique_idx
  ON comment_reactions(user_id, comment_id);

-- Create index for faster lookups
CREATE INDEX IF NOT EXISTS comment_reactions_comment_vote_idx
  ON comment_reactions(comment_id, vote_type);

-- Add comment to describe the table
COMMENT ON TABLE comment_reactions IS 'Stores user votes (upvotes/downvotes) on comments';
