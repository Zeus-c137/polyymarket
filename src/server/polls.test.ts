/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Settlement invariants for the parimutuel poll engine. Runs without a
 * database against the pure `computeSettlement` math:
 *
 *   - every shilling of the pool is either paid to a winner or kept as rake,
 *   - payouts are whole shillings and never exceed the net pool,
 *   - only the winning side is paid,
 *   - a replay of a settled poll pays nobody.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { computeSettlement } from "./polls";

/** Small deterministic PRNG so a failing case is reproducible from its seed. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function randomSequence(rand: () => number) {
  const count = Math.floor(rand() * 30);
  const positions: Array<{ id: string; outcomeKey: "yes" | "no"; stake: number }> = [];
  const outcomePools = { yes: 0, no: 0 };
  for (let i = 0; i < count; i += 1) {
    const outcomeKey = rand() < 0.5 ? "yes" : "no";
    const stake = 1 + Math.floor(rand() * 100_000);
    positions.push({ id: `p${i}`, outcomeKey, stake });
    outcomePools[outcomeKey] += stake;
  }
  return { positions, outcomePools };
}

test("conservation: paid + rake equals the pool for random sequences", () => {
  for (let seed = 1; seed <= 500; seed += 1) {
    const rand = mulberry32(seed);
    const { positions, outcomePools } = randomSequence(rand);
    const rakeBps = Math.floor(rand() * 2_001);
    const outcomeKey = rand() < 0.5 ? "yes" : "no";

    const result = computeSettlement({ outcomePools, positions, outcomeKey, rakeBps });
    const total = outcomePools.yes + outcomePools.no;

    assert.equal(result.totalPool, total, `seed ${seed}: pool total`);
    assert.equal(result.paidTotal + result.rakeTotal, total, `seed ${seed}: conservation`);
    assert.ok(result.rakeTotal >= result.rake, `seed ${seed}: rake includes dust`);
    assert.ok(result.paidTotal <= result.netPool, `seed ${seed}: never pay more than net`);

    for (const [id, payout] of result.winnerPayouts) {
      const position = positions.find((entry) => entry.id === id);
      assert.ok(position, `seed ${seed}: payout for an unknown position`);
      assert.equal(position.outcomeKey, outcomeKey, `seed ${seed}: only winners are paid`);
      assert.ok(Number.isInteger(payout) && payout >= 0, `seed ${seed}: whole-shilling payout`);
      assert.ok(payout <= result.netPool, `seed ${seed}: payout within net pool`);
    }
  }
});

test("proportional split: winners share the net pool by stake", () => {
  const result = computeSettlement({
    outcomePools: { yes: 4_000, no: 0 },
    positions: [
      { id: "a", outcomeKey: "yes", stake: 1_000 },
      { id: "b", outcomeKey: "yes", stake: 3_000 },
      { id: "c", outcomeKey: "no", stake: 0 }
    ],
    outcomeKey: "yes",
    rakeBps: 0
  });

  assert.equal(result.netPool, 4_000);
  assert.equal(result.winnerPayouts.get("a"), 1_000);
  assert.equal(result.winnerPayouts.get("b"), 3_000);
  assert.equal(result.winnerPayouts.has("c"), false);
  assert.equal(result.dust, 0);
});

test("rake and dust are kept, never invented", () => {
  // 3% rake of 10,000 = 300; the 9,700 net split across three equal stakes
  // floors to 3,233 each (9,699), so 1 shilling of dust joins the rake.
  const result = computeSettlement({
    outcomePools: { yes: 9_000, no: 1_000 },
    positions: [
      { id: "a", outcomeKey: "yes", stake: 3_000 },
      { id: "b", outcomeKey: "yes", stake: 3_000 },
      { id: "c", outcomeKey: "yes", stake: 3_000 },
      { id: "d", outcomeKey: "no", stake: 1_000 }
    ],
    outcomeKey: "yes",
    rakeBps: 300
  });

  assert.equal(result.rake, 300);
  assert.equal(result.paidTotal, 9_699);
  assert.equal(result.dust, 1);
  assert.equal(result.rakeTotal, 301);
  assert.equal(result.paidTotal + result.rakeTotal, result.totalPool);
});

test("no winners: the whole pool is conserved as rake", () => {
  const result = computeSettlement({
    outcomePools: { yes: 0, no: 5_000 },
    positions: [{ id: "a", outcomeKey: "no", stake: 5_000 }],
    outcomeKey: "yes",
    rakeBps: 300
  });

  assert.equal(result.paidTotal, 0);
  assert.equal(result.winnerPayouts.size, 0);
  assert.equal(result.rakeTotal, 5_000);
});

test("replay of a settled poll is a no-op", () => {
  const rand = mulberry32(99);
  const { positions, outcomePools } = randomSequence(rand);
  const replay = computeSettlement({
    outcomePools,
    positions,
    outcomeKey: "yes",
    rakeBps: 300,
    alreadySettled: true
  });

  assert.equal(replay.paidTotal, 0);
  assert.equal(replay.rakeTotal, 0);
  assert.equal(replay.winnerPayouts.size, 0);
});
