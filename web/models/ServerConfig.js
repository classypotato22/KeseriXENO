/**
 * Server Configuration Model
 * 
 * Per-guild settings for the casino bot.
 */

const mongoose = require('mongoose');

const serverConfigSchema = new mongoose.Schema({
    guildId: {
        type: String,
        required: true,
        unique: true,
        index: true
    },
    guildName: {
        type: String,
        default: 'Unknown Server'
    },
    minBet: {
        type: Number,
        default: 0,
        min: 0
    },
    maxBet: {
        type: Number,
        default: null
    },
    gamesPaused: {
        type: Boolean,
        default: false
    },
    enabledGames: {
        blackjack: { type: Boolean, default: true },
        slotmachine: { type: Boolean, default: true },
        roulette: { type: Boolean, default: true },
        russian: { type: Boolean, default: true },
        doubleornothing: { type: Boolean, default: true },
        dice: { type: Boolean, default: true },
        luckyspin: { type: Boolean, default: true },
        mines: { type: Boolean, default: true },
        duel: { type: Boolean, default: true },
        poker: { type: Boolean, default: true },
        chickenfight: { type: Boolean, default: true }
    },
    adminRoles: [{
        type: String
    }],
    logChannelId: {
        type: String,
        default: null
    },
    prefix: {
        type: String,
        default: '!'
    },
    welcomeBonus: {
        type: Number,
        default: 1000
    },
    dailyAmount: {
        type: Number,
        default: 500
    }
}, {
    timestamps: true
});

// Static method to get or create config
serverConfigSchema.statics.getOrCreate = async function (guildId, guildName = 'Unknown') {
    let config = await this.findOne({ guildId });

    if (!config) {
        config = await this.create({ guildId, guildName });
    } else if (guildName !== 'Unknown' && config.guildName !== guildName) {
        config.guildName = guildName;
        await config.save();
    }

    return config;
};

// Instance method to check if game is enabled
serverConfigSchema.methods.isGameEnabled = function (game) {
    if (this.gamesPaused) return false;
    return this.enabledGames[game] !== false;
};

// Instance method to toggle game
serverConfigSchema.methods.toggleGame = async function (game, enabled) {
    this.enabledGames[game] = enabled;
    await this.save();
    return this.enabledGames;
};

// Get public config (safe for API)
serverConfigSchema.methods.getPublicConfig = function () {
    return {
        guildId: this.guildId,
        guildName: this.guildName,
        minBet: this.minBet,
        maxBet: this.maxBet,
        gamesPaused: this.gamesPaused,
        enabledGames: this.enabledGames,
        prefix: this.prefix,
        dailyAmount: this.dailyAmount
    };
};

module.exports = mongoose.model('ServerConfig', serverConfigSchema);
