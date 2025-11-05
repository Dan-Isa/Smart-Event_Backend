const { Pool } = require("pg");
require("dotenv").config();

// Determine if we should use SSL
const isProduction = process.env.NODE_ENV === "production";
const useSSL = process.env.DB_HOST && process.env.DB_HOST.includes("supabase");

// Create PostgreSQL connection pool
const pool = new Pool({
  host: process.env.DB_HOST,
  port: parseInt(process.env.DB_PORT || "5432"),
  database: process.env.DB_NAME,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  // Supabase requires SSL, but with rejectUnauthorized: false
  ssl: useSSL ? { rejectUnauthorized: false } : false,
  max: 20,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 10000, // Increased timeout
});

// Test database connection on startup
const testConnection = async () => {
  try {
    const client = await pool.connect();
    console.log("✅ Database connected successfully");
    console.log(`📊 Connected to: ${process.env.DB_HOST}`);
    client.release();
  } catch (error) {
    console.error("❌ Database connection failed:", error.message);
    console.error("🔍 Check your .env file and Supabase credentials");
    // Don't exit in development, just log the error
    if (isProduction) {
      process.exit(-1);
    }
  }
};

// Test connection on startup
testConnection();

// Pool error handler
pool.on("error", (err) => {
  console.error("❌ Unexpected database error:", err);
});

// Helper function for queries with better error handling
const query = async (text, params) => {
  const start = Date.now();
  try {
    const res = await pool.query(text, params);
    const duration = Date.now() - start;
    console.log(
      `✓ Query executed in ${duration}ms: ${text.substring(0, 50)}...`
    );
    return res;
  } catch (error) {
    console.error("❌ Query error:", error.message);
    console.error("Query:", text);
    console.error("Params:", params);
    throw error;
  }
};

module.exports = {
  pool,
  query,
};
