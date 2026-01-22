/**
 * Admin Routes
 * 
 * Protected endpoints for administrators:
 * - User management
 * - Balance modifications
 * - Server settings
 * - Audit logs
 */

const express = require('express');
const router = express.Router();

const { requireAdmin } = require('../auth/session');
const { adminLimiter } = require('../middleware/rateLimiter');
const {
    validateDiscordId,
    validateAmount,
    validateServerId,
    validatePagination,
    validateBetSettings,
    validateGameToggle,
    handleValidation
} = require('../middleware/validator');
const Balance = require('../models/Balance');
const Transaction = require('../models/Transaction');
const User = require('../models/User');
const ServerConfig = require('../models/ServerConfig');

// Apply rate limiting and admin check
router.use(adminLimiter);
router.use(requireAdmin);

/**
 * GET /api/admin/users
 * List all users with pagination
 */
router.get(
    '/users',
    validatePagination,
    handleValidation,
    async (req, res) => {
        try {
            const { limit = 50, skip = 0, search } = req.query;

            let query = {};
            if (search) {
                query = {
                    $or: [
                        { discordId: search },
                        { username: { $regex: search, $options: 'i' } }
                    ]
                };
            }

            const users = await User.find(query)
                .sort({ lastLogin: -1 })
                .skip(parseInt(skip))
                .limit(parseInt(limit))
                .lean();

            const total = await User.countDocuments(query);

            // Enrich with balance data
            const enrichedUsers = await Promise.all(
                users.map(async (user) => {
                    const balance = await Balance.findOne({ discordId: user.discordId });
                    return {
                        discordId: user.discordId,
                        username: user.username,
                        avatar: user.avatar,
                        isAdmin: user.isAdmin,
                        lastLogin: user.lastLogin,
                        cash: balance?.cash || 0,
                        bank: balance?.bank || 0,
                        total: (balance?.cash || 0) + (balance?.bank || 0)
                    };
                })
            );

            res.json({
                total,
                count: enrichedUsers.length,
                users: enrichedUsers
            });
        } catch (error) {
            console.error('List users error:', error);
            res.status(500).json({ error: 'Failed to list users' });
        }
    }
);

/**
 * GET /api/admin/user/:userId
 * Get detailed user info
 */
router.get(
    '/user/:userId',
    validateDiscordId,
    handleValidation,
    async (req, res) => {
        try {
            const { userId } = req.params;

            const user = await User.findOne({ discordId: userId });
            const balance = await Balance.findOne({ discordId: userId });
            const recentTransactions = await Transaction.getUserHistory(userId, { limit: 10 });

            if (!balance) {
                return res.status(404).json({ error: 'User not found' });
            }

            res.json({
                user: user?.getPublicProfile() || { discordId: userId },
                balance: balance.getStats(),
                recentTransactions
            });
        } catch (error) {
            console.error('Get user error:', error);
            res.status(500).json({ error: 'Failed to get user' });
        }
    }
);

/**
 * POST /api/admin/balance/add
 * Add money to user
 */
router.post(
    '/balance/add',
    validateAmount,
    handleValidation,
    async (req, res) => {
        try {
            const { userId, amount, reason } = req.body;

            if (!userId || !/^\d{17,19}$/.test(userId)) {
                return res.status(400).json({ error: 'Invalid user ID' });
            }

            const balance = await Balance.getOrCreate(userId);
            const oldBalance = balance.cash;

            balance.cash += parseInt(amount);
            await balance.save();

            // Log transaction
            await Transaction.log({
                discordId: userId,
                type: 'admin_add',
                amount: parseInt(amount),
                metadata: {
                    reason: reason || 'Admin adjustment',
                    adminId: req.session.user.discordId
                },
                balanceBefore: oldBalance,
                balanceAfter: balance.cash
            });

            res.json({
                success: true,
                newBalance: {
                    cash: balance.cash,
                    bank: balance.bank,
                    total: balance.cash + balance.bank
                }
            });
        } catch (error) {
            console.error('Add balance error:', error);
            res.status(500).json({ error: 'Failed to add balance' });
        }
    }
);

/**
 * POST /api/admin/balance/remove
 * Remove money from user
 */
router.post(
    '/balance/remove',
    validateAmount,
    handleValidation,
    async (req, res) => {
        try {
            const { userId, amount, reason } = req.body;

            if (!userId || !/^\d{17,19}$/.test(userId)) {
                return res.status(400).json({ error: 'Invalid user ID' });
            }

            const balance = await Balance.findOne({ discordId: userId });

            if (!balance) {
                return res.status(404).json({ error: 'User not found' });
            }

            const oldBalance = balance.cash;
            balance.cash = Math.max(0, balance.cash - parseInt(amount));
            await balance.save();

            // Log transaction
            await Transaction.log({
                discordId: userId,
                type: 'admin_remove',
                amount: parseInt(amount),
                metadata: {
                    reason: reason || 'Admin adjustment',
                    adminId: req.session.user.discordId
                },
                balanceBefore: oldBalance,
                balanceAfter: balance.cash
            });

            res.json({
                success: true,
                newBalance: {
                    cash: balance.cash,
                    bank: balance.bank,
                    total: balance.cash + balance.bank
                }
            });
        } catch (error) {
            console.error('Remove balance error:', error);
            res.status(500).json({ error: 'Failed to remove balance' });
        }
    }
);

/**
 * POST /api/admin/balance/reset
 * Reset user balance to default
 */
router.post('/balance/reset', async (req, res) => {
    try {
        const { userId } = req.body;

        if (!userId || !/^\d{17,19}$/.test(userId)) {
            return res.status(400).json({ error: 'Invalid user ID' });
        }

        const balance = await Balance.findOne({ discordId: userId });

        if (!balance) {
            return res.status(404).json({ error: 'User not found' });
        }

        const oldTotal = balance.cash + balance.bank;
        balance.cash = 1000;
        balance.bank = 0;
        await balance.save();

        // Log transaction
        await Transaction.log({
            discordId: userId,
            type: 'admin_remove',
            amount: oldTotal - 1000,
            metadata: {
                reason: 'Balance reset',
                adminId: req.session.user.discordId
            },
            balanceBefore: oldTotal,
            balanceAfter: 1000
        });

        res.json({ success: true, message: 'Balance reset to $1000' });
    } catch (error) {
        console.error('Reset balance error:', error);
        res.status(500).json({ error: 'Failed to reset balance' });
    }
});

/**
 * GET /api/admin/servers
 * List all server configurations
 */
router.get('/servers', async (req, res) => {
    try {
        const configs = await ServerConfig.find().lean();

        res.json({
            count: configs.length,
            servers: configs.map(c => ({
                guildId: c.guildId,
                guildName: c.guildName,
                minBet: c.minBet,
                maxBet: c.maxBet,
                gamesPaused: c.gamesPaused,
                enabledGames: c.enabledGames
            }))
        });
    } catch (error) {
        console.error('List servers error:', error);
        res.status(500).json({ error: 'Failed to list servers' });
    }
});

/**
 * GET /api/admin/server/:serverId
 * Get server configuration
 */
router.get(
    '/server/:serverId',
    validateServerId,
    handleValidation,
    async (req, res) => {
        try {
            const { serverId } = req.params;
            const config = await ServerConfig.findOne({ guildId: serverId });

            if (!config) {
                return res.status(404).json({ error: 'Server not found' });
            }

            res.json(config.getPublicConfig());
        } catch (error) {
            console.error('Get server error:', error);
            res.status(500).json({ error: 'Failed to get server' });
        }
    }
);

/**
 * POST /api/admin/server/:serverId
 * Update server settings
 */
router.post(
    '/server/:serverId',
    validateServerId,
    validateBetSettings,
    handleValidation,
    async (req, res) => {
        try {
            const { serverId } = req.params;
            const { minBet, maxBet, gamesPaused } = req.body;

            const config = await ServerConfig.getOrCreate(serverId);

            if (minBet !== undefined) config.minBet = parseInt(minBet);
            if (maxBet !== undefined) config.maxBet = maxBet ? parseInt(maxBet) : null;
            if (gamesPaused !== undefined) config.gamesPaused = !!gamesPaused;

            await config.save();

            res.json({ success: true, config: config.getPublicConfig() });
        } catch (error) {
            console.error('Update server error:', error);
            res.status(500).json({ error: 'Failed to update server' });
        }
    }
);

/**
 * POST /api/admin/server/:serverId/game
 * Toggle game on/off for server
 */
router.post(
    '/server/:serverId/game',
    validateServerId,
    validateGameToggle,
    handleValidation,
    async (req, res) => {
        try {
            const { serverId } = req.params;
            const { game, enabled } = req.body;

            const config = await ServerConfig.getOrCreate(serverId);
            const games = await config.toggleGame(game, enabled);

            res.json({ success: true, enabledGames: games });
        } catch (error) {
            console.error('Toggle game error:', error);
            res.status(500).json({ error: 'Failed to toggle game' });
        }
    }
);

/**
 * GET /api/admin/audit
 * Get audit logs
 */
router.get(
    '/audit',
    validatePagination,
    handleValidation,
    async (req, res) => {
        try {
            const { limit = 50, skip = 0, type, userId } = req.query;

            const query = {};
            if (type) query.type = type;
            if (userId) query.discordId = userId;

            const logs = await Transaction.find(query)
                .sort({ createdAt: -1 })
                .skip(parseInt(skip))
                .limit(parseInt(limit))
                .lean();

            const total = await Transaction.countDocuments(query);

            res.json({
                total,
                count: logs.length,
                logs
            });
        } catch (error) {
            console.error('Get audit logs error:', error);
            res.status(500).json({ error: 'Failed to get audit logs' });
        }
    }
);

/**
 * GET /api/admin/stats
 * Get system-wide statistics
 */
router.get('/stats', async (req, res) => {
    try {
        const [
            totalUsers,
            totalBalance,
            recentTransactions
        ] = await Promise.all([
            Balance.countDocuments(),
            Balance.aggregate([
                {
                    $group: {
                        _id: null,
                        totalCash: { $sum: '$cash' },
                        totalBank: { $sum: '$bank' }
                    }
                }
            ]),
            Transaction.countDocuments({
                createdAt: { $gte: new Date(Date.now() - 24 * 60 * 60 * 1000) }
            })
        ]);

        const balanceStats = totalBalance[0] || { totalCash: 0, totalBank: 0 };

        res.json({
            totalUsers,
            totalCash: balanceStats.totalCash,
            totalBank: balanceStats.totalBank,
            totalMoney: balanceStats.totalCash + balanceStats.totalBank,
            transactionsLast24h: recentTransactions
        });
    } catch (error) {
        console.error('Get stats error:', error);
        res.status(500).json({ error: 'Failed to get stats' });
    }
});

module.exports = router;
