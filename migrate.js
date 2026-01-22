/**
 * Migration Script: JSON → MongoDB
 * 
 * Run this once to migrate existing data to MongoDB.
 * After running, legacy JSON files can be deleted.
 */

require('dotenv').config();
const fs = require('fs');
const path = require('path');

async function migrate() {
    console.log('🚀 Starting migration to MongoDB...\n');

    // Initialize services
    const services = require('./services');
    await services.init();

    const economy = services.economy;
    const shopService = services.shop;

    // ==========================================
    // 1. Migrate userData.json (if not already done)
    // ==========================================
    const userDataPath = path.join(__dirname, 'userData.json');
    if (fs.existsSync(userDataPath)) {
        console.log('📊 Migrating userData.json...');
        try {
            const userData = JSON.parse(fs.readFileSync(userDataPath, 'utf8'));
            let count = 0;

            for (const [discordId, data] of Object.entries(userData)) {
                const cash = data.cash || data.balance || 0;
                const bank = data.bank || 0;

                // Use economy service to set initial balance
                await economy.ensureUser(discordId);
                const current = await economy.getBalance(discordId);

                // Only migrate if user has no balance yet
                if (current.cash === 0 && current.bank === 0 && (cash > 0 || bank > 0)) {
                    await economy.addCash(discordId, cash);
                    await economy.deposit(discordId, bank);
                }

                count++;
            }

            console.log(`  ✅ Migrated ${count} users`);
        } catch (error) {
            console.error('  ❌ Error migrating userData:', error.message);
        }
    } else {
        console.log('📊 No userData.json found (already migrated or new install)');
    }

    // ==========================================
    // 2. Migrate shop.json
    // ==========================================
    const shopPath = path.join(__dirname, 'data', 'shop.json');
    if (fs.existsSync(shopPath)) {
        console.log('\n🛍️ Migrating shop.json...');
        try {
            const shopData = JSON.parse(fs.readFileSync(shopPath, 'utf8'));
            await shopService.migrateFromJson(shopData);
            console.log(`  ✅ Migrated ${Object.keys(shopData).length} shop items`);
        } catch (error) {
            console.error('  ❌ Error migrating shop:', error.message);
        }
    } else {
        console.log('\n🛍️ No shop.json found');
    }

    // ==========================================
    // 3. Migrate inventory.json
    // ==========================================
    const inventoryPath = path.join(__dirname, 'data', 'inventory.json');
    if (fs.existsSync(inventoryPath)) {
        console.log('\n📦 Migrating inventory.json...');
        try {
            const inventoryData = JSON.parse(fs.readFileSync(inventoryPath, 'utf8'));
            const Inventory = shopService.Inventory;

            let count = 0;
            for (const [discordId, items] of Object.entries(inventoryData)) {
                if (!items || items.length === 0) continue;

                const formattedItems = items.map(item => {
                    if (typeof item === 'string') {
                        return { name: item, purchasedAt: new Date() };
                    }
                    return {
                        name: item.name,
                        purchasedAt: item.purchasedAt ? new Date(item.purchasedAt) : new Date(),
                        expiresAt: item.expiresAt ? new Date(item.expiresAt) : undefined
                    };
                });

                await Inventory.findOneAndUpdate(
                    { discordId },
                    { $set: { items: formattedItems } },
                    { upsert: true }
                );
                count++;
            }

            console.log(`  ✅ Migrated ${count} user inventories`);
        } catch (error) {
            console.error('  ❌ Error migrating inventory:', error.message);
        }
    } else {
        console.log('\n📦 No inventory.json found');
    }

    // ==========================================
    // Done
    // ==========================================
    console.log('\n✅ Migration complete!');
    console.log('\nYou can now safely delete these files:');
    console.log('  - userData.json');
    console.log('  - data/shop.json');
    console.log('  - data/inventory.json');
    console.log('  - data/leaderboardCache.json');

    await services.shutdown();
    process.exit(0);
}

migrate().catch(error => {
    console.error('Migration failed:', error);
    process.exit(1);
});
