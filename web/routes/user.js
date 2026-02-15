/**
 * User Routes
 * 
 * Endpoints for authenticated users:
 * - Balance info (guild-scoped)
 * - Stats
 * - Transaction history
 * - Leaderboard
 */

const express = require('express');
const router = express.Router();

const { requireAuth } = require('../auth/session');
const { apiLimiter } = require('../middleware/rateLimiter');
const { validatePagination, handleValidation } = require('../middleware/validator');
const Balance = require('../models/Balance');
const Transaction = require('../models/Transaction');
const User = require('../models/User');

// Apply rate limiting
router.use(apiLimiter);

/**
 * GET /api/user/balance/:guildId
 * Get current user's balance for a specific guild
 */
router.get('/balance/:guildId', requireAuth, async (req, res) => {
    try {
        const { guildId } = req.params;
        
        // Validate guildId format
        if (!/^\d{17,19}$/.test(guildId)) {
            return res.status(400).json({ error: 'Invalid guild ID format' });
        }
        
        const balance = await Balance.getOrCreate(guildId, req.session.user.discordId);

        res.json({
            cash: balance.cash,
            bank: balance.bank,
            total: balance.cash + balance.bank,
            guildId
        });
    } catch (error) {
        console.error('Get balance error:', error);
        res.status(500).json({ error: 'Failed to get balance' });
    }
});

/**
 * GET /api/user/stats/:guildId
 * Get current user's game statistics for a specific guild
 */
router.get('/stats/:guildId', requireAuth, async (req, res) => {
    try {
        const { guildId } = req.params;
        
        if (!/^\d{17,19}$/.test(guildId)) {
            return res.status(400).json({ error: 'Invalid guild ID format' });
        }
        
        const balance = await Balance.getOrCreate(guildId, req.session.user.discordId);
        res.json({
            ...balance.getStats(),
            guildId
        });
    } catch (error) {
        console.error('Get stats error:', error);
        res.status(500).json({ error: 'Failed to get stats' });
    }
});

/**
 * GET /api/user/history/:guildId
 * Get user's transaction history for a specific guild
 */
router.get(
    '/history/:guildId',
    requireAuth,
    validatePagination,
    handleValidation,
    async (req, res) => {
        try {
            const { guildId } = req.params;
            const { limit = 20, skip = 0, type, game } = req.query;
            
            if (!/^\d{17,19}$/.test(guildId)) {
                return res.status(400).json({ error: 'Invalid guild ID format' });
            }

            const history = await Transaction.getUserHistory(
                guildId,
                req.session.user.discordId,
                {
                    limit: parseInt(limit),
                    skip: parseInt(skip),
                    type,
                    game
                }
            );

            res.json({
                count: history.length,
                history
            });
        } catch (error) {
            console.error('Get history error:', error);
            res.status(500).json({ error: 'Failed to get history' });
        }
    }
);

/**
 * GET /api/leaderboard/:guildId
 * Get guild-specific leaderboard (MongoDB-ONLY)
 */
router.get(
    '/leaderboard/:guildId',
    validatePagination,
    handleValidation,
    async (req, res) => {
        try {
            const { guildId } = req.params;
            const { type = 'total', limit = 10, skip = 0 } = req.query;
            
            if (!/^\d{17,19}$/.test(guildId)) {
                return res.status(400).json({ error: 'Invalid guild ID format' });
            }

            // Use the MongoDB-backed leaderboard service (guild-scoped)
            const leaderboardService = require('../../services/leaderboard');
            
            const leaderboard = await leaderboardService.getLeaderboard(
                guildId,
                type,
                parseInt(limit)
            );

            // Data is already enriched with usernames from MongoDB
            // GUARANTEE: Never returns "Unknown" - UserResolver handles all resolution
            res.json({
                type,
                guildId,
                count: leaderboard.length,
                leaderboard: leaderboard.map((entry, index) => ({
                    rank: index + 1 + parseInt(skip || 0),
                    discordId: entry.discordId,
                    username: entry.username || `User #${entry.discordId?.slice(-4) || '0000'}`,
                    displayName: entry.displayName || entry.username || `User #${entry.discordId?.slice(-4) || '0000'}`,
                    avatar: entry.avatar || null,
                    avatarUrl: entry.avatarUrl || null,
                    cash: entry.cash,
                    bank: entry.bank,
                    total: entry.total || (entry.cash + entry.bank)
                }))
            });
        } catch (error) {
            console.error('Get leaderboard error:', error);
            res.status(500).json({ error: 'Failed to get leaderboard' });
        }
    }
);

/**
 * GET /api/user/profile/:guildId/:discordId
 * Get public profile of any user for a specific guild
 * GUARANTEE: Never returns "Unknown" - uses UserResolver
 */
router.get('/profile/:guildId/:discordId', async (req, res) => {
    try {
        const { guildId, discordId } = req.params;

        // Validate Discord ID format
        if (!/^\d{17,19}$/.test(discordId)) {
            return res.status(400).json({ error: 'Invalid Discord ID' });
        }
        
        if (!/^\d{17,19}$/.test(guildId)) {
            return res.status(400).json({ error: 'Invalid guild ID' });
        }

        const userResolver = require('../../services/UserResolver');
        const balance = await Balance.findOne({ guildId, discordId });

        if (!balance) {
            return res.status(404).json({ error: 'User not found in this guild' });
        }

        // Use UserResolver for username (never returns "Unknown")
        const user = await userResolver.resolveUser(discordId);

        res.json({
            discordId,
            guildId,
            username: user.username,
            displayName: user.displayName,
            avatar: user.avatar || null,
            avatarUrl: user.avatarUrl,
            stats: balance.getStats()
        });
    } catch (error) {
        console.error('Get profile error:', error);
        res.status(500).json({ error: 'Failed to get profile' });
    }
});

module.exports = router;
