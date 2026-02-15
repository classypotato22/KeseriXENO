const gameManager = require('../../utils/gameManager');

module.exports = {
  name: 'chickenfight',
  description: 'Chicken Fight - Risk vs Greed Game',
  category: 'games',

  async execute(message, args, client, { userData, saveData, updateLeaderboardForUser, economy }) {
    const command = args[0].toLowerCase();
    const userId = message.author.id;

    // Only handle !chickenfight and !cf commands
    if (command !== "!chickenfight" && command !== "!cf") {
      return false;
    }

    // DM Guard - All game commands require a guild context
    if (!message.guild) {
      return message.reply("❌ Game commands can only be used in a server.");
    }

    const guildId = message.guild.id;

    // ============================================
    // PHASE 1: PRE-CHECKS (NO MONEY DEDUCTION YET)
    // ============================================

    // Initialize global games tracker
    if (!global.activeChickenGames) {
      global.activeChickenGames = new Map();
    }

    // Check if user already has an active chicken game
    if (global.activeChickenGames.has(userId)) {
      return message.reply("❌ You already have an active Chicken Fight game! Wait for it to finish.");
    }

    // Check for active game across all game types (cross-game lock)
    if (!gameManager.canStartGame(userId)) {
      const blockedMsg = gameManager.getBlockedMessage(userId);
      return message.reply(blockedMsg || "❌ You already have an active game!");
    }

    // Get bet amount
    const betArg = args[1];
    if (!betArg) {
      return message.reply("❌ Usage: `!chickenfight <bet>` or `!cf <bet>`\nExample: `!cf 100`");
    }

    const bet = parseInt(betArg);
    if (isNaN(bet) || bet <= 0) {
      return message.reply("❌ Please provide a valid bet amount.");
    }

    // Get user balance from MongoDB (guild-scoped)
    const userBalance = await economy.getBalance(guildId, userId);
    const userCash = userBalance.cash;

    // Check if user has enough cash
    if (userCash < bet) {
      return message.reply(`❌ You don't have enough cash! You have $${userCash}.`);
    }

    // ============================================
    // PHASE 2: GAME CREATION (SAFE SECTION)
    // ============================================

    // Create game state (not added to tracker yet)
    const gameState = {
      guildId: guildId,
      userId: userId,
      bet: bet,
      risk: 0,
      multiplier: 1.0,
      messageId: null,
      message: null,
      gameOver: false,
      startTime: Date.now(),
      collector: null
    };

    // Step 1: Send the game embed FIRST
    const initialEmbed = {
      color: 0xFFD700,
      title: '🐔 Chicken Fight Started',
      fields: [
        {
          name: 'Current Balance',
          value: `$${userCash}`,
          inline: true
        },
        {
          name: 'Bet Amount',
          value: `$${bet}`,
          inline: true
        },
        {
          name: 'Risk',
          value: '0%',
          inline: true
        },
        {
          name: 'Multiplier',
          value: '1.00x',
          inline: true
        },
        {
          name: 'Potential Winnings',
          value: `$${bet}`,
          inline: true
        },
        {
          name: 'Controls',
          value: '🐔 to continue\n💰 to cash out',
          inline: false
        }
      ],
      footer: { text: 'React with an emoji to play' }
    };

    let gameMessage;
    try {
      gameMessage = await message.reply({ embeds: [initialEmbed] });
    } catch (err) {
      console.error('❌ Failed to send game message:', err.message);
      return message.reply("❌ Failed to start game. Please try again.").catch(() => { });
    }

    gameState.messageId = gameMessage.id;
    gameState.message = gameMessage;

    // Step 2: Add reactions AFTER message is confirmed sent
    try {
      await gameMessage.react('🐔');
      await gameMessage.react('💰');
    } catch (err) {
      console.error('❌ Failed to add reactions:', err.message);
      try {
        await gameMessage.delete();
      } catch (e) { }
      return message.reply("❌ Failed to add reactions. Game cancelled.").catch(() => { });
    }

    // Step 3: Only AFTER reactions are successfully added:
    // - Deduct the bet amount
    // - Mark the user as having an active game
    await economy.deductCash(guildId, userId, bet, 'chickenfight_bet');
    await updateLeaderboardForUser(guildId, userId);

    global.activeChickenGames.set(userId, gameState);

    // Register with global game manager for cross-game locking
    gameManager.registerGame(userId, {
      game: 'chickenfight',
      channelId: message.channel.id,
      messageId: gameMessage.id,
      betAmount: bet,
      cleanup: () => global.activeChickenGames.delete(userId)
    });

    // ============================================
    // PHASE 3: REACTION SETUP
    // ============================================

    // Set up reaction collector with proper filtering
    const collector = gameMessage.createReactionCollector({
      filter: (reaction, user) => {
        // Ignore bot reactions
        if (user.bot) {
          return false;
        }

        // Only allow valid reactions from the command user
        if (user.id === userId && (reaction.emoji.name === '🐔' || reaction.emoji.name === '💰')) {
          return true;
        }

        // Remove reactions from wrong users
        if (user.id !== userId) {
          reaction.users.remove(user.id).catch(() => { });
          return false;
        }

        // Remove invalid emojis
        if (reaction.emoji.name !== '🐔' && reaction.emoji.name !== '💰') {
          reaction.users.remove(user.id).catch(() => { });
          return false;
        }

        return false;
      },
      time: 60000, // 60 second timeout
      idleTime: 60000 // Auto-end if no activity for 60 seconds
    });

    gameState.collector = collector;

    collector.on('collect', async (reaction, user) => {
      try {
        // Remove user's reaction immediately to prevent re-triggering
        await reaction.users.remove(user.id).catch(() => { });

        if (gameState.gameOver) {
          return;
        }

        if (reaction.emoji.name === '🐔') {
          // Continue button
          await handleContinue(gameState, economy, guildId, userId, bet, gameMessage, client);
        } else if (reaction.emoji.name === '💰') {
          // Cash out button
          await handleCashOut(gameState, economy, guildId, userId, bet, gameMessage, client, updateLeaderboardForUser);
        }
      } catch (error) {
        console.error('❌ Error in collector:', error.message);
        try {
          await reaction.users.remove(user.id).catch(() => { });
        } catch (e) { }
      }
    });

    collector.on('end', async (collected, reason) => {
      try {
        if (!gameState.gameOver) {
          // Auto cash-out on timeout or idle
          await handleCashOut(gameState, economy, guildId, userId, bet, gameMessage, client, updateLeaderboardForUser, true);
        }
      } catch (error) {
        console.error('❌ Error in collector end event:', error.message);
      } finally {
        global.activeChickenGames.delete(userId);
        // Release global game lock
        gameManager.endGame(userId, false);
      }
    });

    return true;
  }
};

// ============================================
// HELPER FUNCTIONS
// ============================================

async function handleContinue(gameState, economy, guildId, userId, bet, gameMessage, client) {
  // Increase risk by random amount (2% to 8%)
  const riskIncrease = Math.floor(Math.random() * 7) + 2;
  gameState.risk += riskIncrease;

  // Cap risk at 100%
  if (gameState.risk > 100) {
    gameState.risk = 100;
  }

  // Update multiplier: 1 + (risk / 40)
  gameState.multiplier = 1 + gameState.risk / 40;

  // Roll for explosion
  const explosionChance = gameState.risk * 0.9;
  const roll = Math.random() * 100;

  if (roll < explosionChance) {
    // EXPLOSION! Player loses
    gameState.gameOver = true;

    // Get current balance from economy service (guild-scoped)
    const balanceData = await economy.getBalance(guildId, userId);
    const currentBalance = balanceData.cash;
    
    const lossEmbed = {
      color: 0xff0000,
      title: '💥 BOOM! The chicken exploded!',
      fields: [
        {
          name: 'Current Balance',
          value: `$${currentBalance}`,
          inline: true
        },
        {
          name: 'Bet Amount',
          value: `$${bet}`,
          inline: true
        },
        {
          name: 'Risk',
          value: `${gameState.risk}%`,
          inline: true
        },
        {
          name: 'Multiplier',
          value: `${gameState.multiplier.toFixed(2)}x`,
          inline: true
        },
        {
          name: 'Result',
          value: `❌ You lost $${bet}!`,
          inline: false
        }
      ]
    };

    try {
      // Check if message still exists
      if (gameMessage && gameMessage.id) {
        await gameMessage.edit({
          embeds: [lossEmbed]
        }).catch(() => { });
        await gameMessage.reactions.removeAll().catch(() => { });
      }
    } catch (err) {
      console.error('Error updating loss message:', err.message);
    }

    gameState.collector.stop();
  } else {
    // Continue - update message
    // Get current balance from economy service (guild-scoped)
    const balanceData = await economy.getBalance(guildId, userId);
    const currentBalance = balanceData.cash;
    
    const potentialWinnings = Math.floor(bet * gameState.multiplier);
    const continueEmbed = {
      color: 0xffd700,
      title: '🐔 Chicken Fight',
      fields: [
        {
          name: 'Current Balance',
          value: `$${currentBalance}`,
          inline: true
        },
        {
          name: 'Bet Amount',
          value: `$${bet}`,
          inline: true
        },
        {
          name: 'Risk',
          value: `${gameState.risk}%`,
          inline: true
        },
        {
          name: 'Multiplier',
          value: `${gameState.multiplier.toFixed(2)}x`,
          inline: true
        },
        {
          name: 'Potential Winnings',
          value: `$${potentialWinnings}`,
          inline: true
        },
        {
          name: 'Controls',
          value: '🐔 to continue\n💰 to cash out',
          inline: false
        }
      ],
      footer: { text: 'React with an emoji to play' }
    };

    try {
      // Check if message still exists
      if (gameMessage && gameMessage.id) {
        await gameMessage.edit({
          embeds: [continueEmbed]
        }).catch(() => { });
      }
    } catch (err) {
      console.error('Error updating continue message:', err.message);
    }
  }
}

async function handleCashOut(gameState, economy, guildId, userId, bet, gameMessage, client, updateLeaderboardForUser, isTimeout = false) {
  gameState.gameOver = true;

  const winnings = Math.floor(bet * gameState.multiplier);
  
  // Add winnings using economy service (guild-scoped)
  await economy.addCash(guildId, userId, winnings, 'chickenfight_win');
  await updateLeaderboardForUser(guildId, userId);

  // Get updated balance
  const updatedBalance = await economy.getBalance(guildId, userId);
  const newBalance = updatedBalance.cash;
  const previousBalance = newBalance - winnings;

  const profit = winnings - bet;
  const profitText = profit > 0 ? `+$${profit}` : `$${profit}`;

  const winEmbed = {
    color: 0x00ff00,
    title: isTimeout ? '⏰ Time\'s up! Auto cash-out' : '💰 Chicken Fight Won!',
    fields: [
      {
        name: 'Winner',
        value: `<@${userId}>`,
        inline: false
      },
      {
        name: 'Risk Taken',
        value: `${gameState.risk}%`,
        inline: true
      },
      {
        name: 'Multiplier',
        value: `${gameState.multiplier.toFixed(2)}x`,
        inline: true
      },
      {
        name: 'Bet Amount',
        value: `$${bet}`,
        inline: true
      },
      {
        name: 'Total Winnings',
        value: `$${winnings} (${profitText})`,
        inline: true
      },
      {
        name: 'Previous Balance',
        value: `$${previousBalance}`,
        inline: true
      },
      {
        name: 'New Balance',
        value: `$${newBalance}`,
        inline: true
      }
    ]
  };

  try {
    // Check if message still exists before editing
    if (gameMessage && gameMessage.id) {
      await gameMessage.edit({
        embeds: [winEmbed]
      }).catch(() => { });
      await gameMessage.reactions.removeAll().catch(() => { });
    }
  } catch (err) {
    // Silently ignore connection errors
    if (!err.message.includes('Unknown Message') && !err.message.includes('other side closed')) {
      console.error('Error updating win message:', err.message);
    }
  }

  if (gameState.collector) {
    gameState.collector.stop();
  }
}
