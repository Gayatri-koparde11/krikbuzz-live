import { WebSocket } from 'ws';

const baseUrl = process.env.BASE_URL || 'http://localhost:3000';
const fanCount = Number(process.env.CLIENTS) || 50;
const timeoutMs = 7_000;

async function main() {
  const response = await fetch(`${baseUrl}/api/matches/demo/balls?since=0`);
  if (!response.ok) throw new Error(`Could not read the current score: HTTP ${response.status}`);
  const { balls } = await response.json();
  const since = balls.at(-1)?.seq || 0;
  const wsBase = baseUrl.replace(/^http/, 'ws');
  const sockets = [];
  const received = new Map();
  let expectedSeq;
  let firstReceivedAt;
  let timer;

  try {
    await Promise.all(Array.from({ length: fanCount }, (_, index) => new Promise((resolve, reject) => {
      const socket = new WebSocket(`${wsBase}/ws?matchId=demo&since=${since}`);
      sockets.push(socket);
      socket.once('open', resolve);
      socket.once('error', reject);
      socket.on('message', data => {
        const event = JSON.parse(data.toString());
        if (event.type !== 'ball' || event.seq <= since) return;
        if (expectedSeq === undefined) {
          expectedSeq = event.seq;
          firstReceivedAt = Date.now();
          timer = setTimeout(() => reject(new Error('Not every client received the ball in time')), timeoutMs);
        }
        if (event.seq === expectedSeq) received.set(index, Date.now());
        if (received.size === fanCount) clearTimeout(timer);
      });
    })));

    await new Promise((resolve, reject) => {
      timer = setTimeout(() => reject(new Error(`Only ${received.size}/${fanCount} clients received a live ball`)), timeoutMs);
      const poll = setInterval(() => {
        if (received.size === fanCount) {
          clearInterval(poll);
          clearTimeout(timer);
          resolve();
        }
      }, 20);
    });

    const times = [...received.values()];
    const spreadMs = Math.max(...times) - Math.min(...times);
    const report = {
      clients: fanCount,
      ballSeq: expectedSeq,
      delivered: received.size,
      fanoutSpreadMs: spreadMs,
      targetMs: 1_000,
      passed: spreadMs <= 1_000
    };
    console.log(JSON.stringify(report, null, 2));
    if (!report.passed) process.exitCode = 1;
  } finally {
    if (timer) clearTimeout(timer);
    for (const socket of sockets) socket.close();
  }
}

main().catch(error => {
  console.error('Load test failed:', error.message);
  process.exitCode = 1;
});
