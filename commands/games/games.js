const { EmbedBuilder } = require("discord.js");

module.exports = {
  name: 'games',
  description: 'Casino game commands',
  category: 'games',
  
  async execute(message, args, client, { userData, saveData, blackjack, slotmachine, roulette, russian, doubleornothing, cardEmojiMap, updateLeaderboardForUser, updateGameLeaderboardForUser }) {
    // Guard against empty args
    if (!args || args.length === 0) {
      return false;
    }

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

      if (userData[userId].cash < betAmount) {
        const errorEmbed = new EmbedBuilder()
          .setTitle("💸 Insufficient Cash")
          .setDescription(
`You don't have enough cash for this bet.\n**Your Cash:** $${userData[userId].cash}`,
          )
          .setColor("Red");
        return message.reply({ embeds: [errorEmbed] });
      }

      // Deduct bet from cash balance
      userData[userId].cash -= betAmount;
      saveData();

      const result = blackjack.start(userId, betAmount);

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
        await reaction.users.remove(userId).catch(() => {});
        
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
            await gameMsg.reactions.removeAll().catch(() => {}); // Remove all reactions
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
            userData[userId].cash += winAmount;

            // Track wins
            if (!userData[userId].wins) userData[userId].wins = {};
            userData[userId].wins.blackjack = (userData[userId].wins.blackjack || 0) + 1;
            
            // Update leaderboard cache
            await updateLeaderboardForUser(userId, client.guilds.cache);
            await updateGameLeaderboardForUser(userId, 'blackjack', client.guilds.cache);

            const winEmbed = new EmbedBuilder()
              .setTitle("🎉 You Won!")
              .setDescription(
                `Yaay! <@${userId}> won!\n**Amount Won:** $${winAmount} 🟢\n**Cash Balance:** $${userData[userId].cash}\n\n**Dealer's Hand:** ${dealerHand}`,
              )
              .setColor("Green");

            await gameMsg.edit({ embeds: [winEmbed] });
            await gameMsg.reactions.removeAll().catch(() => {}); // Remove all reactions
            saveData();
          } else if (gameResult.result === "lose") {
            const loseEmbed = new EmbedBuilder()
              .setTitle("😞 You Lost!")
              .setDescription(
                `Better luck next time! <@${userId}>\n**Amount Lost:** $${betAmount} 🔴\n**Cash Balance:** $${userData[userId].cash}\n\n**Dealer's Hand:** ${dealerHand}`,
              )
              .setColor("Red");

            await gameMsg.edit({ embeds: [loseEmbed] });
            await gameMsg.reactions.removeAll().catch(() => {}); // Remove all reactions
            
            // Update leaderboard cache
            await updateLeaderboardForUser(userId, client.guilds.cache);
            
            saveData();
          } else if (gameResult.result === "tie") {
            userData[userId].cash += betAmount;
            
            // Update leaderboard cache
            await updateLeaderboardForUser(userId, client.guilds.cache);
            
            const tieEmbed = new EmbedBuilder()
              .setTitle("🤝 It's a Tie!")
              .setDescription(
                `It's a tie! <@${userId}>\n**Bet Returned:** $${betAmount}\n**Cash Balance:** $${userData[userId].cash}\n\n**Dealer's Hand:** ${dealerHand}`,
              )
              .setColor("Yellow");

            await gameMsg.edit({ embeds: [tieEmbed] });
            await gameMsg.reactions.removeAll().catch(() => {}); // Remove all reactions
            saveData();
          }
          
          gameEnded = true; // Mark game as ended
          collector.stop();
        }
      });

      collector.on("end", (collected) => {
        // Only show timeout message if game didn't end normally
        if (!gameEnded && collected.size === 0) {
          userData[userId].cash += betAmount;
          saveData();
          gameMsg.edit({ content: "⌛ Blackjack game timed out! Bet refunded.", embeds: [] })
            .then(() => gameMsg.reactions.removeAll().catch(() => {}))
            .catch(() => {});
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

      if (userData[userId].cash < betAmount) {
        const errorEmbed = new EmbedBuilder()
          .setTitle("💸 Insufficient Cash")
          .setDescription(
            `You don't have enough cash for this bet.\n**Your Cash:** $${userData[userId].cash}`,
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
            await updateLeaderboardForUser(userId, client.guilds.cache);
            await updateGameLeaderboardForUser(userId, 'slotmachine', client.guilds.cache);
          } else {
            // Update leaderboard cache for loss
            await updateLeaderboardForUser(userId, client.guilds.cache);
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

      // Check balance
      if (userData[userId].cash < betAmount) {
        const errorEmbed = new EmbedBuilder()
          .setTitle("💸 Insufficient Cash")
          .setDescription(
            `You don't have enough cash for this bet.\n**Your Cash:** $${userData[userId].cash}`
          )
          .setColor("Red");
        return message.reply({ embeds: [errorEmbed] });
      }

      // Deduct bet
      userData[userId].cash -= betAmount;
      saveData();
      
      // Update leaderboard cache for bet deduction
      await updateLeaderboardForUser(userId, client.guilds.cache);

      const gameState = roulette.getActiveGame();
      let isFirstBet = false;
      let gameMsg = null;

      // CRITICAL: First bet always starts the round
      if (!gameState) {
        isFirstBet = true;

        // Create initial message FIRST
        gameMsg = await message.reply({
          content: `🎰 **Roulette Classic**\n**Time left:** 30s\n\n**Bets:**\n<@${userId}> → ${betAmount} on ${roulette.formatBetDisplay(betType)}`
        });

        // Start the round with message ID BEFORE placing bet
        roulette.startRound(message.channel.id, gameMsg.id);
        roulette.startTimer();

        // Now place bet (after round is started)
        const betResult = roulette.placeBet(userId, betType, betAmount);
        if (!betResult.success) {
          userData[userId].cash += betAmount;
          saveData();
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
            if (!results || results.size === 0) {
              await editMsg.edit({
                content: `🎰 **Roulette Classic — RESULT**\n\n**Number:** ${resultDisplay}\n\n**No winners this round**`
              });
            } else {
              let winnersText = '';
              for (const [playerId, playerData] of results) {
                if (playerData.netProfit > 0) {
                  userData[playerId].cash += playerData.totalWin;
                  if (!userData[playerId].wins) userData[playerId].wins = {};
                  userData[playerId].wins.roulette = (userData[playerId].wins.roulette || 0) + 1;
                  
                  // Update leaderboard cache for winner
                  await updateLeaderboardForUser(playerId, client.guilds.cache);
                  await updateGameLeaderboardForUser(playerId, 'roulette', client.guilds.cache);
                  
                  winnersText += `\n<@${playerId}> → +$${playerData.netProfit}`;
                }
              }

              if (winnersText) {
                await editMsg.edit({
                  content: `🎰 **Roulette Classic — RESULT**\n\n**Number:** ${resultDisplay}\n\n**Winners:**${winnersText}`
                });
              } else {
                await editMsg.edit({
                  content: `🎰 **Roulette Classic — RESULT**\n\n**Number:** ${resultDisplay}\n\n**No winners this round**`
                });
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
          // Timer expired, refund
          userData[userId].cash += betAmount;
          saveData();
          
          // Update leaderboard cache for refund
          await updateLeaderboardForUser(userId, client.guilds.cache);
          
          return;
        }

        // Place bet
        const betResult = roulette.placeBet(userId, betType, betAmount);
        if (!betResult.success) {
          userData[userId].cash += betAmount;
          saveData();
          
          // Update leaderboard cache for refund
          await updateLeaderboardForUser(userId, client.guilds.cache);
          
          return;
        }

        // Update message
        try {
          const msgId = roulette.getMessageId();
          if (msgId) {
            const editMsg = await message.channel.messages.fetch(msgId);
            const timeLeft = 30 - elapsedSeconds;
            const betsDisplay = roulette.formatBetsDisplay();

            await editMsg.edit({
              content: `🎰 **Roulette Classic**\n**Time left:** ${timeLeft}s\n\n**Bets:**\n${betsDisplay}`
            });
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

      if (userData[userId].cash < betAmount) {
        const errorEmbed = new EmbedBuilder()
          .setTitle("💸 Insufficient Cash")
          .setDescription(
            `You don't have enough cash for this bet.\n**Your Cash:** $${userData[userId].cash}`,
          )
          .setColor("Red");
        return message.reply({ embeds: [errorEmbed] });
      }

      userData[userId].cash -= betAmount;
      saveData();
      
      // Update leaderboard cache for bet deduction
      await updateLeaderboardForUser(userId, client.guilds.cache);

      const result = russian.play(betAmount);

      let resultColor = "Red";
      let resultTitle = "💀 BANG!";
      let resultMessage = `**Amount Lost:** $${betAmount} 🔴`;

      if (result.won) {
        userData[userId].cash += result.winnings;
        resultColor = "Green";
        resultTitle = "🍀 You Survived!";
        resultMessage = `**Amount Won:** $${result.winnings} 🟢`;

        // Track wins
        if (!userData[userId].wins) userData[userId].wins = {};
        userData[userId].wins.russian = (userData[userId].wins.russian || 0) + 1;
        
        // Update leaderboard cache
        await updateLeaderboardForUser(userId, client.guilds.cache);
        await updateGameLeaderboardForUser(userId, 'russian', client.guilds.cache);
      }

      const russianEmbed = new EmbedBuilder()
        .setTitle("🔫 Russian Roulette")
        .setDescription(
          `${result.message}\n\n` +
          `${resultTitle}\n${resultMessage}\n**Cash Balance:** $${userData[userId].cash}`,
        )
        .setColor(resultColor);

      saveData();
      return message.reply({ embeds: [russianEmbed] });
    }

    // 🏆 Leaderboard command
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
        // Fetch all guild members efficiently - builds a Map of member IDs for O(1) lookup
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

        const memberIdSet = new Set(guildMembers.keys());
        const leaderboard = [];

        // Only build leaderboard from members present in current guild
        // This avoids scanning all stored users globally
        for (const memberId of memberIdSet) {
          const data = userData[memberId];
          
          // Skip users with no data (most efficient check first)
          if (!data) continue;

          let value = 0;

          if (category === "money") {
            // Calculate total wealth (cash + bank)
            const cash = typeof data.cash === 'number' ? data.cash : 0;
            const bank = typeof data.bank === 'number' ? data.bank : 0;
            const oldBalance = typeof data.balance === 'number' ? data.balance : 0; // For backwards compatibility
            value = cash + bank + oldBalance;
          } else if (data.wins && typeof data.wins === 'object') {
            value = parseInt(data.wins[category]) || 0;
          }

          // Only include users with actual values (exclude zeros and negatives)
          if (value > 0) {
            leaderboard.push({ userId: memberId, value });
          }
        }

        // Sort in descending order (highest values first)
        leaderboard.sort((a, b) => b.value - a.value);

        // Check if leaderboard is empty
        if (leaderboard.length === 0) {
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

        // Synchronous function - no need for async since guildMembers are already fetched
        function generateLeaderboardEmbed(page) {
          const startIndex = (page - 1) * usersPerPage;
          const endIndex = startIndex + usersPerPage;
          const pageUsers = leaderboard.slice(startIndex, endIndex);

          let description = "";
          
          // Build description efficiently with pre-cached members
          for (let i = 0; i < pageUsers.length; i++) {
            const memberId = pageUsers[i].userId;
            const member = guildMembers.get(memberId);
            
            // Skip if member not found (shouldn't happen but handle gracefully)
            if (!member) {
              continue;
            }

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
                ? `$${pageUsers[i].value.toLocaleString()}`
                : `${pageUsers[i].value} win${pageUsers[i].value !== 1 ? 's' : ''}`;

            description += `${rankEmoji} <@${memberId}> — **${label}**\n`;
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
            leaderboardMsg.react("⬅️").catch(() => {}),
            leaderboardMsg.react("➡️").catch(() => {}),
            leaderboardMsg.react("🏠").catch(() => {}),
            leaderboardMsg.react("🔚").catch(() => {}),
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
            reaction.users.remove(user.id).catch(() => {});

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
            leaderboardMsg.reactions.removeAll().catch(() => {});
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

      if (userData[userId].cash < betAmount) {
        const errorEmbed = new EmbedBuilder()
          .setTitle("💸 Insufficient Cash")
          .setDescription(
            `You don't have enough cash for this bet.\n**Your Cash:** $${userData[userId].cash}`,
          )
          .setColor("Red");
        return message.reply({ embeds: [errorEmbed] });
      }

      try {
        const result = await doubleornothing.playDoubleOrNothing({
          userId,
          betAmount,
          message,
          userData,
          saveData
        });

        // Update leaderboard if user won
        if (result.outcome === 'win') {
          // Track wins
          if (!userData[userId].wins) userData[userId].wins = {};
          userData[userId].wins.doubleornothing = (userData[userId].wins.doubleornothing || 0) + 1;

          // Update leaderboard cache
          await updateLeaderboardForUser(userId, client.guilds.cache);
          await updateGameLeaderboardForUser(userId, 'doubleornothing', client.guilds.cache);
        }

        saveData();
        return true;
      } catch (error) {
        console.error("Double or Nothing error:", error);

        // Refund the bet if game encounters an error
        userData[userId].cash += betAmount;
        saveData();

        const errorEmbed = new EmbedBuilder()
          .setTitle("❌ Game Error")
          .setDescription(
            `An error occurred during the game: ${error.message}\n\n**Bet refunded:** $${betAmount}`,
          )
          .setColor("Red");
        return message.reply({ embeds: [errorEmbed] });
      }
    }

    // If command doesn't match any game command, return false
    return false;
  }
};
