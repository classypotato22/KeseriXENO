
// Advanced Russian Roulette Game System
let activeGame = null;

class RussianRouletteGame {
  constructor(channelId, initiator, betAmount, betType = 'money') {
    this.channelId = channelId;
    this.initiator = initiator;
    this.betAmount = betAmount;
    this.betType = betType;
    this.players = [{ userId: initiator.id, username: initiator.username, confirmed: true, shield: false }];
    this.joinPhase = true;
    this.contractPhase = false;
    this.gamePhase = false;
    this.currentRound = 1;
    this.currentShooter = null;
    this.gun = { blanks: 1, bullets: 1, chambers: [] };
    this.prizePool = betAmount;
    this.joinTimeout = null;
    this.roundTimeout = null;
    this.contractMessage = null;
    this.gameMessage = null;
    this.eliminatedPlayers = [];
    
    this.initializeGun();
  }

  initializeGun() {
    this.gun.chambers = [];
    // Add blanks and bullets to chambers
    for (let i = 0; i < this.gun.blanks; i++) {
      this.gun.chambers.push('blank');
    }
    for (let i = 0; i < this.gun.bullets; i++) {
      this.gun.chambers.push('bullet');
    }
    // Shuffle the chambers
    for (let i = this.gun.chambers.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [this.gun.chambers[i], this.gun.chambers[j]] = [this.gun.chambers[j], this.gun.chambers[i]];
    }
  }

  addPlayer(userId, username) {
    if (this.players.find(p => p.userId === userId)) return false;
    if (!this.joinPhase) return false;
    
    this.players.push({ userId, username, confirmed: false, shield: false });
    this.prizePool += this.betAmount;
    return true;
  }

  confirmPlayer(userId) {
    const player = this.players.find(p => p.userId === userId);
    if (player) {
      player.confirmed = true;
      return true;
    }
    return false;
  }

  canStartGame() {
    return this.players.length >= 4 && this.players.filter(p => p.confirmed).length >= 4;
  }

  getAlivePlayers() {
    return this.players.filter(p => !this.eliminatedPlayers.includes(p.userId));
  }

  pickRandomShooter() {
    const alivePlayers = this.getAlivePlayers();
    return alivePlayers[Math.floor(Math.random() * alivePlayers.length)];
  }

  shoot() {
    if (this.gun.chambers.length === 0) {
      this.initializeGun();
    }
    
    const chamber = this.gun.chambers.pop();
    return chamber;
  }

  eliminatePlayer(userId) {
    this.eliminatedPlayers.push(userId);
  }

  giveShield(userId) {
    const player = this.players.find(p => p.userId === userId);
    if (player) {
      player.shield = true;
    }
  }

  doublePrizePool() {
    this.prizePool *= 2;
  }

  increaseGunDifficulty() {
    // Increase bullets as rounds progress
    this.gun.bullets = Math.min(6, this.gun.bullets + 1);
    this.gun.blanks = Math.max(1, 7 - this.gun.bullets);
  }

  isGameOver() {
    return this.getAlivePlayers().length <= 1;
  }

  getWinner() {
    const alive = this.getAlivePlayers();
    return alive.length === 1 ? alive[0] : null;
  }
}

function startGame(channelId, initiator, betAmount, betType = 'money') {
  if (activeGame && activeGame.channelId === channelId) {
    return null; // Game already active in this channel
  }
  
  activeGame = new RussianRouletteGame(channelId, initiator, betAmount, betType);
  return activeGame;
}

function joinGame(userId, username) {
  if (!activeGame || !activeGame.joinPhase) return false;
  return activeGame.addPlayer(userId, username);
}

function confirmParticipation(userId) {
  if (!activeGame || !activeGame.contractPhase) return false;
  return activeGame.confirmPlayer(userId);
}

function getActiveGame() {
  return activeGame;
}

function endGame() {
  const game = activeGame;
  activeGame = null;
  return game;
}

function shootGun(shooterId, targetId = null) {
  if (!activeGame || !activeGame.gamePhase) return null;
  
  const result = activeGame.shoot();
  const isSelfShot = targetId === null || targetId === shooterId;
  
  return {
    result,
    isSelfShot,
    shooterId,
    targetId: targetId || shooterId,
    extraTurn: isSelfShot && result === 'blank'
  };
}

function eliminatePlayer(userId) {
  if (!activeGame) return false;
  activeGame.eliminatePlayer(userId);
  return true;
}

function applyEliminationChoice(eliminatedUserId, choice, targetUserId = null) {
  if (!activeGame) return false;
  
  if (choice === 'double') {
    activeGame.doublePrizePool();
    return { type: 'double', prizePool: activeGame.prizePool };
  } else if (choice === 'shield' && targetUserId) {
    activeGame.giveShield(targetUserId);
    return { type: 'shield', targetUserId };
  }
  
  return false;
}

function nextRound() {
  if (!activeGame) return false;
  
  activeGame.currentRound++;
  activeGame.increaseGunDifficulty();
  activeGame.initializeGun();
  
  // Remove shields from previous round
  activeGame.players.forEach(p => p.shield = false);
  
  return true;
}

// Legacy function for compatibility
function pullTrigger() {
  const chamber = Math.floor(Math.random() * 6) + 1;
  return chamber === 1 ? 'shot' : 'safe';
}

// Simple single-player russian roulette
function play(betAmount) {
  const result = pullTrigger();
  const won = result === 'safe';
  const winnings = won ? betAmount * 2 : 0;
  
  let message;
  if (won) {
    message = "🍀 *Click* - The chamber was empty! You survived!";
  } else {
    message = "💀 *BANG!* - You drew the bullet! Game over!";
  }
  
  return {
    won,
    winnings,
    message,
    result: result
  };
}

module.exports = {
  startGame,
  joinGame,
  confirmParticipation,
  getActiveGame,
  endGame,
  shootGun,
  eliminatePlayer,
  applyEliminationChoice,
  nextRound,
  pullTrigger, // Keep for backward compatibility
  play // Simple single-player function
};
