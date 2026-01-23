/**
 * Migration Script: userData.json -> MongoDB
 * Migrates existing user data from JSON file to MongoDB
 * 
 * Usage: node utils/migrate.js
 */

require('dotenv').config();
const fs = require('fs');
const path = require('path');
const db = require('./db');
const User = require('./UserModel');

const DATA_PATH = path.join(__dirname, '..', 'userData.json');

async function migrate() {
  console.log('🔄 Starting migration from userData.json to MongoDB...');
  
  // Connect to MongoDB
  const mongoUri = process.env.MONGODB_URI;
  if (!mongoUri) {
    console.error('❌ MONGODB_URI not set in .env file');
    process.exit(1);
  }

  const connected = await db.connect(mongoUri);
  if (!connected) {
    console.error('❌ Failed to connect to MongoDB');
    process.exit(1);
  }

  // Load JSON data
  let userData = {};
  try {
    if (fs.existsSync(DATA_PATH)) {
      const data = fs.readFileSync(DATA_PATH, 'utf8');
      userData = JSON.parse(data);
      console.log(`✅ Loaded userData.json (${Object.keys(userData).length} entries)`);
    } else {
      console.log('⚠️ userData.json not found, nothing to migrate');
      await db.disconnect();
      return;
    }
  } catch (error) {
    console.error('❌ Error loading userData.json:', error);
    await db.disconnect();
    process.exit(1);
  }

  // Migrate each user
  let migrated = 0;
  let skipped = 0;
  let errors = 0;

  for (const [userId, data] of Object.entries(userData)) {
    // Skip serverSettings
    if (userId === 'serverSettings') {
      skipped++;
      continue;
    }

    // Skip invalid user IDs
    if (!/^\d+$/.test(userId)) {
      console.warn(`⚠️ Skipping invalid userId: ${userId}`);
      skipped++;
      continue;
    }

    try {
      // Check if user already exists
      let user = await User.findOne({ userId });
      
      if (user) {
        console.log(`ℹ️ User ${userId} already exists, updating...`);
      } else {
        user = new User({ userId });
      }

      // Migrate economy data
      user.cash = data.cash || data.balance || 1000;
      user.bank = data.bank || 0;

      // Migrate game wins
      if (data.wins) {
        user.wins = {
          blackjack: data.wins.blackjack || 0,
          slotmachine: data.wins.slotmachine || data.wins.slots || 0,
          slots: data.wins.slots || data.wins.slotmachine || 0,
          roulette: data.wins.roulette || 0,
          russian: data.wins.russian || 0,
          chickenfight: data.wins.chickenfight || 0,
          doubleornothing: data.wins.doubleornothing || 0,
          dice: data.wins.dice || 0,
          spin: data.wins.spin || 0,
          mines: data.wins.mines || 0,
          duel: data.wins.duel || 0,
          poker: data.wins.poker || 0
        };
      }

      // Migrate inventory
      if (data.inventory && Array.isArray(data.inventory)) {
        user.inventory = data.inventory.map(item => ({
          itemName: item.itemName || item.name,
          quantity: item.quantity || 1,
          purchaseDate: item.purchaseDate ? new Date(item.purchaseDate) : new Date(),
          expiryDate: item.expiryDate ? new Date(item.expiryDate) : null
        }));
      }

      // Migrate daily reward
      if (data.lastDaily) {
        user.lastDaily = data.lastDaily;
      }

      // Set last activity
      user.lastActivity = new Date();

      await user.save();
      migrated++;
      
      if (migrated % 10 === 0) {
        console.log(`✅ Migrated ${migrated} users...`);
      }
    } catch (error) {
      console.error(`❌ Error migrating user ${userId}:`, error.message);
      errors++;
    }
  }

  console.log('\n📊 Migration Summary:');
  console.log(`✅ Migrated: ${migrated}`);
  console.log(`⏭️ Skipped: ${skipped}`);
  console.log(`❌ Errors: ${errors}`);
  console.log(`📈 Total processed: ${migrated + skipped + errors}`);

  // Backup original file
  const backupPath = DATA_PATH.replace('.json', `.backup.${Date.now()}.json`);
  try {
    fs.copyFileSync(DATA_PATH, backupPath);
    console.log(`\n💾 Backup created: ${backupPath}`);
  } catch (error) {
    console.error('⚠️ Failed to create backup:', error.message);
  }

  await db.disconnect();
  console.log('\n✅ Migration complete!');
}

// Run migration
migrate().catch(error => {
  console.error('❌ Migration failed:', error);
  process.exit(1);
});
