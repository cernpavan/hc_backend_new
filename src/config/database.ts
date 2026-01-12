import dotenv from 'dotenv';
dotenv.config();

import { neon, NeonQueryFunction } from '@neondatabase/serverless';
import { drizzle } from 'drizzle-orm/neon-http';
import * as schema from '../db/schema.js';
import { logger } from '../utils/logger.js';

// Get the connection string from environment
const connectionString = process.env.DATABASE_URL;

if (!connectionString) {
  throw new Error('DATABASE_URL environment variable is not set');
}

// Create the Neon SQL client
const sql = neon(connectionString);

// Create Drizzle ORM instance with schema
// Using type assertion to fix compatibility between @neondatabase/serverless and drizzle-orm versions
export const db = drizzle(sql as NeonQueryFunction<boolean, boolean>, { schema });

// Health check function
export const connectDB = async (): Promise<void> => {
  try {
    await sql`SELECT 1`;
    logger.info('PostgreSQL (NeonDB) connection successful');
  } catch (error) {
    logger.error('PostgreSQL (NeonDB) connection failed:', error);
    process.exit(1);
  }
};

// Check DB connection (for health check endpoint)
export const checkDBConnection = async (): Promise<boolean> => {
  try {
    await sql`SELECT 1`;
    return true;
  } catch (error) {
    logger.error('PostgreSQL (NeonDB) connection check failed:', error);
    return false;
  }
};

// Export sql client for raw queries
export { sql };

// Export all schema types for convenience
export * from '../db/schema.js';
