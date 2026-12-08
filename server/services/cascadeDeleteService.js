const User = require('../models/User');
const Property = require('../models/Property');
const RoleRequest = require('../models/RoleRequest');
const Inquiry = require('../models/Inquiry');
const Booking = require('../models/Booking');
const Partnership = require('../models/Partnership');
const Attribution = require('../models/Attribution');
const ProjectUnit = require('../models/ProjectUnit');
const LeadAuditLog = require('../models/LeadAuditLog');
const NotificationLog = require('../models/NotificationLog');
const Contact = require('../models/Contact');
const OTP = require('../models/OTP');
const { memoryCache } = require('../utils/cache');

/**
 * Permanently and completely purges all data related to a user's account and email address
 * across every collection in the EstateXplorer database.
 *
 * @param {Object} params
 * @param {string|mongoose.Types.ObjectId} params.userId
 * @param {string} params.email
 */
exports.cascadeDeleteAllUserData = async ({ userId, email }) => {
  const normalizedEmail = (email || '').toString().trim().toLowerCase();
  const uid = userId;

  // 1. Identify all property/project IDs owned by this user (if builder/owner)
  const userProperties = await Property.find({
    $or: [{ builder: uid }, { user: uid }],
  }).select('_id').lean();
  const propertyIds = userProperties.map((p) => p._id);

  // 2. Identify all bookings associated with this user or their properties
  const bookingFilter = {
    $or: [
      { buyer: uid },
      { builder: uid },
      { agent: uid },
      ...(normalizedEmail ? [{ buyerEmail: normalizedEmail }] : []),
      ...(propertyIds.length ? [{ project: { $in: propertyIds } }] : []),
    ],
  };
  const userBookings = await Booking.find(bookingFilter).select('_id').lean();
  const bookingIds = userBookings.map((b) => b._id);

  // 3. Identify all inquiries/leads associated with this user or their properties
  const inquiryFilter = {
    $or: [
      { user: uid },
      { builder: uid },
      { agent: uid },
      ...(normalizedEmail ? [{ email: normalizedEmail }] : []),
      ...(propertyIds.length ? [{ property: { $in: propertyIds } }] : []),
      ...(bookingIds.length ? [{ bookingRef: { $in: bookingIds } }] : []),
    ],
  };
  const userInquiries = await Inquiry.find(inquiryFilter).select('_id').lean();
  const inquiryIds = userInquiries.map((i) => i._id);

  // 4-15. Execute independent collection purges in parallel
  const cleanupTasks = [
    LeadAuditLog.deleteMany({
      $or: [
        { actor: uid },
        ...(inquiryIds.length ? [{ lead: { $in: inquiryIds } }] : []),
      ],
    }),
    ProjectUnit.updateMany(
      { $or: [{ bookedBy: uid }, { bookedByAgent: uid }] },
      {
        $set: {
          status: 'available',
          bookedBy: null,
          bookedByAgent: null,
          bookingId: null,
        },
      }
    ),
    Partnership.deleteMany({
      $or: [
        { builder: uid },
        { agent: uid },
        ...(propertyIds.length ? [{ project: { $in: propertyIds } }] : []),
      ],
    }),
    Attribution.deleteMany({
      $or: [
        { agent: uid },
        { buyer: uid },
        ...(propertyIds.length ? [{ project: { $in: propertyIds } }] : []),
      ],
    }),
    Property.updateMany(
      { assignedAgent: uid },
      {
        $set: {
          assignedAgent: null,
          agentAssignedAt: null,
          publishingStatus: 'in_inventory',
          allowAgentAcquisition: false,
          networkEnabled: false,
        },
      }
    ),
    RoleRequest.deleteMany({
      $or: [
        { userId: uid },
        ...(normalizedEmail ? [{ email: normalizedEmail }] : []),
      ],
    }),
    NotificationLog.deleteMany({
      $or: [{ recipient: uid }],
    }),
  ];

  if (bookingFilter.$or.length) cleanupTasks.push(Booking.deleteMany(bookingFilter));
  if (inquiryFilter.$or.length) cleanupTasks.push(Inquiry.deleteMany(inquiryFilter));
  if (propertyIds.length) {
    cleanupTasks.push(ProjectUnit.deleteMany({ project: { $in: propertyIds } }));
    cleanupTasks.push(Property.deleteMany({ _id: { $in: propertyIds } }));
  }
  if (normalizedEmail) {
    cleanupTasks.push(Contact.deleteMany({ email: normalizedEmail }));
    cleanupTasks.push(OTP.deleteMany({ email: normalizedEmail }));
    cleanupTasks.push(
      User.updateMany(
        { 'builderProfile.team.email': normalizedEmail },
        { $pull: { 'builderProfile.team': { email: normalizedEmail } } }
      )
    );
  }

  await Promise.all(cleanupTasks);

  // 16. Finally, permanently delete the User record itself
  await User.findByIdAndDelete(uid);
  if (normalizedEmail) {
    await User.deleteMany({ email: normalizedEmail });
  }

  // 17. Invalidate caches
  if (memoryCache && typeof memoryCache.clear === 'function') {
    memoryCache.clear('properties');
    memoryCache.clear('property:');
  }
};
