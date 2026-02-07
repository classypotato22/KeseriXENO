/**
 * Cooldown Manager
 * 
 * Centralized cooldown management with:
 * - MongoDB persistence for cross-process support
 * - In-memory caching for performance
 * - Per-user game cooldowns
 * - Per-channel cooldowns
 * - Anti-spam protection
 * - Automatic cleanup
 */

const Cooldown = require('../models/Cooldown');
const configResolver = require('./ConfigResolver');

// ─────────────────────────────────────────────────────────────────────────────
// COOLDOWN TYPES
// ─────────────────────────────────────────────────────────────────────────────

const CooldownType = {
    USER_GAME: 'user_game',
    USER_COMMAND: 'user_command',
    CHANNEL_GAME: 'channel_game',
    CHANNEL_COMMAND: 'channel_command',
    GLOBAL: 'global'
};

// ─────────────────────────────────────────────────────────────────────────────
// COOLDOWN MANAGER CLASS
// ─────────────────────────────────────────────────────────────────────────────

class CooldownManager {
    constructor() {
        // In-memory cache for fast checks
        this.cache = new Map();
        this.CACHE_TTL = 60 * 1000; // 1 minute cache
        
        // Cleanup interval
        this.cleanupInterval = null;
    }
    
    /**
     * Initialize the cooldown manager
     * Starts automatic cleanup
     */
    init() {
        // Cleanup expired entries every 5 minutes
        this.cleanupInterval = setInterval(() => {
            this.cleanup();
        }, 5 * 60 * 1000);
    }
    
    /**
     * Shutdown cooldown manager
     */
    shutdown() {
        if (this.cleanupInterval) {
            clearInterval(this.cleanupInterval);
            this.cleanupInterval = null;
        }
    }
    
    /**
     * Generate cache key
     * @private
     */
    _getCacheKey(type, guildId, targetId, scope) {
        return `${type}:${guildId}:${targetId}:${scope}`;
    }
    
    /**
     * Check if target is on cooldown
     * @param {object} options
     * @param {string} options.guildId - Guild ID
     * @param {string} options.channelId - Channel ID
     * @param {string} options.userId - User ID
     * @param {string} options.scope - Game or command name
     * @param {string} options.type - 'game' or 'command'
     * @returns {Promise<{onCooldown: boolean, remaining: number, expiresAt: Date|null}>}
     */
    async checkCooldown(options) {
        const { guildId, channelId, userId, scope, type = 'game' } = options;
        
        const now = Date.now();
        
        // Check user cooldown
        const userType = type === 'game' ? CooldownType.USER_GAME : CooldownType.USER_COMMAND;
        const userCooldown = await this._checkSingle(userType, guildId, userId, scope);
        
        if (userCooldown.onCooldown) {
            return userCooldown;
        }
        
        // Check channel cooldown (if applicable)
        if (channelId) {
            const channelType = type === 'game' ? CooldownType.CHANNEL_GAME : CooldownType.CHANNEL_COMMAND;
            const channelCooldown = await this._checkSingle(channelType, guildId, channelId, scope);
            
            if (channelCooldown.onCooldown) {
                return channelCooldown;
            }
        }
        
        // Check global cooldown
        const guildConfig = await configResolver.getConfig(guildId);
        if (guildConfig.globalCooldown > 0) {
            const globalCooldown = await this._checkSingle(CooldownType.GLOBAL, guildId, userId, 'global');
            if (globalCooldown.onCooldown) {
                return globalCooldown;
            }
        }
        
        return { onCooldown: false, remaining: 0, expiresAt: null };
    }
    
    /**
     * Check a single cooldown
     * @private
     */
    async _checkSingle(type, guildId, targetId, scope) {
        const cacheKey = this._getCacheKey(type, guildId, targetId, scope);
        const now = Date.now();
        
        // Check cache first
        const cached = this.cache.get(cacheKey);
        if (cached) {
            if (cached.expiresAt > now) {
                const remaining = Math.ceil((cached.expiresAt - now) / 1000);
                return { onCooldown: true, remaining, expiresAt: new Date(cached.expiresAt) };
            } else {
                this.cache.delete(cacheKey);
            }
        }
        
        // Check MongoDB
        try {
            const result = await Cooldown.check(type, guildId, targetId, scope);
            
            if (result.onCooldown) {
                // Cache it
                this.cache.set(cacheKey, {
                    expiresAt: result.expiresAt.getTime()
                });
            }
            
            return result;
        } catch (error) {
            console.error('[CooldownManager] Check error:', error);
            return { onCooldown: false, remaining: 0, expiresAt: null };
        }
    }
    
    /**
     * Set a cooldown
     * @param {object} options
     * @param {string} options.guildId - Guild ID
     * @param {string} options.channelId - Channel ID (for channel cooldowns)
     * @param {string} options.userId - User ID
     * @param {string} options.scope - Game or command name
     * @param {string} options.type - 'game' or 'command'
     * @param {number} options.duration - Duration in seconds
     * @returns {Promise<void>}
     */
    async setCooldown(options) {
        const { guildId, channelId, userId, scope, type = 'game', duration } = options;
        
        if (duration <= 0) return;
        
        const now = Date.now();
        const expiresAt = now + duration * 1000;
        
        // Set user cooldown
        const userType = type === 'game' ? CooldownType.USER_GAME : CooldownType.USER_COMMAND;
        await this._setSingle(userType, guildId, userId, scope, duration);
        
        // Set global cooldown if configured
        const guildConfig = await configResolver.getConfig(guildId);
        if (guildConfig.globalCooldown > 0) {
            await this._setSingle(CooldownType.GLOBAL, guildId, userId, 'global', guildConfig.globalCooldown);
        }
    }
    
    /**
     * Set channel cooldown separately
     * @param {object} options 
     */
    async setChannelCooldown(options) {
        const { guildId, channelId, scope, type = 'game', duration } = options;
        
        if (duration <= 0) return;
        
        const channelType = type === 'game' ? CooldownType.CHANNEL_GAME : CooldownType.CHANNEL_COMMAND;
        await this._setSingle(channelType, guildId, channelId, scope, duration);
    }
    
    /**
     * Set a single cooldown
     * @private
     */
    async _setSingle(type, guildId, targetId, scope, duration) {
        const cacheKey = this._getCacheKey(type, guildId, targetId, scope);
        const expiresAt = Date.now() + duration * 1000;
        
        // Update cache
        this.cache.set(cacheKey, { expiresAt });
        
        // Update MongoDB
        try {
            await Cooldown.set(type, guildId, targetId, scope, duration);
        } catch (error) {
            console.error('[CooldownManager] Set error:', error);
        }
    }
    
    /**
     * Clear a specific cooldown
     * @param {object} options 
     */
    async clearCooldown(options) {
        const { guildId, channelId, userId, scope, type = 'game' } = options;
        
        // Clear user cooldown
        const userType = type === 'game' ? CooldownType.USER_GAME : CooldownType.USER_COMMAND;
        const userCacheKey = this._getCacheKey(userType, guildId, userId, scope);
        this.cache.delete(userCacheKey);
        
        try {
            await Cooldown.clear(userType, guildId, userId, scope);
        } catch (error) {
            console.error('[CooldownManager] Clear error:', error);
        }
        
        // Clear channel cooldown if specified
        if (channelId) {
            const channelType = type === 'game' ? CooldownType.CHANNEL_GAME : CooldownType.CHANNEL_COMMAND;
            const channelCacheKey = this._getCacheKey(channelType, guildId, channelId, scope);
            this.cache.delete(channelCacheKey);
            
            try {
                await Cooldown.clear(channelType, guildId, channelId, scope);
            } catch (error) {
                console.error('[CooldownManager] Clear channel cooldown error:', error);
            }
        }
    }
    
    /**
     * Clear all cooldowns for a user in a guild
     * @param {string} guildId 
     * @param {string} userId 
     */
    async clearUserCooldowns(guildId, userId) {
        // Clear from cache
        for (const key of this.cache.keys()) {
            if (key.includes(`:${guildId}:${userId}:`)) {
                this.cache.delete(key);
            }
        }
        
        // Clear from MongoDB
        try {
            await Cooldown.clearAllForTarget(guildId, userId);
        } catch (error) {
            console.error('[CooldownManager] Clear user cooldowns error:', error);
        }
    }
    
    /**
     * Clear all cooldowns in a guild
     * @param {string} guildId 
     */
    async clearGuildCooldowns(guildId) {
        // Clear from cache
        for (const key of this.cache.keys()) {
            if (key.includes(`:${guildId}:`)) {
                this.cache.delete(key);
            }
        }
        
        // Clear from MongoDB
        try {
            await Cooldown.clearAllInGuild(guildId);
        } catch (error) {
            console.error('[CooldownManager] Clear guild cooldowns error:', error);
        }
    }
    
    /**
     * Get all active cooldowns for a user
     * @param {string} guildId 
     * @param {string} userId 
     * @returns {Promise<Array>}
     */
    async getUserCooldowns(guildId, userId) {
        try {
            const cooldowns = await Cooldown.getUserCooldowns(guildId, userId);
            const now = Date.now();
            
            return cooldowns.map(cd => ({
                scope: cd.scope,
                type: cd.type,
                remaining: Math.max(0, Math.ceil((cd.expiresAt.getTime() - now) / 1000)),
                expiresAt: cd.expiresAt
            }));
        } catch (error) {
            console.error('[CooldownManager] Get user cooldowns error:', error);
            return [];
        }
    }
    
    /**
     * Cleanup expired entries from cache and MongoDB
     */
    async cleanup() {
        const now = Date.now();
        
        // Cleanup cache
        for (const [key, value] of this.cache) {
            if (value.expiresAt <= now) {
                this.cache.delete(key);
            }
        }
        
        // Cleanup MongoDB (TTL index handles this, but manual cleanup as backup)
        try {
            const deleted = await Cooldown.cleanup();
            if (deleted > 0) {
                console.log(`[CooldownManager] Cleaned up ${deleted} expired cooldowns`);
            }
        } catch (error) {
            console.error('[CooldownManager] Cleanup error:', error);
        }
    }
    
    /**
     * Get formatted cooldown message
     * @param {number} seconds 
     * @returns {string}
     */
    formatCooldown(seconds) {
        if (seconds < 60) {
            return `${seconds} second${seconds !== 1 ? 's' : ''}`;
        } else if (seconds < 3600) {
            const minutes = Math.floor(seconds / 60);
            const secs = seconds % 60;
            return `${minutes}m ${secs}s`;
        } else {
            const hours = Math.floor(seconds / 3600);
            const minutes = Math.floor((seconds % 3600) / 60);
            return `${hours}h ${minutes}m`;
        }
    }
    
    /**
     * Get cache stats
     * @returns {object}
     */
    getStats() {
        return {
            cacheSize: this.cache.size
        };
    }
}

// ─────────────────────────────────────────────────────────────────────────────
// SINGLETON EXPORT
// ─────────────────────────────────────────────────────────────────────────────

const cooldownManager = new CooldownManager();

module.exports = cooldownManager;
module.exports.CooldownManager = CooldownManager;
module.exports.CooldownType = CooldownType;
