/**
 * Game Management System - Admin Commands
 * 
 * Commands for managing server configuration, games, channels, and users.
 * All commands require appropriate permission levels.
 */

const { EmbedBuilder, PermissionFlagsBits } = require('discord.js');

// Import services (will be initialized after bot starts)
let services = null;

/**
 * Initialize the command module with services
 */
function initServices() {
    if (!services) {
        try {
            services = require('../../services');
        } catch (err) {
            console.error('Failed to load services:', err.message);
        }
    }
    return services;
}

/**
 * Command definitions
 */
const commands = {
    // ==================== SETUP COMMANDS ====================
    
    /**
     * Initial setup wizard
     */
    casinosetup: {
        description: 'Run the initial casino setup wizard',
        usage: '!casinosetup',
        permissions: ['ADMINISTRATOR'],
        async execute(message, args) {
            const srv = initServices();
            if (!srv?.ConfigResolver) {
                return message.reply('❌ Services not initialized. Please try again later.');
            }

            const guildId = message.guild.id;
            
            try {
                // Get or create config
                const config = await srv.ConfigResolver.getConfig(guildId);
                
                const embed = new EmbedBuilder()
                    .setTitle('🎰 Casino Setup Wizard')
                    .setColor(0x6366f1)
                    .setDescription('Welcome! Your casino is being configured...')
                    .addFields(
                        { name: '✅ Configuration Created', value: 'Server config has been initialized', inline: false },
                        { name: '📋 Current Settings', value: [
                            `**Prefix:** \`${config.prefix || '!'}\``,
                            `**Status:** ${config.enabled ? '✅ Enabled' : '❌ Disabled'}`,
                            `**Games Paused:** ${config.economy?.paused ? 'Yes' : 'No'}`
                        ].join('\n'), inline: false },
                        { name: '🎮 Next Steps', value: [
                            '`!casinoconfig` - View full configuration',
                            '`!setprefix <prefix>` - Change command prefix',
                            '`!togglegame <game>` - Enable/disable games',
                            '`!setbetlimits <min> <max>` - Set betting limits',
                            '`!casinochannel` - Set casino channel'
                        ].join('\n'), inline: false }
                    )
                    .setFooter({ text: 'Use !casinohelp for all commands' });

                // Log setup
                if (srv.AuditService) {
                    await srv.AuditService.log({
                        guildId,
                        category: 'config',
                        action: 'setup_wizard',
                        performedBy: {
                            id: message.author.id,
                            name: message.author.username
                        },
                        source: 'discord'
                    });
                }

                return message.reply({ embeds: [embed] });
            } catch (error) {
                console.error('Setup error:', error);
                return message.reply('❌ Failed to run setup. Please try again.');
            }
        }
    },

    /**
     * View current configuration
     */
    casinoconfig: {
        description: 'View current casino configuration',
        usage: '!casinoconfig',
        permissions: ['MANAGE_GUILD'],
        async execute(message, args) {
            const srv = initServices();
            if (!srv?.ConfigResolver) {
                return message.reply('❌ Services not initialized.');
            }

            const guildId = message.guild.id;

            try {
                const config = await srv.ConfigResolver.getConfig(guildId);
                const games = srv.GameRegistry?.list() || [];

                // Count enabled games
                const enabledGames = games.filter(g => {
                    const gameConfig = config.games?.get?.(g.id);
                    return gameConfig?.enabled ?? g.defaults?.enabled ?? true;
                });

                const embed = new EmbedBuilder()
                    .setTitle('🎰 Casino Configuration')
                    .setColor(0x6366f1)
                    .addFields(
                        { 
                            name: '⚙️ General', 
                            value: [
                                `**Status:** ${config.enabled !== false ? '✅ Enabled' : '❌ Disabled'}`,
                                `**Prefix:** \`${config.prefix || '!'}\``,
                                `**Games Paused:** ${config.economy?.paused ? '⏸️ Yes' : '▶️ No'}`
                            ].join('\n'), 
                            inline: true 
                        },
                        { 
                            name: '💰 Economy', 
                            value: [
                                `**Currency:** ${config.economy?.currencySymbol || '🪙'} ${config.economy?.currencyName || 'coins'}`,
                                `**Daily:** ${(config.economy?.dailyAmount || 1000).toLocaleString()}`,
                                `**Starting:** ${(config.economy?.startingBalance || 500).toLocaleString()}`
                            ].join('\n'), 
                            inline: true 
                        },
                        { 
                            name: '🎲 Bet Limits', 
                            value: [
                                `**Min:** ${(config.economy?.defaultBetLimits?.min || 10).toLocaleString()}`,
                                `**Max:** ${(config.economy?.defaultBetLimits?.max || 100000).toLocaleString()}`
                            ].join('\n'), 
                            inline: true 
                        },
                        { 
                            name: `🎮 Games (${enabledGames.length}/${games.length})`, 
                            value: games.length > 0 
                                ? games.map(g => {
                                    const gc = config.games?.get?.(g.id);
                                    const enabled = gc?.enabled ?? g.defaults?.enabled ?? true;
                                    return `${enabled ? '✅' : '❌'} ${g.name}`;
                                }).join('\n')
                                : 'No games registered',
                            inline: false 
                        },
                        { 
                            name: '🚫 Blacklisted Channels', 
                            value: config.blacklistedChannels?.length 
                                ? config.blacklistedChannels.slice(0, 5).map(id => `<#${id}>`).join(', ') + 
                                  (config.blacklistedChannels.length > 5 ? ` +${config.blacklistedChannels.length - 5} more` : '')
                                : 'None',
                            inline: false 
                        }
                    )
                    .setFooter({ text: 'Use the web panel for advanced configuration' });

                return message.reply({ embeds: [embed] });
            } catch (error) {
                console.error('Config view error:', error);
                return message.reply('❌ Failed to load configuration.');
            }
        }
    },

    // ==================== PREFIX & BASIC SETTINGS ====================

    /**
     * Set command prefix
     */
    setprefix: {
        description: 'Set the bot command prefix',
        usage: '!setprefix <prefix>',
        permissions: ['ADMINISTRATOR'],
        async execute(message, args) {
            const srv = initServices();
            if (!srv?.ConfigResolver) return message.reply('❌ Services not initialized.');

            const newPrefix = args[0];
            if (!newPrefix || newPrefix.length > 5) {
                return message.reply('❌ Please provide a prefix (max 5 characters). Usage: `!setprefix <prefix>`');
            }

            try {
                const oldConfig = await srv.ConfigResolver.getConfig(message.guild.id);
                const oldPrefix = oldConfig.prefix || '!';

                await srv.ConfigResolver.updateConfig(message.guild.id, { prefix: newPrefix });

                if (srv.AuditService) {
                    await srv.AuditService.logConfigChange({
                        guildId: message.guild.id,
                        path: 'prefix',
                        oldValue: oldPrefix,
                        newValue: newPrefix,
                        performedBy: { id: message.author.id, name: message.author.username },
                        source: 'discord'
                    });
                }

                return message.reply(`✅ Prefix changed from \`${oldPrefix}\` to \`${newPrefix}\``);
            } catch (error) {
                console.error('Set prefix error:', error);
                return message.reply('❌ Failed to update prefix.');
            }
        }
    },

    /**
     * Toggle bot on/off
     */
    casinotoggle: {
        description: 'Enable or disable the casino bot',
        usage: '!casinotoggle [on|off]',
        permissions: ['ADMINISTRATOR'],
        async execute(message, args) {
            const srv = initServices();
            if (!srv?.ConfigResolver) return message.reply('❌ Services not initialized.');

            try {
                const config = await srv.ConfigResolver.getConfig(message.guild.id);
                const currentState = config.enabled !== false;
                const newState = args[0] === 'on' ? true : args[0] === 'off' ? false : !currentState;

                await srv.ConfigResolver.updateConfig(message.guild.id, { enabled: newState });

                if (srv.AuditService) {
                    await srv.AuditService.logConfigChange({
                        guildId: message.guild.id,
                        path: 'enabled',
                        oldValue: currentState,
                        newValue: newState,
                        performedBy: { id: message.author.id, name: message.author.username },
                        source: 'discord'
                    });
                }

                return message.reply(`${newState ? '✅' : '❌'} Casino bot has been ${newState ? 'enabled' : 'disabled'}.`);
            } catch (error) {
                console.error('Toggle error:', error);
                return message.reply('❌ Failed to toggle casino.');
            }
        }
    },

    // ==================== GAME MANAGEMENT ====================

    /**
     * List all games
     */
    games: {
        description: 'List all available games',
        usage: '!games',
        permissions: [],
        async execute(message, args) {
            const srv = initServices();
            if (!srv?.GameRegistry) return message.reply('❌ Services not initialized.');

            try {
                const games = srv.GameRegistry.list();
                const config = await srv.ConfigResolver?.getConfig(message.guild.id);

                const embed = new EmbedBuilder()
                    .setTitle('🎮 Available Games')
                    .setColor(0x6366f1)
                    .setDescription(games.map(g => {
                        const gc = config?.games?.get?.(g.id);
                        const enabled = gc?.enabled ?? g.defaults?.enabled ?? true;
                        const icon = getGameIcon(g.id);
                        return `${icon} **${g.name}** ${enabled ? '✅' : '❌'}\n└ ${g.description || 'No description'}`;
                    }).join('\n\n') || 'No games available')
                    .setFooter({ text: 'Use !togglegame <name> to enable/disable' });

                return message.reply({ embeds: [embed] });
            } catch (error) {
                console.error('Games list error:', error);
                return message.reply('❌ Failed to list games.');
            }
        }
    },

    /**
     * Toggle a game on/off
     */
    togglegame: {
        description: 'Enable or disable a game',
        usage: '!togglegame <gameId> [on|off]',
        permissions: ['ADMINISTRATOR'],
        async execute(message, args) {
            const srv = initServices();
            if (!srv?.ConfigResolver || !srv?.GameRegistry) {
                return message.reply('❌ Services not initialized.');
            }

            const gameId = args[0]?.toLowerCase();
            if (!gameId) {
                const games = srv.GameRegistry.list().map(g => g.id).join(', ');
                return message.reply(`❌ Please specify a game. Available: ${games}`);
            }

            if (!srv.GameRegistry.has(gameId)) {
                const games = srv.GameRegistry.list().map(g => g.id).join(', ');
                return message.reply(`❌ Unknown game: ${gameId}\nAvailable: ${games}`);
            }

            try {
                const config = await srv.ConfigResolver.getConfig(message.guild.id);
                const currentConfig = config.games?.get?.(gameId) || {};
                const currentState = currentConfig.enabled ?? true;
                const newState = args[1] === 'on' ? true : args[1] === 'off' ? false : !currentState;

                await srv.ConfigResolver.updateGameConfig(message.guild.id, gameId, { enabled: newState });

                const game = srv.GameRegistry.get(gameId);

                if (srv.AuditService) {
                    await srv.AuditService.logGameChange({
                        guildId: message.guild.id,
                        gameId,
                        changes: { enabled: newState },
                        performedBy: { id: message.author.id, name: message.author.username },
                        source: 'discord'
                    });
                }

                return message.reply(`${getGameIcon(gameId)} **${game.name}** has been ${newState ? '✅ enabled' : '❌ disabled'}.`);
            } catch (error) {
                console.error('Toggle game error:', error);
                return message.reply('❌ Failed to toggle game.');
            }
        }
    },

    /**
     * Pause/resume all games
     */
    pausegames: {
        description: 'Pause all games',
        usage: '!pausegames [reason]',
        permissions: ['ADMINISTRATOR'],
        async execute(message, args) {
            const srv = initServices();
            if (!srv?.ConfigResolver) return message.reply('❌ Services not initialized.');

            const reason = args.join(' ') || 'Paused by admin';

            try {
                await srv.ConfigResolver.updateConfig(message.guild.id, {
                    'economy.paused': true,
                    'economy.pauseReason': reason
                });

                if (srv.AuditService) {
                    await srv.AuditService.logConfigChange({
                        guildId: message.guild.id,
                        path: 'economy.paused',
                        oldValue: false,
                        newValue: true,
                        performedBy: { id: message.author.id, name: message.author.username },
                        source: 'discord'
                    });
                }

                return message.reply(`⏸️ All games have been **paused**.\nReason: ${reason}`);
            } catch (error) {
                console.error('Pause games error:', error);
                return message.reply('❌ Failed to pause games.');
            }
        }
    },

    resumegames: {
        description: 'Resume all games',
        usage: '!resumegames',
        permissions: ['ADMINISTRATOR'],
        async execute(message, args) {
            const srv = initServices();
            if (!srv?.ConfigResolver) return message.reply('❌ Services not initialized.');

            try {
                await srv.ConfigResolver.updateConfig(message.guild.id, {
                    'economy.paused': false,
                    'economy.pauseReason': ''
                });

                if (srv.AuditService) {
                    await srv.AuditService.logConfigChange({
                        guildId: message.guild.id,
                        path: 'economy.paused',
                        oldValue: true,
                        newValue: false,
                        performedBy: { id: message.author.id, name: message.author.username },
                        source: 'discord'
                    });
                }

                return message.reply('▶️ All games have been **resumed**!');
            } catch (error) {
                console.error('Resume games error:', error);
                return message.reply('❌ Failed to resume games.');
            }
        }
    },

    // ==================== BET LIMITS ====================

    /**
     * Set global bet limits
     */
    setbetlimits: {
        description: 'Set default bet limits',
        usage: '!setbetlimits <min> <max>',
        permissions: ['ADMINISTRATOR'],
        async execute(message, args) {
            const srv = initServices();
            if (!srv?.ConfigResolver) return message.reply('❌ Services not initialized.');

            const min = parseInt(args[0]);
            const max = parseInt(args[1]);

            if (isNaN(min) || isNaN(max)) {
                return message.reply('❌ Usage: `!setbetlimits <min> <max>`\nExample: `!setbetlimits 10 100000`');
            }

            if (min < 1 || max < min) {
                return message.reply('❌ Invalid limits. Min must be at least 1 and max must be greater than min.');
            }

            try {
                await srv.ConfigResolver.updateConfig(message.guild.id, {
                    'economy.defaultBetLimits.min': min,
                    'economy.defaultBetLimits.max': max
                });

                if (srv.AuditService) {
                    await srv.AuditService.logConfigChange({
                        guildId: message.guild.id,
                        path: 'economy.defaultBetLimits',
                        newValue: { min, max },
                        performedBy: { id: message.author.id, name: message.author.username },
                        source: 'discord'
                    });
                }

                return message.reply(`✅ Default bet limits set to **${min.toLocaleString()}** - **${max.toLocaleString()}** coins.`);
            } catch (error) {
                console.error('Set bet limits error:', error);
                return message.reply('❌ Failed to update bet limits.');
            }
        }
    },

    /**
     * Set game-specific bet limits
     */
    setgamelimits: {
        description: 'Set bet limits for a specific game',
        usage: '!setgamelimits <game> <min> <max>',
        permissions: ['ADMINISTRATOR'],
        async execute(message, args) {
            const srv = initServices();
            if (!srv?.ConfigResolver || !srv?.GameRegistry) {
                return message.reply('❌ Services not initialized.');
            }

            const gameId = args[0]?.toLowerCase();
            const min = parseInt(args[1]);
            const max = parseInt(args[2]);

            // If no args, show current game limits
            if (!gameId) {
                const config = await srv.ConfigResolver.getConfig(message.guild.id);
                const games = srv.GameRegistry.getAll();
                const globalMin = config.economy?.defaultBetLimits?.min || 10;
                const globalMax = config.economy?.defaultBetLimits?.max || 100000;
                
                const lines = games.map(g => {
                    const gameConfig = config.games?.get?.(g.id) || {};
                    const gMin = gameConfig.minBet ?? globalMin;
                    const gMax = gameConfig.maxBet ?? globalMax;
                    const status = gameConfig.enabled === false ? '❌' : '✅';
                    return `${status} **${g.name}** (\`${g.id}\`): ${gMin.toLocaleString()} - ${gMax.toLocaleString()}`;
                });
                
                const embed = new EmbedBuilder()
                    .setColor('#3498db')
                    .setTitle('🎰 Game Bet Limits')
                    .setDescription(`**Global Default:** ${globalMin.toLocaleString()} - ${globalMax.toLocaleString()}\n\n${lines.join('\n')}`)
                    .setFooter({ text: 'Usage: !setgamelimits <game> <min> <max>' });
                
                return message.reply({ embeds: [embed] });
            }

            if (isNaN(min) || isNaN(max)) {
                const games = srv.GameRegistry.getAll();
                return message.reply(`❌ Usage: \`!setgamelimits <game> <min> <max>\`\n\n**Available games:** ${games.map(g => `\`${g.id}\``).join(', ')}`);
            }

            if (!srv.GameRegistry.has(gameId)) {
                const games = srv.GameRegistry.getAll();
                return message.reply(`❌ Unknown game: \`${gameId}\`\n\n**Available games:** ${games.map(g => `\`${g.id}\``).join(', ')}`);
            }

            if (min < 1 || max < min) {
                return message.reply('❌ Invalid limits. Min must be at least 1 and max must be greater than min.');
            }

            try {
                await srv.ConfigResolver.updateGameConfig(message.guild.id, gameId, {
                    minBet: min,
                    maxBet: max
                });

                const game = srv.GameRegistry.get(gameId);

                if (srv.AuditService) {
                    await srv.AuditService.logGameChange({
                        guildId: message.guild.id,
                        gameId,
                        changes: { limits: { minBet: min, maxBet: max } },
                        performedBy: { id: message.author.id, name: message.author.username },
                        source: 'discord'
                    });
                }

                return message.reply(`✅ **${game.name}** bet limits set to **${min.toLocaleString()}** - **${max.toLocaleString()}** coins.`);
            } catch (error) {
                console.error('Set game limits error:', error);
                return message.reply('❌ Failed to update game limits.');
            }
        }
    },

    /**
     * View/set a specific game's full configuration
     */
    gameconfig: {
        description: 'View or modify a specific game configuration',
        usage: '!gameconfig <game> [setting] [value]',
        permissions: ['ADMINISTRATOR'],
        async execute(message, args) {
            const srv = initServices();
            if (!srv?.ConfigResolver || !srv?.GameRegistry) {
                return message.reply('❌ Services not initialized.');
            }

            const gameId = args[0]?.toLowerCase();
            const setting = args[1]?.toLowerCase();
            const value = args[2];

            // If no game specified, show all games
            if (!gameId) {
                const games = srv.GameRegistry.getAll();
                const gamesList = games.map(g => `• \`${g.id}\` - ${g.name}`).join('\n');
                
                const embed = new EmbedBuilder()
                    .setColor('#3498db')
                    .setTitle('🎮 Available Games')
                    .setDescription(gamesList)
                    .setFooter({ text: 'Usage: !gameconfig <game> to view settings' });
                
                return message.reply({ embeds: [embed] });
            }

            if (!srv.GameRegistry.has(gameId)) {
                const games = srv.GameRegistry.getAll();
                return message.reply(`❌ Unknown game: \`${gameId}\`\n\n**Available:** ${games.map(g => `\`${g.id}\``).join(', ')}`);
            }

            const game = srv.GameRegistry.get(gameId);
            const config = await srv.ConfigResolver.getConfig(message.guild.id);
            const gameConfig = config.games?.get?.(gameId) || {};
            const globalMin = config.economy?.defaultBetLimits?.min || 10;
            const globalMax = config.economy?.defaultBetLimits?.max || 100000;

            // If no setting, show current config
            if (!setting) {
                const embed = new EmbedBuilder()
                    .setColor(gameConfig.enabled === false ? '#e74c3c' : '#2ecc71')
                    .setTitle(`🎮 ${game.name} Configuration`)
                    .setDescription(`Game ID: \`${game.id}\``)
                    .addFields(
                        { name: '📊 Status', value: gameConfig.enabled === false ? '❌ Disabled' : '✅ Enabled', inline: true },
                        { name: '💰 Min Bet', value: `${(gameConfig.minBet ?? globalMin).toLocaleString()}`, inline: true },
                        { name: '💰 Max Bet', value: `${(gameConfig.maxBet ?? globalMax).toLocaleString()}`, inline: true },
                        { name: '⏱️ User Cooldown', value: `${gameConfig.userCooldown ?? 5}s`, inline: true },
                        { name: '📺 Channel Cooldown', value: `${gameConfig.channelCooldown ?? 0}s`, inline: true },
                        { name: '🎯 Win Rate', value: gameConfig.winRate ? `${gameConfig.winRate}%` : 'Default', inline: true },
                        { name: '🏠 House Edge', value: gameConfig.houseEdge ? `${gameConfig.houseEdge}%` : 'Default', inline: true },
                        { name: '💵 Payout Multiplier', value: `${gameConfig.payoutMultiplier ?? 1.0}x`, inline: true },
                        { name: '⏰ Game Timeout', value: `${gameConfig.gameTimeout ?? 300}s`, inline: true }
                    )
                    .addFields({
                        name: '⚙️ Editable Settings',
                        value: [
                            '`!gameconfig ' + gameId + ' minbet <amount>`',
                            '`!gameconfig ' + gameId + ' maxbet <amount>`',
                            '`!gameconfig ' + gameId + ' cooldown <seconds>`',
                            '`!gameconfig ' + gameId + ' winrate <0-100>`',
                            '`!gameconfig ' + gameId + ' houseedge <0-50>`',
                            '`!gameconfig ' + gameId + ' payout <multiplier>`',
                            '`!gameconfig ' + gameId + ' timeout <seconds>`'
                        ].join('\n'),
                        inline: false
                    });

                return message.reply({ embeds: [embed] });
            }

            // Parse and validate the value
            const numValue = parseFloat(value);
            if (isNaN(numValue)) {
                return message.reply(`❌ Invalid value. Please provide a number.`);
            }

            const settingMap = {
                'minbet': { field: 'minBet', min: 1, max: 1000000000, label: 'Min Bet' },
                'maxbet': { field: 'maxBet', min: 1, max: 1000000000, label: 'Max Bet' },
                'cooldown': { field: 'userCooldown', min: 0, max: 3600, label: 'User Cooldown' },
                'channelcooldown': { field: 'channelCooldown', min: 0, max: 3600, label: 'Channel Cooldown' },
                'winrate': { field: 'winRate', min: 0, max: 100, label: 'Win Rate' },
                'houseedge': { field: 'houseEdge', min: 0, max: 50, label: 'House Edge' },
                'payout': { field: 'payoutMultiplier', min: 0.1, max: 10, label: 'Payout Multiplier' },
                'timeout': { field: 'gameTimeout', min: 30, max: 1800, label: 'Game Timeout' }
            };

            const settingInfo = settingMap[setting];
            if (!settingInfo) {
                return message.reply(`❌ Unknown setting: \`${setting}\`\n\n**Available:** ${Object.keys(settingMap).map(s => `\`${s}\``).join(', ')}`);
            }

            if (numValue < settingInfo.min || numValue > settingInfo.max) {
                return message.reply(`❌ ${settingInfo.label} must be between ${settingInfo.min} and ${settingInfo.max}.`);
            }

            try {
                await srv.ConfigResolver.updateGameConfig(message.guild.id, gameId, {
                    [settingInfo.field]: numValue
                });

                if (srv.AuditService) {
                    await srv.AuditService.logGameChange({
                        guildId: message.guild.id,
                        gameId,
                        changes: { [settingInfo.field]: numValue },
                        performedBy: { id: message.author.id, name: message.author.username },
                        source: 'discord'
                    });
                }

                return message.reply(`✅ **${game.name}** ${settingInfo.label} set to **${numValue.toLocaleString()}**.`);
            } catch (error) {
                console.error('Set game config error:', error);
                return message.reply('❌ Failed to update game configuration.');
            }
        }
    },

    // ==================== CHANNEL MANAGEMENT ====================

    /**
     * Blacklist a channel
     */
    blacklistchannel: {
        description: 'Toggle channel blacklist',
        usage: '!blacklistchannel [#channel]',
        permissions: ['ADMINISTRATOR'],
        async execute(message, args) {
            const srv = initServices();
            if (!srv?.ConfigResolver) return message.reply('❌ Services not initialized.');

            const channelId = args[0]?.replace(/[<#>]/g, '') || message.channel.id;
            const channel = message.guild.channels.cache.get(channelId);

            if (!channel) {
                return message.reply('❌ Channel not found.');
            }

            try {
                const config = await srv.ConfigResolver.getConfig(message.guild.id);
                const isBlacklisted = config.blacklistedChannels?.includes(channelId);

                if (isBlacklisted) {
                    config.blacklistedChannels = config.blacklistedChannels.filter(id => id !== channelId);
                } else {
                    config.blacklistedChannels = config.blacklistedChannels || [];
                    config.blacklistedChannels.push(channelId);
                }

                await config.save();
                srv.ConfigResolver.invalidateCache(message.guild.id);

                if (srv.AuditService) {
                    await srv.AuditService.log({
                        guildId: message.guild.id,
                        category: 'channel',
                        action: isBlacklisted ? 'remove_blacklist' : 'add_blacklist',
                        target: channelId,
                        performedBy: { id: message.author.id, name: message.author.username },
                        source: 'discord'
                    });
                }

                return message.reply(isBlacklisted 
                    ? `✅ <#${channelId}> has been **removed** from the blacklist.`
                    : `🚫 <#${channelId}> has been **blacklisted**. Casino commands won't work there.`
                );
            } catch (error) {
                console.error('Blacklist channel error:', error);
                return message.reply('❌ Failed to update channel blacklist.');
            }
        }
    },

    /**
     * Set casino-only channel
     */
    casinochannel: {
        description: 'Set a channel for casino-only mode',
        usage: '!casinochannel [#channel]',
        permissions: ['ADMINISTRATOR'],
        async execute(message, args) {
            const srv = initServices();
            if (!srv?.ConfigResolver) return message.reply('❌ Services not initialized.');

            const channelId = args[0]?.replace(/[<#>]/g, '') || message.channel.id;

            try {
                const config = await srv.ConfigResolver.getConfig(message.guild.id);
                const isCasinoOnly = config.casinoOnlyChannels?.includes(channelId);

                if (isCasinoOnly) {
                    config.casinoOnlyChannels = config.casinoOnlyChannels.filter(id => id !== channelId);
                } else {
                    config.casinoOnlyChannels = config.casinoOnlyChannels || [];
                    config.casinoOnlyChannels.push(channelId);
                }

                await config.save();
                srv.ConfigResolver.invalidateCache(message.guild.id);

                return message.reply(isCasinoOnly
                    ? `✅ <#${channelId}> is no longer casino-only.`
                    : `🎰 <#${channelId}> is now a **casino-only** channel.`
                );
            } catch (error) {
                console.error('Casino channel error:', error);
                return message.reply('❌ Failed to update channel settings.');
            }
        }
    },

    // ==================== USER MANAGEMENT ====================

    /**
     * Ban a user from casino
     */
    casinoban: {
        description: 'Ban a user from the casino',
        usage: '!casinoban <@user> [duration] [reason]',
        permissions: ['MANAGE_GUILD'],
        async execute(message, args) {
            const srv = initServices();
            if (!srv?.ConfigResolver) return message.reply('❌ Services not initialized.');

            const targetId = args[0]?.replace(/[<@!>]/g, '');
            if (!targetId) {
                return message.reply('❌ Usage: `!casinoban <@user> [duration] [reason]`\nDurations: 1h, 6h, 1d, 7d, 30d, perm');
            }

            const durationStr = args[1]?.toLowerCase() || 'perm';
            const reason = args.slice(2).join(' ') || 'No reason provided';

            // Parse duration
            const durations = { '1h': 3600, '6h': 21600, '1d': 86400, '7d': 604800, '30d': 2592000, 'perm': 0 };
            const duration = durations[durationStr] ?? 0;

            try {
                const config = await srv.ConfigResolver.getConfig(message.guild.id);
                
                // Check if already banned
                const existingBan = config.bannedUsers?.find(b => b.userId === targetId);
                if (existingBan) {
                    return message.reply('❌ User is already banned from the casino.');
                }

                const expiresAt = duration > 0 ? new Date(Date.now() + duration * 1000) : null;

                config.bannedUsers = config.bannedUsers || [];
                config.bannedUsers.push({
                    userId: targetId,
                    reason,
                    bannedAt: new Date(),
                    expiresAt,
                    bannedBy: message.author.id
                });

                await config.save();
                srv.ConfigResolver.invalidateCache(message.guild.id);

                if (srv.AuditService) {
                    await srv.AuditService.logModeration({
                        guildId: message.guild.id,
                        action: 'ban_user',
                        targetId,
                        performedBy: { id: message.author.id, name: message.author.username },
                        details: { reason, duration, expiresAt }
                    });
                }

                const expireText = duration > 0 ? `for **${durationStr}**` : '**permanently**';
                return message.reply(`🚫 <@${targetId}> has been banned from the casino ${expireText}.\nReason: ${reason}`);
            } catch (error) {
                console.error('Casino ban error:', error);
                return message.reply('❌ Failed to ban user.');
            }
        }
    },

    /**
     * Unban a user from casino
     */
    casinounban: {
        description: 'Unban a user from the casino',
        usage: '!casinounban <@user>',
        permissions: ['MANAGE_GUILD'],
        async execute(message, args) {
            const srv = initServices();
            if (!srv?.ConfigResolver) return message.reply('❌ Services not initialized.');

            const targetId = args[0]?.replace(/[<@!>]/g, '');
            if (!targetId) {
                return message.reply('❌ Usage: `!casinounban <@user>`');
            }

            try {
                const config = await srv.ConfigResolver.getConfig(message.guild.id);
                const banIndex = config.bannedUsers?.findIndex(b => b.userId === targetId);

                if (banIndex === -1 || banIndex === undefined) {
                    return message.reply('❌ User is not banned from the casino.');
                }

                config.bannedUsers.splice(banIndex, 1);
                await config.save();
                srv.ConfigResolver.invalidateCache(message.guild.id);

                if (srv.AuditService) {
                    await srv.AuditService.logModeration({
                        guildId: message.guild.id,
                        action: 'unban_user',
                        targetId,
                        performedBy: { id: message.author.id, name: message.author.username }
                    });
                }

                return message.reply(`✅ <@${targetId}> has been unbanned from the casino.`);
            } catch (error) {
                console.error('Casino unban error:', error);
                return message.reply('❌ Failed to unban user.');
            }
        }
    },

    /**
     * List banned users
     */
    casinobans: {
        description: 'List all casino-banned users',
        usage: '!casinobans',
        permissions: ['MANAGE_GUILD'],
        async execute(message, args) {
            const srv = initServices();
            if (!srv?.ConfigResolver) return message.reply('❌ Services not initialized.');

            try {
                const config = await srv.ConfigResolver.getConfig(message.guild.id);
                const bans = config.bannedUsers || [];

                if (bans.length === 0) {
                    return message.reply('✅ No users are currently banned from the casino.');
                }

                const embed = new EmbedBuilder()
                    .setTitle('🚫 Casino Banned Users')
                    .setColor(0xef4444)
                    .setDescription(bans.slice(0, 15).map((ban, i) => {
                        const expiry = ban.expiresAt 
                            ? (new Date(ban.expiresAt) < new Date() ? '(Expired)' : `until ${new Date(ban.expiresAt).toLocaleDateString()}`)
                            : '(Permanent)';
                        return `${i + 1}. <@${ban.userId}> ${expiry}\n   └ ${ban.reason || 'No reason'}`;
                    }).join('\n\n'))
                    .setFooter({ text: `Total: ${bans.length} banned users` });

                return message.reply({ embeds: [embed] });
            } catch (error) {
                console.error('List bans error:', error);
                return message.reply('❌ Failed to list bans.');
            }
        }
    },

    // ==================== ECONOMY SETTINGS ====================

    /**
     * Set daily amount
     */
    setdaily: {
        description: 'Set the daily reward amount',
        usage: '!setdaily <amount>',
        permissions: ['ADMINISTRATOR'],
        async execute(message, args) {
            const srv = initServices();
            if (!srv?.ConfigResolver) return message.reply('❌ Services not initialized.');

            const amount = parseInt(args[0]);
            if (isNaN(amount) || amount < 0) {
                return message.reply('❌ Usage: `!setdaily <amount>`');
            }

            try {
                await srv.ConfigResolver.updateConfig(message.guild.id, {
                    'economy.dailyAmount': amount
                });

                return message.reply(`✅ Daily reward set to **${amount.toLocaleString()}** coins.`);
            } catch (error) {
                console.error('Set daily error:', error);
                return message.reply('❌ Failed to update daily amount.');
            }
        }
    },

    /**
     * Set starting balance
     */
    setstartingbalance: {
        description: 'Set the starting balance for new users',
        usage: '!setstartingbalance <amount>',
        permissions: ['ADMINISTRATOR'],
        async execute(message, args) {
            const srv = initServices();
            if (!srv?.ConfigResolver) return message.reply('❌ Services not initialized.');

            const amount = parseInt(args[0]);
            if (isNaN(amount) || amount < 0) {
                return message.reply('❌ Usage: `!setstartingbalance <amount>`');
            }

            try {
                await srv.ConfigResolver.updateConfig(message.guild.id, {
                    'economy.startingBalance': amount
                });

                return message.reply(`✅ Starting balance set to **${amount.toLocaleString()}** coins.`);
            } catch (error) {
                console.error('Set starting balance error:', error);
                return message.reply('❌ Failed to update starting balance.');
            }
        }
    },

    // ==================== HELP ====================

    /**
     * Show admin help
     */
    casinohelp: {
        description: 'Show all casino admin commands',
        usage: '!casinohelp',
        permissions: [],
        async execute(message, args) {
            const embed = new EmbedBuilder()
                .setTitle('🎰 Casino Admin Commands')
                .setColor(0x6366f1)
                .addFields(
                    {
                        name: '⚙️ Setup & Config',
                        value: [
                            '`!casinosetup` - Run setup wizard',
                            '`!casinoconfig` - View configuration',
                            '`!setprefix <prefix>` - Change prefix',
                            '`!casinotoggle [on|off]` - Enable/disable bot'
                        ].join('\n'),
                        inline: false
                    },
                    {
                        name: '🎮 Game Management',
                        value: [
                            '`!games` - List all games',
                            '`!togglegame <game> [on|off]` - Toggle a game',
                            '`!pausegames [reason]` - Pause all games',
                            '`!resumegames` - Resume all games'
                        ].join('\n'),
                        inline: false
                    },
                    {
                        name: '💰 Economy & Limits',
                        value: [
                            '`!setbetlimits <min> <max>` - Set global limits',
                            '`!setgamelimits` - View all game limits',
                            '`!setgamelimits <game> <min> <max>` - Set game limits',
                            '`!gameconfig <game>` - View game config',
                            '`!gameconfig <game> <setting> <value>` - Edit game',
                            '`!setdaily <amount>` - Set daily reward',
                            '`!setstartingbalance <amount>` - Set starting balance'
                        ].join('\n'),
                        inline: false
                    },
                    {
                        name: '📺 Channel Management',
                        value: [
                            '`!blacklistchannel [#channel]` - Toggle blacklist',
                            '`!casinochannel [#channel]` - Set casino-only'
                        ].join('\n'),
                        inline: false
                    },
                    {
                        name: '👤 User Management',
                        value: [
                            '`!casinoban <@user> [duration] [reason]` - Ban user',
                            '`!casinounban <@user>` - Unban user',
                            '`!casinobans` - List banned users'
                        ].join('\n'),
                        inline: false
                    }
                )
                .setFooter({ text: 'Use the web panel at /admin for advanced configuration' });

            return message.reply({ embeds: [embed] });
        }
    }
};

/**
 * Get game icon
 */
function getGameIcon(gameId) {
    const icons = {
        blackjack: '🃏', poker: '♠️', roulette: '🎡', slotmachine: '🎰',
        dice: '🎲', luckyspin: '🎯', doubleornothing: '💫', mines: '💣',
        russianroulette: '🔫', duel: '⚔️', chickenfight: '🐔'
    };
    return icons[gameId] || '🎮';
}

/**
 * Check if user has required permissions
 */
function hasPermission(member, permissions) {
    if (!permissions || permissions.length === 0) return true;
    if (!member?.permissions) return false;
    
    return permissions.some(perm => {
        if (perm === 'ADMINISTRATOR') return member.permissions.has(PermissionFlagsBits.Administrator);
        if (perm === 'MANAGE_GUILD') return member.permissions.has(PermissionFlagsBits.ManageGuild);
        return false;
    });
}

/**
 * Handle command execution
 */
async function handleCommand(message, commandName, args) {
    const command = commands[commandName.toLowerCase()];
    if (!command) return false;

    // Check permissions
    if (!hasPermission(message.member, command.permissions)) {
        await message.reply('❌ You do not have permission to use this command.');
        return true;
    }

    try {
        await command.execute(message, args);
    } catch (error) {
        console.error(`Command error (${commandName}):`, error);
        await message.reply('❌ An error occurred while executing the command.');
    }

    return true;
}

module.exports = {
    name: 'gamemanagement',
    description: 'Game Management System admin commands',
    commands,
    handleCommand,
    initServices,
    
    /**
     * Main execute function for command loading
     */
    async execute(message, args, client, context) {
        const commandName = args[0]?.toLowerCase().replace(/^!/, '');
        if (!commandName) return false;

        // Guard: requires guild context
        if (!message.guild || !message.member) return false;
        
        // Check if this is a game management command
        if (commands[commandName]) {
            return await handleCommand(message, commandName, args.slice(1));
        }
        
        return false;
    }
};
