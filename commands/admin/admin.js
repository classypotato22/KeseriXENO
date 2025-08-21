const { EmbedBuilder } = require("discord.js");

module.exports = {
  name: 'admin',
  description: 'Admin commands for bot management',
  category: 'admin',
  
  async execute(message, args, client, { shopSystem, chickenFightEnabled, itemCreationSessions, userChickens, saveChickenData }) {
    const command = args[0].toLowerCase();
    const userId = message.author.id;
    const isAdmin = message.author.id === "1391332039952830548";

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

    // 🔍 Diagnostic command for role issues
    if (command === "!rolediag" && isAdmin) {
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

    // 🔧 Fix corrupted role IDs in shop items
    if (command === "!fixroleids" && isAdmin) {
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

    // Add Item Command
    if (command === "!additem") {
      if (!isAdmin)
        return message.reply("🚫 You don't have permission to use this command.");

      // Start interactive item creation process
      const sessionId = `${userId}-${Date.now()}`;
      itemCreationSessions.set(sessionId, {
        userId: userId,
        channelId: message.channel.id,
        currentStep: 0,
        data: {},
        messageId: null
      });

      const embed = new EmbedBuilder()
        .setTitle("🛍️ Interactive Item Creation")
        .setDescription("Let's create a new shop item! I'll ask you for each property step by step.\n\n**Step 1/14: Item Name**\nPlease provide the name for your item:")
        .setColor(0x00AE86)
        .setFooter({ text: "Type 'cancel' to stop or 'back' to go to previous step" });

      const sentMessage = await message.reply({ embeds: [embed] });
      itemCreationSessions.get(sessionId).messageId = sentMessage.id;
      
      // Set timeout to clean up session after 5 minutes
      setTimeout(() => {
        if (itemCreationSessions.has(sessionId)) {
          itemCreationSessions.delete(sessionId);
        }
      }, 300000);
    }

    // Delete Item Command
    if (command === "!delitem" && isAdmin) {
      const name = args[1];
      if (!shopSystem.shop[name]) return message.reply("❌ Item not found.");
      
      // Prevent deletion of chicken item
      if (name.toLowerCase() === "chicken") {
        return message.reply("❌ The **Chicken** item cannot be deleted! It's part of the chicken fighting system.\nUse `!disablechickenfight` to disable chicken fighting and hide the item from the shop.");
      }
      
      shopSystem.deleteItem(name);
      return message.reply(`🗑️ Deleted **${name}** from the shop.`);
    }

    // Set Price Command
    if (command === "!setprice" && isAdmin) {
      const name = args[1];
      const newPrice = parseInt(args[2]);
      if (!shopSystem.shop[name]) return message.reply("❌ Item not found.");
      if (isNaN(newPrice)) return message.reply("❌ Invalid price.");
      shopSystem.setPrice(name, newPrice);
      return message.reply(`💵 Updated price of **${name}** to $${newPrice}`);
    }

    // Edit Description Command
    if (command === "!editdesc" && isAdmin) {
      const [name, newDesc] = message.content
        .slice(10)
        .split("|")
        .map((s) => s.trim());
      if (!shopSystem.shop[name]) return message.reply("❌ Item not found.");
      shopSystem.editDescription(name, newDesc);
      return message.reply(`📝 Updated description of **${name}**`);
    }

    // Set Stock Command
    if (command === "!setstock" && isAdmin) {
      const name = args[1];
      const newStock = parseInt(args[2]);
      if (!shopSystem.shop[name]) return message.reply("❌ Item not found.");
      if (isNaN(newStock)) return message.reply("❌ Invalid stock amount.");
      shopSystem.setStock(name, newStock);
      return message.reply(`📦 Updated stock of **${name}** to ${newStock === -1 ? 'Unlimited' : newStock}`);
    }

    // Set Icon Command
    if (command === "!seticon" && isAdmin) {
      const name = args[1];
      const newIcon = args[2];
      if (!shopSystem.shop[name]) return message.reply("❌ Item not found.");
      if (!newIcon) return message.reply("❌ Please provide an icon.");
      shopSystem.setIcon(name, newIcon);
      return message.reply(`🎨 Updated icon of **${name}** to ${newIcon}`);
    }

    // Set Usable Command
    if (command === "!setusable" && isAdmin) {
      const name = args[1];
      const usable = args[2]?.toLowerCase() === 'true';
      if (!shopSystem.shop[name]) return message.reply("❌ Item not found.");
      shopSystem.setUsable(name, usable);
      return message.reply(`⚙️ Updated **${name}** usable status to ${usable ? 'True' : 'False'}`);
    }

    // Set Sellable Command
    if (command === "!setsellable" && isAdmin) {
      const name = args[1];
      const sellable = args[2]?.toLowerCase() === 'true';
      if (!shopSystem.shop[name]) return message.reply("❌ Item not found.");
      shopSystem.setSellable(name, sellable);
      return message.reply(`💰 Updated **${name}** sellable status to ${sellable ? 'True' : 'False'}`);
    }

    // Edit Item Command (full item editor)
    if (command === "!edititem" && isAdmin) {
      const itemName = args[1];
      if (!shopSystem.shop[itemName]) {
        return message.reply("❌ Item not found in shop.");
      }

      const item = shopSystem.shop[itemName];
      const embed = new EmbedBuilder()
        .setTitle(`🛠️ Edit Item: ${itemName}`)
        .setDescription(`Current item details:`)
        .addFields(
          { name: "📝 Description", value: item.description || "None", inline: false },
          { name: "💰 Price", value: `$${item.price}`, inline: true },
          { name: "🎨 Icon", value: item.icon || "None", inline: true },
          { name: "📦 Stock", value: item.stock === -1 ? "Unlimited" : item.stock.toString(), inline: true },
          { name: "⚙️ Usable", value: item.usable ? "Yes" : "No", inline: true },
          { name: "💸 Sellable", value: item.sellable ? "Yes" : "No", inline: true },
          { name: "🏷️ Role Required", value: item.role_required ? `<@&${item.role_required}>` : "None", inline: true },
          { name: "➕ Role Given", value: item.role_given ? `<@&${item.role_given}>` : "None", inline: true },
          { name: "➖ Role Removed", value: item.role_removed ? `<@&${item.role_removed}>` : "None", inline: true },
          { name: "💵 Balance Required", value: `$${item.balance_required || 0}`, inline: true }
        )
        .setColor(0x00AE86)
        .setFooter({ text: "Use specific commands like !setprice, !editdesc, etc. to modify properties" });

      return message.reply({ embeds: [embed] });
    }

    // Chicken Fight Enable Commands
    if ((command === "!enablechickenfight" || (command === "!enable" && (args[1] === "cf" || args[1] === "chickenfight"))) && isAdmin) {
      chickenFightEnabled[message.guild.id] = true;
      
      // Always ensure chicken item exists in shop when enabled
      shopSystem.addItem(
        "Chicken", 
        "A fighting chicken! Max 3 per player. Each chicken can fight 6 times before dying. Stats are randomly generated on purchase.", 
        100, // Default price - admin can change
        "🐔", 
        -1, // Unlimited stock by default - admin can change
        false, // Not usable (special handling)
        true, // Sellable/tradeable
        null, // No role required
        null, // No role given
        null, // No role removed
        0, // No balance requirement
        false, // Not time limited
        null, // No time duration
        null // No usage message
      );
      
      console.log("🐔 Chicken fighting enabled and item added to shop");
      
      return message.reply("🐔 ✅ Chicken fighting has been **ENABLED** in this server!\n\nPlayers can now:\n• Buy chickens from the shop with `!buy Chicken` or `!cf <amount>`\n• Fight other players' chickens with `!chickenfight @user <chicken1> vs <chicken2>`\n• Use `!chickenstats <chicken>` and `!chickens` to manage their chickens\n\n**Admin Controls:**\n• `!setprice Chicken <amount>` - Change chicken price\n• `!setstock Chicken <amount>` - Set stock limit (-1 for unlimited)\n• `!disablechickenfight` or `!disable cf` - Disable chicken fighting");
    }

    // Chicken Fight Disable Commands
    if ((command === "!disablechickenfight" || (command === "!disable" && (args[1] === "cf" || args[1] === "chickenfight"))) && isAdmin) {
      chickenFightEnabled[message.guild.id] = false;
      
      return message.reply("🐔 ❌ Chicken fighting has been **DISABLED** in this server!\n\nThe Chicken item is now hidden from the shop. Existing chickens will remain in player inventories but cannot be used to fight.\n\n**To re-enable:** Use `!enablechickenfight` or `!enable cf`");
    }

    // Debug Shop Command
    if (command === "!debugshop" && isAdmin) {
      const shopItems = Object.keys(shopSystem.shop);
      const hasChicken = shopSystem.shop["Chicken"] ? "✅ EXISTS" : "❌ MISSING";
      const chickenEnabled = chickenFightEnabled[message.guild.id] ? "✅ ENABLED" : "❌ DISABLED";
      
      return message.reply(`**🔍 Shop Debug Info:**\n\n**Total Items:** ${shopItems.length}\n**Items:** ${shopItems.join(', ') || 'None'}\n\n**Chicken Item:** ${hasChicken}\n**Chicken Fighting:** ${chickenEnabled}\n\n*Use this to troubleshoot chicken fighting issues.*`);
    }

    // If command doesn't match any admin command, return false to continue processing
    return false;
  }
};
