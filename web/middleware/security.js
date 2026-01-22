/**
 * Security Middleware
 * 
 * Configures helmet for security headers including:
 * - Content Security Policy (CSP)
 * - HSTS
 * - XSS protection
 * - Frame protection
 */

const helmet = require('helmet');

/**
 * Create security middleware with production-grade CSP
 * @returns {Function} Helmet middleware
 */
function createSecurityMiddleware() {
    const isProduction = process.env.NODE_ENV === 'production';

    return helmet({
        contentSecurityPolicy: {
            directives: {
                defaultSrc: ["'self'"],
                scriptSrc: [
                    "'self'",
                    // Allow Vite dev server in development
                    ...(isProduction ? [] : ["'unsafe-inline'", "'unsafe-eval'"])
                ],
                styleSrc: [
                    "'self'",
                    "'unsafe-inline'", // Required for many UI libraries
                    "https://fonts.googleapis.com"
                ],
                imgSrc: [
                    "'self'",
                    "data:",
                    "blob:",
                    "https://cdn.discordapp.com",
                    "https://media.discordapp.net"
                ],
                fontSrc: [
                    "'self'",
                    "https://fonts.gstatic.com"
                ],
                connectSrc: [
                    "'self'",
                    "wss://localhost:*",
                    "ws://localhost:*",
                    "https://discord.com",
                    ...(isProduction ? [] : ["http://localhost:*"])
                ],
                objectSrc: ["'none'"],
                frameAncestors: ["'none'"],
                baseUri: ["'self'"],
                formAction: ["'self'"]
            }
        },
        crossOriginEmbedderPolicy: false, // Needed for Discord images
        crossOriginResourcePolicy: { policy: "cross-origin" },
        hsts: {
            maxAge: 31536000,
            includeSubDomains: true,
            preload: true
        },
        referrerPolicy: { policy: "strict-origin-when-cross-origin" },
        xssFilter: true,
        noSniff: true,
        ieNoOpen: true,
        dnsPrefetchControl: { allow: false },
        frameguard: { action: 'deny' }
    });
}

/**
 * XSS sanitization for user input
 * @param {string} input - Raw user input
 * @returns {string} Sanitized string
 */
function sanitizeInput(input) {
    if (typeof input !== 'string') return input;

    return input
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#x27;')
        .replace(/\//g, '&#x2F;');
}

/**
 * Middleware to sanitize request body
 */
function sanitizeBody(req, res, next) {
    if (req.body && typeof req.body === 'object') {
        for (const key in req.body) {
            if (typeof req.body[key] === 'string') {
                req.body[key] = sanitizeInput(req.body[key]);
            }
        }
    }
    next();
}

/**
 * Hide error details in production
 */
function errorHandler(err, req, res, next) {
    console.error('Server error:', err);

    const isProduction = process.env.NODE_ENV === 'production';

    res.status(err.status || 500).json({
        error: isProduction ? 'Internal server error' : err.message,
        ...(isProduction ? {} : { stack: err.stack })
    });
}

/**
 * Request logging middleware
 */
function requestLogger(req, res, next) {
    const start = Date.now();

    res.on('finish', () => {
        const duration = Date.now() - start;
        const log = `${req.method} ${req.path} ${res.statusCode} ${duration}ms`;

        // Don't log static files in production
        if (process.env.NODE_ENV === 'production' && req.path.includes('.')) {
            return;
        }

        console.log(`[API] ${log}`);
    });

    next();
}

module.exports = {
    createSecurityMiddleware,
    sanitizeInput,
    sanitizeBody,
    errorHandler,
    requestLogger
};
