/**
 * Shop User Commands
 * 
 * User-facing commands for shop, inventory, buying, selling, and trading.
 * All operations are guild-scoped.
 * 
 * COMMANDS:
 *   !shop           - View available items
 *   !buy <item> [qty] - Buy item from shop
 *   !inv            - View inventory
 *   !use <item>     - Use item from inventory
 *   !sell <item> [qty] - Sell item back to shop
 *   !trade @user    - Initiate trade
 */

const { EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');
const shopService = require('../../services/shopInventoryService');

module.exports = {
    name: 'shopCommands',
    description: 'Shop, inventory, and trade commands',
    category: 'economy',

    /**
     * Main command handler
     */
    async execute(message, args, client, context) {
        // Guard: Commands require guild context
        if (!message.guild) {
            return message.reply('❌ Shop commands can only be used in a server.');
        }

        const command = args[0]?.toLowerCase();
        const guildId = message.guild.id;
        const userId = message.author.id;
        const member = message.member;

        // Route to appropriate handler
        switch (command) {
            case '!shop':
                return this.handleShop(message, args.slice(1), guildId);

            case '!buy':
                return this.handleBuy(message, args.slice(1), guildId, userId, member);

            case '!inv':
            case '!inventory':
                return this.handleInventory(message, args.slice(1), guildId, userId);

            case '!use':
                return this.handleUse(message, args.slice(1), guildId, userId, member);

            case '!sell':
                return this.handleSell(message, args.slice(1), guildId, userId);

            case '!trade':
                return this.handleTrade(message, args.slice(1), guildId, userId);

            case '!tradeadd':
                return this.handleTradeAdd(message, args.slice(1), guildId, userId);

            case '!tradecash':
                return this.handleTradeCash(message, args.slice(1), guildId, userId);

            case '!tradeconfirm':
                return this.handleTradeConfirm(message, guildId, userId);

            case '!tradecancel':
                return this.handleTradeCancel(message, guildId, userId);

            case '!tradestatus':
                return this.handleTradeStatus(message, guildId, userId);

            case '!iteminfo':
                return this.handleItemInfo(message, args.slice(1), guildId);

            default:
                return false; // Not handled by this module
        }
    },

    // =========================================================================
    // SHOP COMMAND
    // =========================================================================

    /**
     * Display shop items
     * Usage: !shop [page|category]
     */
    async handleShop(message, args, guildId) {
        try {
            const items = await shopService.getShop(guildId);

            if (items.length === 0) {
                return message.reply('🛍️ The shop is empty! Ask an admin to add items.');
            }

            // Pagination
            const itemsPerPage = 8;
            const page = Math.max(1, parseInt(args[0]) || 1);
            const totalPages = Math.ceil(items.length / itemsPerPage);
            const startIdx = (page - 1) * itemsPerPage;
            const pageItems = items.slice(startIdx, startIdx + itemsPerPage);

            // Build embed
            const embed = new EmbedBuilder()
                .setTitle('🛒 Shop')
                .setColor(0x3498db)
                .setFooter({ text: `Page ${page}/${totalPages} • Use !buy <item> to purchase` });

            let description = '';
            for (const item of pageItems) {
                const stockText = item.stockRemaining === -1 ? '∞' : item.stockRemaining;
                const flags = [];
                if (item.usable) flags.push('🔧');
                if (item.sellable) flags.push('💰');
                if (item.tradable) flags.push('🔄');

                description += `\n${item.icon} **${item.name}** — ${item.description}\n`;
                description += `   💵 $${item.price.toLocaleString()} | 📦 ${stockText} ${flags.join('')}\n`;
            }

            embed.setDescription(description || 'No items on this page.');

            // Add legend
            embed.addFields({
                name: '📋 Legend',
                value: '🔧 Usable | 💰 Sellable | 🔄 Tradable',
                inline: false
            });

            return message.reply({ embeds: [embed] });

        } catch (error) {
            console.error('Shop command error:', error);
            return message.reply('❌ Failed to load shop.');
        }
    },

    // =========================================================================
    // BUY COMMAND
    // =========================================================================

    /**
     * Buy item from shop
     * Usage: !buy <item_name> [quantity]
     */
    async handleBuy(message, args, guildId, userId, member) {
        if (args.length === 0) {
            return message.reply('❌ Usage: `!buy <item name> [quantity]`');
        }

        try {
            // Parse item name and quantity
            // Check if last argument is a number (quantity)
            let quantity = 1;
            let itemParts = [...args];

            const lastArg = args[args.length - 1];
            if (/^\d+$/.test(lastArg) && args.length > 1) {
                quantity = parseInt(lastArg);
                itemParts = args.slice(0, -1);
            }

            const itemName = itemParts.join(' ');

            // Search for item
            const matches = await shopService.searchItems(guildId, itemName);

            if (matches.length === 0) {
                return message.reply(`❌ No items found matching "${itemName}". Use \`!shop\` to see available items.`);
            }

            if (matches.length > 1) {
                const suggestions = matches.slice(0, 5).map(m => `• ${m.icon} ${m.name}`).join('\n');
                return message.reply(`❌ Multiple items found. Please be more specific:\n${suggestions}`);
            }

            // Execute purchase
            const result = await shopService.buyItem(
                guildId,
                userId,
                matches[0].name,
                quantity,
                member,
                message.guild
            );

            if (!result.success) {
                return message.reply(result.message);
            }

            // Handle role changes for instant-use items
            if (result.instantUse) {
                await this.handleRoleChanges(message, result);
            }

            // Build response
            let response = result.message;
            if (result.usageMessage) {
                response += `\n\n${result.usageMessage}`;
            }

            return message.reply(response);

        } catch (error) {
            console.error('Buy command error:', error);
            return message.reply('❌ Purchase failed. Please try again.');
        }
    },

    // =========================================================================
    // INVENTORY COMMAND
    // =========================================================================

    /**
     * Display user inventory
     * Usage: !inv
     */
    async handleInventory(message, args, guildId, userId) {
        try {
            const items = await shopService.getDisplayInventory(guildId, userId);

            if (items.length === 0) {
                return message.reply('📦 Your inventory is empty. Buy items with `!buy <item>`.');
            }

            const embed = new EmbedBuilder()
                .setTitle('🎒 Your Inventory')
                .setColor(0x2ecc71)
                .setFooter({ text: 'Use !use <item> to use • !sell <item> to sell' });

            let description = '';
            for (const item of items) {
                const icon = item.shopData?.icon || '📦';
                const flags = [];
                
                if (item.shopData) {
                    if (item.shopData.usable) flags.push('🔧');
                    if (item.shopData.sellable) flags.push('💰');
                    if (item.shopData.tradable) flags.push('🔄');
                }

                description += `${icon} **${item.name}** x${item.quantity} ${flags.join('')}`;

                // Show expiration if applicable
                if (item.expiresAt) {
                    const timeLeft = new Date(item.expiresAt) - new Date();
                    if (timeLeft > 0) {
                        const hours = Math.floor(timeLeft / (60 * 60 * 1000));
                        const minutes = Math.floor((timeLeft % (60 * 60 * 1000)) / (60 * 1000));
                        description += ` ⏰ ${hours}h ${minutes}m`;
                    }
                }

                description += '\n';
            }

            embed.setDescription(description);

            return message.reply({ embeds: [embed] });

        } catch (error) {
            console.error('Inventory command error:', error);
            return message.reply('❌ Failed to load inventory.');
        }
    },

    // =========================================================================
    // USE COMMAND
    // =========================================================================

    /**
     * Use item from inventory
     * Usage: !use <item_name>
     */
    async handleUse(message, args, guildId, userId, member) {
        if (args.length === 0) {
            return message.reply('❌ Usage: `!use <item name>`');
        }

        const itemName = args.join(' ');

        try {
            const result = await shopService.useItem(
                guildId,
                userId,
                itemName,
                member,
                message.guild
            );

            if (!result.success) {
                return message.reply(result.message);
            }

            // Handle role changes
            await this.handleRoleChanges(message, result);

            // Build response
            let response = result.message;
            if (result.usageMessage) {
                response += `\n\n${result.usageMessage}`;
            }

            return message.reply(response);

        } catch (error) {
            console.error('Use command error:', error);
            return message.reply('❌ Failed to use item.');
        }
    },

    // =========================================================================
    // SELL COMMAND
    // =========================================================================

    /**
     * Sell item back to shop
     * Usage: !sell <item_name> [quantity]
     */
    async handleSell(message, args, guildId, userId) {
        if (args.length === 0) {
            return message.reply('❌ Usage: `!sell <item name> [quantity]`');
        }

        try {
            // Parse item name and quantity
            let quantity = 1;
            let itemParts = [...args];

            const lastArg = args[args.length - 1];
            if (/^\d+$/.test(lastArg) && args.length > 1) {
                quantity = parseInt(lastArg);
                itemParts = args.slice(0, -1);
            }

            const itemName = itemParts.join(' ');

            const result = await shopService.sellItem(guildId, userId, itemName, quantity);

            return message.reply(result.message);

        } catch (error) {
            console.error('Sell command error:', error);
            return message.reply('❌ Failed to sell item.');
        }
    },

    // =========================================================================
    // TRADE COMMANDS
    // =========================================================================

    /**
     * Initiate or accept trade
     * Usage: !trade @user
     */
    async handleTrade(message, args, guildId, userId) {
        const targetUser = message.mentions.users.first();

        if (!targetUser) {
            // Check if user has pending trade to accept
            const activeTrade = await shopService.getTradeStatus(guildId, userId);
            
            if (activeTrade && activeTrade.status === 'pending' && activeTrade.targetId === userId) {
                // Accept the pending trade
                const result = await shopService.acceptTrade(guildId, userId);
                
                if (result.success) {
                    return message.reply(
                        `${result.message}\n\n` +
                        `**Trade Commands:**\n` +
                        `\`!tradeadd <item> [qty]\` - Add item to offer\n` +
                        `\`!tradecash <amount>\` - Set cash offer\n` +
                        `\`!tradeconfirm\` - Confirm your offer\n` +
                        `\`!tradecancel\` - Cancel trade\n` +
                        `\`!tradestatus\` - View current offers`
                    );
                }
                
                return message.reply(result.message);
            }

            return message.reply('❌ Usage: `!trade @user` to start a trade');
        }

        if (targetUser.bot) {
            return message.reply('❌ You cannot trade with bots.');
        }

        if (targetUser.id === userId) {
            return message.reply('❌ You cannot trade with yourself.');
        }

        try {
            const result = await shopService.initiateTrade(
                guildId,
                userId,
                targetUser.id,
                message.channel.id
            );

            if (!result.success) {
                return message.reply(result.message);
            }

            return message.reply(
                `📦 Trade request sent to ${targetUser}!\n\n` +
                `${targetUser}, type \`!trade\` to accept the trade request.`
            );

        } catch (error) {
            console.error('Trade command error:', error);
            return message.reply('❌ Failed to start trade.');
        }
    },

    /**
     * Add item to trade offer
     * Usage: !tradeadd <item> [quantity]
     */
    async handleTradeAdd(message, args, guildId, userId) {
        if (args.length === 0) {
            return message.reply('❌ Usage: `!tradeadd <item name> [quantity]`');
        }

        try {
            let quantity = 1;
            let itemParts = [...args];

            const lastArg = args[args.length - 1];
            if (/^\d+$/.test(lastArg) && args.length > 1) {
                quantity = parseInt(lastArg);
                itemParts = args.slice(0, -1);
            }

            const itemName = itemParts.join(' ');

            const result = await shopService.addToTradeOffer(guildId, userId, itemName, quantity);

            if (!result.success) {
                return message.reply(result.message);
            }

            // Show updated trade status
            return this.handleTradeStatus(message, guildId, userId, result.message);

        } catch (error) {
            console.error('Trade add error:', error);
            return message.reply('❌ Failed to add item to trade.');
        }
    },

    /**
     * Add cash to trade offer
     * Usage: !tradecash <amount>
     */
    async handleTradeCash(message, args, guildId, userId) {
        if (args.length === 0) {
            return message.reply('❌ Usage: `!tradecash <amount>`');
        }

        const amount = parseInt(args[0]);
        if (isNaN(amount) || amount < 0) {
            return message.reply('❌ Amount must be a positive number.');
        }

        try {
            const result = await shopService.addCashToTrade(guildId, userId, amount);

            if (!result.success) {
                return message.reply(result.message);
            }

            return this.handleTradeStatus(message, guildId, userId, result.message);

        } catch (error) {
            console.error('Trade cash error:', error);
            return message.reply('❌ Failed to set cash offer.');
        }
    },

    /**
     * Confirm trade offer
     * Usage: !tradeconfirm
     */
    async handleTradeConfirm(message, guildId, userId) {
        try {
            const result = await shopService.confirmTrade(guildId, userId);

            if (!result.success) {
                return message.reply(result.message);
            }

            if (result.trade && result.trade.status === 'completed') {
                return message.reply(
                    `🎉 **Trade Completed!**\n\n` +
                    `Both parties have received their items and cash.`
                );
            }

            return message.reply(result.message);

        } catch (error) {
            console.error('Trade confirm error:', error);
            return message.reply('❌ Failed to confirm trade.');
        }
    },

    /**
     * Cancel trade
     * Usage: !tradecancel
     */
    async handleTradeCancel(message, guildId, userId) {
        try {
            const result = await shopService.cancelTrade(guildId, userId);
            return message.reply(result.message);

        } catch (error) {
            console.error('Trade cancel error:', error);
            return message.reply('❌ Failed to cancel trade.');
        }
    },

    /**
     * Show trade status
     * Usage: !tradestatus
     */
    async handleTradeStatus(message, guildId, userId, prefixMessage = null) {
        try {
            const trade = await shopService.getTradeStatus(guildId, userId);

            if (!trade) {
                return message.reply('❌ No active trade found.');
            }

            const embed = new EmbedBuilder()
                .setTitle('📦 Trade Status')
                .setColor(trade.status === 'negotiating' ? 0xf39c12 : 0x3498db);

            // Initiator offer
            let initiatorText = '';
            if (trade.initiatorOffer.items.length > 0) {
                initiatorText += trade.initiatorOffer.items
                    .map(i => `• ${i.name} x${i.quantity}`)
                    .join('\n');
            }
            if (trade.initiatorOffer.cash > 0) {
                initiatorText += `\n💵 $${trade.initiatorOffer.cash.toLocaleString()}`;
            }
            if (!initiatorText) initiatorText = '*No items offered*';
            initiatorText += `\n\n${trade.initiatorOffer.confirmed ? '✅ Confirmed' : '⏳ Not confirmed'}`;

            embed.addFields({
                name: `<@${trade.initiatorId}>'s Offer`,
                value: initiatorText,
                inline: true
            });

            // Target offer
            let targetText = '';
            if (trade.targetOffer.items.length > 0) {
                targetText += trade.targetOffer.items
                    .map(i => `• ${i.name} x${i.quantity}`)
                    .join('\n');
            }
            if (trade.targetOffer.cash > 0) {
                targetText += `\n💵 $${trade.targetOffer.cash.toLocaleString()}`;
            }
            if (!targetText) targetText = '*No items offered*';
            targetText += `\n\n${trade.targetOffer.confirmed ? '✅ Confirmed' : '⏳ Not confirmed'}`;

            embed.addFields({
                name: `<@${trade.targetId}>'s Offer`,
                value: targetText,
                inline: true
            });

            // Expiration
            const expiresIn = Math.max(0, new Date(trade.expiresAt) - new Date());
            const minutes = Math.floor(expiresIn / 60000);
            const seconds = Math.floor((expiresIn % 60000) / 1000);
            embed.setFooter({ text: `Expires in ${minutes}m ${seconds}s` });

            const content = prefixMessage ? `${prefixMessage}\n` : '';
            return message.reply({ content: content || undefined, embeds: [embed] });

        } catch (error) {
            console.error('Trade status error:', error);
            return message.reply('❌ Failed to get trade status.');
        }
    },

    // =========================================================================
    // ITEM INFO COMMAND
    // =========================================================================

    /**
     * Show detailed item information
     * Usage: !iteminfo <item_name>
     */
    async handleItemInfo(message, args, guildId) {
        if (args.length === 0) {
            return message.reply('❌ Usage: `!iteminfo <item name>`');
        }

        const itemName = args.join(' ');

        try {
            const item = await shopService.getItem(guildId, itemName);

            if (!item) {
                return message.reply(`❌ Item "${itemName}" not found.`);
            }

            // Determine rarity by price
            let rarity = 'Common';
            let rarityColor = 0x808080;
            if (item.price >= 10000) {
                rarity = 'Legendary';
                rarityColor = 0xffd700;
            } else if (item.price >= 5000) {
                rarity = 'Epic';
                rarityColor = 0x800080;
            } else if (item.price >= 1000) {
                rarity = 'Rare';
                rarityColor = 0x0000ff;
            } else if (item.price >= 500) {
                rarity = 'Uncommon';
                rarityColor = 0x00ff00;
            }

            const embed = new EmbedBuilder()
                .setTitle(`${item.icon} ${item.name}`)
                .setDescription(item.description)
                .setColor(rarityColor)
                .addFields(
                    { name: '💵 Price', value: `$${item.price.toLocaleString()}`, inline: true },
                    { name: '📦 Stock', value: item.stockRemaining === -1 ? '∞ Unlimited' : String(item.stockRemaining), inline: true },
                    { name: '🏷️ Rarity', value: rarity, inline: true },
                    { 
                        name: '📋 Properties', 
                        value: [
                            `Inventory: ${item.inventory ? '✅' : '❌ (instant use)'}`,
                            `Usable: ${item.usable ? '✅' : '❌'}`,
                            `Sellable: ${item.sellable ? '✅' : '❌'}`,
                            `Tradable: ${item.tradable ? '✅' : '❌'}`
                        ].join('\n'),
                        inline: false 
                    }
                );

            // Add requirements if any
            const requirements = [];
            if (item.roleRequired) {
                const role = message.guild.roles.cache.get(item.roleRequired);
                requirements.push(`Role: ${role ? role.name : 'Unknown'}`);
            }
            if (item.requiredBalance > 0) {
                requirements.push(`Balance: $${item.requiredBalance.toLocaleString()}`);
            }

            if (requirements.length > 0) {
                embed.addFields({
                    name: '🔒 Requirements',
                    value: requirements.join('\n'),
                    inline: false
                });
            }

            // Add effects if any
            const effects = [];
            if (item.roleGiven) {
                const role = message.guild.roles.cache.get(item.roleGiven);
                effects.push(`Grants: ${role ? role.name : 'Unknown Role'}`);
            }
            if (item.roleRemoved) {
                const role = message.guild.roles.cache.get(item.roleRemoved);
                effects.push(`Removes: ${role ? role.name : 'Unknown Role'}`);
            }

            if (effects.length > 0) {
                embed.addFields({
                    name: '✨ Effects',
                    value: effects.join('\n'),
                    inline: false
                });
            }

            embed.setFooter({ text: `Use !buy ${item.name} to purchase` });

            return message.reply({ embeds: [embed] });

        } catch (error) {
            console.error('Item info error:', error);
            return message.reply('❌ Failed to get item info.');
        }
    },

    // =========================================================================
    // HELPER METHODS
    // =========================================================================

    /**
     * Handle role grants/removals from item usage
     */
    async handleRoleChanges(message, result) {
        const { roleToGive, roleToRemove } = result;
        const member = message.member;
        const guild = message.guild;

        try {
            // Remove role first (if applicable)
            if (roleToRemove) {
                const roleId = shopService.extractRoleId(roleToRemove);
                const role = guild.roles.cache.get(roleId);
                
                if (role) {
                    const botMember = guild.members.me;
                    if (botMember.roles.highest.position > role.position) {
                        await member.roles.remove(role);
                        console.log(`Removed role ${role.name} from ${member.user.tag}`);
                    }
                }
            }

            // Add role (if applicable)
            if (roleToGive) {
                const roleId = shopService.extractRoleId(roleToGive);
                const role = guild.roles.cache.get(roleId);
                
                if (role) {
                    const botMember = guild.members.me;
                    if (botMember.roles.highest.position > role.position) {
                        await member.roles.add(role);
                        console.log(`Added role ${role.name} to ${member.user.tag}`);
                    }
                }
            }
        } catch (error) {
            console.error('Role change error:', error);
            // Don't throw - role changes are secondary to item purchase
        }
    }
};
