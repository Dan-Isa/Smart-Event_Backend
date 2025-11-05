const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const { query } = require("../config/database");
const { sendPasswordEmail } = require("../utils/email");

// Generate random password
const generatePassword = () => {
  const length = 10;
  const charset =
    "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!@#$%";
  let password = "";
  for (let i = 0; i < length; i++) {
    password += charset.charAt(Math.floor(Math.random() * charset.length));
  }
  return password;
};

// Admin Signup
const adminSignup = async (req, res) => {
  try {
    const { email, password, institutionName } = req.body;

    // Validate input
    if (!email || !password || !institutionName) {
      return res.status(400).json({ error: "All fields are required" });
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

    // Check if institution exists, create if not
    let institution = await query(
      "SELECT * FROM institutions WHERE name = $1",
      [institutionName]
    );

    if (institution.rows.length === 0) {
      institution = await query(
        "INSERT INTO institutions (name) VALUES ($1) RETURNING *",
        [institutionName]
      );
    }

    const institutionId = institution.rows[0].id;

    // Hash password
    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(password, salt);

    // Create admin user
    const newUser = await query(
      `INSERT INTO users (email, username, password_hash, role, institution_id) 
       VALUES ($1, $2, $3, $4, $5) RETURNING id, email, username, role, institution_id`,
      [email, email.split("@")[0], hashedPassword, "admin", institutionId]
    );

    // Generate JWT token
    const token = jwt.sign(
      {
        id: newUser.rows[0].id,
        email: newUser.rows[0].email,
        role: newUser.rows[0].role,
        institution_id: institutionId,
      },
      process.env.JWT_SECRET,
      { expiresIn: "7d" }
    );

    res.status(201).json({
      message: "Admin account created successfully",
      token,
      user: {
        id: newUser.rows[0].id,
        email: newUser.rows[0].email,
        username: newUser.rows[0].username,
        role: newUser.rows[0].role,
        institution: institutionName,
        institutionId,
      },
    });
  } catch (error) {
    console.error("Admin signup error:", error);
    res.status(500).json({ error: "Server error during signup" });
  }
};

// Login
const login = async (req, res) => {
  try {
    const { email, password, institutionName } = req.body;

    // Validate input
    if (!email || !password || !institutionName) {
      return res.status(400).json({ error: "All fields are required" });
    }

    // Get institution
    const institution = await query(
      "SELECT * FROM institutions WHERE name = $1",
      [institutionName]
    );
    if (institution.rows.length === 0) {
      return res.status(400).json({ error: "Institution not found" });
    }

    const institutionId = institution.rows[0].id;

    // Find user
    const userResult = await query(
      "SELECT * FROM users WHERE email = $1 AND institution_id = $2",
      [email, institutionId]
    );

    if (userResult.rows.length === 0) {
      return res.status(401).json({ error: "Invalid credentials" });
    }

    const user = userResult.rows[0];

    // Verify password
    const isValidPassword = await bcrypt.compare(password, user.password_hash);
    if (!isValidPassword) {
      return res.status(401).json({ error: "Invalid credentials" });
    }

    // Generate JWT token
    const token = jwt.sign(
      {
        id: user.id,
        email: user.email,
        role: user.role,
        institution_id: institutionId,
      },
      process.env.JWT_SECRET,
      { expiresIn: "7d" }
    );

    res.json({
      message: "Login successful",
      token,
      user: {
        id: user.id,
        email: user.email,
        username: user.username,
        role: user.role,
        institution: institutionName,
        institutionId,
        department: user.department,
        classLevel: user.class_level,
      },
    });
  } catch (error) {
    console.error("Login error:", error);
    res.status(500).json({ error: "Server error during login" });
  }
};

// Get user profile
const getProfile = async (req, res) => {
  try {
    const userId = req.user.id;

    const userResult = await query(
      `SELECT u.id, u.email, u.username, u.role, u.department, u.class_level, 
              i.name as institution
       FROM users u
       JOIN institutions i ON u.institution_id = i.id
       WHERE u.id = $1`,
      [userId]
    );

    if (userResult.rows.length === 0) {
      return res.status(404).json({ error: "User not found" });
    }

    res.json({ user: userResult.rows[0] });
  } catch (error) {
    console.error("Get profile error:", error);
    res.status(500).json({ error: "Server error" });
  }
};

// Update profile
const updateProfile = async (req, res) => {
  try {
    const userId = req.user.id;
    const { username, currentPassword, newPassword } = req.body;

    // If changing password, verify current password
    if (newPassword) {
      if (!currentPassword) {
        return res
          .status(400)
          .json({ error: "Current password required to change password" });
      }

      const userResult = await query(
        "SELECT password_hash FROM users WHERE id = $1",
        [userId]
      );
      const isValid = await bcrypt.compare(
        currentPassword,
        userResult.rows[0].password_hash
      );

      if (!isValid) {
        return res.status(401).json({ error: "Current password is incorrect" });
      }

      // Hash new password
      const salt = await bcrypt.genSalt(10);
      const hashedPassword = await bcrypt.hash(newPassword, salt);

      await query(
        "UPDATE users SET password_hash = $1, updated_at = NOW() WHERE id = $2",
        [hashedPassword, userId]
      );
    }

    // Update username if provided
    if (username) {
      await query(
        "UPDATE users SET username = $1, updated_at = NOW() WHERE id = $2",
        [username, userId]
      );
    }

    res.json({ message: "Profile updated successfully" });
  } catch (error) {
    console.error("Update profile error:", error);
    res.status(500).json({ error: "Server error" });
  }
};

// Get all institutions (for login dropdown)
const getInstitutions = async (req, res) => {
  try {
    const result = await query(
      "SELECT id, name FROM institutions ORDER BY name"
    );
    res.json({ institutions: result.rows });
  } catch (error) {
    console.error("Get institutions error:", error);
    res.status(500).json({ error: "Server error" });
  }
};

module.exports = {
  adminSignup,
  login,
  getProfile,
  updateProfile,
  getInstitutions,
};
