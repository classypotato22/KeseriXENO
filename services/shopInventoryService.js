/**
 * Shop Inventory Service
 * 
 * Production-grade service layer for shop, inventory, and trade operations.
 * All operations are guild-scoped for complete server isolation.
 * 
 * Features:
 * - Full item lifecycle (buy, use, sell, trade)
 * - Atomic transactions for trade operations
 * - Race condition protection
 * - Comprehensive validation
 * - Role management integration
 * 
 * USAGE:
 *   const shopService = require('./services/shopInventoryService');
 *   
 *   // Buy item
 *   const result = await shopService.buyItem(guildId, userId, 'Sword', 1, userBalance, member, guild);
 *   
 *   // Use item
 *   const useResult = await shopService.useItem(guildId, userId, 'Potion', member, guild);
 */

const ShopItem = require('../models/ShopItem');
const UserInventory = require('../models/UserInventory');
const Trade = require('../models/Trade');
const mongoose = require('mongoose');

// Import economy service for balance operations
let economy;
try {
    economy = require('./economy');
} catch (e) {
    console.warn('Economy service not loaded yet, will be loaded on demand');
}

/**
 * Get economy service (lazy load)
 */
function getEconomy() {
    if (!economy) {
        economy = require('./economy');
    }
    return economy;
}

// ============================================================================
// VALIDATION HELPERS
// ============================================================================

/**
 * Validate guild context
 */
function assertGuild(guildId) {
    if (!guildId) {
        throw new Error('Guild context required - shop operations must be guild-scoped');
    }
}

/**
 * Validate positive quantity
 */
function assertPositiveQuantity(quantity) {
    if (!Number.isInteger(quantity) || quantity < 1) {
        throw new Error('Quantity must be a positive integer');
    }
}

/**
 * Parse quantity from string (supports abbreviations)
 */
function parseQuantity(input, maxQuantity = Infinity) {
    if (!input) return 1;
    
    const str = String(input).toLowerCase().trim();
    
    if (str === 'all' || str === 'max') {
        return Math.min(maxQuantity, 999999);
    }
    
    const num = parseInt(str);
    if (isNaN(num) || num < 1) {
        return 1;
    }
    
    return Math.min(num, maxQuantity);
}

/**
 * Extract role ID from various formats
 */
function extractRoleId(input) {
    if (!input) return null;
    if (typeof input !== 'string') return input;
    
    input = input.trim();
    
    // Already a role ID
    if (/^\d{17,19}$/.test(input)) {
        return input;
    }
    
    // Discord mention format <@&roleId>
    const match = input.match(/<@&(\d{17,19})>/);
    if (match) {
        return match[1];
    }
    
    return input;
}

/**
 * Format currency for display
 */
function formatCurrency(amount) {
    return `$${amount.toLocaleString()}`;
}

// ============================================================================
// SHOP OPERATIONS
// ============================================================================

/**
 * Get all shop items for a guild
 */
async function getShop(guildId) {
    assertGuild(guildId);
    return ShopItem.getGuildShop(guildId);
}

/**
 * Get a single shop item by name
 */
async function getItem(guildId, itemName) {
    assertGuild(guildId);
    return ShopItem.findByName(guildId, itemName);
}

/**
 * Search for items matching a query
 */
async function searchItems(guildId, query) {
    assertGuild(guildId);
    if (!query) return [];
    
    const searchLower = query.toLowerCase().trim();
    const allItems = await ShopItem.getGuildShop(guildId);
    
    // Exact match
    const exact = allItems.filter(item => 
        item.name.toLowerCase() === searchLower
    );
    if (exact.length === 1) return exact;
    
    // Starts with
    const startsWith = allItems.filter(item =>
        item.name.toLowerCase().startsWith(searchLower)
    );
    if (startsWith.length > 0) return startsWith;
    
    // Contains
    const contains = allItems.filter(item =>
        item.name.toLowerCase().includes(searchLower)
    );
    
    return contains;
}

/**
 * Buy item from shop
 * 
 * Validates all requirements before deducting money.
 * Handles both inventory items and instant-use items.
 * 
 * @param {string} guildId - Guild ID
 * @param {string} userId - Discord user ID
 * @param {string} itemName - Item name
 * @param {number} quantity - Quantity to buy
 * @param {GuildMember} member - Discord guild member
 * @param {Guild} guild - Discord guild
 * @returns {Promise<{success: boolean, message: string, ...}>}
 */
async function buyItem(guildId, userId, itemName, quantity = 1, member, guild) {
    assertGuild(guildId);
    assertPositiveQuantity(quantity);
    
    // Find the item
    const item = await ShopItem.findByName(guildId, itemName);
    if (!item) {
        return { 
            success: false, 
            message: `❌ Item "${itemName}" not found in shop.`
        };
    }
    
    const totalPrice = item.price * quantity;
    
    // Get user balance
    const eco = getEconomy();
    const balance = await eco.getBalance(guildId, userId);
    const totalBalance = balance.cash + balance.bank;
    
    // =========================================================================
    // PRE-PURCHASE VALIDATIONS (before money is deducted)
    // =========================================================================
    
    // 1. Check cash balance
    if (balance.cash < totalPrice) {
        return {
            success: false,
            message: `❌ Insufficient cash! You have ${formatCurrency(balance.cash)} but need ${formatCurrency(totalPrice)}.`
        };
    }
    
    // 2. Check required total balance
    if (item.requiredBalance > 0 && totalBalance < item.requiredBalance) {
        return {
            success: false,
            message: `❌ You need at least ${formatCurrency(item.requiredBalance)} total balance to buy this item!`
        };
    }
    
    // 3. Check required role
    if (item.roleRequired) {
        const roleId = extractRoleId(item.roleRequired);
        if (!member.roles.cache.has(roleId)) {
            const role = guild.roles.cache.get(roleId);
            const roleName = role ? role.name : 'Unknown Role';
            return {
                success: false,
                message: `❌ You need the **${roleName}** role to buy this item!`
            };
        }
    }
    
    // 4. Check stock
    if (item.stockRemaining !== -1 && item.stockRemaining < quantity) {
        if (item.stockRemaining === 0) {
            return {
                success: false,
                message: `❌ **${item.name}** is out of stock!`
            };
        }
        return {
            success: false,
            message: `❌ Only ${item.stockRemaining} of **${item.name}** left in stock!`
        };
    }
    
    // =========================================================================
    // EXECUTE PURCHASE
    // =========================================================================
    
    // Decrement stock (atomic operation)
    if (item.stockRemaining !== -1) {
        const stockResult = await ShopItem.decrementStock(guildId, item.name, quantity);
        if (!stockResult) {
            return {
                success: false,
                message: `❌ Failed to purchase - item may be out of stock.`
            };
        }
    }
    
    // Deduct cash
    const deductResult = await eco.deductCash(guildId, userId, totalPrice, 'shop_purchase');
    if (!deductResult.success) {
        // Rollback stock if deduction failed
        if (item.stockRemaining !== -1) {
            await ShopItem.findOneAndUpdate(
                { guildId, name: item.name },
                { $inc: { stockRemaining: quantity } }
            );
        }
        return {
            success: false,
            message: `❌ Failed to deduct payment.`
        };
    }
    
    // =========================================================================
    // HANDLE ITEM DELIVERY
    // =========================================================================
    
    const result = {
        success: true,
        item: item,
        quantity: quantity,
        totalPrice: totalPrice,
        newCash: deductResult.cash
    };
    
    // If inventory = true, add to inventory
    if (item.inventory === true) {
        await UserInventory.addItem(guildId, userId, item.name, quantity);
        
        result.addedToInventory = true;
        result.message = `✅ Purchased ${quantity}x **${item.name}** for ${formatCurrency(totalPrice)}!`;
        
        if (item.usable) {
            result.message += `\n📦 Use \`!use ${item.name}\` to activate it.`;
        } else {
            result.message += `\n📦 Added to your inventory.`;
        }
    } else {
        // inventory = false means instant use
        result.instantUse = true;
        result.roleToGive = item.roleGiven;
        result.roleToRemove = item.roleRemoved;
        result.usageMessage = item.usageMessage;
        result.message = `✅ Purchased ${quantity}x **${item.name}** for ${formatCurrency(totalPrice)}!`;
        result.message += `\n⚡ Effects applied immediately!`;
    }
    
    return result;
}

/**
 * Use an item from inventory
 * 
 * @param {string} guildId - Guild ID
 * @param {string} userId - Discord user ID
 * @param {string} itemName - Item name
 * @param {GuildMember} member - Discord guild member
 * @param {Guild} guild - Discord guild
 */
async function useItem(guildId, userId, itemName, member, guild) {
    assertGuild(guildId);
    
    // Check if item exists in inventory
    const hasItem = await UserInventory.hasItem(guildId, userId, itemName);
    if (!hasItem) {
        return {
            success: false,
            message: `❌ You don't have **${itemName}** in your inventory!`
        };
    }
    
    // Get item data from shop
    const item = await ShopItem.findByName(guildId, itemName);
    if (!item) {
        return {
            success: false,
            message: `❌ Item no longer exists in shop.`
        };
    }
    
    // Check if item is usable
    if (!item.usable) {
        return {
            success: false,
            message: `❌ **${item.name}** cannot be used.`
        };
    }
    
    // Check role requirement for use
    if (item.roleRequired) {
        const roleId = extractRoleId(item.roleRequired);
        if (!member.roles.cache.has(roleId)) {
            const role = guild.roles.cache.get(roleId);
            const roleName = role ? role.name : 'Unknown Role';
            return {
                success: false,
                message: `❌ You need the **${roleName}** role to use this item!`
            };
        }
    }
    
    // Remove from inventory
    const removeResult = await UserInventory.removeItem(guildId, userId, item.name, 1);
    if (!removeResult.success) {
        return {
            success: false,
            message: `❌ Failed to consume item: ${removeResult.error}`
        };
    }
    
    return {
        success: true,
        item: item,
        roleToGive: item.roleGiven,
        roleToRemove: item.roleRemoved,
        usageMessage: item.usageMessage,
        message: `✅ Used **${item.name}**!`
    };
}

/**
 * Sell item back to shop
 * 
 * @param {string} guildId - Guild ID
 * @param {string} userId - Discord user ID
 * @param {string} itemName - Item name
 * @param {number} quantity - Quantity to sell
 */
async function sellItem(guildId, userId, itemName, quantity = 1) {
    assertGuild(guildId);
    assertPositiveQuantity(quantity);
    
    // Check if item exists in inventory
    const currentQuantity = await UserInventory.getItemQuantity(guildId, userId, itemName);
    if (currentQuantity < quantity) {
        if (currentQuantity === 0) {
            return {
                success: false,
                message: `❌ You don't have **${itemName}** in your inventory!`
            };
        }
        return {
            success: false,
            message: `❌ You only have ${currentQuantity}x **${itemName}**!`
        };
    }
    
    // Get item data from shop
    const item = await ShopItem.findByName(guildId, itemName);
    if (!item) {
        return {
            success: false,
            message: `❌ Item no longer exists in shop.`
        };
    }
    
    // Check if item is sellable
    if (!item.sellable) {
        return {
            success: false,
            message: `❌ **${item.name}** cannot be sold.`
        };
    }
    
    // Calculate sell price (75% of original)
    const sellPrice = Math.floor(item.price * 0.75) * quantity;
    
    // Remove from inventory
    const removeResult = await UserInventory.removeItem(guildId, userId, item.name, quantity);
    if (!removeResult.success) {
        return {
            success: false,
            message: `❌ Failed to sell item: ${removeResult.error}`
        };
    }
    
    // Add cash
    const eco = getEconomy();
    await eco.addCash(guildId, userId, sellPrice, 'shop_sell');
    
    return {
        success: true,
        item: item,
        quantity: quantity,
        sellPrice: sellPrice,
        message: `✅ Sold ${quantity}x **${item.name}** for ${formatCurrency(sellPrice)}!`
    };
}

// ============================================================================
// INVENTORY OPERATIONS
// ============================================================================

/**
 * Get user's inventory with item details
 */
async function getInventory(guildId, userId) {
    assertGuild(guildId);
    
    const inventoryItems = await UserInventory.getInventory(guildId, userId);
    
    // Enrich with item data
    const enrichedItems = [];
    for (const invItem of inventoryItems) {
        const shopItem = await ShopItem.findByName(guildId, invItem.name);
        enrichedItems.push({
            ...invItem,
            shopData: shopItem || null
        });
    }
    
    return enrichedItems;
}

/**
 * Get displayable inventory (only tradable/usable items)
 */
async function getDisplayInventory(guildId, userId) {
    const items = await getInventory(guildId, userId);
    
    return items.filter(item => {
        if (!item.shopData) return true; // Show orphaned items
        // Show usable, sellable, or tradable items
        return item.shopData.usable || item.shopData.sellable || item.shopData.tradable;
    });
}

// ============================================================================
// TRADE OPERATIONS
// ============================================================================

/**
 * Initiate a trade with another user
 */
async function initiateTrade(guildId, initiatorId, targetId, channelId) {
    assertGuild(guildId);
    
    if (initiatorId === targetId) {
        return {
            success: false,
            message: `❌ You cannot trade with yourself!`
        };
    }
    
    try {
        const trade = await Trade.createTrade(guildId, initiatorId, targetId, channelId);
        return {
            success: true,
            trade: trade,
            message: `📦 Trade request sent! Waiting for <@${targetId}> to accept.`
        };
    } catch (error) {
        return {
            success: false,
            message: `❌ ${error.message}`
        };
    }
}

/**
 * Accept a trade request
 */
async function acceptTrade(guildId, userId) {
    assertGuild(guildId);
    
    const trade = await Trade.getActiveTrade(guildId, userId);
    if (!trade) {
        return {
            success: false,
            message: `❌ No pending trade request found.`
        };
    }
    
    if (trade.status !== 'pending') {
        return {
            success: false,
            message: `❌ Trade is already in progress or completed.`
        };
    }
    
    if (trade.targetId !== userId) {
        return {
            success: false,
            message: `❌ Only the trade target can accept.`
        };
    }
    
    try {
        const updatedTrade = await Trade.acceptTrade(trade._id, userId);
        return {
            success: true,
            trade: updatedTrade,
            message: `✅ Trade accepted! You can now add items to your offer.`
        };
    } catch (error) {
        return {
            success: false,
            message: `❌ ${error.message}`
        };
    }
}

/**
 * Add item to trade offer
 */
async function addToTradeOffer(guildId, userId, itemName, quantity = 1) {
    assertGuild(guildId);
    assertPositiveQuantity(quantity);
    
    const trade = await Trade.getActiveTrade(guildId, userId);
    if (!trade) {
        return {
            success: false,
            message: `❌ No active trade found.`
        };
    }
    
    if (trade.status !== 'negotiating') {
        return {
            success: false,
            message: `❌ Trade is not in negotiation phase.`
        };
    }
    
    // Verify user has the item
    const hasItem = await UserInventory.hasItem(guildId, userId, itemName, quantity);
    if (!hasItem) {
        return {
            success: false,
            message: `❌ You don't have ${quantity}x **${itemName}** in your inventory!`
        };
    }
    
    // Verify item is tradable
    const item = await ShopItem.findByName(guildId, itemName);
    if (!item) {
        return {
            success: false,
            message: `❌ Item not found in shop.`
        };
    }
    
    if (!item.tradable) {
        return {
            success: false,
            message: `❌ **${item.name}** cannot be traded.`
        };
    }
    
    try {
        const updatedTrade = await Trade.addItemToOffer(trade._id, userId, item.name, quantity);
        return {
            success: true,
            trade: updatedTrade,
            message: `✅ Added ${quantity}x **${item.name}** to your offer.`
        };
    } catch (error) {
        return {
            success: false,
            message: `❌ ${error.message}`
        };
    }
}

/**
 * Add cash to trade offer
 */
async function addCashToTrade(guildId, userId, amount) {
    assertGuild(guildId);
    
    if (amount < 0) {
        return {
            success: false,
            message: `❌ Amount must be positive.`
        };
    }
    
    const trade = await Trade.getActiveTrade(guildId, userId);
    if (!trade) {
        return {
            success: false,
            message: `❌ No active trade found.`
        };
    }
    
    // Verify user has enough cash
    const eco = getEconomy();
    const balance = await eco.getBalance(guildId, userId);
    if (balance.cash < amount) {
        return {
            success: false,
            message: `❌ You don't have ${formatCurrency(amount)} cash!`
        };
    }
    
    try {
        const updatedTrade = await Trade.addCashToOffer(trade._id, userId, amount);
        return {
            success: true,
            trade: updatedTrade,
            message: `✅ Set your cash offer to ${formatCurrency(amount)}.`
        };
    } catch (error) {
        return {
            success: false,
            message: `❌ ${error.message}`
        };
    }
}

/**
 * Confirm trade offer
 */
async function confirmTrade(guildId, userId) {
    assertGuild(guildId);
    
    const trade = await Trade.getActiveTrade(guildId, userId);
    if (!trade) {
        return {
            success: false,
            message: `❌ No active trade found.`
        };
    }
    
    try {
        const updatedTrade = await Trade.confirmOffer(trade._id, userId);
        
        if (updatedTrade.status === 'confirmed') {
            // Both parties confirmed - execute trade
            return await executeTrade(guildId, updatedTrade._id);
        }
        
        return {
            success: true,
            trade: updatedTrade,
            message: `✅ You confirmed your offer. Waiting for the other party to confirm.`
        };
    } catch (error) {
        return {
            success: false,
            message: `❌ ${error.message}`
        };
    }
}

/**
 * Execute a confirmed trade (internal)
 */
async function executeTrade(guildId, tradeId) {
    const session = await mongoose.startSession();
    
    try {
        session.startTransaction();
        
        const trade = await Trade.findById(tradeId);
        if (!trade || trade.status !== 'confirmed') {
            throw new Error('Trade not ready for execution');
        }
        
        const { initiatorId, targetId } = trade;
        const eco = getEconomy();
        
        // Validate all items and cash before execution
        
        // Validate initiator's offer
        for (const item of trade.initiatorOffer.items) {
            const hasItem = await UserInventory.hasItem(guildId, initiatorId, item.name, item.quantity);
            if (!hasItem) {
                throw new Error(`Initiator no longer has ${item.quantity}x ${item.name}`);
            }
        }
        
        if (trade.initiatorOffer.cash > 0) {
            const balance = await eco.getBalance(guildId, initiatorId);
            if (balance.cash < trade.initiatorOffer.cash) {
                throw new Error('Initiator no longer has enough cash');
            }
        }
        
        // Validate target's offer
        for (const item of trade.targetOffer.items) {
            const hasItem = await UserInventory.hasItem(guildId, targetId, item.name, item.quantity);
            if (!hasItem) {
                throw new Error(`Target no longer has ${item.quantity}x ${item.name}`);
            }
        }
        
        if (trade.targetOffer.cash > 0) {
            const balance = await eco.getBalance(guildId, targetId);
            if (balance.cash < trade.targetOffer.cash) {
                throw new Error('Target no longer has enough cash');
            }
        }
        
        // Execute item transfers
        
        // Initiator items -> Target
        for (const item of trade.initiatorOffer.items) {
            await UserInventory.removeItem(guildId, initiatorId, item.name, item.quantity);
            await UserInventory.addItem(guildId, targetId, item.name, item.quantity);
        }
        
        // Target items -> Initiator
        for (const item of trade.targetOffer.items) {
            await UserInventory.removeItem(guildId, targetId, item.name, item.quantity);
            await UserInventory.addItem(guildId, initiatorId, item.name, item.quantity);
        }
        
        // Execute cash transfers
        if (trade.initiatorOffer.cash > 0) {
            await eco.deductCash(guildId, initiatorId, trade.initiatorOffer.cash, 'trade');
            await eco.addCash(guildId, targetId, trade.initiatorOffer.cash, 'trade');
        }
        
        if (trade.targetOffer.cash > 0) {
            await eco.deductCash(guildId, targetId, trade.targetOffer.cash, 'trade');
            await eco.addCash(guildId, initiatorId, trade.targetOffer.cash, 'trade');
        }
        
        // Mark trade as completed
        await Trade.completeTrade(tradeId);
        
        await session.commitTransaction();
        
        return {
            success: true,
            trade: await Trade.findById(tradeId),
            message: `✅ Trade completed successfully!`
        };
        
    } catch (error) {
        await session.abortTransaction();
        
        // Cancel the trade
        await Trade.findByIdAndUpdate(tradeId, {
            status: 'cancelled',
            completionReason: `Trade failed: ${error.message}`
        });
        
        return {
            success: false,
            message: `❌ Trade failed: ${error.message}`
        };
    } finally {
        session.endSession();
    }
}

/**
 * Cancel active trade
 */
async function cancelTrade(guildId, userId, reason = 'Cancelled by user') {
    assertGuild(guildId);
    
    const trade = await Trade.getActiveTrade(guildId, userId);
    if (!trade) {
        return {
            success: false,
            message: `❌ No active trade found.`
        };
    }
    
    try {
        await Trade.cancelTrade(trade._id, userId, reason);
        return {
            success: true,
            message: `✅ Trade cancelled.`
        };
    } catch (error) {
        return {
            success: false,
            message: `❌ ${error.message}`
        };
    }
}

/**
 * Get active trade status
 */
async function getTradeStatus(guildId, userId) {
    assertGuild(guildId);
    return Trade.getActiveTrade(guildId, userId);
}

// ============================================================================
// ADMIN OPERATIONS
// ============================================================================

/**
 * Add or update a shop item
 */
async function addOrUpdateItem(guildId, itemData) {
    assertGuild(guildId);
    
    if (!itemData.name || !itemData.name.trim()) {
        return {
            success: false,
            message: `❌ Item name is required.`
        };
    }
    
    if (itemData.price !== undefined && (isNaN(itemData.price) || itemData.price < 0)) {
        return {
            success: false,
            message: `❌ Price must be a non-negative number.`
        };
    }
    
    try {
        const item = await ShopItem.upsertItem(guildId, itemData);
        return {
            success: true,
            item: item,
            message: `✅ Item **${item.name}** saved to shop.`
        };
    } catch (error) {
        return {
            success: false,
            message: `❌ Failed to save item: ${error.message}`
        };
    }
}

/**
 * Delete a shop item
 */
async function deleteShopItem(guildId, itemName) {
    assertGuild(guildId);
    
    const item = await ShopItem.findByName(guildId, itemName);
    if (!item) {
        return {
            success: false,
            message: `❌ Item "${itemName}" not found.`
        };
    }
    
    await ShopItem.deleteOne({ guildId, name: item.name });
    
    return {
        success: true,
        message: `✅ Deleted **${item.name}** from shop.`
    };
}

/**
 * Update specific item property
 */
async function updateItemProperty(guildId, itemName, property, value) {
    assertGuild(guildId);
    
    const item = await ShopItem.findByName(guildId, itemName);
    if (!item) {
        return {
            success: false,
            message: `❌ Item "${itemName}" not found.`
        };
    }
    
    const validProperties = [
        'price', 'description', 'icon', 'stockRemaining',
        'inventory', 'usable', 'sellable', 'tradable',
        'roleRequired', 'roleGiven', 'roleRemoved',
        'requiredBalance', 'usageMessage', 'category'
    ];
    
    if (!validProperties.includes(property)) {
        return {
            success: false,
            message: `❌ Invalid property. Valid: ${validProperties.join(', ')}`
        };
    }
    
    await ShopItem.findOneAndUpdate(
        { guildId, name: item.name },
        { $set: { [property]: value } }
    );
    
    return {
        success: true,
        message: `✅ Updated **${item.name}**.${property} = ${value}`
    };
}

/**
 * Give item directly to user (admin)
 */
async function giveItem(guildId, userId, itemName, quantity = 1) {
    assertGuild(guildId);
    assertPositiveQuantity(quantity);
    
    // Verify item exists
    const item = await ShopItem.findByName(guildId, itemName);
    if (!item) {
        return {
            success: false,
            message: `❌ Item "${itemName}" not found in shop.`
        };
    }
    
    await UserInventory.addItem(guildId, userId, item.name, quantity);
    
    return {
        success: true,
        message: `✅ Gave ${quantity}x **${item.name}** to <@${userId}>.`
    };
}

/**
 * Take item from user (admin)
 */
async function takeItem(guildId, userId, itemName, quantity = 1) {
    assertGuild(guildId);
    assertPositiveQuantity(quantity);
    
    const result = await UserInventory.removeItem(guildId, userId, itemName, quantity);
    
    if (!result.success) {
        return {
            success: false,
            message: `❌ ${result.error}`
        };
    }
    
    return {
        success: true,
        message: `✅ Removed ${quantity}x **${itemName}** from <@${userId}>.`
    };
}

// ============================================================================
// UTILITY OPERATIONS
// ============================================================================

/**
 * Clean up expired items and trades
 */
async function cleanupExpired(guildId = null) {
    const expiredTrades = await Trade.cleanExpired();
    
    // Clean expired inventory items (would need iteration over users)
    // This is expensive, so typically run on a schedule
    
    return {
        expiredTrades
    };
}

/**
 * Parse admin command input format
 * Format: Name | Description | Price | Icon | Stock | Inventory | Usable | Sellable | Tradable
 */
function parseAddItemInput(input) {
    const parts = input.split('|').map(p => p.trim());
    
    if (parts.length < 3) {
        return {
            success: false,
            error: 'Format: Name | Description | Price | Icon | Stock | Inventory | Usable | Sellable | Tradable'
        };
    }
    
    const name = parts[0];
    const description = parts[1] || 'No description';
    const price = parseInt(parts[2]) || 0;
    const icon = parts[3] || '🔹';
    const stock = parts[4] === undefined ? -1 : (parts[4].toLowerCase() === '-1' || parts[4].toLowerCase() === 'unlimited' ? -1 : parseInt(parts[4]) || -1);
    const inventory = parts[5] === undefined ? true : (parts[5].toLowerCase() === 'true' || parts[5].toLowerCase() === 't');
    const usable = parts[6] === undefined ? false : (parts[6].toLowerCase() === 'true' || parts[6].toLowerCase() === 't');
    const sellable = parts[7] === undefined ? true : (parts[7].toLowerCase() === 'true' || parts[7].toLowerCase() === 't');
    const tradable = parts[8] === undefined ? true : (parts[8].toLowerCase() === 'true' || parts[8].toLowerCase() === 't');
    
    if (!name) {
        return { success: false, error: 'Item name is required' };
    }
    
    return {
        success: true,
        data: {
            name,
            description,
            price,
            icon,
            stockRemaining: stock,
            inventory,
            usable,
            sellable,
            tradable
        }
    };
}

/**
 * Reset inventory for a specific user or all users in a guild
 */
async function resetInventory(guildId, userId = null) {
    assertGuild(guildId);
    
    if (userId && userId !== 'all') {
        // Reset specific user
        const result = await UserInventory.deleteOne({ guildId, discordId: userId });
        if (result.deletedCount === 0) {
            return {
                success: false,
                message: `❌ No inventory found for that user.`
            };
        }
        return {
            success: true,
            message: `✅ Reset inventory for <@${userId}>.`
        };
    } else {
        // Reset all users in guild
        const result = await UserInventory.deleteMany({ guildId });
        return {
            success: true,
            message: `✅ Reset **${result.deletedCount}** inventories for this server.`
        };
    }
}

// ============================================================================
// EXPORTS
// ============================================================================

module.exports = {
    // Shop operations
    getShop,
    getItem,
    searchItems,
    buyItem,
    
    // Item usage
    useItem,
    sellItem,
    
    // Inventory operations
    getInventory,
    getDisplayInventory,
    
    // Trade operations
    initiateTrade,
    acceptTrade,
    addToTradeOffer,
    addCashToTrade,
    confirmTrade,
    cancelTrade,
    getTradeStatus,
    
    // Admin operations
    addOrUpdateItem,
    deleteShopItem,
    updateItemProperty,
    giveItem,
    takeItem,
    
    // Inventory management
    resetInventory,
    
    // Utilities
    cleanupExpired,
    parseAddItemInput,
    parseQuantity,
    extractRoleId,
    formatCurrency
};
