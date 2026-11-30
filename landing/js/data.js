// Content for the coin stage. Copy mirrors equa.network.

export const PAIRS = [
  { a: 'USDC', b: 'USDT', family: 'USD', ia: 'Circle', ib: 'Tether' },
  { a: 'mSOL', b: 'JitoSOL', family: 'SOL LSTs', ia: 'Marinade', ib: 'Jito' },
  { a: 'SPYon', b: 'SPYx', family: 'Tokenized SPY', ia: 'Ondo', ib: 'xStocks' },
  { a: 'cbBTC', b: 'wBTC', family: 'BTC', ia: 'Coinbase', ib: 'BitGo' },
];

// Proposal-style scatter inside the Round 1 column. Screen Y grows downward.
// s is a multiple of the current coin-slot diameter; phone overrides keep copy clear.
export const HERO_COINS = [
  { t: 'USDC', x: .60, y: -.10, s: 1.15, yaw: .28, phase: .5, lead: 'a',
    phone: { x: -.42, y: -.48, s: 1.05, yaw: .35 } },
  { t: 'USDT', x: .90, y: .40, s: .92, yaw: -.65, phase: 2.1, lead: 'b',
    phone: { x: .45, y: -.38, s: .95, yaw: -.45 } },
  { t: 'SPYon', x: .78, y: -.58, s: .50, yaw: -.8, phase: 1.6, back: true, phone: { hidden: true } },
  { t: 'wBTC', x: 1.04, y: -.08, s: .45, yaw: 1.1, phase: 3.4, back: true, phone: { hidden: true } },
  { t: 'JitoSOL', x: .40, y: .64, s: .55, yaw: -.3, phase: 4.3, back: true,
    phone: { x: .73, y: -.70, s: .42 } },
  { t: 'SPYx', x: .12, y: -.74, s: .44, yaw: .4, phase: 5.2, back: true,
    phone: { x: .03, y: -.23, s: .38 } },
  { t: 'cbBTC', x: -.96, y: .70, s: .46, yaw: -.6, phase: 1.1, back: true, phone: { hidden: true } },
  { t: 'mSOL', x: -.42, y: -.70, s: .40, yaw: 1.0, phase: 3.8, back: true,
    phone: { x: -.72, y: -.72, s: .46 } },
];
