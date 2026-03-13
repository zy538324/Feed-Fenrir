import pg from 'pg';
import dotenv from 'dotenv';
dotenv.config();

const { Pool } = pg;

const sslEnabled = process.env.DB_SSL === 'true';

const pool = new Pool({
  host:     process.env.DB_HOST     || '10.252.0.25',
  port:     parseInt(process.env.DB_PORT || '5432', 10),
  database: process.env.DB_NAME     || 'newsfeed',
  user:     process.env.DB_USER     || 'pm_newsfeed',
  password: process.env.DB_PASSWORD || '72WildRoverReturns!',
  ssl:      sslEnabled ? { rejectUnauthorized: false } : false,
  max: 10,
  idleTimeoutMillis:      30000,
  connectionTimeoutMillis: 5000,
});

pool.on('error', (err) => {
  console.error('[db] Unexpected pool error:', err.message);
});

export default pool;
