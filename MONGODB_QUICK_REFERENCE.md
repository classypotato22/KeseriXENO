# MongoDB Integration - Quick Reference

## 🚀 Quick Start

### 1. Install Dependencies
```bash
npm install
```

### 2. Setup MongoDB
**Local:**
```bash
# Start MongoDB service
mongod --dbpath ./data/db
```

**Cloud (Atlas):**
1. Go to https://www.mongodb.com/cloud/atlas
2. Create free cluster
3. Get connection string

### 3. Configure .env
```env
TOKEN=your_bot_token
MONGODB_URI=mongodb://localhost:27017/casino-bot
```

### 4. Migrate Data
```bash
node utils/migrate.js
```

### 5. Start Bot
```bash
node index.js
```

## 📚 DAL Functions Reference

### User Operations
```javascript
// Get user (creates if doesn't exist, updates profile)
const user = await dal.getUser(userId, discordUser);
// Returns: { userId, username, displayName, cash, bank, total, wins, ... }

// Get balance only
const balance = await dal.getBalance(userId);
// Returns: { cash, bank, total }

// Update balance
await dal.updateBalance(userId, 5000, 2000, discordUser);
// Sets cash=5000, bank=2000

// Add/subtract money
await dal.addMoney(userId, 500, 0, discordUser);
// Adds 500 to cash (use negative for subtract)
```

### Game Operations
```javascript
// Record game result
await dal.recordGame(userId, 'blackjack', true, 500, discordUser);
// Params: userId, gameType, won (boolean), amount, discordUser
// Auto-updates wins/losses and balance
```

### Leaderboard Operations
```javascript
// Get leaderboard (ALWAYS from MongoDB)
const leaderboard = await dal.getLeaderboard('money', 10);
// Returns: [{ rank, userId, username, displayName, value }, ...]

// Get user rank
const rankData = await dal.getUserRank(userId, 'money');
// Returns: { rank, value } or null
```

## 🎮 Game Types

Supported game types for `recordGame()`:
- `'blackjack'`
- `'slotmachine'` or `'slots'`
- `'roulette'`
- `'russian'`
- `'chickenfight'`
- `'doubleornothing'`
- `'dice'`
- `'spin'`
- `'mines'`
- `'duel'`
- `'poker'`

## 🏆 Leaderboard Categories

Categories for `getLeaderboard()` and `getUserRank()`:
- `'money'` - Total cash + bank
- `'blackjack'` - Blackjack wins
- `'slotmachine'` - Slot machine wins
- `'roulette'` - Roulette wins
- `'russian'` - Russian roulette wins

## 🔍 Checking MongoDB Status

```javascript
const db = require('./utils/db');

if (db.isDbConnected()) {
  console.log('MongoDB is connected');
  // Use MongoDB
} else {
  console.log('MongoDB not connected');
  // Use fallback
}
```

## 📊 Example Usage

### Example 1: Give Money to User
```javascript
// Old way (JSON)
userData[userId].cash += 1000;
saveData();

// New way (MongoDB)
await dal.addMoney(userId, 1000, 0, message.author);
```

### Example 2: Record Game Win
```javascript
// Old way (JSON)
userData[userId].wins.blackjack++;
userData[userId].cash += winAmount;
saveData();

// New way (MongoDB)
await dal.recordGame(userId, 'blackjack', true, winAmount, message.author);
```

### Example 3: Get Leaderboard
```javascript
// Old way (cache)
const leaderboard = leaderboardCache.getLeaderboard(guildId, 'money');

// New way (MongoDB - ALWAYS)
const leaderboard = await dal.getLeaderboard('money', 10);
// Includes usernames, never "Unknown"
```

### Example 4: Get User Balance
```javascript
// Old way (JSON)
const cash = userData[userId].cash || 0;
const bank = userData[userId].bank || 0;

// New way (MongoDB)
const { cash, bank, total } = await dal.getBalance(userId);
```

## 🛠️ Migration Commands

### Run Migration
```bash
node utils/migrate.js
```

### Check Migration Status
- Check console output for summary
- Backup file created: `userData.backup.[timestamp].json`
- Original file preserved

## ⚡ Performance Tips

1. **Always pass discordUser** - Updates cached profile
   ```javascript
   await dal.getUser(userId, message.author); // ✅ Good
   await dal.getUser(userId); // ⚠️ Works but doesn't update profile
   ```

2. **Use recordGame for game results** - Single operation
   ```javascript
   // Instead of:
   await dal.addMoney(userId, winAmount);
   await updateWins(userId, gameType);
   
   // Do this:
   await dal.recordGame(userId, gameType, true, winAmount, discordUser);
   ```

3. **Batch operations when possible**
   ```javascript
   // For bulk updates, use bulkUpdateProfiles
   await dal.bulkUpdateProfiles([
     { userId: '123', username: 'User1', displayName: 'User One' },
     { userId: '456', username: 'User2', displayName: 'User Two' }
   ]);
   ```

## 🔐 Environment Variables

Required:
```env
TOKEN=your_discord_bot_token
MONGODB_URI=your_mongodb_connection_string
```

Optional:
```env
WEB_PANEL_ENABLED=true
WEB_PANEL_PORT=3000
WEB_PANEL_SECRET=your_secret_key
```

## 🐛 Common Errors

### "MongoDB URI not provided"
- Add `MONGODB_URI` to `.env` file

### "Failed to connect to MongoDB"
- Check MongoDB is running
- Verify connection string
- Check network/firewall

### "User not found"
- Use `dal.getUser()` which creates if doesn't exist
- Or handle null return from `getBalance()`

### Leaderboard shows "Unknown"
- Ensure `discordUser` parameter passed
- Users must interact once to cache profile
- Check `updateProfile` being called

## 📞 Support

If you encounter issues:
1. Check bot console logs
2. Verify MongoDB connection
3. Review MONGODB_IMPLEMENTATION.md
4. Check migration completed successfully

## ✅ Verification Checklist

After setup, verify:
- [ ] MongoDB connected (check bot logs)
- [ ] Migration completed successfully
- [ ] `!lb` shows usernames (not "Unknown")
- [ ] Dashboard shows correct data
- [ ] Leaderboard footer shows "Live data from MongoDB"
- [ ] Balance commands work
- [ ] Game wins recorded correctly

## 🎯 Key Differences

| Feature | Old (JSON) | New (MongoDB) |
|---------|-----------|---------------|
| Data storage | userData.json | MongoDB database |
| Leaderboard | Cache-based | Always from DB |
| User resolution | Fetch from Discord | Cached in DB |
| "Unknown" users | Common | Never happens |
| Dashboard sync | Manual cache updates | Automatic |
| Performance | Slow for large data | Fast with indexes |
| Scalability | Limited | Unlimited |

## 📖 Full Documentation

See `MONGODB_IMPLEMENTATION.md` for complete documentation.
