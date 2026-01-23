# Casino Bot - Discord Economy & Games Bot

A feature-rich Discord bot with casino games, economy system, and web dashboard.

## 🆕 Latest Update: MongoDB Integration

The bot now uses MongoDB as the primary data source for improved reliability and performance.

### Key Features
- ✅ **Leaderboard Always Correct** - Reads directly from MongoDB (source of truth)
- ✅ **No "Unknown" Users** - Discord profiles cached in database
- ✅ **Shared Data Layer** - Bot and dashboard always synchronized
- ✅ **Real-time Updates** - Changes reflect immediately everywhere
- ✅ **Backward Compatible** - Falls back to JSON if MongoDB unavailable

📖 **[Read Full Implementation Guide](MONGODB_IMPLEMENTATION.md)**  
⚡ **[Quick Start Guide](MONGODB_QUICK_REFERENCE.md)**  
📊 **[Implementation Summary](IMPLEMENTATION_SUMMARY.md)**

## 🚀 Quick Start

### Prerequisites
- Node.js 16+ installed
- MongoDB (local or Atlas cloud)
- Discord bot token

### Installation

1. **Clone Repository**
   ```bash
   git clone <repository-url>
   cd casino-bot
   ```

2. **Install Dependencies**
   ```bash
   npm install
   ```

3. **Configure Environment**
   ```bash
   # Copy .env.example to .env (if exists) or create .env
   TOKEN=your_discord_bot_token
   MONGODB_URI=mongodb://localhost:27017/casino-bot
   ```

4. **Setup MongoDB**
   - **Local:** Install and start MongoDB service
   - **Cloud:** Create free cluster at [MongoDB Atlas](https://www.mongodb.com/cloud/atlas)

5. **Migrate Existing Data** (if upgrading)
   ```bash
   node utils/migrate.js
   ```

6. **Start Bot**
   ```bash
   node index.js
   ```

## 🎮 Features

### Casino Games
- 🃏 **Blackjack** - Classic card game
- 🎰 **Slot Machine** - Lucky spin slots
- 🎡 **Roulette** - Bet on numbers and colors
- 🔫 **Russian Roulette** - High risk, high reward
- 🐔 **Chicken Fight** - Fast-paced betting game
- 🎲 **Double or Nothing** - All-in betting
- 🎲 **Dice** - Number prediction game
- 🎪 **Lucky Spin** - Wheel of fortune
- 💣 **Mines** - Minesweeper-style game
- ⚔️ **Duel** - PvP battles

### Economy System
- 💰 Balance tracking (cash + bank)
- 🏦 Deposit/withdraw system
- 💸 Send money to other users
- 🎁 Daily rewards
- 🏆 Leaderboards (money & game wins)
- 📊 Real-time statistics

### Shop & Inventory
- 🛍️ Buy/sell items
- 🎒 Inventory management
- ⏰ Time-limited items
- 🎭 Role-based rewards
- 💎 Custom item effects

### Web Dashboard
- 📊 View balances and leaderboards
- ⚙️ Server settings management
- 🔐 Secure API authentication
- 🌐 REST API endpoints

## 📋 Commands

### Economy Commands
```
!balance, !bal          - Check your balance
!dep <amount>           - Deposit to bank
!wd <amount>            - Withdraw from bank
!give @user <amount>    - Send money to user
!leaderboard, !lb       - View money leaderboard
!daily                  - Claim daily reward
```

### Game Commands
```
!blackjack, !bj         - Play blackjack
!slots, !sm             - Play slot machine
!roulette               - Play roulette
!russian, !rr           - Russian roulette
!chickenfight <bet>     - Chicken Fight
!double <bet>           - Double or Nothing
!dice <bet> <type>      - Dice game
!spin <bet>             - Lucky Spin
!mines <bet>            - Mines game
!duel @user <bet>       - PvP duel
```

### Shop Commands
```
!shop                   - View shop items
!buy <item>             - Purchase item
!inventory              - View your items
!use <item>             - Use inventory item
!sell @user <item>      - Trade with user
```

### Admin Commands
```
!additem                - Add shop item (interactive)
!delitem <name>         - Delete shop item
!setprice <item> <$>    - Change item price
!editdesc <item>        - Edit item description
!trust @user <add|remove> - Manage admin permissions
```

## 🔧 Configuration

### Environment Variables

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

### MongoDB Setup

**Local Development:**
```bash
# Install MongoDB
# Start service
mongod --dbpath ./data/db
```

**Production (MongoDB Atlas):**
1. Create account at [MongoDB Atlas](https://www.mongodb.com/cloud/atlas)
2. Create free M0 cluster
3. Get connection string
4. Add to `.env` as `MONGODB_URI`

## 📁 Project Structure

```
casino-bot/
├── commands/           # Modular command handlers
│   ├── admin/         # Admin commands
│   ├── economy/       # Economy commands
│   ├── games/         # Game commands
│   ├── shop/          # Shop commands
│   └── utility/       # Utility commands
├── games/             # Game logic modules
│   ├── blackjack.js
│   ├── slotmachine.js
│   ├── roulette.js
│   └── ...
├── utils/             # Utility modules
│   ├── db.js          # MongoDB connection
│   ├── dal.js         # Data Access Layer
│   ├── UserModel.js   # User schema
│   ├── migrate.js     # Migration tool
│   └── ...
├── web/               # Web dashboard
│   └── panel.js       # Express API
├── index.js           # Main bot file
├── package.json
└── .env               # Environment config
```

## 🗄️ Database Schema

### User Model
```javascript
{
  userId: String,           // Discord user ID
  username: String,         // Cached Discord username
  displayName: String,      // Cached display name
  avatarUrl: String,        // Cached avatar URL
  cash: Number,            // Cash balance
  bank: Number,            // Bank balance
  wins: {                  // Game win counts
    blackjack: Number,
    slotmachine: Number,
    // ... other games
  },
  inventory: Array,        // User items
  lastDaily: Number,       // Last daily claim timestamp
  lastActivity: Date       // Last interaction
}
```

## 🌐 Web API

### Endpoints

**Public:**
```
GET /api/health         - Health check
```

**Authenticated:** (require `X-Api-Secret` header)
```
GET /api/status         - Bot status
GET /api/balances       - All user balances
GET /api/balance/:userId - Specific user balance
GET /api/leaderboard    - Leaderboard data
GET /api/servers        - Server settings
POST /api/servers/:id/settings - Update server settings
POST /api/balance/:userId/add - Add money to user
POST /api/balance/:userId/reset - Reset user balance
```

## 📚 Documentation

- **[MongoDB Implementation Guide](MONGODB_IMPLEMENTATION.md)** - Complete setup and migration guide
- **[Quick Reference](MONGODB_QUICK_REFERENCE.md)** - DAL functions and common tasks
- **[Implementation Summary](IMPLEMENTATION_SUMMARY.md)** - What's new and what changed
- **[Leaderboard Fixes](LEADERBOARD_FIXES.md)** - Performance optimizations
- **[Chicken Fight Guide](CHICKENFIGHT_NEW.md)** - Chicken Fight game details

## 🔄 Migration from JSON to MongoDB

If upgrading from the old JSON-based system:

1. **Install Dependencies**
   ```bash
   npm install
   ```

2. **Configure MongoDB**
   - Add `MONGODB_URI` to `.env`

3. **Run Migration**
   ```bash
   node utils/migrate.js
   ```

4. **Verify Migration**
   - Check console for summary
   - Backup created automatically
   - Test `!lb` command

5. **Start Bot**
   ```bash
   node index.js
   ```

See [MONGODB_IMPLEMENTATION.md](MONGODB_IMPLEMENTATION.md) for detailed instructions.

## 🐛 Troubleshooting

### MongoDB Connection Failed
- Verify `MONGODB_URI` in `.env`
- Check MongoDB service is running
- Verify network/firewall settings

### Leaderboard Shows "Unknown"
- Ensure MongoDB is connected
- Run migration script
- Users must interact once to cache profile

### Commands Not Working
- Check bot has proper permissions
- Verify bot is online
- Check console for errors

## 🤝 Contributing

Contributions welcome! Please:
1. Fork the repository
2. Create feature branch
3. Make changes
4. Submit pull request

## 📝 License

[Specify your license here]

## 🙏 Credits

Built with:
- [Discord.js](https://discord.js.org/) - Discord API wrapper
- [Mongoose](https://mongoosejs.com/) - MongoDB ODM
- [Express](https://expressjs.com/) - Web framework
- [dotenv](https://github.com/motdotla/dotenv) - Environment management

## 📞 Support

For issues or questions:
- Check documentation in `/docs`
- Review troubleshooting section
- Open GitHub issue

---

**Status:** Production Ready ✅  
**Version:** 2.0.0 (MongoDB Integration)  
**Last Updated:** 2026-01-22
