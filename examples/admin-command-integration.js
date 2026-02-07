/**
 * Example: Admin Command Integration with Game Management System
 * 
 * This file demonstrates how to create admin commands that work with
 * both Discord and the web panel through the Game Management System.
 */

const services = require('../services');

/**
 * Handle game toggle command
 * Usage: !togglegame <gameId> [on|off]
 */
async function handleToggleGameCommand(message, args) {
    const guildId = message.guild?.id;
    const userId = message.author.id;
    
    // Validate admin permission
    const validation = await services.CommandValidator.admin({
        guildId,
        userId,
        channelId: message.channel.id,
        member: message.member
    });
    
    if (!validation.valid) {
        return message.reply('❌ You need admin permissions to use this command.');
    }
    
    // Parse arguments
    const gameId = args[0]?.toLowerCase();
    const action = args[1]?.toLowerCase();
    
    if (!gameId) {
        return message.reply('Usage: `!togglegame <gameId> [on|off]`');
    }
    
    // Validate game exists
    if (!services.GameRegistry.has(gameId)) {
        const availableGames = services.GameRegistry.list().map(g => g.id).join(', ');
        return message.reply(`❌ Unknown game: ${gameId}\nAvailable games: ${availableGames}`);
    }
    
    // Determine new state
    const currentConfig = await services.ConfigResolver.getGameConfig(guildId, gameId);
    const newEnabled = action === 'on' ? true : action === 'off' ? false : !currentConfig.enabled;
    
    // Update configuration
    try {
        await services.ConfigResolver.updateGameConfig(guildId, gameId, { enabled: newEnabled });
        
        // Log the action
        await services.AuditService.logGameChange({
            guildId,
            gameId,
            changes: { enabled: newEnabled },
            performedBy: {
                id: userId,
                name: message.author.username
            },
            source: 'discord'
        });
        
        const game = services.GameRegistry.get(gameId);
        return message.reply(`✅ ${game.name} has been ${newEnabled ? 'enabled' : 'disabled'}.`);
        
    } catch (error) {
        console.error('Toggle game error:', error);
        return message.reply('❌ Failed to update game configuration.');
    }
}

/**
 * Handle pause all games command
 * Usage: !pausegames [reason]
 */
async function handlePauseGamesCommand(message, args) {
    const guildId = message.guild?.id;
    const userId = message.author.id;
    
    // Validate admin permission
    const validation = await services.CommandValidator.admin({
        guildId,
        userId,
        channelId: message.channel.id,
        member: message.member
    });
    
    if (!validation.valid) {
        return message.reply('❌ You need admin permissions to use this command.');
    }
    
    const reason = args.join(' ') || 'Paused by admin';
    
    try {
        await services.ConfigResolver.updateConfig(guildId, {
            'economy.paused': true,
            'economy.pauseReason': reason
        });
        
        await services.AuditService.logConfigChange({
            guildId,
            path: 'economy.paused',
            oldValue: false,
            newValue: true,
            performedBy: {
                id: userId,
                name: message.author.username
            },
            source: 'discord'
        });
        
        return message.reply(`⏸️ All games have been paused.\nReason: ${reason}`);
        
    } catch (error) {
        console.error('Pause games error:', error);
        return message.reply('❌ Failed to pause games.');
    }
}

/**
 * Handle resume games command
 * Usage: !resumegames
 */
async function handleResumeGamesCommand(message) {
    const guildId = message.guild?.id;
    const userId = message.author.id;
    
    const validation = await services.CommandValidator.admin({
        guildId,
        userId,
        channelId: message.channel.id,
        member: message.member
    });
    
    if (!validation.valid) {
        return message.reply('❌ You need admin permissions to use this command.');
    }
    
    try {
        await services.ConfigResolver.updateConfig(guildId, {
            'economy.paused': false,
            'economy.pauseReason': ''
        });
        
        await services.AuditService.logConfigChange({
            guildId,
            path: 'economy.paused',
            oldValue: true,
            newValue: false,
            performedBy: {
                id: userId,
                name: message.author.username
            },
            source: 'discord'
        });
        
        return message.reply('▶️ Games have been resumed!');
        
    } catch (error) {
        console.error('Resume games error:', error);
        return message.reply('❌ Failed to resume games.');
    }
}

/**
 * Handle ban user command
 * Usage: !casinoban <userId> [duration] [reason]
 * Duration: 1h, 6h, 1d, 7d, 30d, perm
 */
async function handleBanUserCommand(message, args) {
    const guildId = message.guild?.id;
    const userId = message.author.id;
    
    const validation = await services.CommandValidator.manager({
        guildId,
        userId,
        channelId: message.channel.id,
        member: message.member
    });
    
    if (!validation.valid) {
        return message.reply('❌ You need manager permissions to ban users.');
    }
    
    const targetId = args[0]?.replace(/[<@!>]/g, '');
    const durationStr = args[1]?.toLowerCase() || 'perm';
    const reason = args.slice(2).join(' ') || 'No reason provided';
    
    if (!targetId) {
        return message.reply('Usage: `!casinoban <userId> [duration] [reason]`');
    }
    
    // Parse duration
    const durations = {
        '1h': 3600,
        '6h': 21600,
        '1d': 86400,
        '7d': 604800,
        '30d': 2592000,
        'perm': 0
    };
    const duration = durations[durationStr] || 0;
    
    try {
        const config = await services.ConfigResolver.getConfig(guildId);
        
        // Add ban to config
        const expiresAt = duration > 0 ? new Date(Date.now() + duration * 1000) : null;
        
        config.bannedUsers.push({
            odId: targetId,
            reason,
            bannedAt: new Date(),
            expiresAt,
            bannedBy: userId
        });
        
        await config.save();
        services.ConfigResolver.invalidateCache(guildId);
        
        // Log to audit
        await services.AuditService.logModeration({
            guildId,
            action: 'ban_user',
            targetId,
            performedBy: {
                id: userId,
                name: message.author.username
            },
            details: { reason, duration, expiresAt }
        });
        
        const expireText = duration > 0 
            ? `for ${durationStr}` 
            : 'permanently';
        
        return message.reply(`🚫 <@${targetId}> has been banned from the casino ${expireText}.\nReason: ${reason}`);
        
    } catch (error) {
        console.error('Ban user error:', error);
        return message.reply('❌ Failed to ban user.');
    }
}

/**
 * Handle unban user command
 * Usage: !casinounban <userId>
 */
async function handleUnbanUserCommand(message, args) {
    const guildId = message.guild?.id;
    const userId = message.author.id;
    
    const validation = await services.CommandValidator.manager({
        guildId,
        userId,
        channelId: message.channel.id,
        member: message.member
    });
    
    if (!validation.valid) {
        return message.reply('❌ You need manager permissions to unban users.');
    }
    
    const targetId = args[0]?.replace(/[<@!>]/g, '');
    
    if (!targetId) {
        return message.reply('Usage: `!casinounban <userId>`');
    }
    
    try {
        const config = await services.ConfigResolver.getConfig(guildId);
        
        const banIndex = config.bannedUsers.findIndex(b => b.odId === targetId);
        if (banIndex === -1) {
            return message.reply('❌ User is not banned from the casino.');
        }
        
        config.bannedUsers.splice(banIndex, 1);
        await config.save();
        services.ConfigResolver.invalidateCache(guildId);
        
        // Log to audit
        await services.AuditService.logModeration({
            guildId,
            action: 'unban_user',
            targetId,
            performedBy: {
                id: userId,
                name: message.author.username
            }
        });
        
        return message.reply(`✅ <@${targetId}> has been unbanned from the casino.`);
        
    } catch (error) {
        console.error('Unban user error:', error);
        return message.reply('❌ Failed to unban user.');
    }
}

/**
 * Handle set bet limits command
 * Usage: !setbetlimits <gameId> <min> <max>
 */
async function handleSetBetLimitsCommand(message, args) {
    const guildId = message.guild?.id;
    const userId = message.author.id;
    
    const validation = await services.CommandValidator.admin({
        guildId,
        userId,
        channelId: message.channel.id,
        member: message.member
    });
    
    if (!validation.valid) {
        return message.reply('❌ You need admin permissions to set bet limits.');
    }
    
    const gameId = args[0]?.toLowerCase();
    const minBet = parseInt(args[1]);
    const maxBet = parseInt(args[2]);
    
    if (!gameId || isNaN(minBet) || isNaN(maxBet)) {
        return message.reply('Usage: `!setbetlimits <gameId> <min> <max>`');
    }
    
    if (!services.GameRegistry.has(gameId)) {
        return message.reply(`❌ Unknown game: ${gameId}`);
    }
    
    if (minBet < 0 || maxBet < minBet) {
        return message.reply('❌ Invalid bet limits. Max must be greater than min.');
    }
    
    try {
        const oldConfig = await services.ConfigResolver.getGameConfig(guildId, gameId);
        
        await services.ConfigResolver.updateGameConfig(guildId, gameId, {
            limits: { minBet, maxBet }
        });
        
        await services.AuditService.logGameChange({
            guildId,
            gameId,
            changes: {
                'limits.minBet': { old: oldConfig.limits?.minBet, new: minBet },
                'limits.maxBet': { old: oldConfig.limits?.maxBet, new: maxBet }
            },
            performedBy: {
                id: userId,
                name: message.author.username
            },
            source: 'discord'
        });
        
        const game = services.GameRegistry.get(gameId);
        return message.reply(`✅ ${game.name} bet limits set to ${minBet.toLocaleString()} - ${maxBet.toLocaleString()} coins.`);
        
    } catch (error) {
        console.error('Set bet limits error:', error);
        return message.reply('❌ Failed to update bet limits.');
    }
}

/**
 * Handle blacklist channel command
 * Usage: !blacklistchannel [channelId]
 */
async function handleBlacklistChannelCommand(message, args) {
    const guildId = message.guild?.id;
    const userId = message.author.id;
    
    const validation = await services.CommandValidator.admin({
        guildId,
        userId,
        channelId: message.channel.id,
        member: message.member
    });
    
    if (!validation.valid) {
        return message.reply('❌ You need admin permissions to blacklist channels.');
    }
    
    const targetChannelId = args[0]?.replace(/[<#>]/g, '') || message.channel.id;
    
    try {
        const config = await services.ConfigResolver.getConfig(guildId);
        
        if (config.blacklistedChannels.includes(targetChannelId)) {
            // Remove from blacklist
            config.blacklistedChannels = config.blacklistedChannels.filter(id => id !== targetChannelId);
            await config.save();
            services.ConfigResolver.invalidateCache(guildId);
            
            await services.AuditService.log({
                guildId,
                category: 'channel',
                action: 'remove_blacklist',
                target: targetChannelId,
                performedBy: {
                    id: userId,
                    name: message.author.username
                }
            });
            
            return message.reply(`✅ <#${targetChannelId}> has been removed from the blacklist.`);
        } else {
            // Add to blacklist
            config.blacklistedChannels.push(targetChannelId);
            await config.save();
            services.ConfigResolver.invalidateCache(guildId);
            
            await services.AuditService.log({
                guildId,
                category: 'channel',
                action: 'add_blacklist',
                target: targetChannelId,
                performedBy: {
                    id: userId,
                    name: message.author.username
                }
            });
            
            return message.reply(`🚫 <#${targetChannelId}> has been blacklisted. Bot commands won't work there.`);
        }
        
    } catch (error) {
        console.error('Blacklist channel error:', error);
        return message.reply('❌ Failed to update channel blacklist.');
    }
}

/**
 * Handle view config command
 * Usage: !casinoconfig
 */
async function handleViewConfigCommand(message) {
    const guildId = message.guild?.id;
    const userId = message.author.id;
    
    const validation = await services.CommandValidator.manager({
        guildId,
        userId,
        channelId: message.channel.id,
        member: message.member
    });
    
    if (!validation.valid) {
        return message.reply('❌ You need manager permissions to view config.');
    }
    
    try {
        const config = await services.ConfigResolver.getConfig(guildId);
        const games = services.GameRegistry.list();
        
        const enabledGames = games.filter(g => {
            const gameConfig = config.games?.get(g.id);
            return gameConfig?.enabled ?? g.defaults.enabled;
        });
        
        const embed = {
            title: '🎰 Casino Configuration',
            color: 0x6366f1,
            fields: [
                {
                    name: 'Status',
                    value: config.enabled ? '✅ Enabled' : '❌ Disabled',
                    inline: true
                },
                {
                    name: 'Games Paused',
                    value: config.economy?.paused ? '⏸️ Yes' : '▶️ No',
                    inline: true
                },
                {
                    name: 'Prefix',
                    value: `\`${config.prefix || '!'}\``,
                    inline: true
                },
                {
                    name: 'Default Bet Limits',
                    value: `${config.economy?.defaultBetLimits?.min?.toLocaleString() || 10} - ${config.economy?.defaultBetLimits?.max?.toLocaleString() || 100000}`,
                    inline: true
                },
                {
                    name: 'Daily Amount',
                    value: config.economy?.dailyAmount?.toLocaleString() || '1000',
                    inline: true
                },
                {
                    name: 'Currency',
                    value: `${config.economy?.currencySymbol || '🪙'} ${config.economy?.currencyName || 'coins'}`,
                    inline: true
                },
                {
                    name: `Games (${enabledGames.length}/${games.length})`,
                    value: games.map(g => {
                        const gameConfig = config.games?.get(g.id);
                        const enabled = gameConfig?.enabled ?? g.defaults.enabled;
                        return `${enabled ? '✅' : '❌'} ${g.name}`;
                    }).join('\n') || 'No games configured',
                    inline: false
                },
                {
                    name: 'Blacklisted Channels',
                    value: config.blacklistedChannels?.length 
                        ? config.blacklistedChannels.map(id => `<#${id}>`).join(', ')
                        : 'None',
                    inline: false
                }
            ],
            footer: {
                text: 'Use the web panel for advanced configuration'
            }
        };
        
        return message.reply({ embeds: [embed] });
        
    } catch (error) {
        console.error('View config error:', error);
        return message.reply('❌ Failed to retrieve configuration.');
    }
}

module.exports = {
    handleToggleGameCommand,
    handlePauseGamesCommand,
    handleResumeGamesCommand,
    handleBanUserCommand,
    handleUnbanUserCommand,
    handleSetBetLimitsCommand,
    handleBlacklistChannelCommand,
    handleViewConfigCommand
};
