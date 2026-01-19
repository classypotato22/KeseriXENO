const { Client, GatewayIntentBits, EmbedBuilder, Collection } = require("discord.js");
const fs = require("fs");
const path = require("path");
require("dotenv").config();

// Import existing game modules
const blackjack = require("./games/blackjack");
const slotmachine = require("./games/slotmachine");
const roulette = require("./games/roulette");
const russian = require("./games/russianroulette");
const shopSystem = require("./games/shop");

// Import utilities
const helpers = require("./utils/helpers/helpers");
const permissions = require("./utils/permissions/permissions");

// Store ongoing item creation sessions
const itemCreationSessions = new Map();

// Chicken Fight System
const chickenDataPath = path.join(__dirname, 'data', 'chickens.json');
let userChickens = {};
let chickenFightEnabled = {}; // Track enabled servers

// Initialize Discord client
const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
    GatewayIntentBits.GuildMessageReactions,
  ],
});

// Command collection
client.commands = new Collection();

// Load commands dynamically
function loadCommands() {
  const commandFolders = fs.readdirSync('./commands');
  
  for (const folder of commandFolders) {
    const commandFiles = fs.readdirSync(`./commands/${folder}`).filter(file => file.endsWith('.js'));
    
    for (const file of commandFiles) {
      const filePath = path.join(__dirname, 'commands', folder, file);
      const command = require(filePath);
      
      if (command.name) {
        client.commands.set(command.name, command);
        console.log(`✅ Loaded command: ${command.name} from ${folder}/${file}`);
      } else {
        console.log(`⚠️ Command in ${folder}/${file} is missing required properties.`);
      }
    }
  }
}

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

// Load user data for economy
const dataPath = path.join(__dirname, 'userData.json');
let userData = {};

function loadData() {
  try {
    if (fs.existsSync(dataPath)) {
      const data = fs.readFileSync(dataPath, 'utf8');
      userData = JSON.parse(data);
    }
  } catch (error) {
    console.error('Error loading user data:', error);
    userData = {};
  }
}

function saveData() {
  try {
    fs.writeFileSync(dataPath, JSON.stringify(userData, null, 2));
  } catch (error) {
    console.error('Error saving user data:', error);
  }
}

// Helper functions for chicken system
function generateRandomStats() {
  return {
    hp: Math.floor(Math.random() * 6) + 5,     // 5-10 HP
    attack: Math.floor(Math.random() * 6) + 3,  // 3-8 Attack  
    speed: Math.floor(Math.random() * 6) + 2,   // 2-7 Speed
    luck: Math.floor(Math.random() * 10) + 1    // 1-10 Luck (affects crits & dodges)
  };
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

// Bot ready event
client.once('ready', () => {
  console.log(`🤖 Bot logged in as ${client.user.tag}!`);
  
  // Load data
  loadData();
  loadChickenData();
  
  // Load commands
  loadCommands();
  
  // Initialize systems
  initializeChickenSystem();
  
  console.log('🚀 Bot is ready!');
});

// Message event handler
client.on('messageCreate', async (message) => {
  if (message.author.bot) return;

  const userId = message.author.id;
  
  // Initialize user data
  helpers.initializeUserData(userData, userId);

  const args = message.content.split(" ");
  const command = args[0].toLowerCase();

  // Handle help command directly
  if (command === "!help") {
    const helpMsg = `
  🎰 **Casino Games**
  - \`!bj\`, \`!blackjack\` – Play blackjack
  - \`!slots\`, \`!sm\` – Play slots
  - \`!roulette\`, \`!r\` – Play roulette
  - \`!rr\`, \`!russian\` – Russian roulette

  🛍️ **Shop & Economy**
  - \`!shop\` – View available items
  - \`!buy <item>\` – Purchase an item
  - \`!inventory\` – Check your items (shows expiration times for time-limited items)
  - \`!use <item>\` – Use an item from inventory
  - \`!sell @user <item>\` – Sell an item to another user (interactive trading)

  🐔 **Chicken Fighting** *(if enabled by admin)*
  - \`!chickenfight @user <your chicken> vs <their chicken>\` – Challenge another player's chicken
  - \`!buy Chicken\` or \`!cf <amount>\` – Buy 1-3 chickens from shop
  - \`!chickens\` – List your chickens
  - \`!chickenstats <chicken>\` – View chicken stats
  - \`!renamechicken <old name> to <new name>\` – Rename a chicken

  💰 **Economy**
  - \`!balance\` or \`!bal\` – Check your cash and bank balance
  - \`!dep <amount>\` – Deposit cash to bank
  - \`!give @user <amount>\`, \`!send\`, \`!transfer\` – Give cash to another user (use 'all' for everything)
  - \`!leaderboard\` or \`!lb\` – Money leaderboard
  - \`!daily\` – Claim daily reward

  👑 **Admin/Trusted Only**
  - \`!additem\` – Add new shop items (interactive)
  - \`!delitem <name>\` – Delete shop items
  - \`!setprice <item> <price>\` – Change item prices
  - \`!editdesc <item> | <description>\` – Edit item descriptions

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

  // Create shared context for all commands
  const commandContext = {
    shopSystem,
    chickenFightEnabled,
    userData,
    saveData,
    userChickens,
    saveChickenData,
    itemCreationSessions,
    addChicken,
    handleRoleChanges: helpers.handleRoleChanges,
    findMatchingItems: helpers.findMatchingItems,
    createItemSuggestionEmbed: helpers.createItemSuggestionEmbed,
    extractRoleId: helpers.extractRoleId,
    helpers,
    permissions
  };

  // Try to execute command through modules
  let commandExecuted = false;

  // Execute admin commands
  if (client.commands.has('admin')) {
    const adminResult = await client.commands.get('admin').execute(message, args, client, commandContext);
    if (adminResult !== false) {
      commandExecuted = true;
    }
  }

  // Execute chicken commands
  if (!commandExecuted && client.commands.has('chicken')) {
    const chickenResult = await client.commands.get('chicken').execute(message, args, client, commandContext);
    if (chickenResult !== false) {
      commandExecuted = true;
    }
  }

  // Execute shop commands
  if (!commandExecuted && client.commands.has('shop')) {
    const shopResult = await client.commands.get('shop').execute(message, args, client, commandContext);
    if (shopResult !== false) {
      commandExecuted = true;
    }
  }

  // Execute economy commands
  if (!commandExecuted && client.commands.has('economy')) {
    const economyResult = await client.commands.get('economy').execute(message, args, client, commandContext);
    if (economyResult !== false) {
      commandExecuted = true;
    }
  }

  // Handle game commands that aren't modularized yet
  if (!commandExecuted) {
    // Existing game logic for blackjack, slots, etc. would go here
    // For now, we'll keep the original game command handling from the main file
    
    // Handle non-modularized commands
    if (command === "!bj" || command === "!blackjack") {
      // Original blackjack logic...
      return;
    }
    
    if (command === "!slots" || command === "!sm") {
      // Original slots logic...
      return;
    }
    
    if (command === "!roulette" || command === "!r") {
      // Original roulette logic...
      return;
    }
    
    if (command === "!rr" || command === "!russian") {
      // Original russian roulette logic...
      return;
    }
  }
});

// Login bot
client.login(process.env.TOKEN);
