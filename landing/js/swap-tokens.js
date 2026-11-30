// Mint identity owns artwork selection; a token's display symbol is not unique.
export const SWAP_MODELS = Object.freeze({
  EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v: 'USDC',
  Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB: 'USDT',
  '2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFu24GXo': 'PYUSD',
  '2u1tszSeqZ3qBWF3uNGPFc8TzMk2tdiwknnRMWGWjGWH': 'USDG',
  '5XZw2LKTyrfvfiskJ78AMpackRjPcyCif1WhUsPDuVqQ': 'wBTC',
  '3NZ9JMVBmGAqocybic2c7LQCJScmgsAZ6vQqTDzcqmJh': 'wBTC',
  cbbtcf3aa214zXHbiAZQwf4122FBYbraNdFqgw4iMij: 'cbBTC',
  USD1ttGY1N17NEEHLmELoaybftRBUSErhqYiQzvEmuB: 'USD1',
});

export const swapModel = token => token && Object.hasOwn(SWAP_MODELS, token.mint)
  ? SWAP_MODELS[token.mint] : null;

export function createSwapTokens() {
  let targets = ['USDC', 'USDT'];
  let turns = [null, null];
  let last = [{ ticker: 'USDC', yaw: .08, alpha: 1 }, { ticker: 'USDT', yaw: -.08, alpha: 1 }];
  const smooth = p => p * p * (3 - 2 * p);
  return {
    set(selection, time = 0, animate = true) {
      const next = [swapModel(selection?.sell), swapModel(selection?.buy)];
      next.forEach((ticker, index) => {
        if (ticker === targets[index]) return;
        targets[index] = ticker;
        const from = last[index];
        turns[index] = animate && from.ticker && ticker
          ? { from: { ...from }, ticker, start: time, duration: selection.action === 'flip' ? .62 : .5 }
          : null;
        if (!turns[index]) last[index] = { ticker, yaw: index ? -.08 : .08, alpha: 1 };
      });
    },
    target(index) { return targets[index]; },
    sample(index, time, reduced = false) {
      const turn = turns[index], dir = index ? -1 : 1;
      if (!turn) return last[index];
      const progress = Math.min(1, Math.max(0, (time - turn.start) / turn.duration));
      if (progress >= 1 || reduced) {
        turns[index] = null;
        return last[index] = { ticker: targets[index], yaw: reduced ? dir * .08 : turn.from.yaw + dir * Math.PI, alpha: 1 };
      }
      const amount = smooth(progress);
      const yaw = turn.from.yaw + dir * Math.PI * amount;
      const edgeIndex = (turn.from.yaw - Math.PI / 2) / Math.PI;
      const edge = Math.PI / 2 + (dir > 0 ? Math.floor(edgeIndex) + 1 : Math.ceil(edgeIndex) - 1) * Math.PI;
      return last[index] = {
        ticker: dir * (yaw - edge) >= 0 ? turn.ticker : turn.from.ticker,
        yaw, alpha: 1,
      };
    },
    get active() { return turns.some(Boolean); },
  };
}

if (import.meta.vitest) {
  const { describe, it, expect } = import.meta.vitest;
  const token = ticker => ({ mint: Object.keys(SWAP_MODELS).find(mint => SWAP_MODELS[mint] === ticker), ticker });
  describe('live swap token artwork', () => {
    it('maps all seven models by exact mint, including both WBTC deployments', () => {
      expect([...new Set(Object.values(SWAP_MODELS))].sort()).toEqual(['PYUSD', 'USD1', 'USDC', 'USDG', 'USDT', 'cbBTC', 'wBTC'].sort());
      for (const [mint, model] of Object.entries(SWAP_MODELS)) {
        expect(swapModel({ mint, ticker: 'spoofed' })).toBe(model);
      }
      expect(swapModel({ mint: 'unverified', ticker: 'USDC' })).toBeNull();
      expect(swapModel(null)).toBeNull();
    });
    it('changes each face only as it crosses the edge and keeps its completed rotation', () => {
      const state = createSwapTokens();
      state.set({ sell: token('PYUSD'), buy: token('USDG'), action: 'select' }, 10);
      for (const index of [0, 1]) {
        let previous = state.sample(index, 10);
        let changes = 0;
        for (let step = 1; step <= 500; step++) {
          const current = state.sample(index, 10 + step / 1000);
          if (current.ticker !== previous.ticker) {
            expect(Math.abs(Math.cos(current.yaw))).toBeLessThan(.02);
            changes++;
          }
          previous = current;
        }
        expect(changes).toBe(1);
        expect(state.sample(index, 11).yaw).toBeCloseTo((index ? -1 : 1) * (Math.PI + .08));
      }
      expect(state.active).toBe(false);
    });
    it('retains the visible pose when a second flip interrupts the first', () => {
      const state = createSwapTokens();
      state.set({ sell: token('USDT'), buy: token('USDC'), action: 'flip' }, 0);
      const current = state.sample(0, .4);
      state.set({ sell: token('USDC'), buy: token('USDT'), action: 'flip' }, .4);
      expect(state.sample(0, .4)).toEqual(current);
      expect(state.sample(0, 2).ticker).toBe('USDC');
    });
    it('settles reduced motion immediately and clears unavailable selections', () => {
      const state = createSwapTokens();
      state.set({ sell: token('cbBTC'), buy: token('wBTC') }, 0);
      expect(state.sample(0, .1, true)).toEqual({ ticker: 'cbBTC', yaw: .08, alpha: 1 });
      state.set({ sell: null, buy: { mint: 'unknown', ticker: 'USDC' } }, .2);
      expect(state.sample(0, 1).ticker).toBeNull();
      expect(state.sample(1, 1).ticker).toBeNull();
      expect(state.active).toBe(false);
    });
  });
}
