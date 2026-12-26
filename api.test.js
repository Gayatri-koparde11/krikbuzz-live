import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocket } from 'ws';

const projectRoot = dirname(fileURLToPath(import.meta.url));

async function startServer(t) {
  const child = spawn(process.execPath, ['server.js'], {
    cwd: projectRoot,
    env: {
      ...process.env,
      PORT: '0',
      DB: ':memory:',
      SECRET: 'contract-test-secret',
      ADMIN_EMAIL: 'admin@example.test',
      SIM_MS: '3000',
      REDIS_URL: '',
      LLM_URL: '',
      LLM_KEY: '',
      LLM_MODEL: '',
      VAPID_PUBLIC_KEY: '',
      VAPID_PRIVATE_KEY: '',
      VAPID_SUBJECT: ''
    },
    stdio: ['ignore', 'pipe', 'pipe']
  });

  let output = '';
  const baseUrl = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Server did not start: ${output}`)), 10_000);
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', chunk => {
      output += chunk;
      const match = output.match(/Open http:\/\/localhost:(\d+)/);
      if (match) {
        clearTimeout(timer);
        resolve(`http://localhost:${match[1]}`);
      }
    });
    child.stderr.on('data', chunk => { output += chunk; });
    child.once('error', error => {
      clearTimeout(timer);
      reject(error);
    });
    child.once('exit', code => {
      if (code !== null) {
        clearTimeout(timer);
        reject(new Error(`Server exited with ${code}: ${output}`));
      }
    });
  });

  t.after(() => new Promise(resolve => {
    if (child.exitCode !== null) {
      resolve();
      return;
    }
    child.once('exit', resolve);
    child.kill();
  }));
  return baseUrl;
}

function jsonRequest(baseUrl, route, body, token) {
  const headers = { 'content-type': 'application/json' };
  if (token) headers.authorization = `Bearer ${token}`;
  return fetch(`${baseUrl}/api/${route}`, {
    method: 'POST',
    headers,
    body: JSON.stringify(body)
  });
}

function openSocket(baseUrl, since) {
  const wsUrl = baseUrl.replace(/^http/, 'ws');
  return new WebSocket(`${wsUrl}/ws?matchId=demo&since=${since}`);
}

test('contract: auth, roles, scoring, predictions, chat, ask, and websocket replay', async t => {
  const baseUrl = await startServer(t);
  const health = await fetch(`${baseUrl}/api/health`);
  assert.equal(health.status, 200);
  assert.deepEqual(await health.json(), { status: 'ok' });

  const matches = await (await fetch(`${baseUrl}/api/matches`)).json();
  assert.equal(matches.matches[0].id, 'demo');
  assert.equal((await fetch(`${baseUrl}/sw.js`)).status, 200);
  assert.equal((await fetch(`${baseUrl}/manifest.webmanifest`)).status, 200);
  assert.deepEqual(await (await fetch(`${baseUrl}/api/push/key`)).json(), {
    enabled: false,
    publicKey: null
  });

  const fanSignup = await jsonRequest(baseUrl, 'auth/signup', {
    email: 'fan@example.test',
    password: 'fan-secret',
    name: 'Fan One'
  });
  assert.equal(fanSignup.status, 200);
  const { token: fanToken, user: fan } = await fanSignup.json();
  assert.equal(fan.role, 'fan');
  const duplicateSignup = await jsonRequest(baseUrl, 'auth/signup', {
    email: 'FAN@example.test',
    password: 'fan-secret',
    name: 'Another Name'
  });
  assert.equal(duplicateSignup.status, 409);
  const fanLogin = await jsonRequest(baseUrl, 'auth/login', {
    email: 'fan@example.test',
    password: 'fan-secret'
  });
  assert.equal(fanLogin.status, 200);
  assert.equal((await fanLogin.json()).user.id, fan.id);

  const adminSignup = await jsonRequest(baseUrl, 'auth/signup', {
    email: 'admin@example.test',
    password: 'admin-secret',
    name: 'Match Admin'
  });
  const { token: adminToken, user: admin } = await adminSignup.json();
  assert.equal(admin.role, 'admin');

  const fanSimulate = await jsonRequest(baseUrl, 'matches/demo/simulate', {}, fanToken);
  assert.equal(fanSimulate.status, 403);
  const adminSimulate = await jsonRequest(baseUrl, 'matches/demo/simulate', {}, adminToken);
  assert.equal(adminSimulate.status, 200);

  const ballsResponse = await fetch(`${baseUrl}/api/matches/demo/balls?since=0`);
  const { balls } = await ballsResponse.json();
  assert.ok(balls.length >= 1);
  assert.equal(balls[0].type, 'ball');
  assert.equal(balls[0].seq, 1);
  assert.equal(typeof balls[0].score.runRate, 'number');
  const scorecard = await (await fetch(`${baseUrl}/api/matches/demo/scorecard`)).json();
  assert.equal(scorecard.latest.seq, 1);
  assert.equal(scorecard.inningsBalls[0].seq, 1);
  assert.equal(scorecard.recentBalls[0].seq, 1);
  assert.equal((await fetch(`${baseUrl}/api/matches/not-demo/balls?since=0`)).status, 404);
  assert.equal((await fetch(`${baseUrl}/api/matches/demo/balls?since=-1`)).status, 400);

  const ask = await jsonRequest(baseUrl, 'matches/demo/ask', { question: 'What is the score?' });
  assert.equal(ask.status, 200);
  assert.match((await ask.json()).answer, /\d+\/\d+/);
  const refused = await jsonRequest(baseUrl, 'matches/demo/ask', { question: 'What will the weather be?' });
  assert.equal(refused.status, 200);
  assert.match((await refused.json()).answer, /can't answer/i);
  const specificPlayerQuestion = await jsonRequest(baseUrl, 'matches/demo/ask', {
    question: 'Did Arjun score the most runs?'
  });
  assert.match((await specificPlayerQuestion.json()).answer, /can't answer/i);

  const prediction = await jsonRequest(baseUrl, 'matches/demo/predictions', {
    innings: 1,
    over: 2,
    bucket: '6-10'
  }, fanToken);
  assert.equal(prediction.status, 200);
  const predictionStatus = await fetch(`${baseUrl}/api/matches/demo/predictions`, {
    headers: { authorization: `Bearer ${fanToken}` }
  });
  assert.deepEqual(await predictionStatus.json(), { innings: 1, over: 2, submitted: true });
  const duplicatePrediction = await jsonRequest(baseUrl, 'matches/demo/predictions', {
    innings: 1,
    over: 2,
    bucket: '0-5'
  }, fanToken);
  assert.equal(duplicatePrediction.status, 409);

  const abuse = await jsonRequest(baseUrl, 'matches/demo/chat', { text: 'You are an idiot' }, fanToken);
  assert.equal(abuse.status, 422);
  const pushUnavailable = await jsonRequest(baseUrl, 'matches/demo/push-subscription', {
    subscription: {}
  }, fanToken);
  assert.equal(pushUnavailable.status, 503);

  const secondFanSignup = await jsonRequest(baseUrl, 'auth/signup', {
    email: 'fan2@example.test',
    password: 'fan-secret',
    name: 'Fan Two'
  });
  const { token: secondFanToken } = await secondFanSignup.json();
  for (let i = 0; i < 5; i += 1) {
    const response = await jsonRequest(baseUrl, 'matches/demo/chat', { text: `Hello ${i}` }, secondFanToken);
    assert.equal(response.status, 200);
  }
  const rateLimited = await jsonRequest(baseUrl, 'matches/demo/chat', { text: 'Hello again' }, secondFanToken);
  assert.equal(rateLimited.status, 429);

  const latest = balls.at(-1);
  const ws = openSocket(baseUrl, latest.seq);
  t.after(() => ws.close());
  await new Promise((resolve, reject) => {
    ws.once('open', resolve);
    ws.once('error', reject);
  });
  const nextBall = new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('WebSocket did not receive the simulated ball')), 2_000);
    ws.on('message', data => {
      const message = JSON.parse(data.toString());
      if (message.type === 'ball' && message.seq > latest.seq) {
        clearTimeout(timeout);
        resolve(message);
      }
    });
  });
  await jsonRequest(baseUrl, 'matches/demo/simulate', {}, adminToken);
  const liveBall = await nextBall;
  assert.equal(liveBall.seq, latest.seq + 1);
});
