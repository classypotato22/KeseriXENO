/**
 * Active Game Session Model
 * 
 * Tracks all active game sessions for:
 * - Cross-process game state
 * - Auto-cleanup on timeout
 * - Refund on graceful shutdown
 * - Concurrency control
 */

const mongoose = require('mongoose');

const activeGameSchema = new mongoose.Schema({
    // Unique session identifier
    sessionId: {
        type: String,
        required: true,
        unique: true,
        index: true
    },
    
    // Guild this game is in
    guildId: {
        type: String,
        required: true,
        index: true
    },
    
    // Channel the game is in
    channelId: {
        type: String,
        required: true,
        index: true
    },
    
    // User playing
    userId: {
        type: String,
        required: true,
        index: true
    },
    
    // Game type
    gameType: {
        type: String,
        required: true,
        index: true
    },
    
    // Game state
    state: {
        type: String,
        enum: ['pending', 'active', 'waiting_input', 'processing', 'completed', 'cancelled', 'timed_out'],
        default: 'pending',
        index: true
    },
    
    // Bet amount for refunds
    betAmount: {
        type: Number,
        default: 0,
        min: 0
    },
    
    // Game-specific data
    gameData: {
        type: mongoose.Schema.Types.Mixed,
        default: {}
    },
    
    // Message ID for the game embed
    messageId: {
        type: String
    },
    
    // When the game started
    startedAt: {
        type: Date,
        default: Date.now,
        index: true
    },
    
    // When the game should timeout
    expiresAt: {
        type: Date,
        required: true,
        index: true
    },
    
    // Last activity
    lastActivity: {
        type: Date,
        default: Date.now
    },
    
    // Result (set when game ends)
    result: {
        outcome: { type: String, enum: ['win', 'lose', 'tie', 'cancelled', 'refunded', null] },
        payout: { type: Number, default: 0 },
        details: { type: mongoose.Schema.Types.Mixed }
    },
    
    // For multi-player games
    participants: [{
        userId: { type: String, required: true },
        betAmount: { type: Number, default: 0 },
        state: { type: String, default: 'active' }
    }]
}, {
    timestamps: true,
    collection: 'activegames'
});

// TTL index - auto-delete completed games after 1 hour
activeGameSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 3600 });

// Compound indexes
activeGameSchema.index({ guildId: 1, userId: 1 });
activeGameSchema.index({ state: 1, expiresAt: 1 });
activeGameSchema.index({ userId: 1, state: 1 });

// ─────────────────────────────────────────────────────────────────────────────
// STATIC METHODS
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Generate a unique session ID
 */
activeGameSchema.statics.generateSessionId = function() {
    return `game_${Date.now()}_${Math.random().toString(36).substring(2, 15)}`;
};

/**
 * Check if user has an active game
 * @param {string} userId 
 * @returns {Promise<object|null>}
 */
activeGameSchema.statics.getActiveGame = async function(userId) {
    const now = new Date();
    
    const game = await this.findOne({
        userId,
        state: { $in: ['pending', 'active', 'waiting_input', 'processing'] },
        expiresAt: { $gt: now }
    });
    
    return game;
};

/**
 * Check if user can start a new game
 * @param {string} userId 
 * @returns {Promise<{canStart: boolean, blocking: object|null}>}
 */
activeGameSchema.statics.canStartGame = async function(userId) {
    const activeGame = await this.getActiveGame(userId);
    
    if (activeGame) {
        return {
            canStart: false,
            blocking: {
                gameType: activeGame.gameType,
                channelId: activeGame.channelId,
                startedAt: activeGame.startedAt,
                expiresAt: activeGame.expiresAt
            }
        };
    }
    
    return { canStart: true, blocking: null };
};

/**
 * Start a new game session
 * @param {object} data 
 * @returns {Promise<object>}
 */
activeGameSchema.statics.startGame = async function(data) {
    const {
        guildId,
        channelId,
        userId,
        gameType,
        betAmount = 0,
        gameData = {},
        messageId = null,
        timeoutSeconds = 300 // 5 minutes default
    } = data;
    
    // Check if user already has an active game
    const { canStart, blocking } = await this.canStartGame(userId);
    if (!canStart) {
        throw new Error(`User already has an active ${blocking.gameType} game`);
    }
    
    const sessionId = this.generateSessionId();
    const expiresAt = new Date(Date.now() + timeoutSeconds * 1000);
    
    const session = await this.create({
        sessionId,
        guildId,
        channelId,
        userId,
        gameType,
        state: 'active',
        betAmount,
        gameData,
        messageId,
        expiresAt,
        startedAt: new Date(),
        lastActivity: new Date()
    });
    
    return session;
};

/**
 * Update game state
 * @param {string} sessionId 
 * @param {string} newState 
 * @param {object} updates 
 */
activeGameSchema.statics.updateState = async function(sessionId, newState, updates = {}) {
    const game = await this.findOneAndUpdate(
        { sessionId },
        {
            $set: {
                state: newState,
                lastActivity: new Date(),
                ...updates
            }
        },
        { new: true }
    );
    
    return game;
};

/**
 * End a game with result
 * @param {string} sessionId 
 * @param {object} result 
 */
activeGameSchema.statics.endGame = async function(sessionId, result = {}) {
    const game = await this.findOneAndUpdate(
        { sessionId },
        {
            $set: {
                state: 'completed',
                result: {
                    outcome: result.outcome || null,
                    payout: result.payout || 0,
                    details: result.details || {}
                },
                lastActivity: new Date()
            }
        },
        { new: true }
    );
    
    return game;
};

/**
 * Cancel a game (e.g., user requested, error)
 * @param {string} sessionId 
 * @param {string} reason 
 */
activeGameSchema.statics.cancelGame = async function(sessionId, reason = 'User cancelled') {
    const game = await this.findOneAndUpdate(
        { sessionId },
        {
            $set: {
                state: 'cancelled',
                result: {
                    outcome: 'cancelled',
                    details: { reason }
                },
                lastActivity: new Date()
            }
        },
        { new: true }
    );
    
    return game;
};

/**
 * End game by user ID (for cleanup)
 * @param {string} userId 
 */
activeGameSchema.statics.endGameByUser = async function(userId) {
    const game = await this.findOneAndUpdate(
        { 
            userId, 
            state: { $in: ['pending', 'active', 'waiting_input', 'processing'] }
        },
        {
            $set: {
                state: 'cancelled',
                result: { outcome: 'cancelled', details: { reason: 'Force ended' } }
            }
        },
        { new: true }
    );
    
    return game;
};

/**
 * Get expired games for cleanup
 * @returns {Promise<Array>}
 */
activeGameSchema.statics.getExpiredGames = async function() {
    const now = new Date();
    
    return this.find({
        state: { $in: ['pending', 'active', 'waiting_input', 'processing'] },
        expiresAt: { $lt: now }
    });
};

/**
 * Process expired games (timeout and mark for refund)
 * @returns {Promise<{processed: number, refunds: Array}>}
 */
activeGameSchema.statics.processExpiredGames = async function() {
    const expired = await this.getExpiredGames();
    const refunds = [];
    
    for (const game of expired) {
        await this.updateState(game.sessionId, 'timed_out', {
            result: {
                outcome: 'refunded',
                payout: game.betAmount,
                details: { reason: 'Game timed out' }
            }
        });
        
        if (game.betAmount > 0) {
            refunds.push({
                userId: game.userId,
                amount: game.betAmount,
                gameType: game.gameType,
                sessionId: game.sessionId
            });
        }
    }
    
    return {
        processed: expired.length,
        refunds
    };
};

/**
 * Get active game stats for a guild
 * @param {string} guildId 
 */
activeGameSchema.statics.getGuildStats = async function(guildId) {
    const stats = await this.aggregate([
        { $match: { guildId, state: { $in: ['active', 'waiting_input'] } } },
        {
            $group: {
                _id: '$gameType',
                count: { $sum: 1 },
                totalBets: { $sum: '$betAmount' }
            }
        }
    ]);
    
    return stats;
};

const ActiveGame = mongoose.models.ActiveGame || mongoose.model('ActiveGame', activeGameSchema);

module.exports = ActiveGame;
