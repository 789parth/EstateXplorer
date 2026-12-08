const crypto = require('crypto');
const SecurityAuditLog = require('../../models/SecurityAuditLog');

/**
 * Security Audit & Telemetry Service
 */
class SecurityAuditService {
  /**
   * Logs an audit record asynchronously.
   */
  async logEvent({
    correlationId = crypto.randomUUID(),
    eventType,
    emailHash,
    emailDomain,
    ip = '',
    userAgent = '',
    decision,
    reasonCode,
    riskScore = 0,
    confidence = 100,
    riskSignals = {},
    policyMode = 'NORMAL',
    policyVersion = 'registration-security-v2',
    latencyMs = 0,
    metadata = {},
  }) {
    const logPayload = {
      correlationId,
      eventType,
      emailHash: emailHash || 'unknown_hash',
      emailDomain: emailDomain || 'unknown_domain',
      ip,
      userAgent,
      decision,
      reasonCode,
      riskScore,
      confidence,
      riskSignals,
      policyMode,
      policyVersion,
      latencyMs,
      metadata,
      loggedAt: new Date(),
    };

    try {
      const mongoose = require('mongoose');
      if (mongoose.connection.readyState !== 1) return logPayload;

      // Fire-and-forget database persistence
      SecurityAuditLog.create(logPayload).catch((err) => {
        console.warn('[SecurityAuditService] Failed to persist log:', err.message);
      });
    } catch (e) {
      // Do not block auth on telemetry failure
    }

    return logPayload;
  }

  /**
   * Aggregates telemetry stats for Admin Security Console.
   */
  async getMetrics(timeframeHours = 24) {
    try {
      const since = new Date(Date.now() - timeframeHours * 60 * 60 * 1000);

      // Single-pass $facet aggregation replaces 6 separate DB round-trips
      const [facetResult] = await SecurityAuditLog.aggregate([
        { $match: { createdAt: { $gte: since } } },
        {
          $facet: {
            summary: [
              {
                $group: {
                  _id: null,
                  totalCount: { $sum: 1 },
                  blockedCount: {
                    $sum: { $cond: [{ $eq: ['$decision', 'BLOCK'] }, 1, 0] },
                  },
                  allowedCount: {
                    $sum: {
                      $cond: [{ $in: ['$decision', ['ALLOW', 'ALLOW_WITH_VERIFICATION']] }, 1, 0],
                    },
                  },
                  disposableCount: {
                    $sum: { $cond: [{ $eq: ['$reasonCode', 'DISPOSABLE_DOMAIN'] }, 1, 0] },
                  },
                  avgRiskScore: { $avg: '$riskScore' },
                  avgLatencyMs: { $avg: '$latencyMs' },
                },
              },
            ],
            topDomains: [
              { $match: { decision: 'BLOCK' } },
              { $group: { _id: '$emailDomain', count: { $sum: 1 } } },
              { $sort: { count: -1 } },
              { $limit: 5 },
            ],
          },
        },
      ]);

      const summary = facetResult?.summary?.[0] || {};
      const topDomains = facetResult?.topDomains || [];
      const totalCount = summary.totalCount || 0;
      const allowedCount = summary.allowedCount || 0;
      const blockedCount = summary.blockedCount || 0;

      return {
        timeframeHours,
        totalEvaluations: totalCount,
        allowedCount,
        blockedCount,
        disposableBlockedCount: summary.disposableCount || 0,
        challengeCount: totalCount - (allowedCount + blockedCount),
        topBlockedDomains: topDomains.map((d) => ({ domain: d._id, count: d.count })),
        avgRiskScore: summary.avgRiskScore ? Math.round(summary.avgRiskScore) : 0,
        avgLatencyMs: summary.avgLatencyMs ? Math.round(summary.avgLatencyMs) : 0,
      };
    } catch (err) {
      console.warn('[SecurityAuditService] Metrics retrieval fallback:', err.message);
      return {
        timeframeHours,
        totalEvaluations: 0,
        allowedCount: 0,
        blockedCount: 0,
        disposableBlockedCount: 0,
        challengeCount: 0,
        topBlockedDomains: [],
        avgRiskScore: 0,
        avgLatencyMs: 0,
      };
    }
  }

  /**
   * Search audit logs with pagination and filters.
   */
  async searchLogs({
    decision,
    reasonCode,
    emailDomain,
    correlationId,
    limit = 50,
    skip = 0,
  }) {
    const filter = {};
    if (decision) filter.decision = decision;
    if (reasonCode) filter.reasonCode = reasonCode;
    if (emailDomain) filter.emailDomain = emailDomain.toLowerCase().trim();
    if (correlationId) filter.correlationId = correlationId;

    const [logs, total] = await Promise.all([
      SecurityAuditLog.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
      SecurityAuditLog.countDocuments(filter),
    ]);

    return { logs, total, limit, skip };
  }
}

module.exports = new SecurityAuditService();
