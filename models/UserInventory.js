/**
 * UserInventory Model
 * 
 * MongoDB model for guild-scoped user inventories.
 * Each user has a separate inventory per guild.
 * 
 * Stores items with quantities and metadata (purchase time, expiration).
 */

const mongoose = require('mongoose');

const inventoryItemSchema = new mongoose.Schema({
    name: {
        type: String,
        required: true
    },
    quantity: {
        type: Number,
        default: 1,
        min: 0
    },
    purchasedAt: {
        type: Date,
        default: Date.now
    },
    expiresAt: {
        type: Date,
        default: null
    }
}, { _id: false });

const userInventorySchema = new mongoose.Schema({
    // Guild isolation - REQUIRED
    guildId: {
        type: String,
        required: true,
        index: true
    },
    
    // User identification
    discordId: {
        type: String,
        required: true,
        index: true
    },
    
    // Items array with quantities
    items: {
        type: [inventoryItemSchema],
        default: []
    }
}, {
    timestamps: true
});

// Compound unique index: one inventory per user per guild
userInventorySchema.index({ guildId: 1, discordId: 1 }, { unique: true });

// ============================================================================
// STATIC METHODS
// ============================================================================

/**
 * Get or create user inventory for a guild
 */
userInventorySchema.statics.getOrCreate = async function(guildId, discordId) {
    if (!guildId) throw new Error('guildId is required');
    if (!discordId) throw new Error('discordId is required');
    
    let inventory = await this.findOne({ guildId, discordId });
    
    if (!inventory) {
        inventory = await this.create({ guildId, discordId, items: [] });
    }
    
    return inventory;
};

/**
 * Add item(s) to user inventory
 */
userInventorySchema.statics.addItem = async function(guildId, discordId, itemName, quantity = 1, expiresAt = null) {
    if (!guildId) throw new Error('guildId is required');
    if (!discordId) throw new Error('discordId is required');
    if (!itemName) throw new Error('itemName is required');
    if (quantity < 1) throw new Error('quantity must be at least 1');
    
    const inventory = await this.getOrCreate(guildId, discordId);
    
    // Find existing item in inventory
    const existingItem = inventory.items.find(i => 
        i.name.toLowerCase() === itemName.toLowerCase()
    );
    
    if (existingItem) {
        existingItem.quantity += quantity;
        // Update expiration if provided
        if (expiresAt) {
            existingItem.expiresAt = expiresAt;
        }
    } else {
        inventory.items.push({
            name: itemName,
            quantity,
            purchasedAt: new Date(),
            expiresAt
        });
    }
    
    await inventory.save();
    return inventory;
};

/**
 * Remove item(s) from user inventory
 */
userInventorySchema.statics.removeItem = async function(guildId, discordId, itemName, quantity = 1) {
    if (!guildId) throw new Error('guildId is required');
    if (!discordId) throw new Error('discordId is required');
    if (!itemName) throw new Error('itemName is required');
    
    const inventory = await this.findOne({ guildId, discordId });
    if (!inventory) return { success: false, error: 'No inventory found' };
    
    const itemIndex = inventory.items.findIndex(i => 
        i.name.toLowerCase() === itemName.toLowerCase()
    );
    
    if (itemIndex === -1) {
        return { success: false, error: 'Item not in inventory' };
    }
    
    const item = inventory.items[itemIndex];
    
    if (item.quantity < quantity) {
        return { success: false, error: 'Insufficient quantity' };
    }
    
    item.quantity -= quantity;
    
    // Remove item entry if quantity reaches 0
    if (item.quantity <= 0) {
        inventory.items.splice(itemIndex, 1);
    }
    
    await inventory.save();
    return { success: true, inventory };
};

/**
 * Check if user has item in inventory
 */
userInventorySchema.statics.hasItem = async function(guildId, discordId, itemName, quantity = 1) {
    const inventory = await this.findOne({ guildId, discordId });
    if (!inventory) return false;
    
    const item = inventory.items.find(i => 
        i.name.toLowerCase() === itemName.toLowerCase()
    );
    
    if (!item) return false;
    
    // Check if expired
    if (item.expiresAt && new Date(item.expiresAt) < new Date()) {
        return false;
    }
    
    return item.quantity >= quantity;
};

/**
 * Get item quantity in user inventory
 */
userInventorySchema.statics.getItemQuantity = async function(guildId, discordId, itemName) {
    const inventory = await this.findOne({ guildId, discordId });
    if (!inventory) return 0;
    
    const item = inventory.items.find(i => 
        i.name.toLowerCase() === itemName.toLowerCase()
    );
    
    if (!item) return 0;
    
    // Return 0 if expired
    if (item.expiresAt && new Date(item.expiresAt) < new Date()) {
        return 0;
    }
    
    return item.quantity;
};

/**
 * Get user's full inventory (filtered for non-expired items)
 */
userInventorySchema.statics.getInventory = async function(guildId, discordId) {
    const inventory = await this.findOne({ guildId, discordId });
    if (!inventory) return [];
    
    const now = new Date();
    
    // Filter out expired items
    return inventory.items.filter(item => {
        if (item.expiresAt && new Date(item.expiresAt) < now) {
            return false;
        }
        return item.quantity > 0;
    });
};

/**
 * Clean up expired items from user inventory
 */
userInventorySchema.statics.cleanExpired = async function(guildId, discordId) {
    const inventory = await this.findOne({ guildId, discordId });
    if (!inventory) return 0;
    
    const now = new Date();
    const originalLength = inventory.items.length;
    
    inventory.items = inventory.items.filter(item => {
        if (item.expiresAt && new Date(item.expiresAt) < now) {
            return false;
        }
        return item.quantity > 0;
    });
    
    const removed = originalLength - inventory.items.length;
    
    if (removed > 0) {
        await inventory.save();
    }
    
    return removed;
};

/**
 * Transfer items between users (for trading)
 * Uses a session for atomicity
 */
userInventorySchema.statics.transferItem = async function(guildId, fromUserId, toUserId, itemName, quantity = 1) {
    const session = await mongoose.startSession();
    
    try {
        session.startTransaction();
        
        // Remove from sender
        const removeResult = await this.removeItem(guildId, fromUserId, itemName, quantity);
        if (!removeResult.success) {
            throw new Error(removeResult.error);
        }
        
        // Add to receiver
        await this.addItem(guildId, toUserId, itemName, quantity);
        
        await session.commitTransaction();
        return { success: true };
    } catch (error) {
        await session.abortTransaction();
        return { success: false, error: error.message };
    } finally {
        session.endSession();
    }
};

const UserInventory = mongoose.models.UserInventory || mongoose.model('UserInventory', userInventorySchema);

module.exports = UserInventory;
