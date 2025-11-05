const express = require("express");
const router = express.Router();

const authController = require("../controllers/authController");
const userController = require("../controllers/userController");
const eventController = require("../controllers/eventController");

const { authenticateToken, authorizeRoles } = require("../middleware/auth");

// ============ PUBLIC ROUTES ============
router.post("/auth/signup", authController.adminSignup);
router.post("/auth/login", authController.login);
router.get("/institutions", authController.getInstitutions);

// ============ PROTECTED ROUTES (All authenticated users) ============
router.get("/auth/profile", authenticateToken, authController.getProfile);
router.put("/auth/profile", authenticateToken, authController.updateProfile);

// ============ ADMIN ROUTES ============
router.post(
  "/users",
  authenticateToken,
  authorizeRoles("admin"),
  userController.createUser
);
router.get(
  "/users",
  authenticateToken,
  authorizeRoles("admin"),
  userController.getUsers
);
router.delete(
  "/users/:userId",
  authenticateToken,
  authorizeRoles("admin"),
  userController.deleteUser
);
router.get(
  "/analytics",
  authenticateToken,
  authorizeRoles("admin"),
  userController.getAnalytics
);

// ============ EVENT ROUTES ============
// Create event (Admin & Lecturer)
router.post(
  "/events",
  authenticateToken,
  authorizeRoles("admin", "lecturer"),
  eventController.createEvent
);

// Get events (All authenticated users, filtered by role)
router.get("/events", authenticateToken, eventController.getEvents);

// Get single event
router.get("/events/:eventId", authenticateToken, eventController.getEventById);

// Update event (Admin & Creator)
router.put(
  "/events/:eventId",
  authenticateToken,
  authorizeRoles("admin", "lecturer"),
  eventController.updateEvent
);

// Delete event (Admin & Creator)
router.delete(
  "/events/:eventId",
  authenticateToken,
  authorizeRoles("admin", "lecturer"),
  eventController.deleteEvent
);

// Register for event (Student only)
router.post(
  "/events/:eventId/register",
  authenticateToken,
  authorizeRoles("student"),
  eventController.registerForEvent
);

// Submit feedback (Student only)
router.post(
  "/events/:eventId/feedback",
  authenticateToken,
  authorizeRoles("student"),
  eventController.submitFeedback
);

// Health check
router.get("/health", (req, res) => {
  res.json({ status: "OK", message: "Server is running" });
});

module.exports = router;
