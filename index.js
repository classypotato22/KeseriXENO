const { Client, GatewayIntentBits, EmbedBuilder, Collection } = require("discord.js");
const fs = require("fs");
const path = require("path");
require("dotenv").config();

// Import existing game modules
const blackjack = require("./games/blackjack");
const slots = require("./games/slots");
const roulette = require("./games/roulette");
const russian = require("./games/russianroulette");
const shopSystem = require("./games/shop");

// Import utilities
const helpers = require("./utils/helpers/helpers");
const permissions = require("./utils/permissions/permissions");

// Card emoji mapping for games
const cardEmojiMap = {
  // Suits
  "♠": "♠️", "♣": "♣️", "♥": "♥️", "♦": "♦️",
  
  // Custom card emojis with actual IDs
  // Test if custom emojis work, fallback to Unicode/text if not
  // Spades
  "SA": "<:SA:1392193633310085291>", "S2": "<:S2:1392193617828778025>", "S3": "<:S3:1392193603304161461>", "S4": "<:S4:1392193590654013501>", "S5": "<:S5:1392193575831208138>", 
  "S6": "<:S6:1392193564100001893>", "S7": "<:S7:1392193550996869291>", "S8": "<:S8:1392193536056885418>", "S9": "<:S9:1392193522144383168>", "S10": "<:S10:1392193503324278834>", 
  "SJ": "🂫", "SQ": "<:SQ:1392193644580307055>", "SK": "<:SK:1392193656139550770>",
  
  // Hearts  
  "HA": "<:HA:1392193438673535167>", "H2": "<:H2:1392193419996041368>", "H3": "<:H3:1392193407782490142>", "H4": "<:H4:1392193388841013393>", "H5": "<:H5:1392193366187442286>",
  "H6": "<:H6:1392193354795581654>", "H7": "<:H7:1392193339683766424>", "H8": "<:H8:1392193290169876682>", "H9": "<:H9:1392193267298467851>", "H10": "<:H10:1392193251766964275>",
  "HJ": "🂻", "HQ": "<:HQ:1392193466787823797>", "HK": "<:HK:1392193487172272348>",
  
  // Diamonds
  "DA": "<:DA:1392193177414402119>", "D2": "<:D2:1392193161778167888>", "D3": "<:D3:1392193152273612971>", "D4": "<:D4:1392193142035582976>", "D5": "<:D5:1392193130971005079>",
  "D6": "<:D6:1392193119323164873>", "D7": "<:D7:1392193108137218128>", "D8": "<:D8:1392193098767007908>", "D9": "<:D9:1392193087933124609>", "D10": "<:D10:1392193072854732800>",
  "DJ": "🃋", "DQ": "<:DQ:1392193206065692692>", "DK": "<:DK:1392193225233797262>",
  
  // Clubs
  "CA": "<:CA:1392192954223034408>", "C2": "<:C2:1392192830520426516>", "C3": "<:C3:1392192840255279205>", "C4": "<:C4:1392192849386143885>", "C5": "<:C5:1392192860471951511>",
  "C6": "<:C6:1392192899977973918>", "C7": "<:C7:1392192913810788402>", "C8": "<:C8:1392192924527235112>", "C9": "<:C9:1392192933624676373>", "C10": "<:C10:1392192943116521492>",
  "CJ": "🃛", "CQ": "<:CQ:1392192977358819328>", "CK": "<:CK:1392192967908786307>",
  
  // Fallback to Unicode cards if custom emojis fail
  "A♠": "🂡", "2♠": "🂢", "3♠": "🂣", "4♠": "🂤", "5♠": "🂥", "6♠": "🂦", "7♠": "🂧", "8♠": "🂨", "9♠": "🂩", "10♠": "🂪", "J♠": "🂫", "Q♠": "🂭", "K♠": "🂮",
  "A♥": "🂱", "2♥": "🂲", "3♥": "🂳", "4♥": "🂴", "5♥": "🂵", "6♥": "🂶", "7♥": "🂷", "8♥": "🂸", "9♥": "🂹", "10♥": "🂺", "J♥": "🂻", "Q♥": "🂽", "K♥": "🂾",
  "A♦": "🃁", "2♦": "🃂", "3♦": "🃃", "4♦": "🃄", "5♦": "🃅", "6♦": "🃆", "7♦": "🃇", "8♦": "🃈", "9♦": "🃉", "10♦": "🃊", "J♦": "🃋", "Q♦": "🃍", "K♦": "🃎",
  "A♣": "🃑", "2♣": "🃒", "3♣": "🃓", "4♣": "🃔", "5♣": "🃕", "6♣": "🃖", "7♣": "🃗", "8♣": "🃘", "9♣": "🃙", "10♣": "🃚", "J♣": "🃛", "Q♣": "🃝", "K♣": "🃞",
  
  // Game controls
  "BLANK": "<:BLANK:1392192816490217482>", // Custom card back
  "hit": "🂡",
  "stand": "🂠"
};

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

// Helper function to extract multiple role IDs
function extractMultipleRoleIds(input) {
  if (!input || input.toLowerCase() === 'none') return null;
  
  // Split by commas and clean each role ID
  const roleIds = input.split(',').map(id => helpers.extractRoleId(id.trim())).filter(id => id);
  
  return roleIds.length > 0 ? (roleIds.length === 1 ? roleIds[0] : roleIds) : null;
}

// Handle interactive item creation response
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

// Message event handler
client.on('messageCreate', async (message) => {
  if (message.author.bot) return;

  const userId = message.author.id;
  
  // Initialize user data
  helpers.initializeUserData(userData, userId);

  // Handle interactive item creation sessions FIRST
  const activeSession = Array.from(itemCreationSessions.values()).find(
    session => session.userId === userId && session.channelId === message.channel.id
  );

  if (activeSession) {
    await handleItemCreationResponse(message, activeSession);
    return;
  }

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

  // Execute games commands
  if (!commandExecuted && client.commands.has('games')) {
    const gamesContext = { 
      ...commandContext, 
      blackjack, 
      slots, 
      roulette, 
      russian, 
      cardEmojiMap 
    };
    const gamesResult = await client.commands.get('games').execute(message, args, client, gamesContext);
    if (gamesResult !== false) {
      commandExecuted = true;
    }
  }

  // Handle any remaining unprocessed commands
  if (!commandExecuted) {
    // Any additional command handling can go here
  }
});

// Login bot
client.login(process.env.TOKEN);
