const { query } = require("../config/database");
const { sendEventNotification } = require("../utils/email");

// Create event (Admin & Lecturer)
const createEvent = async (req, res) => {
  try {
    const {
      title,
      description,
      eventDate,
      location,
      targetAudienceType,
      targetAudienceValue,
    } = req.body;
    const creatorId = req.user.id;
    const institutionId = req.user.institution_id;

    // Validate input
    if (
      !title ||
      !description ||
      !eventDate ||
      !location ||
      !targetAudienceType
    ) {
      return res.status(400).json({ error: "All fields are required" });
    }

    if (!["general", "department", "class"].includes(targetAudienceType)) {
      return res.status(400).json({ error: "Invalid target audience type" });
    }

    if (targetAudienceType !== "general" && !targetAudienceValue) {
      return res.status(400).json({
        error: "Target audience value required for department/class events",
      });
    }

    // Create event
    const newEvent = await query(
      `INSERT INTO events (title, description, event_date, location, creator_id, institution_id, 
                          target_audience_type, target_audience_value) 
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8) 
       RETURNING *`,
      [
        title,
        description,
        eventDate,
        location,
        creatorId,
        institutionId,
        targetAudienceType,
        targetAudienceType === "general" ? null : targetAudienceValue,
      ]
    );

    // Get creator info
    const creatorInfo = await query(
      "SELECT username, email FROM users WHERE id = $1",
      [creatorId]
    );

    // Notify relevant students (async, don't wait)
    notifyStudentsAboutEvent(newEvent.rows[0], institutionId).catch((err) =>
      console.error("Error notifying students:", err)
    );

    res.status(201).json({
      message: "Event created successfully",
      event: {
        ...newEvent.rows[0],
        creatorName: creatorInfo.rows[0].username || creatorInfo.rows[0].email,
      },
    });
  } catch (error) {
    console.error("Create event error:", error);
    res.status(500).json({ error: "Server error while creating event" });
  }
};

// Helper function to notify students
const notifyStudentsAboutEvent = async (event, institutionId) => {
  try {
    let studentsQuery;
    let params;

    if (event.target_audience_type === "general") {
      studentsQuery = `SELECT email FROM users WHERE role = 'student' AND institution_id = $1`;
      params = [institutionId];
    } else if (event.target_audience_type === "department") {
      studentsQuery = `SELECT email FROM users WHERE role = 'student' AND institution_id = $1 AND department = $2`;
      params = [institutionId, event.target_audience_value];
    } else {
      studentsQuery = `SELECT email FROM users WHERE role = 'student' AND institution_id = $1 AND class_level = $2`;
      params = [institutionId, event.target_audience_value];
    }

    const students = await query(studentsQuery, params);

    // Send notifications (limit to prevent spam)
    const emailPromises = students.rows
      .slice(0, 50)
      .map((student) =>
        sendEventNotification(
          student.email,
          event.title,
          event.event_date,
          event.location
        )
      );

    await Promise.all(emailPromises);
  } catch (error) {
    console.error("Error in notifyStudentsAboutEvent:", error);
  }
};

// Get all events (filtered based on role)
const getEvents = async (req, res) => {
  try {
    const { role, institution_id, id: userId } = req.user;
    const { filter } = req.query; // 'upcoming', 'past', 'my-events'

    let eventsQuery;
    let params = [institution_id];

    if (role === "admin") {
      // Admin sees all events in institution
      eventsQuery = `
        SELECT e.*, u.username as creator_name, u.email as creator_email,
               (SELECT COUNT(*) FROM registrations WHERE event_id = e.id) as registration_count
        FROM events e
        JOIN users u ON e.creator_id = u.id
        WHERE e.institution_id = $1
      `;
    } else if (role === "lecturer") {
      if (filter === "my-events") {
        // Lecturer's own events
        eventsQuery = `
          SELECT e.*, u.username as creator_name, u.email as creator_email,
                 (SELECT COUNT(*) FROM registrations WHERE event_id = e.id) as registration_count
          FROM events e
          JOIN users u ON e.creator_id = u.id
          WHERE e.creator_id = $2 AND e.institution_id = $1
        `;
        params.push(userId);
      } else {
        // Lecturer sees all general events + their own
        eventsQuery = `
          SELECT e.*, u.username as creator_name, u.email as creator_email,
                 (SELECT COUNT(*) FROM registrations WHERE event_id = e.id) as registration_count
          FROM events e
          JOIN users u ON e.creator_id = u.id
          WHERE e.institution_id = $1 AND (e.target_audience_type = 'general' OR e.creator_id = $2)
        `;
        params.push(userId);
      }
    } else {
      // Student sees events relevant to them
      const userInfo = await query(
        "SELECT department, class_level FROM users WHERE id = $1",
        [userId]
      );
      const { department, class_level } = userInfo.rows[0];

      eventsQuery = `
        SELECT e.*, u.username as creator_name, u.email as creator_email,
               (SELECT COUNT(*) FROM registrations WHERE event_id = e.id) as registration_count,
               (SELECT COUNT(*) FROM registrations WHERE event_id = e.id AND student_id = $2) as is_registered
        FROM events e
        JOIN users u ON e.creator_id = u.id
        WHERE e.institution_id = $1 
        AND (
          e.target_audience_type = 'general' 
          OR (e.target_audience_type = 'department' AND e.target_audience_value = $3)
          OR (e.target_audience_type = 'class' AND e.target_audience_value = $4)
        )
      `;
      params.push(userId, department, class_level);
    }

    // Add time filter
    if (filter === "upcoming") {
      eventsQuery += " AND e.event_date > NOW()";
    } else if (filter === "past") {
      eventsQuery += " AND e.event_date <= NOW()";
    }

    eventsQuery += " ORDER BY e.event_date DESC";

    const result = await query(eventsQuery, params);

    res.json({ events: result.rows });
  } catch (error) {
    console.error("Get events error:", error);
    res.status(500).json({ error: "Server error" });
  }
};

// Get single event with details
const getEventById = async (req, res) => {
  try {
    const { eventId } = req.params;
    const userId = req.user.id;

    const eventResult = await query(
      `SELECT e.*, u.username as creator_name, u.email as creator_email,
              (SELECT COUNT(*) FROM registrations WHERE event_id = e.id) as registration_count
       FROM events e
       JOIN users u ON e.creator_id = u.id
       WHERE e.id = $1`,
      [eventId]
    );

    if (eventResult.rows.length === 0) {
      return res.status(404).json({ error: "Event not found" });
    }

    const event = eventResult.rows[0];

    // Check if user has access to this event
    if (event.institution_id !== req.user.institution_id) {
      return res.status(403).json({ error: "Access denied" });
    }

    // Get registrations (only for creator or admin)
    if (req.user.role === "admin" || event.creator_id === userId) {
      const registrations = await query(
        `SELECT r.*, u.username, u.email 
         FROM registrations r
         JOIN users u ON r.student_id = u.id
         WHERE r.event_id = $1
         ORDER BY r.registered_at DESC`,
        [eventId]
      );
      event.registrations = registrations.rows;
    }

    res.json({ event });
  } catch (error) {
    console.error("Get event by ID error:", error);
    res.status(500).json({ error: "Server error" });
  }
};

// Update event (Creator or Admin only)
const updateEvent = async (req, res) => {
  try {
    const { eventId } = req.params;
    const {
      title,
      description,
      eventDate,
      location,
      targetAudienceType,
      targetAudienceValue,
    } = req.body;
    const userId = req.user.id;
    const userRole = req.user.role;

    // Check if event exists
    const eventResult = await query("SELECT * FROM events WHERE id = $1", [
      eventId,
    ]);
    if (eventResult.rows.length === 0) {
      return res.status(404).json({ error: "Event not found" });
    }

    const event = eventResult.rows[0];

    // Check permissions (only creator or admin can update)
    if (userRole !== "admin" && event.creator_id !== userId) {
      return res
        .status(403)
        .json({ error: "You can only update your own events" });
    }

    // Update event
    const updatedEvent = await query(
      `UPDATE events 
       SET title = COALESCE($1, title),
           description = COALESCE($2, description),
           event_date = COALESCE($3, event_date),
           location = COALESCE($4, location),
           target_audience_type = COALESCE($5, target_audience_type),
           target_audience_value = COALESCE($6, target_audience_value),
           updated_at = NOW()
       WHERE id = $7
       RETURNING *`,
      [
        title,
        description,
        eventDate,
        location,
        targetAudienceType,
        targetAudienceValue,
        eventId,
      ]
    );

    res.json({
      message: "Event updated successfully",
      event: updatedEvent.rows[0],
    });
  } catch (error) {
    console.error("Update event error:", error);
    res.status(500).json({ error: "Server error" });
  }
};

// Delete event (Creator or Admin only)
const deleteEvent = async (req, res) => {
  try {
    const { eventId } = req.params;
    const userId = req.user.id;
    const userRole = req.user.role;

    // Check if event exists
    const eventResult = await query("SELECT * FROM events WHERE id = $1", [
      eventId,
    ]);
    if (eventResult.rows.length === 0) {
      return res.status(404).json({ error: "Event not found" });
    }

    const event = eventResult.rows[0];

    // Check permissions
    if (userRole !== "admin" && event.creator_id !== userId) {
      return res
        .status(403)
        .json({ error: "You can only delete your own events" });
    }

    // Delete event (cascade will handle registrations and feedback)
    await query("DELETE FROM events WHERE id = $1", [eventId]);

    res.json({ message: "Event deleted successfully" });
  } catch (error) {
    console.error("Delete event error:", error);
    res.status(500).json({ error: "Server error" });
  }
};

// Register for event (Student only)
const registerForEvent = async (req, res) => {
  try {
    const { eventId } = req.params;
    const studentId = req.user.id;

    // Check if event exists and is in the future
    const eventResult = await query(
      "SELECT * FROM events WHERE id = $1 AND event_date > NOW()",
      [eventId]
    );

    if (eventResult.rows.length === 0) {
      return res
        .status(404)
        .json({ error: "Event not found or has already passed" });
    }

    // Check if already registered
    const existingReg = await query(
      "SELECT * FROM registrations WHERE event_id = $1 AND student_id = $2",
      [eventId, studentId]
    );

    if (existingReg.rows.length > 0) {
      return res
        .status(400)
        .json({ error: "Already registered for this event" });
    }

    // Register
    await query(
      "INSERT INTO registrations (event_id, student_id) VALUES ($1, $2)",
      [eventId, studentId]
    );

    // Send confirmation email
    const userResult = await query("SELECT email FROM users WHERE id = $1", [
      studentId,
    ]);
    const event = eventResult.rows[0];

    sendEventNotification(
      userResult.rows[0].email,
      event.title,
      event.event_date,
      event.location
    ).catch((err) => console.error("Email error:", err));

    res.json({ message: "Successfully registered for event" });
  } catch (error) {
    console.error("Register for event error:", error);
    res.status(500).json({ error: "Server error" });
  }
};

// Submit feedback (Student only)
const submitFeedback = async (req, res) => {
  try {
    const { eventId } = req.params;
    const { rating, comment } = req.body;
    const studentId = req.user.id;

    // Validate rating
    if (!rating || rating < 1 || rating > 5) {
      return res.status(400).json({ error: "Rating must be between 1 and 5" });
    }

    // Check if event exists and has passed
    const eventResult = await query(
      "SELECT * FROM events WHERE id = $1 AND event_date <= NOW()",
      [eventId]
    );

    if (eventResult.rows.length === 0) {
      return res
        .status(404)
        .json({ error: "Event not found or has not occurred yet" });
    }

    // Check if already submitted feedback
    const existingFeedback = await query(
      "SELECT * FROM feedback WHERE event_id = $1 AND student_id = $2",
      [eventId, studentId]
    );

    if (existingFeedback.rows.length > 0) {
      return res
        .status(400)
        .json({ error: "You have already submitted feedback for this event" });
    }

    // Submit feedback
    await query(
      "INSERT INTO feedback (event_id, student_id, rating, comment) VALUES ($1, $2, $3, $4)",
      [eventId, studentId, rating, comment]
    );

    res.json({ message: "Feedback submitted successfully" });
  } catch (error) {
    console.error("Submit feedback error:", error);
    res.status(500).json({ error: "Server error" });
  }
};

module.exports = {
  createEvent,
  getEvents,
  getEventById,
  updateEvent,
  deleteEvent,
  registerForEvent,
  submitFeedback,
};
