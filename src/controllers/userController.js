const bcrypt = require("bcryptjs");
const { query } = require("../config/database");
const { sendPasswordEmail } = require("../utils/email");

// Generate random password
const generatePassword = () => {
  const length = 10;
  const charset =
    "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!@#$";
  let password = "";
  for (let i = 0; i < length; i++) {
    password += charset.charAt(Math.floor(Math.random() * charset.length));
  }
  return password;
};

// Create user (Admin only - for lecturers and students)
const createUser = async (req, res) => {
  try {
    const { email, role, department, classLevel } = req.body;
    const adminInstitutionId = req.user.institution_id;

    // Validate input
    if (!email || !role) {
      return res.status(400).json({ error: "Email and role are required" });
    }

    if (!["lecturer", "student"].includes(role)) {
      return res
        .status(400)
        .json({ error: "Invalid role. Must be lecturer or student" });
    }

    if (role === "student" && (!department || !classLevel)) {
      return res
        .status(400)
        .json({ error: "Department and class level required for students" });
    }

    // Check if user already exists
    const existingUser = await query("SELECT * FROM users WHERE email = $1", [
      email,
    ]);
    if (existingUser.rows.length > 0) {
      return res
        .status(400)
        .json({ error: "User already exists with this email" });
    }

    // Generate temporary password
    const tempPassword = generatePassword();
    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(tempPassword, salt);

    // Get institution name
    const institutionResult = await query(
      "SELECT name FROM institutions WHERE id = $1",
      [adminInstitutionId]
    );
    const institutionName = institutionResult.rows[0].name;

    // Create user
    const newUser = await query(
      `INSERT INTO users (email, username, password_hash, role, institution_id, department, class_level) 
       VALUES ($1, $2, $3, $4, $5, $6, $7) 
       RETURNING id, email, username, role, department, class_level`,
      [
        email,
        email.split("@")[0],
        hashedPassword,
        role,
        adminInstitutionId,
        role === "student" ? department : null,
        role === "student" ? classLevel : null,
      ]
    );

    // Send password email
    const emailSent = await sendPasswordEmail(
      email,
      tempPassword,
      role,
      institutionName
    );

    res.status(201).json({
      message: "User created successfully",
      user: newUser.rows[0],
      emailSent,
      tempPassword: emailSent ? undefined : tempPassword, // Only return if email failed
    });
  } catch (error) {
    console.error("Create user error:", error);
    res.status(500).json({ error: "Server error while creating user" });
  }
};

// Get all users in the same institution (Admin only)
const getUsers = async (req, res) => {
  try {
    const institutionId = req.user.institution_id;

    const result = await query(
      `SELECT id, email, username, role, department, class_level, created_at 
       FROM users 
       WHERE institution_id = $1 
       ORDER BY created_at DESC`,
      [institutionId]
    );

    res.json({ users: result.rows });
  } catch (error) {
    console.error("Get users error:", error);
    res.status(500).json({ error: "Server error" });
  }
};

// Delete user (Admin only)
const deleteUser = async (req, res) => {
  try {
    const { userId } = req.params;
    const adminId = req.user.id;
    const institutionId = req.user.institution_id;

    // Prevent admin from deleting themselves
    if (userId === adminId) {
      return res
        .status(400)
        .json({ error: "You cannot delete your own account" });
    }

    // Check if user exists and belongs to same institution
    const userResult = await query(
      "SELECT * FROM users WHERE id = $1 AND institution_id = $2",
      [userId, institutionId]
    );

    if (userResult.rows.length === 0) {
      return res.status(404).json({ error: "User not found" });
    }

    // Delete user (cascade will handle related records)
    await query("DELETE FROM users WHERE id = $1", [userId]);

    res.json({ message: "User deleted successfully" });
  } catch (error) {
    console.error("Delete user error:", error);
    res.status(500).json({ error: "Server error" });
  }
};

// Get analytics (Admin only)
const getAnalytics = async (req, res) => {
  try {
    const institutionId = req.user.institution_id;

    // Total users by role
    const usersCount = await query(
      `SELECT role, COUNT(*) as count 
       FROM users 
       WHERE institution_id = $1 
       GROUP BY role`,
      [institutionId]
    );

    // Total events
    const eventsCount = await query(
      "SELECT COUNT(*) as count FROM events WHERE institution_id = $1",
      [institutionId]
    );

    // Total registrations
    const registrationsCount = await query(
      `SELECT COUNT(*) as count 
       FROM registrations r
       JOIN events e ON r.event_id = e.id
       WHERE e.institution_id = $1`,
      [institutionId]
    );

    // Average feedback rating
    const avgRating = await query(
      `SELECT AVG(rating) as avg_rating, COUNT(*) as feedback_count
       FROM feedback f
       JOIN events e ON f.event_id = e.id
       WHERE e.institution_id = $1`,
      [institutionId]
    );

    // Top events by registration
    const topEvents = await query(
      `SELECT e.id, e.title, COUNT(r.id) as registration_count
       FROM events e
       LEFT JOIN registrations r ON e.id = r.event_id
       WHERE e.institution_id = $1
       GROUP BY e.id, e.title
       ORDER BY registration_count DESC
       LIMIT 5`,
      [institutionId]
    );

    res.json({
      analytics: {
        usersByRole: usersCount.rows,
        totalEvents: parseInt(eventsCount.rows[0].count),
        totalRegistrations: parseInt(registrationsCount.rows[0].count),
        averageRating: parseFloat(avgRating.rows[0].avg_rating || 0).toFixed(1),
        feedbackCount: parseInt(avgRating.rows[0].feedback_count || 0),
        topEvents: topEvents.rows,
      },
    });
  } catch (error) {
    console.error("Get analytics error:", error);
    res.status(500).json({ error: "Server error" });
  }
};

module.exports = {
  createUser,
  getUsers,
  deleteUser,
  getAnalytics,
};
