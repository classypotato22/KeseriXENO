/**
 * Data Migration Script
 * 
 * Migrates existing userData.json to MongoDB.
 * Run once to transfer data, then switch to MongoDB-only mode.
 * 
 * Usage: node web/migrate.js
 */

const fs = require('fs');
const path = require('path');
require('dotenv').config();

const db = require('./db');
const Balance = require('./models/Balance');
const Transaction = require('./models/Transaction');

const DATA_PATH = path.join(__dirname, '..', 'userData.json');

async function migrate() {
    console.log('🔄 Starting data migration...\n');

    try {
        // Connect to MongoDB
        await db.connect();
        console.log('✅ Connected to MongoDB\n');

        // Load existing data
        if (!fs.existsSync(DATA_PATH)) {
            console.log('⚠️ No userData.json found. Nothing to migrate.');
            return;
        }

        const rawData = fs.readFileSync(DATA_PATH, 'utf8');
        const userData = JSON.parse(rawData);

        const userIds = Object.keys(userData).filter(id => /^\d{17,19}$/.test(id));
        console.log(`📊 Found ${userIds.length} users to migrate\n`);

        let migrated = 0;
        let skipped = 0;
        let errors = 0;

        for (const discordId of userIds) {
            try {
                const data = userData[discordId];

                // Check if already migrated
                const existing = await Balance.findOne({ discordId });
                if (existing) {
                    console.log(`⏭️ Skipping ${discordId} (already exists)`);
                    skipped++;
                    continue;
                }

                // Create balance record
                const balance = new Balance({
                    discordId,
                    cash: data.cash || data.balance || 1000,
                    bank: data.bank || 0,
                    wins: {
                        blackjack: data.wins?.blackjack || 0,
                        slotmachine: data.wins?.slotmachine || data.wins?.slots || 0,
                        roulette: data.wins?.roulette || 0,
                        russian: data.wins?.russian || 0,
                        doubleornothing: data.wins?.doubleornothing || 0,
                        dice: data.wins?.dice || 0,
                        luckyspin: data.wins?.luckyspin || 0,
                        mines: data.wins?.mines || 0,
                        duel: data.wins?.duel || 0,
                        poker: data.wins?.poker || 0,
                        chickenfight: data.wins?.chickenfight || 0
                    },
                    lastDaily: data.lastDaily ? new Date(data.lastDaily) : null,
                    lastWork: data.lastWork ? new Date(data.lastWork) : null,
                    lastCrime: data.lastCrime ? new Date(data.lastCrime) : null,
                    lastRob: data.lastRob ? new Date(data.lastRob) : null,
                    inventory: data.inventory || []
                });

                await balance.save();

                // Log migration transaction
                await Transaction.log({
                    discordId,
                    type: 'admin_add',
                    amount: balance.cash + balance.bank,
                    metadata: { reason: 'Data migration from JSON', source: 'migrate.js' },
                    balanceAfter: balance.cash + balance.bank
                });

                console.log(`✅ Migrated ${discordId}: $${balance.cash} cash, $${balance.bank} bank`);
                migrated++;

            } catch (err) {
                console.error(`❌ Error migrating ${discordId}:`, err.message);
                errors++;
            }
        }

        // Migrate server settings if present
        if (userData.serverSettings) {
            const ServerConfig = require('./models/ServerConfig');
            const serverIds = Object.keys(userData.serverSettings);

            console.log(`\n📡 Migrating ${serverIds.length} server configs...`);

            for (const guildId of serverIds) {
                try {
                    const settings = userData.serverSettings[guildId];

                    await ServerConfig.findOneAndUpdate(
                        { guildId },
                        {
                            $set: {
                                minBet: settings.minBet || 0,
                                maxBet: settings.maxBet || null,
                                gamesPaused: settings.gamesPaused || false
                            }
                        },
                        { upsert: true, new: true }
                    );

                    console.log(`✅ Migrated server config: ${guildId}`);
                } catch (err) {
                    console.error(`❌ Error migrating server ${guildId}:`, err.message);
                }
            }
        }

        console.log('\n' + '='.repeat(50));
        console.log('📊 Migration Summary:');
        console.log(`   ✅ Migrated: ${migrated}`);
        console.log(`   ⏭️ Skipped:  ${skipped}`);
        console.log(`   ❌ Errors:   ${errors}`);
        console.log('='.repeat(50));

        // Backup original file
        const backupPath = DATA_PATH.replace('.json', `.backup-${Date.now()}.json`);
        fs.copyFileSync(DATA_PATH, backupPath);
        console.log(`\n💾 Backup created: ${backupPath}`);

    } catch (error) {
        console.error('❌ Migration failed:', error);
        process.exit(1);
    } finally {
        await db.disconnect();
    }
}

// Run if called directly
if (require.main === module) {
    migrate().then(() => {
        console.log('\n✅ Migration complete!');
        process.exit(0);
    });
}

module.exports = { migrate };
