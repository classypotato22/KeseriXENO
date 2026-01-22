/**
 * WebSocket Handler
 * 
 * Socket.IO server with:
 * - Session-based authentication
 * - Room management for user-specific updates
 * - Rate limiting
 * - Event handlers for live updates
 */

const { Server } = require('socket.io');
const { createSocketRateLimiter } = require('../middleware/rateLimiter');

let io = null;
const socketRateLimiter = createSocketRateLimiter(50, 10000);

// Track connected users
const connectedUsers = new Map(); // discordId -> Set of socket IDs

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

        // Event: Request balance refresh
        socket.on('balance:refresh', async () => {
            if (!socketRateLimiter.allow(socket.id)) {
                return socket.emit('error', { message: 'Rate limited' });
            }

            try {
                const Balance = require('../models/Balance');
                const balance = await Balance.findOne({ discordId: userId });

                if (balance) {
                    socket.emit('balance:update', {
                        cash: balance.cash,
                        bank: balance.bank,
                        total: balance.cash + balance.bank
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

module.exports = {
    init,
    emitBalanceUpdate,
    emitGameResult,
    emitLeaderboardUpdate,
    emitAnnouncement,
    getOnlineCount,
    isUserOnline,
    getIO
};
