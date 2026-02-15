/**
 * Transaction Model
 * 
 * Audit log for all economy transactions.
 * Uses TTL index for automatic cleanup of old records.
 * 
 * GUILD-SCOPED: All transactions are partitioned by guildId.
 */

const mongoose = require('mongoose');

const transactionSchema = new mongoose.Schema({
    guildId: {
        type: String,
        required: true,
        index: true
    },
    discordId: {
        type: String,
        required: true,
        index: true
    },
    type: {
        type: String,
        enum: ['bet', 'win', 'loss', 'transfer_in', 'transfer_out', 'daily', 'admin_add', 'admin_remove', 'deposit', 'withdraw', 'credit', 'debit'],
        required: true
    },
    amount: {
        type: Number,
        required: true
    },
    game: {
        type: String,
        default: null
    },
    metadata: {
        type: mongoose.Schema.Types.Mixed,
        default: {}
    },
    balanceBefore: {
        type: Number,
        default: null
    },
    balanceAfter: {
        type: Number,
        default: null
    },
    relatedUserId: {
        type: String,
        default: null
    },
    channelId: {
        type: String,
        default: null
    }
}, {
    timestamps: true
});

// TTL index - delete transactions older than 90 days
transactionSchema.index({ createdAt: 1 }, { expireAfterSeconds: 90 * 24 * 60 * 60 });

// Guild-scoped index for user history queries
transactionSchema.index({ guildId: 1, discordId: 1, createdAt: -1 });

// Static method to log transaction (GUILD-SCOPED)
transactionSchema.statics.log = async function (data) {
    if (!data.guildId) {
        console.warn('Transaction.log called without guildId - this may indicate a bug');
    }
    return this.create({
        guildId: data.guildId,
        discordId: data.discordId,
        type: data.type,
        amount: data.amount,
        game: data.game || null,
        metadata: data.metadata || {},
        balanceBefore: data.balanceBefore,
        balanceAfter: data.balanceAfter,
        relatedUserId: data.relatedUserId || null,
        channelId: data.channelId || null
    });
};

// Static method to get user transaction history (GUILD-SCOPED)
transactionSchema.statics.getUserHistory = async function (guildId, discordId, options = {}) {
    if (!guildId) throw new Error('guildId is required for getUserHistory');
    
    const { limit = 20, skip = 0, type = null, game = null } = options;

    const query = { guildId, discordId };
    if (type) query.type = type;
    if (game) query.game = game;

    return this.find(query)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean();
};

// Static method to get transaction summary (GUILD-SCOPED)
transactionSchema.statics.getSummary = async function (guildId, discordId, days = 7) {
    if (!guildId) throw new Error('guildId is required for getSummary');
    
    const startDate = new Date();
    startDate.setDate(startDate.getDate() - days);

    return this.aggregate([
        { 
            $match: { 
                guildId, 
                discordId, 
                createdAt: { $gte: startDate } 
            } 
        },
        {
            $group: {
                _id: '$type',
                count: { $sum: 1 },
                totalAmount: { $sum: '$amount' }
            }
        }
    ]);
};

module.exports = mongoose.model('Transaction', transactionSchema);
