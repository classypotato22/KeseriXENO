function getColor(number) {
  if (number === 0) return 'green';
  
  const redNumbers = [1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36];
  return redNumbers.includes(number) ? 'red' : 'black';
}

function getMultiplier(target, number) {
  const color = getColor(number);
  const n = parseInt(target);

  // Straight up number bet
  if (!isNaN(n) && n === number) return 35;

  // Columns
  if (target === '1st' && number >= 1 && number <= 36 && (number - 1) % 3 === 0) return 3;
  if (target === '2nd' && number >= 1 && number <= 36 && (number - 2) % 3 === 0) return 3;
  if (target === '3rd' && number >= 1 && number <= 36 && number % 3 === 0) return 3;

  switch (target) {
    case 'red':
    case 'black':
    case 'green':
      return color === target ? (target === 'green' ? 14 : 2) : 0;
    case 'odd': return number !== 0 && number % 2 === 1 ? 2 : 0;
    case 'even': return number !== 0 && number % 2 === 0 ? 2 : 0;
    case '1-18': return number >= 1 && number <= 18 ? 2 : 0;
    case '19-36': return number >= 19 && number <= 36 ? 2 : 0;
    case '1-12': return number >= 1 && number <= 12 ? 3 : 0;
    case '13-24': return number >= 13 && number <= 24 ? 3 : 0;
    case '25-36': return number >= 25 && number <= 36 ? 3 : 0;
    default: return 0;
  }
}

function spin(choice, betAmount) {
  const number = Math.floor(Math.random() * 37); // 0-36
  const color = getColor(number);
  const multiplier = getMultiplier(choice, number);
  
  const won = multiplier > 0;
  const winnings = won ? betAmount * multiplier : 0;
  
  let resultDisplay;
  if (number === 0) {
    resultDisplay = `🟢 ${number} (Green)`;
  } else {
    const colorEmoji = color === 'red' ? '🔴' : '⚫';
    resultDisplay = `${colorEmoji} ${number} (${color.charAt(0).toUpperCase() + color.slice(1)})`;
  }
  
  return {
    number,
    color,
    result: resultDisplay,
    won,
    winnings,
    multiplier
  };
}

module.exports = { spin, getColor, getMultiplier };