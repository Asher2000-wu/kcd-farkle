// Shared Kingdom Come: Deliverance Farkle scoring engine (Node + Browser UMD)
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.FarkleRules = factory();
  }
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const TARGET_OPTIONS = [1500, 2000, 4000, 6000, 10000];

  /**
   * Evaluate a set of selected dice values according to KCD Farkle rules.
   * Every die in `values` MUST contribute to the score for `valid` to be true.
   * @param {number[]} values - Array of dice face values (1..6)
   * @returns {{ valid: boolean, score: number, labels: string[] }}
   */
  function evaluateSelection(values) {
    if (!Array.isArray(values) || values.length === 0) {
      return { valid: false, score: 0, labels: [] };
    }

    const counts = [0, 0, 0, 0, 0, 0, 0];
    for (const v of values) {
      if (v < 1 || v > 6 || !Number.isInteger(v)) {
        return { valid: false, score: 0, labels: [] };
      }
      counts[v]++;
    }

    let score = 0;
    const labels = [];

    // 1. Check Full Straight (1-2-3-4-5-6) -> 1500
    if (
      values.length === 6 &&
      counts[1] === 1 && counts[2] === 1 && counts[3] === 1 &&
      counts[4] === 1 && counts[5] === 1 && counts[6] === 1
    ) {
      return { valid: true, score: 1500, labels: ['全顺 1-6 (+1500)'] };
    }

    // 2. Check Partial Straights (1-5 = 500, 2-6 = 750)
    // Note: Can have an extra scoring die (e.g., 1-2-3-4-5 + 1 or 5; 2-3-4-5-6 + 5)
    if (counts[2] >= 1 && counts[3] >= 1 && counts[4] >= 1 && counts[5] >= 1) {
      // Prefer 2-6 (750) if 6 is present and using it leaves only valid dice
      if (counts[6] >= 1) {
        const rem = counts.slice();
        for (let i = 2; i <= 6; i++) rem[i]--;
        const sub = scoreRemainder(rem, true);
        if (sub.valid) {
          return {
            valid: true,
            score: 750 + sub.score,
            labels: ['大顺 2-6 (+750)', ...sub.labels],
          };
        }
      }
      if (counts[1] >= 1) {
        const rem = counts.slice();
        for (let i = 1; i <= 5; i++) rem[i]--;
        const sub = scoreRemainder(rem, true);
        if (sub.valid) {
          return {
            valid: true,
            score: 500 + sub.score,
            labels: ['小顺 1-5 (+500)', ...sub.labels],
          };
        }
      }
    }

    // 3. Standard scoring (multi-of-a-kind + single 1s and 5s)
    return scoreRemainder(counts, false);
  }

  function scoreRemainder(counts, allowEmpty) {
    let score = 0;
    const labels = [];

    for (let face = 1; face <= 6; face++) {
      const c = counts[face];
      if (c === 0) continue;

      if (c >= 3) {
        const base = face === 1 ? 1000 : face * 100;
        const mult = Math.pow(2, c - 3); // 3->1x, 4->2x, 5->4x, 6->8x
        const pts = base * mult;
        score += pts;
        labels.push(`${c}个${face} (+${pts})`);
      } else if (face === 1) {
        const pts = c * 100;
        score += pts;
        labels.push(c === 1 ? '单1 (+100)' : `${c}个1 (+${pts})`);
      } else if (face === 5) {
        const pts = c * 50;
        score += pts;
        labels.push(c === 1 ? '单5 (+50)' : `${c}个5 (+${pts})`);
      } else {
        // Non-scoring die included in selection
        return { valid: false, score: 0, labels: [] };
      }
    }

    return { valid: allowEmpty ? true : score > 0, score, labels };
  }

  /**
   * Check whether a roll has ANY valid scoring combination (false = Farkle / 爆掉).
   * @param {number[]} dice
   * @returns {boolean}
   */
  function hasAnyScoringMove(dice) {
    if (!Array.isArray(dice) || dice.length === 0) return false;
    const counts = [0, 0, 0, 0, 0, 0, 0];
    for (const v of dice) counts[v]++;
    if (counts[1] > 0 || counts[5] > 0) return true;
    for (let f = 2; f <= 6; f++) {
      if (counts[f] >= 3) return true;
    }
    // Check 2-6 straight (5 is already covered above, so this is redundant but safe)
    return false;
  }

  /**
   * Find the indices of the highest-scoring valid subset of dice (for AI / hint).
   * @param {number[]} dice
   * @returns {{ indices: number[], score: number, labels: string[] }}
   */
  function findBestSelection(dice) {
    const n = dice.length;
    let best = { indices: [], score: 0, labels: [] };

    // 2^6 = 64 subsets max, super fast to search exhaustively
    const totalMasks = 1 << n;
    for (let mask = 1; mask < totalMasks; mask++) {
      const subset = [];
      const indices = [];
      for (let i = 0; i < n; i++) {
        if (mask & (1 << i)) {
          subset.push(dice[i]);
          indices.push(i);
        }
      }
      const res = evaluateSelection(subset);
      if (res.valid) {
        // Prefer higher score; if tied, prefer using all dice (Hot Dice), otherwise fewer dice
        const isHot = indices.length === n;
        const bestIsHot = best.indices.length === n;
        if (
          res.score > best.score ||
          (res.score === best.score && isHot && !bestIsHot) ||
          (res.score === best.score && !isHot && !bestIsHot && indices.length < best.indices.length)
        ) {
          best = { indices, score: res.score, labels: res.labels };
        }
      }
    }
    return best;
  }

  /**
   * Cryptographically unbiased uniform die roll (exact 1/6 probability per face).
   * Uses Node crypto.randomInt on server and Web Crypto API with rejection sampling in browser.
   * @param {number} count
   * @returns {number[]}
   */
  function rollDice(count) {
    const n = Math.max(0, Math.min(6, Number(count) || 0));
    const result = [];

    if (typeof require === 'function') {
      try {
        const nodeCrypto = require('crypto');
        for (let i = 0; i < n; i++) {
          result.push(nodeCrypto.randomInt(1, 7));
        }
        return result;
      } catch {}
    }

    if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
      const buf = new Uint8Array(16);
      // 252 is largest multiple of 6 <= 256 (0..251 -> unbiased mod 6)
      while (result.length < n) {
        crypto.getRandomValues(buf);
        for (let i = 0; i < buf.length && result.length < n; i++) {
          if (buf[i] < 252) {
            result.push((buf[i] % 6) + 1);
          }
        }
      }
      return result;
    }

    for (let i = 0; i < n; i++) {
      result.push(Math.floor(Math.random() * 6) + 1);
    }
    return result;
  }

  return {
    TARGET_OPTIONS,
    rollDice,
    evaluateSelection,
    hasAnyScoringMove,
    findBestSelection,
  };
}));
