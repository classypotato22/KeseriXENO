/**
 * Shop Admin Commands
 * 
 * Admin commands for managing shop items, user inventories, and system configuration.
 * Requires Administrator permission or server owner.
 * 
 * COMMANDS:
 *   !additem <name> | <desc> | <price> | <icon> | <stock> | <inv> | <usable> | <sellable> | <tradable>
 *   !edititem <name> <property> <value>
 *   !delitem <name>
 *   !giveitem @user <item> [qty]
 *   !takeitem @user <item> [qty]
 *   !setstock <item> <quantity>
 *   !setprice <item> <price>
 *   !shoplist - List all items with details
 */

const { EmbedBuilder, PermissionFlagsBits } = require('discord.js');
const shopService = require('../../services/shopInventoryService');

module.exports = {
    name: 'shopAdmin',
    description: 'Admin commands for shop management',
    category: 'admin',

    /**
     * Main command handler
     */
    async execute(message, args, client, context) {
        // Guard: Commands require guild context
        if (!message.guild) {
            return false; // Let other handlers process - not a guild message
        }

        const command = args[0]?.toLowerCase();
        const guildId = message.guild.id;

        // List of admin-only shop commands this module handles
        const shopAdminCommands = [
            '!additem', '!edititem', '!delitem', '!deleteitem', '!removeitem',
            '!giveitem', '!takeitem', '!setstock', '!setprice',
            '!shoplist', '!listitems', '!itemrole', '!resetinv', '!resetinventory'
        ];

        // Only process if this is a shop admin command - check BEFORE permission
        if (!shopAdminCommands.includes(command)) {
            return false; // Not a shop admin command, let other handlers process
        }

        // Permission check - only for shop admin commands
        const isAdmin = this.checkAdminPermission(message);
        if (!isAdmin) {
            return message.reply('❌ You need Administrator permission to use this command.');
        }

        // Route to appropriate handler
        switch (command) {
            case '!additem':
                return this.handleAddItem(message, args.slice(1), guildId);

            case '!edititem':
                return this.handleEditItem(message, args.slice(1), guildId);

            case '!delitem':
            case '!deleteitem':
            case '!removeitem':
                return this.handleDeleteItem(message, args.slice(1), guildId);

            case '!giveitem':
                return this.handleGiveItem(message, args.slice(1), guildId);

            case '!takeitem':
                return this.handleTakeItem(message, args.slice(1), guildId);

            case '!setstock':
                return this.handleSetStock(message, args.slice(1), guildId);

            case '!setprice':
                return this.handleSetPrice(message, args.slice(1), guildId);

            case '!shoplist':
            case '!listitems':
                return this.handleShopList(message, args.slice(1), guildId);

            case '!itemrole':
                return this.handleItemRole(message, args.slice(1), guildId);

            case '!resetinv':
            case '!resetinventory':
                return this.handleResetInventory(message, args.slice(1), guildId);

            default:
                return false; // Not handled by this module
        }
    },

    /**
     * Check if user has admin permission
     */
    checkAdminPermission(message) {
        // Requires guild context
        if (!message.guild || !message.member) return false;

        // Server owner always has permission
        if (message.guild.ownerId === message.author.id) {
            return true;
        }

        // Check for Administrator permission
        if (message.member.permissions?.has(PermissionFlagsBits.Administrator)) {
            return true;
        }

        // Check for Manage Guild permission (alternative)
        if (message.member.permissions?.has(PermissionFlagsBits.ManageGuild)) {
            return true;
        }

        return false;
    },

    // =========================================================================
    // ADD ITEM COMMAND
    // =========================================================================

    /**
     * Add new item to shop
     * Format: !additem Name | Description | Price | Icon | Stock | Inventory | Usable | Sellable | Tradable
     */
    async handleAddItem(message, args, guildId) {
        if (args.length === 0) {
            return this.showAddItemHelp(message);
        }

        const input = args.join(' ');
        const parsed = shopService.parseAddItemInput(input);

        if (!parsed.success) {
            return message.reply(`❌ ${parsed.error}\n\n` + this.getAddItemFormat());
        }

        try {
            const result = await shopService.addOrUpdateItem(guildId, parsed.data);

            if (!result.success) {
                return message.reply(result.message);
            }

            // Build confirmation embed
            const item = result.item;
            const embed = new EmbedBuilder()
                .setTitle(`✅ Item Added: ${item.icon} ${item.name}`)
                .setColor(0x2ecc71)
                .setDescription(item.description)
                .addFields(
                    { name: '💵 Price', value: `$${item.price.toLocaleString()}`, inline: true },
                    { name: '📦 Stock', value: item.stockRemaining === -1 ? 'Unlimited' : String(item.stockRemaining), inline: true },
                    { name: '🏷️ Category', value: item.category || 'general', inline: true },
                    { 
                        name: '📋 Behavior', 
                        value: [
                            `Inventory: ${item.inventory ? '✅' : '❌'}`,
                            `Usable: ${item.usable ? '✅' : '❌'}`,
                            `Sellable: ${item.sellable ? '✅' : '❌'}`,
                            `Tradable: ${item.tradable ? '✅' : '❌'}`
                        ].join(' | '),
                        inline: false 
                    }
                );

            return message.reply({ embeds: [embed] });

        } catch (error) {
            console.error('Add item error:', error);
            return message.reply('❌ Failed to add item.');
        }
    },

    /**
     * Show add item help
     */
    showAddItemHelp(message) {
        const embed = new EmbedBuilder()
            .setTitle('📦 Add Item Help')
            .setColor(0x3498db)
            .setDescription(this.getAddItemFormat())
            .addFields(
                {
                    name: '📌 Examples',
                    value: [
                        '`!additem Healing Potion | Restores 50 HP | 100 | 🧪 | 10 | true | true | true | true`',
                        '`!additem Rare Sword | Legendary weapon | 5000 | ⚔️ | 1 | true | false | true | true`',
                        '`!additem Daily Bonus | Instant reward | 0 | 🎁 | -1 | false | false | false | false`'
                    ].join('\n\n'),
                    inline: false
                },
                {
                    name: '🔧 Behavior Guide',
                    value: [
                        '**Inventory=true**: Item is stored in user inventory',
                        '**Inventory=false**: Item is applied instantly on purchase',
                        '**Usable=true**: Item can be activated with !use',
                        '**Sellable=true**: Item can be sold back for 75% value',
                        '**Tradable=true**: Item can be traded with other users'
                    ].join('\n'),
                    inline: false
                }
            );

        return message.reply({ embeds: [embed] });
    },

    /**
     * Get add item format string
     */
    getAddItemFormat() {
        return '**Format:** `!additem Name | Description | Price | Icon | Stock | Inventory | Usable | Sellable | Tradable`\n\n' +
               '• **Stock**: -1 for unlimited\n' +
               '• **Inventory/Usable/Sellable/Tradable**: true or false';
    },

    // =========================================================================
    // EDIT ITEM COMMAND
    // =========================================================================

    /**
     * Edit item property
     * Usage: !edititem <name> <property> <value>
     */
    async handleEditItem(message, args, guildId) {
        if (args.length < 3) {
            return message.reply(
                '❌ Usage: `!edititem <item name> <property> <value>`\n\n' +
                '**Valid properties:**\n' +
                '`price`, `description`, `icon`, `stockRemaining`, `inventory`, `usable`, `sellable`, `tradable`, ' +
                '`roleRequired`, `roleGiven`, `roleRemoved`, `requiredBalance`, `usageMessage`, `category`'
            );
        }

        // Parse: first word(s) until a valid property is found
        const validProperties = [
            'price', 'description', 'icon', 'stockRemaining', 'stock',
            'inventory', 'usable', 'sellable', 'tradable',
            'roleRequired', 'roleGiven', 'roleRemoved',
            'requiredBalance', 'usageMessage', 'category'
        ];

        let propertyIndex = -1;
        let property = null;

        for (let i = 0; i < args.length; i++) {
            const arg = args[i].toLowerCase();
            // Map aliases
            const mapped = arg === 'stock' ? 'stockRemaining' : arg;
            if (validProperties.includes(mapped)) {
                propertyIndex = i;
                property = mapped;
                break;
            }
        }

        if (propertyIndex === -1 || propertyIndex === 0) {
            return message.reply('❌ Could not find a valid property in command.');
        }

        const itemName = args.slice(0, propertyIndex).join(' ');
        let value = args.slice(propertyIndex + 1).join(' ');

        // Parse value based on property type
        if (['price', 'stockRemaining', 'requiredBalance'].includes(property)) {
            value = parseInt(value);
            if (isNaN(value)) {
                return message.reply(`❌ ${property} must be a number.`);
            }
        } else if (['inventory', 'usable', 'sellable', 'tradable'].includes(property)) {
            value = value.toLowerCase() === 'true' || value.toLowerCase() === 't';
        }

        try {
            const result = await shopService.updateItemProperty(guildId, itemName, property, value);
            return message.reply(result.message);

        } catch (error) {
            console.error('Edit item error:', error);
            return message.reply('❌ Failed to edit item.');
        }
    },

    // =========================================================================
    // DELETE ITEM COMMAND
    // =========================================================================

    /**
     * Delete item from shop
     * Usage: !delitem <name>
     */
    async handleDeleteItem(message, args, guildId) {
        if (args.length === 0) {
            return message.reply('❌ Usage: `!delitem <item name>`');
        }

        const itemName = args.join(' ');

        try {
            const result = await shopService.deleteShopItem(guildId, itemName);
            return message.reply(result.message);

        } catch (error) {
            console.error('Delete item error:', error);
            return message.reply('❌ Failed to delete item.');
        }
    },

    // =========================================================================
    // GIVE ITEM COMMAND
    // =========================================================================

    /**
     * Give item to user
     * Usage: !giveitem @user <item> [quantity]
     */
    async handleGiveItem(message, args, guildId) {
        const targetUser = message.mentions.users.first();

        if (!targetUser) {
            return message.reply('❌ Usage: `!giveitem @user <item name> [quantity]`');
        }

        // Remove mention from args
        const remainingArgs = args.filter(a => !a.startsWith('<@'));

        if (remainingArgs.length === 0) {
            return message.reply('❌ Please specify an item name.');
        }

        // Parse quantity
        let quantity = 1;
        let itemParts = [...remainingArgs];

        const lastArg = remainingArgs[remainingArgs.length - 1];
        if (/^\d+$/.test(lastArg) && remainingArgs.length > 1) {
            quantity = parseInt(lastArg);
            itemParts = remainingArgs.slice(0, -1);
        }

        const itemName = itemParts.join(' ');

        try {
            const result = await shopService.giveItem(guildId, targetUser.id, itemName, quantity);
            return message.reply(result.message);

        } catch (error) {
            console.error('Give item error:', error);
            return message.reply('❌ Failed to give item.');
        }
    },

    // =========================================================================
    // TAKE ITEM COMMAND
    // =========================================================================

    /**
     * Take item from user
     * Usage: !takeitem @user <item> [quantity]
     */
    async handleTakeItem(message, args, guildId) {
        const targetUser = message.mentions.users.first();

        if (!targetUser) {
            return message.reply('❌ Usage: `!takeitem @user <item name> [quantity]`');
        }

        // Remove mention from args
        const remainingArgs = args.filter(a => !a.startsWith('<@'));

        if (remainingArgs.length === 0) {
            return message.reply('❌ Please specify an item name.');
        }

        // Parse quantity
        let quantity = 1;
        let itemParts = [...remainingArgs];

        const lastArg = remainingArgs[remainingArgs.length - 1];
        if (/^\d+$/.test(lastArg) && remainingArgs.length > 1) {
            quantity = parseInt(lastArg);
            itemParts = remainingArgs.slice(0, -1);
        }

        const itemName = itemParts.join(' ');

        try {
            const result = await shopService.takeItem(guildId, targetUser.id, itemName, quantity);
            return message.reply(result.message);

        } catch (error) {
            console.error('Take item error:', error);
            return message.reply('❌ Failed to take item.');
        }
    },

    // =========================================================================
    // SET STOCK COMMAND
    // =========================================================================

    /**
     * Set item stock
     * Usage: !setstock <item> <quantity>
     */
    async handleSetStock(message, args, guildId) {
        if (args.length < 2) {
            return message.reply('❌ Usage: `!setstock <item name> <quantity>`\nUse -1 for unlimited stock.');
        }

        const quantity = parseInt(args[args.length - 1]);
        if (isNaN(quantity)) {
            return message.reply('❌ Quantity must be a number. Use -1 for unlimited.');
        }

        const itemName = args.slice(0, -1).join(' ');

        try {
            const result = await shopService.updateItemProperty(guildId, itemName, 'stockRemaining', quantity);
            return message.reply(result.message);

        } catch (error) {
            console.error('Set stock error:', error);
            return message.reply('❌ Failed to set stock.');
        }
    },

    // =========================================================================
    // SET PRICE COMMAND
    // =========================================================================

    /**
     * Set item price
     * Usage: !setprice <item> <price>
     */
    async handleSetPrice(message, args, guildId) {
        if (args.length < 2) {
            return message.reply('❌ Usage: `!setprice <item name> <price>`');
        }

        const price = parseInt(args[args.length - 1]);
        if (isNaN(price) || price < 0) {
            return message.reply('❌ Price must be a non-negative number.');
        }

        const itemName = args.slice(0, -1).join(' ');

        try {
            const result = await shopService.updateItemProperty(guildId, itemName, 'price', price);
            return message.reply(result.message);

        } catch (error) {
            console.error('Set price error:', error);
            return message.reply('❌ Failed to set price.');
        }
    },

    // =========================================================================
    // SHOP LIST COMMAND
    // =========================================================================

    /**
     * List all shop items with full details
     * Usage: !shoplist [page]
     */
    async handleShopList(message, args, guildId) {
        try {
            const items = await shopService.getShop(guildId);

            if (items.length === 0) {
                return message.reply('🛍️ Shop is empty. Use `!additem` to add items.');
            }

            // Pagination
            const itemsPerPage = 5;
            const page = Math.max(1, parseInt(args[0]) || 1);
            const totalPages = Math.ceil(items.length / itemsPerPage);
            const startIdx = (page - 1) * itemsPerPage;
            const pageItems = items.slice(startIdx, startIdx + itemsPerPage);

            const embed = new EmbedBuilder()
                .setTitle('📋 Shop Item List (Admin)')
                .setColor(0x9b59b6)
                .setFooter({ text: `Page ${page}/${totalPages} • ${items.length} total items` });

            for (const item of pageItems) {
                const stockText = item.stockRemaining === -1 ? '∞' : item.stockRemaining;
                const flags = [
                    item.inventory ? 'INV' : 'INSTANT',
                    item.usable ? 'USE' : '',
                    item.sellable ? 'SELL' : '',
                    item.tradable ? 'TRADE' : ''
                ].filter(Boolean).join(' ');

                let fieldValue = `${item.description}\n`;
                fieldValue += `💵 $${item.price.toLocaleString()} | 📦 ${stockText}\n`;
                fieldValue += `Flags: \`${flags}\``;

                if (item.roleRequired || item.roleGiven || item.roleRemoved) {
                    const roles = [];
                    if (item.roleRequired) roles.push(`Req: <@&${item.roleRequired}>`);
                    if (item.roleGiven) roles.push(`Give: <@&${item.roleGiven}>`);
                    if (item.roleRemoved) roles.push(`Remove: <@&${item.roleRemoved}>`);
                    fieldValue += `\nRoles: ${roles.join(' | ')}`;
                }

                if (item.requiredBalance > 0) {
                    fieldValue += `\nMin Balance: $${item.requiredBalance.toLocaleString()}`;
                }

                embed.addFields({
                    name: `${item.icon} ${item.name}`,
                    value: fieldValue,
                    inline: false
                });
            }

            return message.reply({ embeds: [embed] });

        } catch (error) {
            console.error('Shop list error:', error);
            return message.reply('❌ Failed to list items.');
        }
    },

    // =========================================================================
    // ITEM ROLE COMMAND
    // =========================================================================

    /**
     * Set role properties for item
     * Usage: !itemrole <item> <required|given|removed> <@role|none>
     */
    async handleItemRole(message, args, guildId) {
        if (args.length < 3) {
            return message.reply(
                '❌ Usage: `!itemrole <item name> <required|given|removed> <@role|none>`\n\n' +
                '**Examples:**\n' +
                '`!itemrole VIP Pass given @VIP`\n' +
                '`!itemrole Premium Item required @Member`\n' +
                '`!itemrole Demotion removed @Verified`\n' +
                '`!itemrole VIP Pass given none` (remove role effect)'
            );
        }

        // Find role type keyword
        const roleTypes = ['required', 'given', 'removed'];
        let typeIndex = -1;
        let roleType = null;

        for (let i = 0; i < args.length; i++) {
            if (roleTypes.includes(args[i].toLowerCase())) {
                typeIndex = i;
                roleType = args[i].toLowerCase();
                break;
            }
        }

        if (typeIndex === -1 || typeIndex === 0) {
            return message.reply('❌ Please specify role type: `required`, `given`, or `removed`');
        }

        const itemName = args.slice(0, typeIndex).join(' ');
        const roleArg = args.slice(typeIndex + 1).join(' ');

        // Determine role ID or null
        let roleId = null;
        if (roleArg.toLowerCase() !== 'none' && roleArg.toLowerCase() !== 'null') {
            const role = message.mentions.roles.first();
            if (role) {
                roleId = role.id;
            } else {
                // Try to extract role ID from string
                roleId = shopService.extractRoleId(roleArg);
            }
        }

        // Map role type to property name
        const propertyMap = {
            'required': 'roleRequired',
            'given': 'roleGiven',
            'removed': 'roleRemoved'
        };

        try {
            const result = await shopService.updateItemProperty(
                guildId,
                itemName,
                propertyMap[roleType],
                roleId
            );

            return message.reply(result.message);

        } catch (error) {
            console.error('Item role error:', error);
            return message.reply('❌ Failed to update item role.');
        }
    },

    // =========================================================================
    // RESET INVENTORY COMMAND
    // =========================================================================

    /**
     * Reset inventory for a user or the whole server
     * Usage: !resetinv <all|@user>
     */
    async handleResetInventory(message, args, guildId) {
        if (args.length === 0) {
            return message.reply(
                '❌ Usage:\n' +
                '`!resetinv @user` — Reset a specific user\'s inventory\n' +
                '`!resetinv all` — Reset ALL inventories for this server'
            );
        }

        const target = args[0].toLowerCase();

        if (target === 'all') {
            // Confirm before wiping all
            const confirmMsg = await message.reply(
                '⚠️ **Are you sure?** This will delete ALL user inventories for this server.\n' +
                'Reply `yes` within 15 seconds to confirm.'
            );

            try {
                const filter = m => m.author.id === message.author.id && m.content.toLowerCase() === 'yes';
                const collected = await message.channel.awaitMessages({ filter, max: 1, time: 15000, errors: ['time'] });

                if (collected.size > 0) {
                    const result = await shopService.resetInventory(guildId, 'all');
                    return message.reply(result.message);
                }
            } catch {
                return message.reply('❌ Cancelled — no inventories were reset.');
            }
        } else {
            // Specific user
            const targetUser = message.mentions.users.first();
            if (!targetUser) {
                return message.reply('❌ Please mention a user or use `all`.\nUsage: `!resetinv @user` or `!resetinv all`');
            }

            try {
                const result = await shopService.resetInventory(guildId, targetUser.id);
                return message.reply(result.message);
            } catch (error) {
                console.error('Reset inventory error:', error);
                return message.reply('❌ Failed to reset inventory.');
            }
        }
    }
};
