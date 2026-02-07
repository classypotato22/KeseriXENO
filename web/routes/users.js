/**
 * Users API Routes
 * 
 * Endpoints for user resolution and profile data.
 * Website NEVER shows "Unknown" - always resolves to real data.
 */

const express = require('express');
const router = express.Router();

const { requireAuth, optionalAuth } = require('../auth/session');
const { apiLimiter } = require('../middleware/rateLimiter');
const userResolver = require('../../services/UserResolver');

// Apply rate limiting
router.use(apiLimiter);

/**
 * POST /api/users/resolve
 * Resolve multiple users by Discord IDs
 * Returns user data for all provided IDs (never "Unknown")
 */
router.post('/resolve', optionalAuth, async (req, res) => {
    try {
        const { discordIds } = req.body;

        if (!Array.isArray(discordIds)) {
            return res.status(400).json({ error: 'discordIds must be an array' });
        }

        // Limit to prevent abuse
        const ids = discordIds.slice(0, 100);

        // Resolve all users
        const resolved = await userResolver.resolveUsers(ids);

        res.json({
            users: Array.from(resolved.values()),
            count: resolved.size,
            timestamp: Date.now()
        });
    } catch (error) {
        console.error('User resolution error:', error);
        res.status(500).json({ error: 'Failed to resolve users' });
    }
});

/**
 * GET /api/users/:discordId
 * Get a single user by Discord ID
 */
router.get('/:discordId', optionalAuth, async (req, res) => {
    try {
        const { discordId } = req.params;

        // Validate Discord ID format
        if (!/^\d{17,19}$/.test(discordId)) {
            return res.status(400).json({ error: 'Invalid Discord ID format' });
        }

        const user = await userResolver.resolveUser(discordId);

        res.json({
            user,
            timestamp: Date.now()
        });
    } catch (error) {
        console.error('Get user error:', error);
        res.status(500).json({ error: 'Failed to get user' });
    }
});

/**
 * GET /api/users/recent
 * Get recently active users (for dashboard preload)
 */
router.get('/recent', requireAuth, async (req, res) => {
    try {
        const limit = Math.min(parseInt(req.query.limit) || 100, 500);
        const users = await userResolver.getRecentUsers(limit);

        res.json({
            users: users.map(u => ({
                discordId: u.discordId,
                username: u.username,
                displayName: u.displayName || u.globalName || u.username,
                avatar: u.avatar,
                avatarUrl: userResolver.getAvatarUrl(u),
                lastSeen: u.lastSeen
            })),
            count: users.length,
            timestamp: Date.now()
        });
    } catch (error) {
        console.error('Get recent users error:', error);
        res.status(500).json({ error: 'Failed to get recent users' });
    }
});

/**
 * GET /api/users/cache/stats
 * Get cache statistics (admin only)
 */
router.get('/cache/stats', requireAuth, async (req, res) => {
    try {
        // Check if user is admin
        if (!req.session.user.isAdmin) {
            return res.status(403).json({ error: 'Admin access required' });
        }

        const stats = userResolver.getStats();

        res.json({
            stats,
            timestamp: Date.now()
        });
    } catch (error) {
        console.error('Get cache stats error:', error);
        res.status(500).json({ error: 'Failed to get cache stats' });
    }
});

module.exports = router;
