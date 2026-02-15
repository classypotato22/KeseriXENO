const { EmbedBuilder } = require("discord.js");
const db = require("../../utils/db");
const dal = require("../../utils/dal");
const GuildConfig = require("../../models/GuildConfig");
const Balance = require("../../web/models/Balance");

module.exports = {
  name: 'economy',
  description: 'Economy and money management commands',
  category: 'economy',

  async execute(message, args, client, { userData, saveData, economy, updateLeaderboardForUser, leaderboardCache }) {
    const command = args[0].toLowerCase();
    const userId = message.author.id;

    // DM Guard - All economy commands require a guild context
    if (!message.guild) {
      return message.reply("❌ Economy commands can only be used in a server.");
    }

    const guildId = message.guild.id;

    // Check if MongoDB is available
    const useMongo = db.isDbConnected();

    // 💰 Balance command
    if (command === "!balance" || command === "!bal") {
      // Check if user mentioned or user ID provided
      const mentionedUser = message.mentions.users.first();
      const targetUserId = mentionedUser ? mentionedUser.id : args[1];
      const targetUser = mentionedUser || (targetUserId ? await client.users.fetch(targetUserId).catch(() => null) : null);

      // Use target user if provided and exists, otherwise use command sender
      const checkUserId = targetUser ? targetUser.id : userId;
      const checkUsername = targetUser ? targetUser.username : message.author.username;

      // Get balance from MongoDB (guild-scoped)
      const balance = await economy.getBalance(guildId, checkUserId);
      const cash = balance.cash;
      const bank = balance.bank;
      const total = balance.total;

      // Create aligned three-column layout (text-only labels)
      const layout = `\`\`\`
Cash             Bank             Total
$${cash.toLocaleString().padEnd(14)}  $${bank.toLocaleString().padEnd(14)}  $${total.toLocaleString()}
\`\`\``;

      const balanceEmbed = new EmbedBuilder()
        .setTitle(`${checkUsername}'s Balance`)
        .setDescription(layout)
        .setColor("Gold")
        .setFooter({ text: "!dep <amount> to deposit | !wd <amount> to withdraw" });

      return message.reply({ embeds: [balanceEmbed] });
    }

    // 🏦 Deposit command
    if (command === "!dep" || command === "!deposit") {
      const amount = args[1];

      if (!amount) {
        return message.reply("❌ Usage: `!dep <amount>` or `!dep all`");
      }

      // Get current balance from MongoDB (guild-scoped)
      const currentBalance = await economy.getBalance(guildId, userId);

      let depositAmount;

      if (amount.toLowerCase() === "all") {
        depositAmount = currentBalance.cash;
      } else {
        depositAmount = parseInt(amount);
        if (isNaN(depositAmount) || depositAmount <= 0) {
          return message.reply("❌ Please enter a valid amount or 'all'");
        }
      }

      if (currentBalance.cash < depositAmount) {
        return message.reply(`❌ You don't have enough cash! You have $${currentBalance.cash}`);
      }

      // Deposit to MongoDB (guild-scoped)
      const result = await economy.deposit(guildId, userId, depositAmount);

      if (!result.success) {
        return message.reply(`❌ ${result.message}`);
      }

      // Update leaderboard cache
      await updateLeaderboardForUser(guildId, userId);

      const newCash = result.cash;
      const newBank = result.bank;
      const newTotal = newCash + newBank;

      // Create aligned three-column layout (text-only labels)
      const depositLayout = `\`\`\`
Cash             Bank             Total
$${newCash.toLocaleString().padEnd(14)}  $${newBank.toLocaleString().padEnd(14)}  $${newTotal.toLocaleString()}
\`\`\`\n**Deposited:** $${depositAmount.toLocaleString()}`;

      const depositEmbed = new EmbedBuilder()
        .setTitle("✅ Deposit Successful")
        .setDescription(depositLayout)
        .setColor("Green");

      return message.reply({ embeds: [depositEmbed] });
    }

    // 🏦 Withdraw command
    if (command === "!withdraw" || command === "!wd" || command === "!with" || command === "!w") {
      const amount = args[1];

      if (!amount) {
        return message.reply("❌ Usage: `!withdraw <amount>` or `!wd <amount>` or `!with <amount>` or `!w <amount>` or `!withdraw all`");
      }

      // Get current balance from MongoDB (guild-scoped)
      const currentBalance = await economy.getBalance(guildId, userId);

      let withdrawAmount;

      if (amount.toLowerCase() === "all") {
        withdrawAmount = currentBalance.bank;
      } else {
        withdrawAmount = parseInt(amount);
        if (isNaN(withdrawAmount) || withdrawAmount <= 0) {
          return message.reply("❌ Please enter a valid amount or 'all'");
        }
      }

      if (currentBalance.bank < withdrawAmount) {
        return message.reply(`❌ You don't have enough in bank! You have $${currentBalance.bank}`);
      }

      // Withdraw from MongoDB (guild-scoped)
      const result = await economy.withdraw(guildId, userId, withdrawAmount);

      if (!result.success) {
        return message.reply(`❌ ${result.message}`);
      }

      // Update leaderboard cache
      await updateLeaderboardForUser(guildId, userId);

      const newCash = result.cash;
      const newBank = result.bank;
      const newTotal = newCash + newBank;

      // Create aligned three-column layout (text-only labels)
      const withdrawLayout = `\`\`\`
Cash             Bank             Total
$${newCash.toLocaleString().padEnd(14)}  $${newBank.toLocaleString().padEnd(14)}  $${newTotal.toLocaleString()}
\`\`\`\n**Withdrawn:** $${withdrawAmount.toLocaleString()}`;

      const withdrawEmbed = new EmbedBuilder()
        .setTitle("✅ Withdrawal Successful")
        .setDescription(withdrawLayout)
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

      // Get current balance from MongoDB (guild-scoped)
      const currentBalance = await economy.getBalance(guildId, userId);

      let giveAmount;

      if (amount.toLowerCase() === "all") {
        giveAmount = currentBalance.cash;
      } else {
        giveAmount = parseInt(amount);
        if (isNaN(giveAmount) || giveAmount <= 0) {
          return message.reply("❌ Please enter a valid amount or 'all'");
        }
      }

      if (currentBalance.cash < giveAmount) {
        return message.reply(`❌ You don't have enough cash! You have $${currentBalance.cash}`);
      }

      if (giveAmount === 0) {
        return message.reply("❌ You can't give $0!");
      }

      // Transfer money via MongoDB (guild-scoped)
      const result = await economy.transfer(guildId, userId, targetUser.id, giveAmount);

      if (!result.success) {
        return message.reply(`❌ ${result.message}`);
      }

      // Update leaderboard cache for both users
      await updateLeaderboardForUser(guildId, userId);
      await updateLeaderboardForUser(guildId, targetUser.id);

      const giveEmbed = new EmbedBuilder()
        .setTitle("💰 Money Transfer Successful")
        .setDescription(
          `💵 **Transferred:** $${giveAmount}\n` +
          `**From:** <@${userId}>\n` +
          `**To:** <@${targetUser.id}>\n\n` +
          `**Your remaining cash:** $${result.fromCash}`
        )
        .setColor("Green");

      return message.reply({ embeds: [giveEmbed] });
    }

    // Leaderboard command (ALWAYS reads from MongoDB if available)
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

      // Get leaderboard from MongoDB (guild-scoped)
      const leaderboard = await leaderboardCache.getLeaderboard(guildId, category);

      if (!leaderboard || leaderboard.length === 0) {
        return message.reply("❌ No data available for this leaderboard!");
      }

      // Get top 10
      const top10 = leaderboard.slice(0, 10);

      // Build leaderboard entries (INSTANT - no fetching!)
      let leaderboardEntries = [];
      for (let i = 0; i < top10.length; i++) {
        const entry = top10[i];
        const rank = entry.rank;
        const lbUserId = entry.discordId || entry.userId; // MongoDB uses discordId
        const value = entry.value;

        // Always mention by ID (no fetch, survives username changes)
        const mention = `<@${lbUserId}>`;

        const displayValue = category === "money" ? `$${value.toLocaleString()}` : `${value.toLocaleString()} wins`;

        // Right-align the value with a fixed line width; ensure clear separation
        const rankStr = `#${rank}`;
        const LINE_WIDTH = 56; // tuned for Discord monospace readability
        const leftPart = `${rankStr}. ${mention}`;
        const computed = LINE_WIDTH - leftPart.length - displayValue.length;
        const padding = computed >= 10 ? computed : 10; // at least 10 spaces of separation
        const spaces = " ".repeat(Math.max(1, padding));

        const entryText = `${leftPart}${spaces}${displayValue}`;
        leaderboardEntries.push(entryText);
      }

      const categoryTitle = category === "money"
        ? "Server Money Leaderboard"
        : `${category.charAt(0).toUpperCase() + category.slice(1)} Leaderboard`;

      const leaderboardEmbed = new EmbedBuilder()
        .setTitle(`🏆 ${categoryTitle}`)
        .setDescription(leaderboardEntries.join("\n"))
        .setColor("Gold")
        .setFooter({ text: "📊 Live data from MongoDB" });

      return message.reply({ embeds: [leaderboardEmbed] });
    }

    // Daily reward command
    if (command === "!daily") {
      // Get user data from MongoDB (guild-scoped)
      const userDataDb = await economy.getUserData(guildId, userId);
      const now = Date.now();
      const lastDaily = userDataDb.lastDaily ? new Date(userDataDb.lastDaily).getTime() : 0;
      const cooldown = 24 * 60 * 60 * 1000; // 24 hours in milliseconds

      if (now - lastDaily < cooldown) {
        const timeLeft = cooldown - (now - lastDaily);
        const hoursLeft = Math.floor(timeLeft / (60 * 60 * 1000));
        const minutesLeft = Math.floor((timeLeft % (60 * 60 * 1000)) / (60 * 1000));

        return message.reply(`⏰ You already claimed your daily reward! Come back in ${hoursLeft}h ${minutesLeft}m.`);
      }

      // Give daily reward
      const dailyAmount = 500 + Math.floor(Math.random() * 500); // 500-1000 random amount
      await economy.addCash(guildId, userId, dailyAmount, 'daily');
      await economy.updateTimestamp(guildId, userId, 'lastDaily', new Date(now));

      // Update leaderboard cache
      await updateLeaderboardForUser(guildId, userId);

      const newBalance = await economy.getBalance(guildId, userId);

      const dailyEmbed = new EmbedBuilder()
        .setTitle("🎁 Daily Reward Claimed!")
        .setDescription(`You received **$${dailyAmount}**!\n\n💵 **Your cash:** $${newBalance.cash}`)
        .setColor("Gold")
        .setFooter({ text: "Come back tomorrow for another reward!" });

      return message.reply({ embeds: [dailyEmbed] });
    }

    // Weekly reward command
    if (command === "!weekly") {
      // Get user data from MongoDB (guild-scoped)
      const userDataDb = await economy.getUserData(guildId, userId);
      const now = Date.now();
      const lastWeekly = userDataDb.lastWeekly ? new Date(userDataDb.lastWeekly).getTime() : 0;
      const cooldown = 7 * 24 * 60 * 60 * 1000; // 7 days in milliseconds

      if (now - lastWeekly < cooldown) {
        const timeLeft = cooldown - (now - lastWeekly);
        const daysLeft = Math.floor(timeLeft / (24 * 60 * 60 * 1000));
        const hoursLeft = Math.floor((timeLeft % (24 * 60 * 60 * 1000)) / (60 * 60 * 1000));

        return message.reply(`⏰ You already claimed your weekly reward! Come back in ${daysLeft}d ${hoursLeft}h.`);
      }

      // Give weekly reward
      const weeklyAmount = 2500 + Math.floor(Math.random() * 2500); // 2500-5000 random amount
      await economy.addCash(guildId, userId, weeklyAmount, 'weekly');
      await economy.updateTimestamp(guildId, userId, 'lastWeekly', new Date(now));

      // Update leaderboard cache
      await updateLeaderboardForUser(guildId, userId);

      const newBalance = await economy.getBalance(guildId, userId);

      const weeklyEmbed = new EmbedBuilder()
        .setTitle("🎁 Weekly Reward Claimed!")
        .setDescription(`You received **$${weeklyAmount}**!\n\n💵 **Your cash:** $${newBalance.cash}`)
        .setColor("Purple")
        .setFooter({ text: "Come back next week for another reward!" });

      return message.reply({ embeds: [weeklyEmbed] });
    }

    // 💼 Work command
    if (command === "!work") {
      const userDataDb = await economy.getUserData(guildId, userId);
      const now = Date.now();
      const lastWork = userDataDb.lastWork ? new Date(userDataDb.lastWork).getTime() : 0;
      const cooldown = 60 * 60 * 1000; // 1 hour in milliseconds

      if (now - lastWork < cooldown) {
        const timeLeft = cooldown - (now - lastWork);
        const minutesLeft = Math.floor(timeLeft / (60 * 1000));

        return message.reply(`⏰ You're too tired to work! Come back in ${minutesLeft} minutes.`);
      }

      // Give work reward (small random payout)
      const workAmount = 100 + Math.floor(Math.random() * 201); // 100-300 random amount
      await economy.addCash(guildId, userId, workAmount, 'work');
      await economy.updateTimestamp(guildId, userId, 'lastWork', new Date(now));

      // Update leaderboard cache
      await updateLeaderboardForUser(guildId, userId);

      return message.reply(`💼 You worked a small job and earned $${workAmount}`);
    }

    // 🚨 Crime command
    if (command === "!crime") {
      const userDataDb = await economy.getUserData(guildId, userId);
      const now = Date.now();
      const lastCrime = userDataDb.lastCrime ? new Date(userDataDb.lastCrime).getTime() : 0;
      const cooldown = 2 * 60 * 60 * 1000; // 2 hours in milliseconds

      if (now - lastCrime < cooldown) {
        const timeLeft = cooldown - (now - lastCrime);
        const hoursLeft = Math.floor(timeLeft / (60 * 60 * 1000));
        const minutesLeft = Math.floor((timeLeft % (60 * 60 * 1000)) / (60 * 1000));

        return message.reply(`⏰ You need to lay low! Come back in ${hoursLeft}h ${minutesLeft}m.`);
      }

      // 50% success chance
      const success = Math.random() < 0.5;

      if (success) {
        const crimeAmount = 500 + Math.floor(Math.random() * 1001); // 500-1500 random amount
        await economy.addCash(guildId, userId, crimeAmount, 'crime');
        await economy.updateTimestamp(guildId, userId, 'lastCrime', new Date(now));

        // Update leaderboard cache
        await updateLeaderboardForUser(guildId, userId);

        return message.reply(`🚨 You pulled off a crime and earned $${crimeAmount}`);
      } else {
        const lossAmount = 200 + Math.floor(Math.random() * 401); // 200-600 random amount
        const currentBalance = await economy.getBalance(guildId, userId);
        const actualLoss = Math.min(lossAmount, currentBalance.cash);

        await economy.deductCash(guildId, userId, actualLoss, 'crime_failed');
        await economy.updateTimestamp(guildId, userId, 'lastCrime', new Date(now));

        // Update leaderboard cache
        await updateLeaderboardForUser(guildId, userId);

        return message.reply(`🚨 You got caught and lost $${actualLoss}`);
      }
    }

    // 🥷 Rob command
    if (command === "!rob") {
      const targetUser = message.mentions.users.first();

      if (!targetUser) {
        return message.reply("❌ Usage: `!rob @user`");
      }

      if (targetUser.id === userId) {
        return message.reply("❌ You can't rob yourself!");
      }

      if (targetUser.bot) {
        return message.reply("❌ You can't rob bots!");
      }

      const userDataDb = await economy.getUserData(guildId, userId);
      const now = Date.now();
      const lastRob = userDataDb.lastRob ? new Date(userDataDb.lastRob).getTime() : 0;
      const cooldown = 3 * 60 * 60 * 1000; // 3 hours in milliseconds

      if (now - lastRob < cooldown) {
        const timeLeft = cooldown - (now - lastRob);
        const hoursLeft = Math.floor(timeLeft / (60 * 60 * 1000));
        const minutesLeft = Math.floor((timeLeft % (60 * 60 * 1000)) / (60 * 1000));

        return message.reply(`⏰ You need to wait before robbing again! Come back in ${hoursLeft}h ${minutesLeft}m.`);
      }

      // Get target's balance from MongoDB (guild-scoped)
      const targetBalance = await economy.getBalance(guildId, targetUser.id);

      // Check minimum balance requirement
      const minBalance = 500;
      if (targetBalance.cash < minBalance) {
        return message.reply(`❌ ${targetUser.username} doesn't have enough cash to rob! (Minimum: $${minBalance})`);
      }

      // 35% success chance (lower than crime)
      const success = Math.random() < 0.35;

      if (success) {
        // Steal 20-40% of target's balance
        const stealPercentage = 0.2 + Math.random() * 0.2;
        const stolenAmount = Math.floor(targetBalance.cash * stealPercentage);

        await economy.deductCash(guildId, targetUser.id, stolenAmount, 'robbed');
        await economy.addCash(guildId, userId, stolenAmount, 'rob_success');
        await economy.updateTimestamp(guildId, userId, 'lastRob', new Date(now));

        // Update leaderboard cache for both users
        await updateLeaderboardForUser(guildId, userId);
        await updateLeaderboardForUser(guildId, targetUser.id);

        return message.reply(`🥷 You robbed ${targetUser} and stole $${stolenAmount}`);
      } else {
        const penalty = 300 + Math.floor(Math.random() * 401); // 300-700 random penalty
        const currentBalance = await economy.getBalance(guildId, userId);
        const actualPenalty = Math.min(penalty, currentBalance.cash);

        await economy.deductCash(guildId, userId, actualPenalty, 'rob_failed');
        await economy.updateTimestamp(guildId, userId, 'lastRob', new Date(now));

        // Update leaderboard cache
        await updateLeaderboardForUser(guildId, userId);

        // Notify target
        message.channel.send(`🚨 ${targetUser}, ${message.author.username} tried to rob you but failed!`);

        return message.reply(`🥷 You failed to rob ${targetUser} and paid $${actualPenalty} as penalty`);
      }
    }

    // 💸 Collect role income
    if (command === "!collect") {
      const config = await GuildConfig.findOne({ guildId });

      if (!config || !config.roleIncome || config.roleIncome.length === 0) {
        const noConfigEmbed = new EmbedBuilder()
          .setTitle("💸 Role Income")
          .setDescription("No role income has been configured for this server.")
          .setColor("Red");
        return message.reply({ embeds: [noConfigEmbed] });
      }

      // Find all role incomes the user qualifies for
      const memberRoles = message.member.roles.cache;
      const qualifyingIncomes = config.roleIncome.filter(ri => memberRoles.has(ri.roleId));

      if (qualifyingIncomes.length === 0) {
        const noRoleEmbed = new EmbedBuilder()
          .setTitle("💸 Role Income")
          .setDescription("You don't have any roles that earn income.\nCheck with an admin to see which roles have income configured.")
          .setColor("Red");
        return message.reply({ embeds: [noRoleEmbed] });
      }

      // Check cooldown using lastCollect timestamp directly from Balance model
      const balanceData = await Balance.getOrCreate(guildId, userId);
      const now = Date.now();
      const lastCollect = balanceData.lastCollect ? new Date(balanceData.lastCollect).getTime() : 0;

      // Use the shortest interval among qualifying roles as the cooldown
      const shortestInterval = Math.min(...qualifyingIncomes.map(ri => ri.interval));

      if (now - lastCollect < shortestInterval) {
        const timeLeft = shortestInterval - (now - lastCollect);
        const hoursLeft = Math.floor(timeLeft / (60 * 60 * 1000));
        const minutesLeft = Math.floor((timeLeft % (60 * 60 * 1000)) / (60 * 1000));
        const secondsLeft = Math.floor((timeLeft % (60 * 1000)) / 1000);

        let timeStr = "";
        if (hoursLeft > 0) timeStr += `${hoursLeft}h `;
        if (minutesLeft > 0) timeStr += `${minutesLeft}m `;
        if (secondsLeft > 0 && hoursLeft === 0) timeStr += `${secondsLeft}s`;

        const cooldownEmbed = new EmbedBuilder()
          .setTitle("⏰ Collection on Cooldown")
          .setDescription(`You already collected your role income!\nCome back in **${timeStr.trim()}**.`)
          .setColor("Orange");
        return message.reply({ embeds: [cooldownEmbed] });
      }

      // Calculate total payout from all qualifying roles
      let cashTotal = 0;
      let bankTotal = 0;
      const payoutLines = [];
      const currencySymbol = config.currencySymbol || '$';

      for (const ri of qualifyingIncomes) {
        const role = message.guild.roles.cache.get(ri.roleId);
        const roleName = role ? role.name : 'Unknown Role';

        if (ri.type === 'cash') {
          cashTotal += ri.amount;
        } else {
          bankTotal += ri.amount;
        }

        payoutLines.push(`${role ? `<@&${ri.roleId}>` : roleName} → ${currencySymbol}${ri.amount.toLocaleString()} (${ri.type})`);
      }

      // Apply the payouts directly via Balance model (same as roleIncomeScheduler)
      if (cashTotal > 0) {
        balanceData.cash += cashTotal;
      }
      if (bankTotal > 0) {
        balanceData.bank += bankTotal;
      }
      // Set lastCollect timestamp in the same save to avoid race conditions
      balanceData.lastCollect = new Date(now);
      await balanceData.save();

      // Update leaderboard cache
      await updateLeaderboardForUser(guildId, userId);

      const total = cashTotal + bankTotal;
      const collectEmbed = new EmbedBuilder()
        .setTitle("💸 Role Income Collected!")
        .setDescription(
          `You collected **${currencySymbol}${total.toLocaleString()}** from your roles!\n\n` +
          `**Breakdown:**\n${payoutLines.join('\n')}\n\n` +
          (cashTotal > 0 ? `💵 **Cash:** +${currencySymbol}${cashTotal.toLocaleString()}\n` : '') +
          (bankTotal > 0 ? `🏦 **Bank:** +${currencySymbol}${bankTotal.toLocaleString()}\n` : '') +
          `\n💰 **New Balance:** ${currencySymbol}${balanceData.cash.toLocaleString()} cash | ${currencySymbol}${balanceData.bank.toLocaleString()} bank`
        )
        .setColor("Green")
        .setFooter({ text: "Collect again after the cooldown!" })
        .setTimestamp();

      return message.reply({ embeds: [collectEmbed] });
    }

    // If command doesn't match any economy command, return false to continue processing
    return false;
  }
};
