/**
 * User Caching Service
 * 
 * Caches Discord user metadata for web panel use.
 * Bot updates cache when users are seen.
 * Web reads from cache, falls back to MongoDB.
 */

const mongoose = require('mongoose');

// In-memory cache with TTL
const userCache = new Map();
const CACHE_TTL = 10 * 60 * 1000; // 10 minutes

// User schema for MongoDB storage
const userSchema = new mongoose.Schema({
    discordId: { type: String, required: true, unique: true, index: true },
    username: { type: String, required: true },
    discriminator: { type: String, default: '0' },
    displayName: String,
    avatar: String,
    banner: String,
    bot: { type: Boolean, default: false },
    guilds: [{
        guildId: String,
        guildName: String,
        joinedAt: Date,
        isAdmin: Boolean
    }],
    cachedAt: { type: Date, default: Date.now, index: true },
    lastSeen: { type: Date, default: Date.now }
}, { timestamps: true });

// TTL index - auto-delete after 30 days of inactivity
userSchema.index({ lastSeen: 1 }, { expireAfterSeconds: 30 * 24 * 60 * 60 });

const UserCache = mongoose.models.UserCache || mongoose.model('UserCache', userSchema);

/**
 * Cache a Discord user (called by bot when user is seen)
 * @param {Object} discordUser - Discord.js User object
 * @param {Object} [guildInfo] - Optional guild context
 */
async function cacheUser(discordUser, guildInfo = null) {
    if (!discordUser || !discordUser.id) return null;

    const userData = {
        discordId: discordUser.id,
        username: discordUser.username,
        discriminator: discordUser.discriminator || '0',
        displayName: discordUser.displayName || discordUser.username,
        avatar: discordUser.avatar,
        banner: discordUser.banner,
        bot: discordUser.bot || false,
        cachedAt: new Date(),
        lastSeen: new Date()
    };

    // Update in-memory cache
    userCache.set(discordUser.id, {
        data: userData,
        expiresAt: Date.now() + CACHE_TTL
    });

    // Update MongoDB
    try {
        const updateData = { ...userData };

        // If guild info provided, add to guilds array
        if (guildInfo) {
            await UserCache.findOneAndUpdate(
                { discordId: discordUser.id },
                {
                    $set: updateData,
                    $addToSet: {
                        guilds: {
                            guildId: guildInfo.id,
                            guildName: guildInfo.name,
                            joinedAt: new Date(),
                            isAdmin: guildInfo.isAdmin || false
                        }
                    }
                },
                { upsert: true, new: true }
            );
        } else {
            await UserCache.findOneAndUpdate(
                { discordId: discordUser.id },
                { $set: updateData },
                { upsert: true, new: true }
            );
        }

        return userData;
    } catch (error) {
        console.error('Error caching user:', error.message);
        return userData; // Return cached data even if DB fails
    }
}

/**
 * Get user from cache or MongoDB
 * @param {string} discordId 
 * @returns {Promise<Object|null>}
 */
async function getUser(discordId) {
    // Check in-memory cache first
    const cached = userCache.get(discordId);
    if (cached && cached.expiresAt > Date.now()) {
        return cached.data;
    }

    // Cache miss - fetch from MongoDB
    try {
        const user = await UserCache.findOne({ discordId }).lean();
        if (user) {
            // Update in-memory cache
            userCache.set(discordId, {
                data: user,
                expiresAt: Date.now() + CACHE_TTL
            });
            return user;
        }
    } catch (error) {
        console.error('Error fetching user:', error.message);
    }

    return null;
}

/**
 * Get user's avatar URL
 * @param {string} discordId 
 * @returns {Promise<string|null>}
 */
async function getUserAvatar(discordId) {
    const user = await getUser(discordId);
    if (!user || !user.avatar) return null;

    const ext = user.avatar.startsWith('a_') ? 'gif' : 'png';
    return `https://cdn.discordapp.com/avatars/${discordId}/${user.avatar}.${ext}`;
}

/**
 * Get all guilds a user belongs to
 * @param {string} discordId 
 * @returns {Promise<Array>}
 */
async function getUserGuilds(discordId) {
    const user = await getUser(discordId);
    return user?.guilds || [];
}

/**
 * Invalidate user cache
 * @param {string} discordId 
 */
function invalidateUser(discordId) {
    userCache.delete(discordId);
}

/**
 * Clear all in-memory cache
 */
function clearCache() {
    userCache.clear();
}

/**
 * Get cache statistics
 */
function getCacheStats() {
    let valid = 0;
    let expired = 0;
    const now = Date.now();

    for (const [, entry] of userCache) {
        if (entry.expiresAt > now) {
            valid++;
        } else {
            expired++;
        }
    }

    return { total: userCache.size, valid, expired };
}

/**
 * Bulk cache users (for guild member lists)
 * @param {Array} users - Array of Discord.js User objects
 * @param {Object} guild - Guild context
 */
async function bulkCacheUsers(users, guild) {
    const operations = users.map(user => ({
        updateOne: {
            filter: { discordId: user.id },
            update: {
                $set: {
                    discordId: user.id,
                    username: user.username,
                    discriminator: user.discriminator || '0',
                    displayName: user.displayName || user.username,
                    avatar: user.avatar,
                    bot: user.bot || false,
                    cachedAt: new Date(),
                    lastSeen: new Date()
                },
                $addToSet: {
                    guilds: {
                        guildId: guild.id,
                        guildName: guild.name,
                        joinedAt: new Date()
                    }
                }
            },
            upsert: true
        }
    }));

    try {
        await UserCache.bulkWrite(operations);
        console.log(`📥 Cached ${users.length} users from ${guild.name}`);
    } catch (error) {
        console.error('Error bulk caching users:', error.message);
    }
}

module.exports = {
    UserCache,
    cacheUser,
    getUser,
    getUserAvatar,
    getUserGuilds,
    invalidateUser,
    clearCache,
    getCacheStats,
    bulkCacheUsers
};
