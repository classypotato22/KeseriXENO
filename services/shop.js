/**
 * Shop Service
 * 
 * MongoDB-backed shop and inventory operations.
 * Replaces the JSON file-based games/shop.js
 */

const mongoose = require('mongoose');

// Shop Item Schema
const shopItemSchema = new mongoose.Schema({
    name: { type: String, required: true, index: true },
    description: String,
    price: { type: Number, required: true },
    icon: { type: String, default: '🔹' },
    stockRemaining: { type: Number, default: -1 }, // -1 = unlimited
    usable: { type: Boolean, default: false },
    sellable: { type: Boolean, default: true },
    roleRequired: [String],
    roleGiven: [String],
    roleRemoved: [String],
    requiredBalance: { type: Number, default: 0 },
    timeLimited: { type: Boolean, default: false },
    timeDuration: String, // e.g., "7d", "24h"
    usageMessage: String,
    guildId: String, // null = global item
    category: { type: String, default: 'general' }
}, { timestamps: true });

shopItemSchema.index({ name: 1, guildId: 1 }, { unique: true });

const ShopItem = mongoose.models.ShopItem || mongoose.model('ShopItem', shopItemSchema);

// Inventory Schema
const inventorySchema = new mongoose.Schema({
    discordId: { type: String, required: true, index: true },
    items: [{
        name: String,
        purchasedAt: { type: Date, default: Date.now },
        expiresAt: Date
    }]
}, { timestamps: true });

const Inventory = mongoose.models.Inventory || mongoose.model('Inventory', inventorySchema);

/**
 * Parse time duration string to milliseconds
 */
function parseTimeDuration(timeString) {
    if (!timeString || timeString === 'none' || timeString === 'null') return null;

    const match = timeString.match(/^(\d+)([dhms])$/i);
    if (!match) return null;

    const amount = parseInt(match[1]);
    const unit = match[2].toLowerCase();

    const multipliers = {
        's': 1000,
        'm': 60 * 1000,
        'h': 60 * 60 * 1000,
        'd': 24 * 60 * 60 * 1000
    };

    return amount * multipliers[unit];
}

/**
 * Add item to shop
 */
async function addItem(itemData) {
    try {
        const item = new ShopItem({
            name: itemData.name,
            description: itemData.description,
            price: itemData.price,
            icon: itemData.emoji || itemData.icon || '🔹',
            stockRemaining: itemData.limitedStock || -1,
            usable: itemData.usable !== false,
            sellable: itemData.sellable !== false,
            roleRequired: itemData.requiredRole ? [].concat(itemData.requiredRole) : [],
            roleGiven: itemData.rolesGiven ? [].concat(itemData.rolesGiven) : [],
            roleRemoved: itemData.rolesRemoved ? [].concat(itemData.rolesRemoved) : [],
            requiredBalance: itemData.requiredBalance || 0,
            timeLimited: !!itemData.limitedTime,
            timeDuration: itemData.limitedTime,
            usageMessage: itemData.usageMessage,
            guildId: itemData.guildId || null,
            category: itemData.category || 'general'
        });

        await item.save();
        return { success: true, item };
    } catch (error) {
        console.error('Error adding shop item:', error.message);
        return { success: false, error: error.message };
    }
}

/**
 * Delete item from shop
 */
async function deleteItem(name, guildId = null) {
    try {
        await ShopItem.deleteOne({ name, guildId });
        return { success: true };
    } catch (error) {
        return { success: false, error: error.message };
    }
}

/**
 * Get all shop items
 */
async function getShopItems(guildId = null) {
    try {
        // Get global items and guild-specific items
        const items = await ShopItem.find({
            $or: [
                { guildId: null },
                { guildId }
            ]
        }).lean();

        return items;
    } catch (error) {
        console.error('Error fetching shop items:', error.message);
        return [];
    }
}

/**
 * Find item by name (case-insensitive)
 */
async function findItemByName(searchName, guildId = null) {
    try {
        // Exact match first
        let item = await ShopItem.findOne({
            name: searchName,
            $or: [{ guildId: null }, { guildId }]
        }).lean();

        if (item) return { name: item.name, item };

        // Case-insensitive match
        item = await ShopItem.findOne({
            name: { $regex: new RegExp(`^${searchName}$`, 'i') },
            $or: [{ guildId: null }, { guildId }]
        }).lean();

        if (item) return { name: item.name, item };

        // Partial match
        item = await ShopItem.findOne({
            name: { $regex: new RegExp(searchName, 'i') },
            $or: [{ guildId: null }, { guildId }]
        }).lean();

        if (item) return { name: item.name, item };

        return null;
    } catch (error) {
        console.error('Error finding item:', error.message);
        return null;
    }
}

/**
 * Get user inventory
 */
async function getInventory(discordId) {
    try {
        const inventory = await Inventory.findOne({ discordId }).lean();
        if (!inventory) return [];

        // Filter expired items
        const now = Date.now();
        const validItems = inventory.items.filter(item => {
            if (item.expiresAt && now > new Date(item.expiresAt).getTime()) {
                return false;
            }
            return true;
        });

        return validItems;
    } catch (error) {
        console.error('Error fetching inventory:', error.message);
        return [];
    }
}

/**
 * Buy item
 */
async function buyItem(discordId, itemName, userBalance, userRoles, guild) {
    const found = await findItemByName(itemName, guild?.id);
    if (!found) {
        return { success: false, message: "❌ Item not found!" };
    }

    const item = found.item;

    // Check required balance
    if (item.requiredBalance && userBalance < item.requiredBalance) {
        return { success: false, message: `❌ You need at least $${item.requiredBalance} total balance!` };
    }

    // Check required roles
    if (item.roleRequired && item.roleRequired.length > 0) {
        const hasRole = item.roleRequired.some(roleId =>
            userRoles.some(role => role.id === roleId)
        );
        if (!hasRole) {
            return { success: false, message: "❌ You don't have the required role!" };
        }
    }

    // Check stock
    if (item.stockRemaining !== -1 && item.stockRemaining <= 0) {
        return { success: false, message: "❌ Item is out of stock!" };
    }

    // Decrease stock
    if (item.stockRemaining !== -1) {
        await ShopItem.updateOne(
            { _id: item._id },
            { $inc: { stockRemaining: -1 } }
        );
    }

    // Add to inventory
    const inventoryItem = {
        name: found.name,
        purchasedAt: new Date()
    };

    if (item.timeLimited && item.timeDuration) {
        const duration = parseTimeDuration(item.timeDuration);
        if (duration) {
            inventoryItem.expiresAt = new Date(Date.now() + duration);
        }
    }

    await Inventory.updateOne(
        { discordId },
        { $push: { items: inventoryItem } },
        { upsert: true }
    );

    let message = `✅ Purchased **${found.name}** for $${item.price}!`;
    if (item.timeLimited) {
        message += `\n⏰ Expires in ${item.timeDuration}`;
    }

    return {
        success: true,
        message,
        price: item.price,
        roleToGive: item.roleGiven,
        roleToRemove: item.roleRemoved,
        immediateUse: !item.usable
    };
}

/**
 * Use item from inventory
 */
async function useItem(discordId, itemName) {
    const inventory = await getInventory(discordId);

    const itemIndex = inventory.findIndex(i =>
        i.name.toLowerCase() === itemName.toLowerCase()
    );

    if (itemIndex === -1) {
        return { success: false, message: "❌ You don't have this item!" };
    }

    const found = await findItemByName(inventory[itemIndex].name);
    if (!found) {
        return { success: false, message: "❌ Item no longer exists!" };
    }

    if (!found.item.usable) {
        return { success: false, message: "❌ This item cannot be used!" };
    }

    return {
        success: true,
        message: `✅ Used **${found.name}**!`,
        roleToGive: found.item.roleGiven,
        roleToRemove: found.item.roleRemoved,
        usageMessage: found.item.usageMessage,
        itemIndex,
        actualItemName: found.name
    };
}

/**
 * Remove item from inventory
 */
async function removeItemFromInventory(discordId, itemName) {
    try {
        await Inventory.updateOne(
            { discordId },
            { $pull: { items: { name: itemName } } }
        );
        return true;
    } catch (error) {
        console.error('Error removing item:', error.message);
        return false;
    }
}

/**
 * Sell item
 */
async function sellItem(discordId, itemName) {
    const inventory = await getInventory(discordId);

    const itemIndex = inventory.findIndex(i =>
        i.name.toLowerCase() === itemName.toLowerCase()
    );

    if (itemIndex === -1) {
        return { success: false, message: "❌ You don't have this item!" };
    }

    const found = await findItemByName(inventory[itemIndex].name);
    if (!found || !found.item.sellable) {
        return { success: false, message: "❌ This item cannot be sold!" };
    }

    await removeItemFromInventory(discordId, found.name);
    const sellPrice = Math.floor(found.item.price * 0.75);

    return {
        success: true,
        message: `✅ Sold **${found.name}** for $${sellPrice}!`,
        price: sellPrice
    };
}

/**
 * Migrate existing shop data from JSON
 */
async function migrateFromJson(shopData) {
    try {
        for (const [name, item] of Object.entries(shopData)) {
            await ShopItem.findOneAndUpdate(
                { name, guildId: null },
                {
                    $set: {
                        name,
                        description: item.description,
                        price: item.price,
                        icon: item.icon,
                        stockRemaining: item.stock_remaining,
                        usable: item.usable,
                        sellable: item.sellable,
                        roleRequired: item.role_required ? [].concat(item.role_required) : [],
                        roleGiven: item.role_given ? [].concat(item.role_given) : [],
                        roleRemoved: item.role_removed ? [].concat(item.role_removed) : [],
                        requiredBalance: item.required_balance || 0,
                        timeLimited: item.time_limited,
                        timeDuration: item.time_duration
                    }
                },
                { upsert: true }
            );
        }
        console.log(`✅ Migrated ${Object.keys(shopData).length} shop items to MongoDB`);
    } catch (error) {
        console.error('Error migrating shop:', error.message);
    }
}

// Export shop and userItems for backwards compatibility
const shop = {};
const userItems = {};

module.exports = {
    ShopItem,
    Inventory,
    addItem,
    deleteItem,
    getShopItems,
    findItemByName,
    getInventory,
    buyItem,
    useItem,
    sellItem,
    removeItemFromInventory,
    migrateFromJson,
    parseTimeDuration,
    // Backwards compatibility
    shop,
    userItems
};
