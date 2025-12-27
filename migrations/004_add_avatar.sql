-- Migration: Add avatar column to users table
-- Date: 2025-12-27

-- Add avatar column with default emoji
ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar VARCHAR(10) DEFAULT '😎' NOT NULL;

-- Verify the column was added
-- SELECT column_name, data_type, column_default FROM information_schema.columns WHERE table_name = 'users' AND column_name = 'avatar';
