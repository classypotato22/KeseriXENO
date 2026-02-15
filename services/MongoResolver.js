/**
 * Central MDongoB Resolver (MongoResolver)
 * 
 * THE SINGLE SOURCE OF TRUTH FOR ALL DATABASE OPERATIONS.
 * 
 * RULES:
 * - ALL database access MUST go through this module
 * - NO direct MongoDB/Mongoose calls outside this resolver
 * - NO JSON file fallbacks
 * - NO in-memory fake stores
 * - If MongoDB is down, the system FAILS FAST
 * 
 * @module MongoResolver
 */

const mongoose = require('mongoose');

// ============================================================================
// CONNECTION STATE
// ============================================================================

let isConnected = false;
let connectionPromise = null;

// ============================================================================
// MODELS (lazy-loaded to prevent circular dependencies)
// ============================================================================

let _Balance = null;
let _Transaction = null;
let _User = null;
let _UserCache = null;
let _ServerConfig = null;
let _Leaderboard = null;
let _Shop = null;

function getBalanceModel() {
    if (!_Balance) _Balance = require('../web/models/Balance');
    return _Balance;
}

function getTransactionModel() {
    if (!_Transaction) _Transaction = require('../web/models/Transaction');
    return _Transaction;
}

function getUserModel() {
    if (!_User) _User = require('../web/models/User');
    return _User;
}

function getUserCache() {
    if (!_UserCache) {
        // Define UserCache schema inline if not exists
        const userCacheSchema = new mongoose.Schema({
            discordId: { type: String, required: true, unique: true, index: true },
            username: { type: String, required: true },
            discriminator: { type: String, default: '0' },
            displayName: String,
            globalName: String,
            avatar: String,
            banner: String,
            bot: { type: Boolean, default: false },
            guilds: [{
                guildId: String,
                guildName: String,
                joinedAt: Date,
                isAdmin: Boolean
            }],
            lastSeen: { type: Date, default: Date.now, index: true }
        }, { timestamps: true });

        // TTL index - auto-delete after 30 days of inactivity
        userCacheSchema.index({ lastSeen: 1 }, { expireAfterSeconds: 30 * 24 * 60 * 60 });

        _UserCache = mongoose.models.UserCache || mongoose.model('UserCache', userCacheSchema);
    }
    return _UserCache;
}

function getServerConfig() {
    if (!_ServerConfig) _ServerConfig = require('../web/models/ServerConfig');
    return _ServerConfig;
}

function getLeaderboardModel() {
    if (!_Leaderboard) {
        const leaderboardSchema = new mongoose.Schema({
            guildId: { type: String, required: true, index: true },
            category: { 
                type: String, 
                required: true, 
                enum: ['money', 'blackjack', 'slotmachine', 'roulette', 'russian', 'dice', 'mines', 'duel', 'poker', 'luckyspin', 'doubleornothing', 'chickenfight'] 
            },
            entries: [{
                discordId: String,
                username: String,
                value: Number,
                rank: Number
            }],
            updatedAt: { type: Date, default: Date.now }
        }, { timestamps: true });

        // Compound index for efficient lookups
        leaderboardSchema.index({ guildId: 1, category: 1 }, { unique: true });

        _Leaderboard = mongoose.models.Leaderboard || mongoose.model('Leaderboard', leaderboardSchema);
    }
    return _Leaderboard;
}

function getShopModel() {
    if (!_Shop) {
        const shopSchema = new mongoose.Schema({
            guildId: { type: String, required: true, index: true },
            items: [{
                itemId: { type: String, required: true },
                name: { type: String, required: true },
                description: String,
                price: { type: Number, required: true, min: 0 },
                icon: { type: String, default: '📦' },
                stockRemaining: { type: Number, default: -1 }, // -1 = unlimited
                usable: { type: Boolean, default: false },
                sellable: { type: Boolean, default: true },
                roleRequired: String,
                roleGiven: [String],
                roleRemoved: [String],
                requiredBalance: { type: Number, default: 0 },
                timeLimited: { type: Boolean, default: false },
                timeDuration: Number,
                usageMessage: String,
                maxOwned: { type: Number, default: -1 }, // -1 = unlimited
                createdAt: { type: Date, default: Date.now }
            }]
        }, { timestamps: true });

        shopSchema.index({ guildId: 1 }, { unique: true });

        _Shop = mongoose.models.Shop || mongoose.model('Shop', shopSchema);
    }
    return _Shop;
}

// ============================================================================
// CONNECTION MANAGEMENT
// ============================================================================

/**
 * Connect to MongoDB. REQUIRED before any operations.
 * If connection fails, the process MUST exit.
 * 
 * @returns {Promise<mongoose.Connection>}
 * @throws {Error} If MongoDB connection fails
 */
async function connect() {
    // Already connected
    if (isConnected && mongoose.connection.readyState === 1) {
        return mongoose.connection;
    }

    // Connection in progress
    if (connectionPromise) {
        return connectionPromise;
    }

    const mongoUri = process.env.MONGODB_URI;
    if (!mongoUri) {
        console.error('❌ FATAL: MONGODB_URI not set in environment');
        console.error('❌ MongoDB is REQUIRED. System cannot operate without database.');
        process.exit(1);
    }

    console.log('🔌 Connecting to MongoDB (REQUIRED)...');

    connectionPromise = mongoose.connect(mongoUri, {
        maxPoolSize: 10,
        minPoolSize: 2,
        serverSelectionTimeoutMS: 10000,
        socketTimeoutMS: 45000,
        bufferCommands: false // Fail fast if not connected
    }).then(async () => {
        isConnected = true;
        connectionPromise = null;
        console.log('✅ MongoDB connected successfully');
        
        // Create indexes on startup
        await ensureIndexes();
        
        return mongoose.connection;
    }).catch((error) => {
        connectionPromise = null;
        console.error('❌ FATAL: MongoDB connection failed:', error.message);
        console.error('❌ System CANNOT operate without MongoDB. Exiting...');
        process.exit(1);
    });

    // Handle disconnection events
    mongoose.connection.on('disconnected', () => {
        isConnected = false;
        console.error('❌ MongoDB disconnected! System may become unstable.');
    });

    mongoose.connection.on('reconnected', () => {
        isConnected = true;
        console.log('✅ MongoDB reconnected');
    });

    mongoose.connection.on('error', (err) => {
        console.error('❌ MongoDB error:', err.message);
    });

    return connectionPromise;
}

/**
 * Check if MongoDB is connected
 * @returns {boolean}
 */
function isReady() {
    return isConnected && mongoose.connection.readyState === 1;
}

/**
 * Assert that MongoDB is connected. Throws if not.
 * @throws {Error} If not connected
 */
function assertConnected() {
    if (!isReady()) {
        throw new Error('MongoDB is not connected. All operations require MongoDB.');
    }
}

/**
 * Graceful disconnect
 */
async function disconnect() {
    if (mongoose.connection.readyState !== 0) {
        await mongoose.connection.close();
        isConnected = false;
        connectionPromise = null;
        console.log('👋 MongoDB connection closed');
    }
}

/**
 * Get connection status
 */
function getStatus() {
    return {
        connected: isConnected,
        readyState: mongoose.connection.readyState,
        host: mongoose.connection.host,
        name: mongoose.connection.name
    };
}

// ============================================================================
// INDEX MANAGEMENT (PHASE 3)
// ============================================================================

/**
 * Create all required indexes on startup
 * This ensures optimal query performance
 */
async function ensureIndexes() {
    console.log('📊 Creating MongoDB indexes...');

    try {
        const Balance = getBalanceModel();
        const Transaction = getTransactionModel();
        const UserCache = getUserCache();
        const Leaderboard = getLeaderboardModel();
        const Shop = getShopModel();

        // Balance indexes (for leaderboard queries)
        await Balance.collection.createIndex({ discordId: 1 }, { unique: true });
        await Balance.collection.createIndex({ cash: -1 });
        await Balance.collection.createIndex({ bank: -1 });
        await Balance.collection.createIndex({ 'wins.blackjack': -1 });
        await Balance.collection.createIndex({ 'wins.slotmachine': -1 });
        await Balance.collection.createIndex({ 'wins.roulette': -1 });
        await Balance.collection.createIndex({ 'wins.russian': -1 });
        await Balance.collection.createIndex({ 'wins.dice': -1 });
        await Balance.collection.createIndex({ 'wins.mines': -1 });

        // Transaction indexes
        await Transaction.collection.createIndex({ discordId: 1 });
        await Transaction.collection.createIndex({ discordId: 1, createdAt: -1 });
        await Transaction.collection.createIndex({ createdAt: -1 });

        // UserCache indexes
        await UserCache.collection.createIndex({ discordId: 1 }, { unique: true });
        await UserCache.collection.createIndex({ lastSeen: 1 }, { expireAfterSeconds: 30 * 24 * 60 * 60 });

        // Leaderboard indexes
        await Leaderboard.collection.createIndex({ guildId: 1, category: 1 }, { unique: true });

        // Shop indexes
        await Shop.collection.createIndex({ guildId: 1 }, { unique: true });

        console.log('✅ All MongoDB indexes created');
    } catch (error) {
        console.error('⚠️ Error creating indexes (may already exist):', error.message);
    }
}

// ============================================================================
// USER OPERATIONS
// ============================================================================

/**
 * Get user profile from cache
 * @param {string} discordId 
 * @returns {Promise<Object|null>}
 */
async function getUser(discordId) {
    assertConnected();
    const UserCache = getUserCache();
    return UserCache.findOne({ discordId }).lean();
}

/**
 * Upsert user profile (called when bot sees a user)
 * @param {Object} discordUser - Discord.js User object
 * @param {Object} [guildInfo] - Optional guild context
 * @returns {Promise<Object>}
 */
async function upsertUser(discordUser, guildInfo = null) {
    assertConnected();
    if (!discordUser || !discordUser.id) return null;

    const UserCache = getUserCache();

    const userData = {
        discordId: discordUser.id,
        username: discordUser.username,
        discriminator: discordUser.discriminator || '0',
        displayName: discordUser.displayName || discordUser.globalName || discordUser.username,
        globalName: discordUser.globalName,
        avatar: discordUser.avatar,
        banner: discordUser.banner,
        bot: discordUser.bot || false,
        lastSeen: new Date()
    };

    const updateOp = guildInfo ? {
        $set: userData,
        $addToSet: {
            guilds: {
                guildId: guildInfo.id,
                guildName: guildInfo.name,
                joinedAt: new Date(),
                isAdmin: guildInfo.isAdmin || false
            }
        }
    } : {
        $set: userData
    };

    const result = await UserCache.findOneAndUpdate(
        { discordId: discordUser.id },
        updateOp,
        { upsert: true, new: true }
    );

    return result;
}

/**
 * Get user by Discord ID with fallback to balance creation
 * @param {string} discordId 
 * @returns {Promise<Object>}
 */
async function getUserProfile(discordId) {
    assertConnected();
    
    const UserCache = getUserCache();
    const Balance = getBalanceModel();
    
    const [user, balance] = await Promise.all([
        UserCache.findOne({ discordId }).lean(),
        Balance.findOne({ discordId }).lean()
    ]);

    return {
        discordId,
        username: user?.username || 'Unknown',
        displayName: user?.displayName || user?.username || 'Unknown',
        avatar: user?.avatar,
        lastSeen: user?.lastSeen,
        balance: balance ? {
            cash: balance.cash,
            bank: balance.bank,
            total: balance.cash + balance.bank
        } : null
    };
}

// ============================================================================
// BALANCE OPERATIONS (GUILD-SCOPED)
// ============================================================================

/**
 * Get or create user balance (GUILD-SCOPED)
 * @param {string} guildId 
 * @param {string} discordId 
 * @returns {Promise<Object>}
 */
async function getBalanceDoc(guildId, discordId) {
    assertConnected();
    if (!guildId) throw new Error('guildId is required');
    const Balance = getBalanceModel();
    return Balance.getOrCreate(guildId, discordId);
}

/**
 * Get balance summary (GUILD-SCOPED)
 * @param {string} guildId 
 * @param {string} discordId 
 * @returns {Promise<{cash: number, bank: number, total: number}>}
 */
async function getBalanceSummary(guildId, discordId) {
    assertConnected();
    if (!guildId) throw new Error('guildId is required');
    const Balance = getBalanceModel();
    const balance = await Balance.getOrCreate(guildId, discordId);
    return {
        cash: balance.cash,
        bank: balance.bank,
        total: balance.cash + balance.bank
    };
}

/**
 * Set balance directly (GUILD-SCOPED)
 * @param {string} guildId 
 * @param {string} discordId 
 * @param {Object} values - { cash?, bank? }
 * @returns {Promise<Object>}
 */
async function setBalance(guildId, discordId, values) {
    assertConnected();
    if (!guildId) throw new Error('guildId is required');
    const Balance = getBalanceModel();
    const balance = await Balance.getOrCreate(guildId, discordId);
    
    if (typeof values.cash === 'number') balance.cash = Math.max(0, values.cash);
    if (typeof values.bank === 'number') balance.bank = Math.max(0, values.bank);
    
    await balance.save();
    return balance;
}

/**
 * Add cash to user (GUILD-SCOPED)
 * @param {string} guildId 
 * @param {string} discordId 
 * @param {number} amount 
 * @param {string} reason 
 * @returns {Promise<Object>}
 */
async function addCash(guildId, discordId, amount, reason = 'unknown') {
    assertConnected();
    if (!guildId) throw new Error('guildId is required');
    const Balance = getBalanceModel();
    const Transaction = getTransactionModel();
    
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
    assertConnected();
    if (!guildId) throw new Error('guildId is required');
    const Balance = getBalanceModel();
    const Transaction = getTransactionModel();
    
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

// ============================================================================
// LEADERBOARD OPERATIONS (PHASE 4 - CRITICAL)
// ============================================================================

/**
 * Get leaderboard for a guild and category (GUILD-SCOPED)
 * ALWAYS queries MongoDB - no JSON, no cache fallback
 * 
 * @param {string} guildId 
 * @param {string} category - 'money', 'blackjack', 'slotmachine', etc.
 * @param {number} limit - Max entries to return
 * @returns {Promise<Array>}
 */
async function getLeaderboard(guildId, category, limit = 100) {
    assertConnected();
    if (!guildId) throw new Error('guildId is required');
    
    const Balance = getBalanceModel();
    const UserCache = getUserCache();

    let sortField;
    let valueExtractor;

    switch (category) {
        case 'money':
            // Use aggregation to sort by total (cash + bank), filtered by guildId
            const moneyResults = await Balance.aggregate([
                { $match: { guildId } },
                {
                    $addFields: {
                        total: { $add: ['$cash', '$bank'] }
                    }
                },
                { $match: { total: { $gt: 0 } } },
                { $sort: { total: -1 } },
                { $limit: limit },
                {
                    $project: {
                        discordId: 1,
                        cash: 1,
                        bank: 1,
                        total: 1
                    }
                }
            ]);

            // Enrich with usernames
            const discordIds = moneyResults.map(r => r.discordId);
            const users = await UserCache.find({ discordId: { $in: discordIds } }).lean();
            const userMap = new Map(users.map(u => [u.discordId, u]));

            return moneyResults.map((entry, index) => ({
                discordId: entry.discordId,
                username: userMap.get(entry.discordId)?.username || 'Unknown',
                displayName: userMap.get(entry.discordId)?.displayName || userMap.get(entry.discordId)?.username || 'Unknown',
                value: entry.total,
                cash: entry.cash,
                bank: entry.bank,
                rank: index + 1
            }));

        case 'blackjack':
            sortField = 'wins.blackjack';
            break;
        case 'slotmachine':
            sortField = 'wins.slotmachine';
            break;
        case 'roulette':
            sortField = 'wins.roulette';
            break;
        case 'russian':
            sortField = 'wins.russian';
            break;
        case 'dice':
            sortField = 'wins.dice';
            break;
        case 'mines':
            sortField = 'wins.mines';
            break;
        case 'duel':
            sortField = 'wins.duel';
            break;
        case 'poker':
            sortField = 'wins.poker';
            break;
        case 'luckyspin':
            sortField = 'wins.luckyspin';
            break;
        case 'doubleornothing':
            sortField = 'wins.doubleornothing';
            break;
        case 'chickenfight':
            sortField = 'wins.chickenfight';
            break;
        default:
            return [];
    }

    // For game wins leaderboards (GUILD-SCOPED)
    const gameResults = await Balance.find({ guildId, [sortField]: { $gt: 0 } })
        .sort({ [sortField]: -1 })
        .limit(limit)
        .lean();

    // Enrich with usernames
    const gameDiscordIds = gameResults.map(r => r.discordId);
    const gameUsers = await UserCache.find({ discordId: { $in: gameDiscordIds } }).lean();
    const gameUserMap = new Map(gameUsers.map(u => [u.discordId, u]));

    return gameResults.map((entry, index) => {
        const value = sortField.split('.').reduce((obj, key) => obj?.[key], entry) || 0;
        return {
            discordId: entry.discordId,
            username: gameUserMap.get(entry.discordId)?.username || 'Unknown',
            displayName: gameUserMap.get(entry.discordId)?.displayName || gameUserMap.get(entry.discordId)?.username || 'Unknown',
            value,
            rank: index + 1
        };
    });
}

/**
 * Get leaderboard for website (global, not guild-specific)
 * @param {string} type - 'total', 'cash', 'bank', 'blackjack', etc.
 * @param {number} limit 
 * @param {number} skip 
 * @returns {Promise<Array>}
 */
async function getGlobalLeaderboard(type = 'total', limit = 10, skip = 0) {
    assertConnected();
    
    const Balance = getBalanceModel();
    const UserCache = getUserCache();

    let results;

    if (type === 'total' || type === 'money') {
        results = await Balance.aggregate([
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
                    cash: 1,
                    bank: 1,
                    total: 1,
                    wins: 1
                }
            }
        ]);
    } else if (type === 'cash') {
        results = await Balance.find({ cash: { $gt: 0 } })
            .sort({ cash: -1 })
            .skip(skip)
            .limit(limit)
            .lean();
    } else if (type === 'bank') {
        results = await Balance.find({ bank: { $gt: 0 } })
            .sort({ bank: -1 })
            .skip(skip)
            .limit(limit)
            .lean();
    } else {
        // Game wins
        const sortField = `wins.${type}`;
        results = await Balance.find({ [sortField]: { $gt: 0 } })
            .sort({ [sortField]: -1 })
            .skip(skip)
            .limit(limit)
            .lean();
    }

    // Enrich with usernames
    const discordIds = results.map(r => r.discordId);
    const users = await UserCache.find({ discordId: { $in: discordIds } }).lean();
    const userMap = new Map(users.map(u => [u.discordId, u]));

    return results.map((entry, index) => ({
        rank: skip + index + 1,
        discordId: entry.discordId,
        username: userMap.get(entry.discordId)?.username || 'Unknown',
        displayName: userMap.get(entry.discordId)?.displayName || userMap.get(entry.discordId)?.username || 'Unknown',
        avatar: userMap.get(entry.discordId)?.avatar,
        cash: entry.cash,
        bank: entry.bank,
        total: entry.total || (entry.cash + entry.bank),
        wins: entry.wins
    }));
}

// ============================================================================
// TRANSACTION OPERATIONS
// ============================================================================

/**
 * Log a transaction
 * @param {Object} txData 
 * @returns {Promise<Object>}
 */
async function insertTransaction(txData) {
    assertConnected();
    const Transaction = getTransactionModel();
    return Transaction.log(txData);
}

/**
 * Get user transaction history
 * @param {string} discordId 
 * @param {Object} options 
 * @returns {Promise<Array>}
 */
async function getTransactionHistory(discordId, options = {}) {
    assertConnected();
    const Transaction = getTransactionModel();
    return Transaction.getUserHistory(discordId, options);
}

// ============================================================================
// SHOP OPERATIONS
// ============================================================================

/**
 * Get shop for a guild
 * @param {string} guildId 
 * @returns {Promise<Object>}
 */
async function getShop(guildId) {
    assertConnected();
    const Shop = getShopModel();
    
    let shop = await Shop.findOne({ guildId });
    if (!shop) {
        shop = await Shop.create({ guildId, items: [] });
    }
    return shop;
}

/**
 * Add item to shop
 * @param {string} guildId 
 * @param {Object} itemData 
 * @returns {Promise<Object>}
 */
async function addShopItem(guildId, itemData) {
    assertConnected();
    const Shop = getShopModel();
    
    const itemId = itemData.itemId || `item_${Date.now()}`;
    
    return Shop.findOneAndUpdate(
        { guildId },
        { 
            $push: { 
                items: { ...itemData, itemId } 
            } 
        },
        { upsert: true, new: true }
    );
}

/**
 * Remove item from shop
 * @param {string} guildId 
 * @param {string} itemId 
 * @returns {Promise<Object>}
 */
async function removeShopItem(guildId, itemId) {
    assertConnected();
    const Shop = getShopModel();
    
    return Shop.findOneAndUpdate(
        { guildId },
        { $pull: { items: { itemId } } },
        { new: true }
    );
}

// ============================================================================
// GUILD OPERATIONS
// ============================================================================

/**
 * Cache guild info
 * @param {Object} guild - Discord.js Guild object
 * @returns {Promise<Object>}
 */
async function cacheGuild(guild) {
    assertConnected();
    const ServerConfig = getServerConfig();
    
    return ServerConfig.findOneAndUpdate(
        { guildId: guild.id },
        {
            $set: {
                guildId: guild.id,
                name: guild.name,
                icon: guild.icon,
                memberCount: guild.memberCount,
                ownerId: guild.ownerId,
                lastSeen: new Date()
            }
        },
        { upsert: true, new: true }
    );
}

// ============================================================================
// STATS OPERATIONS
// ============================================================================

/**
 * Record a game win
 * @param {string} discordId 
 * @param {string} game 
 * @returns {Promise<Object>}
 */
async function recordWin(discordId, game) {
    assertConnected();
    const Balance = getBalanceModel();
    
    const balance = await Balance.getOrCreate(discordId);
    if (!balance.wins) balance.wins = {};
    balance.wins[game] = (balance.wins[game] || 0) + 1;
    await balance.save();
    return balance;
}

/**
 * Record a game loss
 * @param {string} discordId 
 * @param {string} game 
 * @returns {Promise<Object>}
 */
async function recordLoss(discordId, game) {
    assertConnected();
    const Balance = getBalanceModel();
    
    const balance = await Balance.getOrCreate(discordId);
    if (!balance.losses) balance.losses = {};
    balance.losses[game] = (balance.losses[game] || 0) + 1;
    await balance.save();
    return balance;
}

/**
 * Get user stats
 * @param {string} discordId 
 * @returns {Promise<Object>}
 */
async function getStats(discordId) {
    assertConnected();
    const Balance = getBalanceModel();
    
    const balance = await Balance.getOrCreate(discordId);
    return {
        wins: balance.wins || {},
        losses: balance.losses || {},
        totalWagered: balance.totalWagered || 0,
        totalWon: balance.totalWon || 0
    };
}

// ============================================================================
// EXPORT
// ============================================================================

module.exports = {
    // Connection
    connect,
    disconnect,
    isReady,
    assertConnected,
    getStatus,
    ensureIndexes,

    // Users
    getUser,
    upsertUser,
    getUserProfile,

    // Balances
    getBalance: getBalanceSummary,
    setBalance,
    addCash,
    deductCash,

    // Leaderboards (CRITICAL)
    getLeaderboard,
    getGlobalLeaderboard,

    // Transactions
    insertTransaction,
    getTransactionHistory,

    // Shop
    getShop,
    addShopItem,
    removeShopItem,

    // Guilds
    cacheGuild,

    // Stats
    recordWin,
    recordLoss,
    getStats,

    // Mongoose instance (for advanced use only)
    mongoose
};
