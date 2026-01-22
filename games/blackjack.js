const { EmbedBuilder } = require('discord.js');

const activeGames = {};

function drawCard() {
  const suits = ['H', 'D', 'C', 'S'];
  const values = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
  const suit = suits[Math.floor(Math.random() * suits.length)];
  const value = values[Math.floor(Math.random() * values.length)];
  return suit + value; // e.g., "H5", "SQ"
}

// filepath: c:\Users\Pc\wbot\games\blackjack.js
function getCardValue(card) {
  const value = card.slice(1);
  if (value === 'A') return 11;
  if (['K', 'Q', 'J'].includes(value)) return 10;
  return parseInt(value);
}

function getTotal(hand) {
  let total = hand.reduce((a, c) => a + getCardValue(c), 0);
  let aces = hand.filter(card => card.slice(1) === 'A').length;
  while (total > 21 && aces > 0) {
    total -= 10;
    aces--;
  }
  return total;
}

function start(userId, betAmount = 0) {
  const playerHand = [drawCard(), drawCard()];
  const dealerHand = [drawCard(), drawCard()];

  activeGames[userId] = {
    player: playerHand,
    dealer: dealerHand,
    bet: betAmount,
    gameOver: false
  };

  return {
    player: playerHand,
    dealer: dealerHand
  };
}

function getHandTotal(hand) {
  return getTotal(hand);
}

function hit(userId) {
  const game = activeGames[userId];
  if (!game || game.gameOver) return null;

  const newCard = drawCard();
  game.player.push(newCard);

  const total = getTotal(game.player);
  if (total > 21) {
    game.gameOver = true;
    delete activeGames[userId];
    return { hand: game.player, dealer: game.dealer, result: 'bust' }; // ✅ FIXED
  }

  return { hand: game.player, dealer: game.dealer, result: 'continue' }; // ✅ FIXED
}


function stand(userId) {
  const game = activeGames[userId];
  if (!game || game.gameOver) return null;

  // Dealer plays
  while (getTotal(game.dealer) < 17) {
    game.dealer.push(drawCard());
  }

  const playerTotal = getTotal(game.player);
  const dealerTotal = getTotal(game.dealer);

  let result;
  if (dealerTotal > 21) {
    result = 'win';
  } else if (playerTotal > dealerTotal) {
    result = 'win';
  } else if (playerTotal < dealerTotal) {
    result = 'lose';
  } else {
    result = 'tie';
  }

  game.gameOver = true;
  delete activeGames[userId];

  return {
    dealer: game.dealer,
    result: result
  };
}

function startBossRound(userId, betAmount = 0) {
  const playerHand = [drawCard(), drawCard()];
  const dealerHand = [drawCard(), drawCard()];

  activeGames[userId] = {
    player: playerHand,
    dealer: dealerHand,
    bet: betAmount,
    gameOver: false,
    bossRound: true
  };

  return {
    player: playerHand,
    dealer: dealerHand
  };
}

function standBoss(userId) {
  const game = activeGames[userId];
  if (!game || game.gameOver) return null;

  // Boss plays more aggressively
  while (getTotal(game.dealer) < 17) {
    game.dealer.push(drawCard());
  }

  const playerTotal = getTotal(game.player);
  const dealerTotal = getTotal(game.dealer);

  let result;
  if (dealerTotal > 21) {
    result = 'win';
  } else if (playerTotal > dealerTotal) {
    result = 'win';
  } else {
    // Boss round - no ties, dealer wins in case of equal scores
    result = 'lose';
  }

  game.gameOver = true;
  delete activeGames[userId];

  return {
    dealer: game.dealer,
    result: result
  };
}

/**
 * Check if user has an active blackjack game
 * @param {string} userId - User ID
 * @returns {object|null} Active game state or null
 */
function getActiveGame(userId) {
  return activeGames[userId] || null;
}

/**
 * Force end a game (for cleanup/timeout)
 * @param {string} userId - User ID
 * @returns {boolean} True if game was ended
 */
function forceEndGame(userId) {
  if (activeGames[userId]) {
    delete activeGames[userId];
    return true;
  }
  return false;
}

/**
 * Check if any game is active for user
 * @param {string} userId - User ID
 * @returns {boolean} True if user has active game
 */
function hasActiveGame(userId) {
  return !!activeGames[userId];
}

module.exports = {
  start,
  hit,
  stand,
  getHandTotal,
  startBossRound,
  standBoss,
  getActiveGame,
  forceEndGame,
  hasActiveGame
};