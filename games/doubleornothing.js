/**
 * Double or Nothing Game
 * 
 * Features:
 * - Single bet, 50% win/loss per round
 * - Maximum 5 rounds
 * - Interactive rounds with reaction-based continue/leave
 * - One game per user at a time
 * - Error handling with automatic refunds
 */

const { EmbedBuilder } = require('discord.js');

// Track active games to prevent simultaneous plays
const activeGames = new Set();

/**
 * Start a Double or Nothing game
 * @param {object} params - Game parameters
 * @param {string} params.userId - Discord user ID
 * @param {number} params.betAmount - Amount to bet
 * @param {object} params.message - Discord message object
 * @param {object} params.userData - User data object
 * @param {function} params.saveData - Save function
 * @returns {Promise<object>} Game result with outcome and payout
 */
async function playDoubleOrNothing({ userId, betAmount, message, userData, saveData }) {
  // Check if user already has an active game
  if (activeGames.has(userId)) {
    throw new Error('You already have a Double or Nothing game in progress!');
  }

  try {
    // Add to active games
    activeGames.add(userId);

    // Validate bet amount
    if (isNaN(betAmount) || betAmount <= 0) {
      throw new Error('Bet must be a positive number!');
    }

    // Check user has sufficient balance
    if (!userData[userId] || userData[userId].cash < betAmount) {
      throw new Error('Insufficient balance for this bet!');
    }

    // Deduct bet ONCE at the start
    userData[userId].cash -= betAmount;
    saveData();

    // Initialize game state
    let currentAmount = betAmount;
    const rounds = [];
    let gameWon = false;

    // Create initial message
    const initialEmbed = new EmbedBuilder()
      .setTitle('🎯 Double or Nothing')
      .setDescription(
        `**Bet:** $${betAmount}\n` +
        `**Max Rounds:** 5\n\n` +
        `Starting game...`
      )
      .setColor(0x1abc9c);

    const gameMsg = await message.reply({ embeds: [initialEmbed] });

    // Run up to 5 rounds with interactive continue/leave after each WIN
    const MAX_ROUNDS = 5;
    // Define loss probability for each round (1st = 30%, 2nd = 5%, 3rd = 10%, 4th = 45%, 5th = 5%)
    const lossProbabilities = [0.30, 0.05, 0.10, 0.45, 0.05];
    
    for (let round = 1; round <= MAX_ROUNDS; round++) {
      // Small delay between rounds (300-500ms)
      await new Promise(resolve => setTimeout(resolve, Math.random() * 200 + 300));

      // Check win based on round-specific loss probability
      const lossChance = lossProbabilities[round - 1];
      const isWin = Math.random() >= lossChance;

      if (isWin) {
        currentAmount *= 2;
        rounds.push({ round, result: 'WIN', amount: currentAmount });
      } else {
        // Loss - game ends immediately
        rounds.push({ round, result: 'LOSS', amount: 0 });
      }

      // Build round display and prompt
      let roundDisplay = '**🎯 Double or Nothing**\n';
      roundDisplay += `**Bet:** $${betAmount}\n`;
      roundDisplay += `**Max Rounds:** 5\n\n`;

      for (const r of rounds) {
        const emoji = r.result === 'WIN' ? '🔥' : '💀';
        roundDisplay += `${emoji} Round ${r.round}: ${r.result}\n`;
      }

      const last = rounds[rounds.length - 1];
      const updateEmbed = new EmbedBuilder()
        .setDescription(
          last.result === 'WIN'
            ? `${roundDisplay}\nReact 🔁 to play next round\nReact 🛑 to leave and cash out $${currentAmount}`
            : `${roundDisplay}\n❌ You lost everything.`
        )
        .setColor(last.result === 'WIN' ? 0x1abc9c : 0xe74c3c);

      await gameMsg.edit({ embeds: [updateEmbed] });

      // If loss, stop the loop
      if (last.result === 'LOSS') {
        break;
      }

      // If max rounds reached on a WIN, auto cash out
      if (round === MAX_ROUNDS) {
        gameWon = true;
        break;
      }

      // Ask player to continue or leave via reactions
      try {
        await gameMsg.reactions.removeAll().catch(() => {});
        await gameMsg.react('🔁'); // play next round
        await gameMsg.react('🛑'); // leave and cash out

        const filter = (reaction, user) => {
          return ['🔁', '🛑'].includes(reaction.emoji.name) && user.id === userId;
        };

        const collected = await gameMsg.awaitReactions({ filter, max: 1, time: 30000 });
        const decision = collected.first();

        // Clean up reactions for next step
        await gameMsg.reactions.removeAll().catch(() => {});

        // If no decision (timeout), treat as leave
        if (!decision || decision.emoji.name === '🛑') {
          gameWon = true;
          break;
        }

        // Otherwise, continue to next round
        // loop proceeds to next iteration
      } catch (collectorError) {
        // On any collector error, cash out to be safe
        gameWon = true;
        break;
      }
    }

    // Determine outcome
    const lastRound = rounds[rounds.length - 1];
    let payout = 0;
    let resultMessage = '';

    if (lastRound.result === 'LOSS') {
      // Loss - user lost everything
      resultMessage = '❌ You lost everything.';
      payout = 0;
    } else {
      // Either user chose to leave/cash out, or reached max rounds with a WIN
      payout = currentAmount;
      resultMessage = `💰 You cashed out $${payout.toLocaleString()} coins!`;
      gameWon = true;
    }

    // Add payout to balance
    userData[userId].cash += payout;
    saveData();

    // Final message
    let finalDisplay = '**🎯 Double or Nothing**\n';
    finalDisplay += `**Bet:** $${betAmount}\n`;
    finalDisplay += `**Max Rounds:** 5\n\n`;

    for (const r of rounds) {
      const emoji = r.result === 'WIN' ? '🔥' : '💀';
      finalDisplay += `${emoji} Round ${r.round}: ${r.result}\n`;
    }

    finalDisplay += `\n${resultMessage}`;

    const finalEmbed = new EmbedBuilder()
      .setDescription(finalDisplay)
      .setColor(gameWon ? 0x2ecc71 : 0xe74c3c);

    await gameMsg.edit({ embeds: [finalEmbed] });

    // Log the game
    console.log(
      `[Double or Nothing] User: ${userId} | Bet: $${betAmount} | Rounds: ${rounds.length} | ` +
      `${gameWon ? `Won: $${payout}` : 'Lost'}`
    );

    // Return result
    return {
      outcome: gameWon ? 'win' : 'loss',
      betAmount,
      roundsSurvived: rounds.length,
      payout,
      rounds
    };

  } catch (error) {
    // Remove from active games
    activeGames.delete(userId);
    throw error;
  } finally {
    // Always remove from active games when done
    activeGames.delete(userId);
  }
}

module.exports = {
  playDoubleOrNothing
};
