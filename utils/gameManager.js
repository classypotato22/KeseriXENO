/**
 * Global Game Manager
 * 
 * Enforces ONE ACTIVE GAME PER USER across all game types.
 * Provides centralized cleanup, timeout handling, and refund mechanisms.
 * 
 * Usage:
 *   const gameManager = require('./utils/gameManager');
 *   
 *   // Before starting a game:
 *   if (!gameManager.canStartGame(userId)) {
 *     return message.reply("❌ You already have an active game!");
 *   }
 *   
 *   // Register the game:
 *   gameManager.registerGame(userId, {
 *     game: 'blackjack',
 *     channelId: message.channel.id,
 *     messageId: gameMsg.id,
 *     betAmount: 100,
 *     cleanup: () => { ... } // Game-specific cleanup
 *   });
 *   
 *   // When game ends:
 *   gameManager.endGame(userId);
 */

// Active games map: userId -> game state
const activeGames = new Map();

// Auto-cleanup timeout (5 minutes max game duration)
const MAX_GAME_DURATION_MS = 5 * 60 * 1000;

// Cleanup check interval (every 30 seconds)
const CLEANUP_INTERVAL_MS = 30 * 1000;

/**
 * Check if user can start a new game
 * @param {string} userId - Discord user ID
 * @returns {boolean} True if user has no active game
 */
function canStartGame(userId) {
  return !activeGames.has(userId);
}

/**
 * Get user's active game info
 * @param {string} userId - Discord user ID
 * @returns {object|null} Active game info or null
 */
function getActiveGame(userId) {
  return activeGames.get(userId) || null;
}

/**
 * Get the game type that's blocking the user
 * @param {string} userId - Discord user ID  
 * @returns {string|null} Game name or null
 */
function getBlockingGame(userId) {
  const game = activeGames.get(userId);
  return game ? game.game : null;
}

/**
 * Register a new active game for user
 * @param {string} userId - Discord user ID
 * @param {object} gameInfo - Game information
 * @param {string} gameInfo.game - Game type name
 * @param {string} gameInfo.channelId - Channel ID
 * @param {string} gameInfo.messageId - Game message ID
 * @param {number} gameInfo.betAmount - Bet amount for refunds
 * @param {function} [gameInfo.cleanup] - Optional cleanup callback
 * @returns {boolean} True if registered successfully
 */
function registerGame(userId, gameInfo) {
  if (activeGames.has(userId)) {
    console.warn(`[GameManager] User ${userId} already has active game: ${activeGames.get(userId).game}`);
    return false;
  }

  activeGames.set(userId, {
    ...gameInfo,
    startedAt: Date.now(),
    userId
  });

  console.log(`[GameManager] Registered ${gameInfo.game} for user ${userId}`);
  return true;
}

/**
 * End a game and clean up
 * @param {string} userId - Discord user ID
 * @param {boolean} [runCleanup=true] - Whether to run the cleanup callback
 * @returns {object|null} The ended game info, or null if no game
 */
function endGame(userId, runCleanup = true) {
  const game = activeGames.get(userId);
  
  if (!game) {
    return null;
  }

  // Run cleanup callback if provided
  if (runCleanup && typeof game.cleanup === 'function') {
    try {
      game.cleanup();
    } catch (err) {
      console.error(`[GameManager] Cleanup error for ${game.game}:`, err.message);
    }
  }

  activeGames.delete(userId);
  console.log(`[GameManager] Ended ${game.game} for user ${userId}`);
  
  return game;
}

/**
 * Force end a game with refund
 * @param {string} userId - Discord user ID
 * @param {object} userData - User data object for refunds
 * @param {function} saveData - Save function
 * @returns {object|null} The ended game info with refund status
 */
function forceEndWithRefund(userId, userData, saveData) {
  const game = endGame(userId, true);
  
  if (!game) {
    return null;
  }

  // Refund bet amount if applicable
  if (game.betAmount && game.betAmount > 0 && userData[userId]) {
    userData[userId].cash = (userData[userId].cash || 0) + game.betAmount;
    saveData();
    console.log(`[GameManager] Refunded $${game.betAmount} to user ${userId}`);
    game.refunded = true;
  }

  return game;
}

/**
 * Get count of active games
 * @returns {number} Number of active games
 */
function getActiveCount() {
  return activeGames.size;
}

/**
 * Get all active games (for admin/debug)
 * @returns {Array} Array of active game info
 */
function getAllActiveGames() {
  return Array.from(activeGames.values());
}

/**
 * Clean up stale games (called periodically)
 * @param {object} userData - User data object for refunds
 * @param {function} saveData - Save function
 */
function cleanupStaleGames(userData, saveData) {
  const now = Date.now();
  const staleGames = [];

  for (const [userId, game] of activeGames) {
    const age = now - game.startedAt;
    
    if (age > MAX_GAME_DURATION_MS) {
      staleGames.push(userId);
    }
  }

  for (const userId of staleGames) {
    console.warn(`[GameManager] Cleaning up stale game for user ${userId}`);
    forceEndWithRefund(userId, userData, saveData);
  }

  return staleGames.length;
}

/**
 * Start periodic cleanup (call once on bot startup)
 * @param {object} userData - User data object
 * @param {function} saveData - Save function
 * @returns {NodeJS.Timeout} Interval ID for cleanup
 */
function startPeriodicCleanup(userData, saveData) {
  return setInterval(() => {
    const cleaned = cleanupStaleGames(userData, saveData);
    if (cleaned > 0) {
      console.log(`[GameManager] Periodic cleanup removed ${cleaned} stale games`);
    }
  }, CLEANUP_INTERVAL_MS);
}

/**
 * Clear all active games (emergency/admin use)
 */
function clearAllGames() {
  const count = activeGames.size;
  activeGames.clear();
  console.log(`[GameManager] Cleared ${count} active games`);
  return count;
}

/**
 * Format error message for blocked user
 * @param {string} userId - Discord user ID
 * @returns {string} Formatted error message
 */
function getBlockedMessage(userId) {
  const game = activeGames.get(userId);
  if (!game) return null;
  
  const gameName = game.game.charAt(0).toUpperCase() + game.game.slice(1);
  return `❌ You already have an active **${gameName}** game! Finish or wait for it to timeout.`;
}

module.exports = {
  canStartGame,
  getActiveGame,
  getBlockingGame,
  registerGame,
  endGame,
  forceEndWithRefund,
  getActiveCount,
  getAllActiveGames,
  cleanupStaleGames,
  startPeriodicCleanup,
  clearAllGames,
  getBlockedMessage,
  MAX_GAME_DURATION_MS
};
