// Prints the "Check competitor prices" Code node of Static OS - Competitor Prices (cBTEsBYTVhNS8p7q): node build.cjs
const fs = require('fs');
const rd = f => fs.readFileSync(__dirname + '/' + f, 'utf8');
process.stdout.write(rd('head.js') + '\n' + rd('../pricecheck/match.js') + rd('tail.js'));
