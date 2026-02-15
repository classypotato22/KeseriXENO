const { EmbedBuilder } = require("discord.js");

module.exports = {
  name: 'shop',
  description: 'Shop and inventory management commands',
  category: 'economy',
  
  async execute(message, args, client, { shopSystem, userData, saveData, handleRoleChanges, findMatchingItems, createItemSuggestionEmbed, extractRoleId, updateLeaderboardForUser, economy }) {
    const command = args[0].toLowerCase();
    const userId = message.author.id;

    // DM Guard - All shop commands require a guild context
    if (!message.guild) {
      return message.reply("❌ Shop commands can only be used in a server.");
    }

    const guildId = message.guild.id;

    // Guard: if shopSystem isn't loaded, treat as empty shop
    if (!shopSystem || !shopSystem.shop) {
      if (command === "!shop") {
        const emptyEmbed = new EmbedBuilder()
          .setTitle("🛍️ Server Shop")
          .setDescription("This server's shop is empty!\nAn admin can add items with `!additem`.")
          .setColor(0xf39c12)
          .setFooter({ text: "Use !additem to stock the shop" });
        return message.reply({ embeds: [emptyEmbed] });
      }
      return message.reply("❌ The shop is not set up yet. Ask an admin to add items with `!additem`.");
    }

    // 🛍️ View shop
    if (command === "!shop") {
      const availableItems = Object.entries(shopSystem.shop);

      if (availableItems.length === 0) {
        const emptyEmbed = new EmbedBuilder()
          .setTitle("🛍️ Server Shop")
          .setDescription("This server's shop is empty!\nAn admin can add items with `!additem`.")
          .setColor(0xf39c12)
          .setFooter({ text: "Use !additem to stock the shop" });
        return message.reply({ embeds: [emptyEmbed] });
      }

      let msg = "**🛒 Shop Items:**\n";
      for (let [item, info] of availableItems) {
        const stockText = info.stock_remaining === -1 ? "∞" : info.stock_remaining;
        const usableText = info.usable ? "🔧" : "";
        const sellableText = info.sellable ? "💰" : "";
        msg += `\n${info.icon} **${item}** – ${info.description}\n`;
        msg += `   💵 $${info.price} | 📦 Stock: ${stockText} ${usableText}${sellableText}`;
      }

      return message.reply(msg);
    }

    // 💳 Buy item
    if (command === "!buy") {
      const item = args.slice(1).join(" ");
      if (!item) return message.reply("❌ Usage: `!buy <item name>`");
      
      // Smart item detection
      const matchResult = findMatchingItems(item);
      
      if (matchResult.suggestions.length > 1) {
        const suggestionEmbed = createItemSuggestionEmbed(item, matchResult.suggestions, "!buy");
        return message.reply({ embeds: [suggestionEmbed] });
      }
      
      if (matchResult.suggestions.length === 1) {
        // Auto-select if only one match
        const selectedItem = matchResult.suggestions[0];
        const foundItem = shopSystem.findItemByName(selectedItem);
        
        if (!foundItem) return message.reply("❌ Item not found.");

        const price = foundItem.item.price;
        
        // Get balance from MongoDB (guild-scoped)
        const userBalance = await economy.getBalance(guildId, userId);
        
        if (userBalance.cash < price) {
          return message.reply("💸 Not enough cash!");
        }

        const userTotalBalance = userBalance.cash + userBalance.bank;
        const userRoles = message.member.roles.cache;
        const result = shopSystem.buyItem(userId, selectedItem, userTotalBalance, userRoles, message.guild);
        
        if (!result.success) {
          return message.reply(result.message);
        }

        // Deduct cash using economy service (guild-scoped)
        await economy.deductCash(guildId, userId, price, 'shop_purchase');
        
        // Update leaderboard cache
        await updateLeaderboardForUser(guildId, userId);

        // Enhanced usable system handling
        if (result.immediateUse) {
          // Item with usable: false (immediate consumption)
          console.log(`Item "${foundItem.name}" has usable: false, applying effects immediately upon purchase`);
          
          await handleRoleChanges(message, result);
          
          // Show custom usage message if available
          let responseMessage = `✅ You bought **${foundItem.name}** for $${price} and its effects have been applied immediately!`;
          
          if (result.usageMessage) {
            responseMessage += `\n\n${result.usageMessage}`;
          }
          
          return message.reply(responseMessage);
          
        } else if (result.addToInventory && !result.collectibleOnly) {
          // Item with usable: true (goes to inventory for later use)
          console.log(`Item "${foundItem.name}" has usable: true, added to inventory. Use !use to apply effects.`);
          return message.reply(`✅ You bought **${foundItem.name}** for $${price}! Use \`!use ${foundItem.name}\` to apply its effects.`);
          
        } else if (result.collectibleOnly) {
          // Item with usable: null/undefined (collectible only)
          console.log(`Item "${foundItem.name}" is a collectible, added to inventory.`);
          return message.reply(`✅ You bought **${foundItem.name}** for $${price}! This item is now in your collection.`);
          
        } else {
          // Fallback message
          return message.reply(result.message);
        }
      }
      
      // No matches found
      return message.reply(`❌ No items found matching "${item}". Use \`!shop\` to see available items.`);
    }

    // 🎒 Inventory
    if (command === "!inventory") {
      // First, clean up expired items
      const expiredCount = shopSystem.removeExpiredItems();
      if (expiredCount > 0) {
        message.reply(`⏰ ${expiredCount} expired item(s) were removed from inventories.`);
      }
      
      const items = shopSystem.getInventory(userId);
      if (items.length === 0) return message.reply("📦 Your inventory is empty.");
      
      // Check for time-limited items and show expiration info
      const userItems = shopSystem.userItems[userId] || [];
      const itemsWithExpiry = userItems.map(itemEntry => {
        const itemName = typeof itemEntry === 'string' ? itemEntry : itemEntry.name;
        
        if (typeof itemEntry === 'object' && itemEntry.expiresAt) {
          const timeLeft = itemEntry.expiresAt - Date.now();
          if (timeLeft > 0) {
            const days = Math.floor(timeLeft / (24 * 60 * 60 * 1000));
            const hours = Math.floor((timeLeft % (24 * 60 * 60 * 1000)) / (60 * 60 * 1000));
            const minutes = Math.floor((timeLeft % (60 * 60 * 1000)) / (60 * 1000));
            
            let timeString = "";
            if (days > 0) timeString += `${days}d `;
            if (hours > 0) timeString += `${hours}h `;
            if (minutes > 0) timeString += `${minutes}m`;
            if (!timeString) timeString = "< 1m";
            
            return `${itemName} ⏰(${timeString.trim()})`;
          }
        }
        
        return itemName;
      }).filter(item => {
        // Filter out items that shouldn't show in inventory
        const itemName = item.includes('⏰') ? item.split(' ⏰')[0] : item;
        const foundItem = shopSystem.findItemByName(itemName);
        return foundItem && foundItem.item.usable !== false;
      });
      
      if (itemsWithExpiry.length === 0) return message.reply("📦 Your inventory is empty.");
      
      return message.reply(`🎒 **Your Inventory:**\n${itemsWithExpiry.join(", ")}\n\n*Items with ⏰ are time-limited and will expire.*`);
    }

    // 📋 Item Info / Preview
    if (command === "!iteminfo" || command === "!preview") {
      const itemName = args.slice(1).join(" ");
      if (!itemName) return message.reply(`❌ Usage: \`${command} <item name>\``);
      
      // Smart item detection
      const matchingItems = findMatchingItems(itemName, shopSystem.shop);
      
      if (matchingItems.length === 0) {
        return message.reply(`❌ No items found matching "${itemName}"!`);
      }
      
      if (matchingItems.length > 1) {
        const suggestionEmbed = createItemSuggestionEmbed(matchingItems, itemName, "Item Info", `Use the exact item name: ${command} <item name>`);
        return message.reply({ embeds: [suggestionEmbed] });
      }
      
      const actualItemName = matchingItems[0];
      const item = shopSystem.shop[actualItemName];

      // Determine item type based on properties
      let itemType = "Item";
      if (item.role_given || item.role_removed) {
        itemType = "Role Item";
      } else if (item.usable) {
        itemType = "Consumable";
      } else if (item.sellable) {
        itemType = "Collectible";
      }

      // Determine rarity based on price ranges
      let rarity = "Common";
      let rarityEmoji = "⚪";
      if (item.price >= 10000) {
        rarity = "Legendary";
        rarityEmoji = "🟡";
      } else if (item.price >= 5000) {
        rarity = "Epic";
        rarityEmoji = "🟣";
      } else if (item.price >= 1000) {
        rarity = "Rare";
        rarityEmoji = "🔵";
      } else if (item.price >= 500) {
        rarity = "Uncommon";
        rarityEmoji = "🟢";
      }

      // Access requirements
      let accessReqs = [];
      if (item.role_required) {
        const requiredRoles = Array.isArray(item.role_required) ? item.role_required : [item.role_required];
        const roleNames = requiredRoles.map(roleId => {
          const role = message.guild.roles.cache.get(roleId);
          return role ? role.name : 'Unknown Role';
        });
        accessReqs.push(`Role(s): ${roleNames.join(', ')}`);
      }
      if (item.required_balance > 0) accessReqs.push(`Balance: $${item.required_balance}`);
      const accessText = accessReqs.length > 0 ? accessReqs.join(", ") : "None";

      // Benefits
      let benefits = [];
      if (item.role_given) {
        const givenRoles = Array.isArray(item.role_given) ? item.role_given : [item.role_given];
        const roleNames = givenRoles.map(roleId => {
          const role = message.guild.roles.cache.get(roleId);
          return role ? role.name : 'Unknown Role';
        });
        benefits.push(`Grants: ${roleNames.join(', ')}`);
      }
      if (item.role_removed) {
        const removedRoles = Array.isArray(item.role_removed) ? item.role_removed : [item.role_removed];
        const roleNames = removedRoles.map(roleId => {
          const role = message.guild.roles.cache.get(roleId);
          return role ? role.name : 'Unknown Role';
        });
        benefits.push(`Removes: ${roleNames.join(', ')}`);
      }
      if (item.usable) benefits.push("Can be consumed");
      if (item.sellable) benefits.push(`Sellable for $${Math.floor(item.price * 0.75)}`);
      const benefitsText = benefits.length > 0 ? benefits.join("\n") : "None";

      // Usage message
      let usageMessage = "This item has no special usage.";
      
      // Check if there's a custom usage message
      if (item.usage_message) {
        usageMessage = item.usage_message;
      } else {
        // Generate default usage message based on item properties
        if (item.usable === true && item.role_given) {
          usageMessage = `Use this item to gain the benefits listed above. Type \`!use ${actualItemName}\` to consume it.`;
        } else if (item.usable === true) {
          usageMessage = `This is a consumable item. Type \`!use ${actualItemName}\` to use it.`;
        } else if (item.usable === false) {
          usageMessage = `This item is consumed immediately upon purchase and applies its effects right away.`;
        } else if (item.sellable) {
          usageMessage = `This is a collectible item. You can refund it with \`!refund ${actualItemName}\` for 75% of its value, or trade it with other users using \`!sell @user ${actualItemName}\`.`;
        }
      }

      // Enhanced usable status text
      let usableText = "❌ No";
      if (item.usable === true) {
        usableText = "📦 Goes to inventory";
      } else if (item.usable === false) {
        usableText = "⚡ Immediate use";
      }

      const embed = new EmbedBuilder()
        .setTitle(`${item.icon} ${actualItemName}`)
        .setDescription(`**${item.description}**\n\n${usageMessage}`)
        .addFields(
          { name: "💵 Price", value: `$${item.price.toLocaleString()}`, inline: true },
          { name: "🏷️ Type", value: itemType, inline: true },
          { name: `${rarityEmoji} Rarity`, value: rarity, inline: true },
          { name: "📦 Stock", value: item.stock_remaining === -1 ? "∞ Unlimited" : item.stock_remaining.toString(), inline: true },
          { name: "💱 Tradable", value: item.sellable ? "✅ Yes" : "❌ No", inline: true },
          { name: "🔧 Usable", value: usableText, inline: true },
          { name: "⏰ Time Limited", value: item.time_limited ? `⚠️ Expires in ${item.time_duration || 'Unknown'}` : "♾️ Permanent", inline: true },
          { name: "🎫 Access Requirements", value: accessText, inline: false },
          { name: "🎁 Benefits & Offers", value: benefitsText, inline: false }
        )
        .setColor(item.price >= 10000 ? 0xFFD700 : item.price >= 5000 ? 0x800080 : item.price >= 1000 ? 0x0000FF : item.price >= 500 ? 0x00FF00 : 0x808080)
        .setFooter({ text: `Use !buy ${actualItemName} to purchase this item` });

      return message.reply({ embeds: [embed] });
    }

    // 🔧 Use item
    if (command === "!use") {
      const item = args.slice(1).join(" ");
      if (!item) return message.reply("❌ Usage: `!use <item name>`");
      
      console.log(`User ${message.author.tag} attempting to use item: ${item}`);
      
      // Check if user has inventory first
      if (!shopSystem.userItems[userId] || shopSystem.userItems[userId].length === 0) {
        return message.reply("❌ Your inventory is empty!");
      }
      
      // Smart item detection within user's inventory
      const userInventory = shopSystem.userItems[userId];
      const searchLower = item.toLowerCase().trim();
      
      // Find exact match first
      let actualItemName = userInventory.find(userItem => 
        userItem.toLowerCase() === searchLower
      );
      
      if (!actualItemName) {
        // Find items that start with search term
        const startsWith = userInventory.filter(userItem => 
          userItem.toLowerCase().startsWith(searchLower)
        );
        
        // Find items that contain search term
        const contains = userInventory.filter(userItem => 
          userItem.toLowerCase().includes(searchLower) && 
          !userItem.toLowerCase().startsWith(searchLower)
        );
        
        const suggestions = [...startsWith, ...contains];
        
        if (suggestions.length > 1) {
          const embed = new EmbedBuilder()
            .setTitle("🔍 Multiple Items Found in Inventory")
            .setDescription(`Found multiple items matching "${item}" in your inventory:`)
            .setColor(0x3498db)
            .setFooter({ text: "Use the exact item name: !use <item name>" });
          
          const itemList = suggestions.map((userItem, index) => {
            const itemData = shopSystem.shop[userItem];
            const icon = itemData?.icon || "📦";
            return `${index + 1}. ${icon} **${userItem}**`;
          }).join('\n');
          
          embed.addFields({ name: "📋 Your Items:", value: itemList, inline: false });
          return message.reply({ embeds: [embed] });
        }
        
        if (suggestions.length === 1) {
          actualItemName = suggestions[0];
        }
      }
      
      if (!actualItemName) {
        return message.reply(`❌ You don't have "${item}" in your inventory! Use \`!inventory\` to see your items.`);
      }
      
      // Get the shop item data to check role requirements
      const foundItem = shopSystem.findItemByName(actualItemName);
      if (!foundItem || !foundItem.item.usable) {
        return message.reply("❌ This item cannot be used!");
      }
      
      const itemData = foundItem.item;
      
      // Check role requirements
      if (itemData.role_required) {
        const requiredRoles = Array.isArray(itemData.role_required) ? itemData.role_required : [itemData.role_required];
        const missingRoles = [];
        
        for (const roleId of requiredRoles) {
          const cleanRoleId = extractRoleId(roleId);
          const requiredRole = message.guild.roles.cache.get(cleanRoleId);
          
          if (requiredRole) {
            const hasRequiredRole = message.member.roles.cache.has(cleanRoleId);
            console.log(`User has required role ${requiredRole.name}: ${hasRequiredRole}`);
            
            if (!hasRequiredRole) {
              missingRoles.push(requiredRole.name);
            }
          } else {
            console.error(`Required role with ID ${cleanRoleId} not found`);
            missingRoles.push(`Unknown Role (${cleanRoleId})`);
          }
        }
        
        if (missingRoles.length > 0) {
          const roleText = missingRoles.length === 1 ? 'role' : 'roles';
          return message.reply(`❌ You need the **${missingRoles.join(', ')}** ${roleText} to use this item!`);
        }
      }
      
      // Use the item
      const userRoles = message.member.roles.cache;
      const result = shopSystem.useItem(userId, actualItemName, userRoles, message.guild);
      
      if (!result.success) {
        return message.reply(result.message);
      }

      // Handle role changes
      await handleRoleChanges(message, result);
      
      // Show custom usage message if available
      let responseMessage = `✅ Used **${actualItemName}**!`;
      
      if (result.usageMessage) {
        responseMessage += `\n\n${result.usageMessage}`;
      }
      
      return message.reply(responseMessage);
    }

    // If command doesn't match any shop command, return false to continue processing
    return false;
  }
};
