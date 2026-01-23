/**
 * Data Access Layer (DAL)
 * Central module for all database operations
 * Ensures consistent data access across bot and web dashboard
 */

const User = require('./UserModel');

/**
 * Get user by Discord ID (creates if doesn't exist)
 * @param {string} userId - Discord user ID
 * @param {object} discordUser - Optional Discord user object for profile update
 * @returns {Promise<object>} User object with { userId, username, cash, bank, total, wins, ... }
 */
async function getUser(userId, discordUser = null) {
  try {
    const user = await User.getOrCreate(userId, discordUser);
    
    return {
      userId: user.userId,
      username: user.username || 'Unknown',
      displayName: user.displayName || 'Unknown',
      avatarUrl: user.avatarUrl,
      cash: user.cash || 0,
      bank: user.bank || 0,
      total: (user.cash || 0) + (user.bank || 0),
      wins: user.wins || {},
      losses: user.losses || {},
      inventory: user.inventory || [],
      lastDaily: user.lastDaily || 0,
      lastActivity: user.lastActivity
    };
  } catch (error) {
    console.error('Error in getUser:', error);
    throw error;
  }
}

/**
 * Get user balance
 * @param {string} userId - Discord user ID
 * @returns {Promise<object>} { cash, bank, total }
 */
async function getBalance(userId) {
  try {
    const user = await User.findOne({ userId });
    if (!user) {
      return { cash: 1000, bank: 0, total: 1000 };
    }
    
    return {
      cash: user.cash || 0,
      bank: user.bank || 0,
      total: (user.cash || 0) + (user.bank || 0)
    };
  } catch (error) {
    console.error('Error in getBalance:', error);
    return { cash: 1000, bank: 0, total: 1000 };
  }
}

/**
 * Update user balance
 * @param {string} userId - Discord user ID
 * @param {number} cash - New cash amount
 * @param {number} bank - New bank amount
 * @param {object} discordUser - Optional Discord user for profile update
 * @returns {Promise<boolean>} Success status
 */
async function updateBalance(userId, cash, bank, discordUser = null) {
  try {
    const user = await User.getOrCreate(userId, discordUser);
    user.cash = cash;
    user.bank = bank;
    user.lastActivity = new Date();
    await user.save();
    return true;
  } catch (error) {
    console.error('Error in updateBalance:', error);
    return false;
  }
}

/**
 * Add money to user (deposit/withdraw/win)
 * @param {string} userId - Discord user ID
 * @param {number} cashDelta - Amount to add to cash (can be negative)
 * @param {number} bankDelta - Amount to add to bank (can be negative)
 * @param {object} discordUser - Optional Discord user for profile update
 * @returns {Promise<object>} Updated balance { cash, bank, total }
 */
async function addMoney(userId, cashDelta = 0, bankDelta = 0, discordUser = null) {
  try {
    const user = await User.getOrCreate(userId, discordUser);
    user.cash = Math.max(0, (user.cash || 0) + cashDelta);
    user.bank = Math.max(0, (user.bank || 0) + bankDelta);
    user.lastActivity = new Date();
    await user.save();
    
    return {
      cash: user.cash,
      bank: user.bank,
      total: user.cash + user.bank
    };
  } catch (error) {
    console.error('Error in addMoney:', error);
    throw error;
  }
}

/**
 * Record game win/loss
 * @param {string} userId - Discord user ID
 * @param {string} gameType - Game type (blackjack, slots, etc)
 * @param {boolean} won - Whether user won
 * @param {number} amount - Money won/lost
 * @param {object} discordUser - Optional Discord user for profile update
 * @returns {Promise<boolean>} Success status
 */
async function recordGame(userId, gameType, won, amount = 0, discordUser = null) {
  try {
    const user = await User.getOrCreate(userId, discordUser);
    
    if (won) {
      user.wins[gameType] = (user.wins[gameType] || 0) + 1;
      user.cash = (user.cash || 0) + amount;
    } else {
      user.losses[gameType] = (user.losses[gameType] || 0) + 1;
      user.cash = Math.max(0, (user.cash || 0) - amount);
    }
    
    user.lastActivity = new Date();
    await user.save();
    return true;
  } catch (error) {
    console.error('Error in recordGame:', error);
    return false;
  }
}

/**
 * Get leaderboard (ALWAYS from MongoDB)
 * @param {string} category - 'money', 'blackjack', 'slotmachine', 'roulette', 'russian'
 * @param {number} limit - Number of entries to return (default 10)
 * @returns {Promise<Array>} Leaderboard entries sorted by rank
 */
async function getLeaderboard(category = 'money', limit = 10) {
  try {
    let users;
    
    if (category === 'money') {
      // Sort by total money (cash + bank)
      users = await User.aggregate([
        {
          $addFields: {
            total: { $add: ['$cash', '$bank'] }
          }
        },
        { $sort: { total: -1 } },
        { $limit: limit },
        {
          $project: {
            userId: 1,
            username: 1,
            displayName: 1,
            avatarUrl: 1,
            cash: 1,
            bank: 1,
            total: 1
          }
        }
      ]);
      
      return users.map((user, index) => ({
        rank: index + 1,
        userId: user.userId,
        username: user.username || 'Unknown',
        displayName: user.displayName || 'Unknown',
        avatarUrl: user.avatarUrl,
        value: user.total || 0
      }));
    } else {
      // Game-specific wins leaderboard
      const sortField = `wins.${category}`;
      users = await User.find({ [sortField]: { $gt: 0 } })
        .sort({ [sortField]: -1 })
        .limit(limit)
        .select('userId username displayName avatarUrl wins')
        .lean();
      
      return users.map((user, index) => ({
        rank: index + 1,
        userId: user.userId,
        username: user.username || 'Unknown',
        displayName: user.displayName || 'Unknown',
        avatarUrl: user.avatarUrl,
        value: user.wins?.[category] || 0
      }));
    }
  } catch (error) {
    console.error('Error in getLeaderboard:', error);
    return [];
  }
}

/**
 * Get user's rank in leaderboard
 * @param {string} userId - Discord user ID
 * @param {string} category - 'money', 'blackjack', etc
 * @returns {Promise<object|null>} { rank, value } or null
 */
async function getUserRank(userId, category = 'money') {
  try {
    const user = await User.findOne({ userId });
    if (!user) return null;
    
    let rank;
    let value;
    
    if (category === 'money') {
      const userTotal = (user.cash || 0) + (user.bank || 0);
      const count = await User.countDocuments({
        $expr: {
          $gt: [{ $add: ['$cash', '$bank'] }, userTotal]
        }
      });
      rank = count + 1;
      value = userTotal;
    } else {
      const userWins = user.wins?.[category] || 0;
      const sortField = `wins.${category}`;
      const count = await User.countDocuments({
        [sortField]: { $gt: userWins }
      });
      rank = count + 1;
      value = userWins;
    }
    
    return { rank, value };
  } catch (error) {
    console.error('Error in getUserRank:', error);
    return null;
  }
}

/**
 * Update user's last daily claim
 * @param {string} userId - Discord user ID
 * @param {number} timestamp - Timestamp of claim
 * @returns {Promise<boolean>} Success status
 */
async function updateLastDaily(userId, timestamp) {
  try {
    await User.updateOne(
      { userId },
      { 
        $set: { 
          lastDaily: timestamp,
          lastActivity: new Date()
        }
      },
      { upsert: true }
    );
    return true;
  } catch (error) {
    console.error('Error in updateLastDaily:', error);
    return false;
  }
}

/**
 * Bulk update user profiles (for syncing Discord data)
 * @param {Array} users - Array of { userId, username, displayName, avatarUrl }
 * @returns {Promise<number>} Number of users updated
 */
async function bulkUpdateProfiles(users) {
  try {
    const bulkOps = users.map(userData => ({
      updateOne: {
        filter: { userId: userData.userId },
        update: {
          $set: {
            username: userData.username,
            displayName: userData.displayName,
            avatarUrl: userData.avatarUrl,
            lastActivity: new Date()
          }
        },
        upsert: true
      }
    }));
    
    const result = await User.bulkWrite(bulkOps);
    return result.modifiedCount + result.upsertedCount;
  } catch (error) {
    console.error('Error in bulkUpdateProfiles:', error);
    return 0;
  }
}

module.exports = {
  getUser,
  getBalance,
  updateBalance,
  addMoney,
  recordGame,
  getLeaderboard,
  getUserRank,
  updateLastDaily,
  bulkUpdateProfiles
};
