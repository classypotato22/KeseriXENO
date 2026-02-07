/**
 * Game Session Manager
 * 
 * Manages active game sessions with:
 * - MongoDB persistence for cross-process support
 * - Automatic timeout handling
 * - Graceful cleanup and refunds
 * - Concurrency control
 * 
 * Replaces the in-memory gameManager for production use.
 */

const ActiveGame = require('../models/ActiveGame');
const configResolver = require('./ConfigResolver');
const gameRegistry = require('./GameRegistry');
const { EmbedBuilder } = require('discord.js');

// ─────────────────────────────────────────────────────────────────────────────
// GAME SESSION MANAGER CLASS
// ─────────────────────────────────────────────────────────────────────────────

class GameSessionManager {
    constructor() {
        // In-memory cache for fast lookups
        this.activeGames = new Map();
        
        // Cleanup interval
        this.cleanupInterval = null;
        
        // Discord client reference
        this.client = null;
        
        // Economy service reference
        this.economy = null;
    }
    
    /**
     * Initialize the game session manager
     * @param {object} client - Discord.js client
     * @param {object} economy - Economy service
     */
    init(client, economy) {
        this.client = client;
        this.economy = economy;
        
        // Start cleanup interval (every 30 seconds)
        this.cleanupInterval = setInterval(() => {
            this.processExpiredGames();
        }, 30 * 1000);
        
        console.log('[GameSessionManager] Initialized');
    }
    
    /**
     * Shutdown the game session manager
     */
    async shutdown() {
        if (this.cleanupInterval) {
            clearInterval(this.cleanupInterval);
            this.cleanupInterval = null;
        }
        
        // Process any remaining games
        await this.processExpiredGames();
        
        console.log('[GameSessionManager] Shutdown complete');
    }
    
    /**
     * Check if user can start a new game
     * @param {string} userId 
     * @returns {Promise<{canStart: boolean, blocking: object|null}>}
     */
    async canStartGame(userId) {
        // Check in-memory cache first
        if (this.activeGames.has(userId)) {
            const cached = this.activeGames.get(userId);
            if (cached.expiresAt > Date.now()) {
                return {
                    canStart: false,
                    blocking: {
                        gameType: cached.gameType,
                        channelId: cached.channelId,
                        startedAt: new Date(cached.startedAt)
                    }
                };
            } else {
                // Expired, remove from cache
                this.activeGames.delete(userId);
            }
        }
        
        // Check MongoDB
        return ActiveGame.canStartGame(userId);
    }
    
    /**
     * Get active game for user
     * @param {string} userId 
     * @returns {Promise<object|null>}
     */
    async getActiveGame(userId) {
        // Check cache
        const cached = this.activeGames.get(userId);
        if (cached && cached.expiresAt > Date.now()) {
            return cached;
        }
        
        // Check MongoDB
        return ActiveGame.getActiveGame(userId);
    }
    
    /**
     * Get the game type blocking a user
     * @param {string} userId 
     * @returns {Promise<string|null>}
     */
    async getBlockingGame(userId) {
        const { canStart, blocking } = await this.canStartGame(userId);
        return blocking?.gameType || null;
    }
    
    /**
     * Get user-friendly blocked message
     * @param {string} userId 
     * @returns {Promise<string|null>}
     */
    async getBlockedMessage(userId) {
        const { canStart, blocking } = await this.canStartGame(userId);
        
        if (canStart) return null;
        
        const gameInfo = gameRegistry.get(blocking.gameType);
        const gameName = gameInfo?.name || blocking.gameType;
        
        return `❌ You already have an active **${gameName}** game! Finish it first.`;
    }
    
    /**
     * Start a new game session
     * @param {object} options
     * @param {string} options.userId - User ID
     * @param {string} options.guildId - Guild ID
     * @param {string} options.channelId - Channel ID
     * @param {string} options.gameType - Game type
     * @param {number} options.betAmount - Bet amount
     * @param {object} options.gameData - Game-specific data
     * @param {string} options.messageId - Game message ID
     * @returns {Promise<object>}
     */
    async startGame(options) {
        const {
            userId,
            guildId,
            channelId,
            gameType,
            betAmount = 0,
            gameData = {},
            messageId = null
        } = options;
        
        // Check if user can start
        const { canStart, blocking } = await this.canStartGame(userId);
        if (!canStart) {
            throw new Error(`User already has an active ${blocking.gameType} game`);
        }
        
        // Get timeout from game config
        const gameConfig = await configResolver.getGameConfig(guildId, channelId, gameType);
        const timeoutSeconds = gameConfig.gameTimeout || 300;
        
        // Create session in MongoDB
        const session = await ActiveGame.startGame({
            guildId,
            channelId,
            userId,
            gameType,
            betAmount,
            gameData,
            messageId,
            timeoutSeconds
        });
        
        // Cache it
        this.activeGames.set(userId, {
            sessionId: session.sessionId,
            gameType,
            channelId,
            betAmount,
            startedAt: session.startedAt.getTime(),
            expiresAt: session.expiresAt.getTime(),
            gameData
        });
        
        console.log(`[GameSessionManager] Started ${gameType} for user ${userId}`);
        
        return session;
    }
    
    /**
     * Register a game (backward compatibility)
     * @param {string} userId 
     * @param {object} gameInfo 
     * @returns {Promise<boolean>}
     */
    async registerGame(userId, gameInfo) {
        try {
            const session = await this.startGame({
                userId,
                guildId: gameInfo.guildId,
                channelId: gameInfo.channelId,
                gameType: gameInfo.game,
                betAmount: gameInfo.betAmount || 0,
                gameData: gameInfo.gameData || {},
                messageId: gameInfo.messageId
            });
            
            return true;
        } catch (error) {
            console.error('[GameSessionManager] Register game error:', error);
            return false;
        }
    }
    
    /**
     * Update game state
     * @param {string} userId 
     * @param {string} newState 
     * @param {object} updates 
     * @returns {Promise<object|null>}
     */
    async updateGameState(userId, newState, updates = {}) {
        const cached = this.activeGames.get(userId);
        if (!cached) {
            console.warn(`[GameSessionManager] No active game for user ${userId}`);
            return null;
        }
        
        // Update MongoDB
        const game = await ActiveGame.updateState(cached.sessionId, newState, updates);
        
        // Update cache
        if (updates.gameData) {
            cached.gameData = { ...cached.gameData, ...updates.gameData };
        }
        
        return game;
    }
    
    /**
     * End a game with result
     * @param {string} userId 
     * @param {object} result 
     * @returns {Promise<object|null>}
     */
    async endGame(userId, result = {}) {
        const cached = this.activeGames.get(userId);
        
        // Remove from cache
        this.activeGames.delete(userId);
        
        if (!cached) {
            // Try to find in MongoDB
            const activeGame = await ActiveGame.getActiveGame(userId);
            if (activeGame) {
                return ActiveGame.endGame(activeGame.sessionId, result);
            }
            return null;
        }
        
        // End in MongoDB
        const game = await ActiveGame.endGame(cached.sessionId, result);
        
        console.log(`[GameSessionManager] Ended ${cached.gameType} for user ${userId}: ${result.outcome || 'unknown'}`);
        
        return game;
    }
    
    /**
     * Cancel a game
     * @param {string} userId 
     * @param {string} reason 
     * @returns {Promise<object|null>}
     */
    async cancelGame(userId, reason = 'Cancelled') {
        const cached = this.activeGames.get(userId);
        
        // Remove from cache
        this.activeGames.delete(userId);
        
        if (!cached) {
            const activeGame = await ActiveGame.getActiveGame(userId);
            if (activeGame) {
                return ActiveGame.cancelGame(activeGame.sessionId, reason);
            }
            return null;
        }
        
        const game = await ActiveGame.cancelGame(cached.sessionId, reason);
        
        console.log(`[GameSessionManager] Cancelled ${cached.gameType} for user ${userId}: ${reason}`);
        
        return game;
    }
    
    /**
     * Force end a game (admin action)
     * @param {string} userId 
     * @returns {Promise<object|null>}
     */
    async forceEnd(userId) {
        return this.cancelGame(userId, 'Force ended by system');
    }
    
    /**
     * Process expired games and issue refunds
     */
    async processExpiredGames() {
        try {
            const { processed, refunds } = await ActiveGame.processExpiredGames();
            
            if (processed > 0) {
                console.log(`[GameSessionManager] Processed ${processed} expired games, ${refunds.length} refunds`);
            }
            
            // Issue refunds
            for (const refund of refunds) {
                await this._issueRefund(refund);
            }
            
            // Cleanup cache
            const now = Date.now();
            for (const [userId, cached] of this.activeGames) {
                if (cached.expiresAt <= now) {
                    this.activeGames.delete(userId);
                }
            }
            
        } catch (error) {
            console.error('[GameSessionManager] Process expired games error:', error);
        }
    }
    
    /**
     * Issue a refund for an expired game
     * @private
     */
    async _issueRefund(refund) {
        if (!this.economy || refund.amount <= 0) return;
        
        try {
            await this.economy.addCash(refund.userId, refund.amount, 'game_timeout_refund');
            console.log(`[GameSessionManager] Refunded $${refund.amount} to user ${refund.userId}`);
            
            // Notify user if possible
            if (this.client) {
                await this._notifyRefund(refund);
            }
        } catch (error) {
            console.error('[GameSessionManager] Refund error:', error);
        }
    }
    
    /**
     * Notify user of refund via DM
     * @private
     */
    async _notifyRefund(refund) {
        try {
            const user = await this.client.users.fetch(refund.userId);
            if (!user) return;
            
            const gameInfo = gameRegistry.get(refund.gameType);
            const gameName = gameInfo?.name || refund.gameType;
            
            const embed = new EmbedBuilder()
                .setTitle('💰 Game Timeout Refund')
                .setDescription(`Your **${gameName}** game timed out and your bet has been refunded.`)
                .addFields({
                    name: 'Refunded Amount',
                    value: `$${refund.amount.toLocaleString()}`,
                    inline: true
                })
                .setColor('Green')
                .setTimestamp();
            
            await user.send({ embeds: [embed] }).catch(() => {});
            
        } catch (error) {
            // Silently fail - user may have DMs disabled
        }
    }
    
    /**
     * Get active game stats for a guild
     * @param {string} guildId 
     * @returns {Promise<object>}
     */
    async getGuildStats(guildId) {
        return ActiveGame.getGuildStats(guildId);
    }
    
    /**
     * Get manager stats
     * @returns {object}
     */
    getStats() {
        return {
            cachedGames: this.activeGames.size
        };
    }
}

// ─────────────────────────────────────────────────────────────────────────────
// SINGLETON EXPORT
// ─────────────────────────────────────────────────────────────────────────────

const gameSessionManager = new GameSessionManager();

module.exports = gameSessionManager;
module.exports.GameSessionManager = GameSessionManager;
