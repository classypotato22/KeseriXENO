/**
 * User Routes
 * 
 * Endpoints for authenticated users:
 * - Balance info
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
 * GET /api/user/balance
 * Get current user's balance
 */
router.get('/balance', requireAuth, async (req, res) => {
    try {
        const balance = await Balance.getOrCreate(req.session.user.discordId);

        res.json({
            cash: balance.cash,
            bank: balance.bank,
            total: balance.cash + balance.bank
        });
    } catch (error) {
        console.error('Get balance error:', error);
        res.status(500).json({ error: 'Failed to get balance' });
    }
});

/**
 * GET /api/user/stats
 * Get current user's game statistics
 */
router.get('/stats', requireAuth, async (req, res) => {
    try {
        const balance = await Balance.getOrCreate(req.session.user.discordId);
        res.json(balance.getStats());
    } catch (error) {
        console.error('Get stats error:', error);
        res.status(500).json({ error: 'Failed to get stats' });
    }
});

/**
 * GET /api/user/history
 * Get user's transaction history
 */
router.get(
    '/history',
    requireAuth,
    validatePagination,
    handleValidation,
    async (req, res) => {
        try {
            const { limit = 20, skip = 0, type, game } = req.query;

            const history = await Transaction.getUserHistory(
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
 * GET /api/leaderboard
 * Get global leaderboard
 */
router.get(
    '/leaderboard',
    validatePagination,
    handleValidation,
    async (req, res) => {
        try {
            const { type = 'total', limit = 10, skip = 0 } = req.query;

            const leaderboard = await Balance.getLeaderboard(
                type,
                parseInt(limit),
                parseInt(skip)
            );

            // Fetch usernames for display
            const enrichedLeaderboard = await Promise.all(
                leaderboard.map(async (entry, index) => {
                    const user = await User.findOne({ discordId: entry.discordId });
                    return {
                        rank: parseInt(skip) + index + 1,
                        discordId: entry.discordId,
                        username: user?.username || 'Unknown',
                        avatar: user?.avatar || null,
                        cash: entry.cash,
                        bank: entry.bank,
                        total: entry.total || (entry.cash + entry.bank)
                    };
                })
            );

            res.json({
                type,
                count: enrichedLeaderboard.length,
                leaderboard: enrichedLeaderboard
            });
        } catch (error) {
            console.error('Get leaderboard error:', error);
            res.status(500).json({ error: 'Failed to get leaderboard' });
        }
    }
);

/**
 * GET /api/user/profile/:discordId
 * Get public profile of any user
 */
router.get('/profile/:discordId', async (req, res) => {
    try {
        const { discordId } = req.params;

        // Validate Discord ID format
        if (!/^\d{17,19}$/.test(discordId)) {
            return res.status(400).json({ error: 'Invalid Discord ID' });
        }

        const user = await User.findOne({ discordId });
        const balance = await Balance.findOne({ discordId });

        if (!balance) {
            return res.status(404).json({ error: 'User not found' });
        }

        res.json({
            discordId,
            username: user?.username || 'Unknown',
            avatar: user?.avatar || null,
            stats: balance.getStats()
        });
    } catch (error) {
        console.error('Get profile error:', error);
        res.status(500).json({ error: 'Failed to get profile' });
    }
});

module.exports = router;
