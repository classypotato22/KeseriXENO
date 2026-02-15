/**
 * Balance Model
 * 
 * Stores user economy data including cash, bank, wins, and inventory.
 * This is the main data model for the casino bot economy system.
 * 
 * GUILD-SCOPED: All data is partitioned by guildId to prevent cross-server leakage.
 */

const mongoose = require('mongoose');

const balanceSchema = new mongoose.Schema({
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
    cash: {
        type: Number,
        default: 1000,
        min: 0
    },
    bank: {
        type: Number,
        default: 0,
        min: 0
    },
    wins: {
        blackjack: { type: Number, default: 0 },
        slotmachine: { type: Number, default: 0 },
        roulette: { type: Number, default: 0 },
        russian: { type: Number, default: 0 },
        doubleornothing: { type: Number, default: 0 },
        dice: { type: Number, default: 0 },
        luckyspin: { type: Number, default: 0 },
        mines: { type: Number, default: 0 },
        duel: { type: Number, default: 0 },
        poker: { type: Number, default: 0 },
        chickenfight: { type: Number, default: 0 }
    },
    losses: {
        blackjack: { type: Number, default: 0 },
        slotmachine: { type: Number, default: 0 },
        roulette: { type: Number, default: 0 },
        russian: { type: Number, default: 0 },
        doubleornothing: { type: Number, default: 0 },
        dice: { type: Number, default: 0 },
        luckyspin: { type: Number, default: 0 },
        mines: { type: Number, default: 0 },
        duel: { type: Number, default: 0 },
        poker: { type: Number, default: 0 },
        chickenfight: { type: Number, default: 0 }
    },
    totalWagered: {
        type: Number,
        default: 0
    },
    totalWon: {
        type: Number,
        default: 0
    },
    lastDaily: {
        type: Date,
        default: null
    },
    lastWork: {
        type: Date,
        default: null
    },
    lastCrime: {
        type: Date,
        default: null
    },
    lastRob: {
        type: Date,
        default: null
    },
    lastCollect: {
        type: Date,
        default: null
    },
    inventory: [{
        itemId: String,
        name: String,
        quantity: { type: Number, default: 1 },
        acquiredAt: { type: Date, default: Date.now },
        expiresAt: Date
    }]
}, {
    timestamps: true
});

// Post-save hook: emit realtime updates to dashboard via WebSocket
balanceSchema.post('save', function (doc) {
    try {
        // Lazy-require to avoid circular dependency at module load time
        const socketManager = require('../sockets');
        const io = socketManager.getIO();
        if (!io) return;

        const totalWins = doc.wins ? Object.values(doc.wins.toJSON ? doc.wins.toJSON() : doc.wins).reduce((a, b) => a + b, 0) : 0;
        const totalLosses = doc.losses ? Object.values(doc.losses.toJSON ? doc.losses.toJSON() : doc.losses).reduce((a, b) => a + b, 0) : 0;

        // Emit balance update to the specific user
        io.to(`user:${doc.discordId}`).emit('balance:update', {
            guildId: doc.guildId,
            cash: doc.cash,
            bank: doc.bank,
            total: doc.cash + doc.bank,
            wins: doc.wins ? (doc.wins.toJSON ? doc.wins.toJSON() : doc.wins) : {},
            losses: doc.losses ? (doc.losses.toJSON ? doc.losses.toJSON() : doc.losses) : {},
            totalGames: totalWins + totalLosses,
            winRate: totalWins + totalLosses > 0
                ? ((totalWins / (totalWins + totalLosses)) * 100).toFixed(1)
                : '0',
            totalWagered: doc.totalWagered || 0,
            totalWon: doc.totalWon || 0,
            netProfit: (doc.totalWon || 0) - (doc.totalWagered || 0),
            timestamp: Date.now()
        });

        // Emit leaderboard update to all leaderboard subscribers
        io.to('leaderboard').emit('leaderboard:user-update', {
            guildId: doc.guildId,
            discordId: doc.discordId,
            cash: doc.cash,
            bank: doc.bank,
            total: doc.cash + doc.bank,
            timestamp: Date.now()
        });
    } catch (err) {
        // Silently ignore socket errors - don't break saves
    }
});

// Compound unique index: one record per user per guild
balanceSchema.index({ guildId: 1, discordId: 1 }, { unique: true });

// Guild-scoped indexes for leaderboard queries
balanceSchema.index({ guildId: 1, cash: -1 });
balanceSchema.index({ guildId: 1, bank: -1 });
balanceSchema.index({ guildId: 1, 'wins.blackjack': -1 });
balanceSchema.index({ guildId: 1, 'wins.slotmachine': -1 });

// Virtual for total balance
balanceSchema.virtual('total').get(function () {
    return this.cash + this.bank;
});

// Static method to get or create balance (GUILD-SCOPED)
balanceSchema.statics.getOrCreate = async function (guildId, discordId) {
    if (!guildId) throw new Error('guildId is required for getOrCreate');
    if (!discordId) throw new Error('discordId is required for getOrCreate');

    let balance = await this.findOne({ guildId, discordId });

    if (!balance) {
        balance = await this.create({ guildId, discordId });
    }

    return balance;
};

// Static method for leaderboard (GUILD-SCOPED)
balanceSchema.statics.getLeaderboard = async function (guildId, type = 'total', limit = 10, skip = 0) {
    if (!guildId) throw new Error('guildId is required for leaderboard');

    let sortField;

    switch (type) {
        case 'cash':
            sortField = { cash: -1 };
            break;
        case 'bank':
            sortField = { bank: -1 };
            break;
        case 'blackjack':
            sortField = { 'wins.blackjack': -1 };
            break;
        case 'slots':
        case 'slotmachine':
            sortField = { 'wins.slotmachine': -1 };
            break;
        case 'roulette':
            sortField = { 'wins.roulette': -1 };
            break;
        case 'russian':
            sortField = { 'wins.russian': -1 };
            break;
        default:
            // For total/money, we need to use aggregation
            return this.aggregate([
                { $match: { guildId } },
                {
                    $addFields: {
                        total: { $add: ['$cash', '$bank'] }
                    }
                },
                { $match: { total: { $gt: 0 } } },
                { $sort: { total: -1 } },
                { $skip: skip },
                { $limit: limit },
                {
                    $project: {
                        discordId: 1,
                        guildId: 1,
                        cash: 1,
                        bank: 1,
                        total: 1,
                        wins: 1
                    }
                }
            ]);
    }

    return this.find({ guildId })
        .sort(sortField)
        .skip(skip)
        .limit(limit)
        .select('discordId guildId cash bank wins')
        .lean();
};

// Instance method to add money
balanceSchema.methods.addCash = async function (amount) {
    this.cash += amount;
    await this.save();
    return this.cash;
};

// Instance method to deduct money
balanceSchema.methods.deductCash = async function (amount) {
    if (this.cash < amount) {
        throw new Error('Insufficient funds');
    }
    this.cash -= amount;
    await this.save();
    return this.cash;
};

// Instance method to record game result
balanceSchema.methods.recordGame = async function (game, won, amount) {
    if (won) {
        this.wins[game] = (this.wins[game] || 0) + 1;
        this.totalWon += amount;
    } else {
        this.losses[game] = (this.losses[game] || 0) + 1;
    }
    this.totalWagered += amount;
    await this.save();
};

// Get stats for display
balanceSchema.methods.getStats = function () {
    const totalWins = Object.values(this.wins).reduce((a, b) => a + b, 0);
    const totalLosses = Object.values(this.losses).reduce((a, b) => a + b, 0);

    return {
        guildId: this.guildId,
        discordId: this.discordId,
        cash: this.cash,
        bank: this.bank,
        total: this.cash + this.bank,
        wins: this.wins,
        losses: this.losses,
        totalGames: totalWins + totalLosses,
        winRate: totalWins + totalLosses > 0
            ? ((totalWins / (totalWins + totalLosses)) * 100).toFixed(1)
            : 0,
        totalWagered: this.totalWagered,
        totalWon: this.totalWon,
        netProfit: this.totalWon - this.totalWagered
    };
};

module.exports = mongoose.model('Balance', balanceSchema);
