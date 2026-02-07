/**
 * Bot Client Accessor
 * 
 * Provides access to the Discord bot client for web routes
 */

let botClient = null;

/**
 * Set the bot client reference
 * @param {Object} client - Discord.js client
 */
function setClient(client) {
    botClient = client;
}

/**
 * Get the bot client
 * @returns {Object|null} Discord.js client or null if not set
 */
function getClient() {
    return botClient;
}

/**
 * Check if bot is in a specific guild
 * @param {string} guildId - Guild ID to check
 * @returns {boolean} True if bot is in the guild
 */
function isInGuild(guildId) {
    if (!botClient || !botClient.guilds) return false;
    return botClient.guilds.cache.has(guildId);
}

/**
 * Get the bot's client ID
 * @returns {string|null} Bot's client/application ID
 */
function getClientId() {
    return botClient?.user?.id || process.env.DISCORD_CLIENT_ID || null;
}

/**
 * Get bot info
 * @returns {Object} Bot information
 */
function getBotInfo() {
    if (!botClient || !botClient.user) {
        return {
            id: process.env.DISCORD_CLIENT_ID || null,
            username: null,
            avatar: null,
            guildCount: 0
        };
    }
    
    return {
        id: botClient.user.id,
        username: botClient.user.username,
        avatar: botClient.user.avatar,
        guildCount: botClient.guilds?.cache?.size || 0
    };
}

module.exports = {
    setClient,
    getClient,
    isInGuild,
    getClientId,
    getBotInfo
};
