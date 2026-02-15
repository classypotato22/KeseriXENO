/**
 * Economy Management Service
 * 
 * Provides all economy configuration management functions.
 * Used by both Discord commands and web panel.
 * 
 * Features:
 * - Currency customization
 * - Balance limits
 * - Audit logging
 * - Role income
 * - Cooldown management
 * - Chat money configuration
 * - Game settings
 */

const mongoose = require('mongoose');
const GuildConfig = require('../models/GuildConfig');
const AuditLog = require('../models/AuditLog');
const Balance = require('../web/models/Balance');

// ─────────────────────────────────────────────────────────────────────────────
// CURRENCY CONFIGURATION
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Set the currency symbol for a guild
 * @param {string} guildId 
 * @param {string} symbol 
 * @param {string} performedBy - User ID who made the change
 */
async function setCurrencySymbol(guildId, symbol, performedBy) {
    const config = await GuildConfig.getOrCreate(guildId);
    const previous = config.currencySymbol;
    
    config.currencySymbol = symbol;
    await config.save();
    
    await AuditLog.logConfigChange(guildId, performedBy, 'currencySymbol', previous, symbol);
    
    return { success: true, previous, current: symbol };
}

/**
 * Get the currency symbol for a guild
 * @param {string} guildId 
 */
async function getCurrencySymbol(guildId) {
    const config = await GuildConfig.getOrCreate(guildId);
    return config.currencySymbol || '$';
}

// ─────────────────────────────────────────────────────────────────────────────
// BALANCE CONFIGURATION
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Set the starting balance for new users
 * @param {string} guildId 
 * @param {number} amount 
 * @param {string} performedBy 
 */
async function setStartBalance(guildId, amount, performedBy) {
    const config = await GuildConfig.getOrCreate(guildId);
    const previous = config.startBalance;
    
    config.startBalance = Math.max(0, amount);
    await config.save();
    
    await AuditLog.logConfigChange(guildId, performedBy, 'startBalance', previous, amount);
    
    return { success: true, previous, current: amount };
}

/**
 * Set maximum balance for cash or bank
 * @param {string} guildId 
 * @param {'cash' | 'bank'} type 
 * @param {number | null} amount - null for unlimited
 * @param {string} performedBy 
 */
async function setMaxBalance(guildId, type, amount, performedBy) {
    const config = await GuildConfig.getOrCreate(guildId);
    const previous = config.maxBalance?.[type];
    
    if (!config.maxBalance) config.maxBalance = {};
    config.maxBalance[type] = amount === 0 ? null : amount;
    await config.save();
    
    await AuditLog.logConfigChange(guildId, performedBy, `maxBalance.${type}`, previous, amount);
    
    return { success: true, previous, current: amount };
}

// ─────────────────────────────────────────────────────────────────────────────
// MONEY AUDIT LOGGING
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Configure money audit logging
 * @param {string} guildId 
 * @param {boolean} enabled 
 * @param {string | null} channelId 
 * @param {string} performedBy 
 */
async function setMoneyAuditLog(guildId, enabled, channelId, performedBy) {
    const config = await GuildConfig.getOrCreate(guildId);
    const previous = { ...config.moneyAuditLog };
    
    if (!config.moneyAuditLog) config.moneyAuditLog = {};
    config.moneyAuditLog.enabled = enabled;
    if (channelId !== undefined) {
        config.moneyAuditLog.channelId = channelId;
    }
    await config.save();
    
    await AuditLog.logConfigChange(guildId, performedBy, 'moneyAuditLog', previous, config.moneyAuditLog);
    
    return { success: true, previous, current: config.moneyAuditLog };
}

// ─────────────────────────────────────────────────────────────────────────────
// MONEY MANAGEMENT
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Add money to a user
 * @param {string} guildId 
 * @param {string} userId 
 * @param {'cash' | 'bank'} type 
 * @param {number} amount 
 * @param {string} performedBy 
 */
async function addMoney(guildId, userId, type, amount, performedBy) {
    const balance = await Balance.getOrCreate(guildId, userId);
    const previous = balance[type];
    
    // Check max balance
    const config = await GuildConfig.getOrCreate(guildId);
    const maxBalance = config.maxBalance?.[type];
    
    if (maxBalance && (balance[type] + amount > maxBalance)) {
        return { 
            success: false, 
            message: `Cannot exceed maximum ${type} balance of ${config.currencySymbol}${maxBalance.toLocaleString()}` 
        };
    }
    
    balance[type] += amount;
    await balance.save();
    
    await AuditLog.logEconomyChange(guildId, performedBy, userId, 'BALANCE_ADD', amount, `Added ${amount} to ${type}`);
    
    return { 
        success: true, 
        previous, 
        current: balance[type],
        cash: balance.cash,
        bank: balance.bank
    };
}

/**
 * Remove money from a user
 * @param {string} guildId 
 * @param {string} userId 
 * @param {'cash' | 'bank'} type 
 * @param {number} amount 
 * @param {string} performedBy 
 */
async function removeMoney(guildId, userId, type, amount, performedBy) {
    const balance = await Balance.getOrCreate(guildId, userId);
    const previous = balance[type];
    
    balance[type] = Math.max(0, balance[type] - amount);
    await balance.save();
    
    await AuditLog.logEconomyChange(guildId, performedBy, userId, 'BALANCE_REMOVE', amount, `Removed ${amount} from ${type}`);
    
    return { 
        success: true, 
        previous, 
        current: balance[type],
        cash: balance.cash,
        bank: balance.bank
    };
}

/**
 * Add money to all members with a specific role
 * @param {object} guild - Discord.js Guild object
 * @param {string} roleId 
 * @param {'cash' | 'bank'} type 
 * @param {number} amount 
 * @param {string} performedBy 
 */
async function addMoneyToRole(guild, roleId, type, amount, performedBy) {
    const role = guild.roles.cache.get(roleId);
    if (!role) {
        return { success: false, message: 'Role not found' };
    }
    
    const members = role.members;
    let affected = 0;
    
    const config = await GuildConfig.getOrCreate(guild.id);
    const maxBalance = config.maxBalance?.[type];
    
    for (const [memberId, member] of members) {
        if (member.user.bot) continue;
        
        const balance = await Balance.getOrCreate(guild.id, memberId);
        
        // Respect max balance
        if (maxBalance) {
            balance[type] = Math.min(balance[type] + amount, maxBalance);
        } else {
            balance[type] += amount;
        }
        
        await balance.save();
        affected++;
    }
    
    await AuditLog.logEconomyChange(guild.id, performedBy, roleId, 'BALANCE_ADD', amount, `Added ${amount} ${type} to role ${role.name} (${affected} members)`);
    
    return { success: true, affected, roleName: role.name };
}

/**
 * Remove money from all members with a specific role
 * @param {object} guild - Discord.js Guild object
 * @param {string} roleId 
 * @param {'cash' | 'bank'} type 
 * @param {number} amount 
 * @param {string} performedBy 
 */
async function removeMoneyFromRole(guild, roleId, type, amount, performedBy) {
    const role = guild.roles.cache.get(roleId);
    if (!role) {
        return { success: false, message: 'Role not found' };
    }
    
    const members = role.members;
    let affected = 0;
    
    for (const [memberId, member] of members) {
        if (member.user.bot) continue;
        
        const balance = await Balance.getOrCreate(guild.id, memberId);
        balance[type] = Math.max(0, balance[type] - amount);
        await balance.save();
        affected++;
    }
    
    await AuditLog.logEconomyChange(guild.id, performedBy, roleId, 'BALANCE_REMOVE', amount, `Removed ${amount} ${type} from role ${role.name} (${affected} members)`);
    
    return { success: true, affected, roleName: role.name };
}

/**
 * Reset a user's money
 * @param {string} guildId 
 * @param {string} userId 
 * @param {string} performedBy 
 */
async function resetUserMoney(guildId, userId, performedBy) {
    const balance = await Balance.getOrCreate(guildId, userId);
    const config = await GuildConfig.getOrCreate(guildId);
    
    const previous = { cash: balance.cash, bank: balance.bank };
    
    balance.cash = config.startBalance || 1000;
    balance.bank = 0;
    await balance.save();
    
    await AuditLog.logEconomyChange(guildId, performedBy, userId, 'BALANCE_RESET', 0, `Reset balance to ${config.startBalance}`);
    
    return { success: true, previous, current: { cash: balance.cash, bank: balance.bank } };
}

/**
 * Reset the entire economy for a guild
 * @param {object} guild - Discord.js Guild object
 * @param {string} performedBy 
 */
async function resetEconomy(guild, performedBy) {
    const config = await GuildConfig.getOrCreate(guild.id);
    const startBalance = config.startBalance || 1000;
    
    // Get all member IDs from the guild
    const members = await guild.members.fetch();
    let affected = 0;
    
    for (const [memberId, member] of members) {
        if (member.user.bot) continue;
        
        const balance = await Balance.findOne({ guildId: guild.id, discordId: memberId });
        if (balance) {
            balance.cash = startBalance;
            balance.bank = 0;
            balance.totalWagered = 0;
            balance.totalWon = 0;
            // Reset wins and losses
            for (const game of Object.keys(balance.wins || {})) {
                balance.wins[game] = 0;
            }
            for (const game of Object.keys(balance.losses || {})) {
                balance.losses[game] = 0;
            }
            await balance.save();
            affected++;
        }
    }
    
    await AuditLog.log({
        guildId: guild.id,
        action: 'BALANCE_RESET',
        category: 'economy',
        performedBy: { userId: performedBy },
        reason: `Full economy reset (${affected} users affected)`
    });
    
    return { success: true, affected };
}

/**
 * Get economy statistics for a guild
 * @param {object} guild - Discord.js Guild object
 */
async function getEconomyStats(guild) {
    const members = await guild.members.fetch();
    const memberIds = members.filter(m => !m.user.bot).map(m => m.id);
    
    // Aggregate stats from MongoDB
    const stats = await Balance.aggregate([
        { $match: { discordId: { $in: memberIds } } },
        {
            $group: {
                _id: null,
                totalUsers: { $sum: 1 },
                totalCash: { $sum: '$cash' },
                totalBank: { $sum: '$bank' },
                avgCash: { $avg: '$cash' },
                avgBank: { $avg: '$bank' },
                maxCash: { $max: '$cash' },
                maxBank: { $max: '$bank' },
                totalWagered: { $sum: '$totalWagered' },
                totalWon: { $sum: '$totalWon' }
            }
        }
    ]);
    
    const config = await GuildConfig.getOrCreate(guild.id);
    
    return {
        currencySymbol: config.currencySymbol || '$',
        startBalance: config.startBalance || 1000,
        maxBalance: config.maxBalance || { cash: null, bank: null },
        stats: stats[0] || {
            totalUsers: 0,
            totalCash: 0,
            totalBank: 0,
            avgCash: 0,
            avgBank: 0,
            maxCash: 0,
            maxBank: 0,
            totalWagered: 0,
            totalWon: 0
        }
    };
}

// ─────────────────────────────────────────────────────────────────────────────
// ROLE INCOME
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Add a role income configuration
 * @param {string} guildId 
 * @param {object} incomeConfig 
 * @param {string} performedBy 
 */
async function addRoleIncome(guildId, incomeConfig, performedBy) {
    const config = await GuildConfig.getOrCreate(guildId);
    
    // Check if role already has income configured
    const existingIndex = config.roleIncome.findIndex(r => r.roleId === incomeConfig.roleId);
    if (existingIndex >= 0) {
        config.roleIncome[existingIndex] = { ...config.roleIncome[existingIndex], ...incomeConfig };
    } else {
        config.roleIncome.push(incomeConfig);
    }
    
    await config.save();
    
    await AuditLog.logConfigChange(guildId, performedBy, 'roleIncome', null, incomeConfig);
    
    return { success: true, roleIncome: config.roleIncome };
}

/**
 * Remove a role income configuration
 * @param {string} guildId 
 * @param {string} roleId 
 * @param {string} performedBy 
 */
async function removeRoleIncome(guildId, roleId, performedBy) {
    const config = await GuildConfig.getOrCreate(guildId);
    const previous = config.roleIncome.find(r => r.roleId === roleId);
    
    config.roleIncome = config.roleIncome.filter(r => r.roleId !== roleId);
    await config.save();
    
    await AuditLog.logConfigChange(guildId, performedBy, 'roleIncome', previous, null);
    
    return { success: true, removed: !!previous };
}

/**
 * Get all role income configurations for a guild
 * @param {string} guildId 
 */
async function getRoleIncome(guildId) {
    const config = await GuildConfig.getOrCreate(guildId);
    return config.roleIncome || [];
}

// ─────────────────────────────────────────────────────────────────────────────
// COOLDOWN CONFIGURATION
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Set cooldown for a command
 * @param {string} guildId 
 * @param {'work' | 'slut' | 'crime' | 'rob'} command 
 * @param {number} cooldownMs 
 * @param {string} performedBy 
 */
async function setCommandCooldown(guildId, command, cooldownMs, performedBy) {
    const validCommands = ['work', 'slut', 'crime', 'rob'];
    if (!validCommands.includes(command)) {
        return { success: false, message: 'Invalid command. Valid: work, slut, crime, rob' };
    }
    
    const config = await GuildConfig.getOrCreate(guildId);
    const previous = config.commandCooldowns?.[command];
    
    if (!config.commandCooldowns) config.commandCooldowns = {};
    config.commandCooldowns[command] = cooldownMs;
    await config.save();
    
    await AuditLog.logConfigChange(guildId, performedBy, `commandCooldowns.${command}`, previous, cooldownMs);
    
    return { success: true, previous, current: cooldownMs };
}

// ─────────────────────────────────────────────────────────────────────────────
// FINE & FAIL RATE CONFIGURATION
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Set fine amount for a command
 * @param {string} guildId 
 * @param {'rob' | 'crime'} command 
 * @param {'min' | 'max'} type 
 * @param {number} amount 
 * @param {string} performedBy 
 */
async function setFineAmount(guildId, command, type, amount, performedBy) {
    const validCommands = ['rob', 'crime'];
    if (!validCommands.includes(command)) {
        return { success: false, message: 'Invalid command. Valid: rob, crime' };
    }
    
    const config = await GuildConfig.getOrCreate(guildId);
    const previous = config.fineAmounts?.[command]?.[type];
    
    if (!config.fineAmounts) config.fineAmounts = {};
    if (!config.fineAmounts[command]) config.fineAmounts[command] = {};
    config.fineAmounts[command][type] = amount;
    await config.save();
    
    await AuditLog.logConfigChange(guildId, performedBy, `fineAmounts.${command}.${type}`, previous, amount);
    
    return { success: true, previous, current: amount };
}

/**
 * Set fail rate for a command
 * @param {string} guildId 
 * @param {'rob' | 'crime'} command 
 * @param {number} percentage 
 * @param {string} performedBy 
 */
async function setFailRate(guildId, command, percentage, performedBy) {
    const validCommands = ['rob', 'crime'];
    if (!validCommands.includes(command)) {
        return { success: false, message: 'Invalid command. Valid: rob, crime' };
    }
    
    if (percentage < 0 || percentage > 100) {
        return { success: false, message: 'Percentage must be between 0 and 100' };
    }
    
    const config = await GuildConfig.getOrCreate(guildId);
    const previous = config.failRates?.[command];
    
    if (!config.failRates) config.failRates = {};
    config.failRates[command] = percentage;
    await config.save();
    
    await AuditLog.logConfigChange(guildId, performedBy, `failRates.${command}`, previous, percentage);
    
    return { success: true, previous, current: percentage };
}

// ─────────────────────────────────────────────────────────────────────────────
// CHAT MONEY CONFIGURATION
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Set chat money amount
 * @param {string} guildId 
 * @param {'min' | 'max'} type 
 * @param {number} amount 
 * @param {string} performedBy 
 */
async function setChatMoneyAmount(guildId, type, amount, performedBy) {
    const config = await GuildConfig.getOrCreate(guildId);
    const previous = config.chatMoney?.[`${type}Amount`];
    
    if (!config.chatMoney) config.chatMoney = {};
    config.chatMoney[`${type}Amount`] = amount;
    await config.save();
    
    await AuditLog.logConfigChange(guildId, performedBy, `chatMoney.${type}Amount`, previous, amount);
    
    return { success: true, previous, current: amount };
}

/**
 * Configure chat money channels
 * @param {string} guildId 
 * @param {'enable' | 'disable'} action 
 * @param {string | 'all'} channelId 
 * @param {string} performedBy 
 */
async function setChatMoneyChannels(guildId, action, channelId, performedBy) {
    const config = await GuildConfig.getOrCreate(guildId);
    
    if (!config.chatMoney) config.chatMoney = {};
    if (!config.chatMoney.enabledChannels) config.chatMoney.enabledChannels = [];
    if (!config.chatMoney.disabledChannels) config.chatMoney.disabledChannels = [];
    
    if (channelId === 'all') {
        if (action === 'enable') {
            config.chatMoney.enabled = true;
            config.chatMoney.enabledChannels = [];
            config.chatMoney.disabledChannels = [];
        } else {
            config.chatMoney.enabled = false;
        }
    } else {
        if (action === 'enable') {
            config.chatMoney.enabled = true;
            config.chatMoney.disabledChannels = config.chatMoney.disabledChannels.filter(c => c !== channelId);
            if (!config.chatMoney.enabledChannels.includes(channelId)) {
                config.chatMoney.enabledChannels.push(channelId);
            }
        } else {
            config.chatMoney.enabledChannels = config.chatMoney.enabledChannels.filter(c => c !== channelId);
            if (!config.chatMoney.disabledChannels.includes(channelId)) {
                config.chatMoney.disabledChannels.push(channelId);
            }
        }
    }
    
    await config.save();
    
    await AuditLog.logConfigChange(guildId, performedBy, 'chatMoney.channels', null, { action, channelId });
    
    return { success: true, chatMoney: config.chatMoney };
}

/**
 * Set chat money cooldown
 * @param {string} guildId 
 * @param {number} durationMs 
 * @param {string} performedBy 
 */
async function setChatMoneyCooldown(guildId, durationMs, performedBy) {
    const config = await GuildConfig.getOrCreate(guildId);
    const previous = config.chatMoney?.cooldown;
    
    if (!config.chatMoney) config.chatMoney = {};
    config.chatMoney.cooldown = durationMs;
    await config.save();
    
    await AuditLog.logConfigChange(guildId, performedBy, 'chatMoney.cooldown', previous, durationMs);
    
    return { success: true, previous, current: durationMs };
}

// ─────────────────────────────────────────────────────────────────────────────
// GAME CONFIGURATION
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Set bet limits for a game
 * @param {string} guildId 
 * @param {string} game 
 * @param {'min' | 'max'} type 
 * @param {number} amount 
 * @param {string} performedBy 
 */
async function setBetLimit(guildId, game, type, amount, performedBy) {
    const config = await GuildConfig.getOrCreate(guildId);
    
    const gameConfig = config.games.get(game) || {};
    const previous = type === 'min' ? gameConfig.minBet : gameConfig.maxBet;
    
    if (type === 'min') {
        gameConfig.minBet = amount;
    } else {
        gameConfig.maxBet = amount;
    }
    
    config.games.set(game, gameConfig);
    await config.save();
    
    await AuditLog.logGameChange(guildId, performedBy, game, previous, amount);
    
    return { success: true, previous, current: amount };
}

/**
 * Set global game cooldowns
 * @param {string} guildId 
 * @param {number} maxUsages 
 * @param {number} durationMs 
 * @param {string} performedBy 
 */
async function setGameCooldown(guildId, maxUsages, durationMs, performedBy) {
    const config = await GuildConfig.getOrCreate(guildId);
    const previous = { ...config.gameCooldowns };
    
    config.gameCooldowns = {
        maxUsages: maxUsages,
        duration: durationMs
    };
    await config.save();
    
    await AuditLog.logConfigChange(guildId, performedBy, 'gameCooldowns', previous, config.gameCooldowns);
    
    return { success: true, previous, current: config.gameCooldowns };
}

// ─────────────────────────────────────────────────────────────────────────────
// SLOT MACHINE CONFIGURATION
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Add or update a slot machine symbol
 * @param {string} guildId 
 * @param {string} symbol 
 * @param {number} multiplier 
 * @param {string} performedBy 
 */
async function addSlotMachineSymbol(guildId, symbol, multiplier, performedBy) {
    const config = await GuildConfig.getOrCreate(guildId);
    
    if (!config.slotMachineSymbols) config.slotMachineSymbols = [];
    
    const existingIndex = config.slotMachineSymbols.findIndex(s => s.symbol === symbol);
    if (existingIndex >= 0) {
        config.slotMachineSymbols[existingIndex].multiplier = multiplier;
    } else {
        config.slotMachineSymbols.push({ symbol, multiplier });
    }
    
    await config.save();
    
    await AuditLog.logConfigChange(guildId, performedBy, 'slotMachineSymbols', null, { symbol, multiplier });
    
    return { success: true, symbols: config.slotMachineSymbols };
}

/**
 * Remove a slot machine symbol
 * @param {string} guildId 
 * @param {string | 'all'} symbol 
 * @param {string} performedBy 
 */
async function removeSlotMachineSymbol(guildId, symbol, performedBy) {
    const config = await GuildConfig.getOrCreate(guildId);
    const previous = [...(config.slotMachineSymbols || [])];
    
    if (symbol === 'all') {
        config.slotMachineSymbols = [];
    } else {
        config.slotMachineSymbols = config.slotMachineSymbols.filter(s => s.symbol !== symbol);
    }
    
    await config.save();
    
    await AuditLog.logConfigChange(guildId, performedBy, 'slotMachineSymbols', previous, config.slotMachineSymbols);
    
    return { success: true, removed: symbol, symbols: config.slotMachineSymbols };
}

/**
 * Get slot machine symbols for a guild
 * @param {string} guildId 
 */
async function getSlotMachineSymbols(guildId) {
    const config = await GuildConfig.getOrCreate(guildId);
    return config.slotMachineSymbols || [];
}

// ─────────────────────────────────────────────────────────────────────────────
// COCKFIGHT CONFIGURATION
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Set cockfight win chance
 * @param {string} guildId 
 * @param {'start' | 'max'} type 
 * @param {number} percentage 
 * @param {string} performedBy 
 */
async function setCockfightWinChance(guildId, type, percentage, performedBy) {
    if (percentage < 0 || percentage > 100) {
        return { success: false, message: 'Percentage must be between 0 and 100' };
    }
    
    const config = await GuildConfig.getOrCreate(guildId);
    const previous = config.cockfightWinChance?.[type];
    
    if (!config.cockfightWinChance) config.cockfightWinChance = {};
    config.cockfightWinChance[type] = percentage;
    await config.save();
    
    await AuditLog.logConfigChange(guildId, performedBy, `cockfightWinChance.${type}`, previous, percentage);
    
    return { success: true, previous, current: percentage };
}

/**
 * Get cockfight win chances for a guild
 * @param {string} guildId 
 */
async function getCockfightWinChance(guildId) {
    const config = await GuildConfig.getOrCreate(guildId);
    return config.cockfightWinChance || { start: 50, max: 85 };
}

// ─────────────────────────────────────────────────────────────────────────────
// FULL CONFIG GETTER
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Get the complete economy configuration for a guild
 * @param {string} guildId 
 */
async function getEconomyConfig(guildId) {
    const config = await GuildConfig.getOrCreate(guildId);
    
    return {
        currencySymbol: config.currencySymbol || '$',
        startBalance: config.startBalance || 1000,
        maxBalance: config.maxBalance || { cash: null, bank: null },
        moneyAuditLog: config.moneyAuditLog || { enabled: false, channelId: null },
        roleIncome: config.roleIncome || [],
        commandCooldowns: config.commandCooldowns || {
            work: 3600000,
            slut: 1800000,
            crime: 7200000,
            rob: 10800000
        },
        fineAmounts: config.fineAmounts || {
            rob: { min: 100, max: 500 },
            crime: { min: 200, max: 600 }
        },
        failRates: config.failRates || { rob: 65, crime: 50 },
        chatMoney: config.chatMoney || {
            enabled: false,
            minAmount: 1,
            maxAmount: 10,
            cooldown: 60000,
            enabledChannels: [],
            disabledChannels: []
        },
        gameCooldowns: config.gameCooldowns || { maxUsages: 0, duration: 0 },
        slotMachineSymbols: config.slotMachineSymbols || [],
        cockfightWinChance: config.cockfightWinChance || { start: 50, max: 85 },
        defaultMinBet: config.defaultMinBet || 10,
        defaultMaxBet: config.defaultMaxBet || 1000000
    };
}

module.exports = {
    // Currency
    setCurrencySymbol,
    getCurrencySymbol,
    
    // Balance config
    setStartBalance,
    setMaxBalance,
    
    // Audit logging
    setMoneyAuditLog,
    
    // Money management
    addMoney,
    removeMoney,
    addMoneyToRole,
    removeMoneyFromRole,
    resetUserMoney,
    resetEconomy,
    getEconomyStats,
    
    // Role income
    addRoleIncome,
    removeRoleIncome,
    getRoleIncome,
    
    // Cooldowns
    setCommandCooldown,
    
    // Fine & fail rates
    setFineAmount,
    setFailRate,
    
    // Chat money
    setChatMoneyAmount,
    setChatMoneyChannels,
    setChatMoneyCooldown,
    
    // Game config
    setBetLimit,
    setGameCooldown,
    
    // Slot machine
    addSlotMachineSymbol,
    removeSlotMachineSymbol,
    getSlotMachineSymbols,
    
    // Cockfight
    setCockfightWinChance,
    getCockfightWinChance,
    
    // Full config
    getEconomyConfig
};
