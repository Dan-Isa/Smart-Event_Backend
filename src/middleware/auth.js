const jwt = require("jsonwebtoken");

// Verify JWT token middleware
const authenticateToken = (req, res, next) => {
  const authHeader = req.headers["authorization"];
  const token = authHeader && authHeader.split(" ")[1]; // Bearer TOKEN

  if (!token) {
    return res.status(401).json({ error: "Access token required" });
  }

  jwt.verify(token, process.env.JWT_SECRET, (err, user) => {
    if (err) {
      return res.status(403).json({ error: "Invalid or expired token" });
    }
    req.user = user; // Add user info to request
    next();
  });
};

// Role-based authorization middleware
const authorizeRoles = (...roles) => {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ error: "Unauthorized" });
    }

    if (!roles.includes(req.user.role)) {
      return res.status(403).json({
        error: `Access denied. Required roles: ${roles.join(", ")}`,
      });
    }

    next();
  };
};

// Check if user belongs to the same institution
const checkInstitution = (req, res, next) => {
  const requestedInstitutionId =
    req.params.institutionId || req.body.institution_id;

  if (
    req.user.role !== "admin" &&
    requestedInstitutionId !== req.user.institution_id
  ) {
    return res.status(403).json({
      error: "Access denied. You can only access data from your institution",
    });
  }

  next();
};

module.exports = {
  authenticateToken,
  authorizeRoles,
  checkInstitution,
};
