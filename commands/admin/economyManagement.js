/**
 * Economy Management Commands
 * 
 * Admin commands for managing the server economy:
 * - Currency settings
 * - Balance management
 * - Role income
 * - Cooldown configuration
 * - Game settings
 * - Audit logging
 */

const { EmbedBuilder } = require("discord.js");
const economyManagement = require("../../services/economyManagement");

module.exports = {
    name: 'economy-management',
    description: 'Economy management commands for server administrators',
    category: 'admin',

    async execute(message, args, client, context) {
        const command = args[0]?.toLowerCase();
        const userId = message.author.id;

        // Guard: requires guild context
        if (!message.guild || !message.member) return false;

        const guildId = message.guild.id;

        // List of commands this module handles
        const economyCommands = [
            '!set-currency', '!set-start-balance', '!money-audit-log',
            '!maximum-balance', '!max-balance', '!add-money', '!add-money-role',
            '!remove-money', '!remove-money-role', '!economy-stats', '!eco-stats',
            '!reset-money', '!reset-economy', '!role-income', '!set-cooldown',
            '!set-fine-amount', '!set-fail-rate', '!chat-money-amount',
            '!chat-money-channels', '!chat-money-cooldown', '!set-bet-limit',
            '!set-game-cooldown', '!slot-machine-symbol', '!slot-symbol',
            '!cock-fight-win-chance', '!cf-win-chance', '!economy-config',
            '!eco-config', '!economy-help', '!eco-help'
        ];

        // Only process if this is an economy management command
        if (!economyCommands.includes(command)) {
            return false;
        }

        // Check if user has admin permissions
        const isAdmin = message.guild.ownerId === userId || 
                       message.member.permissions?.has('Administrator');

        if (!isAdmin) {
            return message.reply("🚫 You need Administrator permissions to use economy management commands.");
        }

        // Helper function to parse duration strings like "1h", "30m", "2d"
        function parseDuration(str) {
            if (!str) return null;
            const match = str.match(/^(\d+)(s|m|h|d)$/i);
            if (!match) return parseInt(str) || null;
            
            const value = parseInt(match[1]);
            const unit = match[2].toLowerCase();
            
            switch (unit) {
                case 's': return value * 1000;
                case 'm': return value * 60 * 1000;
                case 'h': return value * 60 * 60 * 1000;
                case 'd': return value * 24 * 60 * 60 * 1000;
                default: return value;
            }
        }

        // Helper function to format duration
        function formatDuration(ms) {
            if (ms >= 86400000) return `${Math.floor(ms / 86400000)}d`;
            if (ms >= 3600000) return `${Math.floor(ms / 3600000)}h`;
            if (ms >= 60000) return `${Math.floor(ms / 60000)}m`;
            return `${Math.floor(ms / 1000)}s`;
        }

        // Helper function to extract role ID from mention
        function extractRoleId(input) {
            if (!input) return null;
            const match = input.match(/<@&(\d{17,19})>/);
            if (match) return match[1];
            if (/^\d{17,19}$/.test(input)) return input;
            return null;
        }

        // Helper function to extract user ID from mention
        function extractUserId(input) {
            if (!input) return null;
            const match = input.match(/<@!?(\d{17,19})>/);
            if (match) return match[1];
            if (/^\d{17,19}$/.test(input)) return input;
            return null;
        }

        // Helper function to extract channel ID from mention
        function extractChannelId(input) {
            if (!input) return null;
            const match = input.match(/<#(\d{17,19})>/);
            if (match) return match[1];
            if (/^\d{17,19}$/.test(input)) return input;
            return null;
        }

        // ─────────────────────────────────────────────────────────────────────
        // SET-CURRENCY <symbol>
        // ─────────────────────────────────────────────────────────────────────
        if (command === "!set-currency") {
            const symbol = args[1];
            if (!symbol) {
                return message.reply("❌ Usage: `!set-currency <symbol>`\nExample: `!set-currency 💎`");
            }

            const result = await economyManagement.setCurrencySymbol(guildId, symbol, userId);
            
            const embed = new EmbedBuilder()
                .setTitle("💱 Currency Symbol Updated")
                .setDescription(`Currency symbol changed from **${result.previous}** to **${result.current}**`)
                .setColor("Green")
                .setFooter({ text: `Updated by ${message.author.username}` });

            return message.reply({ embeds: [embed] });
        }

        // ─────────────────────────────────────────────────────────────────────
        // SET-START-BALANCE <amount>
        // ─────────────────────────────────────────────────────────────────────
        if (command === "!set-start-balance") {
            const amount = parseInt(args[1]);
            if (isNaN(amount) || amount < 0) {
                return message.reply("❌ Usage: `!set-start-balance <amount>`\nExample: `!set-start-balance 1000`");
            }

            const result = await economyManagement.setStartBalance(guildId, amount, userId);
            const config = await economyManagement.getEconomyConfig(guildId);
            
            const embed = new EmbedBuilder()
                .setTitle("💰 Starting Balance Updated")
                .setDescription(`New users will now start with **${config.currencySymbol}${amount.toLocaleString()}**\n\n` +
                               `Previous: ${config.currencySymbol}${result.previous?.toLocaleString() || 1000}`)
                .setColor("Green")
                .setFooter({ text: `Updated by ${message.author.username}` });

            return message.reply({ embeds: [embed] });
        }

        // ─────────────────────────────────────────────────────────────────────
        // MONEY-AUDIT-LOG <enable | disable> [channel]
        // ─────────────────────────────────────────────────────────────────────
        if (command === "!money-audit-log") {
            const action = args[1]?.toLowerCase();
            if (!action || !['enable', 'disable'].includes(action)) {
                return message.reply("❌ Usage: `!money-audit-log <enable | disable> [channel]`\nExample: `!money-audit-log enable #logs`");
            }

            const enabled = action === 'enable';
            const channelId = extractChannelId(args[2]) || message.channel.id;

            const result = await economyManagement.setMoneyAuditLog(guildId, enabled, enabled ? channelId : null, userId);
            
            const embed = new EmbedBuilder()
                .setTitle("📋 Money Audit Log " + (enabled ? "Enabled" : "Disabled"))
                .setDescription(enabled 
                    ? `Money transactions will be logged to <#${channelId}>`
                    : "Money audit logging has been disabled")
                .setColor(enabled ? "Green" : "Red")
                .setFooter({ text: `Updated by ${message.author.username}` });

            return message.reply({ embeds: [embed] });
        }

        // ─────────────────────────────────────────────────────────────────────
        // MAXIMUM-BALANCE <cash | bank> <amount>
        // ─────────────────────────────────────────────────────────────────────
        if (command === "!maximum-balance" || command === "!max-balance") {
            const type = args[1]?.toLowerCase();
            const amount = args[2]?.toLowerCase() === 'unlimited' ? null : parseInt(args[2]);

            if (!type || !['cash', 'bank'].includes(type)) {
                return message.reply("❌ Usage: `!maximum-balance <cash | bank> <amount | unlimited>`\nExample: `!maximum-balance cash 1000000`");
            }

            if (args[2] !== 'unlimited' && (isNaN(amount) || amount < 0)) {
                return message.reply("❌ Please provide a valid amount or 'unlimited'");
            }

            const result = await economyManagement.setMaxBalance(guildId, type, amount, userId);
            const config = await economyManagement.getEconomyConfig(guildId);
            
            const embed = new EmbedBuilder()
                .setTitle("📊 Maximum Balance Updated")
                .setDescription(`Maximum ${type} balance: **${amount === null ? 'Unlimited' : config.currencySymbol + amount.toLocaleString()}**`)
                .setColor("Green")
                .setFooter({ text: `Updated by ${message.author.username}` });

            return message.reply({ embeds: [embed] });
        }

        // ─────────────────────────────────────────────────────────────────────
        // ADD-MONEY [cash | bank] <member> <amount>
        // ─────────────────────────────────────────────────────────────────────
        if (command === "!add-money") {
            let type = 'cash';
            let memberArg, amountArg;

            if (['cash', 'bank'].includes(args[1]?.toLowerCase())) {
                type = args[1].toLowerCase();
                memberArg = args[2];
                amountArg = args[3];
            } else {
                memberArg = args[1];
                amountArg = args[2];
            }

            const targetUserId = extractUserId(memberArg);
            const amount = parseInt(amountArg);

            if (!targetUserId || isNaN(amount) || amount <= 0) {
                return message.reply("❌ Usage: `!add-money [cash | bank] <@member> <amount>`\nExample: `!add-money cash @User 1000`");
            }

            const result = await economyManagement.addMoney(guildId, targetUserId, type, amount, userId);
            
            if (!result.success) {
                return message.reply(`❌ ${result.message}`);
            }

            const config = await economyManagement.getEconomyConfig(guildId);
            
            const embed = new EmbedBuilder()
                .setTitle("💵 Money Added")
                .setDescription(`Added **${config.currencySymbol}${amount.toLocaleString()}** to <@${targetUserId}>'s ${type}\n\n` +
                               `**New Balance:**\n` +
                               `Cash: ${config.currencySymbol}${result.cash.toLocaleString()}\n` +
                               `Bank: ${config.currencySymbol}${result.bank.toLocaleString()}`)
                .setColor("Green")
                .setFooter({ text: `Added by ${message.author.username}` });

            return message.reply({ embeds: [embed] });
        }

        // ─────────────────────────────────────────────────────────────────────
        // ADD-MONEY-ROLE [cash | bank] <role> <amount>
        // ─────────────────────────────────────────────────────────────────────
        if (command === "!add-money-role") {
            let type = 'cash';
            let roleArg, amountArg;

            if (['cash', 'bank'].includes(args[1]?.toLowerCase())) {
                type = args[1].toLowerCase();
                roleArg = args[2];
                amountArg = args[3];
            } else {
                roleArg = args[1];
                amountArg = args[2];
            }

            const roleId = extractRoleId(roleArg);
            const amount = parseInt(amountArg);

            if (!roleId || isNaN(amount) || amount <= 0) {
                return message.reply("❌ Usage: `!add-money-role [cash | bank] <@role> <amount>`\nExample: `!add-money-role cash @Members 500`");
            }

            const result = await economyManagement.addMoneyToRole(message.guild, roleId, type, amount, userId);
            
            if (!result.success) {
                return message.reply(`❌ ${result.message}`);
            }

            const config = await economyManagement.getEconomyConfig(guildId);
            
            const embed = new EmbedBuilder()
                .setTitle("💵 Money Added to Role")
                .setDescription(`Added **${config.currencySymbol}${amount.toLocaleString()}** ${type} to **${result.affected}** members with role **${result.roleName}**`)
                .setColor("Green")
                .setFooter({ text: `Added by ${message.author.username}` });

            return message.reply({ embeds: [embed] });
        }

        // ─────────────────────────────────────────────────────────────────────
        // REMOVE-MONEY [cash | bank] <member> <amount>
        // ─────────────────────────────────────────────────────────────────────
        if (command === "!remove-money") {
            let type = 'cash';
            let memberArg, amountArg;

            if (['cash', 'bank'].includes(args[1]?.toLowerCase())) {
                type = args[1].toLowerCase();
                memberArg = args[2];
                amountArg = args[3];
            } else {
                memberArg = args[1];
                amountArg = args[2];
            }

            const targetUserId = extractUserId(memberArg);
            const amount = parseInt(amountArg);

            if (!targetUserId || isNaN(amount) || amount <= 0) {
                return message.reply("❌ Usage: `!remove-money [cash | bank] <@member> <amount>`\nExample: `!remove-money bank @User 500`");
            }

            const result = await economyManagement.removeMoney(guildId, targetUserId, type, amount, userId);
            const config = await economyManagement.getEconomyConfig(guildId);
            
            const embed = new EmbedBuilder()
                .setTitle("💸 Money Removed")
                .setDescription(`Removed **${config.currencySymbol}${amount.toLocaleString()}** from <@${targetUserId}>'s ${type}\n\n` +
                               `**New Balance:**\n` +
                               `Cash: ${config.currencySymbol}${result.cash.toLocaleString()}\n` +
                               `Bank: ${config.currencySymbol}${result.bank.toLocaleString()}`)
                .setColor("Orange")
                .setFooter({ text: `Removed by ${message.author.username}` });

            return message.reply({ embeds: [embed] });
        }

        // ─────────────────────────────────────────────────────────────────────
        // REMOVE-MONEY-ROLE [cash | bank] <role> <amount>
        // ─────────────────────────────────────────────────────────────────────
        if (command === "!remove-money-role") {
            let type = 'cash';
            let roleArg, amountArg;

            if (['cash', 'bank'].includes(args[1]?.toLowerCase())) {
                type = args[1].toLowerCase();
                roleArg = args[2];
                amountArg = args[3];
            } else {
                roleArg = args[1];
                amountArg = args[2];
            }

            const roleId = extractRoleId(roleArg);
            const amount = parseInt(amountArg);

            if (!roleId || isNaN(amount) || amount <= 0) {
                return message.reply("❌ Usage: `!remove-money-role [cash | bank] <@role> <amount>`\nExample: `!remove-money-role cash @Members 100`");
            }

            const result = await economyManagement.removeMoneyFromRole(message.guild, roleId, type, amount, userId);
            
            if (!result.success) {
                return message.reply(`❌ ${result.message}`);
            }

            const config = await economyManagement.getEconomyConfig(guildId);
            
            const embed = new EmbedBuilder()
                .setTitle("💸 Money Removed from Role")
                .setDescription(`Removed **${config.currencySymbol}${amount.toLocaleString()}** ${type} from **${result.affected}** members with role **${result.roleName}**`)
                .setColor("Orange")
                .setFooter({ text: `Removed by ${message.author.username}` });

            return message.reply({ embeds: [embed] });
        }

        // ─────────────────────────────────────────────────────────────────────
        // ECONOMY-STATS
        // ─────────────────────────────────────────────────────────────────────
        if (command === "!economy-stats" || command === "!eco-stats") {
            const data = await economyManagement.getEconomyStats(message.guild);
            const stats = data.stats;
            const symbol = data.currencySymbol;
            
            const embed = new EmbedBuilder()
                .setTitle("📊 Economy Statistics")
                .setColor("Blue")
                .addFields([
                    { 
                        name: "💰 Total Economy", 
                        value: `Total: ${symbol}${(stats.totalCash + stats.totalBank).toLocaleString()}\n` +
                               `Cash: ${symbol}${stats.totalCash.toLocaleString()}\n` +
                               `Bank: ${symbol}${stats.totalBank.toLocaleString()}`,
                        inline: true 
                    },
                    { 
                        name: "👥 Users", 
                        value: `Active: ${stats.totalUsers.toLocaleString()}\n` +
                               `Avg Cash: ${symbol}${Math.round(stats.avgCash).toLocaleString()}\n` +
                               `Avg Bank: ${symbol}${Math.round(stats.avgBank).toLocaleString()}`,
                        inline: true 
                    },
                    { 
                        name: "🏆 Records", 
                        value: `Max Cash: ${symbol}${stats.maxCash.toLocaleString()}\n` +
                               `Max Bank: ${symbol}${stats.maxBank.toLocaleString()}`,
                        inline: true 
                    },
                    { 
                        name: "🎰 Gambling Stats", 
                        value: `Total Wagered: ${symbol}${stats.totalWagered.toLocaleString()}\n` +
                               `Total Won: ${symbol}${stats.totalWon.toLocaleString()}`,
                        inline: true 
                    },
                    { 
                        name: "⚙️ Configuration", 
                        value: `Currency: ${symbol}\n` +
                               `Start Balance: ${symbol}${data.startBalance.toLocaleString()}\n` +
                               `Max Cash: ${data.maxBalance.cash ? symbol + data.maxBalance.cash.toLocaleString() : 'Unlimited'}\n` +
                               `Max Bank: ${data.maxBalance.bank ? symbol + data.maxBalance.bank.toLocaleString() : 'Unlimited'}`,
                        inline: true 
                    }
                ])
                .setFooter({ text: `Server: ${message.guild.name}` })
                .setTimestamp();

            return message.reply({ embeds: [embed] });
        }

        // ─────────────────────────────────────────────────────────────────────
        // GIVE-MONEY <member> <amount or all>
        // This is for users to give their own money, handled elsewhere
        // ─────────────────────────────────────────────────────────────────────

        // ─────────────────────────────────────────────────────────────────────
        // RESET-MONEY [user]
        // ─────────────────────────────────────────────────────────────────────
        if (command === "!reset-money") {
            const targetUserId = extractUserId(args[1]);
            
            if (!targetUserId) {
                return message.reply("❌ Usage: `!reset-money <@user>`\nExample: `!reset-money @User`");
            }

            const result = await economyManagement.resetUserMoney(guildId, targetUserId, userId);
            const config = await economyManagement.getEconomyConfig(guildId);
            
            const embed = new EmbedBuilder()
                .setTitle("🔄 Money Reset")
                .setDescription(`<@${targetUserId}>'s balance has been reset\n\n` +
                               `**Previous:** ${config.currencySymbol}${(result.previous.cash + result.previous.bank).toLocaleString()}\n` +
                               `**New:** ${config.currencySymbol}${result.current.cash.toLocaleString()}`)
                .setColor("Orange")
                .setFooter({ text: `Reset by ${message.author.username}` });

            return message.reply({ embeds: [embed] });
        }

        // ─────────────────────────────────────────────────────────────────────
        // RESET-ECONOMY
        // ─────────────────────────────────────────────────────────────────────
        if (command === "!reset-economy") {
            // Confirmation check
            if (args[1]?.toLowerCase() !== 'confirm') {
                const embed = new EmbedBuilder()
                    .setTitle("⚠️ Warning: Full Economy Reset")
                    .setDescription("This will reset **ALL** user balances in this server to the starting amount.\n\n" +
                                   "**This action cannot be undone!**\n\n" +
                                   "To confirm, type: `!reset-economy confirm`")
                    .setColor("Red");

                return message.reply({ embeds: [embed] });
            }

            const loadingMsg = await message.reply("🔄 Resetting economy... This may take a moment.");
            
            const result = await economyManagement.resetEconomy(message.guild, userId);
            const config = await economyManagement.getEconomyConfig(guildId);
            
            const embed = new EmbedBuilder()
                .setTitle("🔄 Economy Reset Complete")
                .setDescription(`Reset **${result.affected}** users to ${config.currencySymbol}${config.startBalance.toLocaleString()}`)
                .setColor("Green")
                .setFooter({ text: `Reset by ${message.author.username}` });

            return loadingMsg.edit({ content: null, embeds: [embed] });
        }

        // ─────────────────────────────────────────────────────────────────────
        // ROLE-INCOME add <role> <cash | bank> <amount> <interval> [<channel> <message>]
        // ─────────────────────────────────────────────────────────────────────
        if (command === "!role-income") {
            const subCommand = args[1]?.toLowerCase();
            
            if (subCommand === 'add') {
                const roleId = extractRoleId(args[2]);
                const type = args[3]?.toLowerCase();
                const amount = parseInt(args[4]);
                const interval = parseDuration(args[5]);
                const channelId = extractChannelId(args[6]);
                const customMessage = args.slice(7).join(' ') || null;

                if (!roleId || !['cash', 'bank'].includes(type) || isNaN(amount) || !interval) {
                    return message.reply("❌ Usage: `!role-income add <@role> <cash | bank> <amount> <interval> [<#channel> <message>]`\n" +
                                        "Example: `!role-income add @VIP cash 100 1h #announcements You received your VIP bonus!`\n" +
                                        "Intervals: 1m, 30m, 1h, 24h, 7d");
                }

                if (interval < 60000) {
                    return message.reply("❌ Minimum interval is 1 minute (1m)");
                }

                const result = await economyManagement.addRoleIncome(guildId, {
                    roleId,
                    type,
                    amount,
                    interval,
                    channelId,
                    message: customMessage
                }, userId);

                const config = await economyManagement.getEconomyConfig(guildId);
                const role = message.guild.roles.cache.get(roleId);
                
                const embed = new EmbedBuilder()
                    .setTitle("💸 Role Income Added")
                    .setDescription(`Role **${role?.name || roleId}** will receive:\n\n` +
                                   `**Amount:** ${config.currencySymbol}${amount.toLocaleString()} ${type}\n` +
                                   `**Interval:** Every ${formatDuration(interval)}\n` +
                                   (channelId ? `**Announcement:** <#${channelId}>\n` : '') +
                                   (customMessage ? `**Message:** ${customMessage}` : ''))
                    .setColor("Green")
                    .setFooter({ text: `Configured by ${message.author.username}` });

                return message.reply({ embeds: [embed] });
            }
            
            if (subCommand === 'remove') {
                const roleId = extractRoleId(args[2]);
                if (!roleId) {
                    return message.reply("❌ Usage: `!role-income remove <@role>`");
                }

                const result = await economyManagement.removeRoleIncome(guildId, roleId, userId);
                
                if (!result.removed) {
                    return message.reply("❌ No role income configuration found for that role.");
                }

                const embed = new EmbedBuilder()
                    .setTitle("❌ Role Income Removed")
                    .setDescription(`Role income configuration for <@&${roleId}> has been removed.`)
                    .setColor("Orange")
                    .setFooter({ text: `Removed by ${message.author.username}` });

                return message.reply({ embeds: [embed] });
            }

            if (subCommand === 'list') {
                const roleIncomes = await economyManagement.getRoleIncome(guildId);
                const config = await economyManagement.getEconomyConfig(guildId);
                
                if (roleIncomes.length === 0) {
                    return message.reply("📋 No role income configurations found. Use `!role-income add` to create one.");
                }

                const lines = roleIncomes.map((ri, i) => {
                    const role = message.guild.roles.cache.get(ri.roleId);
                    return `**${i + 1}.** ${role?.name || ri.roleId}: ${config.currencySymbol}${ri.amount} ${ri.type} every ${formatDuration(ri.interval)}`;
                });

                const embed = new EmbedBuilder()
                    .setTitle("💸 Role Income Configurations")
                    .setDescription(lines.join('\n'))
                    .setColor("Blue")
                    .setFooter({ text: `${roleIncomes.length} role(s) configured` });

                return message.reply({ embeds: [embed] });
            }

            return message.reply("❌ Usage: `!role-income <add | remove | list> ...`");
        }

        // ─────────────────────────────────────────────────────────────────────
        // SET-COOLDOWN <work | slut | crime | rob> <cooldown>
        // ─────────────────────────────────────────────────────────────────────
        if (command === "!set-cooldown") {
            const cmd = args[1]?.toLowerCase();
            const cooldown = parseDuration(args[2]);

            if (!cmd || !['work', 'slut', 'crime', 'rob'].includes(cmd) || !cooldown) {
                return message.reply("❌ Usage: `!set-cooldown <work | slut | crime | rob> <duration>`\n" +
                                    "Example: `!set-cooldown work 30m`\n" +
                                    "Durations: 30s, 5m, 1h, 12h");
            }

            const result = await economyManagement.setCommandCooldown(guildId, cmd, cooldown, userId);
            
            const embed = new EmbedBuilder()
                .setTitle("⏱️ Cooldown Updated")
                .setDescription(`**${cmd}** cooldown set to **${formatDuration(cooldown)}**\n\n` +
                               `Previous: ${formatDuration(result.previous || 0)}`)
                .setColor("Green")
                .setFooter({ text: `Updated by ${message.author.username}` });

            return message.reply({ embeds: [embed] });
        }

        // ─────────────────────────────────────────────────────────────────────
        // SET-FINE-AMOUNT <rob | crime> <min | max> <amount>
        // ─────────────────────────────────────────────────────────────────────
        if (command === "!set-fine-amount") {
            const cmd = args[1]?.toLowerCase();
            const type = args[2]?.toLowerCase();
            const amount = parseInt(args[3]);

            if (!cmd || !['rob', 'crime'].includes(cmd) || !['min', 'max'].includes(type) || isNaN(amount)) {
                return message.reply("❌ Usage: `!set-fine-amount <rob | crime> <min | max> <amount>`\n" +
                                    "Example: `!set-fine-amount crime min 100`");
            }

            const result = await economyManagement.setFineAmount(guildId, cmd, type, amount, userId);
            const config = await economyManagement.getEconomyConfig(guildId);
            
            const embed = new EmbedBuilder()
                .setTitle("💸 Fine Amount Updated")
                .setDescription(`**${cmd}** ${type} fine: **${config.currencySymbol}${amount.toLocaleString()}**`)
                .setColor("Green")
                .setFooter({ text: `Updated by ${message.author.username}` });

            return message.reply({ embeds: [embed] });
        }

        // ─────────────────────────────────────────────────────────────────────
        // SET-FAIL-RATE <rob | crime> <percentage>
        // ─────────────────────────────────────────────────────────────────────
        if (command === "!set-fail-rate") {
            const cmd = args[1]?.toLowerCase();
            const percentage = parseInt(args[2]);

            if (!cmd || !['rob', 'crime'].includes(cmd) || isNaN(percentage)) {
                return message.reply("❌ Usage: `!set-fail-rate <rob | crime> <percentage>`\n" +
                                    "Example: `!set-fail-rate rob 60`");
            }

            const result = await economyManagement.setFailRate(guildId, cmd, percentage, userId);
            
            if (!result.success) {
                return message.reply(`❌ ${result.message}`);
            }
            
            const embed = new EmbedBuilder()
                .setTitle("📉 Fail Rate Updated")
                .setDescription(`**${cmd}** fail rate: **${percentage}%**\n\n` +
                               `Previous: ${result.previous || 50}%`)
                .setColor("Green")
                .setFooter({ text: `Updated by ${message.author.username}` });

            return message.reply({ embeds: [embed] });
        }

        // ─────────────────────────────────────────────────────────────────────
        // CHAT-MONEY-AMOUNT <min | max> <amount>
        // ─────────────────────────────────────────────────────────────────────
        if (command === "!chat-money-amount") {
            const type = args[1]?.toLowerCase();
            const amount = parseInt(args[2]);

            if (!['min', 'max'].includes(type) || isNaN(amount) || amount < 0) {
                return message.reply("❌ Usage: `!chat-money-amount <min | max> <amount>`\n" +
                                    "Example: `!chat-money-amount max 10`");
            }

            const result = await economyManagement.setChatMoneyAmount(guildId, type, amount, userId);
            const config = await economyManagement.getEconomyConfig(guildId);
            
            const embed = new EmbedBuilder()
                .setTitle("💬 Chat Money Amount Updated")
                .setDescription(`${type === 'min' ? 'Minimum' : 'Maximum'} chat money: **${config.currencySymbol}${amount}**`)
                .setColor("Green")
                .setFooter({ text: `Updated by ${message.author.username}` });

            return message.reply({ embeds: [embed] });
        }

        // ─────────────────────────────────────────────────────────────────────
        // CHAT-MONEY-CHANNELS <enable | disable> [channel or all]
        // ─────────────────────────────────────────────────────────────────────
        if (command === "!chat-money-channels") {
            const action = args[1]?.toLowerCase();
            const channelArg = args[2]?.toLowerCase();

            if (!['enable', 'disable'].includes(action)) {
                return message.reply("❌ Usage: `!chat-money-channels <enable | disable> [#channel | all]`\n" +
                                    "Examples:\n" +
                                    "`!chat-money-channels enable all` - Enable in all channels\n" +
                                    "`!chat-money-channels disable #spam` - Disable in specific channel");
            }

            const channelId = channelArg === 'all' ? 'all' : (extractChannelId(args[2]) || 'all');
            
            const result = await economyManagement.setChatMoneyChannels(guildId, action, channelId, userId);
            
            const embed = new EmbedBuilder()
                .setTitle("💬 Chat Money Channels Updated")
                .setDescription(channelId === 'all' 
                    ? `Chat money ${action === 'enable' ? 'enabled' : 'disabled'} for **all channels**`
                    : `Chat money ${action === 'enable' ? 'enabled' : 'disabled'} for <#${channelId}>`)
                .setColor("Green")
                .setFooter({ text: `Updated by ${message.author.username}` });

            return message.reply({ embeds: [embed] });
        }

        // ─────────────────────────────────────────────────────────────────────
        // CHAT-MONEY-COOLDOWN <duration>
        // ─────────────────────────────────────────────────────────────────────
        if (command === "!chat-money-cooldown") {
            const duration = parseDuration(args[1]);

            if (!duration) {
                return message.reply("❌ Usage: `!chat-money-cooldown <duration>`\n" +
                                    "Example: `!chat-money-cooldown 1m`\n" +
                                    "Durations: 30s, 1m, 5m");
            }

            const result = await economyManagement.setChatMoneyCooldown(guildId, duration, userId);
            
            const embed = new EmbedBuilder()
                .setTitle("💬 Chat Money Cooldown Updated")
                .setDescription(`Chat money cooldown: **${formatDuration(duration)}**`)
                .setColor("Green")
                .setFooter({ text: `Updated by ${message.author.username}` });

            return message.reply({ embeds: [embed] });
        }

        // ─────────────────────────────────────────────────────────────────────
        // SET-BET-LIMIT <game> <min | max> <amount>
        // ─────────────────────────────────────────────────────────────────────
        if (command === "!set-bet-limit") {
            const game = args[1]?.toLowerCase();
            const type = args[2]?.toLowerCase();
            const amount = parseInt(args[3]);

            const validGames = ['blackjack', 'slots', 'slotmachine', 'roulette', 'dice', 'mines', 
                               'doubleornothing', 'don', 'luckyspin', 'poker', 'chickenfight', 'cf', 'duel'];

            if (!game || !validGames.includes(game) || !['min', 'max'].includes(type) || isNaN(amount)) {
                return message.reply("❌ Usage: `!set-bet-limit <game> <min | max> <amount>`\n" +
                                    "Example: `!set-bet-limit blackjack max 50000`\n\n" +
                                    "Games: blackjack, slots, roulette, dice, mines, don, luckyspin, poker, cf, duel");
            }

            const result = await economyManagement.setBetLimit(guildId, game, type, amount, userId);
            const config = await economyManagement.getEconomyConfig(guildId);
            
            const embed = new EmbedBuilder()
                .setTitle("🎰 Bet Limit Updated")
                .setDescription(`**${game}** ${type} bet: **${config.currencySymbol}${amount.toLocaleString()}**`)
                .setColor("Green")
                .setFooter({ text: `Updated by ${message.author.username}` });

            return message.reply({ embeds: [embed] });
        }

        // ─────────────────────────────────────────────────────────────────────
        // SET-GAME-COOLDOWN <usages> <duration>
        // ─────────────────────────────────────────────────────────────────────
        if (command === "!set-game-cooldown") {
            const usages = parseInt(args[1]);
            const duration = parseDuration(args[2]);

            if (isNaN(usages) || !duration) {
                return message.reply("❌ Usage: `!set-game-cooldown <usages> <duration>`\n" +
                                    "Example: `!set-game-cooldown 10 1h` - Max 10 games per hour\n" +
                                    "Use `!set-game-cooldown 0 0` to disable");
            }

            const result = await economyManagement.setGameCooldown(guildId, usages, duration, userId);
            
            const embed = new EmbedBuilder()
                .setTitle("🎮 Game Cooldown Updated")
                .setDescription(usages === 0 
                    ? "Game cooldowns **disabled**"
                    : `Users can play **${usages} games** per **${formatDuration(duration)}**`)
                .setColor("Green")
                .setFooter({ text: `Updated by ${message.author.username}` });

            return message.reply({ embeds: [embed] });
        }

        // ─────────────────────────────────────────────────────────────────────
        // SLOT-MACHINE-SYMBOL <add | remove> <symbol | all> [multiplier]
        // ─────────────────────────────────────────────────────────────────────
        if (command === "!slot-machine-symbol" || command === "!slot-symbol") {
            const action = args[1]?.toLowerCase();
            const symbol = args[2];
            const multiplier = parseFloat(args[3]) || 2;

            if (!['add', 'remove', 'list'].includes(action)) {
                return message.reply("❌ Usage:\n" +
                                    "`!slot-machine-symbol add <symbol> <multiplier>` - Add/update symbol\n" +
                                    "`!slot-machine-symbol remove <symbol | all>` - Remove symbol(s)\n" +
                                    "`!slot-machine-symbol list` - List all custom symbols\n\n" +
                                    "Example: `!slot-machine-symbol add 🍒 1.5`");
            }

            if (action === 'list') {
                const symbols = await economyManagement.getSlotMachineSymbols(guildId);
                
                if (symbols.length === 0) {
                    return message.reply("📋 No custom slot machine symbols configured. Using defaults.");
                }

                const lines = symbols.map(s => `${s.symbol} → **${s.multiplier}x** multiplier`);
                
                const embed = new EmbedBuilder()
                    .setTitle("🎰 Custom Slot Machine Symbols")
                    .setDescription(lines.join('\n'))
                    .setColor("Purple")
                    .setFooter({ text: `${symbols.length} symbol(s) configured` });

                return message.reply({ embeds: [embed] });
            }

            if (action === 'add') {
                if (!symbol) {
                    return message.reply("❌ Please provide a symbol to add.");
                }

                const result = await economyManagement.addSlotMachineSymbol(guildId, symbol, multiplier, userId);
                
                const embed = new EmbedBuilder()
                    .setTitle("🎰 Slot Symbol Added")
                    .setDescription(`Symbol **${symbol}** added with **${multiplier}x** multiplier`)
                    .setColor("Green")
                    .setFooter({ text: `Updated by ${message.author.username}` });

                return message.reply({ embeds: [embed] });
            }

            if (action === 'remove') {
                if (!symbol) {
                    return message.reply("❌ Please provide a symbol to remove or 'all'.");
                }

                const result = await economyManagement.removeSlotMachineSymbol(guildId, symbol, userId);
                
                const embed = new EmbedBuilder()
                    .setTitle("🎰 Slot Symbol Removed")
                    .setDescription(symbol === 'all' 
                        ? "All custom slot symbols removed. Using defaults."
                        : `Symbol **${symbol}** removed.`)
                    .setColor("Orange")
                    .setFooter({ text: `Updated by ${message.author.username}` });

                return message.reply({ embeds: [embed] });
            }
        }

        // ─────────────────────────────────────────────────────────────────────
        // COCK-FIGHT-WIN-CHANCE <start | max> <percentage>
        // ─────────────────────────────────────────────────────────────────────
        if (command === "!cock-fight-win-chance" || command === "!cf-win-chance") {
            const type = args[1]?.toLowerCase();
            const percentage = parseInt(args[2]);

            if (!['start', 'max'].includes(type) || isNaN(percentage)) {
                return message.reply("❌ Usage: `!cock-fight-win-chance <start | max> <percentage>`\n" +
                                    "Example: `!cf-win-chance start 50`\n\n" +
                                    "`start` = Initial win chance\n" +
                                    "`max` = Maximum win chance after bonuses");
            }

            const result = await economyManagement.setCockfightWinChance(guildId, type, percentage, userId);
            
            if (!result.success) {
                return message.reply(`❌ ${result.message}`);
            }
            
            const embed = new EmbedBuilder()
                .setTitle("🐔 Cockfight Win Chance Updated")
                .setDescription(`${type === 'start' ? 'Starting' : 'Maximum'} win chance: **${percentage}%**`)
                .setColor("Green")
                .setFooter({ text: `Updated by ${message.author.username}` });

            return message.reply({ embeds: [embed] });
        }

        // ─────────────────────────────────────────────────────────────────────
        // ECONOMY-CONFIG - Show current configuration
        // ─────────────────────────────────────────────────────────────────────
        if (command === "!economy-config" || command === "!eco-config") {
            const config = await economyManagement.getEconomyConfig(guildId);
            
            const embed = new EmbedBuilder()
                .setTitle("⚙️ Economy Configuration")
                .setColor("Blue")
                .addFields([
                    {
                        name: "💱 Currency",
                        value: `Symbol: ${config.currencySymbol}\n` +
                               `Start Balance: ${config.currencySymbol}${config.startBalance.toLocaleString()}\n` +
                               `Max Cash: ${config.maxBalance.cash ? config.currencySymbol + config.maxBalance.cash.toLocaleString() : 'Unlimited'}\n` +
                               `Max Bank: ${config.maxBalance.bank ? config.currencySymbol + config.maxBalance.bank.toLocaleString() : 'Unlimited'}`,
                        inline: true
                    },
                    {
                        name: "📋 Audit Log",
                        value: `Enabled: ${config.moneyAuditLog.enabled ? '✅' : '❌'}\n` +
                               `Channel: ${config.moneyAuditLog.channelId ? `<#${config.moneyAuditLog.channelId}>` : 'Not set'}`,
                        inline: true
                    },
                    {
                        name: "⏱️ Command Cooldowns",
                        value: `Work: ${formatDuration(config.commandCooldowns.work)}\n` +
                               `Slut: ${formatDuration(config.commandCooldowns.slut)}\n` +
                               `Crime: ${formatDuration(config.commandCooldowns.crime)}\n` +
                               `Rob: ${formatDuration(config.commandCooldowns.rob)}`,
                        inline: true
                    },
                    {
                        name: "📉 Fail Rates",
                        value: `Rob: ${config.failRates.rob}%\n` +
                               `Crime: ${config.failRates.crime}%`,
                        inline: true
                    },
                    {
                        name: "💸 Fine Amounts",
                        value: `Rob: ${config.currencySymbol}${config.fineAmounts.rob.min} - ${config.currencySymbol}${config.fineAmounts.rob.max}\n` +
                               `Crime: ${config.currencySymbol}${config.fineAmounts.crime.min} - ${config.currencySymbol}${config.fineAmounts.crime.max}`,
                        inline: true
                    },
                    {
                        name: "💬 Chat Money",
                        value: `Enabled: ${config.chatMoney.enabled ? '✅' : '❌'}\n` +
                               `Amount: ${config.currencySymbol}${config.chatMoney.minAmount} - ${config.currencySymbol}${config.chatMoney.maxAmount}\n` +
                               `Cooldown: ${formatDuration(config.chatMoney.cooldown)}`,
                        inline: true
                    },
                    {
                        name: "🎰 Bet Limits",
                        value: `Default Min: ${config.currencySymbol}${config.defaultMinBet.toLocaleString()}\n` +
                               `Default Max: ${config.currencySymbol}${config.defaultMaxBet.toLocaleString()}`,
                        inline: true
                    },
                    {
                        name: "🐔 Cockfight",
                        value: `Start: ${config.cockfightWinChance.start}%\n` +
                               `Max: ${config.cockfightWinChance.max}%`,
                        inline: true
                    },
                    {
                        name: "💸 Role Income",
                        value: `${config.roleIncome.length} role(s) configured`,
                        inline: true
                    }
                ])
                .setFooter({ text: `Use individual commands to modify settings` })
                .setTimestamp();

            return message.reply({ embeds: [embed] });
        }

        // ─────────────────────────────────────────────────────────────────────
        // ECONOMY-HELP - Show all available commands
        // ─────────────────────────────────────────────────────────────────────
        if (command === "!economy-help" || command === "!eco-help") {
            const embed = new EmbedBuilder()
                .setTitle("💰 Economy Management Commands")
                .setColor("Gold")
                .setDescription("Admin commands for managing the server economy")
                .addFields([
                    {
                        name: "💱 Currency & Balance",
                        value: "`!set-currency <symbol>` - Set currency symbol\n" +
                               "`!set-start-balance <amount>` - Set starting balance\n" +
                               "`!maximum-balance <cash|bank> <amount>` - Set max balance"
                    },
                    {
                        name: "📋 Audit Logging",
                        value: "`!money-audit-log <enable|disable> [#channel]` - Configure audit logging"
                    },
                    {
                        name: "💵 Money Management",
                        value: "`!add-money [cash|bank] @user <amount>` - Add money to user\n" +
                               "`!add-money-role [cash|bank] @role <amount>` - Add money to role\n" +
                               "`!remove-money [cash|bank] @user <amount>` - Remove money from user\n" +
                               "`!remove-money-role [cash|bank] @role <amount>` - Remove money from role\n" +
                               "`!reset-money @user` - Reset user's balance\n" +
                               "`!reset-economy confirm` - Reset entire server economy"
                    },
                    {
                        name: "📊 Statistics",
                        value: "`!economy-stats` - View server economy statistics\n" +
                               "`!economy-config` - View current configuration"
                    },
                    {
                        name: "💸 Role Income",
                        value: "`!role-income add @role <cash|bank> <amount> <interval> [#channel] [message]`\n" +
                               "`!role-income remove @role` - Remove role income\n" +
                               "`!role-income list` - List all role incomes"
                    },
                    {
                        name: "⏱️ Cooldowns",
                        value: "`!set-cooldown <work|slut|crime|rob> <duration>` - Set command cooldown\n" +
                               "`!set-game-cooldown <usages> <duration>` - Set game usage limit"
                    },
                    {
                        name: "📉 Risk Settings",
                        value: "`!set-fine-amount <rob|crime> <min|max> <amount>` - Set fine amounts\n" +
                               "`!set-fail-rate <rob|crime> <percentage>` - Set fail rates"
                    },
                    {
                        name: "💬 Chat Money",
                        value: "`!chat-money-amount <min|max> <amount>` - Set chat money range\n" +
                               "`!chat-money-channels <enable|disable> [#channel|all]` - Configure channels\n" +
                               "`!chat-money-cooldown <duration>` - Set chat money cooldown"
                    },
                    {
                        name: "🎰 Game Settings",
                        value: "`!set-bet-limit <game> <min|max> <amount>` - Set bet limits\n" +
                               "`!slot-machine-symbol <add|remove|list> [symbol] [multiplier]`\n" +
                               "`!cf-win-chance <start|max> <percentage>` - Cockfight win chance"
                    }
                ])
                .setFooter({ text: "Duration formats: 30s, 5m, 1h, 24h, 7d" });

            return message.reply({ embeds: [embed] });
        }

        // Command not matched - return false to allow other handlers
        return false;
    }
};
