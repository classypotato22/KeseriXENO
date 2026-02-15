/**
 * Economy Service
 * 
 * Unified data layer for bot and web panel.
 * All balance operations go through MongoDB.
 * 
 * GUILD-SCOPED: All operations require guildId to isolate data per server.
 * 
 * USAGE:
 *   const economy = require('./services/economy');
 *   await economy.init(); // Call once at startup
 *   
 *   const balance = await economy.getBalance(guildId, userId);
 *   await economy.addCash(guildId, userId, 100, 'daily');
 */

const mongoose = require('mongoose');

// Import models
const Balance = require('../web/models/Balance');
const Transaction = require('../web/models/Transaction');

// Connection state
let isConnected = false;

/**
 * Initialize economy service (connects to MongoDB if not already connected)
 */
async function init() {
    if (isConnected || mongoose.connection.readyState === 1) {
        isConnected = true;
        return true;
    }

    const mongoUri = process.env.MONGODB_URI;
    if (!mongoUri) {
        throw new Error('MONGODB_URI not set in environment');
    }

    try {
        await mongoose.connect(mongoUri, {
            maxPoolSize: 10,
            serverSelectionTimeoutMS: 5000,
            socketTimeoutMS: 45000
        });

        isConnected = true;
        console.log('💰 Economy service connected to MongoDB');
        return true;
    } catch (error) {
        console.error('❌ Economy service failed to connect:', error.message);
        throw error;
    }
}

/**
 * Validate guildId parameter
 * @param {string} guildId 
 */
function assertGuildId(guildId) {
    if (!guildId) {
        throw new Error('guildId is required - economy operations must be guild-scoped');
    }
}

/**
 * Get user balance (GUILD-SCOPED)
 * @param {string} guildId 
 * @param {string} discordId 
 * @returns {Promise<{cash: number, bank: number, total: number}>}
 */
async function getBalance(guildId, discordId) {
    assertGuildId(guildId);
    const balance = await Balance.getOrCreate(guildId, discordId);
    return {
        cash: balance.cash,
        bank: balance.bank,
        total: balance.cash + balance.bank
    };
}

/**
 * Get full user data (GUILD-SCOPED, for backwards compatibility)
 * @param {string} guildId 
 * @param {string} discordId 
 * @returns {Promise<Object>}
 */
async function getUserData(guildId, discordId) {
    assertGuildId(guildId);
    const balance = await Balance.getOrCreate(guildId, discordId);
    return {
        cash: balance.cash,
        bank: balance.bank,
        balance: 0, // Legacy field
        wins: balance.wins || {},
        losses: balance.losses || 0,
        lastDaily: balance.lastDaily,
        lastWork: balance.lastWork,
        lastCrime: balance.lastCrime,
        lastRob: balance.lastRob,
        lastWeekly: balance.lastWeekly,
        lastCollect: balance.lastCollect,
        inventory: balance.inventory || [],
        totalWagered: balance.totalWagered || 0,
        totalWon: balance.totalWon || 0
    };
}

/**
 * Initialize user data if doesn't exist (GUILD-SCOPED)
 * @param {string} guildId 
 * @param {string} discordId 
 * @returns {Promise<boolean>} true if new user was created
 */
async function initializeUser(guildId, discordId) {
    assertGuildId(guildId);
    const existing = await Balance.findOne({ guildId, discordId });
    if (existing) return false;

    await Balance.getOrCreate(guildId, discordId);
    return true;
}

/**
 * Add cash to user (GUILD-SCOPED)
 * @param {string} guildId 
 * @param {string} discordId 
 * @param {number} amount 
 * @param {string} reason 
 * @returns {Promise<{cash: number, bank: number}>}
 */
async function addCash(guildId, discordId, amount, reason = 'unknown') {
    assertGuildId(guildId);
    const balance = await Balance.getOrCreate(guildId, discordId);
    const oldCash = balance.cash;

    await balance.addCash(amount);

    // Log transaction
    await Transaction.log({
        guildId,
        discordId,
        type: 'credit',
        amount,
        metadata: { reason },
        balanceBefore: oldCash,
        balanceAfter: balance.cash
    });

    return { cash: balance.cash, bank: balance.bank };
}

/**
 * Deduct cash from user (GUILD-SCOPED)
 * @param {string} guildId 
 * @param {string} discordId 
 * @param {number} amount 
 * @param {string} reason 
 * @returns {Promise<{success: boolean, cash: number, bank: number}>}
 */
async function deductCash(guildId, discordId, amount, reason = 'unknown') {
    assertGuildId(guildId);
    const balance = await Balance.getOrCreate(guildId, discordId);
    const oldCash = balance.cash;

    if (balance.cash < amount) {
        return { success: false, cash: balance.cash, bank: balance.bank };
    }

    await balance.deductCash(amount);

    // Log transaction
    await Transaction.log({
        guildId,
        discordId,
        type: 'debit',
        amount,
        metadata: { reason },
        balanceBefore: oldCash,
        balanceAfter: balance.cash
    });

    return { success: true, cash: balance.cash, bank: balance.bank };
}

/**
 * Set cash directly (GUILD-SCOPED, use sparingly)
 * @param {string} guildId 
 * @param {string} discordId 
 * @param {number} amount 
 */
async function setCash(guildId, discordId, amount) {
    assertGuildId(guildId);
    const balance = await Balance.getOrCreate(guildId, discordId);
    balance.cash = Math.max(0, amount);
    await balance.save();
    return { cash: balance.cash, bank: balance.bank };
}

/**
 * Deposit to bank (GUILD-SCOPED)
 * @param {string} guildId 
 * @param {string} discordId 
 * @param {number} amount 
 */
async function deposit(guildId, discordId, amount) {
    assertGuildId(guildId);
    const balance = await Balance.getOrCreate(guildId, discordId);

    if (balance.cash < amount) {
        return { success: false, message: 'Insufficient cash' };
    }

    balance.cash -= amount;
    balance.bank += amount;
    await balance.save();

    return { success: true, cash: balance.cash, bank: balance.bank };
}

/**
 * Withdraw from bank (GUILD-SCOPED)
 * @param {string} guildId 
 * @param {string} discordId 
 * @param {number} amount 
 */
async function withdraw(guildId, discordId, amount) {
    assertGuildId(guildId);
    const balance = await Balance.getOrCreate(guildId, discordId);

    if (balance.bank < amount) {
        return { success: false, message: 'Insufficient bank balance' };
    }

    balance.bank -= amount;
    balance.cash += amount;
    await balance.save();

    return { success: true, cash: balance.cash, bank: balance.bank };
}

/**
 * Record game result (GUILD-SCOPED)
 * @param {string} guildId 
 * @param {string} discordId 
 * @param {string} game 
 * @param {boolean} won 
 * @param {number} amount - Profit/loss amount
 * @param {number} bet - Original bet amount
 */
async function recordGameResult(guildId, discordId, game, won, amount, bet) {
    assertGuildId(guildId);
    const balance = await Balance.getOrCreate(guildId, discordId);

    await balance.recordGame(game, won, amount, bet);

    // Log transaction
    await Transaction.log({
        guildId,
        discordId,
        type: won ? 'win' : 'loss',
        amount: Math.abs(amount),
        game,
        metadata: { bet },
        balanceBefore: balance.cash - (won ? amount : -amount),
        balanceAfter: balance.cash
    });

    return { cash: balance.cash, bank: balance.bank };
}

/**
 * Update timestamp (GUILD-SCOPED, lastDaily, lastWork, etc.)
 * @param {string} guildId 
 * @param {string} discordId 
 * @param {string} field 
 * @param {Date} timestamp 
 */
async function updateTimestamp(guildId, discordId, field, timestamp = new Date()) {
    assertGuildId(guildId);
    const balance = await Balance.getOrCreate(guildId, discordId);

    const validFields = ['lastDaily', 'lastWork', 'lastCrime', 'lastRob', 'lastWeekly', 'lastCollect'];
    if (!validFields.includes(field)) {
        throw new Error(`Invalid timestamp field: ${field}`);
    }

    balance[field] = timestamp;
    await balance.save();

    return balance[field];
}

/**
 * Get timestamp (GUILD-SCOPED)
 * @param {string} guildId 
 * @param {string} discordId 
 * @param {string} field 
 */
async function getTimestamp(guildId, discordId, field) {
    assertGuildId(guildId);
    const balance = await Balance.getOrCreate(guildId, discordId);
    return balance[field] || null;
}

/**
 * Transfer money between users (GUILD-SCOPED, same guild only)
 * @param {string} guildId 
 * @param {string} fromId 
 * @param {string} toId 
 * @param {number} amount 
 */
async function transfer(guildId, fromId, toId, amount) {
    assertGuildId(guildId);
    
    const session = await mongoose.startSession();
    session.startTransaction();

    try {
        const fromBalance = await Balance.getOrCreate(guildId, fromId);
        const toBalance = await Balance.getOrCreate(guildId, toId);

        if (fromBalance.cash < amount) {
            await session.abortTransaction();
            return { success: false, message: 'Insufficient funds' };
        }

        fromBalance.cash -= amount;
        toBalance.cash += amount;

        await fromBalance.save({ session });
        await toBalance.save({ session });

        await session.commitTransaction();

        // Log transactions for both users
        await Transaction.log({
            guildId,
            discordId: fromId,
            type: 'transfer_out',
            amount,
            relatedUserId: toId,
            balanceBefore: fromBalance.cash + amount,
            balanceAfter: fromBalance.cash
        });

        await Transaction.log({
            guildId,
            discordId: toId,
            type: 'transfer_in',
            amount,
            relatedUserId: fromId,
            balanceBefore: toBalance.cash - amount,
            balanceAfter: toBalance.cash
        });

        return {
            success: true,
            fromCash: fromBalance.cash,
            toCash: toBalance.cash
        };
    } catch (error) {
        await session.abortTransaction();
        throw error;
    } finally {
        session.endSession();
    }
}

/**
 * Get leaderboard (GUILD-SCOPED)
 * @param {string} guildId 
 * @param {string} type - 'cash', 'bank', or 'total'
 * @param {number} limit 
 */
async function getLeaderboard(guildId, type = 'total', limit = 10) {
    assertGuildId(guildId);
    return Balance.getLeaderboard(guildId, type, limit);
}

/**
 * Get user stats (GUILD-SCOPED)
 * @param {string} guildId 
 * @param {string} discordId 
 */
async function getStats(guildId, discordId) {
    assertGuildId(guildId);
    const balance = await Balance.getOrCreate(guildId, discordId);
    return balance.getStats();
}

/**
 * Add inventory item (GUILD-SCOPED)
 * @param {string} guildId 
 * @param {string} discordId 
 * @param {Object} item 
 */
async function addInventoryItem(guildId, discordId, item) {
    assertGuildId(guildId);
    const balance = await Balance.getOrCreate(guildId, discordId);
    balance.inventory.push(item);
    await balance.save();
    return balance.inventory;
}

/**
 * Remove inventory item (GUILD-SCOPED)
 * @param {string} guildId 
 * @param {string} discordId 
 * @param {number} index 
 */
async function removeInventoryItem(guildId, discordId, index) {
    assertGuildId(guildId);
    const balance = await Balance.getOrCreate(guildId, discordId);
    if (index >= 0 && index < balance.inventory.length) {
        balance.inventory.splice(index, 1);
        await balance.save();
    }
    return balance.inventory;
}

/**
 * Get inventory (GUILD-SCOPED)
 * @param {string} guildId 
 * @param {string} discordId 
 */
async function getInventory(guildId, discordId) {
    assertGuildId(guildId);
    const balance = await Balance.getOrCreate(guildId, discordId);
    return balance.inventory || [];
}

/**
 * Check if connected
 */
function isReady() {
    return isConnected && mongoose.connection.readyState === 1;
}

module.exports = {
    init,
    isReady,
    getBalance,
    getUserData,
    initializeUser,
    addCash,
    deductCash,
    setCash,
    deposit,
    withdraw,
    recordGameResult,
    updateTimestamp,
    getTimestamp,
    transfer,
    getLeaderboard,
    getStats,
    addInventoryItem,
    removeInventoryItem,
    getInventory
};
