const { Client, GatewayIntentBits, EmbedBuilder } = require("discord.js");
const fs = require("fs");
const path = require("path");
require("dotenv").config();

const blackjack = require("./games/blackjack");
const slots = require("./games/slots");
const roulette = require("./games/roulette");
const russian = require("./games/russianroulette");
const shopSystem = require("./games/shop");
const { MessageCollector, ReactionCollector } = require("discord.js");

// Store ongoing item creation sessions
const itemCreationSessions = new Map();

// Chicken Fight System
const chickenDataPath = path.join(__dirname, 'data', 'chickens.json');
let userChickens = {};
let chickenFightEnabled = {}; // Track enabled servers

// Load chicken data
function loadChickenData() {
  try {
    if (fs.existsSync(chickenDataPath)) {
      const data = fs.readFileSync(chickenDataPath, 'utf8');
      userChickens = JSON.parse(data);
    }
  } catch (error) {
    console.error('Error loading chicken data:', error);
    userChickens = {};
  }
}

function saveChickenData() {
  try {
    const dataDir = path.dirname(chickenDataPath);
    if (!fs.existsSync(dataDir)) {
      fs.mkdirSync(dataDir, { recursive: true });
    }
    fs.writeFileSync(chickenDataPath, JSON.stringify(userChickens, null, 2));
  } catch (error) {
    console.error('Error saving chicken data:', error);
  }
}

// Initialize chicken data
loadChickenData();

// Helper function to extract role ID from Discord mention format
function extractRoleId(input) {
  if (!input || input === 'none') return null;
  
  // If it's a role mention format <@&123456789>, extract the ID
  const mentionMatch = input.match(/^<@&(\d+)>$/);
  if (mentionMatch) {
    return mentionMatch[1];
  }
  
  // If it's just numbers, return as is
  if (/^\d+$/.test(input)) {
    return input;
  }
  
  // Otherwise return the input (might be invalid but let validation handle it)
  return input;
}

function extractMultipleRoleIds(input) {
  if (!input || input === 'none') return null;
  
  // If it's already an array, process each element
  if (Array.isArray(input)) {
    const cleanIds = input.map(id => extractRoleId(id)).filter(id => id !== null);
    return cleanIds.length > 0 ? cleanIds : null;
  }
  
  // If it's a string, check if it contains multiple roles (separated by commas, spaces, or |)
  const roleString = input.toString().trim();
  const roleParts = roleString.split(/[,\s|]+/).filter(part => part.trim());
  
  if (roleParts.length > 1) {
    // Multiple roles detected
    const cleanIds = roleParts.map(part => extractRoleId(part.trim())).filter(id => id !== null);
    return cleanIds.length > 0 ? cleanIds : null;
  } else {
    // Single role
    const singleId = extractRoleId(roleString);
    return singleId ? [singleId] : null;
  }
}

// Helper function to handle role changes (both give and remove)
async function handleRoleChanges(message, result) {
  // Handle role giving
  if (result.roleToGive) {
    const rolesToGive = Array.isArray(result.roleToGive) ? result.roleToGive : [result.roleToGive];
    
    for (const roleId of rolesToGive) {
      const cleanRoleId = extractRoleId(roleId);
      const roleToGive = message.guild.roles.cache.get(cleanRoleId);
      if (roleToGive) {
        try {
          await message.member.roles.add(roleToGive);
          console.log(`Added role ${roleToGive.name} to ${message.author.tag}`);
        } catch (error) {
          console.error("Error adding role:", error);
        }
      }
    }
  }

  // Handle role removal
  if (result.roleToRemove) {
    const rolesToRemove = Array.isArray(result.roleToRemove) ? result.roleToRemove : [result.roleToRemove];
    
    for (const roleId of rolesToRemove) {
      const cleanRoleId = extractRoleId(roleId);
      const roleToRemove = message.guild.roles.cache.get(cleanRoleId);
      if (roleToRemove) {
        try {
          await message.member.roles.remove(roleToRemove);
          console.log(`Removed role ${roleToRemove.name} from ${message.author.tag}`);
        } catch (error) {
          console.error("Error removing role:", error);
        }
      }
    }
  }
}

function findMatchingItems(searchTerm) {
  if (!searchTerm) return { exact: null, suggestions: [] };
  
  const searchLower = searchTerm.toLowerCase().trim();
  const shopItems = Object.keys(shopSystem.shop);
  
  // First try exact match (case-insensitive)
  const exactMatch = shopItems.find(item => item.toLowerCase() === searchLower);
  if (exactMatch) {
    return { exact: exactMatch, suggestions: [] };
  }
  
  // Find items that start with the search term
  const startsWith = shopItems.filter(item => 
    item.toLowerCase().startsWith(searchLower)
  );
  
  // Find items that contain the search term
  const contains = shopItems.filter(item => 
    item.toLowerCase().includes(searchLower) && 
    !item.toLowerCase().startsWith(searchLower)
  );
  
  // Combine and remove duplicates
  const suggestions = [...startsWith, ...contains];
  
  return { exact: null, suggestions: suggestions.slice(0, 10) }; // Limit to 10 suggestions
}

function createItemSuggestionEmbed(searchTerm, suggestions, commandName) {
  const embed = new EmbedBuilder()
    .setTitle("🔍 Multiple Items Found")
    .setDescription(`Found multiple items matching "${searchTerm}" for \`${commandName}\`:`)
    .setColor(0x3498db)
    .setFooter({ text: `Use the exact item name or number: ${commandName} <item name>` });
  
  const itemList = suggestions.map((item, index) => {
    const itemData = shopSystem.shop[item];
    const icon = itemData.icon || "📦";
    return `${index + 1}. ${icon} **${item}**`;
  }).join('\n');
  
  embed.addFields({ name: "📋 Available Items:", value: itemList || "No items found", inline: false });
  
  return embed;
}

// Chicken Fight System Functions
function generateRandomStats() {
  return {
    hp: Math.floor(Math.random() * 6) + 5, // 5-10
    attack: Math.floor(Math.random() * 6) + 5, // 5-10
    speed: Math.floor(Math.random() * 10) + 1, // 1-10
    luck: Math.floor(Math.random() * 10) + 1 // 1-10 (hidden, rotates each fight)
  };
}

function createStatBar(value, maxValue = 10) {
  const percentage = Math.min(value / maxValue, 1);
  const filledBlocks = Math.round(percentage * 10);
  const emptyBlocks = 10 - filledBlocks;
  
  const filled = '█'.repeat(filledBlocks);
  const empty = '░'.repeat(emptyBlocks);
  
  return `${filled}${empty} ${value}/${maxValue}`;
}

function createLifeIndicator(currentLife, maxLife = 6) {
  const alive = '💚'.repeat(currentLife);
  const dead = '💀'.repeat(maxLife - currentLife);
  return `${alive}${dead} (${currentLife}/${maxLife})`;
}

function addChicken(userId) {
  if (!userChickens[userId]) {
    userChickens[userId] = [];
  }
  
  // Check if user already has 3 chickens
  if (userChickens[userId].length >= 3) {
    return { success: false, message: "❌ You can only have 3 chickens at once!" };
  }
  
  // Generate chicken number
  const chickenNumber = userChickens[userId].length + 1;
  const chickenName = `Chicken ${chickenNumber}`;
  
  // Create new chicken
  const newChicken = {
    name: chickenName,
    originalName: chickenName,
    stats: generateRandomStats(),
    fightsRemaining: 6,
    createdAt: Date.now()
  };
  
  userChickens[userId].push(newChicken);
  saveChickenData();
  
  return { 
    success: true, 
    message: `🐔 You got a new chicken: **${chickenName}**!\n` +
             `HP: ${newChicken.stats.hp} | Attack: ${newChicken.stats.attack} | Speed: ${newChicken.stats.speed}\n` +
             `Use \`!chickenstats ${chickenName}\` to see detailed stats!`,
    chicken: newChicken
  };
}

function renameChicken(userId, oldName, newName) {
  if (!userChickens[userId]) {
    return { success: false, message: "❌ You don't have any chickens!" };
  }
  
  // Find chicken by name (case-insensitive)
  const chicken = userChickens[userId].find(c => 
    c.name.toLowerCase() === oldName.toLowerCase()
  );
  
  if (!chicken) {
    return { success: false, message: `❌ You don't have a chicken named "${oldName}"!` };
  }
  
  // Check if new name is already taken
  const nameExists = userChickens[userId].some(c => 
    c.name.toLowerCase() === newName.toLowerCase() && c !== chicken
  );
  
  if (nameExists) {
    return { success: false, message: `❌ You already have a chicken named "${newName}"!` };
  }
  
  const oldChickenName = chicken.name;
  chicken.name = newName;
  saveChickenData();
  
  return { 
    success: true, 
    message: `🐔 Renamed **${oldChickenName}** to **${newName}**!` 
  };
}

function getChickenStats(userId, chickenName) {
  if (!userChickens[userId]) {
    return { success: false, message: "❌ You don't have any chickens!" };
  }
  
  // Find chicken by name (case-insensitive)
  const chicken = userChickens[userId].find(c => 
    c.name.toLowerCase() === chickenName.toLowerCase()
  );
  
  if (!chicken) {
    return { success: false, message: `❌ You don't have a chicken named "${chickenName}"!` };
  }
  
  const statsEmbed = {
    title: `🐔 ${chicken.name} Stats`,
    color: 0xFFD700,
    fields: [
      {
        name: "❤️ HP",
        value: createStatBar(chicken.stats.hp, 10),
        inline: true
      },
      {
        name: "⚔️ Attack", 
        value: createStatBar(chicken.stats.attack, 10),
        inline: true
      },
      {
        name: "⚡ Speed",
        value: createStatBar(chicken.stats.speed, 10),
        inline: true
      },
      {
        name: "💖 Life",
        value: createLifeIndicator(chicken.fightsRemaining, 6),
        inline: false
      }
    ],
    footer: {
      text: "💫 Luck stat is hidden and changes each fight!"
    }
  };
  
  return { success: true, embed: statsEmbed };
}

function getUserChickens(userId) {
  if (!userChickens[userId] || userChickens[userId].length === 0) {
    return { success: false, message: "❌ You don't have any chickens! Buy one from the shop first." };
  }
  
  const chickenList = userChickens[userId].map((chicken, index) => {
    const lifeEmoji = chicken.fightsRemaining > 0 ? '💚' : '💀';
    return `${index + 1}. ${lifeEmoji} **${chicken.name}** (${chicken.fightsRemaining}/6 fights remaining)`;
  }).join('\n');
  
  const embed = {
    title: "🐔 Your Chickens",
    description: chickenList,
    color: 0xFFD700,
    footer: {
      text: `You have ${userChickens[userId].length}/3 chickens`
    }
  };
  
  return { success: true, embed: embed };
}

function getChickenForFight(userId, chickenName) {
  if (!userChickens[userId]) {
    return { success: false, message: "❌ You don't have any chickens!" };
  }
  
  const chicken = userChickens[userId].find(c => 
    c.name.toLowerCase() === chickenName.toLowerCase()
  );
  
  if (!chicken) {
    return { success: false, message: `❌ You don't have a chicken named "${chickenName}"!` };
  }
  
  if (chicken.fightsRemaining <= 0) {
    return { success: false, message: `❌ ${chicken.name} is dead and cannot fight!` };
  }
  
  return { success: true, chicken: chicken };
}

function removeDeadChicken(userId, chickenName) {
  if (!userChickens[userId]) return false;
  
  const chickenIndex = userChickens[userId].findIndex(c => 
    c.name.toLowerCase() === chickenName.toLowerCase()
  );
  
  if (chickenIndex !== -1) {
    userChickens[userId].splice(chickenIndex, 1);
    saveChickenData();
    return true;
  }
  
  return false;
}

function updateChickenAfterFight(userId, chickenName, won, died = false) {
  if (!userChickens[userId]) return false;
  
  const chicken = userChickens[userId].find(c => 
    c.name.toLowerCase() === chickenName.toLowerCase()
  );
  
  if (!chicken) return false;
  
  // Decrease fights remaining
  chicken.fightsRemaining--;
  
  // If chicken died in fight or ran out of fights, remove it
  if (died || chicken.fightsRemaining <= 0) {
    removeDeadChicken(userId, chickenName);
    return true;
  }
  
  saveChickenData();
  return true;
}

function performAttack(attacker, defender) {
  const baseDamage = attacker.stats.attack;
  
  // Check for critical hit based on luck
  const critChance = attacker.stats.luck * 2; // 2-20% crit chance
  const isCrit = Math.random() * 100 < critChance;
  
  // Check for dodge based on defender's luck
  const dodgeChance = defender.stats.luck; // 1-10% dodge chance
  const isDodge = Math.random() * 100 < dodgeChance;
  
  if (isDodge) {
    return {
      damage: 0,
      message: `💨 Dodged the attack! (${defender.currentHp}/${defender.stats.hp} HP)`
    };
  }
  
  let damage = baseDamage;
  if (isCrit) {
    damage = Math.floor(baseDamage * 1.5);
  }
  
  // Add some randomness (-20% to +20%)
  const randomMultiplier = 0.8 + (Math.random() * 0.4);
  damage = Math.floor(damage * randomMultiplier);
  
  // Ensure minimum 1 damage
  damage = Math.max(1, damage);
  
  defender.currentHp -= damage;
  defender.currentHp = Math.max(0, defender.currentHp);
  
  let message = `⚔️ Dealt ${damage} damage`;
  if (isCrit) {
    message += " (CRITICAL HIT!)";
  }
  message += ` (${defender.currentHp}/${defender.stats.hp} HP)`;
  
  return {
    damage: damage,
    message: message
  };
}

function simulateFight(chicken1Data, chicken2Data) {
  // Create working copies with rotated luck
  const fighter1 = {
    ...chicken1Data.chicken,
    stats: {
      ...chicken1Data.chicken.stats,
      luck: Math.floor(Math.random() * 10) + 1 // Rotate luck for this fight
    }
  };
  
  const fighter2 = {
    ...chicken2Data.chicken,
    stats: {
      ...chicken2Data.chicken.stats,
      luck: Math.floor(Math.random() * 10) + 1 // Rotate luck for this fight
    }
  };
  
  // Determine turn order based on speed
  let first, second;
  if (fighter1.stats.speed > fighter2.stats.speed) {
    first = { fighter: fighter1, userId: chicken1Data.userId };
    second = { fighter: fighter2, userId: chicken2Data.userId };
  } else if (fighter2.stats.speed > fighter1.stats.speed) {
    first = { fighter: fighter2, userId: chicken2Data.userId };
    second = { fighter: fighter1, userId: chicken1Data.userId };
  } else {
    // Equal speed, random order
    if (Math.random() < 0.5) {
      first = { fighter: fighter1, userId: chicken1Data.userId };
      second = { fighter: fighter2, userId: chicken2Data.userId };
    } else {
      first = { fighter: fighter2, userId: chicken2Data.userId };
      second = { fighter: fighter1, userId: chicken1Data.userId };
    }
  }
  
  // Set initial HP
  first.fighter.currentHp = first.fighter.stats.hp;
  second.fighter.currentHp = second.fighter.stats.hp;
  
  const fightLog = [];
  let round = 1;
  
  // Fight until one dies
  while (first.fighter.currentHp > 0 && second.fighter.currentHp > 0 && round <= 20) {
    fightLog.push(`**Round ${round}**`);
    
    // First fighter attacks
    const attack1Result = performAttack(first.fighter, second.fighter);
    fightLog.push(`🐔 ${first.fighter.name}: ${attack1Result.message}`);
    
    if (second.fighter.currentHp <= 0) {
      fightLog.push(`💀 ${second.fighter.name} has been defeated!`);
      break;
    }
    
    // Second fighter attacks (if still alive)
    const attack2Result = performAttack(second.fighter, first.fighter);
    fightLog.push(`🐔 ${second.fighter.name}: ${attack2Result.message}`);
    
    if (first.fighter.currentHp <= 0) {
      fightLog.push(`💀 ${first.fighter.name} has been defeated!`);
      break;
    }
    
    round++;
  }
  
  // Determine winner
  let winner, loser;
  if (first.fighter.currentHp > 0) {
    winner = first;
    loser = second;
  } else if (second.fighter.currentHp > 0) {
    winner = second;
    loser = first;
  } else {
    // Draw (shouldn't happen but just in case)
    return {
      result: 'draw',
      fightLog: fightLog,
      fighter1: first,
      fighter2: second
    };
  }
  
  return {
    result: 'win',
    winner: winner,
    loser: loser,
    fightLog: fightLog
  };
}

// Initialize chicken system and add default chicken item
function initializeChickenSystem() {
  console.log("🐔 Initializing chicken fight system...");
  
  // Always ensure chicken item exists with proper defaults
  shopSystem.addItem(
    "Chicken", 
    "A fighting chicken! Max 3 per player. Each chicken can fight 6 times before dying. Stats are randomly generated on purchase.", 
    100, // Default price of $100
    "🐔", 
    -1, // Unlimited stock by default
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
  
  console.log("🐔 Chicken item added to shop (Price: $100, Stock: Unlimited)");
  console.log("🐔 Chicken fighting is disabled by default per server");
  console.log("🐔 Admins can use !enable cf to enable fighting");
}

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
    GatewayIntentBits.GuildMessageReactions, // ⬅️ THIS IS CRITICAL
  ],
});

const cardEmojiMap = {
  // Clubs
  CA: "<:CA:1392505105126916116>",
  C2: "<:C2:1392505088815271997>",
  C3: "<:C3:1392505077859619016>",
  C4: "<:C4:1392505065293611118>",
  C5: "<:C5:1392505053109026846>",
  C6: "<:C6:1392505039720808458>",
  C7: "<:C7:1392505028220289195>",
  C8: "<:C8:1392505014135820318>",
  C9: "<:C9:1392504999699025981>",
  C10: "<:C10:1392504985530667019>",
  CJ: "<:CK:1392505132826103879>",
  CQ: "<:CQ:1392505121304481972>",
  CK: "<:CK:1392505132826103879>",
  // Diamonds
  DA: "<:DA:1392505279731601539>",
  D2: "<:D2:1392505262555922575>",
  D3: "<:D3:1392505252586061854>",
  D4: "<:D4:1392505239889907875>",
  D5: "<:D5:1392505225495056594>",
  D6: "<:D6:1392505212274475069>",
  D7: "<:D7:1392505199201095720>",
  D8: "<:D8:1392505184298602546>",
  D9: "<:D9:1392505170310725753>",
  D10: "<:D10:1392505157278761060>",
  DJ: "<:DK:1392505330252124310>",
  DQ: "<:DQ:1392505306914750656>",
  DK: "<:DK:1392505330252124310>",
  // Spades
  SA: "<:SA:1392505715704467577>",
  S2: "<:S2:1392505696632967310>",
  S3: "<:S3:1392505682602754181>",
  S4: "<:S4:1392505668249976962>",
  S5: "<:S5:1392505654748643451>",
  S6: "<:S6:1392505637711253614>",
  S7: "<:S7:1392505623824039998>",
  S8: "<:S8:1392505602344751228>",
  S9: "<:S9:1392505585924178151>",
  S10: "<:S10:1392505574083788871>",
  SJ: "<:SK:1392505742963249172>",
  SQ: "<:SQ:1392505730392658081>",
  SK: "<:SK:1392505742963249172>",
  // Hearts
  HA: "<:HA:1392505520723857548>",
  H2: "<:H2:1392505505293009071>",
  H3: "<:H3:1392505472526848031>",
  H4: "<:H4:1392505460044595250>",
  H5: "<:H5:1392505445490360513>",
  H6: "<:H6:1392505431473127506>",
  H7: "<:H7:1392505417829191710>",
  H8: "<:H8:1392505401093914734>",
  H9: "<:H9:1392505376469155873>",
  H10: "<:H10:1392505359700197506>",
  HJ: "<:HK:1392505554911629464>",
  HQ: "<:HQ:1392505539455352965>",
  HK: "<:HK:1392505554911629464>",
  // Blank
  BLANK: "<:BLANK:1392504947949572217>",

  // hit stand emojis
  stand: "<:stand:1392840219132301475>",
  hit: "<:hit:1392840206612435065>",
};

// Function to convert card code to emoji
function cardToEmoji(card) {
  return cardEmojiMap[card] || card;
}

const express = require("express");
const app = express();

app.get("/", (req, res) => {
  res.send("Bot is online!");
});

app.listen(3000, () => {
  console.log("UptimeRobot Ping Route Ready");
});

let userData = {};

const loadData = () => {
  if (fs.existsSync("data.json")) {
    userData = JSON.parse(fs.readFileSync("data.json"));
  }
};

const saveData = () => {
  fs.writeFileSync("data.json", JSON.stringify(userData, null, 2));
};

client.once("ready", () => {
  console.log(`✅ Logged in as ${client.user.tag}`);
  loadData();
  
  // Initialize chicken fight system - Add default chicken item
  initializeChickenSystem();
  
  // Set up periodic cleanup of expired items (every 5 minutes)
  setInterval(() => {
    const expiredCount = shopSystem.removeExpiredItems();
    if (expiredCount > 0) {
      console.log(`🗑️ Cleaned up ${expiredCount} expired items from inventories`);
    }
  }, 5 * 60 * 1000); // 5 minutes
});

// ROULETTE SYSTEM - Global State (moved outside to avoid redeclaration)
let rouletteActive = false;
let rouletteBets = [];
let rouletteMessage = null;
let rouletteChannelId = null;
let rouletteTimeout = null;

// ROULETTE HELPER FUNCTIONS
function getRouletteColor(num) {
  if (num === 0) return "green";
  const reds = [1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36];
  return reds.includes(num) ? "red" : "black";
}

function isValidRouletteBet(bet) {
  if (!bet) return false;

  // Number bet (0-36)
  if (!isNaN(bet) && Number(bet) >= 0 && Number(bet) <= 36) return true;

  // Color bets
  if (["red", "black", "green"].includes(bet)) return true;

  // Odd/Even
  if (["odd", "even"].includes(bet)) return true;

  // 1-18, 19-36
  if (["1-18", "19-36"].includes(bet)) return true;

  // Dozens
  if (["1-12", "13-24", "25-36"].includes(bet)) return true;

  // Columns
  if (["1st", "2nd", "3rd"].includes(bet)) return true;

  return false;
}

function getRouletteMultiplier(bet, resultNum) {
  const color = getRouletteColor(resultNum);

  // Number bet (0-36)
  if (!isNaN(bet) && Number(bet) === resultNum) return 35;

  // Color bets
  if (bet === "red" && color === "red") return 2;
  if (bet === "black" && color === "black") return 2;
  if (bet === "green" && color === "green") return 14;

  // Odd/Even (0 doesn't count)
  if (bet === "odd" && resultNum !== 0 && resultNum % 2 === 1) return 2;
  if (bet === "even" && resultNum !== 0 && resultNum % 2 === 0) return 2;

  // 1-18, 19-36
  if (bet === "1-18" && resultNum >= 1 && resultNum <= 18) return 2;
  if (bet === "19-36" && resultNum >= 19 && resultNum <= 36) return 2;

  // Dozens
  if (bet === "1-12" && resultNum >= 1 && resultNum <= 12) return 3;
  if (bet === "13-24" && resultNum >= 13 && resultNum <= 24) return 3;
  if (bet === "25-36" && resultNum >= 25 && resultNum <= 36) return 3;

  // Columns
  if (bet === "1st" && resultNum >= 1 && resultNum <= 36 && (resultNum - 1) % 3 === 0) return 3;
  if (bet === "2nd" && resultNum >= 1 && resultNum <= 36 && (resultNum - 2) % 3 === 0) return 3;
  if (bet === "3rd" && resultNum >= 1 && resultNum <= 36 && resultNum % 3 === 0) return 3;

  return 0;
}

function updateRouletteBetEmbed() {
  if (!rouletteMessage || !rouletteActive) {
    console.log("⚠️ Cannot update roulette embed - message or game not active");
    return;
  }

  const betList = rouletteBets.length > 0
    ? rouletteBets.map((b, index) => `${index + 1}. **${b.username}** — $${b.amount} on ${b.target}`).join("\n")
    : "No bets yet.";

  const totalPot = rouletteBets.reduce((sum, bet) => sum + bet.amount, 0);

  const embed = new EmbedBuilder()
    .setTitle("🎰 Roulette - Betting Phase Active!")
    .setDescription(
      `⏰ **30 seconds to place bets!**\n\nUse \`!roulette <amount> <bet>\` to join!\n\n**Current Bets (${rouletteBets.length}):**\n${betList}\n\n💰 **Total Pot:** $${totalPot}\n\n*Multiple bets per user allowed!*`
    )
    .setColor("Gold")
    .setFooter({ text: "All bets compiled in this message!" });

  rouletteMessage.edit({ embeds: [embed] }).catch((error) => {
    console.error("❌ Failed to update roulette embed:", error);
  });
}

async function finishRouletteGame(channel) {
  if (!rouletteActive) {
    console.log("⚠️ Roulette game not active, cannot finish");
    return;
  }

  if (rouletteBets.length === 0) {
    // No bets placed, just end the game
    const noBetsEmbed = new EmbedBuilder()
      .setTitle("🎰 Roulette Round Ended")
      .setDescription("⏰ **Time's up!** No bets were placed this round.")
      .setColor("Yellow")
      .setFooter({ text: "Use !roulette <amount> <bet> to start a new round!" });

    await channel.send({ embeds: [noBetsEmbed] });

    // Reset game state
    rouletteActive = false;
    rouletteBets = [];
    rouletteMessage = null;
    rouletteChannelId = null;
    if (rouletteTimeout) {
      clearTimeout(rouletteTimeout);
      rouletteTimeout = null;
    }
    return;
  }

  const resultNumber = Math.floor(Math.random() * 37); // 0-36
  const resultColor = getRouletteColor(resultNumber);

  // Process all bets and calculate winnings
  const winners = [];
  const userWinnings = {}; // Track total winnings per user

  for (const bet of rouletteBets) {
    const multiplier = getRouletteMultiplier(bet.target, resultNumber);
    if (multiplier > 0) {
      const winAmount = bet.amount * multiplier;

      // Add winnings to user cash balance  
      if (!userData[bet.userId]) userData[bet.userId] = { cash: 1000, bank: 0 };
      // Migrate old balance if needed
      if (userData[bet.userId].balance !== undefined) {
        userData[bet.userId].cash = userData[bet.userId].balance;
        userData[bet.userId].bank = 0;
        delete userData[bet.userId].balance;
      }
      userData[bet.userId].cash += winAmount;

      // Track wins for leaderboard
      if (!userData[bet.userId].wins) userData[bet.userId].wins = {};
      userData[bet.userId].wins.roulette = (userData[bet.userId].wins.roulette || 0) + 1;

      // Combine winnings for same user
      if (!userWinnings[bet.userId]) {
        userWinnings[bet.userId] = {
          username: bet.username,
          totalWon: 0,
          bets: []
        };
      }
      userWinnings[bet.userId].totalWon += winAmount;
      userWinnings[bet.userId].bets.push(`$${bet.amount} on ${bet.target} (${multiplier}x = $${winAmount})`);
    }
  }

  // Convert to winners array
  for (const userId in userWinnings) {
    const userWin = userWinnings[userId];
    winners.push({
      username: userWin.username,
      totalWon: userWin.totalWon,
      bets: userWin.bets
    });
  }

  saveData();

  const colorEmojis = { red: "🔴", black: "⚫", green: "🟢" };
  const totalPot = rouletteBets.reduce((sum, bet) => sum + bet.amount, 0);

  // Show all bets that were placed
  const allBetsDisplay = rouletteBets.map((bet, index) =>
    `${index + 1}. **${bet.username}** — $${bet.amount} on ${bet.target}`
  ).join("\n");

  const resultEmbed = new EmbedBuilder()
    .setTitle("🎯 Roulette Result")
    .setDescription(
      `🎰 **Ball landed on ${colorEmojis[resultColor]} ${resultNumber} (${resultColor.toUpperCase()})**\n\n` +
      `💰 **Total Pot:** $${totalPot}\n\n` +
      `📋 **All Bets Placed:**\n${allBetsDisplay}\n\n` +
      (winners.length > 0
        ? `🏆 **Winners:**\n` + winners
            .map(w => `🏆 **${w.username}** won $${w.totalWon}\n   └ ${w.bets.join("\n   └ ")}`)
            .join("\n\n")
        : "😦 **No winners this time!**")
    )
    .setColor(winners.length > 0 ? "Green" : "Red")
    .setFooter({ text: "Use !roulette <amount> <bet> to start a new round!" });

  await channel.send({ embeds: [resultEmbed] });

  // Reset game state
  rouletteActive = false;
  rouletteBets = [];
  rouletteMessage = null;
  rouletteChannelId = null;
  if (rouletteTimeout) {
    clearTimeout(rouletteTimeout);
    rouletteTimeout = null;
  }
}

// Russian Roulette Helper Functions
async function updateGameMessage(channel, game) {
  if (!game.gameMessage) return;

  const playersList = game.players.map((p, index) => {
    const status = p.confirmed ? "✅" : "💀";
    return `${index + 1}. **${p.username}** ${status}`;
  }).join("\n");

  const embed = new EmbedBuilder()
    .setTitle("🎲 Russian Roulette Game Initiated!")
    .setDescription(
      `A high-stakes game of chance! You have **30 seconds** to join!\n\n` +
      `**Current Players (${game.players.length}):**\n${playersList}\n\n` +
      `**Prize Pool:** $${game.prizePool}\n` +
      `**Join with:** \`!russianroulette ${game.betAmount}\``
    )
    .setColor("Red")
    .setFooter({ text: game.joinPhase ? "Join phase active!" : "Contract phase!" });

  try {
    await game.gameMessage.edit({ embeds: [embed] });
  } catch (error) {
    console.error("Failed to update game message:", error);
  }
}

async function handleJoinPhaseEnd(channel, game) {
  if (game.players.length < 4) {
    // Refund all players
    for (const player of game.players) {
      if (userData[player.userId]) {
        userData[player.userId].cash += game.betAmount;
      }
    }
    saveData();

    const cancelEmbed = new EmbedBuilder()
      .setTitle("❌ Russian Roulette Cancelled")
      .setDescription("Not enough players joined (minimum 4 required). All bets refunded.")
      .setColor("Red");

    await channel.send({ embeds: [cancelEmbed] });
    russian.endGame();
    return;
  }

  // Move to contract phase
  game.joinPhase = false;
  game.contractPhase = true;

  const playersList = game.players.map((p, index) =>
    `${index + 1}. **${p.username}** ${p.confirmed ? "✅" : "💀"}`
  ).join("\n");

  const contractEmbed = new EmbedBuilder()
    .setTitle("📋 CONTRACT PHASE")
    .setDescription(
      `**GAME INITIATED!**\n\n` +
      `**Players:**\n${playersList}\n\n` +
      `**CONTRACT:** All listed players must react ✅ to begin.\n` +
      `💀 = no reaction, not eligible for refund!\n\n` +
      `**Prize Pool:** $${game.prizePool}`
    )
    .setColor("Gold")
    .setFooter({ text: "React ✅ to confirm participation!" });

  const contractMsg = await channel.send({ embeds: [contractEmbed] });
  await contractMsg.react("✅");

  game.contractMessage = contractMsg;

  // Wait for confirmations
  const filter = (reaction, user) => reaction.emoji.name === "✅" && !user.bot;
  const collector = contractMsg.createReactionCollector({ filter, time: 60000 });

  collector.on("collect", async (reaction, user) => {
    if (russian.confirmParticipation(user.id)) {
      await updateContractMessage(channel, game);

      if (game.canStartGame()) {
        collector.stop();
        await startGamePhase(channel, game);
      }
    }
  });

  collector.on("end", async () => {
    if (!game.canStartGame()) {
      // Refund confirmed players
      for (const player of game.players) {
        if (player.confirmed && userData[player.userId]) {
          userData[player.userId].cash += game.betAmount;
        }
      }
      saveData();

      const failEmbed = new EmbedBuilder()
        .setTitle("❌ Game Failed to Start")
        .setDescription("Not enough players confirmed. Confirmed players have been refunded.")
        .setColor("Red");

      await channel.send({ embeds: [failEmbed] });
      russian.endGame();
    }
  });
}

async function updateContractMessage(channel, game) {
  if (!game.contractMessage) return;

  const playersList = game.players.map((p, index) =>
    `${index + 1}. **${p.username}** ${p.confirmed ? "✅" : "💀"}`
  ).join("\n");

  const embed = new EmbedBuilder()
    .setTitle("📋 CONTRACT PHASE")
    .setDescription(
      `**GAME INITIATED!**\n\n` +
      `**Players:**\n${playersList}\n\n` +
      `**CONTRACT:** All listed players must react ✅ to begin.\n` +
      `💀 = no reaction, not eligible for refund!\n\n` +
      `**Prize Pool:** $${game.prizePool}`
    )
    .setColor("Gold")
    .setFooter({ text: "React ✅ to confirm participation!" });

  await game.contractMessage.edit({ embeds: [embed] }).catch(() => { });
}

async function startGamePhase(channel, game) {
  game.contractPhase = false;
  game.gamePhase = true;
  game.currentShooter = game.pickRandomShooter();

  const startEmbed = new EmbedBuilder()
    .setTitle("🔫 RUSSIAN ROULETTE BEGINS!")
    .setDescription(
      `**Round ${game.currentRound}**\n\n` +
      `**Current Shooter:** <@${game.currentShooter.userId}>\n` +
      `**Alive Players:** ${game.getAlivePlayers().length}\n` +
      `**Prize Pool:** $${game.prizePool}\n\n` +
      `**Gun Status:** ${game.gun.bullets} bullet(s), ${game.gun.blanks} blank(s)\n\n` +
      `<@${game.currentShooter.userId}> use:\n` +
      `• \`!rrshoot\` - Shoot yourself\n` +
      `• \`!rrshoot @user\` - Shoot another player\n\n` +
      `⏰ **30 seconds to decide!**`
    )
    .setColor("DarkRed")
    .setFooter({ text: "May the odds be in your favor!" });

  await channel.send({ embeds: [startEmbed] });

  // Set round timeout
  game.roundTimeout = setTimeout(async () => {
    await handleRoundTimeout(channel, game);
  }, 30000);
}

async function handleShootResult(channel, game, shootResult) {
  clearTimeout(game.roundTimeout);

  const shooter = game.players.find(p => p.userId === shootResult.shooterId);
  const target = game.players.find(p => p.userId === shootResult.targetId);

  let resultMsg = `🔫 **${shooter.username}** `;

  if (shootResult.isSelfShot) {
    resultMsg += `shot themselves and got a **${shootResult.result.toUpperCase()}**!`;
  } else {
    resultMsg += `shot **${target.username}** and got a **${shootResult.result.toUpperCase()}**!`;
  }

  if (shootResult.result === "bullet") {
    if (target.shield) {
      resultMsg += `\n🛡️ **${target.username}** was protected by a shield!`;
      target.shield = false; // Use up the shield
    } else {
      resultMsg += `\n💀 **${target.username}** has been eliminated!`;
      russian.eliminatePlayer(shootResult.targetId);

      // Handle elimination choice via DM
      await handleEliminationChoice(channel, game, shootResult.targetId, target.username);
    }
  }

  if (shootResult.extraTurn) {
    resultMsg += `\n🎯 **${shooter.username}** gets another turn!`;
  }

  const resultEmbed = new EmbedBuilder()
    .setTitle("🎯 Shot Result")
    .setDescription(resultMsg)
    .setColor(shootResult.result === "bullet" ? "Red" : "Yellow");

  await channel.send({ embeds: [resultEmbed] });

  // Check if game is over
  if (game.isGameOver()) {
    await endRussianRouletteGame(channel, game);
    return;
  }

  // Continue game
  if (!shootResult.extraTurn) {
    game.currentShooter = game.pickRandomShooter();
  }

  await continueGame(channel, game);
}

async function handleEliminationChoice(channel, game, eliminatedUserId, eliminatedUsername) {
  try {
    const eliminatedUser = await client.users.fetch(eliminatedUserId);

    const choiceEmbed = new EmbedBuilder()
      .setTitle("💀 You've Been Eliminated!")
      .setDescription(
        `You've been eliminated from Russian Roulette!\n\n` +
        `Choose your final action:\n` +
        `🔥 **Double the prize pool** for remaining players\n` +
        `🛡️ **Give a shield** to protect a friend\n\n` +
        `React below to make your choice!`
      )
      .setColor("Red")
      .setFooter({ text: "You have 30 seconds to decide!" });

    const dmMsg = await eliminatedUser.send({ embeds: [choiceEmbed] });
    await dmMsg.react("🔥");
    await dmMsg.react("🛡️");

    const filter = (reaction, user) => ["🔥", "🛡️"].includes(reaction.emoji.name) && user.id === eliminatedUserId;
    const collector = dmMsg.createReactionCollector({ filter, time: 30000, max: 1 });

    collector.on("collect", async (reaction) => {
      if (reaction.emoji.name === "🔥") {
        const result = russian.applyEliminationChoice(eliminatedUserId, "double");
        const announceEmbed = new EmbedBuilder()
          .setTitle("🔥 Prize Pool Doubled!")
          .setDescription(`**${eliminatedUsername}** chose to double the prize pool!\n**New Prize Pool:** $${result.prizePool}`)
          .setColor("Gold");

        await channel.send({ embeds: [announceEmbed] });
      } else if (reaction.emoji.name === "🛡️") {
        const shieldEmbed = new EmbedBuilder()
          .setTitle("🛡️ Choose Shield Recipient")
          .setDescription("Mention the player you want to give a shield to:")
          .setColor("Blue");

        const shieldMsg = await eliminatedUser.send({ embeds: [shieldEmbed] });

        const msgFilter = (msg) => msg.author.id === eliminatedUserId && msg.mentions.users.size > 0;
        const msgCollector = eliminatedUser.dmChannel.createMessageCollector({ filter: msgFilter, time: 20000, max: 1 });

        msgCollector.on("collect", async (msg) => {
          const shieldTarget = msg.mentions.users.first();
          const alivePlayers = game.getAlivePlayers();

          if (alivePlayers.find(p => p.userId === shieldTarget.id)) {
            russian.applyEliminationChoice(eliminatedUserId, "shield", shieldTarget.id);

            const announceEmbed = new EmbedBuilder()
              .setTitle("🛡️ Shield Granted!")
              .setDescription(`**${eliminatedUsername}** gave a shield to **${shieldTarget.username}**!`)
              .setColor("Blue");

            await channel.send({ embeds: [announceEmbed] });
          }
        });
      }
    });

  } catch (error) {
    console.error("Could not DM eliminated player:", error);
    // Auto-double the prize pool if DM fails
    russian.applyEliminationChoice(eliminatedUserId, "double");
  }
}

async function continueGame(channel, game) {
  const alivePlayers = game.getAlivePlayers();

  const continueEmbed = new EmbedBuilder()
    .setTitle("🔫 Russian Roulette Continues")
    .setDescription(
      `**Round ${game.currentRound}**\n\n` +
      `**Current Shooter:** <@${game.currentShooter.userId}>\n` +
      `**Alive Players:** ${alivePlayers.length}\n` +
      `**Prize Pool:** $${game.prizePool}\n\n` +
      `**Gun Status:** ${game.gun.bullets} bullet(s), ${game.gun.blanks} blank(s)\n\n` +
      `<@${game.currentShooter.userId}> use:\n` +
      `• \`!rrshoot\` - Shoot yourself\n` +
      `• \`!rrshoot @user\` - Shoot another player\n\n` +
      `⏰ **30 seconds to decide!**`
    )
    .setColor("DarkRed");

  await channel.send({ embeds: [continueEmbed] });

  // Set round timeout
  game.roundTimeout = setTimeout(async () => {
    await handleRoundTimeout(channel, game);
  }, 30000);
}

async function handleRoundTimeout(channel, game) {
  const timeoutEmbed = new EmbedBuilder()
    .setTitle("⏰ Round Timeout!")
    .setDescription(`<@${game.currentShooter.userId}> took too long! Auto-shooting themselves...`)
    .setColor("Orange");

  await channel.send({ embeds: [timeoutEmbed] });

  // Auto-shoot self
  const shootResult = russian.shootGun(game.currentShooter.userId);
  await handleShootResult(channel, game, shootResult);
}

async function endRussianRouletteGame(channel, game) {
  const winner = game.getWinner();

  if (winner) {
    // Award prize to winner
    if (!userData[winner.userId]) {
      userData[winner.userId] = { cash: 1000, bank: 0 };
    }
    // Migrate old balance if needed
    if (userData[winner.userId].balance !== undefined) {
      userData[winner.userId].cash = userData[winner.userId].balance;
      userData[winner.userId].bank = 0;
      delete userData[winner.userId].balance;
    }
    userData[winner.userId].cash += game.prizePool;

    // Track wins for leaderboard
    if (!userData[winner.userId].wins) userData[winner.userId].wins = {};
    userData[winner.userId].wins.russian = (userData[winner.userId].wins.russian || 0) + 1;

    saveData();

    const winnerEmbed = new EmbedBuilder()
      .setTitle("👑 RUSSIAN ROULETTE WINNER!")
      .setDescription(
        `🏆 **${winner.username}** is the last one standing!\n\n` +
        `**Prize Won:** $${game.prizePool}\n` +
        `**Total Players:** ${game.players.length}\n` +
        `**Rounds Survived:** ${game.currentRound}\n\n` +
        `Congratulations on your incredible luck and skill! 🎉`
      )
      .setColor("Gold")
      .setFooter({ text: "Thanks for playing Russian Roulette!" });

    await channel.send({ embeds: [winnerEmbed] });
  }

  russian.endGame();
}

// Handle interactive item creation responses
async function handleItemCreationResponse(message, session) {
  const response = message.content.trim();
  
  if (response.toLowerCase() === 'cancel') {
    const sessionKey = Array.from(itemCreationSessions.entries()).find(([key, value]) => value === session)?.[0];
    if (sessionKey) itemCreationSessions.delete(sessionKey);
    return message.reply("❌ Item creation cancelled.");
  }

  if (response.toLowerCase() === 'back') {
    if (session.currentStep > 0) {
      session.currentStep--;
      
      // Show the previous step
      const steps = [
        { key: 'name', title: 'Item Name', description: 'Enter the name of the item:', validation: (val) => val.length > 0 },
        { key: 'description', title: 'Description', description: 'Enter a description for the item:', validation: (val) => val.length > 0 },
        { key: 'price', title: 'Price', description: 'Enter the price for the item (number only):', validation: (val) => !isNaN(parseInt(val)) && parseInt(val) >= 0 },
        { key: 'icon', title: 'Icon', description: 'Enter an emoji icon for the item (or type "default" for 🔹):', validation: (val) => true },
        { key: 'stock_remaining', title: 'Stock', description: 'Enter the stock amount (-1 for unlimited, or a positive number):', validation: (val) => !isNaN(parseInt(val)) && parseInt(val) >= -1 },
        { key: 'usable', title: 'Usable', description: 'Can this item be used? (true=inventory, false=immediate, none=collectible):', validation: (val) => ['true', 'false', 'none'].includes(val.toLowerCase()) },
        { key: 'sellable', title: 'Sellable', description: 'Can this item be sold back? (true/false):', validation: (val) => ['true', 'false'].includes(val.toLowerCase()) },
        { key: 'time_limited', title: 'Time Limited', description: 'Is this item time-limited? (true/false):', validation: (val) => ['true', 'false'].includes(val.toLowerCase()) },
        { key: 'time_duration', title: 'Time Duration', description: 'How long before the item expires? (e.g., 1d, 2h, 30m, 45s, or "none" if not time-limited):', validation: (val) => val.toLowerCase() === 'none' || shopSystem.parseTimeDuration(val) !== null },
        { key: 'usage_message', title: 'Usage Message', description: 'Custom message when item is used (can include links/GIFs, or "none"):', validation: (val) => true },
        { key: 'role_required', title: 'Required Role(s)', description: 'Enter role ID(s) required to buy this item (separate multiple with commas, or "none"):', validation: (val) => true },
        { key: 'role_given', title: 'Role(s) Given', description: 'Enter role ID(s) to give when item is bought (separate multiple with commas, or "none"):', validation: (val) => true },
        { key: 'role_removed', title: 'Role(s) Removed', description: 'Enter role ID(s) to remove when item is bought (separate multiple with commas, or "none"):', validation: (val) => true },
        { key: 'required_balance', title: 'Required Balance', description: 'Enter minimum total balance (cash+bank) required to buy (or 0):', validation: (val) => !isNaN(parseInt(val)) && parseInt(val) >= 0 }
      ];
      
      const currentStep = steps[session.currentStep];
      const currentValue = session.data[currentStep.key] || 'Not set';
      
      const embed = new EmbedBuilder()
        .setTitle("🛍️ Interactive Item Creation")
        .setDescription(`**Step ${session.currentStep + 1}/${steps.length}: ${currentStep.title}**\n${currentStep.description}\n\n📝 **Current value:** ${currentValue}`)
        .setColor(0x00AE86)
        .setFooter({ text: "Type 'cancel' to stop or 'back' to go to previous step" });

      return message.reply({ embeds: [embed] });
    } else {
      return message.reply("❌ You're already at the first step! Type 'cancel' to stop or continue with the current step.");
    }
  }

  const steps = [
    { key: 'name', title: 'Item Name', description: 'Enter the name of the item:', validation: (val) => val.length > 0 },
    { key: 'description', title: 'Description', description: 'Enter a description for the item:', validation: (val) => val.length > 0 },
    { key: 'price', title: 'Price', description: 'Enter the price for the item (number only):', validation: (val) => !isNaN(parseInt(val)) && parseInt(val) >= 0 },
    { key: 'icon', title: 'Icon', description: 'Enter an emoji icon for the item (or type "default" for 🔹):', validation: (val) => true },
    { key: 'stock_remaining', title: 'Stock', description: 'Enter the stock amount (-1 for unlimited, or a positive number):', validation: (val) => !isNaN(parseInt(val)) && parseInt(val) >= -1 },
    { key: 'usable', title: 'Usable', description: 'Can this item be used? (true=inventory, false=immediate, none=collectible):', validation: (val) => ['true', 'false', 'none'].includes(val.toLowerCase()) },
    { key: 'sellable', title: 'Sellable', description: 'Can this item be sold back? (true/false):', validation: (val) => ['true', 'false'].includes(val.toLowerCase()) },
    { key: 'time_limited', title: 'Time Limited', description: 'Is this item time-limited? (true/false):', validation: (val) => ['true', 'false'].includes(val.toLowerCase()) },
    { key: 'time_duration', title: 'Time Duration', description: 'How long before the item expires? (e.g., 1d, 2h, 30m, 45s, or "none" if not time-limited):', validation: (val) => val.toLowerCase() === 'none' || shopSystem.parseTimeDuration(val) !== null },
    { key: 'usage_message', title: 'Usage Message', description: 'Custom message when item is used (can include links/GIFs, or "none"):', validation: (val) => true },
    { key: 'role_required', title: 'Required Role(s)', description: 'Enter role ID(s) required to buy this item (separate multiple with commas, or "none"):', validation: (val) => true },
    { key: 'role_given', title: 'Role(s) Given', description: 'Enter role ID(s) to give when item is bought (separate multiple with commas, or "none"):', validation: (val) => true },
    { key: 'role_removed', title: 'Role(s) Removed', description: 'Enter role ID(s) to remove when item is bought (separate multiple with commas, or "none"):', validation: (val) => true },
    { key: 'required_balance', title: 'Required Balance', description: 'Enter minimum total balance (cash+bank) required to buy (or 0):', validation: (val) => !isNaN(parseInt(val)) && parseInt(val) >= 0 }
  ];

  const currentStep = steps[session.currentStep];
  
  if (!currentStep.validation(response)) {
    return message.reply(`❌ Invalid input for ${currentStep.title}. ${currentStep.description}`);
  }

  // Process the response
  let processedValue = response;
  if (currentStep.key === 'price' || currentStep.key === 'stock_remaining' || currentStep.key === 'required_balance') {
    processedValue = parseInt(response);
  } else if (currentStep.key === 'usable') {
    if (response.toLowerCase() === 'true') processedValue = true;
    else if (response.toLowerCase() === 'false') processedValue = false;
    else if (response.toLowerCase() === 'none') processedValue = null;
  } else if (currentStep.key === 'sellable' || currentStep.key === 'time_limited') {
    processedValue = response.toLowerCase() === 'true';
  } else if (currentStep.key === 'icon' && response.toLowerCase() === 'default') {
    processedValue = '🔹';
  } else if (currentStep.key === 'time_duration' && response.toLowerCase() === 'none') {
    processedValue = null;
  } else if (currentStep.key === 'usage_message' && response.toLowerCase() === 'none') {
    processedValue = null;
  } else if (['role_required', 'role_given', 'role_removed'].includes(currentStep.key) && response.toLowerCase() === 'none') {
    processedValue = null;
  } else if (['role_required', 'role_given', 'role_removed'].includes(currentStep.key)) {
    // Clean up role ID(s) from mention format and support multiple roles
    processedValue = extractMultipleRoleIds(response);
  }

  session.data[currentStep.key] = processedValue;
  session.currentStep++;

  if (session.currentStep >= steps.length) {
    // All data collected, create the item
    try {
      shopSystem.addItem(
        session.data.name,
        session.data.description,
        session.data.price,
        session.data.icon,
        session.data.stock_remaining,
        session.data.usable,
        session.data.sellable,
        session.data.role_required,
        session.data.role_given,
        session.data.role_removed,
        session.data.required_balance,
        session.data.time_limited,
        session.data.time_duration,
        session.data.usage_message
      );

      const usableText = session.data.usable === true ? "Goes to inventory" : 
                        session.data.usable === false ? "Immediate use" : "Collectible only";
      
      const confirmEmbed = new EmbedBuilder()
        .setTitle("✅ Item Created Successfully!")
        .setDescription(`**${session.data.name}** has been added to the shop!`)
        .addFields(
          { name: "📝 Description", value: session.data.description, inline: false },
          { name: "💵 Price", value: `$${session.data.price}`, inline: true },
          { name: "📦 Stock", value: session.data.stock_remaining === -1 ? "Unlimited" : session.data.stock_remaining.toString(), inline: true },
          { name: "🔧 Usable", value: usableText, inline: true },
          { name: "💰 Sellable", value: session.data.sellable ? "Yes" : "No", inline: true },
          { name: "⏰ Time Limited", value: session.data.time_limited ? `Yes (${session.data.time_duration || 'No duration set'})` : "No", inline: true },
          { name: "📜 Usage Message", value: session.data.usage_message || "None", inline: false },
          { name: "👑 Required Role", value: session.data.role_required || "None", inline: true },
          { name: "🎭 Role Given", value: session.data.role_given || "None", inline: true },
          { name: "🗑️ Role Removed", value: session.data.role_removed || "None", inline: true },
          { name: "💳 Required Balance", value: session.data.required_balance > 0 ? `$${session.data.required_balance}` : "None", inline: true }
        )
        .setColor(0x00AE86);

      await message.reply({ embeds: [confirmEmbed] });
      
      // Clean up session
      const sessionKey = Array.from(itemCreationSessions.entries()).find(([key, value]) => value === session)?.[0];
      if (sessionKey) itemCreationSessions.delete(sessionKey);
      
    } catch (error) {
      console.error("Error creating item:", error);
      message.reply("❌ An error occurred while creating the item.");
    }
  } else {
    // Continue to next step
    const nextStep = steps[session.currentStep];
    const embed = new EmbedBuilder()
      .setTitle("🛍️ Interactive Item Creation")
      .setDescription(`**Step ${session.currentStep + 1}/${steps.length}: ${nextStep.title}**\n${nextStep.description}`)
      .setColor(0x00AE86)
      .setFooter({ text: "Type 'cancel' to stop or 'back' to go to previous step" });

    await message.reply({ embeds: [embed] });
  }
}

client.on("messageCreate", async (message) => {
  if (message.author.bot) return;
  
  const userId = message.author.id;
  const args = message.content.trim().split(" ");
  const command = args[0].toLowerCase();

  // Handle interactive item creation sessions
  const activeSession = Array.from(itemCreationSessions.values()).find(
    session => session.userId === userId && session.channelId === message.channel.id
  );

  if (activeSession) {
    await handleItemCreationResponse(message, activeSession);
    return;
  }

  // Initialize user data if not exists
  if (!userData[userId]) {
    userData[userId] = { 
      cash: 1000,    // Starting cash money
      bank: 0        // Starting bank balance
    }; 
  }
  
  // Migrate old balance to cash if needed
  if (userData[userId].balance !== undefined && userData[userId].cash === undefined) {
    userData[userId].cash = userData[userId].balance;
    userData[userId].bank = 0;
    delete userData[userId].balance;
    saveData();
  }

  if (command === "!ping") {
    const sent = await message.channel.send("🏓 Pinging...");
    const latency = sent.createdTimestamp - message.createdTimestamp;

    const pingEmbed = new EmbedBuilder()
      .setTitle("🏓 Pong!")
      .setDescription(
        `**Bot Latency:** ${latency}ms\n**API Latency:** ${Math.round(client.ws.ping)}ms`,
      )
      .setColor("Aqua");
    //.setDescription(); // custom emoji in footer

    await sent.edit({ content: "", embeds: [pingEmbed] });
  }
  // 🎰 Slot Machine Help Command (check this BEFORE general help)
  if (
    (command === "!help" && (args[1] === "sm" || args[1] === "slots")) ||
    command === "!help-slots"
  ) {
    const slotsHelpEmbed = new EmbedBuilder()
      .setTitle("🎰 Slot Machine Guide")
      .setDescription(
        `
**How to Play:**
Use \`!slot <amount>\`, \`!sm <amount>\`, or \`!slotmachine <amount>\`

**Minimum Bet:** $500

**How Winning Works:**
🎯 Match 3 symbols in a row, column, or diagonal to win!
💎 Different symbols have different multipliers:
• 🍒 Cherry: 1.5x
• 🍋 Lemon: 1.7x  
• 🍉 Watermelon: 2.0x
• 🔔 Bell: 2.5x
• 💰 Money Bag: 3.0x
• 🎰 Slot Machine: 3.5x
• 💎 Diamond: 4.0x
• 7️⃣ Lucky Seven: 4.5x
• ⭐ Star: 5.0x

**Bonus Features:**
🔥 Diagonal wins get 1.5x bonus multiplier
🎉 Multiple winning lines stack multipliers
📈 More wins = bigger bonus multiplier

**Post-Game Options:**
🎰 Play again with same bet
💰 Double your bet for next round
🚪 Cash out and keep your winnings

**Examples:**
\`!slot 1000\` - Bet $1000 on slots
\`!sm 500\` - Minimum bet on slot machine
      `,
      )
      .setColor("Gold")
      .setFooter({ text: "Good luck! 🍀" });

    return message.reply({ embeds: [slotsHelpEmbed] });
  }

  // 🎡 Roulette Help Command
  if (
    (command === "!help" && args[1] === "roulette") ||
    command === "!help-roulette"
  ) {
    const rouletteHelpEmbed = new EmbedBuilder()
      .setTitle("🎡 Roulette Guide")
      .setDescription(
        `
**How to Play:**
Use \`!roulette <amount> <bet>\` to place your bet

**Bet Types & Payouts:**
🔢 **Single Numbers (0-36):** 35x payout
🔴 **Red/Black:** 2x payout  
🟢 **Green (0 only):** 14x payout
🔢 **Odd/Even:** 2x payout
📊 **1-18 / 19-36:** 2x payout
📈 **Dozens (1-12, 13-24, 25-36):** 3x payout
📊 **Columns (1st, 2nd, 3rd):** 3x payout

**How It Works:**
• First player starts a 30-second betting round
• Multiple players can join and place multiple bets
• Ball spins automatically after 30 seconds
• All winning bets are paid out simultaneously

**Examples:**
\`!roulette 100 red\` - Bet $100 on red
\`!roulette 500 17\` - Bet $500 on number 17
\`!roulette 200 1st\` - Bet $200 on first column
\`!roulette 300 odd\` - Bet $300 on odd numbers
\`!roulette 150 1-12\` - Bet $150 on first dozen
      `,
      )
      .setColor("DarkRed")
      .setFooter({ text: "Good luck at the wheel! 🎯" });

    return message.reply({ embeds: [rouletteHelpEmbed] });
  }

  if (command === "!help") {
    const helpMsg = `
  **🤖 Bot Help Menu**

  🎰 **Casino Games**
  - \`!blackjack\` – Start a blackjack game
  - \`!hit\`, \`!stand\` – Play blackjack
  - \`!slot <amount>\`, \`!sm <amount>\`, \`!slotmachine <amount>\` – 3x3 Slot Machine (min $500)
  - \`!roulette <red|black|green> <amount>\` – Bet on roulette
  - \`!russianroulette\` – Risk it for the thrill

  🛍️ **Shop Commands**
  - \`!shop\` – View available items
  - \`!buy <item>\` – Purchase an item
  - \`!inventory\` – Check your items (shows expiration times for time-limited items)
  - \`!use <item>\` – Use an item from inventory (consumes the item and applies effects)
  - \`!refund <item>\` – Refund an item to shop (75% price)
  - \`!sell @user <item>\` – Sell an item to another user (interactive trading)
  - \`!iteminfo <item>\` or \`!preview <item>\` – Show detailed item information including name, description, price, type, tradable status, rarity, stock, access requirements, benefits, and usage

  🔄 **Trade System**
  - \`!trade @user\` – Start a trade with another user

  � **Chicken Fighting** *(if enabled by admin)*
  - \`!chickenfight @user <your chicken> vs <their chicken>\` – Challenge another player's chicken
  - \`!buy Chicken\` or \`!cf <amount>\` – Buy 1-3 chickens from shop
  - \`!chickenstats <chicken name>\` – View detailed stats of your chicken
  - \`!chickens\` or \`!mychickens\` – List all your chickens
  - \`!renamechicken <old name> to <new name>\` – Rename your chicken

  �💼 **Balance & Rewards**
  - \`!balance\` or \`!bal\` – Check your cash and bank balance
  - \`!dep <amount>\` or \`!deposit <amount>\` – Deposit cash to bank (use 'all' for everything)
  - \`!withdraw <amount>\`, \`!wd\`, \`!with\`, \`!w\` – Withdraw from bank to cash (use 'all' for everything)
  - \`!give @user <amount>\`, \`!send\`, \`!transfer\` – Give cash to another user (use 'all' for everything)
  - \`!bet <amount>\` – 50/50 gamble
  - \`!daily\` – Claim daily reward

  👑 **Admin/Trusted Only**
  - \`!addmoney @user <amount>\` or \`!am @user <amount>\` – Add money to user
  - \`!removemoney @user <amount>\` or \`!rm @user <amount>\` – Remove money from user
  - \`!additem\` – Interactive item creation (supports 'back' and 'cancel' commands during setup)
  - \`!edititem <item> <property> <value>\` – Edit any item property (supports abbreviations: t=true, f=false, n=none, inf=unlimited)
  - \`!edititem time <item> <true/false> [duration]\` – Quick time limit setup (e.g., !edititem time "Potion" true 1d)
  - \`!delitem <item>\` – Delete a shop item (Note: Chicken item cannot be deleted)
  - \`!setprice <item> <amount>\` – Set item price (works with Chicken item)
  - \`!setstock <item> <amount>\` – Set item stock, -1 for unlimited (works with Chicken item)
  - \`!seticon <item> <emoji>\` – Set item icon (supports server emojis)
  - \`!setusable <item> <true|false|none>\` – Set item usage: true=inventory, false=immediate, none=collectible
  - \`!setsellable <item> <true|false>\` – Set if item can be sold
  - \`!editdesc <item> | <new desc>\` – Change item description

  👑 **Admin Only**
  - \`!trust @user <add|remove>\` – Grant or revoke admin permissions
  - \`!enablechickenfight\` or \`!enable cf\` – Enable chicken fighting in this server
  - \`!disablechickenfight\` or \`!disable cf\` – Disable chicken fighting in this server

  🆘 **Help**
  - \`!help\` – Show this menu
  - \`!help slots\` or \`!help sm\` – Slot machine guide
  - \`!help roulette\` – Roulette guide
    `;
    return message.reply(helpMsg);
  }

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

    try {
      // Fetch all guild members efficiently - builds a Map of member IDs for O(1) lookup
      let guildMembers;
      try {
          guildMembers = await message.guild.members.fetch({ time: 30000 });
        } catch (fetchError) {
          console.error("Error fetching guild members:", fetchError);
          return message.reply("❌ Failed to fetch guild members. Please try again later.");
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
        slots: "🎰 Slots Wins",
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

  // 🎴 Start a new Blackjack game (both !blackjack and !bj)
  if (command === "!blackjack" || command === "!bj") {
    const betAmount = parseInt(args[1]);

    function cardToEmoji(card) {
      return cardEmojiMap[card] || card;
    }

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

    console.log("🛠 Reaction collector created!");

    //.setColor('Blue')
    //.setFooter({ text: `<:hit:1392840206612435065> Hit | <:stand:1392840219132301475> Stand` });

    const gameMsg = await message.reply({ embeds: [gameEmbed] });

    await gameMsg.react(cardEmojiMap.hit).catch(console.error);
    await gameMsg.react(cardEmojiMap.stand).catch(console.error);

    // Use a single collector for the entire game instead of recursive calls
    const filter = (reaction, user) =>
      user.id === userId &&
      ((reaction.emoji.name === "hit" &&
        reaction.emoji.id === "1392840206612435065") ||
        (reaction.emoji.name === "stand" &&
          reaction.emoji.id === "1392840219132301475"));

    const collector = gameMsg.createReactionCollector({
      filter,
      time: 30000,
    });

    collector.on("collect", async (reaction) => {
      // Remove the user's reaction
      await reaction.users.remove(userId).catch(() => {});
      
      let gameResult;
      let shouldContinue = true;

      if (reaction.emoji.name === "hit" && reaction.emoji.id === "1392840206612435065") {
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
          collector.stop();
          saveData();
          return;
        } else {
          // Update the game message with new hand
          const hitEmbed = new EmbedBuilder()
            .setTitle("🃏 Blackjack - Card Drawn")
            .setDescription(
              `**Bet Amount:** $${betAmount}\n\n` +
                `**Your Hand:**\n${hitResult.hand.map(cardToEmoji).join(" ")}\nTotal: ${blackjack.getHandTotal(hitResult.hand)}\n\n` +
                `**Dealer:**\n${cardToEmoji(blackjack.getDealerFirstCard(userId))} ${cardToEmoji("BLANK")}\nTotal: ?\n\n` +
                `<:hit:1392840206612435065> Hit | <:stand:1392840219132301475> Stand`,
            );

          await gameMsg.edit({ embeds: [hitEmbed] });
          // Don't stop collector, let them hit/stand again
          shouldContinue = false;
        }
      } else if (reaction.emoji.name === "stand" && reaction.emoji.id === "1392840219132301475") {
        gameResult = blackjack.stand(userId);
        shouldContinue = true;
      }

      if (gameResult && shouldContinue) {
        const dealerHand = `[${gameResult.dealer.map(cardToEmoji).join(" ")}] (Total: ${blackjack.getHandTotal(gameResult.dealer)})`;

        if (gameResult.result === "win") {
          const winAmount = betAmount * 2;
          userData[userId].cash += winAmount;

          const winEmbed = new EmbedBuilder()
            .setTitle("🎉 You Won!")
            .setDescription(
              `Yaay! <@${userId}> won!\n**Amount Won:** $${winAmount} 🟢\n**Cash Balance:** $${userData[userId].cash}\n\n**Dealer's Hand:** ${dealerHand}`,
            )
            .setColor("Green");

          await gameMsg.edit({ embeds: [winEmbed] });
          saveData();
        } else if (gameResult.result === "lose") {
          const loseEmbed = new EmbedBuilder()
            .setTitle("😞 You Lost!")
            .setDescription(
              `Better luck next time! <@${userId}>\n**Amount Lost:** $${betAmount} 🔴\n**Cash Balance:** $${userData[userId].cash}\n\n**Dealer's Hand:** ${dealerHand}`,
            )
            .setColor("Red");

          await gameMsg.edit({ embeds: [loseEmbed] });
          saveData();
        } else if (gameResult.result === "tie") {
          userData[userId].cash += betAmount; // Return original bet
          const tieEmbed = new EmbedBuilder()
            .setTitle("🤝 It's a Tie!")
            .setDescription(
              `It's a tie! <@${userId}>\n**Bet Returned:** $${betAmount}\n**Cash Balance:** $${userData[userId].cash}\n\n**Dealer's Hand:** ${dealerHand}`,
            )
            .setColor("Yellow");

          await gameMsg.edit({ embeds: [tieEmbed] });
          saveData();
        }
        
        collector.stop();
      }
    });

    collector.on("end", (collected) => {
      if (collected.size === 0) {
        // Timeout - refund the bet
        userData[userId].cash += betAmount;
        saveData();
        gameMsg.edit({ content: "⌛ Blackjack game timed out! Bet refunded.", embeds: [] }).catch(() => {});
      }
    });
  }

  async function handleBlackjackGame(
    gameMsg,
    userId,
    betAmount,
    round,
    originalMessage,
  ) {
    // Remove all existing reactions to prevent multiple collectors
    await gameMsg.reactions.removeAll().catch(() => {});
    
    // Add fresh reactions
    await gameMsg.react(cardEmojiMap.hit).catch(console.error);
    await gameMsg.react(cardEmojiMap.stand).catch(console.error);
    
    const filter = (reaction, user) =>
      user.id === userId &&
      ((reaction.emoji.name === "hit" &&
        reaction.emoji.id === "1392840206612435065") ||
        (reaction.emoji.name === "stand" &&
          reaction.emoji.id === "1392840219132301475"));

    const collector = gameMsg.createReactionCollector({
      filter,
      time: 30000,
      max: 1,
    });

    collector.on("collect", async (reaction) => {
      let gameResult;
      // HIT logic
      if (
        reaction.emoji.name === "hit" &&
        reaction.emoji.id === "1392840206612435065"
      ) {
        const hitResult = blackjack.hit(userId);
        if (!hitResult) return;

        if (hitResult.result === "bust") {
          const bustEmbed = new EmbedBuilder()
            .setTitle("💥 Busted!")
            .setDescription(
              `Better luck next time! <@${userId}>\n**Amount Lost:** $${betAmount} 🔴\n**Cash Balance:** $${userData[userId].cash}`,
            )
            .setColor("Red");

          //log create for the bug
          console.log("Hit Result:", hitResult);

          await originalMessage.channel.send({ embeds: [bustEmbed] });
          return;
        } else {
          const updatedEmbed = new EmbedBuilder()
            .setTitle("🃏 Blackjack Game")
            .setDescription(
              `**Your Hand:**\n${hitResult.hand.map(cardToEmoji).join(" ")}\nTotal: ${blackjack.getHandTotal(hitResult.hand)}\n\n` +
                `**Dealer:**\n${cardToEmoji(hitResult?.dealer?.[0] || "BLANK")} ${cardToEmoji("BLANK")}\nTotal: ?\n\n` +
                `<:hit:1392840206612435065> Hit | <:stand:1392840219132301475> Stand`,
            )
            .setColor("Yellow")
            .setFooter({ text: "You have 30 seconds to make your move" });

          await gameMsg.edit({ embeds: [updatedEmbed] });
          // Remove old reactions and add new ones
          await gameMsg.reactions.removeAll();
          await gameMsg
            .react("<:hit:1392840206612435065>")
            .catch(console.error);
          await gameMsg
            .react("<:stand:1392840219132301475>")
            .catch(console.error);

          const filter = (reaction, user) => {
            console.log(
              "🔍 Reaction detected:",
              reaction.emoji.name,
              reaction.emoji.id,
              "from user",
              user.id,
            );
            return (
              user.id === userId &&
              ((reaction.emoji.name === "hit" &&
                reaction.emoji.id === "1392840206612435065") ||
                (reaction.emoji.name === "stand" &&
                  reaction.emoji.id === "1392840219132301475"))
            );
          };

          //.setDescription(
          // `**Bet Amount:** $${betAmount}\n\n` +
          // `**Your Hand:**\n${result.player.map(cardToEmoji).join(' ')}\nTotal: ${blackjack.getHandTotal(result.player)}\n\n` +
          // `**Dealer:**\n${cardToEmoji(result.dealer[0])} ${cardToEmoji('BLANK')}\nTotal: ?\n\n` +
          // `<:hit:1392840206612435065> Hit | <:stand:1392840219132301475> Stand`
          //)

          // Call the next round with the same gameMsg
          // await handleBlackjackGame(
          //   gameMsg,
          //   userId,
          //   betAmount,
          //   round,
          //   originalMessage,
          // );
          return;
        }
      } else if (
        reaction.emoji.name === "stand" &&
        reaction.emoji.id === "1392840219132301475"
      ) {
        gameResult = blackjack.stand(userId);
      }

      if (gameResult) {
        const dealerHand = `[${gameResult.dealer.map(cardToEmoji).join(" ")}] (Total: ${blackjack.getHandTotal(gameResult.dealer)})`;

        if (gameResult.result === "win") {
          const multiplier = round === 1 ? 2 : round === 2 ? 4 : 2;
          const winAmount = betAmount * multiplier;
          userData[userId].cash += winAmount;

          const winEmbed = new EmbedBuilder()
            .setTitle("🎉 You Won!")
            .setDescription(
              `Yaay! <@${userId}> won!\n**Amount Won:** $${winAmount} 🟢\n**Cash Balance:** $${userData[userId].cash}\n\n**Dealer's Hand:** ${dealerHand}`,
            )
            .setColor("Green");

          await originalMessage.channel.send({ embeds: [winEmbed] });
          saveData();
        } else if (gameResult.result === "lose") {
          const loseEmbed = new EmbedBuilder()
            .setTitle("💔 You Lost!")
            .setDescription(
              `Better luck next time! <@${userId}>\n**Amount Lost:** $${betAmount} 🔴\n**Cash Balance:** $${userData[userId].cash}\n\n**Dealer's Hand:** ${dealerHand}`,
            )
            .setColor("Red");

          await originalMessage.channel.send({ embeds: [loseEmbed] });
          saveData();
        } else if (gameResult.result === "tie") {
          // Handle tie based on round
          if (round === 1) {
            userData[userId].cash += betAmount; // Return original bet
            saveData();

            const tieEmbed = new EmbedBuilder()
              .setTitle("🤝 It's a Tie!")
              .setDescription(
                "You want to play another round?\n\n✅ Yes (4x multiplier if you win)\n❌ No, take money and run",
              )
              .setColor("Yellow")
              .setFooter({
                text: "If you win the next round, you get 4x your bet!",
              });

            const tieMsg = await originalMessage.channel.send({
              embeds: [tieEmbed],
            });
            await tieMsg.react("✅");
            await tieMsg.react("❌");

            await handleTieRound(tieMsg, userId, betAmount, 2, originalMessage);
          } else if (round === 2) {
            userData[userId].cash += betAmount; // Return bet
            saveData();

            const bossTieEmbed = new EmbedBuilder()
              .setTitle("🔥 Another Tie! Boss Round!")
              .setDescription(
                "Do you want to play another round with my boss?\n\n🟢 Yes, bet 50% of total balance (4x multiplier)\n🔵 Yes, same money (2x multiplier)\n🔴 Take money and run",
              )
              .setColor("Red")
              .setFooter({ text: "This is the final round - no more ties!" });

            const bossMsg = await originalMessage.channel.send({
              embeds: [bossTieEmbed],
            });
            await bossMsg.react("🟢");
            await bossMsg.react("🔵");
            await bossMsg.react("🔴");

            await handleBossRound(bossMsg, userId, betAmount, originalMessage);
          }
        }
      }
    });

    collector.on("end", (collected) => {
      if (collected.size === 0) {
        // Refund the bet if time runs out
        userData[userId].cash += betAmount;
        saveData();
        originalMessage.channel.send(
          "⌛ Blackjack game timed out! Bet refunded.",
        );
      }
    });
  }

  async function handleTieRound(
    tieMsg,
    userId,
    betAmount,
    round,
    originalMessage,
  ) {
    const filter = (reaction, user) =>
      ["✅", "❌"].includes(reaction.emoji.name) && user.id === userId;

    const collector = tieMsg.createReactionCollector({
      filter,
      time: 30000,
      max: 1,
    });

    collector.on("collect", async (reaction) => {
      if (reaction.emoji.name === "✅") {
        // Start round 2 with same bet amount
        userData[userId].cash -= betAmount;
        saveData();

        const result = blackjack.start(userId, betAmount);

        const round2Embed = new EmbedBuilder()
          .setTitle("🃏 Round 2 - Higher Stakes!")
          .setDescription(
            `**Bet Amount:** $${betAmount}\n**Win Multiplier:** 4x\n\n**Your Hand:** [${result.player.map(cardToEmoji).join(" ")}] (Total: ${blackjack.getHandTotal(result.player)})\n**Dealer Shows:** [${cardToEmoji(result.dealer[0])}, ${cardToEmoji("BLANK")}]\n\n<:hit:1392840206612435065> Hit | <:stand:1392840219132301475> Stand`,
          )
          .setColor("Orange")
          .setFooter({ text: "Round 2 - Win 4x your bet!" });

        const round2Msg = await originalMessage.channel.send({
          embeds: [round2Embed],
        });
        await round2Msg.react("<:hit:1392840206612435065>");
        await round2Msg.react("<:stand:1392840219132301475>");

        // await handleBlackjackGame(
        //   round2Msg,
        //   userId,
        //   betAmount,
        //   round,
        //   originalMessage,
        // );
      } else if (reaction.emoji.name === "❌") {
        const runEmbed = new EmbedBuilder()
          .setTitle("🏃‍♂️ You Took the Money and Ran!")
          .setDescription(
            `Smart choice! <@${userId}>\n**Cash Balance:** $${userData[userId].cash}`,
          )
          .setColor("Green");

        await originalMessage.channel.send({ embeds: [runEmbed] });
      }
    });

    collector.on("end", (collected) => {
      if (collected.size === 0) {
        originalMessage.channel.send("⌛ Tie round timed out! Money returned.");
      }
    });
  }

  async function handleBossRound(bossMsg, userId, betAmount, originalMessage) {
    const filter = (reaction, user) =>
      ["🟢", "🔵", "🔴"].includes(reaction.emoji.name) && user.id === userId;

    const collector = bossMsg.createReactionCollector({
      filter,
      time: 30000,
      max: 1,
    });

    collector.on("collect", async (reaction) => {
      if (reaction.emoji.name === "🟢") {
        // Bet 50% of total cash
        const bossBet = Math.floor(userData[userId].cash * 0.5);
        if (bossBet < betAmount) {
          const errorEmbed = new EmbedBuilder()
            .setTitle("❌ Insufficient Balance")
            .setDescription("You don't have enough cash for the boss round!")
            .setColor("Red");
          return originalMessage.channel.send({ embeds: [errorEmbed] });
        }

        userData[userId].cash -= bossBet;
        saveData();

        const result = blackjack.startBossRound(userId, bossBet);

        const bossGameEmbed = new EmbedBuilder()
          .setTitle("👑 BOSS ROUND - Final Battle!")
          .setDescription(
            `**Bet Amount:** $${bossBet} (50% of balance)\n**Win Multiplier:** 4x\n\n**Your Hand:** [${result.player.map(cardToEmoji).join(" ")}] (Total: ${blackjack.getHandTotal(result.player)})\n**Boss Shows:** [${cardToEmoji(result.dealer[0])}, ${cardToEmoji("BLANK")}]\n\n<:hit:1392840206612435065> Hit | <:stand:1392840219132301475> Stand`,
          )
          .setColor("Purple")
          .setFooter({ text: "FINAL ROUND - No ties allowed!" });

        const bossGameMsg = await originalMessage.channel.send({
          embeds: [bossGameEmbed],
        });
        await bossGameMsg.react("<:hit:1392840206612435065>");
        await bossGameMsg.react("<:stand:1392840219132301475>");

        await handleFinalBossGame(
          bossGameMsg,
          userId,
          bossBet,
          originalMessage,
          4,
        );
      } else if (reaction.emoji.name === "🔵") {
        // Same money, 2x multiplier
        userData[userId].cash -= betAmount;
        saveData();

        const result = blackjack.startBossRound(userId, betAmount);

        const bossGameEmbed = new EmbedBuilder()
          .setTitle("👑 BOSS ROUND - Final Battle!")
          .setDescription(
            `**Bet Amount:** $${betAmount}\n**Win Multiplier:** 2x\n\n**Your Hand:** [${result.player.map(cardToEmoji).join(" ")}] (Total: ${blackjack.getHandTotal(result.player)})\n**Boss Shows:** [${cardToEmoji(result.dealer[0])}, ${cardToEmoji("BLANK")}]\n\n<:hit:1392840206612435065> Hit | <:stand:1392840219132301475> Stand`,
          )
          .setColor("Blue")
          .setFooter({ text: "FINAL ROUND - No ties allowed!" });

        const bossGameMsg = await originalMessage.channel.send({
          embeds: [bossGameEmbed],
        });
        await bossGameMsg.react("<:hit:1392840206612435065>");
        await bossGameMsg.react("<:stand:1392840219132301475>");

        await handleFinalBossGame(
          bossGameMsg,
          userId,
          betAmount,
          originalMessage,
          2,
        );
      } else if (reaction.emoji.name === "🔴") {
        const runEmbed = new EmbedBuilder()
          .setTitle("🏃‍♂️ You Took the Money and Ran!")
          .setDescription(
            `Wise decision! <@${userId}>\n**Cash Balance:** $${userData[userId].cash}`,
          )
          .setColor("Green");

        await originalMessage.channel.send({ embeds: [runEmbed] });
      }
    });

    collector.on("end", (collected) => {
      if (collected.size === 0) {
        originalMessage.channel.send(
          "⌛ Boss round timed out! Money returned.",
        );
      }
    });
  }

  async function handleFinalBossGame(
    gameMsg,
    userId,
    betAmount,
    originalMessage,
    multiplier,
  ) {
    // Remove all existing reactions to prevent multiple collectors
    await gameMsg.reactions.removeAll().catch(() => {});
    
    // Add fresh reactions
    await gameMsg.react(cardEmojiMap.hit).catch(console.error);
    await gameMsg.react(cardEmojiMap.stand).catch(console.error);
    
    const filter = (reaction, user) =>
      user.id === userId &&
      ((reaction.emoji.name === "hit" &&
        reaction.emoji.id === "1392840206612435065") ||
        (reaction.emoji.name === "stand" &&
          reaction.emoji.id === "1392840219132301475"));

    // Create a reaction collector for the game message
    const collector = gameMsg.createReactionCollector({
      filter,
      time: 30000,
      max: 1,
    });

    collector.on("collect", async (reaction) => {
      let gameResult;

      if (reaction.emoji.name === "<:hit:1392840206612435065>") {
        const hitResult = blackjack.hit(userId);
        if (!hitResult) return;

        if (hitResult.result === "bust") {
          const bustEmbed = new EmbedBuilder()
            .setTitle("💥 Boss Defeated You!")
            .setDescription(
              `The boss was too strong! <@${userId}>\n**Amount Lost:** $${betAmount} 🔴\n**Cash Balance:** $${userData[userId].cash}`,
            )
            .setColor("Red");

          await originalMessage.channel.send({ embeds: [bustEmbed] });
          return;
        } else {
          const hitEmbed = new EmbedBuilder()
            .setTitle("🃕 Card Drawn")
            .setDescription(
              `**Your Hand:** [${hitResult.hand.map(cardToEmoji).join(" ")}] (Total: ${blackjack.getHandTotal(hitResult.hand)})\n\nReact again to continue!`,
            )
            .setColor("Yellow");

          const newMsg = await originalMessage.channel.send({
            embeds: [hitEmbed],
          });
          await newMsg.react("<:hit:1392840206612435065>");
          await newMsg.react("<:stand:1392840219132301475>");

          await handleFinalBossGame(
            newMsg,
            userId,
            betAmount,
            originalMessage,
            multiplier,
          );
          return;
        }
      } else if (reaction.emoji.name === "<:stand:1392840219132301475>") {
        gameResult = blackjack.standBoss(userId);
      }

      if (gameResult) {
        const dealerHand = `[${gameResult.dealer.map(cardToEmoji).join(" ")}] (Total: ${blackjack.getHandTotal(gameResult.dealer)})`;

        if (gameResult.result === "win") {
          const winAmount = betAmount * multiplier;
          userData[userId].cash += winAmount;

          const winEmbed = new EmbedBuilder()
            .setTitle("👑 BOSS DEFEATED!")
            .setDescription(
              `LEGENDARY WIN! <@${userId}> defeated the boss!\n**Amount Won:** $${winAmount} 🟢\n**Cash Balance:** $${userData[userId].cash}\n\n**Dealer's Hand:** ${dealerHand}`,
            )
            .setColor("Gold");

          await originalMessage.channel.send({ embeds: [winEmbed] });
          saveData();
        } else {
          // Boss round - no ties, always a definitive result
          const loseEmbed = new EmbedBuilder()
            .setTitle("👑 Boss Wins!")
            .setDescription(
              `The boss was too powerful! <@${userId}>\n**Amount Lost:** $${betAmount} 🔴\n**Cash Balance:** $${userData[userId].cash}\n\n**Dealer's Hand:** ${dealerHand}`,
            )
            .setColor("Red");

          await originalMessage.channel.send({ embeds: [loseEmbed] });
          saveData();
        }
      }
    });

    collector.on("end", (collected) => {
      if (collected.size === 0) {
        userData[userId].cash += betAmount;
        saveData();
        originalMessage.channel.send("⌛ Boss round timed out! Bet refunded.");
      }
    });
  }
  
  // Helper function for slots gameplay
  async function playSlots(userId, betAmount, message, isReplay = false) {
    userData[userId].cash -= betAmount;
    const spinResult = slots.spin(betAmount);

    let resultColor = "Red";
    let resultTitle = "💔 No Luck This Time";
    let resultDescription = `**Bet Amount:** $${betAmount}\n**Result:** Loss 🔴\n\n`;

    if (spinResult.result === "win") {
      userData[userId].cash += spinResult.winAmount;
      resultColor = "Green";
      resultTitle = "🎉 Winner!";
      resultDescription = `**Bet Amount:** $${betAmount}\n**Multiplier:** ${spinResult.multiplier}x\n**Won:** $${spinResult.winAmount} 🟢\n\n`;

      // Track wins for leaderboard
      if (!userData[userId].wins) userData[userId].wins = {};
      userData[userId].wins.slots = (userData[userId].wins.slots || 0) + 1;
    }

    resultDescription += `╔═══════════╗\n${spinResult.display}╚═══════════╝\n\n`;

    if (spinResult.wins.length > 0) {
      resultDescription += `**Winning Lines:** ${spinResult.wins.length}\n`;
      spinResult.wins.forEach((win, index) => {
        resultDescription += `${index + 1}. ${win.type} - ${win.symbol}\n`;
      });
      resultDescription += "\n";
    }

    resultDescription += `**Cash Balance:** $${userData[userId].cash}`;

    const slotsEmbed = new EmbedBuilder()
      .setTitle(resultTitle)
      .setDescription(resultDescription)
      .setColor(resultColor)
      .setFooter({ text: "Want to play again? React below!" });

    const slotsMsg = await message.channel.send({ embeds: [slotsEmbed] });
    saveData();

    // Add engaging reactions
    await slotsMsg.react("🎰"); // Play again with same bet
    await slotsMsg.react("💰"); // Double the bet
    await slotsMsg.react("🚪"); // Cash out

    const filter = (reaction, user) =>
      ["🎰", "💰", "🚪"].includes(reaction.emoji.name) && user.id === userId;

    const collector = slotsMsg.createReactionCollector({
      filter,
      time: 60000,
      max: 1,
    });

    collector.on("collect", async (reaction) => {
      await reaction.users.remove(userId).catch(() => {});

      if (reaction.emoji.name === "🎰") {
        // Play again with same bet
        if (userData[userId].cash >= betAmount) {
          return playSlots(userId, betAmount, message, true);
        } else {
          return message.channel.send(
            `❌ <@${userId}> You need $${betAmount} to play again!`,
          );
        }
      } else if (reaction.emoji.name === "💰") {
        // Double the bet
        const doubleBet = betAmount * 2;
        if (userData[userId].cash >= doubleBet) {
          return playSlots(userId, doubleBet, message, true);
        } else {
          return message.channel.send(
            `❌ <@${userId}> You need $${doubleBet} to double your bet!`,
          );
        }
      } else if (reaction.emoji.name === "🚪") {
        // Cash out
        const cashOutEmbed = new EmbedBuilder()
          .setTitle("🚪 Cashed Out")
          .setDescription(
            `Smart move! <@${userId}>\n**Final Cash:** $${userData[userId].cash}`,
          )
          .setColor("Blue");

        return message.channel.send({ embeds: [cashOutEmbed] });
      }
    });

    collector.on("end", (collected) => {
      if (collected.size === 0) {
        slotsMsg.edit({ embeds: [slotsEmbed.setFooter({ text: "Game expired" })] }).catch(() => {});
      }
    });
  }
  
  // 🎰 Enhanced Slots command (!slot, !sm, !slotmachine)
  if (command === "!slot" || command === "!sm" || command === "!slotmachine") {
    const betAmount = parseInt(args[1]);
    const minBet = 500;

    if (isNaN(betAmount) || betAmount < minBet) {
      const errorEmbed = new EmbedBuilder()
        .setTitle("🎰 Invalid Bet Amount")
        .setDescription(
          `You need to bet at least $${minBet} to play slots!\n\n**Usage:**\n\`!slot <amount>\` or \`!sm <amount>\` or \`!slotmachine <amount>\``,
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
    const spinResult = slots.spin(betAmount);

    let resultColor = "Red";
    let resultTitle = "💔 No Luck This Time";
    let resultDescription = `**Bet Amount:** $${betAmount}\n**Result:** Loss 🔴\n\n`;

    if (spinResult.result === "win") {
      userData[userId].cash += spinResult.winAmount;
      resultColor = "Green";
      resultTitle = "🎉 Winner!";
      resultDescription = `**Bet Amount:** $${betAmount}\n**Multiplier:** ${spinResult.multiplier}x\n**Won:** $${spinResult.winAmount} 🟢\n\n`;

      // Track wins for leaderboard
      if (!userData[userId].wins) userData[userId].wins = {};
      userData[userId].wins.slots = (userData[userId].wins.slots || 0) + 1;
    }

    resultDescription += `╔═══════════╗\n${spinResult.display}╚═══════════╝\n\n`;

    if (spinResult.wins.length > 0) {
      resultDescription += `**Winning Lines:** ${spinResult.wins.length}\n`;
      spinResult.wins.forEach((win, index) => {
        resultDescription += `${index + 1}. ${win.type} - ${win.symbol}\n`;
      });
      resultDescription += "\n";
    }

    resultDescription += `**Cash Balance:** $${userData[userId].cash}`;;

    const slotsEmbed = new EmbedBuilder()
      .setTitle(resultTitle)
      .setDescription(resultDescription)
      .setColor(resultColor)
      .setFooter({ text: "Want to play again? React below!" });

    const slotsMsg = await message.reply({ embeds: [slotsEmbed] });

    // Add engaging reactions
    await slotsMsg.react("🎰"); // Play again with same bet
    await slotsMsg.react("💰"); // Double the bet
    await slotsMsg.react("🚪"); // Cash out

    const filter = (reaction, user) =>
      ["🎰", "💰", "🚪"].includes(reaction.emoji.name) && user.id === userId;

    const collector = slotsMsg.createReactionCollector({
      filter,
      time: 60000,
      max: 1,
    });

    collector.on("collect", async (reaction) => {
      await reaction.users.remove(userId).catch(() => {});

      if (reaction.emoji.name === "🎰") {
        // Play again with same bet
        if (userData[userId].cash >= betAmount) {
          // Directly call slots logic instead of emitting messageCreate
          userData[userId].cash -= betAmount;
          const spinResult = slots.spin(betAmount);

          let resultColor = "Red";
          let resultTitle = "💔 No Luck This Time";
          let resultDescription = `**Bet Amount:** $${betAmount}\n**Result:** Loss 🔴\n\n`;

          if (spinResult.result === "win") {
            userData[userId].cash += spinResult.winAmount;
            resultColor = "Green";
            resultTitle = "🎉 Winner!";
            resultDescription = `**Bet Amount:** $${betAmount}\n**Multiplier:** ${spinResult.multiplier}x\n**Won:** $${spinResult.winAmount} 🟢\n\n`;

            // Track wins for leaderboard
            if (!userData[userId].wins) userData[userId].wins = {};
            userData[userId].wins.slots = (userData[userId].wins.slots || 0) + 1;
          }

          resultDescription += `╔═══════════╗\n${spinResult.display}╚═══════════╝\n\n`;

          if (spinResult.wins.length > 0) {
            resultDescription += `**Winning Lines:** ${spinResult.wins.length}\n`;
            spinResult.wins.forEach((win, index) => {
              resultDescription += `${index + 1}. ${win.type} - ${win.symbol}\n`;
            });
            resultDescription += "\n";
          }

          resultDescription += `**Cash Balance:** $${userData[userId].cash}`;

          const newSlotsEmbed = new EmbedBuilder()
            .setTitle(resultTitle)
            .setDescription(resultDescription)
            .setColor(resultColor)
            .setFooter({ text: "Want to play again? React below!" });

          const newSlotsMsg = await message.channel.send({ embeds: [newSlotsEmbed] });
          saveData();

          // Add reactions for the new game
          await newSlotsMsg.react("🎰");
          await newSlotsMsg.react("💰");
          await newSlotsMsg.react("🚪");

          // Create new collector for the new message
          const newFilter = (reaction, user) =>
            ["🎰", "💰", "🚪"].includes(reaction.emoji.name) && user.id === userId;

          const newCollector = newSlotsMsg.createReactionCollector({
            filter: newFilter,
            time: 60000,
            max: 1,
          });

          // Handle the new collector (you'd need to implement similar logic here)
          return;
        } else {
          return message.channel.send(
            `❌ <@${userId}> You need $${betAmount} to play again!`,
          );
        }
      } else if (reaction.emoji.name === "💰") {
        // Double the bet
        const doubleBet = betAmount * 2;
        if (userData[userId].cash >= doubleBet) {
          // Directly call slots logic with double bet
          userData[userId].cash -= doubleBet;
          const spinResult = slots.spin(doubleBet);

          let resultColor = "Red";
          let resultTitle = "💔 No Luck This Time";
          let resultDescription = `**Bet Amount:** $${doubleBet}\n**Result:** Loss 🔴\n\n`;

          if (spinResult.result === "win") {
            userData[userId].cash += spinResult.winAmount;
            resultColor = "Green";
            resultTitle = "🎉 Winner!";
            resultDescription = `**Bet Amount:** $${doubleBet}\n**Multiplier:** ${spinResult.multiplier}x\n**Won:** $${spinResult.winAmount} 🟢\n\n`;

            // Track wins for leaderboard
            if (!userData[userId].wins) userData[userId].wins = {};
            userData[userId].wins.slots = (userData[userId].wins.slots || 0) + 1;
          }

          resultDescription += `╔═══════════╗\n${spinResult.display}╚═══════════╝\n\n`;

          if (spinResult.wins.length > 0) {
            resultDescription += `**Winning Lines:** ${spinResult.wins.length}\n`;
            spinResult.wins.forEach((win, index) => {
              resultDescription += `${index + 1}. ${win.type} - ${win.symbol}\n`;
            });
            resultDescription += "\n";
          }

          resultDescription += `**Cash Balance:** $${userData[userId].cash}`;

          const newSlotsEmbed = new EmbedBuilder()
            .setTitle(resultTitle)
            .setDescription(resultDescription)
            .setColor(resultColor)
            .setFooter({ text: "Want to play again? React below!" });

          const newSlotsMsg = await message.channel.send({ embeds: [newSlotsEmbed] });
          saveData();

          // Add reactions for the new game
          await newSlotsMsg.react("🎰");
          await newSlotsMsg.react("💰");
          await newSlotsMsg.react("🚪");

          return;
        } else {
          return message.channel.send(
            `❌ <@${userId}> You need $${doubleBet} to double your bet!`,
          );
        }
      } else if (reaction.emoji.name === "🚪") {
        // Cash out
        const cashOutEmbed = new EmbedBuilder()
          .setTitle("💼 Cashed Out!")
          .setDescription(
            `Smart move! <@${userId}>\n**Final Cash:** $${userData[userId].cash}`,
          )
          .setColor("Gold");
        return message.channel.send({ embeds: [cashOutEmbed] });
      }
    });

    collector.on("end", async (collected) => {
      if (collected.size === 0) {
        await slotsMsg.reactions.removeAll().catch(() => {});
      }
    });

    saveData();
    return;
  }

      // MAIN ROULETTE COMMAND
  if (command === "!roulette") {
    const amount = parseInt(args[1]);
    const target = args[2]?.toLowerCase();

    if (isNaN(amount) || amount <= 0) {
      const errorMsg = await message.reply("❌ Usage: `!roulette <amount> <bet>`\nExample: `!roulette 100 red`");
      setTimeout(() => errorMsg.delete().catch(() => {}), 3000);
      return;
    }

    if (!target || !isValidRouletteBet(target)) {
      const errorMsg = await message.reply("❌ Invalid bet. Use: red, black, green, odd, even, 1-18, 19-36, 1-12, 13-24, 25-36, 1st, 2nd, 3rd, or numbers 0-36");
      setTimeout(() => errorMsg.delete().catch(() => {}), 3000);
      return;
    }

    if (userData[userId].cash < amount) {
      const errorMsg = await message.reply(`❌ You don't have enough cash! Your cash: $${userData[userId].cash}`);
      setTimeout(() => errorMsg.delete().catch(() => {}), 3000);
      return;
    }

    // Check if game is active in different channel
    if (rouletteActive && rouletteChannelId !== message.channel.id) {
      const errorMsg = await message.reply("❌ There's already a roulette game active in another channel.");
      setTimeout(() => errorMsg.delete().catch(() => {}), 3000);
      return;
    }

    // Delete user's command message to reduce spam
    setTimeout(() => {
      message.delete().catch(() => {});
    }, 1000);

    // Start new game if none active
    if (!rouletteActive) {
      rouletteActive = true;
      rouletteChannelId = message.channel.id;
      rouletteBets = [];

      const initialEmbed = new EmbedBuilder()
        .setTitle("🎰 Roulette - Betting Phase Active!")
        .setDescription(
          `⏰ **30 seconds to place bets!**\n\nUse \`!roulette <amount> <bet>\` to join!\n\n**Current Bets (0):**\nNo bets yet.\n\n💰 **Total Pot:** $0\n\n*Multiple bets per user allowed!*`
        )
        .setColor("Gold")
        .setFooter({ text: "All bets will be compiled in this single message!" });

      rouletteMessage = await message.channel.send({ embeds: [initialEmbed] });

      // Set 30 second timeout
      rouletteTimeout = setTimeout(() => finishRouletteGame(message.channel), 30000);
    }

    // Deduct money and add bet
    userData[userId].cash -= amount;
    saveData();

    rouletteBets.push({
      userId: userId,
      username: message.author.username,
      amount: amount,
      target: target
    });

    // Update the live embed with all bets compiled
    updateRouletteBetEmbed();

    return;
  }
  if (command === "!resetroulette" && message.author.id === "YOUR_USER_ID") {
    rouletteActive = false;
    rouletteBets = [];
    rouletteMessage = null;
    return message.reply("♻️ Roulette has been reset.");
  }

  // 🔫 Advanced Russian Roulette
  if (command === "!russianroulette") {
    const betAmount = parseInt(args[1]) || 500;
    const betType = args[2] || 'money';

    // Check if there's already an active game
    const activeGame = russian.getActiveGame();
    if (activeGame && activeGame.joinPhase) {
      // Try to join existing game
      if (userData[userId].cash < activeGame.betAmount) {
        return message.reply(`❌ You need $${activeGame.betAmount} to join this game!`);
      }

      if (russian.joinGame(userId, message.author.username)) {
        userData[userId].cash -= activeGame.betAmount;
        saveData();

        // Delete the join command message to reduce spam
        setTimeout(() => {
          message.delete().catch(() => {});
        }, 1000);

        // Update the main game message with all players
        await updateGameMessage(message.channel, activeGame);
        return;
      } else {
        return message.reply("❌ Could not join the game!");
      }
    }

    // Start new game
    if (betAmount < 100) {
      return message.reply("❌ Minimum bet is $100 for Russian Roulette!");
    }

    if (userData[userId].cash < betAmount) {
      return message.reply(`❌ You don't have enough cash! Need: $${betAmount}`);
    }

    // Deduct bet and start game
    userData[userId].cash -= betAmount;
    saveData();

    const game = russian.startGame(message.channel.id, message.author, betAmount, betType);
    if (!game) {
      return message.reply("❌ Could not start game!");
    }

    const initialEmbed = new EmbedBuilder()
      .setTitle("🎲 Russian Roulette Game Initiated!")
      .setDescription(
        `A high-stakes game of chance! You have **30 seconds** to join!\n\n` +
        `**How to Play:**\n` +
        `• Use \`!russianroulette ${betAmount}\` to join\n` +
        `• Minimum 4 players required\n` +
        `• Gun has 1 bullet, 1 blank initially\n` +
        `• Shoot yourself with blank = extra turn\n` +
        `• Eliminated players choose: 2x prize pool OR give shield\n\n` +
        `**Current Players (1):**\n` +
        `1. **${message.author.username}** ✅\n\n` +
        `**Prize Pool:** $${game.prizePool}\n` +
        `**Join with:** \`!russianroulette ${betAmount}\``
      )
      .setColor("Red")
      .setFooter({ text: "All players will be compiled in this message!" });

    const gameMsg = await message.channel.send({ embeds: [initialEmbed] });
    game.gameMessage = gameMsg;

    // Set join timeout
    game.joinTimeout = setTimeout(async () => {
      await handleJoinPhaseEnd(message.channel, game);
    }, 30000);

    // Warning at 25 seconds
    setTimeout(async () => {
      if (game.joinPhase) {
        const warningEmbed = new EmbedBuilder()
          .setTitle("⚠️ Join ASAP! 5 seconds left!")
          .setColor("Orange");
        await message.channel.send({ embeds: [warningEmbed] });
      }
    }, 25000);

    return;
  }

  // Handle Russian Roulette actions
  if (command === "!rrshoot") {
    const activeGame = russian.getActiveGame();
    if (!activeGame || !activeGame.gamePhase) {
      return message.reply("❌ No active Russian Roulette game!");
    }

    if (activeGame.currentShooter?.userId !== userId) {
      return message.reply("❌ It's not your turn to shoot!");
    }

    const target = message.mentions.users.first();
    const targetId = target ? target.id : userId;

    const shootResult = russian.shootGun(userId, targetId);
    if (!shootResult) {
      return message.reply("❌ Could not shoot!");
    }

    await handleShootResult(message.channel, activeGame, shootResult);
    return;
  }

  // 🛍️ View shop
  if (command === "!shop") {
    const availableItems = Object.entries(shopSystem.shop).filter(([itemName, info]) => {
      // Hide chicken item if chicken fighting is disabled
      if (itemName.toLowerCase() === "chicken" && !chickenFightEnabled[message.guild.id]) {
        return false;
      }
      return true;
    });

    if (availableItems.length === 0) {
      return message.reply("🛍️ Shop is empty!");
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
      if (userData[userId].cash < price) {
        return message.reply("💸 Not enough cash!");
      }

      const userTotalBalance = userData[userId].cash + userData[userId].bank;
      const userRoles = message.member.roles.cache;
      const result = shopSystem.buyItem(userId, selectedItem, userTotalBalance, userRoles, message.guild);
      
      if (!result.success) {
        return message.reply(result.message);
      }

      userData[userId].cash -= price;
      saveData();

      // Special handling for chickens
      if (selectedItem.toLowerCase() === "chicken") {
        // Check if chicken fighting is enabled
        if (!chickenFightEnabled[message.guild.id]) {
          // Refund the money
          userData[userId].cash += price;
          saveData();
          return message.reply("❌ Chicken fighting is not enabled in this server! Ask an admin to enable it with `!enablechickenfight`.");
        }
        
        const chickenResult = addChicken(userId);
        if (!chickenResult.success) {
          // Refund the money if chicken addition failed
          userData[userId].cash += price;
          saveData();
          return message.reply(chickenResult.message);
        }
        
        return message.reply(`✅ You bought a **Chicken** for $${price}!\n\n${chickenResult.message}`);
      }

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

  const isAdmin = message.author.id === "1391332039952830548";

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

  if (command === "!setprice" && isAdmin) {
    const name = args[1];
    const newPrice = parseInt(args[2]);
    if (!shopSystem.shop[name]) return message.reply("❌ Item not found.");
    if (isNaN(newPrice)) return message.reply("❌ Invalid price.");
    shopSystem.setPrice(name, newPrice);
    return message.reply(`💵 Updated price of **${name}** to $${newPrice}`);
  }

  if (command === "!editdesc" && isAdmin) {
    const [name, newDesc] = message.content
      .slice(10)
      .split("|")
      .map((s) => s.trim());
    if (!shopSystem.shop[name]) return message.reply("❌ Item not found.");
    shopSystem.editDescription(name, newDesc);
    return message.reply(`📝 Updated description of **${name}**.`);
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
    
    const result = shopSystem.useItem(userId, actualItemName);
    console.log(`Use item result:`, result);
    
    if (!result.success) {
      return message.reply(result.message);
    }

    // Handle role assignments if the item has role effects
    let roleAssignmentSuccess = true;
    let permissionErrors = [];
    let hasRoleEffects = result.roleToGive || result.roleToRemove;
    let rolesGiven = [];
    let rolesRemoved = [];
    
    console.log(`Item has role effects: ${hasRoleEffects}, roleToGive: ${result.roleToGive}, roleToRemove: ${result.roleToRemove}`);
    
    // Check bot permissions
    const botMember = message.guild.members.me;
    console.log(`Bot has Manage Roles permission: ${botMember.permissions.has('ManageRoles')}`);

    // Try to give role(s)
    if (result.roleToGive) {
      const rolesToGive = Array.isArray(result.roleToGive) ? result.roleToGive : [result.roleToGive];
      
      for (const roleId of rolesToGive) {
        // Extract clean role ID if it's in mention format
        const cleanRoleId = extractRoleId(roleId);
        const roleToGive = message.guild.roles.cache.get(cleanRoleId);
        console.log(`Role to give: ${roleId} -> cleaned: ${cleanRoleId} -> found:`, roleToGive ? roleToGive.name : 'Role not found');
        
        if (roleToGive) {
          // Check if bot can manage this role
          const canManageRole = botMember.roles.highest.position > roleToGive.position;
          console.log(`Bot can manage role ${roleToGive.name}: ${canManageRole}`);
          console.log(`Bot highest role position: ${botMember.roles.highest.position}, Target role position: ${roleToGive.position}`);
          
          try {
            console.log(`Attempting to add role ${roleToGive.name} to ${message.author.tag}...`);
            await message.member.roles.add(roleToGive);
            console.log(`✅ Successfully added role ${roleToGive.name} to user ${message.author.tag}`);
            rolesGiven.push(roleToGive.name);
          } catch (error) {
            console.error("❌ Error adding role:", error);
            console.error("Error details:", {
              errorCode: error.code,
              errorMessage: error.message,
              roleName: roleToGive.name,
              roleId: roleToGive.id,
              rolePosition: roleToGive.position,
              botHighestRolePosition: botMember.roles.highest.position,
              botHasManageRoles: botMember.permissions.has('ManageRoles')
            });
            roleAssignmentSuccess = false;
            permissionErrors.push(`give you the **${roleToGive.name}** role (${error.message})`);
          }
        } else {
          console.error(`Role with ID ${roleId} not found`);
          roleAssignmentSuccess = false;
          permissionErrors.push(`give you the required role (role not found: ${roleId})`);
        }
      }
    }

    // Try to remove role(s)
    if (result.roleToRemove) {
      const rolesToRemove = Array.isArray(result.roleToRemove) ? result.roleToRemove : [result.roleToRemove];
      
      for (const roleId of rolesToRemove) {
        // Extract clean role ID if it's in mention format
        const cleanRoleId = extractRoleId(roleId);
        const roleToRemove = message.guild.roles.cache.get(cleanRoleId);
        console.log(`Role to remove: ${roleId} -> cleaned: ${cleanRoleId} -> found:`, roleToRemove ? roleToRemove.name : 'Role not found');
        
        if (roleToRemove) {
          // Check if bot can manage this role
          const canManageRole = botMember.roles.highest.position > roleToRemove.position;
          console.log(`Bot can manage role ${roleToRemove.name}: ${canManageRole}`);
          
          try {
            await message.member.roles.remove(roleToRemove);
            console.log(`Successfully removed role ${roleToRemove.name} from user ${message.author.tag}`);
            rolesRemoved.push(roleToRemove.name);
          } catch (error) {
            console.error("Error removing role:", error);
            roleAssignmentSuccess = false;
            permissionErrors.push(`remove your **${roleToRemove.name}** role`);
          }
        } else {
          console.error(`Role with ID ${roleId} not found`);
          roleAssignmentSuccess = false;
          permissionErrors.push(`remove the specified role (role not found: ${roleId})`);
        }
      }
    }

    console.log(`Role assignment success: ${roleAssignmentSuccess}, Has role effects: ${hasRoleEffects}`);

    // If item has role effects but role assignment failed, don't consume the item
    if (hasRoleEffects && !roleAssignmentSuccess) {
      const errorMessage = permissionErrors.length > 0 
        ? `❌ I don't have permission to ${permissionErrors.join(" and ")}. The item **${result.actualItemName}** remains safely in your inventory.`
        : `❌ Failed to apply role effects. The item **${result.actualItemName}** remains safely in your inventory.`;
      
      return message.reply(errorMessage);
    }

    // Remove the item from inventory (either no role effects, or role assignment was successful)
    console.log(`Removing item from inventory: ${result.actualItemName} at index ${result.itemIndex}`);
    shopSystem.removeItemFromInventory(userId, result.itemIndex);
    
    // Build success message with role information
    let successMessage = `✅ You used **${result.actualItemName}**!`;
    
    if (hasRoleEffects) {
      successMessage += "\n\n**Role Changes:**";
      if (rolesGiven.length > 0) {
        successMessage += `\n✅ Gained: **${rolesGiven.join(', ')}**`;
      }
      if (rolesRemoved.length > 0) {
        successMessage += `\n❌ Lost: **${rolesRemoved.join(', ')}**`;
      }
    }
    
    // Add custom usage message if available
    if (result.usageMessage) {
      successMessage += `\n\n${result.usageMessage}`;
    }

    message.reply(successMessage);
    saveData();
  }

  // 💰 Refund item (sell back to shop)
  if (command === "!refund") {
    const item = args.slice(1).join(" ");
    if (!item) return message.reply("❌ Usage: `!refund <item name>`");
    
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
          .setDescription(`Found multiple items matching "${item}" for refund:`)
          .setColor(0x3498db)
          .setFooter({ text: "Use the exact item name: !refund <item name>" });
        
        const itemList = suggestions.map((userItem, index) => {
          const itemData = shopSystem.shop[userItem];
          const icon = itemData?.icon || "📦";
          const refundPrice = Math.floor(itemData?.price * 0.75) || 0;
          return `${index + 1}. ${icon} **${userItem}** (Refund: $${refundPrice})`;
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
    
    const result = shopSystem.sellItem(userId, actualItemName);
    if (result.success) {
      userData[userId].cash += result.price;
      saveData();
    }
    
    message.reply(result.message);
  }

  // 🤝 Sell item to another user (interactive trading)
  if (command === "!sell") {
    const targetUser = message.mentions.users.first();
    const item = args.slice(2).join(" ");
    
    if (!targetUser || !item) {
      return message.reply("❌ Usage: `!sell @user <item name>`");
    }
    
    if (targetUser.id === userId) {
      return message.reply("❌ You cannot sell items to yourself!");
    }
    
    if (targetUser.bot) {
      return message.reply("❌ You cannot sell items to bots!");
    }
    
    // Check if seller has the item
    const sellerInventory = shopSystem.getInventory(userId);
    if (sellerInventory.length === 0) {
      return message.reply("❌ Your inventory is empty!");
    }
    
    // Smart item detection within seller's inventory
    const searchLower = item.toLowerCase().trim();
    
    // Find exact match first
    let actualItemName = sellerInventory.find(userItem => 
      userItem.toLowerCase() === searchLower
    );
    
    if (!actualItemName) {
      // Find items that start with search term
      const startsWith = sellerInventory.filter(userItem => 
        userItem.toLowerCase().startsWith(searchLower)
      );
      
      // Find items that contain search term
      const contains = sellerInventory.filter(userItem => 
        userItem.toLowerCase().includes(searchLower) && 
        !userItem.toLowerCase().startsWith(searchLower)
      );
      
      const suggestions = [...startsWith, ...contains];
      
      if (suggestions.length > 1) {
        const embed = new EmbedBuilder()
          .setTitle("🔍 Multiple Items Found in Your Inventory")
          .setDescription(`Found multiple items matching "${item}" to sell to ${targetUser}:`)
          .setColor(0x3498db)
          .setFooter({ text: "Use the exact item name: !sell @user <item name>" });
        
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
    
    // Get item data to check if it's sellable
    const foundItem = shopSystem.findItemByName(actualItemName);
    if (!foundItem || !foundItem.item.sellable) {
      return message.reply("❌ This item cannot be sold to other users!");
    }
    
    // Create initial sell proposal embed
    const sellProposalEmbed = new EmbedBuilder()
      .setTitle("🤝 Item Sale Proposal")
      .setDescription(`${message.author} wants to sell **${actualItemName}** to ${targetUser}`)
      .addFields(
        { name: "📦 Item", value: `${foundItem.item.icon} **${actualItemName}**`, inline: true },
        { name: "📝 Description", value: foundItem.item.description || "No description", inline: true },
        { name: "💰 Shop Price", value: `$${foundItem.item.price}`, inline: true },
        { name: "🎯 Status", value: "Waiting for buyer to accept...", inline: false }
      )
      .setColor(0x3498db)
      .setFooter({ text: "React with ✅ to accept or ❌ to decline (30 seconds)" });
    
    const proposalMessage = await message.reply({ 
      content: `${targetUser}, you have a trade proposal!`,
      embeds: [sellProposalEmbed] 
    });
    
    // Add reactions
    await proposalMessage.react('✅');
    await proposalMessage.react('❌');
    
    // Create reaction collector for buyer acceptance
    const acceptFilter = (reaction, user) => {
      return ['✅', '❌'].includes(reaction.emoji.name) && user.id === targetUser.id;
    };
    
    const acceptCollector = proposalMessage.createReactionCollector({ 
      filter: acceptFilter, 
      time: 30000, 
      max: 1 
    });
    
    acceptCollector.on('collect', async (reaction, user) => {
      if (reaction.emoji.name === '❌') {
        const declinedEmbed = new EmbedBuilder()
          .setTitle("❌ Trade Declined")
          .setDescription(`${targetUser} declined the trade proposal.`)
          .setColor(0xe74c3c);
        
        return proposalMessage.edit({ content: "", embeds: [declinedEmbed] });
      }
      
      if (reaction.emoji.name === '✅') {
        // Buyer accepted, now ask buyer for price
        const priceEmbed = new EmbedBuilder()
          .setTitle("💰 Set Your Offer")
          .setDescription(`${targetUser}, please specify how much you want to pay for **${actualItemName}**`)
          .addFields(
            { name: "💡 Reference", value: `Shop price: $${foundItem.item.price}`, inline: true },
            { name: "⏰ Time Limit", value: "30 seconds to respond", inline: true }
          )
          .setColor(0xf39c12)
          .setFooter({ text: "Type the amount you want to offer" });
        
        await proposalMessage.edit({ content: "", embeds: [priceEmbed] });
        
        // Create message collector for price input from BUYER
        const priceFilter = (msg) => msg.author.id === targetUser.id && !isNaN(parseInt(msg.content));
        
        const priceCollector = message.channel.createMessageCollector({ 
          filter: priceFilter, 
          time: 30000, 
          max: 1 
        });
        
        priceCollector.on('collect', async (priceMsg) => {
          const salePrice = parseInt(priceMsg.content);
          
          if (salePrice <= 0) {
            const invalidPriceEmbed = new EmbedBuilder()
              .setTitle("❌ Invalid Offer")
              .setDescription("Your offer must be greater than 0!")
              .setColor(0xe74c3c);
            
            return proposalMessage.edit({ content: "", embeds: [invalidPriceEmbed] });
          }
          
          // Check if buyer has enough money
          if (!userData[targetUser.id]) {
            userData[targetUser.id] = { cash: 1000, bank: 0 };
            saveData();
          }
          
          if (userData[targetUser.id].cash < salePrice) {
            const noMoneyEmbed = new EmbedBuilder()
              .setTitle("❌ Insufficient Funds")
              .setDescription(`${targetUser} doesn't have enough cash! ($${userData[targetUser.id].cash}/$${salePrice})`)
              .setColor(0xe74c3c);
            
            return proposalMessage.edit({ content: "", embeds: [noMoneyEmbed] });
          }
          
          // Show final confirmation with role information
          let roleInfo = "";
          if (foundItem.item.role_given || foundItem.item.role_removed) {
            roleInfo += "\n**Role Effects:**\n";
            
            if (foundItem.item.role_given) {
              const givenRoles = Array.isArray(foundItem.item.role_given) ? foundItem.item.role_given : [foundItem.item.role_given];
              const roleNames = givenRoles.map(roleId => {
                const role = message.guild.roles.cache.get(roleId);
                return role ? role.name : 'Unknown Role';
              });
              roleInfo += `✅ Grants: **${roleNames.join(', ')}**\n`;
            }
            
            if (foundItem.item.role_removed) {
              const removedRoles = Array.isArray(foundItem.item.role_removed) ? foundItem.item.role_removed : [foundItem.item.role_removed];
              const roleNames = removedRoles.map(roleId => {
                const role = message.guild.roles.cache.get(roleId);
                return role ? role.name : 'Unknown Role';
              });
              roleInfo += `❌ Removes: **${roleNames.join(', ')}**\n`;
            }
          }
          
          const confirmationEmbed = new EmbedBuilder()
            .setTitle("🤝 Final Trade Confirmation")
            .setDescription(`**Trade Summary:**${roleInfo}`)
            .addFields(
              { name: "👤 Seller", value: `${message.author}`, inline: true },
              { name: "👤 Buyer", value: `${targetUser}`, inline: true },
              { name: "📦 Item", value: `${foundItem.item.icon} **${actualItemName}**`, inline: true },
              { name: "💰 Buyer's Offer", value: `$${salePrice}`, inline: true },
              { name: "💳 Buyer Balance", value: `$${userData[targetUser.id].cash}`, inline: true },
              { name: "📝 Item Description", value: foundItem.item.description || "No description", inline: false }
            )
            .setColor(0x2ecc71)
            .setFooter({ text: "Both parties must react with ✅ to complete the trade (30 seconds)" });
          
          const confirmationMessage = await proposalMessage.edit({ 
            content: `${message.author} and ${targetUser}, please confirm this trade:`,
            embeds: [confirmationEmbed] 
          });
          
          // Clear previous reactions and add new ones
          await confirmationMessage.reactions.removeAll();
          await confirmationMessage.react('✅');
          await confirmationMessage.react('❌');
          
          // Track who has confirmed
          const confirmations = new Set();
          
          // Create reaction collector for final confirmation
          const confirmFilter = (reaction, user) => {
            return ['✅', '❌'].includes(reaction.emoji.name) && 
                   [userId, targetUser.id].includes(user.id);
          };
          
          const confirmCollector = confirmationMessage.createReactionCollector({ 
            filter: confirmFilter, 
            time: 30000 
          });
          
          confirmCollector.on('collect', async (reaction, user) => {
            if (reaction.emoji.name === '❌') {
              const cancelledEmbed = new EmbedBuilder()
                .setTitle("❌ Trade Cancelled")
                .setDescription("One of the parties cancelled the trade.")
                .setColor(0xe74c3c);
              
              confirmCollector.stop();
              return confirmationMessage.edit({ content: "", embeds: [cancelledEmbed] });
            }
            
            if (reaction.emoji.name === '✅') {
              confirmations.add(user.id);
              
              if (confirmations.size === 2) {
                // Both parties confirmed, execute the trade
                try {
                  // Remove item from seller's inventory
                  const sellerItems = shopSystem.userItems[userId];
                  const itemIndex = sellerItems.findIndex(item => item.toLowerCase() === actualItemName.toLowerCase());
                  
                  if (itemIndex === -1) {
                    throw new Error("Item no longer in seller's inventory");
                  }
                  
                  // Execute the trade
                  sellerItems.splice(itemIndex, 1);
                  
                  // Add item to buyer's inventory
                  if (!shopSystem.userItems[targetUser.id]) {
                    shopSystem.userItems[targetUser.id] = [];
                  }
                  shopSystem.userItems[targetUser.id].push(actualItemName);
                  
                  // Transfer money
                  userData[userId].cash += salePrice;
                  userData[targetUser.id].cash -= salePrice;
                  
                  // Save data
                  shopSystem.saveInventoryData();
                  saveData();
                  
                  const successEmbed = new EmbedBuilder()
                    .setTitle("✅ Trade Completed!")
                    .setDescription(`Successfully traded **${actualItemName}** for $${salePrice}`)
                    .addFields(
                      { name: "👤 Seller", value: `${message.author} (+$${salePrice})`, inline: true },
                      { name: "👤 Buyer", value: `${targetUser} (-$${salePrice})`, inline: true },
                      { name: "📦 Item Transferred", value: `${foundItem.item.icon} **${actualItemName}**`, inline: false }
                    )
                    .setColor(0x2ecc71)
                    .setTimestamp();
                  
                  confirmCollector.stop();
                  return confirmationMessage.edit({ content: "", embeds: [successEmbed] });
                  
                } catch (error) {
                  console.error("Trade execution error:", error);
                  
                  const errorEmbed = new EmbedBuilder()
                    .setTitle("❌ Trade Failed")
                    .setDescription("An error occurred while executing the trade. Please try again.")
                    .setColor(0xe74c3c);
                  
                  confirmCollector.stop();
                  return confirmationMessage.edit({ content: "", embeds: [errorEmbed] });
                }
              }
            }
          });
          
          confirmCollector.on('end', (collected, reason) => {
            if (reason === 'time' && confirmations.size < 2) {
              const timeoutEmbed = new EmbedBuilder()
                .setTitle("⏰ Trade Timed Out")
                .setDescription("The trade confirmation timed out.")
                .setColor(0x95a5a6);
              
              confirmationMessage.edit({ content: "", embeds: [timeoutEmbed] });
            }
          });
        });
        
        priceCollector.on('end', (collected, reason) => {
          if (reason === 'time' && collected.size === 0) {
            const timeoutEmbed = new EmbedBuilder()
              .setTitle("⏰ Offer Timed Out")
              .setDescription(`${targetUser} did not make an offer in time.`)
              .setColor(0x95a5a6);
            
            proposalMessage.edit({ content: "", embeds: [timeoutEmbed] });
          }
        });
      }
    });
    
    acceptCollector.on('end', (collected, reason) => {
      if (reason === 'time' && collected.size === 0) {
        const timeoutEmbed = new EmbedBuilder()
          .setTitle("⏰ Trade Proposal Timed Out")
          .setDescription(`${targetUser} did not respond to the trade proposal.`)
          .setColor(0x95a5a6);
        
        proposalMessage.edit({ content: "", embeds: [timeoutEmbed] });
      }
    });
  }

  // Admin commands for new properties
  if (command === "!setstock" && isAdmin) {
    const name = args[1];
    const newStock = parseInt(args[2]);
    if (!shopSystem.shop[name]) return message.reply("❌ Item not found.");
    if (isNaN(newStock)) return message.reply("❌ Invalid stock amount.");
    shopSystem.setStock(name, newStock);
    const stockText = newStock === -1 ? "unlimited" : newStock;
    return message.reply(`📦 Updated stock of **${name}** to ${stockText}`);
  }

  if (command === "!seticon" && isAdmin) {
    const name = args[1];
    const newIcon = args[2];
    if (!shopSystem.shop[name]) return message.reply("❌ Item not found.");
    if (!newIcon) return message.reply("❌ Usage: `!seticon <item> <emoji>`");
    shopSystem.setIcon(name, newIcon);
    return message.reply(`${newIcon} Updated icon of **${name}** to ${newIcon}`);
  }

  if (command === "!setusable" && isAdmin) {
    const name = args[1];
    const usable = args[2]?.toLowerCase() === "true";
    if (!shopSystem.shop[name]) return message.reply("❌ Item not found.");
    shopSystem.setUsable(name, usable);
    return message.reply(`🔧 Set **${name}** usable status to: ${usable}`);
  }

  if (command === "!setsellable" && isAdmin) {
    const name = args[1];
    const sellable = args[2]?.toLowerCase() === "true";
    if (!shopSystem.shop[name]) return message.reply("❌ Item not found.");
    shopSystem.setSellable(name, sellable);
    return message.reply(`💰 Set **${name}** sellable status to: ${sellable}`);
  }

  // 🛠️ Edit item properties
  if (command === "!edititem" && isAdmin) {
    // Parse the command: !edititem "Item Name" property value
    const content = message.content.slice(9).trim(); // Remove "!edititem "
    const parts = [];
    let current = "";
    let inQuotes = false;
    
    for (let i = 0; i < content.length; i++) {
      const char = content[i];
      if (char === '"' && (i === 0 || content[i-1] === ' ')) {
        inQuotes = !inQuotes;
      } else if (char === ' ' && !inQuotes) {
        if (current) {
          parts.push(current);
          current = "";
        }
      } else {
        current += char;
      }
    }
    if (current) parts.push(current);

    if (parts.length < 2) {
      return message.reply(
        "❌ Usage: `!edititem \"<item name>\" <property> <value>`\n" +
        "For multi-word item names, use quotes.\n\n" +
        "**Available properties:**\n" +
        "• `name` - Change item name\n" +
        "• `description` - Change description\n" +
        "• `price` - Change price (number)\n" +
        "• `icon` - Change emoji icon\n" +
        "• `stock` - Change stock (-1 for unlimited)\n" +
        "• `usable` - Set usable (true/false/none)\n" +
        "• `sellable` - Set sellable (true/false)\n" +
        "• `time_limited` - Set time limited (true/false)\n" +
        "• `time_duration` - Set time duration (1d, 2h, 30m, 45s, or 'none')\n" +
        "• `usage_message` - Set custom usage message (or 'none')\n" +
        "• `role_required` - Set required role ID(s) (separate multiple with commas, or 'none')\n" +
        "• `role_given` - Set role(s) given on purchase (separate multiple with commas, or 'none')\n" +
        "• `role_removed` - Set role(s) removed on purchase (separate multiple with commas, or 'none')\n" +
        "• `required_balance` - Set minimum balance required (number)\n\n" +
        "**Quick time setup:** `!edititem time \"<item>\" <true/false> [duration]`\n" +
        "Examples: `!edititem time \"Power Potion\" true 1d` or `!edititem time \"Sword\" false`"
      );
    }

    const itemName = parts[0];
    const property = parts[1]?.toLowerCase();
    const value = parts.slice(2).join(" ");

    // Smart item detection
    const matchingItems = findMatchingItems(itemName, shopSystem.shop);
    
    if (matchingItems.length === 0) {
      return message.reply(`❌ No items found matching "${itemName}"!\nAvailable items: ${Object.keys(shopSystem.shop).join(', ')}\nMake sure the name matches exactly or use quotes for multi-word names.`);
    }
    
    if (matchingItems.length > 1) {
      const suggestionEmbed = createItemSuggestionEmbed(matchingItems, itemName, "Edit Item", "Use the exact item name: !edititem \"<item name>\" <property> <value>");
      return message.reply({ embeds: [suggestionEmbed] });
    }
    
    const actualItemName = matchingItems[0];

    if (!value && !['usable', 'sellable'].includes(property)) {
      return message.reply("❌ Please provide a value for this property.");
    }

    switch (property) {
      case 'name':
        const oldName = actualItemName;
        shopSystem.shop[value] = { ...shopSystem.shop[actualItemName] };
        shopSystem.shop[value].name = value;
        shopSystem.deleteItem(oldName);
        return message.reply(`✅ Renamed **${oldName}** to **${value}**`);

      case 'description':
        shopSystem.editDescription(actualItemName, value);
        return message.reply(`📝 Updated description of **${actualItemName}**`);

      case 'price':
        const parsedPrice = shopSystem.parseAbbreviation(value);
        const price = parseInt(parsedPrice);
        if (isNaN(price) || price < 0) return message.reply("❌ Invalid price!");
        shopSystem.setPrice(actualItemName, price);
        return message.reply(`💵 Updated price of **${actualItemName}** to $${price}`);

      case 'icon':
        shopSystem.setIcon(actualItemName, value);
        return message.reply(`${value} Updated icon of **${actualItemName}** to ${value}`);

      case 'stock':
        const parsedStock = shopSystem.parseAbbreviation(value);
        const stock = parseInt(parsedStock);
        if (isNaN(stock) || stock < -1) return message.reply("❌ Invalid stock amount! Use 'unlimited' or 'inf' for unlimited stock.");
        shopSystem.setStock(actualItemName, stock);
        const stockText = stock === -1 ? "unlimited" : stock;
        return message.reply(`📦 Updated stock of **${actualItemName}** to ${stockText}`);

      case 'usable':
        const parsedUsable = shopSystem.parseAbbreviation(value);
        if (parsedUsable !== true && parsedUsable !== false && parsedUsable !== null) {
          return message.reply("❌ Invalid usable value! Use: t/true (inventory), f/false (immediate), n/none (collectible)");
        }
        shopSystem.setUsable(actualItemName, parsedUsable);
        const usableText = parsedUsable === true ? "true (goes to inventory)" : 
                          parsedUsable === false ? "false (immediate use)" : "none (collectible only)";
        return message.reply(`🔧 Set **${actualItemName}** usable status to: ${usableText}`);

      case 'sellable':
        const parsedSellable = shopSystem.parseAbbreviation(value);
        if (typeof parsedSellable !== 'boolean') {
          return message.reply("❌ Invalid sellable value! Use: t/true or f/false");
        }
        shopSystem.setSellable(actualItemName, parsedSellable);
        return message.reply(`💰 Set **${actualItemName}** sellable status to: ${parsedSellable}`);

      case 'usage_message':
      case 'usage':
        shopSystem.shop[actualItemName].usage_message = value.toLowerCase() === 'none' ? null : value;
        shopSystem.saveShopData();
        const msgText = value.toLowerCase() === 'none' ? 'None' : value;
        return message.reply(`📜 Updated usage message for **${actualItemName}** to: ${msgText}`);

      case 'role_required':
        const roleReq = value.toLowerCase() === 'none' ? null : extractMultipleRoleIds(value);
        shopSystem.setRoleRequired(actualItemName, roleReq);
        const reqText = roleReq ? (Array.isArray(roleReq) ? roleReq.join(', ') : roleReq) : 'None';
        return message.reply(`👑 Updated required role(s) of **${actualItemName}** to: ${reqText}`);

      case 'role_given':
        const roleGiven = value.toLowerCase() === 'none' ? null : extractMultipleRoleIds(value);
        shopSystem.setRoleGiven(actualItemName, roleGiven);
        const givenText = roleGiven ? (Array.isArray(roleGiven) ? roleGiven.join(', ') : roleGiven) : 'None';
        return message.reply(`🎭 Updated role(s) given for **${actualItemName}** to: ${givenText}`);

      case 'role_removed':
        const roleRemoved = value.toLowerCase() === 'none' ? null : extractMultipleRoleIds(value);
        shopSystem.setRoleRemoved(actualItemName, roleRemoved);
        const removedText = roleRemoved ? (Array.isArray(roleRemoved) ? roleRemoved.join(', ') : roleRemoved) : 'None';
        return message.reply(`🗑️ Updated role(s) removed for **${actualItemName}** to: ${removedText}`);

      case 'required_balance':
        const parsedBalance = shopSystem.parseAbbreviation(value);
        const balance = parseInt(parsedBalance);
        if (isNaN(balance) || balance < 0) return message.reply("❌ Invalid balance amount!");
        shopSystem.setRequiredBalance(actualItemName, balance);
        return message.reply(`💳 Updated required balance for **${actualItemName}** to: $${balance}`);

      case 'time_limited':
        const parsedTimeLimited = shopSystem.parseAbbreviation(value);
        if (typeof parsedTimeLimited !== 'boolean') {
          return message.reply("❌ Invalid time_limited value! Use: t/true or f/false");
        }
        shopSystem.shop[actualItemName].time_limited = parsedTimeLimited;
        shopSystem.saveShopData();
        return message.reply(`⏰ Set **${actualItemName}** time limited status to: ${parsedTimeLimited}`);

      case 'time_duration':
      case 'duration':
        if (!shopSystem.parseTimeDuration(value) && value.toLowerCase() !== 'none') {
          return message.reply("❌ Invalid time duration! Use format: 1d (days), 1h (hours), 1m (minutes), 1s (seconds), or 'none'");
        }
        shopSystem.shop[actualItemName].time_duration = value.toLowerCase() === 'none' ? null : value;
        shopSystem.saveShopData();
        const durationText = value.toLowerCase() === 'none' ? 'None' : value;
        return message.reply(`⏱️ Updated time duration for **${actualItemName}** to: ${durationText}`);

      default:
        return message.reply("❌ Invalid property! Available properties: name, description, price, icon, stock, usable, sellable, usage_message, role_required, role_given, role_removed, required_balance, time_limited, time_duration\n\n**Abbreviations:** t=true, f=false, n=none, inf/unlimited=-1\n**Time format:** 1d=1 day, 1h=1 hour, 1m=1 minute, 1s=1 second");
    }
  }

  // ⏰ Edit item time properties (simplified command)
  if (command === "!edititem" && args[1] === "time" && isAdmin) {
    const itemName = args[2];
    const timeLimited = args[3];
    const duration = args[4];
    
    if (!itemName || !timeLimited) {
      return message.reply("❌ Usage: `!edititem time <item_name> <true/false> [duration]`\n\nExamples:\n`!edititem time \"Power Potion\" true 1d`\n`!edititem time \"Magic Sword\" false`");
    }

    // Smart item detection
    const matchingItems = findMatchingItems(itemName, shopSystem.shop);
    
    if (matchingItems.length === 0) {
      return message.reply(`❌ No items found matching "${itemName}"!`);
    }
    
    if (matchingItems.length > 1) {
      const suggestionEmbed = createItemSuggestionEmbed(matchingItems, itemName, "Edit Item Time", "Use the exact item name: !edititem time \"<item name>\" <true/false> [duration]");
      return message.reply({ embeds: [suggestionEmbed] });
    }
    
    const actualItemName = matchingItems[0];
    const parsedTimeLimited = shopSystem.parseAbbreviation(timeLimited);
    
    if (typeof parsedTimeLimited !== 'boolean') {
      return message.reply("❌ Invalid time_limited value! Use: t/true or f/false");
    }

    // Set time_limited property
    shopSystem.shop[actualItemName].time_limited = parsedTimeLimited;
    
    if (parsedTimeLimited) {
      // If enabling time limit, duration is required
      if (!duration) {
        return message.reply("❌ Duration required when enabling time limit! Use format: 1d, 2h, 30m, 45s");
      }
      
      if (!shopSystem.parseTimeDuration(duration)) {
        return message.reply("❌ Invalid time duration! Use format: 1d (days), 1h (hours), 1m (minutes), 1s (seconds)");
      }
      
      shopSystem.shop[actualItemName].time_duration = duration;
      shopSystem.saveShopData();
      
      return message.reply(`⏰ **${actualItemName}** is now time-limited and will expire in **${duration}** after purchase!`);
      
    } else {
      // If disabling time limit, remove duration
      shopSystem.shop[actualItemName].time_duration = null;
      shopSystem.saveShopData();
      
      return message.reply(`♾️ **${actualItemName}** is now permanent (time limit removed)!`);
    }
  }

  // 💰 Add money command (Admin only for testing)
  if (command === "!addmoney" || command === "!am") {
    if (!isAdmin && !userData[userId]?.trusted) {
      return message.reply(
        "🚫 You don't have permission to use this command. Only admins and trusted users can add money.",
      );
    }
    const targetUser = message.mentions.users.first();
    const amount = parseInt(args[2]);

    if (!targetUser) {
      return message.reply("❌ Usage: `!addmoney @user <amount>`");
    }

    if (isNaN(amount) || amount <= 0) {
      return message.reply("❌ Please enter a valid amount.");
    }

    const targetUserId = targetUser.id;

    // Initialize user data if not exists
    if (!userData[targetUserId]) {
      userData[targetUserId] = { cash: 1000, bank: 0 };
    }
    
    // Migrate old balance if needed
    if (userData[targetUserId].balance !== undefined) {
      userData[targetUserId].cash = userData[targetUserId].balance;
      userData[targetUserId].bank = 0;
      delete userData[targetUserId].balance;
    }

    userData[targetUserId].cash += amount;
    saveData();

    const addMoneyEmbed = new EmbedBuilder()
      .setTitle("💰 Money Added")
      .setDescription(
        `Successfully added $${amount} to <@${targetUserId}>\n**New Cash:** $${userData[targetUserId].cash}\n**New Bank:** $${userData[targetUserId].bank}`,
      )
      .setColor("Green")
      .setFooter({ text: "Admin Command - Testing Only" });

    return message.reply({ embeds: [addMoneyEmbed] });
  }

  // 💸 Remove money command (Admin/Trusted only)
  if (command === "!removemoney" || command === "!rm") {
    if (!isAdmin && !userData[userId]?.trusted) {
      return message.reply(
        "🚫 You don't have permission to use this command. Only admins and trusted users can remove money.",
      );
    }

    const targetUser = message.mentions.users.first();
    const amount = parseInt(args[2]);

    if (!targetUser) {
      return message.reply(
        "❌ Usage: `!removemoney @user <amount>` or `!rm @user <amount>`",
      );
    }

    if (isNaN(amount) || amount <= 0) {
      return message.reply("❌ Please enter a valid amount.");
    }

    const targetUserId = targetUser.id;

    // Initialize user data if not exists
    if (!userData[targetUserId]) {
      userData[targetUserId] = { cash: 1000, bank: 0 };
    }
    
    // Migrate old balance if needed
    if (userData[targetUserId].balance !== undefined) {
      userData[targetUserId].cash = userData[targetUserId].balance;
      userData[targetUserId].bank = 0;
      delete userData[targetUserId].balance;
    }

    // Prevent negative balance
    const newCash = Math.max(0, userData[targetUserId].cash - amount);
    const actualRemoved = userData[targetUserId].cash - newCash;
    userData[targetUserId].cash = newCash;
    saveData();

    const removeMoneyEmbed = new EmbedBuilder()
      .setTitle("💸 Money Removed")
      .setDescription(
        `Successfully removed $${actualRemoved} from <@${targetUserId}>\n**New Cash:** $${userData[targetUserId].cash}\n**New Bank:** $${userData[targetUserId].bank}`,
      )
      .setColor("Red")
      .setFooter({ text: "Admin/Trusted Command" });

    return message.reply({ embeds: [removeMoneyEmbed] });
  }

  // 🐔 Chicken Fight Commands
  
  // Quick buy chickens command: !cf <amount>
  if (command === "!cf") {
    // Check if chicken fighting is enabled
    if (!chickenFightEnabled[message.guild.id]) {
      return message.reply("❌ Chicken fighting is not enabled in this server! Ask an admin to enable it with `!enable cf`.");
    }
    
    const amount = parseInt(args[1]);
    if (!amount || amount < 1 || amount > 3) {
      return message.reply("❌ Usage: `!cf <amount>`\nYou can buy 1-3 chickens at once.\nExample: `!cf 2` (buys 2 chickens)");
    }
    
    // Check if chicken item exists in shop
    if (!shopSystem.shop["Chicken"]) {
      return message.reply("❌ Chicken item not found in shop! Contact an admin.");
    }
    
    const chickenPrice = shopSystem.shop["Chicken"].price;
    const totalCost = chickenPrice * amount;
    
    // Check if user has enough money
    if (userData[userId].cash < totalCost) {
      return message.reply(`❌ Not enough cash! You need $${totalCost} to buy ${amount} chicken(s). (Each chicken costs $${chickenPrice})`);
    }
    
    // Check how many chickens user currently has
    const currentChickens = userChickens[userId] ? userChickens[userId].length : 0;
    const maxAllowed = 3 - currentChickens;
    
    if (amount > maxAllowed) {
      if (maxAllowed === 0) {
        return message.reply("❌ You already have 3 chickens! You can't buy more until some die in fights.");
      } else {
        return message.reply(`❌ You can only buy ${maxAllowed} more chicken(s)! You currently have ${currentChickens}/3 chickens.`);
      }
    }
    
    // Buy the chickens
    const results = [];
    let successCount = 0;
    
    for (let i = 0; i < amount; i++) {
      const result = addChicken(userId);
      if (result.success) {
        successCount++;
        userData[userId].cash -= chickenPrice;
      } else {
        results.push(`❌ Failed to create chicken ${i + 1}: ${result.message}`);
        break;
      }
    }
    
    saveData();
    
    if (successCount > 0) {
      const plural = successCount === 1 ? 'chicken' : 'chickens';
      let message_text = `🐔 ✅ Successfully bought ${successCount} ${plural} for $${chickenPrice * successCount}!\n\n`;
      
      if (successCount === 1) {
        // Show stats for single chicken
        const newChicken = userChickens[userId][userChickens[userId].length - 1];
        message_text += `**${newChicken.name}** - HP: ${newChicken.stats.hp} | Attack: ${newChicken.stats.attack} | Speed: ${newChicken.stats.speed}`;
      } else {
        // List all new chickens
        const recentChickens = userChickens[userId].slice(-successCount);
        message_text += recentChickens.map(chicken => 
          `**${chicken.name}** - HP: ${chicken.stats.hp} | Attack: ${chicken.stats.attack} | Speed: ${chicken.stats.speed}`
        ).join('\n');
      }
      
      message_text += `\n\nUse \`!chickens\` to see all your chickens!`;
      
      return message.reply(message_text);
    } else {
      return message.reply(`❌ Failed to buy chickens! ${results.join('\n')}`);
    }
  }

  // Show chicken stats
  if (command === "!chickenstats") {
    const chickenName = args.slice(1).join(" ");
    if (!chickenName) {
      return message.reply("❌ Usage: `!chickenstats <chicken name>`");
    }
    
    const result = getChickenStats(userId, chickenName);
    if (!result.success) {
      return message.reply(result.message);
    }
    
    return message.reply({ embeds: [result.embed] });
  }

  // List user's chickens
  if (command === "!chickens" || command === "!mychickens") {
    const result = getUserChickens(userId);
    if (!result.success) {
      return message.reply(result.message);
    }
    
    return message.reply({ embeds: [result.embed] });
  }

  // Rename chicken
  if (command === "!renamechicken") {
    const args_split = message.content.slice(15).split(" to ");
    if (args_split.length !== 2) {
      return message.reply("❌ Usage: `!renamechicken <old name> to <new name>`\nExample: `!renamechicken Chicken 1 to Rocky`");
    }
    
    const oldName = args_split[0].trim();
    const newName = args_split[1].trim();
    
    if (!oldName || !newName) {
      return message.reply("❌ Please provide both old and new chicken names!");
    }
    
    const result = renameChicken(userId, oldName, newName);
    return message.reply(result.message);
  }

  // Start a chicken fight
  if (command === "!chickenfight") {
    // Check if chicken fighting is enabled in this server
    if (!chickenFightEnabled[message.guild.id]) {
      return message.reply("❌ Chicken fighting is not enabled in this server! Ask an admin to enable it with `!enablechickenfight`.");
    }
    
    const targetUser = message.mentions.users.first();
    const args_remaining = args.slice(2);
    
    if (!targetUser) {
      return message.reply("❌ Usage: `!chickenfight @user <your chicken name> vs <their chicken name>`\nExample: `!chickenfight @user Rocky vs Chicken 1`");
    }
    
    if (targetUser.id === userId) {
      return message.reply("❌ You can't fight your own chickens!");
    }
    
    if (targetUser.bot) {
      return message.reply("❌ You can't fight bots!");
    }
    
    // Parse chicken names from "chicken1 vs chicken2"
    const fullArgs = args_remaining.join(" ");
    const vsParts = fullArgs.split(" vs ");
    
    if (vsParts.length !== 2) {
      return message.reply("❌ Usage: `!chickenfight @user <your chicken name> vs <their chicken name>`\nExample: `!chickenfight @user Rocky vs Chicken 1`");
    }
    
    const userChickenName = vsParts[0].trim();
    const targetChickenName = vsParts[1].trim();
    
    if (!userChickenName || !targetChickenName) {
      return message.reply("❌ Please provide both chicken names!");
    }
    
    // Get both chickens
    const userChickenResult = getChickenForFight(userId, userChickenName);
    if (!userChickenResult.success) {
      return message.reply(`❌ Your chicken: ${userChickenResult.message}`);
    }
    
    const targetChickenResult = getChickenForFight(targetUser.id, targetChickenName);
    if (!targetChickenResult.success) {
      return message.reply(`❌ ${targetUser.username}'s chicken: ${targetChickenResult.message}`);
    }
    
    // Start the fight
    const fightResult = simulateFight(
      { userId: userId, chicken: userChickenResult.chicken },
      { userId: targetUser.id, chicken: targetChickenResult.chicken }
    );
    
    if (fightResult.result === 'draw') {
      // Handle draw (very rare)
      updateChickenAfterFight(userId, userChickenName, false);
      updateChickenAfterFight(targetUser.id, targetChickenName, false);
      
      const drawEmbed = new EmbedBuilder()
        .setTitle("🐔 Chicken Fight - Draw!")
        .setDescription(`${userChickenResult.chicken.name} vs ${targetChickenResult.chicken.name}`)
        .addFields(
          { name: "Result", value: "It's a draw! Both chickens collapsed from exhaustion.", inline: false },
          { name: "Fight Log", value: fightResult.fightLog.join('\n').slice(0, 1024), inline: false }
        )
        .setColor(0x808080);
      
      return message.reply({ embeds: [drawEmbed] });
    }
    
    // Handle win/loss
    const winner = fightResult.winner;
    const loser = fightResult.loser;
    const loserDied = true; // In chicken fights, loser always dies
    
    // Update chicken data
    updateChickenAfterFight(winner.userId, winner.fighter.name, true);
    updateChickenAfterFight(loser.userId, loser.fighter.name, false, loserDied);
    
    // Create fight result embed
    const winnerUser = winner.userId === userId ? message.author : targetUser;
    const loserUser = loser.userId === userId ? message.author : targetUser;
    
    const fightEmbed = new EmbedBuilder()
      .setTitle("🐔 Chicken Fight Results!")
      .setDescription(`**${winner.fighter.name}** vs **${loser.fighter.name}**`)
      .addFields(
        { 
          name: "🏆 Winner", 
          value: `**${winner.fighter.name}** (owned by ${winnerUser.username})`, 
          inline: true 
        },
        { 
          name: "💀 Loser", 
          value: `**${loser.fighter.name}** (owned by ${loserUser.username}) - DIED`, 
          inline: true 
        },
        { 
          name: "📜 Fight Log", 
          value: fightResult.fightLog.slice(-10).join('\n').slice(0, 1024), 
          inline: false 
        }
      )
      .setColor(winner.userId === userId ? 0x00FF00 : 0xFF0000)
      .setFooter({ text: "The loser's chicken has died and been removed from their collection." });
    
    return message.reply({ embeds: [fightEmbed] });
  }

  // Admin command to enable/disable chicken fighting
  if (command === "!enablechickenfight" && isAdmin) {
    chickenFightEnabled[message.guild.id] = true;
    
    // Always ensure chicken item exists in shop when enabled (even if it was somehow removed)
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

  // Handle "!enable cf" command
  if (command === "!enable" && args[1] === "cf" && isAdmin) {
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
    
    console.log("🐔 Chicken fighting enabled via '!enable cf' and item added to shop");
    
    return message.reply("🐔 ✅ Chicken fighting has been **ENABLED** in this server!\n\nPlayers can now:\n• Buy chickens from the shop with `!buy Chicken` or `!cf <amount>`\n• Fight other players' chickens with `!chickenfight @user <chicken1> vs <chicken2>`\n• Use `!chickenstats <chicken>` and `!chickens` to manage their chickens\n\n**Admin Controls:**\n• `!setprice Chicken <amount>` - Change chicken price\n• `!setstock Chicken <amount>` - Set stock limit (-1 for unlimited)\n• `!disable cf` - Disable chicken fighting");
  }

  // Handle "!enable chickenfight" command  
  if (command === "!enable" && args[1] === "chickenfight" && isAdmin) {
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
    
    console.log("🐔 Chicken fighting enabled via '!enable chickenfight' and item added to shop");
    
    return message.reply("🐔 ✅ Chicken fighting has been **ENABLED** in this server!\n\nPlayers can now:\n• Buy chickens from the shop with `!buy Chicken` or `!cf <amount>`\n• Fight other players' chickens with `!chickenfight @user <chicken1> vs <chicken2>`\n• Use `!chickenstats <chicken>` and `!chickens` to manage their chickens\n\n**Admin Controls:**\n• `!setprice Chicken <amount>` - Change chicken price\n• `!setstock Chicken <amount>` - Set stock limit (-1 for unlimited)\n• `!disable cf` - Disable chicken fighting");
  }

  if (command === "!disablechickenfight" && isAdmin) {
    chickenFightEnabled[message.guild.id] = false;
    
    return message.reply("🐔 ❌ Chicken fighting has been **DISABLED** in this server!\n\nThe Chicken item is now hidden from the shop. Existing chickens will remain in player inventories but cannot be used to fight.\n\n**To re-enable:** Use `!enablechickenfight` or `!enable cf`");
  }

  // Handle "!disable cf" command
  if (command === "!disable" && args[1] === "cf" && isAdmin) {
    chickenFightEnabled[message.guild.id] = false;
    
    return message.reply("🐔 ❌ Chicken fighting has been **DISABLED** in this server!\n\nThe Chicken item is now hidden from the shop. Existing chickens will remain in player inventories but cannot be used to fight.\n\n**To re-enable:** Use `!enable cf`");
  }

  // Handle "!disable chickenfight" command
  if (command === "!disable" && args[1] === "chickenfight" && isAdmin) {
    chickenFightEnabled[message.guild.id] = false;
    
    return message.reply("🐔 ❌ Chicken fighting has been **DISABLED** in this server!\n\nThe Chicken item is now hidden from the shop. Existing chickens will remain in player inventories but cannot be used to fight.\n\n**To re-enable:** Use `!enable chickenfight`");
  }

  // Debug command to check shop items (admin only)
  if (command === "!debugshop" && isAdmin) {
    const shopItems = Object.keys(shopSystem.shop);
    const hasChicken = shopSystem.shop["Chicken"] ? "✅ EXISTS" : "❌ MISSING";
    const chickenEnabled = chickenFightEnabled[message.guild.id] ? "✅ ENABLED" : "❌ DISABLED";
    
    return message.reply(`**🔍 Shop Debug Info:**\n\n**Total Items:** ${shopItems.length}\n**Items:** ${shopItems.join(', ') || 'None'}\n\n**Chicken Item:** ${hasChicken}\n**Chicken Fighting:** ${chickenEnabled}\n\n*Use this to troubleshoot chicken fighting issues.*`);
  }
});

client.login(process.env.TOKEN);
