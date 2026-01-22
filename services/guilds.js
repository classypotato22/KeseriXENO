/**
 * Guild Service
 * 
 * Caches Discord guild (server) metadata.
 * Used for multi-guild web panel navigation.
 */

const mongoose = require('mongoose');

// In-memory cache
const guildCache = new Map();
const CACHE_TTL = 30 * 60 * 1000; // 30 minutes

// Guild schema
const guildSchema = new mongoose.Schema({
    guildId: { type: String, required: true, unique: true, index: true },
    name: { type: String, required: true },
    icon: String,
    ownerId: String,
    memberCount: Number,
    features: [String],
    cachedAt: { type: Date, default: Date.now }
}, { timestamps: true });

const GuildCache = mongoose.models.GuildCache || mongoose.model('GuildCache', guildSchema);

/**
 * Cache a Discord guild
 * @param {Object} guild - Discord.js Guild object
 */
async function cacheGuild(guild) {
    if (!guild || !guild.id) return null;

    const guildData = {
        guildId: guild.id,
        name: guild.name,
        icon: guild.icon,
        ownerId: guild.ownerId,
        memberCount: guild.memberCount,
        features: guild.features || [],
        cachedAt: new Date()
    };

    // Update in-memory cache
    guildCache.set(guild.id, {
        data: guildData,
        expiresAt: Date.now() + CACHE_TTL
    });

    // Update MongoDB
    try {
        await GuildCache.findOneAndUpdate(
            { guildId: guild.id },
            { $set: guildData },
            { upsert: true }
        );
    } catch (error) {
        console.error('Error caching guild:', error.message);
    }

    return guildData;
}

/**
 * Get guild from cache or MongoDB
 * @param {string} guildId 
 */
async function getGuild(guildId) {
    // Check in-memory cache
    const cached = guildCache.get(guildId);
    if (cached && cached.expiresAt > Date.now()) {
        return cached.data;
    }

    // Fetch from MongoDB
    try {
        const guild = await GuildCache.findOne({ guildId }).lean();
        if (guild) {
            guildCache.set(guildId, {
                data: guild,
                expiresAt: Date.now() + CACHE_TTL
            });
            return guild;
        }
    } catch (error) {
        console.error('Error fetching guild:', error.message);
    }

    return null;
}

/**
 * Get guild icon URL
 * @param {string} guildId 
 */
async function getGuildIcon(guildId) {
    const guild = await getGuild(guildId);
    if (!guild || !guild.icon) return null;

    const ext = guild.icon.startsWith('a_') ? 'gif' : 'png';
    return `https://cdn.discordapp.com/icons/${guildId}/${guild.icon}.${ext}`;
}

/**
 * Get all cached guilds
 */
async function getAllGuilds() {
    try {
        return await GuildCache.find({}).lean();
    } catch (error) {
        console.error('Error fetching all guilds:', error.message);
        return [];
    }
}

/**
 * Clear guild cache
 */
function clearCache() {
    guildCache.clear();
}

module.exports = {
    GuildCache,
    cacheGuild,
    getGuild,
    getGuildIcon,
    getAllGuilds,
    clearCache
};
