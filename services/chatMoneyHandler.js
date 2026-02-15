/**
 * Chat Money Handler
 * 
 * Handles automatic money rewards for chatting.
 * Configurable per-server with cooldowns and channel restrictions.
 */

const GuildConfig = require('../models/GuildConfig');
const Balance = require('../web/models/Balance');

// Track cooldowns per user per guild
const chatMoneyCooldowns = new Map();

/**
 * Process chat money for a message
 * @param {Message} message - Discord.js Message
 * @returns {Promise<{awarded: boolean, amount: number}>}
 */
async function processMessage(message) {
    // Ignore bots and DMs
    if (message.author.bot || !message.guild) {
        return { awarded: false, amount: 0 };
    }

    try {
        const guildId = message.guild.id;
        const userId = message.author.id;
        const channelId = message.channel.id;

        // Get guild config
        const config = await GuildConfig.getOrCreate(guildId);
        const chatMoney = config.chatMoney;

        // Check if chat money is enabled
        if (!chatMoney || !chatMoney.enabled) {
            return { awarded: false, amount: 0 };
        }

        // Check channel restrictions
        if (chatMoney.disabledChannels && chatMoney.disabledChannels.includes(channelId)) {
            return { awarded: false, amount: 0 };
        }

        if (chatMoney.enabledChannels && chatMoney.enabledChannels.length > 0) {
            if (!chatMoney.enabledChannels.includes(channelId)) {
                return { awarded: false, amount: 0 };
            }
        }

        // Check cooldown
        const cooldownKey = `${guildId}:${userId}`;
        const lastAwarded = chatMoneyCooldowns.get(cooldownKey) || 0;
        const cooldown = chatMoney.cooldown || 60000; // Default 1 minute

        if (Date.now() - lastAwarded < cooldown) {
            return { awarded: false, amount: 0 };
        }

        // Calculate random amount
        const minAmount = chatMoney.minAmount || 1;
        const maxAmount = chatMoney.maxAmount || 10;
        const amount = Math.floor(Math.random() * (maxAmount - minAmount + 1)) + minAmount;

        // Check max balance (GUILD-SCOPED)
        const balance = await Balance.getOrCreate(guildId, userId);
        const maxCash = config.maxBalance?.cash;
        
        if (maxCash && (balance.cash + amount > maxCash)) {
            // User at max balance
            return { awarded: false, amount: 0 };
        }

        // Award the money
        balance.cash += amount;
        await balance.save();

        // Update cooldown
        chatMoneyCooldowns.set(cooldownKey, Date.now());

        return { awarded: true, amount };

    } catch (error) {
        console.error('Chat money error:', error.message);
        return { awarded: false, amount: 0 };
    }
}

/**
 * Check if a user is on cooldown
 * @param {string} guildId 
 * @param {string} userId 
 * @returns {Promise<{onCooldown: boolean, remainingMs: number}>}
 */
async function checkCooldown(guildId, userId) {
    const config = await GuildConfig.getOrCreate(guildId);
    const cooldown = config.chatMoney?.cooldown || 60000;
    
    const cooldownKey = `${guildId}:${userId}`;
    const lastAwarded = chatMoneyCooldowns.get(cooldownKey) || 0;
    const elapsed = Date.now() - lastAwarded;
    
    if (elapsed >= cooldown) {
        return { onCooldown: false, remainingMs: 0 };
    }
    
    return { onCooldown: true, remainingMs: cooldown - elapsed };
}

/**
 * Clear cooldown for a user
 * @param {string} guildId 
 * @param {string} userId 
 */
function clearCooldown(guildId, userId) {
    const cooldownKey = `${guildId}:${userId}`;
    chatMoneyCooldowns.delete(cooldownKey);
}

/**
 * Clear all cooldowns for a guild
 * @param {string} guildId 
 */
function clearGuildCooldowns(guildId) {
    for (const key of chatMoneyCooldowns.keys()) {
        if (key.startsWith(`${guildId}:`)) {
            chatMoneyCooldowns.delete(key);
        }
    }
}

/**
 * Clear all cooldowns
 */
function clearAllCooldowns() {
    chatMoneyCooldowns.clear();
}

/**
 * Get chat money stats for a guild
 * @param {string} guildId 
 */
async function getStats(guildId) {
    const config = await GuildConfig.getOrCreate(guildId);
    const chatMoney = config.chatMoney || {};
    
    // Count active cooldowns for this guild
    let activeCooldowns = 0;
    for (const key of chatMoneyCooldowns.keys()) {
        if (key.startsWith(`${guildId}:`)) {
            activeCooldowns++;
        }
    }
    
    return {
        enabled: chatMoney.enabled || false,
        minAmount: chatMoney.minAmount || 1,
        maxAmount: chatMoney.maxAmount || 10,
        cooldown: chatMoney.cooldown || 60000,
        enabledChannels: chatMoney.enabledChannels || [],
        disabledChannels: chatMoney.disabledChannels || [],
        activeCooldowns
    };
}

module.exports = {
    processMessage,
    checkCooldown,
    clearCooldown,
    clearGuildCooldowns,
    clearAllCooldowns,
    getStats
};
