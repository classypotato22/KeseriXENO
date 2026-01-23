/**
 * User Model for MongoDB
 * Stores user economy data, game stats, and profile information
 */

const mongoose = require('mongoose');

const userSchema = new mongoose.Schema({
  userId: {
    type: String,
    required: true,
    unique: true,
    index: true
  },
  // Discord user info (cached for performance)
  username: {
    type: String,
    default: null
  },
  discriminator: {
    type: String,
    default: null
  },
  displayName: {
    type: String,
    default: null
  },
  avatarUrl: {
    type: String,
    default: null
  },
  // Economy
  cash: {
    type: Number,
    default: 1000
  },
  bank: {
    type: Number,
    default: 0
  },
  // Game statistics
  wins: {
    blackjack: { type: Number, default: 0 },
    slotmachine: { type: Number, default: 0 },
    slots: { type: Number, default: 0 },
    roulette: { type: Number, default: 0 },
    russian: { type: Number, default: 0 },
    chickenfight: { type: Number, default: 0 },
    doubleornothing: { type: Number, default: 0 },
    dice: { type: Number, default: 0 },
    spin: { type: Number, default: 0 },
    mines: { type: Number, default: 0 },
    duel: { type: Number, default: 0 },
    poker: { type: Number, default: 0 }
  },
  losses: {
    blackjack: { type: Number, default: 0 },
    slotmachine: { type: Number, default: 0 },
    slots: { type: Number, default: 0 },
    roulette: { type: Number, default: 0 },
    russian: { type: Number, default: 0 },
    chickenfight: { type: Number, default: 0 },
    doubleornothing: { type: Number, default: 0 },
    dice: { type: Number, default: 0 },
    spin: { type: Number, default: 0 },
    mines: { type: Number, default: 0 },
    duel: { type: Number, default: 0 },
    poker: { type: Number, default: 0 }
  },
  // Inventory
  inventory: [{
    itemName: String,
    quantity: { type: Number, default: 1 },
    purchaseDate: { type: Date, default: Date.now },
    expiryDate: { type: Date, default: null }
  }],
  // Daily rewards
  lastDaily: {
    type: Number,
    default: 0
  },
  // Active games
  activeGames: {
    type: Map,
    of: mongoose.Schema.Types.Mixed,
    default: new Map()
  },
  // Last activity for cleanup
  lastActivity: {
    type: Date,
    default: Date.now,
    index: true
  }
}, {
  timestamps: true
});

userSchema.index({ cash: -1, bank: -1 });
userSchema.index({ 'wins.blackjack': -1 });
userSchema.index({ 'wins.slotmachine': -1 });
userSchema.index({ 'wins.roulette': -1 });
userSchema.index({ 'wins.russian': -1 });
// Note: lastActivity index is already defined in schema with index: true

// Virtual for total money
userSchema.virtual('total').get(function () {
  return this.cash + this.bank;
});

// Method to update user profile info
userSchema.methods.updateProfile = function (discordUser) {
  this.username = discordUser.username;
  this.discriminator = discordUser.discriminator || '0';
  this.displayName = discordUser.displayName || discordUser.username;
  this.avatarUrl = discordUser.displayAvatarURL?.() || null;
  this.lastActivity = new Date();
};

// Static method to get or create user
userSchema.statics.getOrCreate = async function (userId, discordUser = null) {
  let user = await this.findOne({ userId });

  if (!user) {
    user = new this({ userId });
    if (discordUser) {
      user.updateProfile(discordUser);
    }
    await user.save();
  } else if (discordUser) {
    user.updateProfile(discordUser);
    await user.save();
  }

  return user;
};

// Use existing model if available, otherwise create new one (prevents OverwriteModelError)
const EconomyUser = mongoose.models.EconomyUser || mongoose.model('EconomyUser', userSchema);

module.exports = EconomyUser;

