/**
 * Role Income Scheduler
 * 
 * Handles automatic payouts for role-based income.
 * Runs periodically to check and distribute role income.
 */

const GuildConfig = require('../models/GuildConfig');
const Balance = require('../web/models/Balance');
const AuditLog = require('../models/AuditLog');

// Store interval references for cleanup
const schedulerIntervals = new Map();

/**
 * Initialize the role income scheduler for a Discord client
 * @param {Client} client - Discord.js client
 */
function init(client) {
    if (!client) {
        console.error('❌ Role Income Scheduler: No client provided');
        return;
    }

    // Check every minute for role income payouts
    const interval = setInterval(async () => {
        await processRoleIncome(client);
    }, 60000); // Check every minute

    schedulerIntervals.set('main', interval);
    console.log('💰 Role Income Scheduler initialized');
}

/**
 * Process role income for all guilds
 * @param {Client} client - Discord.js client
 */
async function processRoleIncome(client) {
    const now = new Date();

    try {
        // Get all guilds with role income configured
        const configs = await GuildConfig.find({
            'roleIncome.0': { $exists: true }
        });

        for (const config of configs) {
            try {
                const guild = client.guilds.cache.get(config.guildId);
                if (!guild) continue;

                for (let i = 0; i < config.roleIncome.length; i++) {
                    const roleIncome = config.roleIncome[i];
                    const lastPayout = roleIncome.lastPayout ? new Date(roleIncome.lastPayout) : new Date(0);
                    
                    // Check if it's time for payout
                    if (now.getTime() - lastPayout.getTime() < roleIncome.interval) {
                        continue; // Not yet time
                    }

                    // Process payout for this role
                    const result = await processRolePayout(guild, roleIncome, config.currencySymbol || '$');
                    
                    if (result.success && result.affected > 0) {
                        // Update last payout time
                        config.roleIncome[i].lastPayout = now;
                        await config.save();

                        // Send announcement if configured
                        if (roleIncome.channelId) {
                            const channel = guild.channels.cache.get(roleIncome.channelId);
                            if (channel) {
                                const role = guild.roles.cache.get(roleIncome.roleId);
                                const message = roleIncome.message || 
                                    `💰 **Role Income Payout!**\n${result.affected} members with ${role?.name || 'Unknown Role'} received ${config.currencySymbol || '$'}${roleIncome.amount} ${roleIncome.type}!`;
                                
                                await channel.send(message).catch(() => {});
                            }
                        }

                        // Log the payout
                        await AuditLog.log({
                            guildId: config.guildId,
                            action: 'BALANCE_ADD',
                            category: 'economy',
                            performedBy: { userId: client.user.id, isBot: true, source: 'system' },
                            target: { type: 'role', id: roleIncome.roleId },
                            newValue: { amount: roleIncome.amount, type: roleIncome.type, affected: result.affected },
                            reason: 'Scheduled role income payout'
                        });
                    }
                }
            } catch (guildError) {
                console.error(`Role income error for guild ${config.guildId}:`, guildError.message);
            }
        }
    } catch (error) {
        console.error('Role income scheduler error:', error.message);
    }
}

/**
 * Process payout for a single role (GUILD-SCOPED)
 * @param {Guild} guild - Discord.js Guild
 * @param {Object} roleIncome - Role income configuration
 * @param {string} currencySymbol - Currency symbol
 */
async function processRolePayout(guild, roleIncome, currencySymbol) {
    const role = guild.roles.cache.get(roleIncome.roleId);
    if (!role) {
        return { success: false, message: 'Role not found', affected: 0 };
    }

    const guildId = guild.id;
    const members = role.members;
    let affected = 0;

    for (const [memberId, member] of members) {
        if (member.user.bot) continue;

        try {
            const balance = await Balance.getOrCreate(guildId, memberId);
            balance[roleIncome.type] += roleIncome.amount;
            await balance.save();
            affected++;
        } catch (err) {
            // Continue with other members if one fails
            console.error(`Failed to pay role income to ${memberId}:`, err.message);
        }
    }

    return { success: true, affected, roleName: role.name };
}

/**
 * Manually trigger a role income payout
 * @param {Guild} guild - Discord.js Guild
 * @param {string} roleId - Role ID to pay
 */
async function triggerRolePayout(guild, roleId) {
    const config = await GuildConfig.getOrCreate(guild.id);
    const roleIncome = config.roleIncome.find(ri => ri.roleId === roleId);
    
    if (!roleIncome) {
        return { success: false, message: 'No role income configured for this role' };
    }

    return processRolePayout(guild, roleIncome, config.currencySymbol || '$');
}

/**
 * Get next payout time for a role
 * @param {string} guildId 
 * @param {string} roleId 
 */
async function getNextPayoutTime(guildId, roleId) {
    const config = await GuildConfig.getOrCreate(guildId);
    const roleIncome = config.roleIncome.find(ri => ri.roleId === roleId);
    
    if (!roleIncome) return null;

    const lastPayout = roleIncome.lastPayout ? new Date(roleIncome.lastPayout) : new Date(0);
    return new Date(lastPayout.getTime() + roleIncome.interval);
}

/**
 * Shutdown the scheduler
 */
function shutdown() {
    for (const [key, interval] of schedulerIntervals) {
        clearInterval(interval);
    }
    schedulerIntervals.clear();
    console.log('💰 Role Income Scheduler shutdown');
}

module.exports = {
    init,
    processRoleIncome,
    triggerRolePayout,
    getNextPayoutTime,
    shutdown
};
