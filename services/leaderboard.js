/**
 * Leaderboard Service (MongoDB-ONLY)
 * 
 * ALL leaderboard data comes from MongoDB.
 * NO JSON files. NO in-memory fallbacks. NO file system access.
 * 
 * This module provides:
 * - Guild-specific leaderboards (for bot commands)
 * - Global leaderboards (for website)
 * - Real-time leaderboard updates via live MongoDB queries
 * 
 * GUARANTEE: Never returns "Unknown" for usernames - uses UserResolver
 */

const mongoose = require('mongoose');

// ============================================================================
// MODELS (lazy-loaded)
// ============================================================================

let _Balance = null;
let _UserResolver = null;

function getBalanceModel() {
    if (!_Balance) {
        _Balance = require('../web/models/Balance');
    }
    return _Balance;
}

function getUserResolver() {
    if (!_UserResolver) {
        _UserResolver = require('./UserResolver');
    }
    return _UserResolver;
}

// ============================================================================
// HELPER: Assert MongoDB Connected
// ============================================================================

function assertConnected() {
    if (mongoose.connection.readyState !== 1) {
        throw new Error('MongoDB not connected. Leaderboard requires MongoDB.');
    }
}

// ============================================================================
// LEADERBOARD QUERIES (ALL FROM MONGODB - LIVE DATA)
// ============================================================================

/**
 * Get leaderboard for a guild and category
 * ALWAYS queries MongoDB directly - NO JSON, NO pre-computed cache
 * GUARANTEE: Never returns "Unknown" for usernames
 * 
 * @param {string} guildId 
 * @param {string} category - 'money', 'blackjack', 'slotmachine', etc.
 * @param {string[]} [memberIds] - Optional: filter to these member IDs
 * @param {number} [limit=100]
 * @returns {Promise<Array>}
 */
async function getLeaderboard(guildId, category, memberIds = null, limit = 100) {
    assertConnected();
    
    const Balance = getBalanceModel();
    const userResolver = getUserResolver();

    if (category === 'money') {
        // Money leaderboard uses aggregation for total (cash + bank)
        const matchStage = memberIds && memberIds.length > 0
            ? { discordId: { $in: memberIds } }
            : {};

        const results = await Balance.aggregate([
            { $match: matchStage },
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

        // Enrich with usernames using UserResolver (never returns "Unknown")
        const discordIds = results.map(r => r.discordId);
        const users = await userResolver.resolveUsers(discordIds);

        return results.map((entry, index) => {
            const user = users.get(entry.discordId) || {};
            return {
                discordId: entry.discordId,
                userId: entry.discordId, // Backwards compat
                username: user.username || `User #${entry.discordId.slice(-4)}`,
                displayName: user.displayName || user.username || `User #${entry.discordId.slice(-4)}`,
                avatar: user.avatar || null,
                avatarUrl: user.avatarUrl || userResolver.getDefaultAvatarUrl(entry.discordId),
                value: entry.total,
                cash: entry.cash,
                bank: entry.bank,
                rank: index + 1
            };
        });
    }

    // Game wins leaderboard
    const sortField = `wins.${category}`;
    const query = { [sortField]: { $gt: 0 } };
    if (memberIds && memberIds.length > 0) {
        query.discordId = { $in: memberIds };
    }

    const results = await Balance.find(query)
        .sort({ [sortField]: -1 })
        .limit(limit)
        .lean();

    // Enrich with usernames using UserResolver
    const discordIds = results.map(r => r.discordId);
    const users = await userResolver.resolveUsers(discordIds);

    return results.map((entry, index) => {
        const value = entry.wins?.[category] || 0;
        const user = users.get(entry.discordId) || {};
        return {
            discordId: entry.discordId,
            userId: entry.discordId,
            username: user.username || `User #${entry.discordId.slice(-4)}`,
            displayName: user.displayName || user.username || `User #${entry.discordId.slice(-4)}`,
            avatar: user.avatar || null,
            avatarUrl: user.avatarUrl || userResolver.getDefaultAvatarUrl(entry.discordId),
            value,
            rank: index + 1
        };
    });
}

/**
 * Get user's rank in a leaderboard
 * @param {string} guildId 
 * @param {string} discordId 
 * @param {string} category 
 * @param {string[]} [memberIds]
 * @returns {Promise<number|null>}
 */
async function getUserRank(guildId, discordId, category, memberIds = null) {
    const entries = await getLeaderboard(guildId, category, memberIds);
    const entry = entries.find(e => e.discordId === discordId);
    return entry ? entry.rank : null;
}

/**
 * Get global leaderboard (for website)
 * GUARANTEE: Never returns "Unknown" for usernames
 * 
 * @param {string} type - 'total', 'cash', 'bank', game names
 * @param {number} limit 
 * @param {number} skip 
 * @returns {Promise<Array>}
 */
async function getGlobalLeaderboard(type = 'total', limit = 10, skip = 0) {
    assertConnected();
    
    const Balance = getBalanceModel();
    const userResolver = getUserResolver();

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

    // Enrich with usernames using UserResolver (never returns "Unknown")
    const discordIds = results.map(r => r.discordId);
    const users = await userResolver.resolveUsers(discordIds);

    return results.map((entry, index) => {
        const user = users.get(entry.discordId) || {};
        return {
            rank: skip + index + 1,
            discordId: entry.discordId,
            username: user.username || `User #${entry.discordId.slice(-4)}`,
            displayName: user.displayName || user.username || `User #${entry.discordId.slice(-4)}`,
            avatar: user.avatar || null,
            avatarUrl: user.avatarUrl || userResolver.getDefaultAvatarUrl(entry.discordId),
            cash: entry.cash,
            bank: entry.bank,
            total: entry.total || (entry.cash + entry.bank),
            wins: entry.wins
        };
    });
}

// ============================================================================
// UPDATE FUNCTIONS (KEPT FOR BACKWARDS COMPAT - NOW NO-OPS)
// With live MongoDB queries, pre-computed leaderboards aren't needed
// ============================================================================

/**
 * Update money leaderboard - NO-OP (queries are live)
 */
async function updateMoneyLeaderboard(guildId, discordId, totalMoney) {
    // No-op: MongoDB queries are live
}

/**
 * Update game leaderboard - NO-OP (queries are live)
 */
async function updateGameLeaderboard(guildId, discordId, gameType, wins) {
    // No-op: MongoDB queries are live
}

/**
 * Remove user from leaderboards - NO-OP
 */
async function removeUserFromGuild(guildId, discordId) {
    // No-op: Queries filter by memberIds
}

/**
 * Rebuild leaderboard - NO-OP (data is always live)
 */
async function rebuildLeaderboard(guildId, memberIds) {
    console.log(`📊 Leaderboard for guild ${guildId} uses live MongoDB queries (no rebuild needed)`);
}

// ============================================================================
// LEGACY FUNCTIONS (NO-OPS - JSON REMOVED)
// ============================================================================

function loadCache() {
    console.log('📊 Leaderboard service ready (MongoDB-ONLY, live queries)');
}

function saveCache() {
    // No-op: No JSON
}

// ============================================================================
// EXPORTS
// ============================================================================

module.exports = {
    getLeaderboard,
    getGlobalLeaderboard,
    getUserRank,
    updateMoneyLeaderboard,
    updateGameLeaderboard,
    removeUserFromGuild,
    rebuildLeaderboard,
    loadCache,
    saveCache
};
