const express = require('express');
const cors = require('cors');
const cookieParser = require('cookie-parser');
const compression = require('compression');
const dotenv = require('dotenv');
const path = require('path');
const authRoutes = require('./routes/authRoutes');
const propertyRoutes = require('./routes/propertyRoutes');
const uploadRoutes = require('./routes/uploadRoutes');
const contactRoutes = require('./routes/contactRoutes');
const adminRoutes = require('./routes/adminRoutes');
const errorMiddleware = require('./middleware/errorMiddleware');

dotenv.config();

const app = express();
app.disable('x-powered-by');
// In Vercel serverless environment, trust proxy 1 hop so client IPs and rate limiters evaluate real visitor IP
const configuredProxyHops = process.env.TRUST_PROXY_HOPS !== undefined ? Number.parseInt(process.env.TRUST_PROXY_HOPS, 10) : 1;
app.set('trust proxy', Number.isNaN(configuredProxyHops) ? 1 : configuredProxyHops);

// Precompute static CORS origins once at startup (O(1) Set lookup per request)
const staticAllowedOrigins = new Set([
  ...[process.env.CLIENT_URL, ...(process.env.CORS_ALLOWED_ORIGINS || '').split(',')]
    .map((value) => value?.trim().replace(/\/+$/, ''))
    .filter(Boolean),
  'http://localhost:5173',
  'http://localhost:3000',
]);

// High-speed response compression (Gzip / Deflate)
app.use(compression({
  threshold: 1024, // only compress responses above 1KB
  filter: (req, res) => {
    if (
      req.headers?.['x-no-compression'] ||
      req.path.startsWith('/uploads') ||
      req.path.startsWith('/api/uploads') ||
      req.path.startsWith('/api/upload/file')
    ) {
      return false;
    }
    return compression.filter(req, res);
  },
}));

const connectDB = require('./config/db');

// Ensure database connection for all environments (including Vercel serverless functions)
const mongoose = require('mongoose');
app.use((req, res, next) => {
  if (mongoose.connection.readyState === 1) {
    return next();
  }
  connectDB()
    .then(() => next())
    .catch((err) => {
      console.error('Database connection error in request lifecycle:', err.message);
      next(err);
    });
});

// Health check endpoint (reports live server and db status with diagnostic details)
app.get('/api/health', (req, res) => {
  const dbState = mongoose.connection.readyState;
  const states = { 0: 'disconnected', 1: 'connected', 2: 'connecting', 3: 'disconnecting' };
  res.status(200).json({
    status: 'ok',
    service: 'EstateXplorer API',
    database: states[dbState] || 'unknown',
    hasMongoUri: Boolean(process.env.MONGODB_URI || process.env.MONGODB_DIRECT_URI),
    smtp: {
      hasUser: Boolean(process.env.SMTP_USER),
      userDomain: (process.env.SMTP_USER || '').split('@')[1] || 'none',
      hasPass: Boolean(process.env.SMTP_PASS),
      hasBrevo: Boolean(process.env.BREVO_API_KEY),
      passLength: (process.env.SMTP_PASS || '').length,
      host: process.env.SMTP_HOST || 'not_set',
      port: process.env.SMTP_PORT || 'not_set',
      lastSmtpError: global.__lastSmtpError || null,
    },
    time: new Date(),
  });
});

const { streamFileFromGridFS, migrateLocalUploadsToAtlas } = require('./services/mediaService');

// Serve uploaded media directly from MongoDB Atlas GridFS before body/cookie parsers
app.get(['/uploads/:filename', '/uploads/*', '/api/uploads/:filename', '/api/uploads/*'], async (req, res) => {
  await streamFileFromGridFS(req, res, req.params.filename || req.params[0] || req.path);
});

// Middleware
app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin) return callback(null, true);
      const cleanOrigin = origin.trim().replace(/\/+$/, '');
      const isAllowed = staticAllowedOrigins.has(cleanOrigin) ||
        cleanOrigin.endsWith('.vercel.app') ||
        cleanOrigin.endsWith('.onrender.com');

      return callback(null, isAllowed);
    },
    credentials: true,
  })
);
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));
app.use(cookieParser());

const Property = require('./models/Property');
const Inquiry = require('./models/Inquiry');
const User = require('./models/User');
const Contact = require('./models/Contact');
const RoleRequest = require('./models/RoleRequest');

const SecurityAuditLog = require('./models/SecurityAuditLog');
const SecurityList = require('./models/SecurityList');
const SecurityConfig = require('./models/SecurityConfig');
const securityRoutes = require('./routes/securityRoutes');
const NotificationLog = require('./models/NotificationLog');
const notificationRoutes = require('./routes/notificationRoutes');

const partnershipRoutes = require('./routes/partnershipRoutes');
const bookingRoutes = require('./routes/bookingRoutes');
const Partnership = require('./models/Partnership');
const ProjectUnit = require('./models/ProjectUnit');
const Attribution = require('./models/Attribution');
const Booking = require('./models/Booking');
const LeadAuditLog = require('./models/LeadAuditLog');

// Sync indexes and migrate uploads once after the DB connection is established.
// Using the mongoose 'connected' event avoids a second connectDB() call from app.js
// (server.js already calls connectDB() during startup).
const OTP = require('./models/OTP');
let startupTasksExecuted = false;
const runStartupTasks = () => {
  if (startupTasksExecuted) return;
  startupTasksExecuted = true;
  Property.syncIndexes().catch(() => {});
  Inquiry.syncIndexes().catch(() => {});
  User.syncIndexes().catch(() => {});
  Contact.syncIndexes().catch(() => {});
  RoleRequest.syncIndexes().catch(() => {});
  SecurityAuditLog.syncIndexes().catch(() => {});
  SecurityList.syncIndexes().catch(() => {});
  SecurityConfig.syncIndexes().catch(() => {});
  NotificationLog.syncIndexes().catch(() => {});
  Partnership.syncIndexes().catch(() => {});
  ProjectUnit.syncIndexes().catch(() => {});
  Attribution.syncIndexes().catch(() => {});
  Booking.syncIndexes().catch(() => {});
  LeadAuditLog.syncIndexes().catch(() => {});
  OTP.syncIndexes().catch(() => {}); // Ensure expiresAt TTL index and email+purpose index are active
  migrateLocalUploadsToAtlas().catch((e) => console.warn('Atlas migration note:', e.message));
};
if (mongoose.connection.readyState === 1) {
  // Already connected (e.g. test environments or hot reload)
  runStartupTasks();
} else {
  mongoose.connection.once('connected', runStartupTasks);
}

// Routes
app.use('/api/auth', authRoutes);
app.use('/api/properties', propertyRoutes);
app.use('/api/upload', uploadRoutes);
app.use('/api/contact', contactRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/security', securityRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/partnerships', partnershipRoutes);
app.use('/api/bookings', bookingRoutes);

// Error middleware
app.use(errorMiddleware);

module.exports = app;
