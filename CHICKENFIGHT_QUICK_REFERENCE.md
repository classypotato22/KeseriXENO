# 🐔 Chicken Fight - Quick Reference

## Commands
```
!chickenfight <bet>  OR  !cf <bet>
```

## How It Works
1. **Start:** Bet is deducted immediately
2. **Risk:** Starts at 0%, increases +2-8% each round
3. **Multiplier:** `1 + (risk / 40)`
4. **Explosion:** Chance = `risk × 0.9`
5. **Win:** Cash out before explosion
6. **Lose:** Chicken explodes, lose full bet
7. **Timeout:** Auto cash-out after 60 seconds

## Buttons
- 🐔 **Continue** - Increase risk, go for higher multiplier
- 💰 **Cash Out** - Take your winnings and end game

## Examples

### Low Risk (Safe)
```
Risk: 20%
Multiplier: 1.50x
Explosion Chance: 18%
$100 bet → $150 win
```

### Medium Risk
```
Risk: 50%
Multiplier: 2.25x
Explosion Chance: 45%
$100 bet → $225 win
```

### High Risk
```
Risk: 80%
Multiplier: 3.00x
Explosion Chance: 72%
$100 bet → $300 win
```

## Multiplier Chart
| Risk % | Multiplier | Explosion Chance |
|--------|-----------|------------------|
| 0%     | 1.00x     | 0%              |
| 10%    | 1.25x     | 9%              |
| 20%    | 1.50x     | 18%             |
| 30%    | 1.75x     | 27%             |
| 40%    | 2.00x     | 36%             |
| 50%    | 2.25x     | 45%             |
| 60%    | 2.50x     | 54%             |
| 70%    | 2.75x     | 63%             |
| 80%    | 3.00x     | 72%             |
| 90%    | 3.25x     | 81%             |
| 100%   | 3.50x     | 90%             |

## Rules
✅ One active game per user  
✅ Only you can interact with your game  
✅ Bet must be ≤ your cash balance  
✅ Game auto cash-out after 60 seconds  
❌ Cannot start new game while one is active  
❌ Cannot cancel once started (must play or timeout)

## Tips
- 💡 Low risk = Safe but lower rewards
- 💡 High risk = Big rewards but likely to explode
- 💡 Most explosions happen above 50% risk
- 💡 Don't get greedy - know when to cash out!
- 💡 Auto cash-out protects you from forgetting
