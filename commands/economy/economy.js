const { EmbedBuilder } = require("discord.js");

module.exports = {
  name: 'economy',
  description: 'Economy and money management commands',
  category: 'economy',
  
  async execute(message, args, client, { userData, saveData }) {
    const command = args[0].toLowerCase();
    const userId = message.author.id;

    // 💰 Balance command
    if (command === "!balance" || command === "!bal") {
      const balanceEmbed = new EmbedBuilder()
        .setTitle("💰 Your Balance")
        .setDescription(
          `💵 **Cash:** $${userData[userId].cash}\n🏦 **Bank:** $${userData[userId].bank}\n💎 **Total:** $${userData[userId].cash + userData[userId].bank}`
        )
        .setColor("Gold")
        .setFooter({ text: "Use !dep <amount> to deposit | !wd <amount> to withdraw" });
      
      return message.reply({ embeds: [balanceEmbed] });
    }

    // 🏦 Deposit command
    if (command === "!dep" || command === "!deposit") {
      const amount = args[1];
      
      if (!amount) {
        return message.reply("❌ Usage: `!dep <amount>` or `!dep all`");
      }
      
      let depositAmount;
      
      if (amount.toLowerCase() === "all") {
        depositAmount = userData[userId].cash;
      } else {
        depositAmount = parseInt(amount);
        if (isNaN(depositAmount) || depositAmount <= 0) {
          return message.reply("❌ Please enter a valid amount or 'all'");
        }
      }
      
      if (userData[userId].cash < depositAmount) {
        return message.reply(`❌ You don't have enough cash! You have $${userData[userId].cash}`);
      }
      
      userData[userId].cash -= depositAmount;
      userData[userId].bank += depositAmount;
      saveData();
      
      const depositEmbed = new EmbedBuilder()
        .setTitle("🏦 Deposit Successful")
        .setDescription(
          `💵 **Deposited:** $${depositAmount}\n\n💵 **Cash:** $${userData[userId].cash}\n🏦 **Bank:** $${userData[userId].bank}\n💎 **Total:** $${userData[userId].cash + userData[userId].bank}`
        )
        .setColor("Green");
      
      return message.reply({ embeds: [depositEmbed] });
    }

    // 🏦 Withdraw command
    if (command === "!withdraw" || command === "!wd" || command === "!with" || command === "!w") {
      const amount = args[1];
      
      if (!amount) {
        return message.reply("❌ Usage: `!withdraw <amount>` or `!wd <amount>` or `!with <amount>` or `!w <amount>` or `!withdraw all`");
      }
      
      let withdrawAmount;
      
      if (amount.toLowerCase() === "all") {
        withdrawAmount = userData[userId].bank;
      } else {
        withdrawAmount = parseInt(amount);
        if (isNaN(withdrawAmount) || withdrawAmount <= 0) {
          return message.reply("❌ Please enter a valid amount or 'all'");
        }
      }
      
      if (userData[userId].bank < withdrawAmount) {
        return message.reply(`❌ You don't have enough in bank! You have $${userData[userId].bank}`);
      }
      
      userData[userId].bank -= withdrawAmount;
      userData[userId].cash += withdrawAmount;
      saveData();
      
      const withdrawEmbed = new EmbedBuilder()
        .setTitle("🏦 Withdrawal Successful")
        .setDescription(
          `💵 **Withdrawn:** $${withdrawAmount}\n\n💵 **Cash:** $${userData[userId].cash}\n🏦 **Bank:** $${userData[userId].bank}\n💎 **Total:** $${userData[userId].cash + userData[userId].bank}`
        )
        .setColor("Blue");
      
      return message.reply({ embeds: [withdrawEmbed] });
    }

    // 💰 Give money command
    if (command === "!give" || command === "!send" || command === "!transfer") {
      const targetUser = message.mentions.users.first();
      const amount = args[2];
      
      if (!targetUser || !amount) {
        return message.reply("❌ Usage: `!give @user <amount>` or `!send @user <amount>` or `!transfer @user <amount>`");
      }
      
      if (targetUser.id === userId) {
        return message.reply("❌ You can't give money to yourself!");
      }
      
      if (targetUser.bot) {
        return message.reply("❌ You can't give money to bots!");
      }
      
      let giveAmount;
      
      if (amount.toLowerCase() === "all") {
        giveAmount = userData[userId].cash;
      } else {
        giveAmount = parseInt(amount);
        if (isNaN(giveAmount) || giveAmount <= 0) {
          return message.reply("❌ Please enter a valid amount or 'all'");
        }
      }
      
      if (userData[userId].cash < giveAmount) {
        return message.reply(`❌ You don't have enough cash! You have $${userData[userId].cash}`);
      }
      
      if (giveAmount === 0) {
        return message.reply("❌ You can't give $0!");
      }
      
      // Initialize target user data if they don't exist
      if (!userData[targetUser.id]) {
        userData[targetUser.id] = { cash: 1000, bank: 0 };
      }
      
      // Migrate target user's old balance if needed
      if (userData[targetUser.id].balance !== undefined) {
        userData[targetUser.id].cash = userData[targetUser.id].balance;
        userData[targetUser.id].bank = 0;
        delete userData[targetUser.id].balance;
      }
      
      // Transfer the money
      userData[userId].cash -= giveAmount;
      userData[targetUser.id].cash += giveAmount;
      saveData();
      
      const giveEmbed = new EmbedBuilder()
        .setTitle("💰 Money Transfer Successful")
        .setDescription(
          `💵 **Transferred:** $${giveAmount}\n` +
          `**From:** <@${userId}>\n` +
          `**To:** <@${targetUser.id}>\n\n` +
          `**Your remaining cash:** $${userData[userId].cash}`
        )
        .setColor("Green");
      
      return message.reply({ embeds: [giveEmbed] });
    }

    // Leaderboard command
    if (command === "!leaderboard" || command === "!lb") {
      const sub = args[1]?.toLowerCase() || "money";

      const categoryMap = {
        money: "money",
        bj: "blackjack",
        s: "slots",
        r: "roulette",
        rr: "russian",
      };

      const category = categoryMap[sub] || null;

      if (!category) {
        return message.reply(
          "❌ Invalid leaderboard type. Use:\n`!lb`, `!lb bj`, `!lb s`, `!lb r`, or `!lb rr`",
        );
      }

      let leaderboard = [];

      for (const [userId, data] of Object.entries(userData)) {
        let value = 0;

        if (category === "money") {
          // Calculate total wealth (cash + bank)
          const cash = data.cash || 0;
          const bank = data.bank || 0;
          const oldBalance = data.balance || 0; // For backwards compatibility
          value = cash + bank + oldBalance;
        } else {
          value = data.wins?.[category] || 0;
        }

        if (value > 0) {
          leaderboard.push({ userId, value });
        }
      }

      // Sort leaderboard
      leaderboard.sort((a, b) => b.value - a.value);

      if (leaderboard.length === 0) {
        return message.reply("❌ No data available for this leaderboard!");
      }

      // Create leaderboard message
      const top10 = leaderboard.slice(0, 10);
      let leaderboardMsg = `🏆 **${category.charAt(0).toUpperCase() + category.slice(1)} Leaderboard**\n\n`;

      for (let i = 0; i < top10.length; i++) {
        const rank = i + 1;
        const userId = top10[i].userId;
        const value = top10[i].value;

        let emoji;
        if (rank === 1) emoji = "🥇";
        else if (rank === 2) emoji = "🥈";
        else if (rank === 3) emoji = "🥉";
        else emoji = `${rank}.`;

        const displayValue = category === "money" ? `$${value}` : `${value} wins`;
        leaderboardMsg += `${emoji} <@${userId}> - ${displayValue}\n`;
      }

      // Show user's rank if not in top 10
      const userIndex = leaderboard.findIndex(entry => entry.userId === message.author.id);
      if (userIndex > 9) {
        const userRank = userIndex + 1;
        const userValue = leaderboard[userIndex].value;
        const displayValue = category === "money" ? `$${userValue}` : `${userValue} wins`;
        leaderboardMsg += `\n📍 **Your rank:** #${userRank} - ${displayValue}`;
      }

      return message.reply(leaderboardMsg);
    }

    // Daily reward command (if implemented)
    if (command === "!daily") {
      // Check if user has claimed daily reward recently
      const now = Date.now();
      const lastDaily = userData[userId].lastDaily || 0;
      const cooldown = 24 * 60 * 60 * 1000; // 24 hours in milliseconds
      
      if (now - lastDaily < cooldown) {
        const timeLeft = cooldown - (now - lastDaily);
        const hoursLeft = Math.floor(timeLeft / (60 * 60 * 1000));
        const minutesLeft = Math.floor((timeLeft % (60 * 60 * 1000)) / (60 * 1000));
        
        return message.reply(`⏰ You already claimed your daily reward! Come back in ${hoursLeft}h ${minutesLeft}m.`);
      }
      
      // Give daily reward
      const dailyAmount = 500 + Math.floor(Math.random() * 500); // 500-1000 random amount
      userData[userId].cash += dailyAmount;
      userData[userId].lastDaily = now;
      saveData();
      
      const dailyEmbed = new EmbedBuilder()
        .setTitle("🎁 Daily Reward Claimed!")
        .setDescription(`You received **$${dailyAmount}**!\n\n💵 **Your cash:** $${userData[userId].cash}`)
        .setColor("Gold")
        .setFooter({ text: "Come back tomorrow for another reward!" });
      
      return message.reply({ embeds: [dailyEmbed] });
    }

    // Weekly reward command (if implemented)
    if (command === "!weekly") {
      // Check if user has claimed weekly reward recently
      const now = Date.now();
      const lastWeekly = userData[userId].lastWeekly || 0;
      const cooldown = 7 * 24 * 60 * 60 * 1000; // 7 days in milliseconds
      
      if (now - lastWeekly < cooldown) {
        const timeLeft = cooldown - (now - lastWeekly);
        const daysLeft = Math.floor(timeLeft / (24 * 60 * 60 * 1000));
        const hoursLeft = Math.floor((timeLeft % (24 * 60 * 60 * 1000)) / (60 * 60 * 1000));
        
        return message.reply(`⏰ You already claimed your weekly reward! Come back in ${daysLeft}d ${hoursLeft}h.`);
      }
      
      // Give weekly reward
      const weeklyAmount = 2500 + Math.floor(Math.random() * 2500); // 2500-5000 random amount
      userData[userId].cash += weeklyAmount;
      userData[userId].lastWeekly = now;
      saveData();
      
      const weeklyEmbed = new EmbedBuilder()
        .setTitle("🎁 Weekly Reward Claimed!")
        .setDescription(`You received **$${weeklyAmount}**!\n\n💵 **Your cash:** $${userData[userId].cash}`)
        .setColor("Purple")
        .setFooter({ text: "Come back next week for another reward!" });
      
      return message.reply({ embeds: [weeklyEmbed] });
    }

    // If command doesn't match any economy command, return false to continue processing
    return false;
  }
};
