import { io } from 'socket.io-client';
import { readFileSync } from 'node:fs';
const SOCK = 'http://localhost:3050';
const adminTok = readFileSync(new URL('./.admin_token.txt', import.meta.url), 'utf8').trim();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function login(identifier, password) {
  const r = await fetch('http://localhost:3050/api/v1/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ identifier, password }) });
  const j = await r.json(); const d = j.data || j;
  return { token: d.accessToken, id: d.user.id };
}

const customer = await login('customer', 'Customer123!');
const adminSock = io(SOCK, { auth: { token: adminTok }, transports: ['websocket'], reconnection: false });
const custSock = io(SOCK, { auth: { token: customer.token }, transports: ['websocket'], reconnection: false });
await Promise.all([
  new Promise((res) => adminSock.on('connect', res)),
  new Promise((res) => custSock.on('connect', res)),
  sleep(500),
]);
console.log('admin connected:', adminSock.connected, '| customer connected:', custSock.connected);

const received = [];
custSock.on('chat:typing', (d) => received.push({ ...d, at: Date.now() }));

const conv = 'cmvnfir180003zwyfjegmmezg'; // admin↔customer, mode ADMIN

adminSock.emit('chat:typing', { conversationId: conv, isTyping: true });
await sleep(500);
adminSock.emit('chat:typing', { conversationId: conv, isTyping: true });
await sleep(500);
adminSock.emit('chat:typing', { conversationId: conv, isTyping: true });
await sleep(700);
adminSock.emit('chat:typing', { conversationId: conv, isTyping: false });
await sleep(800);

const trues = received.filter((e) => e.isTyping === true);
const falses = received.filter((e) => e.isTyping === false);
console.log(`start diterima customer: ${trues.length} (harus 3), stop: ${falses.length} (harus 1)`);
console.log('payload start:', JSON.stringify(trues[0] || null));
console.log(trues.length === 3 && falses.length === 1 ? 'RELAY ADMIN→CUSTOMER OK' : 'RELAY BERMASALAH');
adminSock.close(); custSock.close();
process.exit(0);
