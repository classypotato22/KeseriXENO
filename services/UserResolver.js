/**
 * UserResolver Service (Production-Grade)
 * 
 * SINGLE SOURCE OF TRUTH for user data resolution.
 * 
 * Architecture:
 * - Bot is the only component that fetches from Discord API
 * - MongoDB is the persistent store
 * - In-memory LRU cache for performance
 * - WebSocket events for real-time sync
 * 
 * Resolution Order:
 * 1. In-memory cache (fastest)
 * 2. MongoDB (persistent)
 * 3. Request sync from bot (last resort)
 * 
 * CRITICAL: Website must NEVER show "Unknown" for any user.
 */

const mongoose = require('mongoose');
const EventEmitter = require('events');

// ============================================================================
// CONFIGURATION
// ============================================================================

const CONFIG = {
    CACHE_TTL: 10 * 60 * 1000,        // 10 minutes
    CACHE_MAX_SIZE: 10000,             // Max users in memory
    STALE_THRESHOLD: 24 * 60 * 60 * 1000, // 24 hours - consider data stale
    CLEANUP_INTERVAL: 5 * 60 * 1000,   // Clean expired entries every 5 mins
    BATCH_SIZE: 100                     // Bulk operations batch size
};

// ============================================================================
// LRU CACHE IMPLEMENTATION
// ============================================================================

class LRUCache {
    constructor(maxSize = CONFIG.CACHE_MAX_SIZE) {
        this.maxSize = maxSize;
        this.cache = new Map();
    }

    get(key) {
        if (!this.cache.has(key)) return null;
        
        const entry = this.cache.get(key);
        
        // Check TTL
        if (entry.expiresAt < Date.now()) {
            this.cache.delete(key);
            return null;
        }
        
        // Move to end (most recently used)
        this.cache.delete(key);
        this.cache.set(key, entry);
        
        return entry.data;
    }

    set(key, data, ttl = CONFIG.CACHE_TTL) {
        // Remove if exists (to update position)
        if (this.cache.has(key)) {
            this.cache.delete(key);
        }
        
        // Evict oldest if at capacity
        if (this.cache.size >= this.maxSize) {
            const oldestKey = this.cache.keys().next().value;
            this.cache.delete(oldestKey);
        }
        
        this.cache.set(key, {
            data,
            expiresAt: Date.now() + ttl,
            cachedAt: Date.now()
        });
    }

    delete(key) {
        this.cache.delete(key);
    }

    has(key) {
        const data = this.get(key);
        return data !== null;
    }

    clear() {
        this.cache.clear();
    }

    cleanup() {
        const now = Date.now();
        let cleaned = 0;
        
        for (const [key, entry] of this.cache) {
            if (entry.expiresAt < now) {
                this.cache.delete(key);
                cleaned++;
            }
        }
        
        return cleaned;
    }

    getStats() {
        const now = Date.now();
        let valid = 0;
        let expired = 0;
        
        for (const entry of this.cache.values()) {
            if (entry.expiresAt > now) {
                valid++;
            } else {
                expired++;
            }
        }
        
        return {
            size: this.cache.size,
            maxSize: this.maxSize,
            valid,
            expired,
            utilization: ((this.cache.size / this.maxSize) * 100).toFixed(2) + '%'
        };
    }
}

// ============================================================================
// USER RESOLVER SERVICE
// ============================================================================

class UserResolver extends EventEmitter {
    constructor() {
        super();
        this.cache = new LRUCache();
        this.pendingResolutions = new Map(); // Prevent duplicate resolution requests
        this.model = null;
        this.cleanupInterval = null;
        this.initialized = false;
    }

    /**
     * Initialize the resolver
     * Must be called after MongoDB connection is established
     */
    init() {
        if (this.initialized) return;

        // Get or create the UserCache model
        this.model = mongoose.models.UserCache || mongoose.model('UserCache', new mongoose.Schema({
            discordId: { type: String, required: true, unique: true, index: true },
            username: { type: String, required: true },
            globalName: { type: String, default: null },
            discriminator: { type: String, default: '0' },
            displayName: { type: String },
            avatar: { type: String, default: null },
            banner: { type: String, default: null },
            bot: { type: Boolean, default: false },
            lastSeen: { type: Date, default: Date.now, index: true },
            guilds: [{
                guildId: String,
                guildName: String,
                joinedAt: Date,
                isAdmin: Boolean
            }]
        }, { 
            timestamps: true,
            collection: 'usercaches'
        }));

        // Add TTL index for auto-cleanup of inactive users (30 days)
        this.model.collection.createIndex(
            { lastSeen: 1 },
            { expireAfterSeconds: 30 * 24 * 60 * 60 }
        ).catch(() => {}); // Ignore if already exists

        // Start periodic cache cleanup
        this.cleanupInterval = setInterval(() => {
            const cleaned = this.cache.cleanup();
            if (cleaned > 0) {
                console.log(`[UserResolver] Cleaned ${cleaned} expired cache entries`);
            }
        }, CONFIG.CLEANUP_INTERVAL);

        this.initialized = true;
        console.log('[UserResolver] Initialized');
    }

    /**
     * Normalize Discord user object to standard format
     * @param {Object} discordUser - Discord.js User object
     * @returns {Object} Normalized user data
     */
    normalizeUser(discordUser) {
        if (!discordUser || !discordUser.id) return null;

        return {
            discordId: discordUser.id,
            username: discordUser.username,
            globalName: discordUser.globalName || null,
            discriminator: discordUser.discriminator || '0',
            displayName: discordUser.displayName || discordUser.globalName || discordUser.username,
            avatar: discordUser.avatar || null,
            banner: discordUser.banner || null,
            bot: discordUser.bot || false,
            lastSeen: new Date()
        };
    }

    /**
     * Upsert user to MongoDB and cache (BOT SIDE ONLY)
     * Called whenever the bot "sees" a user
     * 
     * @param {Object} discordUser - Discord.js User object
     * @param {Object} [guildInfo] - Optional guild context
     * @returns {Promise<Object>} Stored user data
     */
    async upsertUser(discordUser, guildInfo = null) {
        if (!discordUser || !discordUser.id) return null;

        const userData = this.normalizeUser(discordUser);
        if (!userData) return null;

        // Update cache immediately
        this.cache.set(userData.discordId, userData);

        // Update MongoDB
        try {
            const updateData = { ...userData };
            let updateOperation;

            if (guildInfo) {
                updateOperation = {
                    $set: updateData,
                    $addToSet: {
                        guilds: {
                            guildId: guildInfo.id,
                            guildName: guildInfo.name,
                            joinedAt: new Date(),
                            isAdmin: guildInfo.isAdmin || false
                        }
                    }
                };
            } else {
                updateOperation = { $set: updateData };
            }

            const result = await this.model.findOneAndUpdate(
                { discordId: userData.discordId },
                updateOperation,
                { upsert: true, new: true }
            );

            // Emit update event for WebSocket propagation
            this.emit('user:updated', {
                discordId: userData.discordId,
                username: userData.username,
                displayName: userData.displayName,
                avatar: userData.avatar,
                updatedAt: new Date()
            });

            return result.toObject();
        } catch (error) {
            console.error('[UserResolver] Upsert error:', error.message);
            return userData; // Return cached data even if DB fails
        }
    }

    /**
     * Get user by Discord ID
     * Resolution order: Cache → MongoDB
     * 
     * @param {string} discordId 
     * @returns {Promise<Object|null>}
     */
    async getUser(discordId) {
        if (!discordId) return null;

        // 1. Check cache first
        const cached = this.cache.get(discordId);
        if (cached) {
            return cached;
        }

        // 2. Check MongoDB
        try {
            const user = await this.model.findOne({ discordId }).lean();
            if (user) {
                // Update cache
                this.cache.set(discordId, user);
                return user;
            }
        } catch (error) {
            console.error('[UserResolver] Get user error:', error.message);
        }

        return null;
    }

    /**
     * Get multiple users by Discord IDs
     * Optimized for batch retrieval
     * 
     * @param {string[]} discordIds 
     * @returns {Promise<Map<string, Object>>}
     */
    async getUsers(discordIds) {
        if (!discordIds || discordIds.length === 0) {
            return new Map();
        }

        const result = new Map();
        const missingIds = [];

        // Check cache first
        for (const id of discordIds) {
            const cached = this.cache.get(id);
            if (cached) {
                result.set(id, cached);
            } else {
                missingIds.push(id);
            }
        }

        // Fetch missing from MongoDB
        if (missingIds.length > 0) {
            try {
                const users = await this.model.find({
                    discordId: { $in: missingIds }
                }).lean();

                for (const user of users) {
                    this.cache.set(user.discordId, user);
                    result.set(user.discordId, user);
                }
            } catch (error) {
                console.error('[UserResolver] Batch get error:', error.message);
            }
        }

        return result;
    }

    /**
     * Resolve user with fallback for display
     * NEVER returns null - always provides a displayable object
     * 
     * @param {string} discordId 
     * @returns {Promise<Object>} Always returns a user object
     */
    async resolveUser(discordId) {
        const user = await this.getUser(discordId);
        
        if (user) {
            return {
                discordId: user.discordId,
                username: user.username,
                displayName: user.displayName || user.globalName || user.username,
                avatar: user.avatar,
                avatarUrl: this.getAvatarUrl(user),
                resolved: true
            };
        }

        // Return pending resolution marker
        // The bot should be notified to fetch this user
        this.emit('user:missing', discordId);

        return {
            discordId,
            username: `User ${discordId.slice(-4)}`,
            displayName: `User ${discordId.slice(-4)}`,
            avatar: null,
            avatarUrl: this.getDefaultAvatarUrl(discordId),
            resolved: false,
            pending: true
        };
    }

    /**
     * Resolve multiple users for display
     * @param {string[]} discordIds 
     * @returns {Promise<Map<string, Object>>}
     */
    async resolveUsers(discordIds) {
        const users = await this.getUsers(discordIds);
        const result = new Map();
        const missingIds = [];

        for (const id of discordIds) {
            const user = users.get(id);
            if (user) {
                result.set(id, {
                    discordId: user.discordId,
                    username: user.username,
                    displayName: user.displayName || user.globalName || user.username,
                    avatar: user.avatar,
                    avatarUrl: this.getAvatarUrl(user),
                    resolved: true
                });
            } else {
                missingIds.push(id);
                result.set(id, {
                    discordId: id,
                    username: `User ${id.slice(-4)}`,
                    displayName: `User ${id.slice(-4)}`,
                    avatar: null,
                    avatarUrl: this.getDefaultAvatarUrl(id),
                    resolved: false,
                    pending: true
                });
            }
        }

        // Emit event for missing users
        if (missingIds.length > 0) {
            this.emit('users:missing', missingIds);
        }

        return result;
    }

    /**
     * Get avatar URL for user
     * @param {Object} user 
     * @returns {string}
     */
    getAvatarUrl(user, size = 128) {
        if (!user || !user.avatar) {
            return this.getDefaultAvatarUrl(user?.discordId || '0');
        }

        const ext = user.avatar.startsWith('a_') ? 'gif' : 'png';
        return `https://cdn.discordapp.com/avatars/${user.discordId}/${user.avatar}.${ext}?size=${size}`;
    }

    /**
     * Get default avatar URL
     * @param {string} discordId 
     * @returns {string}
     */
    getDefaultAvatarUrl(discordId) {
        const index = Number(BigInt(discordId || '0') % 5n);
        return `https://cdn.discordapp.com/embed/avatars/${index}.png`;
    }

    /**
     * Bulk upsert users (for guild member lists)
     * @param {Array} discordUsers - Array of Discord.js User objects
     * @param {Object} guild - Guild context
     * @returns {Promise<number>} Number of users cached
     */
    async bulkUpsert(discordUsers, guild = null) {
        if (!discordUsers || discordUsers.length === 0) return 0;

        const operations = [];
        const now = new Date();

        for (const user of discordUsers) {
            const userData = this.normalizeUser(user);
            if (!userData) continue;

            // Update cache
            this.cache.set(userData.discordId, userData);

            // Prepare bulk operation
            const updateData = { ...userData };
            let updateOperation;

            if (guild) {
                updateOperation = {
                    updateOne: {
                        filter: { discordId: userData.discordId },
                        update: {
                            $set: updateData,
                            $addToSet: {
                                guilds: {
                                    guildId: guild.id,
                                    guildName: guild.name,
                                    joinedAt: now
                                }
                            }
                        },
                        upsert: true
                    }
                };
            } else {
                updateOperation = {
                    updateOne: {
                        filter: { discordId: userData.discordId },
                        update: { $set: updateData },
                        upsert: true
                    }
                };
            }

            operations.push(updateOperation);
        }

        // Execute in batches
        try {
            for (let i = 0; i < operations.length; i += CONFIG.BATCH_SIZE) {
                const batch = operations.slice(i, i + CONFIG.BATCH_SIZE);
                await this.model.bulkWrite(batch);
            }

            console.log(`[UserResolver] Bulk cached ${operations.length} users`);
            
            // Emit bulk update event
            this.emit('users:bulk-updated', {
                count: operations.length,
                guildId: guild?.id
            });

            return operations.length;
        } catch (error) {
            console.error('[UserResolver] Bulk upsert error:', error.message);
            return 0;
        }
    }

    /**
     * Get recent users for dashboard preload
     * @param {number} limit 
     * @returns {Promise<Array>}
     */
    async getRecentUsers(limit = 100) {
        try {
            const users = await this.model
                .find({})
                .sort({ lastSeen: -1 })
                .limit(limit)
                .lean();

            // Populate cache
            for (const user of users) {
                this.cache.set(user.discordId, user);
            }

            return users;
        } catch (error) {
            console.error('[UserResolver] Get recent users error:', error.message);
            return [];
        }
    }

    /**
     * Invalidate user cache
     * @param {string} discordId 
     */
    invalidate(discordId) {
        this.cache.delete(discordId);
    }

    /**
     * Clear all cache
     */
    clearCache() {
        this.cache.clear();
    }

    /**
     * Get cache statistics
     * @returns {Object}
     */
    getStats() {
        return this.cache.getStats();
    }

    /**
     * Cleanup on shutdown
     */
    shutdown() {
        if (this.cleanupInterval) {
            clearInterval(this.cleanupInterval);
        }
        this.cache.clear();
        this.removeAllListeners();
        console.log('[UserResolver] Shutdown complete');
    }
}

// ============================================================================
// SINGLETON INSTANCE
// ============================================================================

const userResolver = new UserResolver();

module.exports = userResolver;
