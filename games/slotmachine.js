/**
 * Slot Machine Game - Complete rewrite
 * 
 * Features:
 * - Animated spin with message edits
 * - Weighted symbol randomness
 * - Safe async handling with cleanup
 * - No global timeouts or locks
 * - Proper error handling with refunds
 * - Bet Again interaction
 * - Bonus Spin feature
 */

const { EmbedBuilder } = require('discord.js');

// Track active slot games to prevent simultaneous plays
const activeSlots = new Set();

// Store last bet amounts and bonus spin eligibility
const lastBets = new Map();
const bonusSpinAvailable = new Map();

// Track consecutive losses for each user
const consecutiveLosses = new Map();

// Configuration
const CONSECUTIVE_LOSSES_FOR_BONUS = 2; // Free spin after 2 consecutive losses
const INTERACTION_TIMEOUT = 20000; // 20 seconds

// Symbol definitions with weights for probability
const SYMBOLS = {
  '🍒': { weight: 30, name: 'Cherry' },
  '🍋': { weight: 25, name: 'Lemon' },
  '🔔': { weight: 20, name: 'Bell' },
  '⭐': { weight: 15, name: 'Star' },
  '💎': { weight: 10, name: 'Diamond' }
};

// Payout multipliers for 3-of-a-kind wins
const PAYOUTS = {
  '🍒': 1.5,
  '🍋': 2,
  '🔔': 4,
  '⭐': 8,
  '💎': 15
};

/**
 * Get a weighted random symbol
 * @returns {string} Random symbol based on weights
 */
function getWeightedSymbol() {
  const totalWeight = Object.values(SYMBOLS).reduce((sum, s) => sum + s.weight, 0);
  let random = Math.random() * totalWeight;
  
  for (const [symbol, data] of Object.entries(SYMBOLS)) {
    random -= data.weight;
    if (random <= 0) return symbol;
  }
  
  return '🍒'; // Fallback
}

/**
 * Generate 3 random symbols for animation frames
 * @returns {string[]} Array of 3 symbols
 */
function generateRandomFrame() {
  return [getWeightedSymbol(), getWeightedSymbol(), getWeightedSymbol()];
}

/**
 * Generate the final spin result
 * @returns {object} Final result with symbols and outcome
 */
function generateFinalResult() {
  const symbols = [getWeightedSymbol(), getWeightedSymbol(), getWeightedSymbol()];
  
  // Check if all three symbols match (win)
  const isWin = symbols[0] === symbols[1] && symbols[1] === symbols[2];
  
  return {
    symbols,
    isWin,
    symbol: symbols[0] // The winning symbol (or undefined if loss)
  };
}

/**
 * Format slot display in code block
 * @param {string[]} symbols - Array of 3 symbols
 * @returns {string} Formatted display in code block
 */
function formatSlots(symbols) {
  return `\`\`\`\n${symbols[0]} | ${symbols[1]} | ${symbols[2]}\n\`\`\``;
}

/**
 * Play a slot machine game
 * @param {object} params - Game parameters
 * @param {string} params.userId - Discord user ID
 * @param {number} params.betAmount - Amount to bet
 * @param {object} params.message - Discord message object
 * @param {object} params.userData - User data object
 * @param {function} params.saveData - Save function
 * @param {boolean} params.isBonusSpin - If true, this is a free bonus spin
 * @returns {Promise<object>} Game result
 */
async function playSlots({ userId, betAmount, message, userData, saveData, isBonusSpin = false }) {
  // Check if user already has an active slot game
  if (activeSlots.has(userId)) {
    throw new Error('You already have a slot machine game in progress!');
  }
  
  try {
    // Add to active slots
    activeSlots.add(userId);
    
    // Notify user if they have a bonus spin available (only if not already doing bonus spin)
    if (!isBonusSpin && bonusSpinAvailable.has(userId)) {
      const bonusBet = bonusSpinAvailable.get(userId);
      await message.channel.send({
        content: `🎁 **You have a FREE Bonus Spin worth $${bonusBet} available!** React with 🎁 after this spin to use it.`
      });
    }
    
    // Validate bet amount
    if (isNaN(betAmount) || betAmount <= 0) {
      throw new Error('Bet must be a positive number!');
    }
    
    // Check user has sufficient balance (unless bonus spin)
    if (!isBonusSpin) {
      if (!userData[userId] || userData[userId].cash < betAmount) {
        throw new Error('Insufficient balance for this bet!');
      }
      
      // Deduct bet ONCE at the start (not for bonus spins)
      userData[userId].cash -= betAmount;
      saveData();
      
      // Store last bet amount
      lastBets.set(userId, betAmount);
    }
    
    // Generate the final result NOW (not during animation)
    const finalResult = generateFinalResult();
    
    // Create initial message with loading state
    let animationFrames = [
      generateRandomFrame(),
      generateRandomFrame(),
      generateRandomFrame()
    ];
    
    // Send initial message with embed
    const spinningEmbed = new EmbedBuilder()
      .setColor('#FFD700')
      .setTitle(isBonusSpin ? '🎁 BONUS SPIN 🎁' : '🎰 SLOT MACHINE 🎰')
      .setDescription(`**Spinning...**\n${formatSlots(animationFrames[0])}`)
      .addFields(
        { name: 'Bet', value: isBonusSpin ? `$${betAmount} (FREE)` : `$${betAmount}`, inline: true }
      )
      .setTimestamp();
    
    const slotMessage = await message.reply({ embeds: [spinningEmbed] });
    
    // Animate the spin with message edits (1.5-2.5 seconds total)
    const animationDuration = 300; // 300ms per frame = ~900ms for 3 frames
    
    // Edit message with each animation frame
    for (let i = 1; i < animationFrames.length; i++) {
      await new Promise(resolve => setTimeout(resolve, animationDuration));
      const frameEmbed = new EmbedBuilder()
        .setColor('#FFD700')
        .setTitle(isBonusSpin ? '🎁 BONUS SPIN 🎁' : '🎰 SLOT MACHINE 🎰')
        .setDescription(`**Spinning...**\n${formatSlots(animationFrames[i])}`)
        .addFields(
          { name: 'Bet', value: isBonusSpin ? `$${betAmount} (FREE)` : `$${betAmount}`, inline: true }
        )
        .setTimestamp();
      
      await slotMessage.edit({ embeds: [frameEmbed] });
    }
    
    // Wait before showing final result
    await new Promise(resolve => setTimeout(resolve, 300));
    
    // Calculate payout
    let winAmount = 0;
    if (finalResult.isWin) {
      const multiplier = PAYOUTS[finalResult.symbol];
      winAmount = Math.floor(betAmount * multiplier);
      userData[userId].cash += winAmount;
    }
    
    // Save after potential win
    saveData();
    
    // Create final result embed
    const resultEmbed = new EmbedBuilder()
      .setTitle(isBonusSpin ? '🎁 BONUS RESULT 🎁' : '🎰 SLOT RESULT 🎰')
      .setDescription(formatSlots(finalResult.symbols))
      .addFields(
        { name: 'Bet', value: isBonusSpin ? `$${betAmount} (FREE)` : `$${betAmount}`, inline: true },
        { name: 'Balance', value: `$${userData[userId].cash}`, inline: true }
      )
      .setTimestamp();
    
    if (finalResult.isWin) {
      resultEmbed
        .setColor('#00FF00')
        .addFields(
          { name: '✨ Result', value: '**YOU WIN!**', inline: false },
          { name: 'Won', value: `$${winAmount}`, inline: true }
        );
    } else {
      resultEmbed
        .setColor('#FF0000')
        .addFields(
          { name: '💥 Result', value: '**YOU LOST**\nBetter luck next spin!', inline: false }
        );
    }
    
    // Determine bonus spin eligibility ONCE (only on loss and not already a bonus spin)
    let bonusGranted = false;
    let currentLossStreak = 0;
    if (!isBonusSpin) {
      if (finalResult.isWin) {
        // Reset consecutive losses on win
        consecutiveLosses.delete(userId);
      } else {
        // Increment consecutive losses
        currentLossStreak = (consecutiveLosses.get(userId) || 0) + 1;
        consecutiveLosses.set(userId, currentLossStreak);
        
        // Grant bonus spin after 2 consecutive losses
        if (currentLossStreak >= CONSECUTIVE_LOSSES_FOR_BONUS) {
          bonusGranted = true;
          bonusSpinAvailable.set(userId, betAmount);
          // Reset counter after granting bonus
          consecutiveLosses.delete(userId);
        }
      }
    }
    
    // Show final result with reactions instead of buttons
    await slotMessage.edit({ embeds: [resultEmbed], components: [] });
    
    // Check if user has any bonus spin available (either just granted or from before)
    const hasBonusSpin = bonusGranted || bonusSpinAvailable.has(userId);
    
    // Add reaction indicators
    resultEmbed.addFields({
      name: '📋 React to interact:',
      value: '🔁 - Bet Again | ❌ - Close' + (hasBonusSpin ? ' | 🎁 - Bonus Spin' : ''),
      inline: false
    });
    
    await slotMessage.edit({ embeds: [resultEmbed] });
    
    // Add reactions with retry logic for network errors
    try {
      await slotMessage.react('🔁').catch(err => {
        if (err.code !== 'UND_ERR_SOCKET') throw err;
        console.warn('⚠️ Socket error adding 🔁 reaction, skipping...');
      });
      await slotMessage.react('❌').catch(err => {
        if (err.code !== 'UND_ERR_SOCKET') throw err;
        console.warn('⚠️ Socket error adding ❌ reaction, skipping...');
      });
      // Show bonus spin reaction if user has one available (either just granted or from before)
      if (hasBonusSpin) {
        await slotMessage.react('🎁').catch(err => {
          if (err.code !== 'UND_ERR_SOCKET') throw err;
          console.warn('⚠️ Socket error adding 🎁 reaction, skipping...');
        });
      }
    } catch (err) {
      console.error('Error adding reactions:', err);
      // Continue even if reactions fail - game result is already saved
    }
    
    // Set up reaction collector - use emoji.identifier for both custom and unicode emojis
    const validEmojis = ['🔁', '❌', '🎁'];
    let collectorStoppedByUser = false; // Track if user explicitly closed
    const filter = (reaction, user) => {
      if (user.id !== userId) return false;
      const emojiStr = reaction.emoji.toString();
      return validEmojis.includes(emojiStr);
    };
    const collector = slotMessage.createReactionCollector({ 
      filter, 
      time: INTERACTION_TIMEOUT 
    });
    
    collector.on('collect', async (reaction) => {
      const reactionEmoji = reaction.emoji.toString();
      
      try {
        if (reactionEmoji === '🔁') {
          // Stop collector immediately
          collector.stop();
          
          // Remove the user's reaction (handle socket errors gracefully)
          await reaction.users.remove(userId).catch(err => {
            if (err.code === 'UND_ERR_SOCKET' || err.code === 'ECONNRESET') {
              console.warn('⚠️ Socket error removing reaction, continuing...');
            }
          });
          
          // Check if user still has enough balance
          const currentBet = lastBets.get(userId) || betAmount;
          if (!userData[userId] || userData[userId].cash < currentBet) {
            await message.reply({ content: '❌ Insufficient balance for another spin!' });
            return;
          }
          
          // Trigger another spin with error handling
          try {
            await playSlots({ userId, betAmount: currentBet, message, userData, saveData });
          } catch (err) {
            console.error('Error in bet again recursion:', err);
            if (err.code === 'UND_ERR_SOCKET' || err.code === 'ECONNRESET') {
              console.warn('⚠️ Socket error during bet again - game state preserved');
              await message.reply({ content: '⚠️ Network error occurred. Your balance has been preserved.' });
            } else {
              await message.reply({ content: `❌ Error: ${err.message}` });
            }
          }
          
        } else if (reactionEmoji === '🎁') {
          // Stop collector immediately
          collector.stop();
          
          // Remove the user's reaction (handle socket errors gracefully)
          await reaction.users.remove(userId).catch(err => {
            if (err.code === 'UND_ERR_SOCKET' || err.code === 'ECONNRESET') {
              console.warn('⚠️ Socket error removing reaction, continuing...');
            }
          });
          
          // Check if bonus is still available
          if (!bonusSpinAvailable.has(userId)) {
            await message.reply({ content: '❌ Bonus spin already used or expired!' });
            return;
          }
          
          const bonusBet = bonusSpinAvailable.get(userId);
          bonusSpinAvailable.delete(userId);
          
          // Trigger bonus spin (free) with error handling
          try {
            await playSlots({ userId, betAmount: bonusBet, message, userData, saveData, isBonusSpin: true });
          } catch (err) {
            console.error('Error in bonus spin recursion:', err);
            if (err.code === 'UND_ERR_SOCKET' || err.code === 'ECONNRESET') {
              console.warn('⚠️ Socket error during bonus spin - game state preserved');
              await message.reply({ content: '⚠️ Network error occurred. Your bonus spin has been preserved.' });
              // Restore bonus spin availability
              bonusSpinAvailable.set(userId, bonusBet);
            } else {
              await message.reply({ content: `❌ Error: ${err.message}` });
            }
          }
          
        } else if (reactionEmoji === '❌') {
          // Stop the collector and clear reactions
          collectorStoppedByUser = true;
          collector.stop();
          bonusSpinAvailable.delete(userId);
          consecutiveLosses.delete(userId);
          
          // Remove the user's reaction (handle socket errors gracefully)
          await reaction.users.remove(userId).catch(err => {
            if (err.code === 'UND_ERR_SOCKET' || err.code === 'ECONNRESET') {
              console.warn('⚠️ Socket error removing reaction, continuing...');
            }
          });
          
          try {
            await slotMessage.reactions.removeAll();
          } catch (err) {
            // Handle socket errors gracefully
            if (err.code === 'UND_ERR_SOCKET' || err.code === 'ECONNRESET') {
              console.warn('⚠️ Socket error clearing reactions, skipping...');
            } else {
              console.error('Error clearing reactions:', err);
            }
          }
        }
      } catch (err) {
        console.error('Error handling slot reaction:', err);
        // Handle socket errors specifically
        if (err.code === 'UND_ERR_SOCKET' || err.code === 'ECONNRESET') {
          console.warn('⚠️ Network error in slot reaction - game state preserved');
          // Don't re-throw - let the bot continue
          return;
        }
        collector.stop();
        // Re-throw non-socket errors so they propagate appropriately
        throw err;
      }
    });
    
    collector.on('end', async () => {
      // Only delete bonus spin if user explicitly closed with ❌
      // If timeout occurred, keep the bonus spin available for later use
      if (collectorStoppedByUser) {
        bonusSpinAvailable.delete(userId);
      }
    });
    
    // Handle collector errors (e.g., socket errors during collection)
    collector.on('error', (err) => {
      console.error('Reaction collector error:', err);
      if (err.code === 'UND_ERR_SOCKET' || err.code === 'ECONNRESET') {
        console.warn('⚠️ Network error in reaction collector - game state preserved');
      }
      // Cleanup
      bonusSpinAvailable.delete(userId);
    });
    
    return {
      success: true,
      isWin: finalResult.isWin,
      betAmount,
      winAmount,
      finalBalance: userData[userId].cash,
      symbols: finalResult.symbols
    };
    
  } catch (error) {
    // Refund bet on error (if not bonus spin)
    if (!isBonusSpin && userData[userId]) {
      userData[userId].cash += betAmount;
      saveData();
    }
    throw error;
  } finally {
    // Always remove from active slots, even on error
    activeSlots.delete(userId);
  }
}

/**
 * Get information about active slot games
 * @returns {number} Number of active games
 */
function getActiveCount() {
  return activeSlots.size;
}

/**
 * Clear all active slot sessions (admin/emergency use)
 */
function clearAllActive() {
  activeSlots.clear();
  lastBets.clear();
  bonusSpinAvailable.clear();
  consecutiveLosses.clear();
}

module.exports = {
  playSlots,
  getActiveCount,
  clearAllActive,
  SYMBOLS,
  PAYOUTS
};
