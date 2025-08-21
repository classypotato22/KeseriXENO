const symbols = ["🍒", "🍋", "🍉", "💎", "7️⃣", "⭐", "🔔", "💰", "🎰"];

function generateMatrix() {
  const matrix = [];
  for (let i = 0; i < 3; i++) {
    const row = [];
    for (let j = 0; j < 3; j++) {
      row.push(symbols[Math.floor(Math.random() * symbols.length)]);
    }
    matrix.push(row);
  }
  return matrix;
}

function checkWins(matrix) {
  const wins = [];

  // Check rows
  for (let i = 0; i < 3; i++) {
    if (matrix[i][0] === matrix[i][1] && matrix[i][1] === matrix[i][2]) {
      wins.push({ type: "row", line: i, symbol: matrix[i][0] });
    }
  }

  // Check columns
  for (let j = 0; j < 3; j++) {
    if (matrix[0][j] === matrix[1][j] && matrix[1][j] === matrix[2][j]) {
      wins.push({ type: "column", line: j, symbol: matrix[0][j] });
    }
  }

  // Check diagonals
  if (matrix[0][0] === matrix[1][1] && matrix[1][1] === matrix[2][2]) {
    wins.push({ type: "diagonal", line: "main", symbol: matrix[0][0] });
  }

  if (matrix[0][2] === matrix[1][1] && matrix[1][1] === matrix[2][0]) {
    wins.push({ type: "diagonal", line: "anti", symbol: matrix[0][2] });
  }

  return wins;
}

function calculateMultiplier(wins) {
  if (wins.length === 0) return 0;

  let totalMultiplier = 0;
  const symbolMultipliers = {
    "🍒": 1.5,
    "🍋": 1.7,
    "🍉": 2.0,
    "🔔": 2.5,
    "💰": 3.0,
    "🎰": 3.5,
    "💎": 4.0,
    "7️⃣": 4.5,
    "⭐": 5.0,
  };

  wins.forEach((win) => {
    const baseMultiplier = symbolMultipliers[win.symbol] || 1.5;

    // Diagonal wins get bonus
    if (win.type === "diagonal") {
      totalMultiplier += baseMultiplier * 1.5;
    } else {
      totalMultiplier += baseMultiplier;
    }
  });

  // Multiple wins bonus
  if (wins.length > 1) {
    totalMultiplier *= 1 + wins.length * 0.3;
  }

  return Math.round(totalMultiplier * 100) / 100;
}

function formatMatrix(matrix, wins = []) {
  let display = "";

  for (let i = 0; i < 3; i++) {
    display += "║ ";
    for (let j = 0; j < 3; j++) {
      // Check if this position is part of a winning line
      let isWinning = false;
      wins.forEach((win) => {
        if (
          (win.type === "row" && win.line === i) ||
          (win.type === "column" && win.line === j) ||
          (win.type === "diagonal" && win.line === "main" && i === j) ||
          (win.type === "diagonal" && win.line === "anti" && i + j === 2)
        ) {
          isWinning = true;
        }
      });

      if (isWinning) {
        display += `**${matrix[i][j]}** `;
      } else {
        display += `${matrix[i][j]} `;
      }
    }
    display += "║\n";
  }

  return display;
}

function spin(betAmount) {
  const matrix = generateMatrix();
  const wins = checkWins(matrix);
  const multiplier = calculateMultiplier(wins);

  let result = "lose";
  let winAmount = 0;

  if (multiplier > 0) {
    result = "win";
    winAmount = Math.floor(betAmount * multiplier);
  }

  return {
    matrix,
    wins,
    multiplier,
    result,
    winAmount,
    display: formatMatrix(matrix, wins),
  };
}

module.exports = { spin, formatMatrix };
