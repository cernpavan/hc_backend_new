-- Migration: Add PostgreSQL Full-Text Search capability for confessions
-- Created: 2025-12-25
-- Description: Adds tsvector column, GIN index, and triggers for efficient full-text search

-- Step 1: Add the search_vector column to posts table
ALTER TABLE posts ADD COLUMN IF NOT EXISTS search_vector tsvector;

-- Step 2: Create a function to generate search vector from post content and tags
CREATE OR REPLACE FUNCTION posts_search_vector_update() RETURNS trigger AS $$
DECLARE
  tags_text TEXT;
  tag_labels TEXT;
BEGIN
  -- Convert JSONB tags array to searchable text
  -- Map tag slugs to human-readable labels for better search
  SELECT COALESCE(
    string_agg(
      CASE tag_value::text
        WHEN '"sexual-confession"' THEN 'sexual confession intimate secrets'
        WHEN '"fantasy-kinks"' THEN 'fantasy kinks desires fantasies'
        WHEN '"relationship-affair"' THEN 'relationship affair love romance dating'
        WHEN '"guilt-regret"' THEN 'guilt regret sorry ashamed mistake'
        WHEN '"cheating"' THEN 'cheating affair unfaithful betrayal'
        WHEN '"one-night-story"' THEN 'one night stand hookup casual encounter'
        WHEN '"adult-advice"' THEN 'adult advice help guidance tips'
        WHEN '"dark-thoughts"' THEN 'dark thoughts depression anxiety mental'
        WHEN '"curiosity-question"' THEN 'curiosity question wondering curious ask'
        ELSE REPLACE(REPLACE(tag_value::text, '"', ''), '-', ' ')
      END, ' '
    ), ''
  ) INTO tag_labels
  FROM jsonb_array_elements(COALESCE(NEW.tags, '[]'::jsonb)) AS tag_value;

  -- Build the search vector with weighted components:
  -- A (highest weight): Tags and mood - most important for categorization
  -- B: First 200 chars of content - title/opener usually most relevant
  -- C: Rest of content
  -- D (lowest weight): Translated content
  NEW.search_vector :=
    setweight(to_tsvector('english', COALESCE(tag_labels, '')), 'A') ||
    setweight(to_tsvector('english', COALESCE(NEW.mood::text, '')), 'A') ||
    setweight(to_tsvector('english', COALESCE(LEFT(NEW.content, 200), '')), 'B') ||
    setweight(to_tsvector('english', COALESCE(SUBSTRING(NEW.content FROM 201), '')), 'C') ||
    setweight(to_tsvector('english', COALESCE(NEW.content_translated_english, '')), 'D');

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Step 3: Create trigger to auto-update search_vector on INSERT or UPDATE
DROP TRIGGER IF EXISTS posts_search_vector_trigger ON posts;
CREATE TRIGGER posts_search_vector_trigger
  BEFORE INSERT OR UPDATE OF content, content_translated_english, tags, mood
  ON posts
  FOR EACH ROW
  EXECUTE FUNCTION posts_search_vector_update();

-- Step 4: Create GIN index for fast full-text search
CREATE INDEX IF NOT EXISTS posts_search_vector_idx ON posts USING GIN(search_vector);

-- Step 5: Backfill existing posts with search vectors
UPDATE posts SET
  search_vector = (
    SELECT
      setweight(to_tsvector('english', COALESCE(
        (SELECT string_agg(
          CASE tag_value::text
            WHEN '"sexual-confession"' THEN 'sexual confession intimate secrets'
            WHEN '"fantasy-kinks"' THEN 'fantasy kinks desires fantasies'
            WHEN '"relationship-affair"' THEN 'relationship affair love romance dating'
            WHEN '"guilt-regret"' THEN 'guilt regret sorry ashamed mistake'
            WHEN '"cheating"' THEN 'cheating affair unfaithful betrayal'
            WHEN '"one-night-story"' THEN 'one night stand hookup casual encounter'
            WHEN '"adult-advice"' THEN 'adult advice help guidance tips'
            WHEN '"dark-thoughts"' THEN 'dark thoughts depression anxiety mental'
            WHEN '"curiosity-question"' THEN 'curiosity question wondering curious ask'
            ELSE REPLACE(REPLACE(tag_value::text, '"', ''), '-', ' ')
          END, ' '
        ) FROM jsonb_array_elements(COALESCE(posts.tags, '[]'::jsonb)) AS tag_value), ''
      )), 'A') ||
      setweight(to_tsvector('english', COALESCE(posts.mood::text, '')), 'A') ||
      setweight(to_tsvector('english', COALESCE(LEFT(posts.content, 200), '')), 'B') ||
      setweight(to_tsvector('english', COALESCE(SUBSTRING(posts.content FROM 201), '')), 'C') ||
      setweight(to_tsvector('english', COALESCE(posts.content_translated_english, '')), 'D')
  )
WHERE search_vector IS NULL;

-- Step 6: Create a helper function to generate search snippets with highlighted matches
CREATE OR REPLACE FUNCTION search_headline(
  content_text TEXT,
  search_query tsquery,
  max_words INTEGER DEFAULT 35,
  min_words INTEGER DEFAULT 15
) RETURNS TEXT AS $$
BEGIN
  RETURN ts_headline(
    'english',
    content_text,
    search_query,
    'StartSel=<mark>, StopSel=</mark>, MaxWords=' || max_words || ', MinWords=' || min_words || ', ShortWord=3, HighlightAll=FALSE, MaxFragments=2, FragmentDelimiter= ... '
  );
END;
$$ LANGUAGE plpgsql IMMUTABLE;

-- Add comment describing the search functionality
COMMENT ON COLUMN posts.search_vector IS 'Full-text search vector combining content, tags, mood, and translations with weighted ranking';
COMMENT ON FUNCTION posts_search_vector_update() IS 'Trigger function to auto-generate search vectors on post insert/update';
COMMENT ON FUNCTION search_headline(TEXT, tsquery, INTEGER, INTEGER) IS 'Generates highlighted search snippets for displaying results';
