/**
 * Economy Service
 * 
 * Unified data layer for bot and web panel.
 * All balance operations go through MongoDB.
 * 
 * USAGE:
 *   const economy = require('./services/economy');
 *   await economy.init(); // Call once at startup
 *   
 *   const balance = await economy.getBalance(userId);
 *   await economy.addCash(userId, 100, 'daily');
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
 * Get user balance
 * @param {string} discordId 
 * @returns {Promise<{cash: number, bank: number, total: number}>}
 */
async function getBalance(discordId) {
    const balance = await Balance.getOrCreate(discordId);
    return {
        cash: balance.cash,
        bank: balance.bank,
        total: balance.cash + balance.bank
    };
}

/**
 * Get full user data (for backwards compatibility)
 * @param {string} discordId 
 * @returns {Promise<Object>}
 */
async function getUserData(discordId) {
    const balance = await Balance.getOrCreate(discordId);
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
        inventory: balance.inventory || [],
        totalWagered: balance.totalWagered || 0,
        totalWon: balance.totalWon || 0
    };
}

/**
 * Initialize user data if doesn't exist
 * @param {string} discordId 
 * @returns {Promise<boolean>} true if new user was created
 */
async function initializeUser(discordId) {
    const existing = await Balance.findOne({ discordId });
    if (existing) return false;

    await Balance.getOrCreate(discordId);
    return true;
}

/**
 * Add cash to user
 * @param {string} discordId 
 * @param {number} amount 
 * @param {string} reason 
 * @returns {Promise<{cash: number, bank: number}>}
 */
async function addCash(discordId, amount, reason = 'unknown') {
    const balance = await Balance.getOrCreate(discordId);
    const oldCash = balance.cash;

    await balance.addCash(amount);

    // Log transaction
    await Transaction.log({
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
 * Deduct cash from user
 * @param {string} discordId 
 * @param {number} amount 
 * @param {string} reason 
 * @returns {Promise<{success: boolean, cash: number, bank: number}>}
 */
async function deductCash(discordId, amount, reason = 'unknown') {
    const balance = await Balance.getOrCreate(discordId);
    const oldCash = balance.cash;

    if (balance.cash < amount) {
        return { success: false, cash: balance.cash, bank: balance.bank };
    }

    await balance.deductCash(amount);

    // Log transaction
    await Transaction.log({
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
 * Set cash directly (use sparingly)
 * @param {string} discordId 
 * @param {number} amount 
 */
async function setCash(discordId, amount) {
    const balance = await Balance.getOrCreate(discordId);
    balance.cash = Math.max(0, amount);
    await balance.save();
    return { cash: balance.cash, bank: balance.bank };
}

/**
 * Deposit to bank
 * @param {string} discordId 
 * @param {number} amount 
 */
async function deposit(discordId, amount) {
    const balance = await Balance.getOrCreate(discordId);

    if (balance.cash < amount) {
        return { success: false, message: 'Insufficient cash' };
    }

    balance.cash -= amount;
    balance.bank += amount;
    await balance.save();

    return { success: true, cash: balance.cash, bank: balance.bank };
}

/**
 * Withdraw from bank
 * @param {string} discordId 
 * @param {number} amount 
 */
async function withdraw(discordId, amount) {
    const balance = await Balance.getOrCreate(discordId);

    if (balance.bank < amount) {
        return { success: false, message: 'Insufficient bank balance' };
    }

    balance.bank -= amount;
    balance.cash += amount;
    await balance.save();

    return { success: true, cash: balance.cash, bank: balance.bank };
}

/**
 * Record game result
 * @param {string} discordId 
 * @param {string} game 
 * @param {boolean} won 
 * @param {number} amount - Profit/loss amount
 * @param {number} bet - Original bet amount
 */
async function recordGameResult(discordId, game, won, amount, bet) {
    const balance = await Balance.getOrCreate(discordId);

    await balance.recordGame(game, won, amount, bet);

    // Log transaction
    await Transaction.log({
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
 * Update timestamp (lastDaily, lastWork, etc.)
 * @param {string} discordId 
 * @param {string} field 
 * @param {Date} timestamp 
 */
async function updateTimestamp(discordId, field, timestamp = new Date()) {
    const balance = await Balance.getOrCreate(discordId);

    const validFields = ['lastDaily', 'lastWork', 'lastCrime', 'lastRob'];
    if (!validFields.includes(field)) {
        throw new Error(`Invalid timestamp field: ${field}`);
    }

    balance[field] = timestamp;
    await balance.save();

    return balance[field];
}

/**
 * Get timestamp
 * @param {string} discordId 
 * @param {string} field 
 */
async function getTimestamp(discordId, field) {
    const balance = await Balance.getOrCreate(discordId);
    return balance[field] || null;
}

/**
 * Transfer money between users
 * @param {string} fromId 
 * @param {string} toId 
 * @param {number} amount 
 */
async function transfer(fromId, toId, amount) {
    const session = await mongoose.startSession();
    session.startTransaction();

    try {
        const fromBalance = await Balance.getOrCreate(fromId);
        const toBalance = await Balance.getOrCreate(toId);

        if (fromBalance.cash < amount) {
            await session.abortTransaction();
            return { success: false, message: 'Insufficient funds' };
        }

        fromBalance.cash -= amount;
        toBalance.cash += amount;

        await fromBalance.save({ session });
        await toBalance.save({ session });

        await session.commitTransaction();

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
 * Get leaderboard
 * @param {string} type - 'cash', 'bank', or 'total'
 * @param {number} limit 
 */
async function getLeaderboard(type = 'total', limit = 10) {
    return Balance.getLeaderboard(type, limit);
}

/**
 * Get user stats
 * @param {string} discordId 
 */
async function getStats(discordId) {
    const balance = await Balance.getOrCreate(discordId);
    return balance.getStats();
}

/**
 * Add inventory item
 * @param {string} discordId 
 * @param {Object} item 
 */
async function addInventoryItem(discordId, item) {
    const balance = await Balance.getOrCreate(discordId);
    balance.inventory.push(item);
    await balance.save();
    return balance.inventory;
}

/**
 * Remove inventory item
 * @param {string} discordId 
 * @param {number} index 
 */
async function removeInventoryItem(discordId, index) {
    const balance = await Balance.getOrCreate(discordId);
    if (index >= 0 && index < balance.inventory.length) {
        balance.inventory.splice(index, 1);
        await balance.save();
    }
    return balance.inventory;
}

/**
 * Get inventory
 * @param {string} discordId 
 */
async function getInventory(discordId) {
    const balance = await Balance.getOrCreate(discordId);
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
