/**
 * WebSocket Handler
 * 
 * Socket.IO server with:
 * - Session-based authentication
 * - Room management for user-specific updates
 * - Rate limiting
 * - Event handlers for live updates
 * - User sync events for cache propagation
 */

const { Server } = require('socket.io');
const { createSocketRateLimiter } = require('../middleware/rateLimiter');

let io = null;
const socketRateLimiter = createSocketRateLimiter(50, 10000);

// Track connected users
const connectedUsers = new Map(); // discordId -> Set of socket IDs

// User cache for website (short-lived, hydrated from events)
const websiteUserCache = new Map();

/**
 * Initialize Socket.IO server
 * @param {http.Server} httpServer 
 * @param {Object} sessionMiddleware 
 * @returns {Server}
 */
function init(httpServer, sessionMiddleware) {
    io = new Server(httpServer, {
        cors: {
            origin: process.env.NODE_ENV === 'production'
                ? false
                : ['http://localhost:5173', 'http://localhost:3000'],
            credentials: true
        },
        pingTimeout: 60000,
        pingInterval: 25000
    });

    // Convert express session middleware for socket.io
    io.use((socket, next) => {
        sessionMiddleware(socket.request, {}, next);
    });

    // Authentication middleware
    io.use((socket, next) => {
        const session = socket.request.session;

        if (!session?.user) {
            return next(new Error('Authentication required'));
        }

        socket.user = session.user;
        next();
    });

    // Connection handler
    io.on('connection', (socket) => {
        const userId = socket.user.discordId;
        console.log(`[WS] User ${userId} connected (${socket.id})`);

        // Track connection
        if (!connectedUsers.has(userId)) {
            connectedUsers.set(userId, new Set());
        }
        connectedUsers.get(userId).add(socket.id);

        // Join user-specific room
        socket.join(`user:${userId}`);
        
        // Auto-subscribe to user updates for live cache sync
        socket.join('users');

        // Event: Subscribe to leaderboard updates
        socket.on('leaderboard:subscribe', () => {
            if (!socketRateLimiter.allow(socket.id)) {
                return socket.emit('error', { message: 'Rate limited' });
            }
            socket.join('leaderboard');
        });

        // Event: Unsubscribe from leaderboard
        socket.on('leaderboard:unsubscribe', () => {
            socket.leave('leaderboard');
        });

        // Event: Request user resolution
        socket.on('users:resolve', async (discordIds) => {
            if (!socketRateLimiter.allow(socket.id)) {
                return socket.emit('error', { message: 'Rate limited' });
            }

            if (!Array.isArray(discordIds) || discordIds.length === 0) {
                return socket.emit('users:resolved', { users: [] });
            }

            // Limit to prevent abuse
            const ids = discordIds.slice(0, 100);
            
            try {
                const userResolver = require('../../services/UserResolver');
                const resolved = await userResolver.resolveUsers(ids);
                
                socket.emit('users:resolved', {
                    users: Array.from(resolved.values()),
                    timestamp: Date.now()
                });
            } catch (error) {
                console.error('[WS] User resolution error:', error);
                socket.emit('error', { message: 'User resolution failed' });
            }
        });

        // Event: Request single user
        socket.on('user:get', async (discordId) => {
            if (!socketRateLimiter.allow(socket.id)) {
                return socket.emit('error', { message: 'Rate limited' });
            }

            try {
                const userResolver = require('../../services/UserResolver');
                const user = await userResolver.resolveUser(discordId);
                socket.emit('user:data', user);
            } catch (error) {
                console.error('[WS] User get error:', error);
            }
        });

        // Event: Request balance refresh (GUILD-SCOPED)
        socket.on('balance:refresh', async (data) => {
            if (!socketRateLimiter.allow(socket.id)) {
                return socket.emit('error', { message: 'Rate limited' });
            }

            try {
                const guildId = data?.guildId;
                if (!guildId) {
                    return socket.emit('error', { message: 'guildId is required' });
                }

                const Balance = require('../models/Balance');
                const balance = await Balance.findOne({ guildId, discordId: userId });

                if (balance) {
                    const stats = balance.getStats();
                    socket.emit('balance:update', {
                        guildId,
                        cash: balance.cash,
                        bank: balance.bank,
                        total: balance.cash + balance.bank,
                        wins: stats.wins,
                        losses: stats.losses,
                        totalGames: stats.totalGames,
                        winRate: stats.winRate,
                        totalWagered: stats.totalWagered,
                        totalWon: stats.totalWon,
                        netProfit: stats.netProfit,
                        timestamp: Date.now()
                    });
                } else {
                    socket.emit('balance:update', {
                        guildId,
                        cash: 0,
                        bank: 0,
                        total: 0,
                        wins: {},
                        losses: {},
                        totalGames: 0,
                        winRate: '0',
                        totalWagered: 0,
                        totalWon: 0,
                        netProfit: 0,
                        timestamp: Date.now()
                    });
                }
            } catch (error) {
                console.error('[WS] Balance refresh error:', error);
            }
        });

        // Event: Ping (keep-alive)
        socket.on('ping', () => {
            socket.emit('pong', { timestamp: Date.now() });
        });

        // Disconnect handler
        socket.on('disconnect', (reason) => {
            console.log(`[WS] User ${userId} disconnected (${reason})`);

            // Remove from tracking
            const userSockets = connectedUsers.get(userId);
            if (userSockets) {
                userSockets.delete(socket.id);
                if (userSockets.size === 0) {
                    connectedUsers.delete(userId);
                }
            }

            socketRateLimiter.remove(socket.id);
        });
    });

    // Periodic cleanup
    setInterval(() => {
        socketRateLimiter.cleanup();
    }, 60000);

    console.log('🔌 WebSocket server initialized');
    return io;
}

/**
 * Emit balance update to specific user
 * @param {string} userId - Discord user ID
 * @param {Object} balance - Balance data
 */
function emitBalanceUpdate(userId, balance) {
    if (!io) return;

    io.to(`user:${userId}`).emit('balance:update', {
        cash: balance.cash,
        bank: balance.bank,
        total: balance.cash + balance.bank,
        timestamp: Date.now()
    });
}

/**
 * Emit game result to specific user
 * @param {string} userId - Discord user ID
 * @param {Object} result - Game result data
 */
function emitGameResult(userId, result) {
    if (!io) return;

    io.to(`user:${userId}`).emit('game:result', {
        game: result.game,
        won: result.won,
        amount: result.amount,
        newBalance: result.newBalance,
        timestamp: Date.now()
    });
}

/**
 * Emit leaderboard update to all subscribers
 * @param {Array} leaderboard - Updated leaderboard
 */
function emitLeaderboardUpdate(leaderboard) {
    if (!io) return;

    io.to('leaderboard').emit('leaderboard:update', {
        leaderboard,
        timestamp: Date.now()
    });
}

/**
 * Emit global announcement
 * @param {Object} message - Announcement data
 */
function emitAnnouncement(message) {
    if (!io) return;

    io.emit('announcement', {
        ...message,
        timestamp: Date.now()
    });
}

/**
 * Get online user count
 * @returns {number}
 */
function getOnlineCount() {
    return connectedUsers.size;
}

/**
 * Check if user is online
 * @param {string} userId - Discord user ID
 * @returns {boolean}
 */
function isUserOnline(userId) {
    return connectedUsers.has(userId);
}

/**
 * Get Socket.IO instance
 * @returns {Server}
 */
function getIO() {
    return io;
}

// ============================================================================
// USER SYNC EVENTS (Bot → Website)
// ============================================================================

/**
 * Emit user update to all connected clients
 * Called when bot upserts a user
 * @param {Object} userData - User data from UserResolver
 */
function emitUserUpdate(userData) {
    if (!io || !userData) return;

    // Update website cache
    websiteUserCache.set(userData.discordId, {
        ...userData,
        cachedAt: Date.now()
    });

    // Broadcast to all clients subscribed to user updates
    io.to('users').emit('user:update', {
        discordId: userData.discordId,
        username: userData.username,
        displayName: userData.displayName || userData.username,
        avatar: userData.avatar,
        avatarUrl: getAvatarUrl(userData),
        updatedAt: userData.updatedAt || Date.now()
    });
}

/**
 * Emit bulk user updates
 * @param {Array} users - Array of user data
 */
function emitBulkUserUpdate(users) {
    if (!io || !users || users.length === 0) return;

    // Update website cache
    for (const user of users) {
        websiteUserCache.set(user.discordId, {
            ...user,
            cachedAt: Date.now()
        });
    }

    // Broadcast to all clients
    io.to('users').emit('users:bulk-update', {
        users: users.map(u => ({
            discordId: u.discordId,
            username: u.username,
            displayName: u.displayName || u.username,
            avatar: u.avatar,
            avatarUrl: getAvatarUrl(u)
        })),
        timestamp: Date.now()
    });
}

/**
 * Get user from website cache
 * @param {string} discordId 
 * @returns {Object|null}
 */
function getCachedUser(discordId) {
    const cached = websiteUserCache.get(discordId);
    if (!cached) return null;

    // Cache valid for 10 minutes
    if (Date.now() - cached.cachedAt > 10 * 60 * 1000) {
        websiteUserCache.delete(discordId);
        return null;
    }

    return cached;
}

/**
 * Get multiple users from website cache
 * @param {string[]} discordIds 
 * @returns {Map<string, Object>}
 */
function getCachedUsers(discordIds) {
    const result = new Map();
    const now = Date.now();
    const TTL = 10 * 60 * 1000;

    for (const id of discordIds) {
        const cached = websiteUserCache.get(id);
        if (cached && (now - cached.cachedAt < TTL)) {
            result.set(id, cached);
        }
    }

    return result;
}

/**
 * Hydrate website cache from database
 * Called on dashboard load
 * @param {Array} users - Users from database
 */
function hydrateUserCache(users) {
    const now = Date.now();
    for (const user of users) {
        websiteUserCache.set(user.discordId, {
            ...user,
            cachedAt: now
        });
    }
}

/**
 * Get avatar URL for user
 * @param {Object} user 
 * @returns {string}
 */
function getAvatarUrl(user) {
    if (!user || !user.avatar) {
        const index = Number(BigInt(user?.discordId || '0') % 5n);
        return `https://cdn.discordapp.com/embed/avatars/${index}.png`;
    }
    const ext = user.avatar.startsWith('a_') ? 'gif' : 'png';
    return `https://cdn.discordapp.com/avatars/${user.discordId}/${user.avatar}.${ext}?size=128`;
}

/**
 * Get website cache stats
 * @returns {Object}
 */
function getUserCacheStats() {
    return {
        size: websiteUserCache.size,
        entries: Array.from(websiteUserCache.keys())
    };
}

/**
 * Clear website user cache
 */
function clearUserCache() {
    websiteUserCache.clear();
}

module.exports = {
    init,
    emitBalanceUpdate,
    emitGameResult,
    emitLeaderboardUpdate,
    emitAnnouncement,
    getOnlineCount,
    isUserOnline,
    getIO,
    // User sync exports
    emitUserUpdate,
    emitBulkUserUpdate,
    getCachedUser,
    getCachedUsers,
    hydrateUserCache,
    getUserCacheStats,
    clearUserCache
};
