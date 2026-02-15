/**
 * ShopItem Model
 * 
 * MongoDB model for guild-scoped shop items with full feature support.
 * Each guild has its own isolated shop catalog.
 * 
 * STRICT ITEM MODEL:
 * - name: unique per guild
 * - price: number
 * - icon: emoji string
 * - description: string
 * - stock_remaining: number (-1 = unlimited)
 * - inventory: boolean (true = stored, false = instant use)
 * - usable: boolean
 * - sellable: boolean
 * - tradable: boolean
 * - role_required: role ID or null
 * - role_given: role ID or null
 * - role_removed: role ID or null
 * - required_balance: number (cash + bank minimum)
 */

const mongoose = require('mongoose');

const shopItemSchema = new mongoose.Schema({
    // Guild isolation - REQUIRED
    guildId: {
        type: String,
        required: true,
        index: true
    },
    
    // Core item properties
    name: {
        type: String,
        required: true,
        trim: true
    },
    description: {
        type: String,
        default: 'No description provided'
    },
    price: {
        type: Number,
        required: true,
        min: 0
    },
    icon: {
        type: String,
        default: '🔹'
    },
    
    // Stock management
    stockRemaining: {
        type: Number,
        default: -1  // -1 = unlimited
    },
    
    // Behavior flags (STRICT)
    inventory: {
        type: Boolean,
        default: true,  // true = goes to inventory, false = instant use
        required: true
    },
    usable: {
        type: Boolean,
        default: false  // Can be activated/consumed from inventory
    },
    sellable: {
        type: Boolean,
        default: true   // Can be sold back for currency
    },
    tradable: {
        type: Boolean,
        default: true   // Can be traded with other users
    },
    
    // Role requirements and effects
    roleRequired: {
        type: String,
        default: null
    },
    roleGiven: {
        type: String,
        default: null
    },
    roleRemoved: {
        type: String,
        default: null
    },
    
    // Balance requirement
    requiredBalance: {
        type: Number,
        default: 0
    },
    
    // Optional: custom usage message
    usageMessage: {
        type: String,
        default: null
    },
    
    // Category for organization
    category: {
        type: String,
        default: 'general'
    }
}, {
    timestamps: true
});

// Compound unique index: item name is unique per guild
shopItemSchema.index({ guildId: 1, name: 1 }, { unique: true });

// Index for efficient shop listing
shopItemSchema.index({ guildId: 1, category: 1 });

// Static: Get all items for a guild
shopItemSchema.statics.getGuildShop = async function(guildId) {
    if (!guildId) throw new Error('guildId is required');
    return this.find({ guildId }).lean();
};

// Static: Find item by name (case-insensitive)
shopItemSchema.statics.findByName = async function(guildId, itemName) {
    if (!guildId) throw new Error('guildId is required');
    if (!itemName) return null;
    
    const searchLower = itemName.toLowerCase().trim();
    
    // Exact match first
    let item = await this.findOne({ 
        guildId, 
        name: { $regex: new RegExp(`^${escapeRegex(searchLower)}$`, 'i') }
    }).lean();
    
    if (item) return item;
    
    // Partial match
    item = await this.findOne({
        guildId,
        name: { $regex: new RegExp(escapeRegex(searchLower), 'i') }
    }).lean();
    
    return item;
};

// Static: Create or update item
shopItemSchema.statics.upsertItem = async function(guildId, itemData) {
    if (!guildId) throw new Error('guildId is required');
    if (!itemData.name) throw new Error('Item name is required');
    
    return this.findOneAndUpdate(
        { guildId, name: itemData.name },
        { 
            $set: {
                guildId,
                name: itemData.name,
                description: itemData.description || 'No description',
                price: itemData.price || 0,
                icon: itemData.icon || '🔹',
                stockRemaining: itemData.stockRemaining ?? -1,
                inventory: itemData.inventory !== false,
                usable: itemData.usable === true,
                sellable: itemData.sellable !== false,
                tradable: itemData.tradable !== false,
                roleRequired: itemData.roleRequired || null,
                roleGiven: itemData.roleGiven || null,
                roleRemoved: itemData.roleRemoved || null,
                requiredBalance: itemData.requiredBalance || 0,
                usageMessage: itemData.usageMessage || null,
                category: itemData.category || 'general'
            }
        },
        { upsert: true, new: true, runValidators: true }
    );
};

// Static: Decrement stock atomically
shopItemSchema.statics.decrementStock = async function(guildId, itemName, quantity = 1) {
    const result = await this.findOneAndUpdate(
        { 
            guildId, 
            name: itemName,
            $or: [
                { stockRemaining: { $gte: quantity } },
                { stockRemaining: -1 }  // Unlimited stock
            ]
        },
        { 
            $inc: { stockRemaining: { $cond: [{ $eq: ['$stockRemaining', -1] }, 0, -quantity] } }
        },
        { new: true }
    );
    
    // For unlimited stock, we don't actually decrement
    if (result && result.stockRemaining === -1) {
        return result;
    }
    
    // Manual check and update for limited stock
    const item = await this.findOne({ guildId, name: itemName });
    if (!item) return null;
    
    if (item.stockRemaining === -1) return item; // Unlimited
    
    if (item.stockRemaining < quantity) return null; // Not enough stock
    
    item.stockRemaining -= quantity;
    await item.save();
    return item;
};

// Helper to escape regex special characters
function escapeRegex(string) {
    return string.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const ShopItem = mongoose.models.ShopItem || mongoose.model('ShopItem', shopItemSchema);

module.exports = ShopItem;
