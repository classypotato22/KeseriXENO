const { EmbedBuilder } = require("discord.js");

module.exports = {
  name: 'admin',
  description: 'Admin commands for bot management',
  category: 'admin',

  async execute(message, args, client, { shopSystem, itemCreationSessions, userData, saveData, updateLeaderboardForUser }) {
    const command = args[0]?.toLowerCase();
    const userId = message.author.id;
    const guildId = message.guild?.id;

    // Guard: admin commands require guild context
    if (!message.guild || !message.member) return false;

    // List of admin-only commands this module handles
    const adminCommands = [
      '!rolediag', '!fixroleids', '!addmoney', '!am',
      '!setminbet', '!setmaxbet', '!pausegames', '!pause',
      '!resumegames', '!resume', '!resetuser', '!reset',
      '!wipeeconomy', '!serversettings', '!settings'
    ];

    // Only process if this is an admin command - check BEFORE permission
    if (!adminCommands.includes(command)) {
      return false; // Not an admin command, let other handlers process
    }

    // Check if user is server owner or has admin permissions - only for admin commands
    const isAdmin = message.guild.ownerId === userId || message.member.permissions?.has('Administrator');

    if (!isAdmin) {
      return message.reply("🚫 You don't have permission to use this command. Only admins can use administrative commands.");
    }

    // Helper function to extract role ID from Discord mention format
    function extractRoleId(input) {
      if (!input) return null;
      if (typeof input !== 'string') return input;

      // Remove any whitespace
      input = input.trim();

      // If it's just a number (role ID), return it
      if (/^\d{17,19}$/.test(input)) {
        return input;
      }

      // Extract from <@&roleId> format
      const match = input.match(/<@&(\d{17,19})>/);
      if (match) {
        return match[1];
      }

      // If no pattern matches, return the original input
      return input;
    }

    // 🔍 Diagnostic command for role issues (admin permission verified above)
    if (command === "!rolediag") {
      const botMember = message.guild.members.me;
      const botPerms = botMember.permissions;
      const botRoles = botMember.roles.cache;

      let diagMessage = "**🔍 Bot Role Diagnostic**\n\n";
      diagMessage += `**Bot Permissions:**\n`;
      diagMessage += `• Manage Roles: ${botPerms.has('ManageRoles') ? '✅' : '❌'}\n`;
      diagMessage += `• Administrator: ${botPerms.has('Administrator') ? '✅' : '❌'}\n\n`;

      diagMessage += `**Bot Roles:**\n`;
      botRoles.forEach(role => {
        if (role.name !== '@everyone') {
          diagMessage += `• ${role.name} (Position: ${role.position})\n`;
        }
      });

      diagMessage += `\n**Highest Role:** ${botMember.roles.highest.name} (Position: ${botMember.roles.highest.position})\n`;

      // Check shop items with roles
      diagMessage += `\n**Shop Items with Roles:**\n`;
      for (let [itemName, item] of Object.entries(shopSystem.shop)) {
        if (item.role_given || item.role_removed) {
          diagMessage += `\n📦 **${itemName}:**\n`;
          if (item.role_given) {
            const roleToGive = message.guild.roles.cache.get(item.role_given);
            diagMessage += `  • Gives: ${roleToGive ? `${roleToGive.name} (Pos: ${roleToGive.position})` : `Unknown Role (ID: ${item.role_given})`}\n`;
          }
          if (item.role_removed) {
            const roleToRemove = message.guild.roles.cache.get(item.role_removed);
            diagMessage += `  • Removes: ${roleToRemove ? `${roleToRemove.name} (Pos: ${roleToRemove.position})` : `Unknown Role (ID: ${item.role_removed})`}\n`;
          }
        }
      }

      return message.reply(diagMessage);
    }

    // 🔧 Fix corrupted role IDs in shop items (admin permission verified above)
    if (command === "!fixroleids") {
      let fixedCount = 0;
      let fixedItems = [];

      for (let [itemName, item] of Object.entries(shopSystem.shop)) {
        let itemFixed = false;

        // Fix role_given
        if (item.role_given && typeof item.role_given === 'string') {
          const cleanRoleId = extractRoleId(item.role_given);
          if (cleanRoleId !== item.role_given) {
            shopSystem.setRoleGiven(itemName, cleanRoleId);
            itemFixed = true;
          }
        }

        // Fix role_removed
        if (item.role_removed && typeof item.role_removed === 'string') {
          const cleanRoleId = extractRoleId(item.role_removed);
          if (cleanRoleId !== item.role_removed) {
            shopSystem.setRoleRemoved(itemName, cleanRoleId);
            itemFixed = true;
          }
        }

        // Fix role_required
        if (item.role_required && typeof item.role_required === 'string') {
          const cleanRoleId = extractRoleId(item.role_required);
          if (cleanRoleId !== item.role_required) {
            shopSystem.setRoleRequired(itemName, cleanRoleId);
            itemFixed = true;
          }
        }

        if (itemFixed) {
          fixedCount++;
          fixedItems.push(itemName);
        }
      }

      if (fixedCount > 0) {
        return message.reply(`🔧 Fixed corrupted role IDs in ${fixedCount} items: ${fixedItems.join(', ')}`);
      } else {
        return message.reply("✅ No corrupted role IDs found. All items are clean!");
      }
    }

    // NOTE: Shop commands (!additem, !edititem, !delitem, !setprice, !setstock, etc.)
    // have been moved to commands/admin/shopAdmin.js which uses MongoDB-backed storage.
    // Use those commands instead for persistent, guild-scoped shop management.

    // 💰 Add Money Command - admin permission verified above
    if (command === "!addmoney" || command === "!am") {
      const targetUser = message.mentions.users.first();
      const amount = parseInt(args[2]);

      if (!targetUser || isNaN(amount) || amount <= 0) {
        return message.reply("❌ Usage: `!addmoney @user <amount>` or `!am @user <amount>`");
      }

      // Initialize target user data if they don't exist
      if (!userData[targetUser.id]) {
        userData[targetUser.id] = { cash: 1000, bank: 0 };
      }

      // Migrate old balance if needed
      if (userData[targetUser.id].balance !== undefined) {
        userData[targetUser.id].cash = userData[targetUser.id].balance;
        userData[targetUser.id].bank = 0;
        delete userData[targetUser.id].balance;
      }

      // Add money to cash
      userData[targetUser.id].cash += amount;
      saveData();

      // Update leaderboard cache
      await updateLeaderboardForUser(guildId, targetUser.id);

      const addMoneyEmbed = new EmbedBuilder()
        .setTitle("💰 Money Added")
        .setDescription(
          `**Admin:** <@${userId}>\n` +
          `**Target:** <@${targetUser.id}>\n` +
          `**Amount Added:** $${amount}\n\n` +
          `**New Balance:**\n` +
          `💵 **Cash:** $${userData[targetUser.id].cash}\n` +
          `🏦 **Bank:** $${userData[targetUser.id].bank}\n` +
          `💎 **Total:** $${userData[targetUser.id].cash + userData[targetUser.id].bank}`
        )
        .setColor("Green");

      return message.reply({ embeds: [addMoneyEmbed] });
    }

    // 🎰 Set Minimum Bet (server-wide) - admin permission verified above
    if (command === "!setminbet") {
      const amount = parseInt(args[1]);

      if (isNaN(amount) || amount < 0) {
        return message.reply("❌ Usage: `!setminbet <amount>`\nExample: `!setminbet 10`");
      }

      // Store in userData under server settings (pseudo global)
      if (!userData.serverSettings) userData.serverSettings = {};
      if (!userData.serverSettings[message.guild.id]) userData.serverSettings[message.guild.id] = {};
      userData.serverSettings[message.guild.id].minBet = amount;
      saveData();

      return message.reply(`✅ Minimum bet set to **$${amount}** for this server.`);
    }

    // 🎰 Set Maximum Bet (server-wide) - admin permission verified above
    if (command === "!setmaxbet") {
      const amount = parseInt(args[1]);

      if (isNaN(amount) || amount < 1) {
        return message.reply("❌ Usage: `!setmaxbet <amount>`\nExample: `!setmaxbet 10000`\nUse `0` for no limit.");
      }

      if (!userData.serverSettings) userData.serverSettings = {};
      if (!userData.serverSettings[message.guild.id]) userData.serverSettings[message.guild.id] = {};
      userData.serverSettings[message.guild.id].maxBet = amount === 0 ? null : amount;
      saveData();

      return message.reply(`✅ Maximum bet set to **${amount === 0 ? 'No Limit' : '$' + amount}** for this server.`);
    }

    // ⏸️ Pause Games (server-wide) - admin permission verified above
    if (command === "!pausegames" || command === "!pause") {
      if (!userData.serverSettings) userData.serverSettings = {};
      if (!userData.serverSettings[message.guild.id]) userData.serverSettings[message.guild.id] = {};
      userData.serverSettings[message.guild.id].gamesPaused = true;
      saveData();

      return message.reply("⏸️ **Games are now PAUSED** on this server. Users cannot start new games until you run `!resumegames`.");
    }

    // ▶️ Resume Games (server-wide) - admin permission verified above
    if (command === "!resumegames" || command === "!resume") {
      if (!userData.serverSettings) userData.serverSettings = {};
      if (!userData.serverSettings[message.guild.id]) userData.serverSettings[message.guild.id] = {};
      userData.serverSettings[message.guild.id].gamesPaused = false;
      saveData();

      return message.reply("▶️ **Games are now ACTIVE** on this server. Users can play again!");
    }

    // 🔄 Reset User Balance - admin permission verified above
    if (command === "!resetuser" || command === "!reset") {
      const targetUser = message.mentions.users.first();

      if (!targetUser) {
        return message.reply("❌ Usage: `!resetuser @user`\nThis resets a user's balance to the default starting amount.");
      }

      // Reset to default
      userData[targetUser.id] = { cash: 1000, bank: 0 };
      saveData();

      await updateLeaderboardForUser(guildId, targetUser.id);

      return message.reply(`🔄 Reset <@${targetUser.id}>'s balance to the default ($1000 cash, $0 bank).`);
    }

    // 🗑️ Wipe Economy (Server Owner Only!)
    if (command === "!wipeeconomy") {
      // Only server owner can do this
      if (message.guild.ownerId !== userId) {
        return message.reply("🚫 Only the **server owner** can wipe the economy!");
      }

      // Require confirmation phrase
      const confirmPhrase = args.slice(1).join(' ');
      if (confirmPhrase !== "I UNDERSTAND THIS CANNOT BE UNDONE") {
        return message.reply(
          "⚠️ **DANGER ZONE**\n\n" +
          "This will reset ALL user balances on this server to default!\n\n" +
          "To confirm, type:\n" +
          "`!wipeeconomy I UNDERSTAND THIS CANNOT BE UNDONE`"
        );
      }

      // Get all guild members and reset their data
      let resetCount = 0;
      const guildMembers = await message.guild.members.fetch();

      for (const [memberId, member] of guildMembers) {
        if (userData[memberId] && !member.user.bot) {
          userData[memberId] = { cash: 1000, bank: 0 };
          resetCount++;
        }
      }

      saveData();

      return message.reply(`🗑️ **Economy wiped!** Reset ${resetCount} users to default balance.`);
    }

    // 📊 Server Settings Info - admin permission verified above
    if (command === "!serversettings" || command === "!settings") {
      const settings = userData.serverSettings?.[message.guild.id] || {};

      const embed = new EmbedBuilder()
        .setTitle("⚙️ Server Casino Settings")
        .addFields(
          { name: "🎰 Min Bet", value: `$${settings.minBet || 0}`, inline: true },
          { name: "🎰 Max Bet", value: settings.maxBet ? `$${settings.maxBet}` : "No Limit", inline: true },
          { name: "⏸️ Games Paused", value: settings.gamesPaused ? "Yes" : "No", inline: true }
        )
        .setColor("Blue")
        .setFooter({ text: "Use !setminbet, !setmaxbet, !pausegames to modify" });

      return message.reply({ embeds: [embed] });
    }

    // If command doesn't match any admin command, return false to continue processing
    return false;
  }
};
