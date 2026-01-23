/**
 * Shop Module (MongoDB-ONLY)
 * 
 * ALL shop and inventory data is stored in MongoDB.
 * NO JSON files. NO file system access.
 */

const mongoose = require('mongoose');

// ============================================================================
// MONGODB MODELS
// ============================================================================

// Shop Schema - stores items per guild
const shopSchema = new mongoose.Schema({
    guildId: { type: String, required: true, index: true },
    items: { type: Map, of: Object, default: new Map() }
}, { timestamps: true });

shopSchema.index({ guildId: 1 }, { unique: true });

const ShopModel = mongoose.models.ShopData || mongoose.model('ShopData', shopSchema);

// Inventory Schema - stores user inventories
const inventorySchema = new mongoose.Schema({
    discordId: { type: String, required: true, index: true },
    guildId: { type: String, required: true, index: true },
    items: [{
        name: String,
        purchasedAt: { type: Date, default: Date.now },
        expiresAt: Date
    }]
}, { timestamps: true });

inventorySchema.index({ discordId: 1, guildId: 1 }, { unique: true });

const InventoryModel = mongoose.models.Inventory || mongoose.model('Inventory', inventorySchema);

// ============================================================================
// IN-MEMORY CACHE (for backwards compatibility with sync API)
// Data is ALWAYS persisted to MongoDB
// ============================================================================

let shop = {};
let userItems = {};
let currentGuildId = null; // Track current guild context

// ============================================================================
// DATA LOADING/SAVING (MongoDB)
// ============================================================================

async function loadData(guildId = 'global') {
    if (mongoose.connection.readyState !== 1) {
        console.log('⚠️ MongoDB not connected, shop will initialize on first use');
        return;
    }

    try {
        currentGuildId = guildId;
        
        // Load shop data
        const shopDoc = await ShopModel.findOne({ guildId });
        if (shopDoc && shopDoc.items) {
            shop = Object.fromEntries(shopDoc.items);
        } else {
            shop = {};
        }

        // Load all inventories
        const inventories = await InventoryModel.find({ guildId });
        userItems = {};
        for (const inv of inventories) {
            userItems[inv.discordId] = inv.items.map(item => 
                item.expiresAt ? item : item.name
            );
        }

        console.log('✅ Shop data loaded from MongoDB');
    } catch (error) {
        console.error('❌ Error loading shop data:', error.message);
        shop = {};
        userItems = {};
    }
}

async function saveShopData() {
    if (mongoose.connection.readyState !== 1) {
        console.error('❌ Cannot save shop: MongoDB not connected');
        return;
    }

    try {
        const guildId = currentGuildId || 'global';
        await ShopModel.findOneAndUpdate(
            { guildId },
            { $set: { items: new Map(Object.entries(shop)) } },
            { upsert: true }
        );
    } catch (error) {
        console.error('❌ Error saving shop data:', error.message);
    }
}

async function saveInventoryData() {
    if (mongoose.connection.readyState !== 1) {
        console.error('❌ Cannot save inventory: MongoDB not connected');
        return;
    }

    try {
        const guildId = currentGuildId || 'global';
        const operations = Object.entries(userItems).map(([discordId, items]) => ({
            updateOne: {
                filter: { discordId, guildId },
                update: { 
                    $set: { 
                        items: items.map(item => 
                            typeof item === 'string' 
                                ? { name: item, purchasedAt: new Date() }
                                : item
                        )
                    } 
                },
                upsert: true
            }
        }));

        if (operations.length > 0) {
            await InventoryModel.bulkWrite(operations);
        }
    } catch (error) {
        console.error('❌ Error saving inventory data:', error.message);
    }
}

// Initialize on module load (will be empty until loadData is called)
// loadData() should be called when bot is ready with proper guild context;

function addItem(name, description, price, icon = "🔹", stockRemaining = -1, usable = false, sellable = true, roleRequired = null, roleGiven = null, roleRemoved = null, requiredBalance = 0, timeLimited = false, timeDuration = null, usageMessage = null) {
  shop[name] = { 
    name,
    description, 
    price,
    icon,
    stock_remaining: stockRemaining, // -1 means unlimited stock
    usable,
    sellable,
    role_required: roleRequired,
    role_given: roleGiven,
    role_removed: roleRemoved,
    required_balance: requiredBalance,
    time_limited: timeLimited,
    time_duration: timeDuration,
    usage_message: usageMessage
  };
  saveShopData(); // Save after adding item
}

function deleteItem(name) {
  delete shop[name];
  saveShopData(); // Save after deleting item
}

function setPrice(name, price) {
  if (shop[name]) {
    shop[name].price = price;
    saveShopData(); // Save after updating
  }
}

function setStock(name, stock) {
  if (shop[name]) {
    shop[name].stock_remaining = stock;
    saveShopData(); // Save after updating
  }
}

function setIcon(name, icon) {
  if (shop[name]) {
    shop[name].icon = icon;
    saveShopData(); // Save after updating
  }
}

function setUsable(name, usable) {
  if (shop[name]) {
    shop[name].usable = usable;
    saveShopData(); // Save after updating
  }
}

function setSellable(name, sellable) {
  if (shop[name]) {
    shop[name].sellable = sellable;
    saveShopData(); // Save after updating
  }
}

function setRoleRequired(name, roleId) {
  if (shop[name]) {
    shop[name].role_required = roleId;
    saveShopData(); // Save after updating
  }
}

function setRoleGiven(name, roleId) {
  if (shop[name]) {
    shop[name].role_given = roleId;
    saveShopData(); // Save after updating
  }
}

function setRoleRemoved(name, roleId) {
  if (shop[name]) {
    shop[name].role_removed = roleId;
    saveShopData(); // Save after updating
  }
}

function setRequiredBalance(name, balance) {
  if (shop[name]) {
    shop[name].required_balance = balance;
    saveShopData(); // Save after updating
  }
}

function editDescription(name, desc) {
  if (shop[name]) {
    shop[name].description = desc;
    saveShopData(); // Save after editing
  }
}

// Helper function to parse abbreviations for admin convenience
function parseAbbreviation(value) {
  if (typeof value !== 'string') return value;
  
  const lowerValue = value.toLowerCase().trim();
  
  // Boolean abbreviations
  if (lowerValue === 't' || lowerValue === 'true') return true;
  if (lowerValue === 'f' || lowerValue === 'false') return false;
  if (lowerValue === 'n' || lowerValue === 'none' || lowerValue === 'null') return null;
  
  // Number abbreviations
  if (lowerValue === 'unlimited' || lowerValue === 'inf' || lowerValue === 'infinite') return -1;
  
  // Try to parse as number
  const numValue = parseInt(value);
  if (!isNaN(numValue)) return numValue;
  
  // Return original value if no abbreviation matches
  return value;
}

// Helper function to parse time duration (1d, 1h, 1m, 1s)
function parseTimeDuration(timeString) {
  if (!timeString || timeString === 'none' || timeString === 'null') return null;
  
  const match = timeString.match(/^(\d+)([dhms])$/i);
  if (!match) return null;
  
  const amount = parseInt(match[1]);
  const unit = match[2].toLowerCase();
  
  const multipliers = {
    's': 1000,      // seconds to milliseconds
    'm': 60 * 1000, // minutes to milliseconds
    'h': 60 * 60 * 1000, // hours to milliseconds
    'd': 24 * 60 * 60 * 1000 // days to milliseconds
  };
  
  return amount * multipliers[unit];
}

// Function to check and remove expired items from user inventories
function removeExpiredItems() {
  const now = Date.now();
  let expiredCount = 0;
  
  for (const userId in userItems) {
    if (!userItems[userId]) continue;
    
    const originalLength = userItems[userId].length;
    
    // Filter out expired items
    userItems[userId] = userItems[userId].filter(itemEntry => {
      // Handle both string items (legacy) and object items (new format with expiry)
      if (typeof itemEntry === 'string') {
        return true; // Legacy items never expire
      }
      
      if (itemEntry.expiresAt && now > itemEntry.expiresAt) {
        console.log(`Removing expired item: ${itemEntry.name} from user ${userId}`);
        return false; // Remove expired item
      }
      
      return true; // Keep non-expired item
    });
    
    const newLength = userItems[userId].length;
    expiredCount += (originalLength - newLength);
  }
  
  if (expiredCount > 0) {
    console.log(`Removed ${expiredCount} expired items from inventories`);
    saveInventoryData();
  }
  
  return expiredCount;
}

function getInventory(userId) {
  if (!userItems[userId]) return [];
  
  // First, remove any expired items
  removeExpiredItems();
  
  // Filter out items that shouldn't appear in inventory
  const filteredItems = userItems[userId].filter(itemEntry => {
    // Handle both string items (legacy) and object items (new format)
    const itemName = typeof itemEntry === 'string' ? itemEntry : itemEntry.name;
    
    const foundItem = findItemByName(itemName);
    if (!foundItem) return false; // Remove items that no longer exist in shop
    
    const item = foundItem.item;
    // Only show items that are usable (true) or collectible (null/undefined)
    // Don't show items with usable: false (immediately consumed items)
    return item.usable !== false;
  });
  
  // Convert to simple item names for backward compatibility
  return filteredItems.map(itemEntry => 
    typeof itemEntry === 'string' ? itemEntry : itemEntry.name
  );
}

function buyItem(userId, itemName, userTotalBalance, userRoles, guild) {
  if (!userItems[userId]) userItems[userId] = [];
  
  const foundItem = findItemByName(itemName);
  if (!foundItem) return { success: false, message: "❌ Item not found!" };
  
  const { name: actualItemName, item } = foundItem;
  
  // Check required balance
  if (item.required_balance && userTotalBalance < item.required_balance) {
    return { success: false, message: `❌ You need at least $${item.required_balance} total balance to buy this item!` };
  }
  
  // Check required role(s)
  if (item.role_required) {
    const requiredRoles = Array.isArray(item.role_required) ? item.role_required : [item.role_required];
    const missingRoles = [];
    
    for (const roleId of requiredRoles) {
      const hasRequiredRole = userRoles.some(role => role.id === roleId);
      if (!hasRequiredRole) {
        const requiredRole = guild.roles.cache.get(roleId);
        const roleName = requiredRole ? requiredRole.name : `Unknown Role (${roleId})`;
        missingRoles.push(roleName);
      }
    }
    
    if (missingRoles.length > 0) {
      const roleText = missingRoles.length === 1 ? 'role' : 'roles';
      return { success: false, message: `❌ You need the **${missingRoles.join(', ')}** ${roleText} to buy this item!` };
    }
  }
  
  // Check stock
  if (item.stock_remaining !== -1) {
    if (item.stock_remaining <= 0) {
      return { success: false, message: "❌ Item is out of stock!" };
    }
    item.stock_remaining--;
    saveShopData(); // Save after stock change
  }

  // Enhanced usable logic:
  // - If usable is true: Item goes to inventory for later use
  // - If usable is false: Item is immediately consumed (no inventory)
  // - If usable is undefined/null: Item is not usable at all (no inventory, no consumption)
  
  if (item.usable === true) {
    // Item goes to inventory for later use
    let itemEntry = actualItemName;
    
    // Check if item has time limit
    if (item.time_limited && item.time_duration) {
      const durationMs = parseTimeDuration(item.time_duration);
      if (durationMs) {
        // Create item entry with expiration time
        itemEntry = {
          name: actualItemName,
          purchasedAt: Date.now(),
          expiresAt: Date.now() + durationMs
        };
      }
    }
    
    userItems[userId].push(itemEntry);
    saveInventoryData();
    
    let message = "✅ Item purchased and added to inventory! Use `!use " + actualItemName + "` to activate it.";
    if (item.time_limited && item.time_duration) {
      message += `\n⏰ **Warning:** This item will expire in ${item.time_duration}!`;
    }
    
    return { 
      success: true, 
      message: message,
      addToInventory: true
    };
  } else if (item.usable === false) {
    // Item is immediately consumed (not added to inventory)
    saveInventoryData(); // Save even though we're not adding to inventory
    
    return { 
      success: true, 
      message: "✅ Item purchased and immediately used!",
      roleToGive: item.role_given,
      roleToRemove: item.role_removed,
      usageMessage: item.usage_message,
      immediateUse: true
    };
  } else {
    // Item is not usable (collectible/tradeable only)
    let itemEntry = actualItemName;
    
    // Check if collectible item has time limit
    if (item.time_limited && item.time_duration) {
      const durationMs = parseTimeDuration(item.time_duration);
      if (durationMs) {
        itemEntry = {
          name: actualItemName,
          purchasedAt: Date.now(),
          expiresAt: Date.now() + durationMs
        };
      }
    }
    
    userItems[userId].push(itemEntry);
    saveInventoryData();
    
    let message = "✅ Item purchased and added to inventory! This item is a collectible.";
    if (item.time_limited && item.time_duration) {
      message += `\n⏰ **Warning:** This item will expire in ${item.time_duration}!`;
    }
    
    return { 
      success: true, 
      message: message,
      addToInventory: true,
      collectibleOnly: true
    };
  }
}

function useItem(userId, itemName) {
  if (!userItems[userId]) return { success: false, message: "❌ You don't have this item!" };
  
  // First, remove any expired items
  removeExpiredItems();
  
  // Find the actual item name in user's inventory (case-insensitive)
  let actualItemName = null;
  let itemIndex = -1;
  
  for (let i = 0; i < userItems[userId].length; i++) {
    const itemEntry = userItems[userId][i];
    const entryName = typeof itemEntry === 'string' ? itemEntry : itemEntry.name;
    
    if (entryName.toLowerCase() === itemName.toLowerCase()) {
      actualItemName = entryName;
      itemIndex = i;
      break;
    }
  }
  
  if (itemIndex === -1) return { success: false, message: "❌ You don't have this item!" };
  
  const foundItem = findItemByName(actualItemName);
  if (!foundItem) {
    return { success: false, message: "❌ Item not found in shop data!" };
  }
  
  const item = foundItem.item;
  
  // Enhanced usable check: only items with usable: true can be used from inventory
  if (item.usable !== true) {
    return { success: false, message: "❌ This item cannot be used!" };
  }
  
  // Don't remove item from inventory yet - let the main handler decide based on role assignment success
  return { 
    success: true, 
    message: `✅ You used **${actualItemName}**!`,
    roleToGive: item.role_given,
    roleToRemove: item.role_removed,
    usageMessage: item.usage_message,
    itemIndex: itemIndex,
    actualItemName: actualItemName
  };
}

function sellItem(userId, itemName) {
  if (!userItems[userId]) return { success: false, message: "❌ You don't have this item!" };
  
  // First, remove any expired items
  removeExpiredItems();
  
  // Find the actual item name in user's inventory (case-insensitive)
  let actualItemName = null;
  let itemIndex = -1;
  
  for (let i = 0; i < userItems[userId].length; i++) {
    const itemEntry = userItems[userId][i];
    const entryName = typeof itemEntry === 'string' ? itemEntry : itemEntry.name;
    
    if (entryName.toLowerCase() === itemName.toLowerCase()) {
      actualItemName = entryName;
      itemIndex = i;
      break;
    }
  }
  
  if (itemIndex === -1) return { success: false, message: "❌ You don't have this item!" };
  
  const foundItem = findItemByName(actualItemName);
  if (!foundItem || !foundItem.item.sellable) {
    return { success: false, message: "❌ This item cannot be sold!" };
  }
  
  // Remove item from inventory and return 75% of original price
  userItems[userId].splice(itemIndex, 1);
  saveInventoryData(); // Save after selling item
  const sellPrice = Math.floor(foundItem.item.price * 0.75);
  
  return { success: true, message: `✅ You sold **${actualItemName}** for $${sellPrice}!`, price: sellPrice };
}

function getItemInfo(itemName) {
  const foundItem = findItemByName(itemName);
  return foundItem ? foundItem.item : null;
}

// Helper function to find item by name (case-insensitive)
function findItemByName(searchName) {
  const searchLower = searchName.toLowerCase();
  
  // First try exact match
  if (shop[searchName]) {
    return { name: searchName, item: shop[searchName] };
  }
  
  // Then try case-insensitive match
  for (const [itemName, itemData] of Object.entries(shop)) {
    if (itemName.toLowerCase() === searchLower) {
      return { name: itemName, item: itemData };
    }
  }
  
  // Finally try partial match (contains)
  for (const [itemName, itemData] of Object.entries(shop)) {
    if (itemName.toLowerCase().includes(searchLower)) {
      return { name: itemName, item: itemData };
    }
  }
  
  return null;
}

// Function to remove item from inventory after successful use
function removeItemFromInventory(userId, itemIndex) {
  if (userItems[userId] && userItems[userId][itemIndex]) {
    userItems[userId].splice(itemIndex, 1);
    saveInventoryData();
    return true;
  }
  return false;
}

module.exports = {
  shop,
  userItems,
  addItem,
  deleteItem,
  setPrice,
  setStock,
  setIcon,
  setUsable,
  setSellable,
  setRoleRequired,
  setRoleGiven,
  setRoleRemoved,
  setRequiredBalance,
  editDescription,
  getInventory,
  buyItem,
  useItem,
  sellItem,
  getItemInfo,
  findItemByName,
  removeItemFromInventory,
  saveShopData,
  saveInventoryData,
  parseAbbreviation,
  parseTimeDuration,
  removeExpiredItems
};
