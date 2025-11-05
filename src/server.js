const express = require("express");
const cors = require("cors");
require("dotenv").config();

const routes = require("./routes");
const { pool } = require("./config/database");

const app = express();

// ============ MIDDLEWARE ============
app.use(
  cors({
    origin: process.env.FRONTEND_URL || "*",
    credentials: true,
  })
);

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Request logging
app.use((req, res, next) => {
  console.log(`${new Date().toISOString()} - ${req.method} ${req.path}`);
  next();
});

// ============ ROUTES ============
app.use("/api", routes);

// Root route
app.get("/", (req, res) => {
  res.json({
    message: "Smart Event Management System API",
    version: "1.0.0",
    endpoints: {
      auth: "/api/auth/*",
      users: "/api/users/*",
      events: "/api/events/*",
      health: "/api/health",
    },
  });
});

// ============ ERROR HANDLING ============
// 404 handler
app.use((req, res) => {
  res.status(404).json({ error: "Route not found" });
});

// Global error handler
app.use((err, req, res, next) => {
  console.error("Error:", err);
  res.status(err.status || 500).json({
    error: err.message || "Internal server error",
  });
});

// ============ SERVER STARTUP ============
const PORT = process.env.PORT || 5000;

// Graceful shutdown
process.on("SIGTERM", () => {
  console.log("SIGTERM received, closing server...");
  pool.end(() => {
    console.log("Database pool closed");
    process.exit(0);
  });
});

// Start server (only if not in serverless environment)
if (process.env.NODE_ENV !== "production" || !process.env.NETLIFY) {
  app.listen(PORT, () => {
    console.log(`🚀 Server running on port ${PORT}`);
    console.log(`📝 Environment: ${process.env.NODE_ENV || "development"}`);
    console.log(`🌐 API available at http://localhost:${PORT}/api`);
  });
}

// Export for serverless functions
module.exports = app;
