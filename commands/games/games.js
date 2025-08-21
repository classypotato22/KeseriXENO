const { EmbedBuilder } = require("discord.js");

module.exports = {
  name: 'games',
  description: 'Casino game commands',
  category: 'games',
  
  async execute(message, args, client, { userData, saveData, blackjack, slots, roulette, russian, cardEmojiMap }) {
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
            `\n <:hit:1392840206612435065> Hit | <:stand:1392840219132301475> Stand`,
        );

      const gameMsg = await message.reply({ embeds: [gameEmbed] });

      try {
        await gameMsg.react("1392840206612435065");
        await gameMsg.react("1392840219132301475");
      } catch (error) {
        console.error("Error adding custom reactions, using fallback emojis:", error);
        // Fallback to regular emojis if custom emojis fail
        await gameMsg.react("➕").catch(console.error);
        await gameMsg.react("✋").catch(console.error);
      }

      const filter = (reaction, user) => {
        const isCorrectUser = user.id === userId;
        const isCorrectEmoji = (
          reaction.emoji.id === "1392840206612435065" || 
          reaction.emoji.id === "1392840219132301475" ||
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

        if (reaction.emoji.id === "1392840206612435065" || reaction.emoji.name === "➕") {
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
                  `<:hit:1392840206612435065> Hit | <:stand:1392840219132301475> Stand`,
              );

            await gameMsg.edit({ embeds: [hitEmbed] });
            shouldContinue = false;
          }
        } else if (reaction.emoji.id === "1392840219132301475" || reaction.emoji.name === "✋") {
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
            saveData();
          } else if (gameResult.result === "tie") {
            userData[userId].cash += betAmount;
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

    // 🎰 Slot Machine game
    if (command === "!slot" || command === "!sm" || command === "!slotmachine" || command === "!slots") {
      const betAmount = parseInt(args[1]);

      if (isNaN(betAmount) || betAmount <= 0) {
        const errorEmbed = new EmbedBuilder()
          .setTitle("⚠️ Invalid Bet Amount")
          .setDescription(
            "You didn't specify the money to play slots!\n\n**Usage:**\n`!slot <amount>` or `!sm <amount>`",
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

      const result = slots.spin(betAmount);

      let resultColor = "Red";
      let resultTitle = "😞 No Win";
      let resultMessage = `**Amount Lost:** $${betAmount} 🔴`;

      if (result.won) {
        userData[userId].cash += result.winnings;
        resultColor = "Green";
        resultTitle = "🎉 You Won!";
        resultMessage = `**Amount Won:** $${result.winnings} 🟢`;

        // Track wins
        if (!userData[userId].wins) userData[userId].wins = {};
        userData[userId].wins.slots = (userData[userId].wins.slots || 0) + 1;
      }

      const slotEmbed = new EmbedBuilder()
        .setTitle("🎰 Slot Machine")
        .setDescription(
          `${result.display}\n\n` +
          `${resultTitle}\n${resultMessage}\n**Cash Balance:** $${userData[userId].cash}`,
        )
        .setColor(resultColor);

      saveData();
      return message.reply({ embeds: [slotEmbed] });
    }

    // 🎯 Roulette game
    if (command === "!roulette" || command === "!r") {
      const betAmount = parseInt(args[1]);
      const choice = args[2]?.toLowerCase();

      if (isNaN(betAmount) || betAmount <= 0 || !choice) {
        const errorEmbed = new EmbedBuilder()
          .setTitle("⚠️ Invalid Input")
          .setDescription(
            "Usage: `!roulette <amount> <red/black/green>`\nExample: `!roulette 100 red`",
          )
          .setColor("Red");
        return message.reply({ embeds: [errorEmbed] });
      }

      if (!["red", "black", "green"].includes(choice)) {
        const errorEmbed = new EmbedBuilder()
          .setTitle("⚠️ Invalid Choice")
          .setDescription("You can only bet on: `red`, `black`, or `green`")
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

      const result = roulette.spin(choice, betAmount);

      let resultColor = "Red";
      let resultTitle = "😞 You Lost!";
      let resultMessage = `**Amount Lost:** $${betAmount} 🔴`;

      if (result.won) {
        userData[userId].cash += result.winnings;
        resultColor = "Green";
        resultTitle = "🎉 You Won!";
        resultMessage = `**Amount Won:** $${result.winnings} 🟢`;

        // Track wins
        if (!userData[userId].wins) userData[userId].wins = {};
        userData[userId].wins.roulette = (userData[userId].wins.roulette || 0) + 1;
      }

      const rouletteEmbed = new EmbedBuilder()
        .setTitle("🎯 Roulette")
        .setDescription(
          `**Ball landed on:** ${result.result}\n` +
          `**You bet on:** ${choice}\n\n` +
          `${resultTitle}\n${resultMessage}\n**Cash Balance:** $${userData[userId].cash}`,
        )
        .setColor(resultColor);

      saveData();
      return message.reply({ embeds: [rouletteEmbed] });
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

    // If command doesn't match any game command, return false
    return false;
  }
};
