# Golden Frame Collect — Game Rules

The rules the shared math engine implements. All numeric data will live in
`math/GoldenFrameCollect.xlsx`; this document describes how that data is used.
All amounts are in credits (cr). Values marked *target* are tuning goals; the
simulated results replace them in §10 once the math is tuned.

## 1. Layout and wager

- 5 reels × 3 rows, 25 fixed paylines (`Lines` table; row 0 is the top).
- Fixed bet: **80 cr** per paid spin (`Setting: Bet`).
- Denomination: **1¢** per credit, so the bet is $0.80. The engine works in
  credits; the game shows meters, balance, bet, wins and banners in dollars.
- Each winning line pays its `Pays` table value in credits. Comet awards are
  also paid in credits.

## 2. Symbols

| Symbol | Name | Role |
|---|---|---|
| M1–M4 | — | High pays |
| F1–F5 | — | Low pays |
| WW | Wild | Reels 2–5. Substitutes for M1–M4 and F1–F5 only. No pay of its own. |
| SC1 | Comet | Scatter. Reels 1–5, at most one visible per reel. Base game only. Spins the wheel. |
| MB | Lightning Bolt | Base game and free games. Carries no value. Triggers free games in the base game and builds frames in free games. Several can be visible on one reel. Pays nothing. |

## 3. Base game spin

1. A stop is chosen uniformly on each base reel; the reel shows that stop plus
   the next 2 positions, wrapping around the end of the strip.
2. **Line wins:** each line pays its highest left-to-right combination of 3, 4
   or 5 of a kind, with WW substituting. All line wins are added together.
3. **Comets** (C = the number of SC1 on screen):
   - 3 Comets: one wheel spin (§4).
   - 4 Comets: one wheel spin + 400 cr.
   - 5 Comets: one wheel spin + 4 000 cr.
4. **Bolt trigger** (N = the number of MB on screen):
   - N ≥ 6: free games trigger automatically.
   - 1 ≤ N ≤ 5: one draw on the `Bolt Trigger` table for N (Yes weight : No
     weight) — **unless 3 or more Comets landed on the same spin**, in which
     case there is no draw.
5. **Order of play** when both trigger: the wheel first (including any free
   games it awards), then the Bolt free games. They are separate features,
   each with its own frame grid.
6. **Progressive contribution:** every paid spin adds 0.7% of the bet
   (0.56 cr) to the Major meter and 0.2% (0.16 cr) to the Grand meter.

## 4. Golden Wheel

One draw on the `Wheel` table. Draft weights (total 16 000):

| Wedge | Weight | Award |
|---|---|---|
| Mini | 3 200 | 1 000 cr |
| Mini ×2 | 1 920 | 2 000 cr |
| Mini ×3 | 960 | 3 000 cr |
| Minor | 1 600 | 2 500 cr |
| Minor ×2 | 800 | 5 000 cr |
| Minor ×3 | 320 | 7 500 cr |
| Major | 40 | Major meter |
| Grand | 1 | Grand meter |
| Comet Trail | 3 600 | free games, §6.2 |
| Thunderstrike | 2 450 | free games, §6.3 |
| Gold Rush | 1 109 | free games, §6.4 |

About 45% of wheel spins award a feature. Multiplied Mini and Minor wedges pay
the static jackpot value times the multiplier.

## 5. Free games

### 5.1 The frame grid

Each of the 15 positions holds one frame state for the whole feature: **empty,
Bronze, Silver or Gold**. Frames stay in place while the reels spin beneath
them.

### 5.2 Each free game

1. One game is used. The 5 reels spin as whole strips, exactly like the base
   game: a stop is chosen uniformly on each `FG Reel` strip and the reel shows
   that stop plus the next 2 positions. Positions are not spun individually.
   (The free game reels contain no Comets.)
2. **Line wins** pay exactly as in the base game. No multiplier.
3. **Building** (§5.3): each landed MB applies one build action.
4. **Extension:** 3 or more MB on that spin add exactly 1 game; fewer add
   none. The same MB also build. Games stop being added once the feature has
   reached `Setting: FG Game Cap` (50) games in total.
5. **End:** after the spin has fully resolved, the feature goes to the reveal
   (§7) if no games remain, **or if every position holds a Gold frame**.

Free games add nothing to the progressive meters. Comets, the wheel and the
Bolt trigger do not occur during free games.

### 5.3 Build actions

A build action on a position advances it one step: empty → Bronze → Silver →
Gold. A build action on a Gold position is **redirected**:

1. a random Silver position becomes Gold; if there is none,
2. a random Bronze position becomes Silver; if there is none,
3. a random empty position becomes Bronze; if there is none,
4. nothing happens (no award).

"Random" is uniform over the positions that qualify at that moment.

**Order within one spin:** first, every MB on a non-Gold position builds,
reel 1 → 5, top → bottom. Then every MB on a position that was Gold at the
start of the spin is redirected, in the same order. Landed MBs therefore
always build their own position before any redirect is resolved.

### 5.4 Gold Rush building

In Gold Rush (§6.4) only Gold frames exist. A build action on an empty
position makes it Gold. A build action on a Gold position is redirected to a
random empty position, which becomes Gold; if there is none, nothing happens.

## 6. Feature entries

Every entry starts with **6 free games** and then plays by §5.

### 6.1 Bolt free games (base game trigger)

A Bronze frame is placed under every MB on the triggering spin. A random
trigger with fewer than 6 MB starts with that many frames.

### 6.2 Comet Trail (wheel)

The Comets from the triggering base spin travel right along their rows, the
rightmost Comet first. Each Comet applies one build action (§5.3) to every
position it touches, from its own position to reel 5. A later Comet passing
over a framed position upgrades it again.

### 6.3 Thunderstrike (wheel)

A block size is drawn from `Thunderstrike Size`: 2×2 (weight 60), 3×3 (30) or
3×5 (10). The block's placement is chosen uniformly from every placement that
fits the grid (2×2: 8, 3×3: 3, 3×5: 1). Every position in the block starts
with a Bronze frame. The setup has no reel spin and no line wins.

### 6.4 Gold Rush (wheel)

Every position that held a Comet on the triggering base spin starts with a
Gold frame. Building then follows §5.4.

## 7. Reveal

When the feature ends, every framed position reveals one prize, drawn
independently from its tier's prize table (§8). Tiers are revealed in the
order Bronze, Silver, Gold.

- A credit prize pays its value.
- A jackpot prize pays the jackpot (§9). **Mini ×2** pays two Minis.
- Progressives pay their meter value at the moment of the reveal, then reset.

**Feature win** = all free game line wins + all revealed prizes.

Presentation only (no effect on the math): Bronze frames reveal together,
Silver frames reveal staggered, Gold frames reveal one at a time. Any prize of
at least `Setting: Coin Flip Threshold` (1 600 cr, 20× bet), and any Minor,
Major or Grand, is revealed with a gold coin flip.

## 8. Prize tables

Credit values are fixed; weights are set during tuning.

| Tier | Credit prizes (cr) | Jackpots | Average *target* |
|---|---|---|---|
| Bronze | 40, 80, 120, 160 | — | ≈ 1× bet |
| Silver | 160, 240, 320, 400, 480, 640 | Mini, Mini ×2, Minor | ≈ 4× bet |
| Gold | 800, 1 200, 1 600, 2 000, 2 400, 4 000, 8 000, 20 000 | Mini, Mini ×2, Minor, Major, Grand | ≈ 20× bet |

## 9. Jackpots

| Jackpot | Value | Won by |
|---|---|---|
| Mini | 1 000 cr, static | Silver/Gold prize, wheel |
| Minor | 2 500 cr, static | Silver/Gold prize, wheel |
| Major | 50 000 cr reset + 0.7% of each bet | Gold prize, wheel |
| Grand | 1 000 000 cr reset + 0.2% of each bet | Gold prize, wheel |

- Meters are kept in hundredths of a credit so increments stay exact integers.
  Awards are paid in whole credits, rounded down.
- The same jackpot can be won more than once in one feature.

## 10. Settings

| Setting | Value |
|---|---|
| Bet | 80 cr |
| Denomination Cents | 1 |
| FG Games | 6 |
| FG Extension Threshold | 3 MB |
| FG Extension Games | 1 |
| FG Game Cap | 50 |
| Coin Flip Threshold | 1 600 cr |

## 11. Math targets and results

Results from 100,000,000 simulated rounds (seed 20261207, 4 workers) of the
math in `math/GoldenFrameCollect.xlsm` (the same math as the `.xlsx`). Exact figures are computed from the
reel strips and agree with the simulation.

| | Target | Result |
|---|---|---|
| Total RTP | 90% | 89.71% ± 0.27% (95%) |
| Base game lines + Comet awards | ≈ 35% | 36.88% (exact) |
| Bolt free games | ≈ 33%: 1 in 100, average ≈ 33× bet | 34.03%: 1 in 100, average 34.1× |
| Golden Wheel (jackpot wedges + wheel features) | ≈ 20%: 1 in 250, average ≈ 50× | 18.80%: 1 in 271, average 51× |
| Major / Grand progressives | ≈ 2% | 2.65% |
| Frames at the reveal (Bolt free games) | ≈ 9 of 15 | 9.3 |
| Tier mix (Bolt free games) | Bronze ≈ 45%, Silver ≈ 35%, Gold ≈ 20% | 64% / 26% / 10% (5.98 / 2.40 / 0.91) |
| Free spins that add a game | ≈ 15% | 15.1% |
| All-Gold early end (Bolt free games) | ≈ 1 in 500 features | 1 in 66,600 |
| Major | ≈ 1 in 50,000 rounds | 1 in 52,200 |
| Grand | ≈ 1 in 2,000,000 rounds | 1 in 2,170,000 (46 hits) |
| Standard deviation per round | 15–20× bet | 13.8× |

Return by feature (each including its free-game line wins):

| Feature | RTP | Frequency | Average win |
|---|---|---|---|
| Bolt free games | 34.03% | 1 in 100 | 34.1× |
| Comet Trail | 4.82% | 1 in 1,206 | 58.1× |
| Thunderstrike | 2.19% | 1 in 1,782 | 39.0× |
| Gold Rush | 4.76% | 1 in 3,920 | 186.5× |
| Wheel jackpot wedges | 7.04% | 1 in 492 | 34.6× |

Where the results differ from the targets:

- **Wheel 1 in 271, not 1 in 250.** The wheel rate is set by the Comet
  density of the base reels, and Comets may not sit within 3 stops of each
  other. With the base reels kept as they are, 1 in 271 is the closest
  setting to 1 in 250.
- **Fewer Gold frames.** To bring Bolt free games to 1 in 100 at about 33×,
  the free-game reels carry the base game's bolt density, which gives about
  9.3 frames with 0.9 Gold per feature. Gold prizes were raised (average
  about 16.6× bet) to keep the return, so all-Gold endings are rare in Bolt
  free games; Gold Rush ends all-Gold about 1 time in 4.
- **Lower volatility.** The standard deviation is 13.8× bet, below the 15–20×
  target; more of the return in Gold prizes and jackpots would raise it.

Tuning levers: the Bolt trigger rate comes from the `Bolt Trigger` weights
(and, if needed, the bolt density of the base reels); the wheel rate from the
Comet density of the base reels; the frame counts and tier mix from the bolt
density of the `FG Reel` strips; the feature averages from the prize weights.
