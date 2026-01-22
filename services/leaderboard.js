/**
 * Leaderboard Service
 * 
 * MongoDB-backed leaderboard operations.
 * Replaces the JSON file-based leaderboardCache.js
 */

const mongoose = require('mongoose');

// Leaderboard schema - stores pre-computed rankings per guild
const leaderboardSchema = new mongoose.Schema({
    guildId: { type: String, required: true, index: true },
    category: { type: String, required: true, enum: ['money', 'blackjack', 'slotmachine', 'roulette', 'russian', 'dice', 'mines', 'duel'] },
    entries: [{
        discordId: String,
        value: Number,
        rank: Number
    }],
    updatedAt: { type: Date, default: Date.now }
}, { timestamps: true });

// Compound index for efficient lookups
leaderboardSchema.index({ guildId: 1, category: 1 }, { unique: true });

const Leaderboard = mongoose.models.Leaderboard || mongoose.model('Leaderboard', leaderboardSchema);

// Import Balance model for queries
let Balance;
try {
    Balance = require('../web/models/Balance');
} catch (e) {
    // Balance model will be loaded later
}

/**
 * Update a user's position in the money leaderboard
 * @param {string} guildId 
 * @param {string} discordId 
 * @param {number} totalMoney 
 */
async function updateMoneyLeaderboard(guildId, discordId, totalMoney) {
    if (!guildId || !discordId) return;

    try {
        // Get or create leaderboard entry
        let leaderboard = await Leaderboard.findOne({ guildId, category: 'money' });

        if (!leaderboard) {
            leaderboard = new Leaderboard({
                guildId,
                category: 'money',
                entries: []
            });
        }

        // Find existing entry
        const existingIndex = leaderboard.entries.findIndex(e => e.discordId === discordId);

        if (totalMoney <= 0) {
            // Remove user if no money
            if (existingIndex !== -1) {
                leaderboard.entries.splice(existingIndex, 1);
            }
        } else {
            // Update or add
            if (existingIndex !== -1) {
                leaderboard.entries[existingIndex].value = totalMoney;
            } else {
                leaderboard.entries.push({ discordId, value: totalMoney });
            }
        }

        // Re-sort and assign ranks
        leaderboard.entries.sort((a, b) => b.value - a.value);
        leaderboard.entries.forEach((entry, index) => {
            entry.rank = index + 1;
        });

        // Keep only top 100
        leaderboard.entries = leaderboard.entries.slice(0, 100);

        leaderboard.updatedAt = new Date();
        await leaderboard.save();

    } catch (error) {
        console.error('Error updating money leaderboard:', error.message);
    }
}

/**
 * Update a user's game wins leaderboard
 * @param {string} guildId 
 * @param {string} discordId 
 * @param {string} gameType 
 * @param {number} wins 
 */
async function updateGameLeaderboard(guildId, discordId, gameType, wins) {
    if (!guildId || !discordId || !gameType) return;

    try {
        let leaderboard = await Leaderboard.findOne({ guildId, category: gameType });

        if (!leaderboard) {
            leaderboard = new Leaderboard({
                guildId,
                category: gameType,
                entries: []
            });
        }

        const existingIndex = leaderboard.entries.findIndex(e => e.discordId === discordId);

        if (wins <= 0) {
            if (existingIndex !== -1) {
                leaderboard.entries.splice(existingIndex, 1);
            }
        } else {
            if (existingIndex !== -1) {
                leaderboard.entries[existingIndex].value = wins;
            } else {
                leaderboard.entries.push({ discordId, value: wins });
            }
        }

        leaderboard.entries.sort((a, b) => b.value - a.value);
        leaderboard.entries.forEach((entry, index) => {
            entry.rank = index + 1;
        });

        leaderboard.entries = leaderboard.entries.slice(0, 100);
        leaderboard.updatedAt = new Date();
        await leaderboard.save();

    } catch (error) {
        console.error('Error updating game leaderboard:', error.message);
    }
}

/**
 * Get leaderboard for a guild and category
 * @param {string} guildId 
 * @param {string} category 
 * @returns {Promise<Array>}
 */
async function getLeaderboard(guildId, category) {
    if (!guildId || !category) return [];

    try {
        const leaderboard = await Leaderboard.findOne({ guildId, category }).lean();
        return leaderboard?.entries || [];
    } catch (error) {
        console.error('Error getting leaderboard:', error.message);
        return [];
    }
}

/**
 * Get user's rank in a leaderboard
 * @param {string} guildId 
 * @param {string} discordId 
 * @param {string} category 
 * @returns {Promise<number|null>}
 */
async function getUserRank(guildId, discordId, category) {
    const entries = await getLeaderboard(guildId, category);
    const entry = entries.find(e => e.discordId === discordId);
    return entry ? entry.rank : null;
}

/**
 * Remove user from all leaderboards in a guild
 * @param {string} guildId 
 * @param {string} discordId 
 */
async function removeUserFromGuild(guildId, discordId) {
    if (!guildId || !discordId) return;

    try {
        await Leaderboard.updateMany(
            { guildId },
            { $pull: { entries: { discordId } } }
        );
    } catch (error) {
        console.error('Error removing user from leaderboards:', error.message);
    }
}

/**
 * Rebuild leaderboard from balance data
 * @param {string} guildId 
 * @param {Array} memberIds - Array of member IDs in this guild
 */
async function rebuildLeaderboard(guildId, memberIds) {
    if (!Balance) {
        Balance = require('../web/models/Balance');
    }

    try {
        console.log(`🔄 Rebuilding leaderboard for guild ${guildId}...`);

        // Get all balances for members in this guild
        const balances = await Balance.find({
            discordId: { $in: memberIds }
        }).lean();

        // Build money leaderboard
        const moneyEntries = balances
            .map(b => ({
                discordId: b.discordId,
                value: (b.cash || 0) + (b.bank || 0)
            }))
            .filter(e => e.value > 0)
            .sort((a, b) => b.value - a.value)
            .slice(0, 100)
            .map((entry, index) => ({ ...entry, rank: index + 1 }));

        await Leaderboard.findOneAndUpdate(
            { guildId, category: 'money' },
            { $set: { entries: moneyEntries, updatedAt: new Date() } },
            { upsert: true }
        );

        // Build game leaderboards
        const games = ['blackjack', 'slotmachine', 'roulette', 'russian', 'dice', 'mines'];

        for (const game of games) {
            const gameEntries = balances
                .filter(b => b.wins && b.wins[game] > 0)
                .map(b => ({
                    discordId: b.discordId,
                    value: b.wins[game]
                }))
                .sort((a, b) => b.value - a.value)
                .slice(0, 100)
                .map((entry, index) => ({ ...entry, rank: index + 1 }));

            if (gameEntries.length > 0) {
                await Leaderboard.findOneAndUpdate(
                    { guildId, category: game },
                    { $set: { entries: gameEntries, updatedAt: new Date() } },
                    { upsert: true }
                );
            }
        }

        console.log(`✅ Leaderboard rebuilt for guild ${guildId}`);

    } catch (error) {
        console.error('Error rebuilding leaderboard:', error.message);
    }
}

// Backwards compatibility - loadCache does nothing now
function loadCache() {
    console.log('📊 Leaderboard service ready (MongoDB-backed)');
}

// Backwards compatibility - saveCache does nothing now
function saveCache() {
    // No-op - data is already in MongoDB
}

module.exports = {
    Leaderboard,
    updateMoneyLeaderboard,
    updateGameLeaderboard,
    getLeaderboard,
    getUserRank,
    removeUserFromGuild,
    rebuildLeaderboard,
    loadCache,
    saveCache
};
