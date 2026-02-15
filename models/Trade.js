/**
 * Trade Model
 * 
 * MongoDB model for tracking active and completed trades between users.
 * Supports multi-item trades with offer and request sides.
 */

const mongoose = require('mongoose');

const tradeItemSchema = new mongoose.Schema({
    name: {
        type: String,
        required: true
    },
    quantity: {
        type: Number,
        required: true,
        min: 1
    }
}, { _id: false });

const tradeSchema = new mongoose.Schema({
    // Guild isolation - REQUIRED
    guildId: {
        type: String,
        required: true,
        index: true
    },
    
    // Trade participants
    initiatorId: {
        type: String,
        required: true,
        index: true
    },
    targetId: {
        type: String,
        required: true,
        index: true
    },
    
    // Channel where trade was initiated (for DM prevention)
    channelId: {
        type: String,
        required: true
    },
    
    // Items offered by initiator
    initiatorOffer: {
        items: {
            type: [tradeItemSchema],
            default: []
        },
        cash: {
            type: Number,
            default: 0,
            min: 0
        },
        confirmed: {
            type: Boolean,
            default: false
        }
    },
    
    // Items offered by target
    targetOffer: {
        items: {
            type: [tradeItemSchema],
            default: []
        },
        cash: {
            type: Number,
            default: 0,
            min: 0
        },
        confirmed: {
            type: Boolean,
            default: false
        }
    },
    
    // Trade status
    status: {
        type: String,
        enum: ['pending', 'negotiating', 'confirmed', 'completed', 'cancelled', 'expired'],
        default: 'pending'
    },
    
    // Expiration (trades auto-expire after 5 minutes of inactivity)
    expiresAt: {
        type: Date,
        default: () => new Date(Date.now() + 5 * 60 * 1000)
    },
    
    // Completion reason (for cancelled/expired)
    completionReason: {
        type: String,
        default: null
    }
}, {
    timestamps: true
});

// Index for finding active trades
tradeSchema.index({ guildId: 1, status: 1 });
tradeSchema.index({ initiatorId: 1, status: 1 });
tradeSchema.index({ targetId: 1, status: 1 });

// ============================================================================
// STATIC METHODS
// ============================================================================

/**
 * Create a new trade request
 */
tradeSchema.statics.createTrade = async function(guildId, initiatorId, targetId, channelId) {
    if (!guildId) throw new Error('guildId is required');
    if (!initiatorId) throw new Error('initiatorId is required');
    if (!targetId) throw new Error('targetId is required');
    if (initiatorId === targetId) throw new Error('Cannot trade with yourself');
    
    // Check for existing active trades
    const existingTrade = await this.findOne({
        guildId,
        status: { $in: ['pending', 'negotiating'] },
        $or: [
            { initiatorId, targetId },
            { initiatorId: targetId, targetId: initiatorId }
        ]
    });
    
    if (existingTrade) {
        throw new Error('Active trade already exists between these users');
    }
    
    // Check if either user has an active trade
    const userActiveTradeInit = await this.findOne({
        guildId,
        status: { $in: ['pending', 'negotiating'] },
        $or: [{ initiatorId }, { targetId: initiatorId }]
    });
    
    if (userActiveTradeInit) {
        throw new Error('You already have an active trade. Complete or cancel it first.');
    }
    
    const userActiveTradeTarget = await this.findOne({
        guildId,
        status: { $in: ['pending', 'negotiating'] },
        $or: [{ initiatorId: targetId }, { targetId }]
    });
    
    if (userActiveTradeTarget) {
        throw new Error('Target user already has an active trade.');
    }
    
    const trade = await this.create({
        guildId,
        initiatorId,
        targetId,
        channelId,
        status: 'pending',
        expiresAt: new Date(Date.now() + 5 * 60 * 1000)
    });
    
    return trade;
};

/**
 * Accept a pending trade request
 */
tradeSchema.statics.acceptTrade = async function(tradeId, userId) {
    const trade = await this.findById(tradeId);
    
    if (!trade) throw new Error('Trade not found');
    if (trade.status !== 'pending') throw new Error('Trade is no longer pending');
    if (trade.targetId !== userId) throw new Error('Only the target can accept this trade');
    
    trade.status = 'negotiating';
    trade.expiresAt = new Date(Date.now() + 5 * 60 * 1000);
    await trade.save();
    
    return trade;
};

/**
 * Add items to trade offer
 */
tradeSchema.statics.addItemToOffer = async function(tradeId, userId, itemName, quantity = 1) {
    const trade = await this.findById(tradeId);
    
    if (!trade) throw new Error('Trade not found');
    if (trade.status !== 'negotiating') throw new Error('Trade is not in negotiating phase');
    
    const isInitiator = trade.initiatorId === userId;
    const isTarget = trade.targetId === userId;
    
    if (!isInitiator && !isTarget) throw new Error('You are not part of this trade');
    
    const offer = isInitiator ? trade.initiatorOffer : trade.targetOffer;
    
    // Reset confirmations when offer changes
    trade.initiatorOffer.confirmed = false;
    trade.targetOffer.confirmed = false;
    
    // Add or update item in offer
    const existingItem = offer.items.find(i => i.name.toLowerCase() === itemName.toLowerCase());
    if (existingItem) {
        existingItem.quantity += quantity;
    } else {
        offer.items.push({ name: itemName, quantity });
    }
    
    trade.expiresAt = new Date(Date.now() + 5 * 60 * 1000);
    await trade.save();
    
    return trade;
};

/**
 * Remove items from trade offer
 */
tradeSchema.statics.removeItemFromOffer = async function(tradeId, userId, itemName, quantity = 1) {
    const trade = await this.findById(tradeId);
    
    if (!trade) throw new Error('Trade not found');
    if (trade.status !== 'negotiating') throw new Error('Trade is not in negotiating phase');
    
    const isInitiator = trade.initiatorId === userId;
    const isTarget = trade.targetId === userId;
    
    if (!isInitiator && !isTarget) throw new Error('You are not part of this trade');
    
    const offer = isInitiator ? trade.initiatorOffer : trade.targetOffer;
    
    // Reset confirmations when offer changes
    trade.initiatorOffer.confirmed = false;
    trade.targetOffer.confirmed = false;
    
    const itemIndex = offer.items.findIndex(i => i.name.toLowerCase() === itemName.toLowerCase());
    if (itemIndex === -1) throw new Error('Item not in your offer');
    
    offer.items[itemIndex].quantity -= quantity;
    if (offer.items[itemIndex].quantity <= 0) {
        offer.items.splice(itemIndex, 1);
    }
    
    trade.expiresAt = new Date(Date.now() + 5 * 60 * 1000);
    await trade.save();
    
    return trade;
};

/**
 * Add cash to trade offer
 */
tradeSchema.statics.addCashToOffer = async function(tradeId, userId, amount) {
    if (amount < 0) throw new Error('Amount must be positive');
    
    const trade = await this.findById(tradeId);
    
    if (!trade) throw new Error('Trade not found');
    if (trade.status !== 'negotiating') throw new Error('Trade is not in negotiating phase');
    
    const isInitiator = trade.initiatorId === userId;
    const isTarget = trade.targetId === userId;
    
    if (!isInitiator && !isTarget) throw new Error('You are not part of this trade');
    
    const offer = isInitiator ? trade.initiatorOffer : trade.targetOffer;
    
    // Reset confirmations when offer changes
    trade.initiatorOffer.confirmed = false;
    trade.targetOffer.confirmed = false;
    
    offer.cash = amount;
    
    trade.expiresAt = new Date(Date.now() + 5 * 60 * 1000);
    await trade.save();
    
    return trade;
};

/**
 * Confirm trade offer
 */
tradeSchema.statics.confirmOffer = async function(tradeId, userId) {
    const trade = await this.findById(tradeId);
    
    if (!trade) throw new Error('Trade not found');
    if (trade.status !== 'negotiating') throw new Error('Trade is not in negotiating phase');
    
    const isInitiator = trade.initiatorId === userId;
    const isTarget = trade.targetId === userId;
    
    if (!isInitiator && !isTarget) throw new Error('You are not part of this trade');
    
    if (isInitiator) {
        trade.initiatorOffer.confirmed = true;
    } else {
        trade.targetOffer.confirmed = true;
    }
    
    // If both confirmed, mark as ready for completion
    if (trade.initiatorOffer.confirmed && trade.targetOffer.confirmed) {
        trade.status = 'confirmed';
    }
    
    trade.expiresAt = new Date(Date.now() + 5 * 60 * 1000);
    await trade.save();
    
    return trade;
};

/**
 * Complete a confirmed trade
 */
tradeSchema.statics.completeTrade = async function(tradeId) {
    const trade = await this.findById(tradeId);
    
    if (!trade) throw new Error('Trade not found');
    if (trade.status !== 'confirmed') throw new Error('Trade is not confirmed');
    
    trade.status = 'completed';
    trade.completionReason = 'Trade completed successfully';
    await trade.save();
    
    return trade;
};

/**
 * Cancel a trade
 */
tradeSchema.statics.cancelTrade = async function(tradeId, userId, reason = 'Cancelled by user') {
    const trade = await this.findById(tradeId);
    
    if (!trade) throw new Error('Trade not found');
    if (trade.status === 'completed') throw new Error('Cannot cancel completed trade');
    if (trade.status === 'cancelled') throw new Error('Trade already cancelled');
    
    const isParticipant = trade.initiatorId === userId || trade.targetId === userId;
    if (!isParticipant) throw new Error('You are not part of this trade');
    
    trade.status = 'cancelled';
    trade.completionReason = reason;
    await trade.save();
    
    return trade;
};

/**
 * Get active trade for user
 */
tradeSchema.statics.getActiveTrade = async function(guildId, userId) {
    return this.findOne({
        guildId,
        status: { $in: ['pending', 'negotiating', 'confirmed'] },
        $or: [{ initiatorId: userId }, { targetId: userId }]
    });
};

/**
 * Clean up expired trades
 */
tradeSchema.statics.cleanExpired = async function() {
    const now = new Date();
    
    const result = await this.updateMany(
        {
            status: { $in: ['pending', 'negotiating', 'confirmed'] },
            expiresAt: { $lt: now }
        },
        {
            $set: {
                status: 'expired',
                completionReason: 'Trade expired due to inactivity'
            }
        }
    );
    
    return result.modifiedCount;
};

const Trade = mongoose.models.Trade || mongoose.model('Trade', tradeSchema);

module.exports = Trade;
