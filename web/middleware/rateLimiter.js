/**
 * Rate Limiter Middleware
 * 
 * Configures rate limiting for different route types:
 * - Auth routes: Strict limits
 * - API routes: Standard limits
 * - General: Lenient limits
 */

const rateLimit = require('express-rate-limit');

/**
 * Create rate limiter for authentication routes
 * Strict limit: 5 requests per minute
 */
const authLimiter = rateLimit({
    windowMs: 60 * 1000, // 1 minute
    max: 5,
    message: { error: 'Too many authentication attempts, please try again later' },
    standardHeaders: true,
    legacyHeaders: false,
    validate: { xForwardedForHeader: false },
    skip: (req) => {
        // Skip rate limiting in development
        return process.env.NODE_ENV === 'development';
    }
});

/**
 * Create rate limiter for API routes
 * Standard limit: 100 requests per minute
 */
const apiLimiter = rateLimit({
    windowMs: 60 * 1000, // 1 minute
    max: 100,
    message: { error: 'Too many requests, please slow down' },
    standardHeaders: true,
    legacyHeaders: false,
    validate: { xForwardedForHeader: false }
});

/**
 * Create rate limiter for admin routes
 * Standard limit: 50 requests per minute
 */
const adminLimiter = rateLimit({
    windowMs: 60 * 1000, // 1 minute
    max: 50,
    message: { error: 'Too many admin requests' },
    standardHeaders: true,
    legacyHeaders: false,
    validate: { xForwardedForHeader: false }
});

/**
 * Create rate limiter for general routes
 * Lenient limit: 200 requests per minute
 */
const generalLimiter = rateLimit({
    windowMs: 60 * 1000, // 1 minute
    max: 200,
    message: { error: 'Too many requests' },
    standardHeaders: true,
    legacyHeaders: false
});

/**
 * WebSocket event rate limiter (for use in socket handlers)
 * @param {number} maxEvents - Max events per window
 * @param {number} windowMs - Window in milliseconds
 * @returns {Object} Rate limiter instance
 */
function createSocketRateLimiter(maxEvents = 50, windowMs = 10000) {
    const clients = new Map();

    return {
        /**
         * Check if request should be allowed
         * @param {string} clientId - Socket ID or user ID
         * @returns {boolean} True if allowed
         */
        allow(clientId) {
            const now = Date.now();
            const record = clients.get(clientId);

            if (!record) {
                clients.set(clientId, { count: 1, resetAt: now + windowMs });
                return true;
            }

            if (now > record.resetAt) {
                record.count = 1;
                record.resetAt = now + windowMs;
                return true;
            }

            if (record.count >= maxEvents) {
                return false;
            }

            record.count++;
            return true;
        },

        /**
         * Clean up old records
         */
        cleanup() {
            const now = Date.now();
            for (const [id, record] of clients) {
                if (now > record.resetAt + windowMs) {
                    clients.delete(id);
                }
            }
        },

        /**
         * Remove client from tracking
         * @param {string} clientId 
         */
        remove(clientId) {
            clients.delete(clientId);
        }
    };
}

module.exports = {
    authLimiter,
    apiLimiter,
    adminLimiter,
    generalLimiter,
    createSocketRateLimiter
};
