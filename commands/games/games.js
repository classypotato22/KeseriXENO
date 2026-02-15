const { EmbedBuilder } = require("discord.js");
const gameManager = require("../../utils/gameManager");
const dice = require("../../games/dice");
const luckyspin = require("../../games/luckyspin");
const mines = require("../../games/mines");
const duel = require("../../games/duel");
const poker = require("../../games/poker");

module.exports = {
  name: 'games',
  description: 'Casino game commands',
  category: 'games',

  async execute(message, args, client, { userData, saveData, economy, blackjack, slotmachine, roulette, russian, doubleornothing, cardEmojiMap, updateLeaderboardForUser, updateGameLeaderboardForUser }) {
    // Guard against empty args
    if (!args || args.length === 0) {
      return false;
    }

    // DM Guard - All game commands require a guild context
    if (!message.guild) {
      return message.reply("❌ Game commands can only be used in a server.");
    }

    const guildId = message.guild.id;
    const command = args[0].toLowerCase();
    const userId = message.author.id;

    function cardToEmoji(card) {
      // Handle special cases first
      if (card === "BLANK") {
        return cardEmojiMap["BLANK"] || "🂠";
      }

      // Handle card format like "H5", "SQ", "DK", etc.
      if (typeof card === 'string' && card.length >= 2) {
        // First, try direct lookup with custom emojis
        let customEmoji = cardEmojiMap[card];
        if (customEmoji && customEmoji.startsWith('<:')) {
          // This is a custom emoji, return it (Discord will handle if it doesn't work)
          return customEmoji;
        }

        // If no custom emoji, create a nice text representation
        const suit = card[0];
        const value = card.slice(1);
        const suitSymbols = { 'H': '♥️', 'D': '♦️', 'C': '♣️', 'S': '♠️' };

        // Try Unicode cards first
        const suitMap = { 'H': '♥', 'D': '♦', 'C': '♣', 'S': '♠' };
        const standardCard = value + suitMap[suit];

        if (cardEmojiMap[standardCard]) {
          return cardEmojiMap[standardCard];
        }

        // Final fallback: nice text representation
        return `${value}${suitSymbols[suit]}`;
      }

      // Final fallback
      return card;
    }

    // 🎴 Blackjack game
    if (command === "!blackjack" || command === "!bj") {
      const betAmount = parseInt(args[1]);

      if (isNaN(betAmount) || betAmount <= 0) {
        const errorEmbed = new EmbedBuilder()
          .setTitle("⚠️  Invalid Bet Amount")
          .setDescription(
            "You didn't specify the money to play blackjack!\n\n**Usage:**\n`!blackjack <amount>` or `!bj <amount>`",
          )
          .setColor("Red");
        return message.reply({ embeds: [errorEmbed] });
      }

      // Check for active game across all game types
      if (!gameManager.canStartGame(userId)) {
        const blockedMsg = gameManager.getBlockedMessage(userId);
        return message.reply(blockedMsg || "❌ You already have an active game!");
      }

      // Get balance from MongoDB
      const userBalance = await economy.getBalance(guildId, userId);
      if (userBalance.cash < betAmount) {
        const errorEmbed = new EmbedBuilder()
          .setTitle("💸 Insufficient Cash")
          .setDescription(
            `You don't have enough cash for this bet.\n**Your Cash:** $${userBalance.cash.toLocaleString()}`,
          )
          .setColor("Red");
        return message.reply({ embeds: [errorEmbed] });
      }

      // Deduct bet from cash balance using MongoDB
      await economy.deductCash(guildId, userId, betAmount, 'blackjack_bet');
      // Update cache for consistency
      if (userData[userId]) userData[userId].cash = userBalance.cash - betAmount;

      const result = blackjack.start(userId, betAmount);

      // Register game with global manager
      gameManager.registerGame(userId, {
        game: 'blackjack',
        channelId: message.channel.id,
        betAmount: betAmount,
        cleanup: () => blackjack.forceEndGame(userId)
      });

      const gameEmbed = new EmbedBuilder()
        .setTitle("🃏 Blackjack Game Started")
        .setDescription(
          `**Bet Amount:** $${betAmount}\n\n` +
          `**Your Hand:**\n${result.player.map(cardToEmoji).join(" ")}\nTotal: ${blackjack.getHandTotal(result.player)}\n\n` +
          `**Dealer:**\n${cardToEmoji(result.dealer[0])} ${cardToEmoji("BLANK")}\nTotal: ?\n\n` +
          `\n <:HEADS:1460658618918764655> Hit | <:STAND:1460658632659304529> Stand`,
        );

      const gameMsg = await message.reply({ embeds: [gameEmbed] });

      try {
        await gameMsg.react("1460658618918764655");
        await gameMsg.react("1460658632659304529");
      } catch (error) {
        console.error("Error adding custom reactions, using fallback emojis:", error);
        // Fallback to regular emojis if custom emojis fail
        await gameMsg.react("➕").catch(console.error);
        await gameMsg.react("✋").catch(console.error);
      }

      const filter = (reaction, user) => {
        const isCorrectUser = user.id === userId;
        const isCorrectEmoji = (
          reaction.emoji.id === "1460658618918764655" ||
          reaction.emoji.id === "1460658632659304529" ||
          reaction.emoji.name === "➕" ||
          reaction.emoji.name === "✋"
        );
        return isCorrectUser && isCorrectEmoji;
      };

      const collector = gameMsg.createReactionCollector({
        filter,
        time: 30000,
      });

      let gameEnded = false; // Flag to track if game ended normally

      collector.on("collect", async (reaction) => {
        await reaction.users.remove(userId).catch(() => { });

        let gameResult;
        let shouldContinue = true;

        if (reaction.emoji.id === "1460658618918764655" || reaction.emoji.name === "➕") {
          const hitResult = blackjack.hit(userId);
          if (!hitResult) return;

          if (hitResult.result === "bust") {
            const bustEmbed = new EmbedBuilder()
              .setTitle("💥 Busted!")
              .setDescription(
                `Better luck next time! <@${userId}>\n**Amount Lost:** $${betAmount} 🔴\n**Cash Balance:** $${userData[userId].cash}`,
              )
              .setColor("Red");

            await gameMsg.edit({ embeds: [bustEmbed] });
            await gameMsg.reactions.removeAll().catch(() => { }); // Remove all reactions
            gameEnded = true; // Mark game as ended
            collector.stop();
            saveData();
            return;
          } else {
            const hitEmbed = new EmbedBuilder()
              .setTitle("🃏 Blackjack - Card Drawn")
              .setDescription(
                `**Bet Amount:** $${betAmount}\n\n` +
                `**Your Hand:**\n${hitResult.hand.map(cardToEmoji).join(" ")}\nTotal: ${blackjack.getHandTotal(hitResult.hand)}\n\n` +
                `**Dealer:**\n${cardToEmoji(hitResult.dealer[0])} ${cardToEmoji("BLANK")}\nTotal: ?\n\n` +
                `<:HEADS:1460658618918764655> Hit | <:STAND:1460658632659304529> Stand`,
              );

            await gameMsg.edit({ embeds: [hitEmbed] });
            shouldContinue = false;
          }
        } else if (reaction.emoji.id === "1460658632659304529" || reaction.emoji.name === "✋") {
          gameResult = blackjack.stand(userId);
          shouldContinue = true;
        }

        if (gameResult && shouldContinue) {
          const dealerHand = `[${gameResult.dealer.map(cardToEmoji).join(" ")}] (Total: ${blackjack.getHandTotal(gameResult.dealer)})`;

          if (gameResult.result === "win") {
            const winAmount = betAmount * 2;
            // Add winnings using MongoDB
            await economy.addCash(guildId, userId, winAmount, 'blackjack_win');
            const updatedBalance = await economy.getBalance(guildId, userId);
            if (userData[userId]) userData[userId].cash = updatedBalance.cash;

            // Track wins
            if (userData[userId]) {
              if (!userData[userId].wins) userData[userId].wins = {};
              userData[userId].wins.blackjack = (userData[userId].wins.blackjack || 0) + 1;
            }

            // Update leaderboard cache
            await updateLeaderboardForUser(guildId, userId);
            await updateGameLeaderboardForUser(guildId, userId, 'blackjack');

            const winEmbed = new EmbedBuilder()
              .setTitle("🎉 You Won!")
              .setDescription(
                `Yaay! <@${userId}> won!\n**Amount Won:** $${winAmount.toLocaleString()} 🟢\n**Cash Balance:** $${updatedBalance.cash.toLocaleString()}\n\n**Dealer's Hand:** ${dealerHand}`,
              )
              .setColor("Green");

            await gameMsg.edit({ embeds: [winEmbed] });
            await gameMsg.reactions.removeAll().catch(() => { }); // Remove all reactions
            saveData();
          } else if (gameResult.result === "lose") {
            const currentBalance = await economy.getBalance(guildId, userId);
            const loseEmbed = new EmbedBuilder()
              .setTitle("😞 You Lost!")
              .setDescription(
                `Better luck next time! <@${userId}>\n**Amount Lost:** $${betAmount.toLocaleString()} 🔴\n**Cash Balance:** $${currentBalance.cash.toLocaleString()}\n\n**Dealer's Hand:** ${dealerHand}`,
              )
              .setColor("Red");

            await gameMsg.edit({ embeds: [loseEmbed] });
            await gameMsg.reactions.removeAll().catch(() => { }); // Remove all reactions

            // Update leaderboard cache
            await updateLeaderboardForUser(guildId, userId);

            saveData();
          } else if (gameResult.result === "tie") {
            // Refund bet using MongoDB
            await economy.addCash(guildId, userId, betAmount, 'blackjack_tie');
            const updatedBalance = await economy.getBalance(guildId, userId);
            if (userData[userId]) userData[userId].cash = updatedBalance.cash;

            // Update leaderboard cache
            await updateLeaderboardForUser(guildId, userId);

            const tieEmbed = new EmbedBuilder()
              .setTitle("🤝 It's a Tie!")
              .setDescription(
                `It's a tie! <@${userId}>\n**Bet Returned:** $${betAmount.toLocaleString()}\n**Cash Balance:** $${updatedBalance.cash.toLocaleString()}\n\n**Dealer's Hand:** ${dealerHand}`,
              )
              .setColor("Yellow");

            await gameMsg.edit({ embeds: [tieEmbed] });
            await gameMsg.reactions.removeAll().catch(() => { }); // Remove all reactions
            saveData();
          }

          gameEnded = true; // Mark game as ended
          collector.stop();
        }
      });

      collector.on("end", async (collected) => {
        // Always clean up game manager lock
        gameManager.endGame(userId, false);

        // Only show timeout message if game didn't end normally
        if (!gameEnded && collected.size === 0) {
          await economy.addCash(guildId, userId, betAmount, 'blackjack_timeout');
          if (userData[userId]) userData[userId].cash += betAmount;
          gameMsg.edit({ content: "⌛ Blackjack game timed out! Bet refunded.", embeds: [] })
            .then(() => gameMsg.reactions.removeAll().catch(() => { }))
            .catch(() => { });
        }
      });

      return true;
    }

    // 🎰 Slot Machine game - NEW IMPLEMENTATION
    if (command === "!slotmachine" || command === "!sm") {
      const betAmount = parseInt(args[1]);

      if (isNaN(betAmount) || betAmount <= 0) {
        const errorEmbed = new EmbedBuilder()
          .setTitle("⚠️ Invalid Bet Amount")
          .setDescription(
            "You didn't specify the money to play slot machine!\n\n**Usage:**\n`!slotmachine <amount>` or `!sm <amount>`",
          )
          .setColor("Red");
        return message.reply({ embeds: [errorEmbed] });
      }

      // Check for active game across all game types
      if (!gameManager.canStartGame(userId)) {
        const blockedMsg = gameManager.getBlockedMessage(userId);
        return message.reply(blockedMsg || "❌ You already have an active game!");
      }

      // Get balance from MongoDB
      const userBalanceSM = await economy.getBalance(guildId, userId);
      if (userBalanceSM.cash < betAmount) {
        const errorEmbed = new EmbedBuilder()
          .setTitle("💸 Insufficient Cash")
          .setDescription(
            `You don't have enough cash for this bet.\n**Your Cash:** $${userBalanceSM.cash.toLocaleString()}`,
          )
          .setColor("Red");
        return message.reply({ embeds: [errorEmbed] });
      }

      try {
        const result = await slotmachine.playSlots({
          userId,
          betAmount,
          message,
          userData,
          saveData
        });

        if (result.success) {
          // Track wins
          if (result.isWin) {
            if (!userData[userId].wins) userData[userId].wins = {};
            userData[userId].wins.slotmachine = (userData[userId].wins.slotmachine || 0) + 1;

            // Update leaderboard cache
            await updateLeaderboardForUser(guildId, userId);
            await updateGameLeaderboardForUser(guildId, userId, 'slotmachine');
          } else {
            // Update leaderboard cache for loss
            await updateLeaderboardForUser(guildId, userId);
          }
        }

        return true;
      } catch (error) {
        const errorEmbed = new EmbedBuilder()
          .setTitle("⚠️ Slot Machine Error")
          .setDescription(error.message || "An error occurred while playing slots.")
          .setColor("Red");
        return message.reply({ embeds: [errorEmbed] });
      }
    }

    // 🎯 Roulette Classic Game
    if (command === "!roulette") {
      const betAmount = parseInt(args[1]);
      const betType = args[2];

      // Validate input
      if (isNaN(betAmount) || betAmount <= 0 || !betType) {
        const errorEmbed = new EmbedBuilder()
          .setTitle("⚠️ Invalid Input")
          .setDescription(
            "**Usage:** `!roulette <amount> <bet>`\n\n" +
            "**Examples:**\n" +
            "`!roulette 500 red`\n" +
            "`!roulette 1000 17`\n" +
            "`!roulette 300 odd`\n" +
            "`!roulette 200 1-12`\n\n" +
            "**Valid Bets:**\n" +
            "• Numbers: 0–36\n" +
            "• Colors: red, black\n" +
            "• Parity: odd, even\n" +
            "• Ranges: 1-18, 19-36\n" +
            "• Dozens: 1-12, 13-24, 25-36\n" +
            "• Columns: 1st, 2nd, 3rd"
          )
          .setColor("Red");
        return message.reply({ embeds: [errorEmbed] });
      }

      // Validate bet type
      if (!roulette.isValidBet(betType)) {
        const errorEmbed = new EmbedBuilder()
          .setTitle("⚠️ Invalid Bet Type")
          .setDescription(
            `**"${betType}"** is not a valid bet type.\n\n**Valid Bets:**\n` +
            "• **Numbers:** 0–36\n" +
            "• **Colors:** red, black\n" +
            "• **Parity:** odd, even\n" +
            "• **Ranges:** 1-18, 19-36\n" +
            "• **Dozens:** 1-12, 13-24, 25-36\n" +
            "• **Columns:** 1st, 2nd, 3rd"
          )
          .setColor("Red");
        return message.reply({ embeds: [errorEmbed] });
      }

      // Get balance from MongoDB
      const userBalanceRL = await economy.getBalance(guildId, userId);
      if (userBalanceRL.cash < betAmount) {
        const errorEmbed = new EmbedBuilder()
          .setTitle("💸 Insufficient Cash")
          .setDescription(
            `You don't have enough cash for this bet.\n**Your Cash:** $${userBalanceRL.cash.toLocaleString()}`
          )
          .setColor("Red");
        return message.reply({ embeds: [errorEmbed] });
      }

      // Deduct bet using MongoDB
      await economy.deductCash(guildId, userId, betAmount, 'roulette_bet');
      // Update cache for consistency
      if (userData[userId]) userData[userId].cash = userBalanceRL.cash - betAmount;

      // Update leaderboard cache for bet deduction
      await updateLeaderboardForUser(guildId, userId);

      const gameState = roulette.getActiveGame();
      let isFirstBet = false;
      let gameMsg = null;

      // CRITICAL: First bet always starts the round
      if (!gameState) {
        isFirstBet = true;

        // Create initial embed message
        const rouletteEmbed = new EmbedBuilder()
          .setTitle("🎰 Roulette Classic")
          .setDescription(
            `⏱️ **Time left:** 30s\n\n` +
            `**Current Bets:**\n` +
            `<@${userId}> → $${betAmount.toLocaleString()} on ${roulette.formatBetDisplay(betType)}`
          )
          .setColor(0xFFD700)
          .setFooter({ text: "Place your bets! The wheel spins in 30 seconds." });

        gameMsg = await message.reply({ embeds: [rouletteEmbed] });

        // Start the round with message ID BEFORE placing bet
        roulette.startRound(message.channel.id, gameMsg.id);
        roulette.startTimer();

        // Now place bet (after round is started)
        const betResult = roulette.placeBet(userId, betType, betAmount);
        if (!betResult.success) {
          await economy.addCash(guildId, userId, betAmount, 'roulette_refund');
          if (userData[userId]) userData[userId].cash += betAmount;
          return;
        }

        // Schedule the spin (only once)
        setTimeout(async () => {
          const game = roulette.getActiveGame();
          if (!game) return;

          const spinResult = roulette.spin();
          if (!spinResult.success) return;

          const { number, color, resultDisplay, results } = spinResult.data;

          try {
            const editMsg = await message.channel.messages.fetch(gameMsg.id);
            
            // Determine result color for embed
            let embedColor = 0x00FF00; // Green for green number
            if (color === 'red') embedColor = 0xFF0000;
            else if (color === 'black') embedColor = 0x000000;
            
            if (!results || results.size === 0) {
              const noWinnersEmbed = new EmbedBuilder()
                .setTitle("🎰 Roulette Classic — RESULT")
                .setDescription(
                  `\n**Result:** ${resultDisplay}\n\n` +
                  `💫 No winners this round!`
                )
                .setColor(embedColor)
                .setTimestamp();
              await editMsg.edit({ embeds: [noWinnersEmbed] });
            } else {
              let winnersText = '';
              let totalPayout = 0;
              for (const [playerId, playerData] of results) {
                if (playerData.netProfit > 0) {
                  await economy.addCash(guildId, playerId, playerData.totalWin, 'roulette_win');
                  if (userData[playerId]) {
                    userData[playerId].cash += playerData.totalWin;
                    if (!userData[playerId].wins) userData[playerId].wins = {};
                    userData[playerId].wins.roulette = (userData[playerId].wins.roulette || 0) + 1;
                  }

                  // Update leaderboard cache for winner
                  await updateLeaderboardForUser(guildId, playerId);
                  await updateGameLeaderboardForUser(guildId, playerId, 'roulette');

                  winnersText += `<@${playerId}> → +$${playerData.netProfit.toLocaleString()}\n`;
                  totalPayout += playerData.netProfit;
                }
              }

              if (winnersText) {
                const winnersEmbed = new EmbedBuilder()
                  .setTitle("🎰 Roulette Classic — RESULT")
                  .setDescription(
                    `\n**Result:** ${resultDisplay}\n\n` +
                    `🎉 **Winners:**\n${winnersText}`
                  )
                  .setColor(embedColor)
                  .setFooter({ text: `Total payout: $${totalPayout.toLocaleString()}` })
                  .setTimestamp();
                await editMsg.edit({ embeds: [winnersEmbed] });
              } else {
                const noWinnersEmbed = new EmbedBuilder()
                  .setTitle("🎰 Roulette Classic — RESULT")
                  .setDescription(
                    `\n**Result:** ${resultDisplay}\n\n` +
                    `💫 No winners this round!`
                  )
                  .setColor(embedColor)
                  .setTimestamp();
                await editMsg.edit({ embeds: [noWinnersEmbed] });
              }
            }

            saveData();
          } catch (err) {
            console.error('Failed to edit roulette message:', err);
          }
        }, 30000);

        return true;
      }

      // Bet already placed, try adding to existing round
      if (gameState) {
        const elapsedSeconds = Math.floor((Date.now() - gameState.startTime) / 1000);
        if (elapsedSeconds >= 30) {
          // Timer expired, refund using MongoDB
          await economy.addCash(guildId, userId, betAmount, 'roulette_refund');
          if (userData[userId]) userData[userId].cash += betAmount;

          // Update leaderboard cache for refund
          await updateLeaderboardForUser(guildId, userId);

          return;
        }

        // Place bet
        const betResult = roulette.placeBet(userId, betType, betAmount);
        if (!betResult.success) {
          await economy.addCash(guildId, userId, betAmount, 'roulette_refund');
          if (userData[userId]) userData[userId].cash += betAmount;

          // Update leaderboard cache for refund
          await updateLeaderboardForUser(guildId, userId);

          return;
        }

        // Update message with embed
        try {
          const msgId = roulette.getMessageId();
          if (msgId) {
            const editMsg = await message.channel.messages.fetch(msgId);
            const timeLeft = 30 - elapsedSeconds;
            const betsDisplay = roulette.formatBetsDisplay();

            const updatedEmbed = new EmbedBuilder()
              .setTitle("🎰 Roulette Classic")
              .setDescription(
                `⏱️ **Time left:** ${timeLeft}s\n\n` +
                `**Current Bets:**\n${betsDisplay}`
              )
              .setColor(0xFFD700)
              .setFooter({ text: "Place your bets! The wheel spins soon." });

            await editMsg.edit({ embeds: [updatedEmbed] });
          }
        } catch (err) {
          console.error('Failed to update roulette message:', err);
        }
      }

      return true;
    }

    // 🔫 Russian Roulette game
    if (command === "!rr" || command === "!russian") {
      const betAmount = parseInt(args[1]);

      if (isNaN(betAmount) || betAmount <= 0) {
        const errorEmbed = new EmbedBuilder()
          .setTitle("⚠️ Invalid Bet Amount")
          .setDescription(
            "You didn't specify the money to play Russian Roulette!\n\n**Usage:**\n`!rr <amount>` or `!russian <amount>`",
          )
          .setColor("Red");
        return message.reply({ embeds: [errorEmbed] });
      }

      // Get balance from MongoDB
      const userBalanceRR = await economy.getBalance(guildId, userId);
      if (userBalanceRR.cash < betAmount) {
        const errorEmbed = new EmbedBuilder()
          .setTitle("💸 Insufficient Cash")
          .setDescription(
            `You don't have enough cash for this bet.\n**Your Cash:** $${userBalanceRR.cash.toLocaleString()}`,
          )
          .setColor("Red");
        return message.reply({ embeds: [errorEmbed] });
      }

      // Note: Russian Roulette is instant (no state), so no need to register with gameManager
      // But still check if user has another game active
      if (!gameManager.canStartGame(userId)) {
        const blockedMsg = gameManager.getBlockedMessage(userId);
        return message.reply(blockedMsg || "❌ You already have an active game!");
      }

      // Deduct bet using MongoDB
      await economy.deductCash(guildId, userId, betAmount, 'russian_bet');
      if (userData[userId]) userData[userId].cash = userBalanceRR.cash - betAmount;

      // Update leaderboard cache for bet deduction
      await updateLeaderboardForUser(guildId, userId);

      const result = russian.play(betAmount);

      let resultColor = "Red";
      let resultTitle = "💀 BANG!";
      let resultMessage = `**Amount Lost:** $${betAmount.toLocaleString()} 🔴`;
      let finalBalance = userBalanceRR.cash - betAmount;

      if (result.won) {
        // Add winnings using MongoDB
        await economy.addCash(guildId, userId, result.winnings, 'russian_win');
        finalBalance = userBalanceRR.cash - betAmount + result.winnings;
        if (userData[userId]) userData[userId].cash = finalBalance;
        
        resultColor = "Green";
        resultTitle = "🍀 You Survived!";
        resultMessage = `**Amount Won:** $${result.winnings.toLocaleString()} 🟢`;

        // Track wins
        if (userData[userId]) {
          if (!userData[userId].wins) userData[userId].wins = {};
          userData[userId].wins.russian = (userData[userId].wins.russian || 0) + 1;
        }

        // Update leaderboard cache
        await updateLeaderboardForUser(guildId, userId);
        await updateGameLeaderboardForUser(guildId, userId, 'russian');
      }

      const russianEmbed = new EmbedBuilder()
        .setTitle("🔫 Russian Roulette")
        .setDescription(
          `${result.message}\n\n` +
          `${resultTitle}\n${resultMessage}\n**Cash Balance:** $${finalBalance.toLocaleString()}`,
        )
        .setColor(resultColor);

      saveData();
      return message.reply({ embeds: [russianEmbed] });
    }

    // 🏆 Leaderboard command (MongoDB-ONLY)
    if (command === "!leaderboard" || command === "!lb") {
      const sub = args[1]?.toLowerCase() || "money";

      const categoryMap = {
        money: "money",
        bj: "blackjack",
        s: "slotmachine",
        r: "roulette",
        rr: "russian",
      };

      const category = categoryMap[sub] || null;

      if (!category) {
        return message.reply(
          "❌ Invalid leaderboard type. Use:\n`!lb`, `!lb bj`, `!lb s`, `!lb r`, or `!lb rr`",
        );
      }

      try {
        // Fetch guild members for filtering
        let guildMembers;
        try {
          guildMembers = await message.guild.members.fetch({ time: 30000 });
        } catch (fetchError) {
          console.error("Error fetching guild members:", fetchError);
          return message.reply("❌ Failed to fetch guild members. Please try again later.");
        }

        if (!guildMembers || guildMembers.size === 0) {
          return message.reply("❌ No guild members found.");
        }

        const memberIds = Array.from(guildMembers.keys());

        // Query MongoDB directly via leaderboard service
        const leaderboard = await leaderboardCache.getLeaderboard(
          message.guild.id,
          category,
          memberIds,
          100
        );

        // Check if leaderboard is empty
        if (!leaderboard || leaderboard.length === 0) {
          const noDataEmbed = new EmbedBuilder()
            .setTitle("📊 Leaderboard")
            .setColor("Gray")
            .setDescription("❌ No data available for this leaderboard yet.");
          return message.reply({ embeds: [noDataEmbed] });
        }

        // Pagination settings
        const usersPerPage = 10;
        const totalPages = Math.ceil(leaderboard.length / usersPerPage);
        let currentPage = 1;

        const titleMap = {
          money: "💰 Top Richest Players",
          blackjack: "🃏 Blackjack Wins",
          slotmachine: "🎰 Slot Machine Wins",
          roulette: "🎡 Roulette Wins",
          russian: "🔫 Russian Roulette Wins",
        };

        function generateLeaderboardEmbed(page) {
          const startIndex = (page - 1) * usersPerPage;
          const endIndex = startIndex + usersPerPage;
          const pageUsers = leaderboard.slice(startIndex, endIndex);

          let description = "";

          for (let i = 0; i < pageUsers.length; i++) {
            const entry = pageUsers[i];
            const globalRank = startIndex + i + 1;
            const rankEmoji =
              globalRank === 1
                ? "👑"
                : globalRank === 2
                  ? "🥈"
                  : globalRank === 3
                    ? "🥉"
                    : `${globalRank}.`;
            const label =
              category === "money"
                ? `$${entry.value.toLocaleString()}`
                : `${entry.value} win${entry.value !== 1 ? 's' : ''}`;

            // Use Discord mention with fallback to username from MongoDB
            const member = guildMembers.get(entry.discordId);
            const displayName = member ? `<@${entry.discordId}>` : `**${entry.username || 'Unknown'}**`;
            
            description += `${rankEmoji} ${displayName} — **${label}**\n`;
          }

          const embed = new EmbedBuilder()
            .setTitle(`🏆 ${titleMap[category]}`)
            .setColor("Gold")
            .setDescription(description || "No players on this page.")
            .setFooter({
              text: `Page ${page}/${totalPages} • Total Players: ${leaderboard.length}`,
            });

          return embed;
        }

        // Send initial leaderboard - no await needed for sync function
        const initialEmbed = generateLeaderboardEmbed(currentPage);
        let leaderboardMsg;
        try {
          leaderboardMsg = await message.channel.send({
            embeds: [initialEmbed],
          });
        } catch (sendError) {
          console.error("Error sending leaderboard message:", sendError);
          return message.reply("❌ Failed to send leaderboard. Please try again.");
        }

        // Only add reactions if there are multiple pages
        if (totalPages > 1) {
          // Add all reactions in parallel for instant response
          Promise.all([
            leaderboardMsg.react("⬅️").catch(() => { }),
            leaderboardMsg.react("➡️").catch(() => { }),
            leaderboardMsg.react("🏠").catch(() => { }),
            leaderboardMsg.react("🔚").catch(() => { }),
          ]).catch(error => {
            console.error("Error adding reactions:", error);
            // Don't fail the command if reactions can't be added
          });

          const filter = (reaction, user) =>
            ["⬅️", "➡️", "🏠", "🔚"].includes(reaction.emoji.name) && !user.bot;

          const collector = leaderboardMsg.createReactionCollector({
            filter,
            time: 300000,
          }); // 5 minutes

          collector.on("collect", async (reaction, user) => {
            // Remove user's reaction asynchronously without blocking
            reaction.users.remove(user.id).catch(() => { });

            let newPage = currentPage;

            switch (reaction.emoji.name) {
              case "⬅️":
                newPage = currentPage > 1 ? currentPage - 1 : totalPages;
                break;
              case "➡️":
                newPage = currentPage < totalPages ? currentPage + 1 : 1;
                break;
              case "🏠":
                newPage = 1;
                break;
              case "🔚":
                newPage = totalPages;
                break;
            }

            if (newPage !== currentPage) {
              currentPage = newPage;
              const newEmbed = generateLeaderboardEmbed(currentPage);
              leaderboardMsg.edit({ embeds: [newEmbed] }).catch(error => {
                console.error("Error editing leaderboard:", error);
              });
            }
          });

          collector.on("end", () => {
            leaderboardMsg.reactions.removeAll().catch(() => { });
          });
        }

        return;
      } catch (error) {
        console.error("Leaderboard command error:", error);
        return message.reply("❌ An error occurred while fetching the leaderboard.");
      }
    }

    // 🎯 Double or Nothing game
    if (command === "!double" || command === "!dn") {
      const betAmount = parseInt(args[1]);

      if (isNaN(betAmount) || betAmount <= 0) {
        const errorEmbed = new EmbedBuilder()
          .setTitle("⚠️ Invalid Bet Amount")
          .setDescription(
            "You didn't specify the money to play Double or Nothing!\n\n**Usage:**\n`!double <amount>` or `!dn <amount>`",
          )
          .setColor("Red");
        return message.reply({ embeds: [errorEmbed] });
      }

      // Get balance from MongoDB
      const userBalanceDN = await economy.getBalance(guildId, userId);
      if (userBalanceDN.cash < betAmount) {
        const errorEmbed = new EmbedBuilder()
          .setTitle("💸 Insufficient Cash")
          .setDescription(
            `You don't have enough cash for this bet.\n**Your Cash:** $${userBalanceDN.cash.toLocaleString()}`,
          )
          .setColor("Red");
        return message.reply({ embeds: [errorEmbed] });
      }

      // Check for active game across all game types
      if (!gameManager.canStartGame(userId)) {
        const blockedMsg = gameManager.getBlockedMessage(userId);
        return message.reply(blockedMsg || "❌ You already have an active game!");
      }

      try {
        const result = await doubleornothing.playDoubleOrNothing({
          userId,
          betAmount,
          message,
          userData,
          saveData,
          economy
        });

        // Update leaderboard if user won
        if (result.outcome === 'win') {
          // Track wins
          if (userData[userId]) {
            if (!userData[userId].wins) userData[userId].wins = {};
            userData[userId].wins.doubleornothing = (userData[userId].wins.doubleornothing || 0) + 1;
          }

          // Update leaderboard cache
          await updateLeaderboardForUser(guildId, userId);
          await updateGameLeaderboardForUser(guildId, userId, 'doubleornothing');
        }

        saveData();
        return true;
      } catch (error) {
        console.error("Double or Nothing error:", error);

        // Refund the bet if game encounters an error using MongoDB
        await economy.addCash(guildId, userId, betAmount, 'doubleornothing_error_refund');
        if (userData[userId]) userData[userId].cash += betAmount;

        const errorEmbed = new EmbedBuilder()
          .setTitle("❌ Game Error")
          .setDescription(
            `An error occurred during the game: ${error.message}\n\n**Bet refunded:** $${betAmount.toLocaleString()}`,
          )
          .setColor("Red");
        return message.reply({ embeds: [errorEmbed] });
      }
    }

    // 🎲 Dice Game
    if (command === "!dice" || command === "!roll") {
      const betAmount = parseInt(args[1]);
      const betType = args[2];

      // Show help if no args
      if (!args[1]) {
        return message.reply(dice.getHelpText());
      }

      if (isNaN(betAmount) || betAmount <= 0) {
        const errorEmbed = new EmbedBuilder()
          .setTitle("⚠️ Invalid Bet Amount")
          .setDescription(
            "You didn't specify a valid bet amount!\n\n" + dice.getHelpText()
          )
          .setColor("Red");
        return message.reply({ embeds: [errorEmbed] });
      }

      // Check for active game across all game types
      if (!gameManager.canStartGame(userId)) {
        const blockedMsg = gameManager.getBlockedMessage(userId);
        return message.reply(blockedMsg || "❌ You already have an active game!");
      }

      // Get balance from MongoDB
      const userBalanceDice = await economy.getBalance(guildId, userId);
      if (userBalanceDice.cash < betAmount) {
        const errorEmbed = new EmbedBuilder()
          .setTitle("💸 Insufficient Cash")
          .setDescription(
            `You don't have enough cash for this bet.\n**Your Cash:** $${userBalanceDice.cash.toLocaleString()}`
          )
          .setColor("Red");
        return message.reply({ embeds: [errorEmbed] });
      }

      try {
        const result = await dice.playDice({
          userId,
          betAmount,
          betType,
          message,
          userData,
          saveData,
          economy,
          guildId
        });

        if (result.success && result.isWin) {
          // Track wins
          if (!userData[userId].wins) userData[userId].wins = {};
          userData[userId].wins.dice = (userData[userId].wins.dice || 0) + 1;

          // Update leaderboard cache
          await updateLeaderboardForUser(guildId, userId);
        }

        return true;
      } catch (error) {
        const errorEmbed = new EmbedBuilder()
          .setTitle("⚠️ Dice Error")
          .setDescription(error.message || "An error occurred while playing dice.")
          .setColor("Red");
        return message.reply({ embeds: [errorEmbed] });
      }
    }

    // 🎡 Lucky Spin Game
    if (command === "!spin" || command === "!luckyspin" || command === "!wheel") {
      const betAmount = parseInt(args[1]);

      // Show help if no args
      if (!args[1]) {
        return message.reply(luckyspin.getHelpText());
      }

      if (isNaN(betAmount) || betAmount <= 0) {
        const errorEmbed = new EmbedBuilder()
          .setTitle("⚠️ Invalid Bet Amount")
          .setDescription(
            "You didn't specify a valid bet amount!\n\n" + luckyspin.getHelpText()
          )
          .setColor("Red");
        return message.reply({ embeds: [errorEmbed] });
      }

      // Check for active game across all game types
      if (!gameManager.canStartGame(userId)) {
        const blockedMsg = gameManager.getBlockedMessage(userId);
        return message.reply(blockedMsg || "❌ You already have an active game!");
      }

      // Get balance from MongoDB
      const userBalanceSpin = await economy.getBalance(guildId, userId);
      if (userBalanceSpin.cash < betAmount) {
        const errorEmbed = new EmbedBuilder()
          .setTitle("💸 Insufficient Cash")
          .setDescription(
            `You don't have enough cash for this bet.\n**Your Cash:** $${userBalanceSpin.cash.toLocaleString()}`
          )
          .setColor("Red");
        return message.reply({ embeds: [errorEmbed] });
      }

      try {
        const result = await luckyspin.playLuckySpin({
          userId,
          betAmount,
          message,
          userData,
          saveData
        });

        if (result.success && result.isWin) {
          // Track wins
          if (!userData[userId].wins) userData[userId].wins = {};
          userData[userId].wins.luckyspin = (userData[userId].wins.luckyspin || 0) + 1;

          // Update leaderboard cache
          await updateLeaderboardForUser(guildId, userId);
        }

        return true;
      } catch (error) {
        const errorEmbed = new EmbedBuilder()
          .setTitle("⚠️ Lucky Spin Error")
          .setDescription(error.message || "An error occurred while spinning.")
          .setColor("Red");
        return message.reply({ embeds: [errorEmbed] });
      }
    }

    // 💣 Mines Game
    if (command === "!mines" || command === "!mine") {
      // Show help if no args
      if (!args[1]) {
        return message.reply(mines.getHelpText());
      }

      const betAmount = parseInt(args[1]);
      const mineCount = parseInt(args[2]) || mines.DEFAULT_MINES;

      if (isNaN(betAmount) || betAmount <= 0) {
        const errorEmbed = new EmbedBuilder()
          .setTitle("⚠️ Invalid Bet Amount")
          .setDescription(mines.getHelpText())
          .setColor("Red");
        return message.reply({ embeds: [errorEmbed] });
      }

      // Check for active game across all game types
      if (!gameManager.canStartGame(userId)) {
        const blockedMsg = gameManager.getBlockedMessage(userId);
        return message.reply(blockedMsg || "❌ You already have an active game!");
      }

      // Check mines range
      if (mineCount < mines.MIN_MINES || mineCount > mines.MAX_MINES) {
        return message.reply(`❌ Mine count must be between ${mines.MIN_MINES} and ${mines.MAX_MINES}!`);
      }

      // Get balance from MongoDB
      const userBalanceMines = await economy.getBalance(guildId, userId);
      if (userBalanceMines.cash < betAmount) {
        const errorEmbed = new EmbedBuilder()
          .setTitle("💸 Insufficient Cash")
          .setDescription(`You don't have enough cash.\n**Your Cash:** $${userBalanceMines.cash.toLocaleString()}`)
          .setColor("Red");
        return message.reply({ embeds: [errorEmbed] });
      }

      // Deduct bet using MongoDB
      await economy.deductCash(guildId, userId, betAmount, 'mines_bet');
      if (userData[userId]) userData[userId].cash = userBalanceMines.cash - betAmount;

      // Create game
      const game = mines.createGame(userId, betAmount, mineCount);

      // Register with game manager
      gameManager.registerGame(userId, {
        game: 'mines',
        channelId: message.channel.id,
        betAmount: betAmount,
        cleanup: () => mines.endGame(userId)
      });

      // Create game embed
      const gameEmbed = new EmbedBuilder()
        .setTitle('💣 Mines')
        .setDescription(
          `**Bet:** $${betAmount} | **Mines:** ${mineCount}\n` +
          `**Multiplier:** 1.00x | **Potential:** $${betAmount}\n\n` +
          mines.formatGrid(game) + '\n' +
          'Type coordinates like `12` (row 1, col 2) to reveal\n' +
          'Type `cashout` to collect winnings'
        )
        .setColor('#FFD700')
        .setFooter({ text: 'Game expires in 2 minutes' });

      const gameMsg = await message.reply({ embeds: [gameEmbed] });
      game.message = gameMsg;

      // Message collector for coordinates
      const filter = m => m.author.id === userId;
      const collector = message.channel.createMessageCollector({
        filter,
        time: mines.GAME_TIMEOUT_MS
      });

      game.collector = collector;

      collector.on('collect', async (m) => {
        const input = m.content.toLowerCase().trim();

        // Handle cashout
        if (input === 'cashout' || input === 'cash' || input === 'out') {
          const result = mines.cashOut(userId);

          if (result.success) {
            // Add winnings using MongoDB
            await economy.addCash(guildId, userId, result.winAmount, 'mines_cashout');
            const updatedBalance = await economy.getBalance(guildId, userId);
            if (userData[userId]) userData[userId].cash = updatedBalance.cash;
            await updateLeaderboardForUser(guildId, userId);

            const winEmbed = new EmbedBuilder()
              .setTitle('💰 Cashed Out!')
              .setDescription(
                `**You won:** $${result.winAmount.toLocaleString()} (${result.multiplier.toFixed(2)}x)\n\n` +
                mines.formatGrid(game, true)
              )
              .setColor('#00FF00')
              .addFields({ name: 'New Balance', value: `$${updatedBalance.cash.toLocaleString()}`, inline: true });

            await gameMsg.edit({ embeds: [winEmbed] });
            collector.stop('cashout');
            return;
          }
        }

        // Parse coordinate
        const pos = mines.parseCoordinate(input);
        if (pos === null) return; // Invalid input, ignore

        const result = mines.revealTile(userId, pos);
        if (!result.success) return;

        if (result.hitMine) {
          // Lost!
          const currentBalance = await economy.getBalance(guildId, userId);
          const loseEmbed = new EmbedBuilder()
            .setTitle('💥 BOOM! You hit a mine!')
            .setDescription(
              `**Lost:** $${betAmount.toLocaleString()}\n\n` +
              mines.formatGrid(game, true)
            )
            .setColor('#FF0000')
            .addFields({ name: 'Balance', value: `$${currentBalance.cash.toLocaleString()}`, inline: true });

          await gameMsg.edit({ embeds: [loseEmbed] });
          collector.stop('mine');
        } else if (result.maxWin) {
          // All safe tiles revealed - max win!
          const winAmount = Math.floor(betAmount * result.multiplier);
          await economy.addCash(guildId, userId, winAmount, 'mines_maxwin');
          const updatedBalance = await economy.getBalance(guildId, userId);
          if (userData[userId]) userData[userId].cash = updatedBalance.cash;

          const winEmbed = new EmbedBuilder()
            .setTitle('🏆 PERFECT CLEAR!')
            .setDescription(
              `**You found ALL safe tiles!**\n` +
              `**Won:** $${winAmount.toLocaleString()} (${result.multiplier.toFixed(2)}x)\n\n` +
              mines.formatGrid(game)
            )
            .setColor('#FFD700');

          await gameMsg.edit({ embeds: [winEmbed] });
          collector.stop('maxwin');
        } else {
          // Continue playing
          const potential = Math.floor(betAmount * result.multiplier);
          const updateEmbed = new EmbedBuilder()
            .setTitle('💣 Mines')
            .setDescription(
              `**Bet:** $${betAmount.toLocaleString()} | **Mines:** ${mineCount}\n` +
              `**Multiplier:** ${result.multiplier.toFixed(2)}x | **Potential:** $${potential.toLocaleString()}\n\n` +
              mines.formatGrid(game) + '\n' +
              'Type coordinates to reveal or `cashout` to collect'
            )
            .setColor('#00FF00');

          await gameMsg.edit({ embeds: [updateEmbed] });
        }
      });

      collector.on('end', async (collected, reason) => {
        gameManager.endGame(userId, false);
        mines.endGame(userId);

        if (reason === 'time') {
          // Auto-cashout on timeout
          const game = mines.getGame(userId);
          if (game && game.revealed.size > 0) {
            const winAmount = Math.floor(betAmount * game.multiplier);
            await economy.addCash(guildId, userId, winAmount, 'mines_timeout_cashout');
            if (userData[userId]) userData[userId].cash += winAmount;

            gameMsg.edit({
              content: `⏰ Time's up! Auto-cashed out $${winAmount.toLocaleString()}`,
              embeds: []
            }).catch(() => { });
          } else {
            await economy.addCash(guildId, userId, betAmount, 'mines_timeout_refund');
            if (userData[userId]) userData[userId].cash += betAmount;
            saveData();
            gameMsg.edit({
              content: '⏰ Time expired! Bet refunded.',
              embeds: []
            }).catch(() => { });
          }
        }
      });

      return true;
    }

    // ⚔️ Duel Game
    if (command === "!duel") {
      // Show help if no args
      if (!args[1]) {
        return message.reply(duel.getHelpText());
      }

      // Handle cancel
      if (args[1].toLowerCase() === 'cancel') {
        const result = duel.cancelChallenge(userId);
        if (result.success) {
          // Refund bet using MongoDB
          await economy.addCash(guildId, userId, result.challenge.betAmount, 'duel_cancel_refund');
          if (userData[userId]) userData[userId].cash += result.challenge.betAmount;
          return message.reply('❌ Duel cancelled! Your bet has been refunded.');
        }
        return message.reply('❌ No active challenge to cancel!');
      }

      // Parse target user
      const targetMatch = args[1].match(/^<@!?(\d+)>$/);
      if (!targetMatch) {
        return message.reply('❌ Please mention a user to duel!\n\n' + duel.getHelpText());
      }

      const targetId = targetMatch[1];
      const betAmount = parseInt(args[2]);

      if (isNaN(betAmount) || betAmount <= 0) {
        return message.reply('❌ Please specify a valid bet amount!\n\nUsage: `!duel @user <bet>`');
      }

      // Check for active games
      if (!gameManager.canStartGame(userId)) {
        const blockedMsg = gameManager.getBlockedMessage(userId);
        return message.reply(blockedMsg || "❌ You already have an active game!");
      }

      // Get challenger balance from MongoDB
      const userBalanceDuel = await economy.getBalance(guildId, userId);
      if (userBalanceDuel.cash < betAmount) {
        return message.reply(`❌ You don't have enough cash! You have $${userBalanceDuel.cash.toLocaleString()}`);
      }

      // Get target balance from MongoDB
      const targetBalanceDuel = await economy.getBalance(targetId);
      if (targetBalanceDuel.cash < betAmount) {
        return message.reply(`❌ <@${targetId}> doesn't have enough cash for this duel!`);
      }

      // Create challenge
      const result = duel.createChallenge(userId, targetId, betAmount, message);
      if (!result.success) {
        return message.reply(`❌ ${result.error}`);
      }

      // Deduct challenger's bet using MongoDB
      await economy.deductCash(guildId, userId, betAmount, 'duel_bet');
      if (userData[userId]) userData[userId].cash = userBalanceDuel.cash - betAmount;

      // Register with game manager
      gameManager.registerGame(userId, {
        game: 'duel',
        channelId: message.channel.id,
        betAmount: betAmount,
        cleanup: () => duel.endChallenge(userId)
      });

      // Create challenge embed
      const challengeEmbed = new EmbedBuilder()
        .setTitle('⚔️ Duel Challenge!')
        .setDescription(
          `<@${userId}> challenges <@${targetId}> to a duel!\n\n` +
          `**Wager:** $${betAmount} each\n` +
          `**Total Pot:** $${betAmount * 2}\n\n` +
          `<@${targetId}>, react with ✅ to accept or ❌ to decline!`
        )
        .setColor('#FF6600')
        .setFooter({ text: 'Challenge expires in 60 seconds' });

      const challengeMsg = await message.reply({ embeds: [challengeEmbed] });
      result.challenge.message = challengeMsg;

      await challengeMsg.react('✅');
      await challengeMsg.react('❌');

      // Reaction collector
      const filter = (reaction, user) => {
        return ['✅', '❌'].includes(reaction.emoji.name) && user.id === targetId;
      };

      const reactionCollector = challengeMsg.createReactionCollector({
        filter,
        time: duel.CHALLENGE_TIMEOUT_MS,
        max: 1
      });

      reactionCollector.on('collect', async (reaction, user) => {
        if (reaction.emoji.name === '✅') {
          // Accept duel
          const acceptResult = duel.acceptChallenge(targetId);
          if (!acceptResult.success) {
            return;
          }

          // Deduct target's bet using MongoDB
          await economy.deductCash(guildId, targetId, betAmount, 'duel_accept');
          if (userData[targetId]) userData[targetId].cash -= betAmount;

          // Animate and execute duel
          const animations = duel.getAnimations();
          for (const anim of animations) {
            await challengeMsg.edit({ content: anim, embeds: [] });
            await new Promise(r => setTimeout(r, 800));
          }

          // Execute duel
          const duelResult = duel.executeDuel(result.challenge);
          duelResult.challengerId = userId;

          // Award winner using MongoDB
          await economy.addCash(guildId, duelResult.winnerId, duelResult.winAmount, 'duel_win');
          if (userData[duelResult.winnerId]) userData[duelResult.winnerId].cash += duelResult.winAmount;
          await updateLeaderboardForUser(guildId, duelResult.winnerId);

          // Show result
          const resultEmbed = duel.createResultEmbed(
            duelResult,
            message.author.username,
            message.mentions.users.first()?.username || 'Opponent'
          );

          await challengeMsg.edit({ content: '', embeds: [resultEmbed] });
          await challengeMsg.reactions.removeAll().catch(() => { });

        } else {
          // Decline duel
          duel.declineChallenge(targetId);

          // Refund challenger using MongoDB
          await economy.addCash(guildId, userId, betAmount, 'duel_decline_refund');
          if (userData[userId]) userData[userId].cash += betAmount;

          await challengeMsg.edit({
            content: `❌ <@${targetId}> declined the duel! Bet refunded.`,
            embeds: []
          });
          await challengeMsg.reactions.removeAll().catch(() => { });
        }

        gameManager.endGame(userId, false);
        duel.endChallenge(userId);
      });

      reactionCollector.on('end', async (collected, reason) => {
        if (reason === 'time' && collected.size === 0) {
          // Timeout - refund challenger using MongoDB
          await economy.addCash(guildId, userId, betAmount, 'duel_timeout_refund');
          if (userData[userId]) userData[userId].cash += betAmount;

          challengeMsg.edit({
            content: `⏰ Duel expired! <@${targetId}> didn't respond. Bet refunded.`,
            embeds: []
          }).catch(() => { });
          challengeMsg.reactions.removeAll().catch(() => { });

          gameManager.endGame(userId, false);
          duel.endChallenge(userId);
        }
      });

      return true;
    }

    // 🎰 Poker Game (BETA)
    if (command === "!poker") {
      const subCommand = args[1]?.toLowerCase();
      const channelId = message.channel.id;

      // Show help if no subcommand
      if (!subCommand) {
        return message.reply(poker.getHelpText());
      }

      // Create table
      if (subCommand === 'create') {
        // Check for active game
        if (!gameManager.canStartGame(userId)) {
          const blockedMsg = gameManager.getBlockedMessage(userId);
          return message.reply(blockedMsg || "❌ You already have an active game!");
        }

        const buyIn = parseInt(args[2]) || poker.DEFAULT_BUY_IN;

        // Get balance from MongoDB
        const userBalancePoker = await economy.getBalance(guildId, userId);
        if (userBalancePoker.cash < buyIn) {
          return message.reply(`❌ You need at least $${buyIn} to create a table!`);
        }

        const result = poker.createTable(channelId, userId, buyIn);
        if (!result.success) {
          return message.reply(`❌ ${result.error}`);
        }

        // Deduct buy-in using MongoDB and join as host
        await economy.deductCash(guildId, userId, buyIn, 'poker_buyin');
        if (userData[userId]) userData[userId].cash = userBalancePoker.cash - buyIn;
        poker.joinTable(channelId, userId);

        // Register with game manager
        gameManager.registerGame(userId, {
          game: 'poker',
          channelId: channelId,
          betAmount: buyIn,
          cleanup: () => {
            const table = poker.getTable(channelId);
            if (table) {
              const player = table.players.get(userId);
              if (player) {
                userData[userId].cash += player.chips;
                saveData();
              }
            }
            poker.closeTable(channelId);
          }
        });

        const embed = new EmbedBuilder()
          .setTitle('🎰 Poker Table Created (BETA)')
          .setDescription(
            `> ⚠️ **This is a BETA feature!**\n\n` +
            `**Host:** <@${userId}>\n` +
            `**Buy-in:** $${buyIn}\n` +
            `**Players:** 1/${poker.MAX_PLAYERS}\n\n` +
            `Use \`!poker join\` to join the table!`
          )
          .setColor('#FFD700')
          .setFooter({ text: 'Table closes after 5 minutes of inactivity' });

        return message.reply({ embeds: [embed] });
      }

      // Join table
      if (subCommand === 'join') {
        const table = poker.getTable(channelId);
        if (!table) {
          return message.reply('❌ No table in this channel! Use `!poker create` to start one.');
        }

        if (!gameManager.canStartGame(userId)) {
          const blockedMsg = gameManager.getBlockedMessage(userId);
          return message.reply(blockedMsg || "❌ You already have an active game!");
        }

        // Get balance from MongoDB
        const userBalancePokerJoin = await economy.getBalance(guildId, userId);
        if (userBalancePokerJoin.cash < table.buyIn) {
          return message.reply(`❌ You need at least $${table.buyIn} to join!`);
        }

        const result = poker.joinTable(channelId, userId);
        if (!result.success) {
          return message.reply(`❌ ${result.error}`);
        }

        // Deduct buy-in using MongoDB
        await economy.deductCash(guildId, userId, table.buyIn, 'poker_join');
        if (userData[userId]) userData[userId].cash = userBalancePokerJoin.cash - table.buyIn;

        gameManager.registerGame(userId, {
          game: 'poker',
          channelId: channelId,
          betAmount: table.buyIn,
          cleanup: () => poker.leaveTable(channelId, userId)
        });

        return message.reply(`✅ <@${userId}> joined the table! (${table.players.size}/${poker.MAX_PLAYERS} players)`);
      }

      // Leave table
      if (subCommand === 'leave') {
        const result = poker.leaveTable(channelId, userId);
        if (!result.success) {
          return message.reply(`❌ ${result.error}`);
        }

        if (result.refund) {
          await economy.addCash(guildId, userId, result.refund, 'poker_leave_refund');
          if (userData[userId]) userData[userId].cash += result.refund;
        }

        gameManager.endGame(userId, false);

        if (result.tableClosed) {
          return message.reply('✅ You left the table. Table closed (no players remaining).');
        }
        return message.reply(`✅ You left the table. Refunded: $${result.refund.toLocaleString()}`);
      }

      // Start round (host only)
      if (subCommand === 'start') {
        const table = poker.getTable(channelId);
        if (!table) {
          return message.reply('❌ No table in this channel!');
        }

        if (table.hostId !== userId) {
          return message.reply('❌ Only the host can start the round!');
        }

        const result = poker.startRound(channelId);
        if (!result.success) {
          return message.reply(`❌ ${result.error}`);
        }

        // Deal flop immediately for simplified flow
        poker.dealCommunityCards(table);

        const embed = new EmbedBuilder()
          .setTitle('🎰 Round Started! (BETA)')
          .setDescription(
            `**Pot:** $${table.pot}\n` +
            `**Community Cards:** ${table.communityCards.map(c => c.display).join(' ')}\n\n` +
            `Your cards have been dealt (check DMs)!\n\n` +
            `Commands: \`fold\`, \`call\`, \`raise <amount>\``
          )
          .setColor('#00FF00');

        await message.reply({ embeds: [embed] });

        // Send hole cards to each player via DM
        for (const [playerId, player] of table.players) {
          try {
            const user = await client.users.fetch(playerId);
            await user.send(`🃏 Your poker cards: **${player.holeCards.map(c => c.display).join(' ')}**`);
          } catch (e) {
            // DMs disabled, show in channel
            message.channel.send(`<@${playerId}>, check your hand: ||${player.holeCards.map(c => c.display).join(' ')}||`);
          }
        }

        return true;
      }

      // Fold
      if (subCommand === 'fold') {
        const result = poker.fold(channelId, userId);
        if (!result.success) {
          return message.reply(`❌ ${result.error}`);
        }

        // Check if only one player left
        const activePlayers = [...result.table.players.values()].filter(p => !p.folded);
        if (activePlayers.length === 1) {
          const endResult = poker.endRound(channelId);
          const winnerId = endResult.result.winners[0];

          return message.reply(
            `📝 <@${userId}> folded!\n\n` +
            `🏆 <@${winnerId}> wins the pot of $${endResult.result.pot}!`
          );
        }

        return message.reply(`📝 <@${userId}> folded.`);
      }

      // Call/Check
      if (subCommand === 'call' || subCommand === 'check') {
        const result = poker.call(channelId, userId);
        if (!result.success) {
          return message.reply(`❌ ${result.error}`);
        }
        return message.reply(`✅ <@${userId}> called. Pot: $${result.table.pot}`);
      }

      // Raise
      if (subCommand === 'raise') {
        const amount = parseInt(args[2]);
        if (isNaN(amount) || amount <= 0) {
          return message.reply('❌ Usage: `!poker raise <amount>`');
        }

        const result = poker.raise(channelId, userId, amount);
        if (!result.success) {
          return message.reply(`❌ ${result.error}`);
        }
        return message.reply(`💰 <@${userId}> raised to $${result.table.currentBet}! Pot: $${result.table.pot}`);
      }

      // End round / Showdown
      if (subCommand === 'showdown' || subCommand === 'end') {
        const table = poker.getTable(channelId);
        if (!table || table.phase === 'waiting') {
          return message.reply('❌ No active round!');
        }

        // Deal remaining community cards
        while (table.communityCards.length < 5) {
          poker.dealCommunityCards(table);
        }

        const result = poker.endRound(channelId);
        const winnerMentions = result.result.winners.map(id => `<@${id}>`).join(', ');

        const embed = new EmbedBuilder()
          .setTitle('🎰 Showdown!')
          .setDescription(
            `**Community:** ${table.communityCards.map(c => c.display).join(' ')}\n\n` +
            `🏆 **Winner(s):** ${winnerMentions}\n` +
            `💰 **Pot:** $${result.result.pot}`
          )
          .setColor('#FFD700');

        if (result.result.hands.length > 0) {
          const handInfo = result.result.hands.slice(0, 3).map(h =>
            `<@${h.playerId}>: ${h.handName} (${h.holeCards.map(c => c.display).join(' ')})`
          ).join('\n');
          embed.addFields({ name: 'Hands', value: handInfo });
        }

        return message.reply({ embeds: [embed] });
      }

      // Close table (host only)
      if (subCommand === 'close') {
        const table = poker.getTable(channelId);
        if (!table) {
          return message.reply('❌ No table in this channel!');
        }

        if (table.hostId !== userId) {
          return message.reply('❌ Only the host can close the table!');
        }

        // Refund all players using MongoDB
        for (const [playerId, player] of table.players) {
          await economy.addCash(guildId, playerId, player.chips, 'poker_close_refund');
          if (userData[playerId]) userData[playerId].cash += player.chips;
          gameManager.endGame(playerId, false);
        }
        saveData();

        poker.closeTable(channelId);
        return message.reply('✅ Poker table closed. All chips refunded.');
      }

      return message.reply(poker.getHelpText());
    }

    // If command doesn't match any game command, return false
    return false;
  }
};
