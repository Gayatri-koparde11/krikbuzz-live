import test from 'node:test';
import assert from 'node:assert/strict';
import { bucketFor, calculateScore, createBall, predictionPoints } from './cricket.js';

test('score counts legal balls only and formats overs correctly', () => {
  assert.deepEqual(calculateScore(13, 1, 7), {
    runs: 13,
    wickets: 1,
    legal: 7,
    overs: '1.1',
    runRate: 11.14
  });
});

test('a wide adds a run without consuming a legal delivery', () => {
  const previous = {
    seq: 4,
    innings: 1,
    over: 1,
    end: false,
    next: [0, 1, 2],
    score: { runs: 5, wickets: 0, legal: 4 }
  };
  const { ball, overEnd } = createBall(previous, () => 0.02);
  assert.equal(ball.extra, 'wide');
  assert.equal(ball.runs, 1);
  assert.equal(ball.score.legal, 4);
  assert.equal(ball.score.overs, '0.4');
  assert.equal(overEnd, false);
});

test('a completed legal over changes ends after the final delivery', () => {
  const previous = {
    seq: 5,
    innings: 1,
    over: 1,
    end: false,
    next: [0, 1, 2],
    score: { runs: 10, wickets: 0, legal: 5 }
  };
  const values = [0.5, 0.5];
  const { ball, overEnd } = createBall(previous, () => values.shift());
  assert.equal(ball.ball, 6);
  assert.equal(ball.score.overs, '1.0');
  assert.equal(overEnd, true);
  assert.deepEqual(ball.next.slice(0, 2), [0, 1]);
});

test('the tenth wicket ends an innings and advances to the next batter slot', () => {
  const previous = {
    seq: 19,
    innings: 1,
    over: 4,
    end: false,
    next: [8, 9, 10],
    score: { runs: 30, wickets: 9, legal: 20 }
  };
  const { ball } = createBall(previous, () => 0.99);
  assert.equal(ball.wicket, true);
  assert.equal(ball.end, true);
  assert.equal(ball.score.wickets, 10);
  assert.equal(ball.innings, 1);
});

test('prediction buckets and adjacent scoring use the agreed boundaries', () => {
  assert.equal(bucketFor(5), '0-5');
  assert.equal(bucketFor(6), '6-10');
  assert.equal(bucketFor(11), '11+');
  assert.equal(predictionPoints('6-10', 10), 10);
  assert.equal(predictionPoints('0-5', 6), 3);
  assert.equal(predictionPoints('0-5', 11), 0);
});
