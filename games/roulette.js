// Active game state (only one round at a time)
let activeGame = null;

function getColor(number) {
  if (number === 0) return 'green';

  const redNumbers = [1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36];
  return redNumbers.includes(number) ? 'red' : 'black';
}

function isValidBet(bet) {
  const betLower = bet.toLowerCase();

  // Number bets (0-36)
  const num = parseInt(betLower);
  if (!isNaN(num) && num >= 0 && num <= 36) return true;

  // Color bets
  if (['red', 'black'].includes(betLower)) return true;

  // Parity bets
  if (['odd', 'even'].includes(betLower)) return true;

  // Range bets
  if (['1-18', '19-36'].includes(betLower)) return true;

  // Dozen bets
  if (['1-12', '13-24', '25-36'].includes(betLower)) return true;

  // Column bets
  if (['1st', '2nd', '3rd'].includes(betLower)) return true;

  return false;
}

function getPayoutMultiplier(bet, number) {
  const betLower = bet.toLowerCase();
  const color = getColor(number);

  // Straight number (35:1)
  const num = parseInt(betLower);
  if (!isNaN(num) && num === number) return 35;

  // Color bets (1:1)
  if (betLower === 'red' && color === 'red') return 1;
  if (betLower === 'black' && color === 'black') return 1;

  // Parity bets (1:1)
  if (betLower === 'odd' && number !== 0 && number % 2 === 1) return 1;
  if (betLower === 'even' && number !== 0 && number % 2 === 0) return 1;

  // Range bets (1:1)
  if (betLower === '1-18' && number >= 1 && number <= 18) return 1;
  if (betLower === '19-36' && number >= 19 && number <= 36) return 1;

  // Dozen bets (2:1)
  if (betLower === '1-12' && number >= 1 && number <= 12) return 2;
  if (betLower === '13-24' && number >= 13 && number <= 24) return 2;
  if (betLower === '25-36' && number >= 25 && number <= 36) return 2;

  // Column bets (2:1)
  if (betLower === '1st' && number >= 1 && number <= 36 && (number - 1) % 3 === 0) return 2;
  if (betLower === '2nd' && number >= 1 && number <= 36 && (number - 2) % 3 === 0) return 2;
  if (betLower === '3rd' && number >= 1 && number <= 36 && number % 3 === 0) return 2;

  return 0;
}

function formatBetDisplay(bet) {
  const betLower = bet.toLowerCase();

  const displayMap = {
    'red': '🔴 Red',
    'black': '⚫ Black',
    'odd': 'Odd',
    'even': 'Even',
    '1-18': '1-18 (Low)',
    '19-36': '19-36 (High)',
    '1-12': '1st Dozen',
    '13-24': '2nd Dozen',
    '25-36': '3rd Dozen',
    '1st': '1st Column',
    '2nd': '2nd Column',
    '3rd': '3rd Column'
  };

  if (displayMap[betLower]) return displayMap[betLower];

  // Number bet
  const num = parseInt(betLower);
  if (!isNaN(num) && num >= 0 && num <= 36) return `#${num}`;

  return bet;
}

function startRound(channelId, messageId) {
  if (activeGame) {
    return { success: false };
  }

  activeGame = {
    channelId,
    messageId,
    bets: new Map(),
    startTime: Date.now(),
    timerStarted: false
  };

  return { success: true };
}

function placeBet(userId, bet, amount) {
  if (!activeGame) {
    return { success: false };
  }

  if (!isValidBet(bet)) {
    return { success: false };
  }

  if (amount <= 0) {
    return { success: false };
  }

  if (!activeGame.bets.has(userId)) {
    activeGame.bets.set(userId, []);
  }

  activeGame.bets.get(userId).push({
    bet: bet.toLowerCase(),
    amount
  });

  return { success: true };
}

function getActiveGame() {
  return activeGame;
}

function getMessageId() {
  return activeGame ? activeGame.messageId : null;
}

function startTimer() {
  if (activeGame && !activeGame.timerStarted) {
    activeGame.timerStarted = true;
  }
}

function getTimeRemaining() {
  if (!activeGame || !activeGame.timerStarted) {
    return 30;
  }
  const elapsed = Math.floor((Date.now() - activeGame.startTime) / 1000);
  return Math.max(0, 30 - elapsed);
}

function formatBetsDisplay() {
  if (!activeGame) return '';

  let display = '';
  for (const [userId, userBets] of activeGame.bets) {
    const betDescriptions = userBets.map(b => `${b.amount} on ${formatBetDisplay(b.bet)}`).join(', ');
    display += `<@${userId}> → ${betDescriptions}\n`;
  }
  return display;
}

function spin() {
  if (!activeGame) {
    return { success: false };
  }

  const number = Math.floor(Math.random() * 37); // 0-36
  const color = getColor(number);

  let resultDisplay;
  if (number === 0) {
    resultDisplay = `🟢 0 (Green)`;
  } else {
    const colorEmoji = color === 'red' ? '🔴' : '⚫';
    resultDisplay = `${colorEmoji} ${number} (${color.charAt(0).toUpperCase() + color.slice(1)})`;
  }

  // Calculate winners
  const results = new Map();

  for (const [userId, userBets] of activeGame.bets) {
    let totalBet = 0;
    let totalWin = 0;
    let winCount = 0;
    const winningBets = [];

    for (const betData of userBets) {
      totalBet += betData.amount;
      const multiplier = getPayoutMultiplier(betData.bet, number);

      if (multiplier >= 0) {
        const winAmount = betData.amount * (multiplier + 1);

        if (multiplier > 0) {
          totalWin += winAmount;
          winCount++;
          winningBets.push({
            bet: betData.bet,
            amount: betData.amount,
            payout: betData.amount * multiplier
          });
        }
      }
    }

    if (userBets.length > 0) {
      results.set(userId, {
        totalBet,
        totalWin,
        netProfit: totalWin - totalBet,
        winCount,
        bets: winningBets
      });
    }
  }

  const gameData = {
    number,
    color,
    resultDisplay,
    results,
    totalPlayers: activeGame.bets.size
  };

  // Clear active game
  activeGame = null;

  return { success: true, data: gameData };
}

function cancelRound() {
  activeGame = null;
}

/**
 * Force end the current round (for cleanup/emergency)
 * @returns {Map|null} The bets that were in place, or null
 */
function forceEndRound() {
  if (!activeGame) return null;

  const bets = activeGame.bets;
  activeGame = null;
  return bets;
}

/**
 * Get all current bets for refund purposes
 * @returns {Map|null} Current bets map or null
 */
function getBets() {
  return activeGame ? activeGame.bets : null;
}

/**
 * Check if a round is active
 * @returns {boolean} True if round is active
 */
function isRoundActive() {
  return activeGame !== null;
}

/**
 * Get round start time
 * @returns {number|null} Start timestamp or null
 */
function getRoundStartTime() {
  return activeGame ? activeGame.startTime : null;
}

module.exports = {
  startRound,
  placeBet,
  getActiveGame,
  getMessageId,
  getTimeRemaining,
  startTimer,
  spin,
  cancelRound,
  isValidBet,
  formatBetDisplay,
  getPayoutMultiplier,
  formatBetsDisplay,
  forceEndRound,
  getBets,
  isRoundActive,
  getRoundStartTime
};
