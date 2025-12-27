-- Migration: Add title field to posts table
-- Date: 2025-12-25
-- Description: Add mandatory title field to posts for better content organization

-- Add title column to posts table
ALTER TABLE posts
ADD COLUMN title VARCHAR(200);

-- Set a default title for existing posts (temporary)
UPDATE posts
SET title = 'Untitled Confession'
WHERE title IS NULL;

-- Make title NOT NULL after setting defaults
ALTER TABLE posts
ALTER COLUMN title SET NOT NULL;

-- Add index on title for better search performance (optional but recommended)
CREATE INDEX idx_posts_title ON posts(title);
