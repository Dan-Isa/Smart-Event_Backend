const nodemailer = require("nodemailer");

// Create email transporter
const transporter = nodemailer.createTransport({
  service: process.env.EMAIL_SERVICE || "gmail",
  auth: {
    user: process.env.EMAIL_USER,
    pass: process.env.EMAIL_PASSWORD,
  },
});

// Send password email to new users
const sendPasswordEmail = async (
  email,
  tempPassword,
  role,
  institutionName
) => {
  const mailOptions = {
    from: process.env.EMAIL_USER,
    to: email,
    subject: `Welcome to SmartEvents - ${institutionName}`,
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
        <h2 style="color: #4F46E5;">Welcome to SmartEvents!</h2>
        <p>Your account has been created as a <strong>${role}</strong> at ${institutionName}.</p>
        
        <div style="background-color: #f3f4f6; padding: 20px; border-radius: 8px; margin: 20px 0;">
          <p><strong>Email:</strong> ${email}</p>
          <p><strong>Temporary Password:</strong> <code style="background-color: #fff; padding: 5px 10px; border-radius: 4px;">${tempPassword}</code></p>
        </div>
        
        <p style="color: #dc2626; font-weight: bold;">⚠️ Please change your password after your first login for security purposes.</p>
        
        <p>To log in, visit: <a href="${process.env.FRONTEND_URL}" style="color: #4F46E5;">${process.env.FRONTEND_URL}</a></p>
        
        <hr style="border: none; border-top: 1px solid #e5e7eb; margin: 30px 0;">
        <p style="color: #6b7280; font-size: 12px;">This is an automated email. Please do not reply.</p>
      </div>
    `,
  };

  try {
    await transporter.sendMail(mailOptions);
    console.log(`✅ Password email sent to ${email}`);
    return true;
  } catch (error) {
    console.error(`❌ Error sending email to ${email}:`, error);
    return false;
  }
};

// Send event notification email
const sendEventNotification = async (
  email,
  eventTitle,
  eventDate,
  eventLocation
) => {
  const mailOptions = {
    from: process.env.EMAIL_USER,
    to: email,
    subject: `New Event: ${eventTitle}`,
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
        <h2 style="color: #4F46E5;">New Event Available!</h2>
        <p>A new event has been created that you might be interested in:</p>
        
        <div style="background-color: #f3f4f6; padding: 20px; border-radius: 8px; margin: 20px 0;">
          <h3 style="margin-top: 0;">${eventTitle}</h3>
          <p><strong>📅 Date:</strong> ${new Date(
            eventDate
          ).toLocaleString()}</p>
          <p><strong>📍 Location:</strong> ${eventLocation}</p>
        </div>
        
        <p>Log in to register: <a href="${
          process.env.FRONTEND_URL
        }" style="color: #4F46E5;">View Event</a></p>
      </div>
    `,
  };

  try {
    await transporter.sendMail(mailOptions);
    return true;
  } catch (error) {
    console.error("Error sending event notification:", error);
    return false;
  }
};

// Send registration confirmation email
const sendRegistrationConfirmation = async (
  email,
  eventTitle,
  eventDate,
  eventLocation
) => {
  const mailOptions = {
    from: process.env.EMAIL_USER,
    to: email,
    subject: `Registration Confirmed: ${eventTitle}`,
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
        <h2 style="color: #10b981;">✅ Registration Confirmed!</h2>
        <p>You have successfully registered for:</p>
        
        <div style="background-color: #f3f4f6; padding: 20px; border-radius: 8px; margin: 20px 0;">
          <h3 style="margin-top: 0;">${eventTitle}</h3>
          <p><strong>📅 Date:</strong> ${new Date(
            eventDate
          ).toLocaleString()}</p>
          <p><strong>📍 Location:</strong> ${eventLocation}</p>
        </div>
        
        <p>We look forward to seeing you there!</p>
      </div>
    `,
  };

  try {
    await transporter.sendMail(mailOptions);
    return true;
  } catch (error) {
    console.error("Error sending registration confirmation:", error);
    return false;
  }
};

module.exports = {
  sendPasswordEmail,
  sendEventNotification,
  sendRegistrationConfirmation,
};
