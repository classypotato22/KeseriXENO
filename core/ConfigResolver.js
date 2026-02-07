/**
 * Configuration Resolver Service
 * 
 * Central service for resolving guild configurations.
 * - In-memory caching with invalidation
 * - Real-time sync with MongoDB
 * - Channel override resolution
 * - Game config resolution
 * 
 * This is the SINGLE ENTRY POINT for accessing guild configurations.
 */

const GuildConfig = require('../models/GuildConfig');
const gameRegistry = require('./GameRegistry');
const EventEmitter = require('events');

// ─────────────────────────────────────────────────────────────────────────────
// CACHE CONFIGURATION
// ─────────────────────────────────────────────────────────────────────────────

const CACHE_TTL = 5 * 60 * 1000; // 5 minutes
const MAX_CACHE_SIZE = 1000; // Max guilds to cache

// ─────────────────────────────────────────────────────────────────────────────
// CONFIG RESOLVER CLASS
// ─────────────────────────────────────────────────────────────────────────────

class ConfigResolver extends EventEmitter {
    constructor() {
        super();
        
        // In-memory cache: guildId -> { config, expiresAt }
        this.cache = new Map();
        
        // Pending fetches to prevent duplicate requests
        this.pending = new Map();
        
        // Stats
        this.stats = {
            hits: 0,
            misses: 0,
            invalidations: 0
        };
    }
    
    // ═══════════════════════════════════════════════════════════════════════════
    // CORE CONFIG ACCESS
    // ═══════════════════════════════════════════════════════════════════════════
    
    /**
     * Get guild configuration (cached)
     * @param {string} guildId 
     * @param {object} guildInfo - Optional guild metadata for auto-creation
     * @returns {Promise<object>}
     */
    async getConfig(guildId, guildInfo = null) {
        // Check cache
        const cached = this.cache.get(guildId);
        if (cached && cached.expiresAt > Date.now()) {
            this.stats.hits++;
            return cached.config;
        }
        
        // Check for pending fetch
        if (this.pending.has(guildId)) {
            return this.pending.get(guildId);
        }
        
        // Fetch from database
        this.stats.misses++;
        const fetchPromise = this._fetchConfig(guildId, guildInfo);
        this.pending.set(guildId, fetchPromise);
        
        try {
            const config = await fetchPromise;
            return config;
        } finally {
            this.pending.delete(guildId);
        }
    }
    
    /**
     * Fetch config from database
     * @private
     */
    async _fetchConfig(guildId, guildInfo = null) {
        const config = await GuildConfig.getOrCreate(guildId, guildInfo || {});
        
        // Cache it
        this._cacheConfig(guildId, config);
        
        return config;
    }
    
    /**
     * Cache a config
     * @private
     */
    _cacheConfig(guildId, config) {
        // Enforce max cache size (LRU eviction)
        if (this.cache.size >= MAX_CACHE_SIZE) {
            const oldest = this.cache.keys().next().value;
            this.cache.delete(oldest);
        }
        
        this.cache.set(guildId, {
            config,
            expiresAt: Date.now() + CACHE_TTL
        });
    }
    
    /**
     * Invalidate cache for a guild
     * @param {string} guildId 
     */
    invalidate(guildId) {
        this.cache.delete(guildId);
        this.stats.invalidations++;
        this.emit('invalidate', guildId);
    }
    
    /**
     * Invalidate all caches
     */
    invalidateAll() {
        this.cache.clear();
        this.stats.invalidations++;
        this.emit('invalidateAll');
    }
    
    // ═══════════════════════════════════════════════════════════════════════════
    // BOT-LEVEL CHECKS
    // ═══════════════════════════════════════════════════════════════════════════
    
    /**
     * Check if bot is enabled for a guild
     * @param {string} guildId 
     * @returns {Promise<boolean>}
     */
    async isBotEnabled(guildId) {
        const config = await this.getConfig(guildId);
        return config.botEnabled !== false;
    }
    
    /**
     * Check if games are paused for a guild
     * @param {string} guildId 
     * @returns {Promise<boolean>}
     */
    async areGamesPaused(guildId) {
        const config = await this.getConfig(guildId);
        return config.gamesPaused === true;
    }
    
    /**
     * Get the command prefix for a guild
     * @param {string} guildId 
     * @returns {Promise<string>}
     */
    async getPrefix(guildId) {
        const config = await this.getConfig(guildId);
        return config.prefix || '!';
    }
    
    // ═══════════════════════════════════════════════════════════════════════════
    // GAME CONFIGURATION
    // ═══════════════════════════════════════════════════════════════════════════
    
    /**
     * Check if a game is enabled for a guild
     * @param {string} guildId 
     * @param {string} gameName 
     * @returns {Promise<boolean>}
     */
    async isGameEnabled(guildId, gameName) {
        const config = await this.getConfig(guildId);
        return config.isGameEnabled(gameName);
    }
    
    /**
     * Check if a game is enabled for a specific channel
     * @param {string} guildId 
     * @param {string} channelId 
     * @param {string} gameName 
     * @returns {Promise<boolean>}
     */
    async isGameEnabledInChannel(guildId, channelId, gameName) {
        const config = await this.getConfig(guildId);
        return config.isGameEnabledInChannel(gameName, channelId);
    }
    
    /**
     * Get effective game configuration for a channel
     * Merges: Registry defaults -> Guild config -> Channel override
     * @param {string} guildId 
     * @param {string} channelId 
     * @param {string} gameName 
     * @returns {Promise<object>}
     */
    async getGameConfig(guildId, channelId, gameName) {
        // Get registry defaults
        const registryDefaults = gameRegistry.getDefaults(gameName) || {};
        
        // Get guild config
        const guildConfig = await this.getConfig(guildId);
        const effectiveConfig = guildConfig.getEffectiveGameConfig(gameName, channelId);
        
        // Merge with registry defaults
        return {
            ...registryDefaults,
            ...effectiveConfig,
            customRules: {
                ...(registryDefaults.customRules || {}),
                ...(effectiveConfig.customRules || {})
            }
        };
    }
    
    /**
     * Get all game configurations for a guild
     * @param {string} guildId 
     * @returns {Promise<object>}
     */
    async getAllGameConfigs(guildId) {
        const config = await this.getConfig(guildId);
        const allGames = gameRegistry.getAllIds();
        const result = {};
        
        for (const gameId of allGames) {
            result[gameId] = config.getEffectiveGameConfig(gameId, null);
        }
        
        return result;
    }
    
    // ═══════════════════════════════════════════════════════════════════════════
    // CHANNEL CONFIGURATION
    // ═══════════════════════════════════════════════════════════════════════════
    
    /**
     * Check if a channel is blacklisted
     * @param {string} guildId 
     * @param {string} channelId 
     * @returns {Promise<boolean>}
     */
    async isChannelBlacklisted(guildId, channelId) {
        const config = await this.getConfig(guildId);
        
        // Check global blacklist
        if (config.blacklistedChannels.includes(channelId)) return true;
        
        // Check channel-specific config
        const channelConfig = config.channels.get(channelId);
        if (channelConfig?.blacklisted) return true;
        
        return false;
    }
    
    /**
     * Check if channel is casino-only
     * @param {string} guildId 
     * @param {string} channelId 
     * @returns {Promise<boolean>}
     */
    async isCasinoOnlyChannel(guildId, channelId) {
        const config = await this.getConfig(guildId);
        
        if (config.casinoOnlyChannels.includes(channelId)) return true;
        
        const channelConfig = config.channels.get(channelId);
        if (channelConfig?.casinoOnly) return true;
        
        return false;
    }
    
    /**
     * Get channel configuration
     * @param {string} guildId 
     * @param {string} channelId 
     * @returns {Promise<object|null>}
     */
    async getChannelConfig(guildId, channelId) {
        const config = await this.getConfig(guildId);
        return config.channels.get(channelId) || null;
    }
    
    // ═══════════════════════════════════════════════════════════════════════════
    // COMMAND CONFIGURATION
    // ═══════════════════════════════════════════════════════════════════════════
    
    /**
     * Check if a command is enabled
     * @param {string} guildId 
     * @param {string} commandName 
     * @param {string} channelId 
     * @returns {Promise<boolean>}
     */
    async isCommandEnabled(guildId, commandName, channelId = null) {
        const config = await this.getConfig(guildId);
        return config.isCommandEnabled(commandName, channelId);
    }
    
    /**
     * Get disabled commands for a guild
     * @param {string} guildId 
     * @returns {Promise<string[]>}
     */
    async getDisabledCommands(guildId) {
        const config = await this.getConfig(guildId);
        return config.disabledCommands;
    }
    
    // ═══════════════════════════════════════════════════════════════════════════
    // PERMISSION CHECKS
    // ═══════════════════════════════════════════════════════════════════════════
    
    /**
     * Check if user is banned from the bot
     * @param {string} guildId 
     * @param {string} userId 
     * @returns {Promise<object|null>}
     */
    async getUserBan(guildId, userId) {
        const config = await this.getConfig(guildId);
        return config.getUserBan(userId);
    }
    
    /**
     * Check if member is a bot manager
     * @param {string} guildId 
     * @param {object} member - Discord GuildMember
     * @returns {Promise<boolean>}
     */
    async isManager(guildId, member) {
        const config = await this.getConfig(guildId);
        return config.isManager(member);
    }
    
    /**
     * Check if member can manage economy
     * @param {string} guildId 
     * @param {object} member - Discord GuildMember
     * @returns {Promise<boolean>}
     */
    async canManageEconomy(guildId, member) {
        const config = await this.getConfig(guildId);
        return config.canManageEconomy(member);
    }
    
    /**
     * Get manager roles for a guild
     * @param {string} guildId 
     * @returns {Promise<string[]>}
     */
    async getManagerRoles(guildId) {
        const config = await this.getConfig(guildId);
        return config.managerRoles;
    }
    
    // ═══════════════════════════════════════════════════════════════════════════
    // BETTING LIMITS
    // ═══════════════════════════════════════════════════════════════════════════
    
    /**
     * Get effective bet limits for a game in a channel
     * @param {string} guildId 
     * @param {string} channelId 
     * @param {string} gameName 
     * @returns {Promise<{minBet: number, maxBet: number}>}
     */
    async getBetLimits(guildId, channelId, gameName) {
        const gameConfig = await this.getGameConfig(guildId, channelId, gameName);
        
        return {
            minBet: gameConfig.minBet ?? 10,
            maxBet: gameConfig.maxBet ?? 1000000
        };
    }
    
    /**
     * Validate a bet amount
     * @param {string} guildId 
     * @param {string} channelId 
     * @param {string} gameName 
     * @param {number} amount 
     * @returns {Promise<{valid: boolean, error: string|null, limits: object}>}
     */
    async validateBet(guildId, channelId, gameName, amount) {
        const limits = await this.getBetLimits(guildId, channelId, gameName);
        
        if (typeof amount !== 'number' || isNaN(amount)) {
            return { valid: false, error: 'Invalid bet amount', limits };
        }
        
        if (amount < limits.minBet) {
            return { 
                valid: false, 
                error: `Minimum bet is $${limits.minBet.toLocaleString()}`, 
                limits 
            };
        }
        
        if (amount > limits.maxBet) {
            return { 
                valid: false, 
                error: `Maximum bet is $${limits.maxBet.toLocaleString()}`, 
                limits 
            };
        }
        
        return { valid: true, error: null, limits };
    }
    
    // ═══════════════════════════════════════════════════════════════════════════
    // CONFIGURATION UPDATES
    // ═══════════════════════════════════════════════════════════════════════════
    
    /**
     * Update guild configuration
     * @param {string} guildId 
     * @param {object} updates 
     * @param {string} performedBy - User ID who made the change
     * @returns {Promise<object>}
     */
    async updateConfig(guildId, updates, performedBy = null) {
        const config = await this.getConfig(guildId);
        
        // Apply updates
        Object.assign(config, updates);
        
        // Add audit log
        if (performedBy) {
            await config.addAuditLog('CONFIG_UPDATE', performedBy, {
                fields: Object.keys(updates),
                newValue: updates
            });
        } else {
            await config.save();
        }
        
        // Invalidate cache
        this.invalidate(guildId);
        
        // Emit event for real-time sync
        this.emit('configUpdate', { guildId, updates, performedBy });
        
        return config;
    }
    
    /**
     * Update game configuration
     * @param {string} guildId 
     * @param {string} gameName 
     * @param {object} gameConfig 
     * @param {string} performedBy 
     * @returns {Promise<object>}
     */
    async updateGameConfig(guildId, gameName, gameConfig, performedBy = null) {
        // Validate config
        const validation = gameRegistry.validateConfig(gameName, gameConfig);
        if (!validation.valid) {
            throw new Error(`Invalid game config: ${validation.errors.join(', ')}`);
        }
        
        const config = await this.getConfig(guildId);
        const updatedConfig = await config.setGameConfig(gameName, gameConfig, performedBy);
        
        // Invalidate cache
        this.invalidate(guildId);
        
        // Emit event
        this.emit('gameConfigUpdate', { guildId, gameName, config: updatedConfig, performedBy });
        
        return updatedConfig;
    }
    
    /**
     * Update channel configuration
     * @param {string} guildId 
     * @param {string} channelId 
     * @param {object} channelConfig 
     * @param {string} performedBy 
     * @returns {Promise<object>}
     */
    async updateChannelConfig(guildId, channelId, channelConfig, performedBy = null) {
        const config = await this.getConfig(guildId);
        const updatedConfig = await config.setChannelConfig(channelId, channelConfig, performedBy);
        
        // Invalidate cache
        this.invalidate(guildId);
        
        // Emit event
        this.emit('channelConfigUpdate', { guildId, channelId, config: updatedConfig, performedBy });
        
        return updatedConfig;
    }
    
    /**
     * Toggle a game
     * @param {string} guildId 
     * @param {string} gameName 
     * @param {boolean} enabled 
     * @param {string} performedBy 
     * @returns {Promise<object>}
     */
    async toggleGame(guildId, gameName, enabled, performedBy = null) {
        return this.updateGameConfig(guildId, gameName, { enabled }, performedBy);
    }
    
    // ═══════════════════════════════════════════════════════════════════════════
    // UTILITY
    // ═══════════════════════════════════════════════════════════════════════════
    
    /**
     * Get cache stats
     * @returns {object}
     */
    getStats() {
        return {
            ...this.stats,
            cacheSize: this.cache.size,
            hitRate: this.stats.hits / (this.stats.hits + this.stats.misses) || 0
        };
    }
    
    /**
     * Warm up cache for a guild
     * @param {string} guildId 
     * @param {object} guildInfo 
     */
    async warmup(guildId, guildInfo = null) {
        await this.getConfig(guildId, guildInfo);
    }
    
    /**
     * Warm up cache for multiple guilds
     * @param {Array} guilds - Array of { id, name, icon, ownerId }
     */
    async warmupMany(guilds) {
        await Promise.all(
            guilds.map(g => this.warmup(g.id, { name: g.name, icon: g.icon, ownerId: g.ownerId }))
        );
    }
}

// ─────────────────────────────────────────────────────────────────────────────
// SINGLETON EXPORT
// ─────────────────────────────────────────────────────────────────────────────

const configResolver = new ConfigResolver();

module.exports = configResolver;
module.exports.ConfigResolver = ConfigResolver;
