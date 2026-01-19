# 🐔 Chicken Fight Game Documentation

## Overview
Chicken Fight is a **risk vs greed** game where players bet money and must decide when to cash out before the chicken explodes.

## Commands

### Start a Game
- `!chickenfight <bet>` - Start a Chicken Fight game
- `!cf <bet>` - Shorthand command

**Examples:**
```
!cf 100
!chickenfight 500
```

## How to Play

### 1. Starting the Game
- Run `!cf <bet>` with your bet amount
- The bet is **immediately deducted** from your cash
- You must have enough cash to cover the bet
- Only **one active game** per player at a time

### 2. Game Start
- Game starts at **0% risk**
- Initial multiplier is **1.00x**
- You'll see two buttons:
  - 🐔 **Continue** - Take more risk for higher rewards
  - 💰 **Cash Out** - Take your winnings and end the game

### 3. Game Loop
Every time you click **Continue**:
- Risk increases by **2% to 8%** (random)
- Multiplier updates using formula: `1 + (risk / 40)`
- The bot rolls for explosion based on risk

### 4. Explosion Mechanics
- **Explosion Chance** = `risk × 0.9`
- Examples:
  - 10% risk = 9% explosion chance
  - 50% risk = 45% explosion chance
  - 100% risk = 90% explosion chance
- If explosion occurs: **You lose your entire bet**
- The message updates to show you lost

### 5. Cashing Out
- Click **💰 Cash Out** at any time
- Winnings calculated: `bet × multiplier`
- Money is added to your cash balance
- Game ends successfully

### 6. Auto Cash-Out
- Games automatically timeout after **60 seconds**
- If you don't interact, the game auto cashes out at current multiplier
- You keep your winnings

## Multiplier Formula

```
multiplier = 1 + (risk / 40)
```

**Examples:**
- 0% risk = 1.00x multiplier
- 20% risk = 1.50x multiplier
- 40% risk = 2.00x multiplier
- 80% risk = 3.00x multiplier
- 100% risk = 3.50x multiplier

## Game Rules

### ✅ Allowed
- Only **one active game per user**
- Games run independently (non-blocking)
- Only the game owner can interact with buttons
- Multiple users can play simultaneously

### ❌ Not Allowed
- Cannot start a new game while one is active
- Cannot interact with other players' games
- Cannot cancel once bet is placed

### Constraints
- **Timeout:** 60 seconds max per game
- **One message:** Game uses button interactions on a single message
- **Lightweight:** No database queries during game loop
- **User ID based:** Only the user who started can play

## Game States

### Active Game
- Buttons are enabled
- User can continue or cash out
- Risk increases each round

### Game Over (Win)
- Player cashed out successfully
- Winnings added to balance
- Buttons disabled
- Shows final stats and profit

### Game Over (Loss)
- Chicken exploded
- Player lost the bet
- Buttons disabled
- Shows explosion message

### Timeout
- 60 seconds elapsed
- Auto cash-out at current multiplier
- Winnings added to balance
- Shows timeout message

## Technical Details

### Storage
- Active games stored in: `global.activeChickenGames` (Map)
- User balances in: `userData.json`
- No persistent game history

### Balance Updates
- Bet deducted immediately on game start
- Winnings added on cash-out or timeout
- Leaderboard updated after balance changes

### Error Handling
- Validates bet amount
- Checks user has sufficient balance
- Prevents multiple active games per user
- Handles timeout gracefully

## Example Game Flow

```
User: !cf 100
Bot: 🐔 Chicken Fight Started
     Risk: 0%
     Multiplier: 1.00x
     [🐔 Continue] [💰 Cash Out]

User: *clicks Continue*
Bot: 🐔 Chicken Fight
     Risk: 5%
     Multiplier: 1.12x
     [🐔 Continue] [💰 Cash Out]

User: *clicks Continue*
Bot: 🐔 Chicken Fight
     Risk: 12%
     Multiplier: 1.30x
     [🐔 Continue] [💰 Cash Out]

User: *clicks Cash Out*
Bot: 💰 Cashed Out!
     Risk: 12%
     Multiplier: 1.30x
     ✅ You won $130! (+$30)
```

## Differences from Old System

### ❌ Removed (Old System)
- Chicken collection (buying/selling chickens)
- Chicken stats (HP, Attack, Speed, Luck)
- Chicken fighting between players
- Chicken inventory management
- Chicken renaming
- Enable/disable per server
- Shop integration
- Data persistence (chickens.json)

### ✅ New System
- Simple betting game
- Player vs Bot only
- Risk-based explosion chance
- Interactive buttons
- Single game per user
- No persistent data
- Always available (no enable/disable)

## Integration

The new Chicken Fight:
- Works with existing economy system
- Updates leaderboards automatically
- Uses userData.json for balances
- Standalone - no dependencies on shop or other systems
- No admin controls needed

## Notes

- This is a completely new implementation
- No code reused from old chicken system
- Focused solely on the risk vs greed gameplay
- Designed to be lightweight and fast
