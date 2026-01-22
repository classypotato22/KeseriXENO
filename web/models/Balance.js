/**
 * Balance Model
 * 
 * Stores user economy data including cash, bank, wins, and inventory.
 * This is the main data model for the casino bot economy system.
 */

const mongoose = require('mongoose');

const balanceSchema = new mongoose.Schema({
    discordId: {
        type: String,
        required: true,
        unique: true,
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

// Indexes for leaderboard queries
balanceSchema.index({ cash: -1 });
balanceSchema.index({ bank: -1 });
balanceSchema.index({ 'wins.blackjack': -1 });
balanceSchema.index({ 'wins.slotmachine': -1 });

// Virtual for total balance
balanceSchema.virtual('total').get(function () {
    return this.cash + this.bank;
});

// Static method to get or create balance
balanceSchema.statics.getOrCreate = async function (discordId) {
    let balance = await this.findOne({ discordId });

    if (!balance) {
        balance = await this.create({ discordId });
    }

    return balance;
};

// Static method for leaderboard
balanceSchema.statics.getLeaderboard = async function (type = 'total', limit = 10, skip = 0) {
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
            sortField = { 'wins.slotmachine': -1 };
            break;
        default:
            // For total, we need to use aggregation
            return this.aggregate([
                {
                    $addFields: {
                        total: { $add: ['$cash', '$bank'] }
                    }
                },
                { $sort: { total: -1 } },
                { $skip: skip },
                { $limit: limit },
                {
                    $project: {
                        discordId: 1,
                        cash: 1,
                        bank: 1,
                        total: 1,
                        wins: 1
                    }
                }
            ]);
    }

    return this.find()
        .sort(sortField)
        .skip(skip)
        .limit(limit)
        .select('discordId cash bank wins')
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
