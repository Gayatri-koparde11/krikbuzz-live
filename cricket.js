export const BATTERS = ['Arjun', 'Vikram', 'Rahul', 'Sameer', 'Dev', 'Karan', 'Imran', 'Nikhil', 'Ravi', 'Ajay', 'Manoj'];
export const BOWLERS = ['Fernando', 'Smith', 'Khan', 'Taylor', 'Rashid'];
export const BUCKETS = ['0-5', '6-10', '11+'];

export function calculateScore(runs, wickets, legal) {
  return {
    runs,
    wickets,
    legal,
    overs: `${Math.floor(legal / 6)}.${legal % 6}`,
    runRate: legal ? Number((runs * 6 / legal).toFixed(2)) : 0
  };
}

export function nextOver(previous) {
  if (!previous) return { innings: 1, over: 1 };
  if (previous.end) return { innings: previous.innings + 1, over: 1 };
  return { innings: previous.innings, over: previous.over + 1 };
}

export function bucketFor(total) {
  return total <= 5 ? BUCKETS[0] : total <= 10 ? BUCKETS[1] : BUCKETS[2];
}

export function predictionPoints(bucket, total) {
  const distance = Math.abs(BUCKETS.indexOf(bucket) - BUCKETS.indexOf(bucketFor(total)));
  return distance === 0 ? 10 : distance === 1 ? 3 : 0;
}

export function createBall(previous, random = Math.random) {
  const fresh = !previous || previous.end;
  const innings = !previous ? 1 : previous.end ? previous.innings + 1 : previous.innings;
  const score = fresh
    ? { runs: 0, wickets: 0, legal: 0 }
    : { runs: previous.score.runs, wickets: previous.score.wickets, legal: previous.score.legal };
  const over = Math.floor(score.legal / 6) + 1;
  let [striker, other, next] = fresh ? [0, 1, 2] : previous.next;

  const roll = random();
  const extra = roll < 0.04 ? 'wide' : null;
  const wicket = !extra && roll > 0.95;
  const batRuns = extra || wicket
    ? 0
    : [0, 0, 0, 1, 1, 1, 2, 4, 4, 6][Math.floor(random() * 10)];
  const runs = batRuns + (extra ? 1 : 0);

  score.runs += runs;
  if (wicket) score.wickets += 1;
  if (!extra) score.legal += 1;

  const batter = BATTERS[striker];
  const bowler = BOWLERS[(over - 1) % BOWLERS.length];
  const overEnd = !extra && score.legal % 6 === 0;
  const end = score.wickets === 10 || score.legal === 120;

  if (wicket) striker = next++;
  if (batRuns % 2) [striker, other] = [other, striker];
  if (overEnd) [striker, other] = [other, striker];

  const ball = {
    type: 'ball',
    seq: (previous?.seq || 0) + 1,
    innings,
    over,
    ball: ((score.legal - (extra ? 0 : 1)) % 6) + 1,
    batter,
    bowler,
    batRuns,
    runs,
    extra,
    wicket,
    end,
    next: [striker, other, next],
    score: calculateScore(score.runs, score.wickets, score.legal)
  };
  ball.commentary = `${bowler} to ${batter}: ${wicket ? 'OUT!' : extra ? 'wide' : `${batRuns} run(s)`}`;
  return { ball, overEnd };
}
