/**
 * Leaderboard Cache (DEPRECATED - MongoDB-ONLY)
 * 
 * This module is DEPRECATED. All leaderboard data now comes from MongoDB.
 * This file exists only for backwards compatibility.
 * 
 * Use services/leaderboard.js instead.
 */

// Re-export from MongoDB-backed leaderboard service
const leaderboardService = require('../services/leaderboard');

console.log('⚠️ utils/leaderboardCache.js is DEPRECATED - use services/leaderboard instead');

// NO JSON FILES - All functions redirect to MongoDB service
module.exports = {
    loadCache: leaderboardService.loadCache,
    saveCache: leaderboardService.saveCache,
    updateMoneyLeaderboard: leaderboardService.updateMoneyLeaderboard,
    updateGameLeaderboard: leaderboardService.updateGameLeaderboard,
    getLeaderboard: leaderboardService.getLeaderboard,
    removeUserFromGuild: leaderboardService.removeUserFromGuild,
    rebuildCache: leaderboardService.rebuildLeaderboard,
    getUserRank: leaderboardService.getUserRank
};
