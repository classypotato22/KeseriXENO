const fs = require('fs');
const path = require('path');

/**
 * Leaderboard Cache Manager
 * 
 * Maintains real-time cached leaderboards per guild (server)
 * Updates automatically when user balances change
 * Provides instant leaderboard reads without scanning all user data
 */

const CACHE_FILE_PATH = path.join(__dirname, '..', 'data', 'leaderboardCache.json');

// In-memory cache structure:
// {
//   "guildId": {
//     "money": [
//       { userId: "123", value: 50000, rank: 1 },
//       { userId: "456", value: 30000, rank: 2 },
//       ...
//     ],
//     "blackjack": [...],
//     "slotmachine": [...],
//     "roulette": [...],
//     "russian": [...]
//   }
// }
let leaderboardCache = {};

/**
 * Load leaderboard cache from file
 */
function loadCache() {
  try {
    if (fs.existsSync(CACHE_FILE_PATH)) {
      const data = fs.readFileSync(CACHE_FILE_PATH, 'utf8');
      leaderboardCache = JSON.parse(data);
      console.log('✅ Leaderboard cache loaded');
    } else {
      console.log('📊 No existing leaderboard cache found, starting fresh');
      leaderboardCache = {};
    }
  } catch (error) {
    console.error('❌ Error loading leaderboard cache:', error);
    leaderboardCache = {};
  }
}

/**
 * Save leaderboard cache to file
 */
function saveCache() {
  try {
    const dataDir = path.dirname(CACHE_FILE_PATH);
    if (!fs.existsSync(dataDir)) {
      fs.mkdirSync(dataDir, { recursive: true });
    }
    fs.writeFileSync(CACHE_FILE_PATH, JSON.stringify(leaderboardCache, null, 2));
  } catch (error) {
    console.error('❌ Error saving leaderboard cache:', error);
  }
}

/**
 * Update a user's position in the money leaderboard for a specific guild
 * 
 * @param {string} guildId - Guild/server ID
 * @param {string} userId - User ID
 * @param {number} totalMoney - User's total money (cash + bank)
 */
function updateMoneyLeaderboard(guildId, userId, totalMoney) {
  if (!guildId || !userId) return;
  
  // Initialize guild cache if it doesn't exist
  if (!leaderboardCache[guildId]) {
    leaderboardCache[guildId] = {};
  }
  
  // Initialize money leaderboard if it doesn't exist
  if (!leaderboardCache[guildId].money) {
    leaderboardCache[guildId].money = [];
  }
  
  const moneyBoard = leaderboardCache[guildId].money;
  
  // Find existing entry
  const existingIndex = moneyBoard.findIndex(entry => entry.userId === userId);
  
  if (totalMoney <= 0) {
    // Remove user if they have no money
    if (existingIndex !== -1) {
      moneyBoard.splice(existingIndex, 1);
    }
  } else {
    // Update or add user
    if (existingIndex !== -1) {
      moneyBoard[existingIndex].value = totalMoney;
    } else {
      moneyBoard.push({ userId, value: totalMoney });
    }
  }
  
  // Re-sort leaderboard by value (descending)
  moneyBoard.sort((a, b) => b.value - a.value);
  
  // Update ranks
  moneyBoard.forEach((entry, index) => {
    entry.rank = index + 1;
  });
  
  // Save to file
  saveCache();
}

/**
 * Update a user's position in a game wins leaderboard for a specific guild
 * 
 * @param {string} guildId - Guild/server ID
 * @param {string} userId - User ID
 * @param {string} gameType - Game type: 'blackjack', 'slotmachine', 'roulette', 'russian'
 * @param {number} wins - Total wins for this game
 */
function updateGameLeaderboard(guildId, userId, gameType, wins) {
  if (!guildId || !userId || !gameType) return;
  
  // Initialize guild cache if it doesn't exist
  if (!leaderboardCache[guildId]) {
    leaderboardCache[guildId] = {};
  }
  
  // Initialize game leaderboard if it doesn't exist
  if (!leaderboardCache[guildId][gameType]) {
    leaderboardCache[guildId][gameType] = [];
  }
  
  const gameBoard = leaderboardCache[guildId][gameType];
  
  // Find existing entry
  const existingIndex = gameBoard.findIndex(entry => entry.userId === userId);
  
  if (wins <= 0) {
    // Remove user if they have no wins
    if (existingIndex !== -1) {
      gameBoard.splice(existingIndex, 1);
    }
  } else {
    // Update or add user
    if (existingIndex !== -1) {
      gameBoard[existingIndex].value = wins;
    } else {
      gameBoard.push({ userId, value: wins });
    }
  }
  
  // Re-sort leaderboard by value (descending)
  gameBoard.sort((a, b) => b.value - a.value);
  
  // Update ranks
  gameBoard.forEach((entry, index) => {
    entry.rank = index + 1;
  });
  
  // Save to file
  saveCache();
}

/**
 * Get leaderboard for a specific guild and category
 * 
 * @param {string} guildId - Guild/server ID
 * @param {string} category - Category: 'money', 'blackjack', 'slotmachine', 'roulette', 'russian'
 * @returns {Array} Array of leaderboard entries
 */
function getLeaderboard(guildId, category) {
  if (!guildId || !category) return [];
  
  if (!leaderboardCache[guildId] || !leaderboardCache[guildId][category]) {
    return [];
  }
  
  return leaderboardCache[guildId][category] || [];
}

/**
 * Remove a user from all leaderboards in a specific guild
 * (Called when a user leaves the server)
 * 
 * @param {string} guildId - Guild/server ID
 * @param {string} userId - User ID
 */
function removeUserFromGuild(guildId, userId) {
  if (!guildId || !userId) return;
  
  if (!leaderboardCache[guildId]) return;
  
  const categories = ['money', 'blackjack', 'slotmachine', 'roulette', 'russian'];
  
  let updated = false;
  for (const category of categories) {
    if (leaderboardCache[guildId][category]) {
      const board = leaderboardCache[guildId][category];
      const index = board.findIndex(entry => entry.userId === userId);
      
      if (index !== -1) {
        board.splice(index, 1);
        
        // Update ranks
        board.forEach((entry, idx) => {
          entry.rank = idx + 1;
        });
        
        updated = true;
      }
    }
  }
  
  if (updated) {
    saveCache();
  }
}

/**
 * Rebuild leaderboard cache from scratch using current userData
 * Used for initialization or recovery from corrupted cache
 * 
 * @param {Object} userData - Complete userData object
 * @param {Object} client - Discord client to fetch guild members
 */
async function rebuildCache(userData, client) {
  console.log('🔄 Rebuilding leaderboard cache...');

  try {
    const newCache = {};

    // Get all guilds the bot is in (no member fetches!)
    const guilds = client.guilds.cache;

    for (const [guildId, guild] of guilds) {
      console.log(`  Processing guild: ${guild.name} (${guildId})`);

      newCache[guildId] = {
        money: [],
        blackjack: [],
        slotmachine: [],
        roulette: [],
        russian: []
      };

      // Process every stored user without checking guild membership
      for (const [userId, data] of Object.entries(userData)) {
        // Money leaderboard
        const cash = data.cash || 0;
        const bank = data.bank || 0;
        const oldBalance = data.balance || 0; // Backwards compatibility
        const totalMoney = cash + bank + oldBalance;

        if (totalMoney > 0) {
          newCache[guildId].money.push({ userId, value: totalMoney });
        }

        // Game leaderboards
        if (data.wins) {
          const gameMapping = {
            blackjack: 'blackjack',
            slotmachine: 'slotmachine',
            roulette: 'roulette',
            russian: 'russian'
          };

          for (const [gameKey, cacheKey] of Object.entries(gameMapping)) {
            const wins = data.wins[gameKey] || 0;
            if (wins > 0) {
              newCache[guildId][cacheKey].push({ userId, value: wins });
            }
          }
        }
      }

      // Sort all leaderboards and assign ranks
      const categories = ['money', 'blackjack', 'slotmachine', 'roulette', 'russian'];
      for (const category of categories) {
        newCache[guildId][category].sort((a, b) => b.value - a.value);
        newCache[guildId][category].forEach((entry, index) => {
          entry.rank = index + 1;
        });
      }

      console.log(`  ✅ Processed ${Object.keys(userData).length} stored users`);
    }

    leaderboardCache = newCache;
    saveCache();

    console.log('✅ Leaderboard cache rebuild complete');
  } catch (error) {
    console.error('❌ Error rebuilding leaderboard cache:', error);
  }
}

/**
 * Get user's rank in a specific leaderboard
 * 
 * @param {string} guildId - Guild/server ID
 * @param {string} userId - User ID
 * @param {string} category - Category: 'money', 'blackjack', 'slotmachine', 'roulette', 'russian'
 * @returns {number|null} User's rank or null if not found
 */
function getUserRank(guildId, userId, category) {
  const board = getLeaderboard(guildId, category);
  const entry = board.find(e => e.userId === userId);
  return entry ? entry.rank : null;
}

module.exports = {
  loadCache,
  saveCache,
  updateMoneyLeaderboard,
  updateGameLeaderboard,
  getLeaderboard,
  removeUserFromGuild,
  rebuildCache,
  getUserRank
};
