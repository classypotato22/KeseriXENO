const { EmbedBuilder } = require("discord.js");

module.exports = {
  // Helper function to extract role ID from Discord mention format
  extractRoleId(input) {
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
  },

  // Smart item detection function
  findMatchingItems(searchTerm, shopItems = null) {
    if (!shopItems) {
      // If no shop items provided, this should be called from main index
      return { suggestions: [] };
    }
    
    const searchLower = searchTerm.toLowerCase().trim();
    const allItems = Object.keys(shopItems);
    
    // Find exact match first
    const exactMatch = allItems.find(item => 
      item.toLowerCase() === searchLower
    );
    
    if (exactMatch) {
      return { suggestions: [exactMatch] };
    }
    
    // Find items that start with search term
    const startsWith = allItems.filter(item => 
      item.toLowerCase().startsWith(searchLower)
    );
    
    // Find items that contain search term
    const contains = allItems.filter(item => 
      item.toLowerCase().includes(searchLower) && 
      !item.toLowerCase().startsWith(searchLower)
    );
    
    const suggestions = [...startsWith, ...contains];
    return { suggestions };
  },

  // Create item suggestion embed
  createItemSuggestionEmbed(searchTerm, suggestions, commandType = "command", description = null) {
    const embed = new EmbedBuilder()
      .setTitle("🔍 Multiple Items Found")
      .setDescription(description || `Found multiple items matching "${searchTerm}":`)
      .setColor(0x3498db)
      .setFooter({ text: `Use the exact item name: ${commandType} <item name>` });
    
    const itemList = suggestions.slice(0, 10).map((item, index) => {
      return `${index + 1}. **${item}**`;
    }).join('\n');
    
    embed.addFields({ name: "📋 Matching Items:", value: itemList, inline: false });
    
    if (suggestions.length > 10) {
      embed.addFields({ 
        name: "ℹ️ Note", 
        value: `Showing first 10 of ${suggestions.length} matches. Be more specific to narrow down results.`, 
        inline: false 
      });
    }
    
    return embed;
  },

  // Handle role changes for items
  async handleRoleChanges(message, result) {
    if (!result.roleChanges) return;
    
    try {
      // Add roles
      if (result.roleChanges.add && result.roleChanges.add.length > 0) {
        for (const roleId of result.roleChanges.add) {
          const role = message.guild.roles.cache.get(roleId);
          if (role && !message.member.roles.cache.has(roleId)) {
            await message.member.roles.add(role);
            console.log(`Added role ${role.name} to ${message.author.tag}`);
          }
        }
      }
      
      // Remove roles
      if (result.roleChanges.remove && result.roleChanges.remove.length > 0) {
        for (const roleId of result.roleChanges.remove) {
          const role = message.guild.roles.cache.get(roleId);
          if (role && message.member.roles.cache.has(roleId)) {
            await message.member.roles.remove(role);
            console.log(`Removed role ${role.name} from ${message.author.tag}`);
          }
        }
      }
    } catch (error) {
      console.error('Error handling role changes:', error);
      return message.reply("⚠️ There was an error applying role changes. Please contact an admin.");
    }
  },

  // Initialize user data if it doesn't exist
  initializeUserData(userData, userId) {
    if (!userData[userId]) {
      userData[userId] = { 
        cash: 1000, 
        bank: 0,
        wins: {
          blackjack: 0,
          slotmachine: 0,
          roulette: 0,
          russian: 0
        }
      };
      return true; // Data was initialized
    }
    
    // Migrate old balance system if needed
    if (userData[userId].balance !== undefined) {
      userData[userId].cash = userData[userId].balance;
      userData[userId].bank = 0;
      delete userData[userId].balance;
      return true; // Data was migrated
    }
    
    // Ensure wins object exists
    if (!userData[userId].wins) {
      userData[userId].wins = {
        blackjack: 0,
        slotmachine: 0,
        roulette: 0,
        russian: 0
      };
      return true; // Wins object was added
    }
    
    return false; // No changes made
  },

  // Check if user has sufficient permissions (admin check)
  isAdmin(userId) {
    return userId === "1391332039952830548";
  },

  // Format money with commas
  formatMoney(amount) {
    return amount.toLocaleString();
  },

  // Get random number between min and max (inclusive)
  randomBetween(min, max) {
    return Math.floor(Math.random() * (max - min + 1)) + min;
  },

  // Create progress bar
  createProgressBar(current, max, length = 10) {
    const filled = Math.floor((current / max) * length);
    const empty = length - filled;
    return '█'.repeat(filled) + '░'.repeat(empty);
  },

  // Parse time duration string (e.g., "1d", "2h", "30m")
  parseTimeDuration(duration) {
    if (!duration || typeof duration !== 'string') return null;
    
    const match = duration.match(/^(\d+)([dhm])$/i);
    if (!match) return null;
    
    const amount = parseInt(match[1]);
    const unit = match[2].toLowerCase();
    
    switch (unit) {
      case 'd':
        return amount * 24 * 60 * 60 * 1000; // days to milliseconds
      case 'h':
        return amount * 60 * 60 * 1000; // hours to milliseconds
      case 'm':
        return amount * 60 * 1000; // minutes to milliseconds
      default:
        return null;
    }
  },

  // Format time duration
  formatTimeDuration(milliseconds) {
    const days = Math.floor(milliseconds / (24 * 60 * 60 * 1000));
    const hours = Math.floor((milliseconds % (24 * 60 * 60 * 1000)) / (60 * 60 * 1000));
    const minutes = Math.floor((milliseconds % (60 * 60 * 1000)) / (60 * 1000));
    const seconds = Math.floor((milliseconds % (60 * 1000)) / 1000);
    
    let result = [];
    if (days > 0) result.push(`${days}d`);
    if (hours > 0) result.push(`${hours}h`);
    if (minutes > 0) result.push(`${minutes}m`);
    if (seconds > 0 && days === 0) result.push(`${seconds}s`);
    
    return result.join(' ') || '0s';
  },

  // Validate Discord ID format
  isValidDiscordId(id) {
    return /^\d{17,19}$/.test(id);
  },

  // Create error embed
  createErrorEmbed(title, description) {
    return new EmbedBuilder()
      .setTitle(`❌ ${title}`)
      .setDescription(description)
      .setColor(0xFF0000);
  },

  // Create success embed
  createSuccessEmbed(title, description) {
    return new EmbedBuilder()
      .setTitle(`✅ ${title}`)
      .setDescription(description)
      .setColor(0x00FF00);
  },

  // Create info embed
  createInfoEmbed(title, description) {
    return new EmbedBuilder()
      .setTitle(`ℹ️ ${title}`)
      .setDescription(description)
      .setColor(0x3498db);
  }
};
