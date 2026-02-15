/**
 * Session Management Module
 * 
 * Secure session configuration with:
 * - HTTP-only cookies
 * - MongoDB session store
 * - CSRF protection
 * - Session regeneration
 */

const session = require('express-session');
const MongoStore = require('connect-mongo').default || require('connect-mongo');
const crypto = require('crypto');

/**
 * Create session middleware
 * @param {string} mongoUri - MongoDB connection string
 * @returns {Function} Express session middleware
 */
function createSessionMiddleware(mongoUri) {
    const isProduction = process.env.NODE_ENV === 'production';

    const sessionConfig = {
        secret: process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex'),
        name: 'casino.sid',
        resave: false,
        saveUninitialized: false,
        rolling: true, // Reset expiry on each request
        cookie: {
            httpOnly: true,
            secure: isProduction, // HTTPS only in production
            sameSite: 'lax', // Allows OAuth redirects
            maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days
            domain: process.env.COOKIE_DOMAIN || undefined
        }
    };

    // Use MongoDB store if URI provided
    if (mongoUri) {
        try {
            const storeOptions = {
                mongoUrl: mongoUri,
                collectionName: 'sessions',
                ttl: 7 * 24 * 60 * 60 // 7 days in seconds
            };

            // Check if MongoStore.create exists (v4+) or use constructor (v3)
            if (typeof MongoStore.create === 'function') {
                sessionConfig.store = MongoStore.create(storeOptions);
            } else if (typeof MongoStore === 'function') {
                sessionConfig.store = new MongoStore(storeOptions);
            }
        } catch (err) {
            console.error('Failed to create session store:', err.message);
        }
    }

    return session(sessionConfig);
}

/**
 * Generate CSRF token
 * @returns {string} Random token
 */
function generateCsrfToken() {
    return crypto.randomBytes(32).toString('hex');
}

/**
 * Validate CSRF token
 * @param {string} token - Token from request
 * @param {string} sessionToken - Token from session
 * @returns {boolean}
 */
function validateCsrfToken(token, sessionToken) {
    if (!token || !sessionToken) return false;
    return crypto.timingSafeEqual(
        Buffer.from(token),
        Buffer.from(sessionToken)
    );
}

/**
 * CSRF protection middleware
 */
function csrfProtection(req, res, next) {
    // Skip for GET, HEAD, OPTIONS
    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
        return next();
    }

    // Skip for API endpoints with Bearer auth
    if (req.headers.authorization?.startsWith('Bearer ')) {
        return next();
    }

    const token = req.headers['x-csrf-token'] || req.body?._csrf;
    const sessionToken = req.session?.csrfToken;

    if (!validateCsrfToken(token, sessionToken)) {
        return res.status(403).json({ error: 'Invalid CSRF token' });
    }

    next();
}

/**
 * Ensure CSRF token exists in session
 */
function ensureCsrfToken(req, res, next) {
    if (!req.session.csrfToken) {
        req.session.csrfToken = generateCsrfToken();
    }
    next();
}

/**
 * Authentication check middleware
 */
function requireAuth(req, res, next) {
    if (!req.session?.user) {
        return res.status(401).json({ error: 'Not authenticated' });
    }
    next();
}

/**
 * Optional authentication middleware
 * Continues even if not authenticated
 */
function optionalAuth(req, res, next) {
    // Just continue - user data will be in req.session.user if logged in
    next();
}

/**
 * Admin check middleware
 */
function requireAdmin(req, res, next) {
    if (!req.session?.user) {
        return res.status(401).json({ error: 'Not authenticated' });
    }

    // Check if user is in the global admin list
    const adminIds = (process.env.ADMIN_IDS || '1391332039952830548').split(',');
    if (adminIds.includes(req.session.user.discordId)) {
        return next();
    }

    // Check if user has admin/owner permission in the requested guild
    // Try req.params first, then parse from URL path (for router.use middleware)
    let guildId = req.params.guildId || req.params.serverId;
    if (!guildId) {
        const match = req.originalUrl.match(/\/(\d{17,19})\b/);
        if (match) guildId = match[1];
    }
    if (guildId && req.session.user.guilds) {
        const guild = req.session.user.guilds.find(g => g.id === guildId);
        if (guild && (guild.isAdmin || guild.owner)) {
            return next();
        }
    }

    // Fallback: check top-level isAdmin flag
    if (req.session.user.isAdmin) {
        return next();
    }

    return res.status(403).json({ error: 'Admin access required' });
}

/**
 * Regenerate session (call after login)
 */
function regenerateSession(req) {
    return new Promise((resolve, reject) => {
        const userData = req.session.user;
        req.session.regenerate((err) => {
            if (err) return reject(err);
            req.session.user = userData;
            req.session.csrfToken = generateCsrfToken();
            resolve();
        });
    });
}

/**
 * Destroy session (logout)
 */
function destroySession(req) {
    return new Promise((resolve, reject) => {
        req.session.destroy((err) => {
            if (err) return reject(err);
            resolve();
        });
    });
}

module.exports = {
    createSessionMiddleware,
    generateCsrfToken,
    validateCsrfToken,
    csrfProtection,
    ensureCsrfToken,
    requireAuth,
    optionalAuth,
    requireAdmin,
    regenerateSession,
    destroySession
};
