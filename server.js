const express = require('express');
const http = require('http');
const WebSocket = require('ws');

const app = express();
app.use(express.static('public'));
const server = http.createServer(app);
const wss = new WebSocket.Server({ server });

const worldMap = [
  [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1],
  [1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1],
  [1, 0, 1, 0, 1, 0, 1, 0, 0, 0, 1, 0, 1, 0, 0, 1],
  [1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 0, 1],
  [1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 1],
  [1, 0, 1, 0, 1, 1, 1, 0, 1, 0, 1, 1, 0, 1, 0, 1],
  [1, 0, 1, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 1],
  [1, 0, 0, 0, 1, 0, 0, 0, 1, 1, 0, 0, 0, 1, 0, 1],
  [1, 0, 1, 0, 1, 0, 1, 0, 0, 0, 0, 1, 0, 1, 0, 1],
  [1, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0, 0, 0, 1, 0, 1],
  [1, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 1, 0, 0, 1],
  [1, 0, 1, 0, 1, 0, 1, 1, 1, 0, 1, 0, 1, 0, 1, 1],
  [1, 0, 1, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1],
  [1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, 0, 1],
  [1, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1],
  [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1]
];

const players = {};
const bullets = [];
const ammoPickups = [];
let nextPlayerId = 1;
const AMMO_MAX = 20;
const AMMO_RESTORE = 10;

const TICK_RATE = 20;
const PLAYER_SPEED = 3.2;
const TURN_SPEED = Math.PI;
const BULLET_SPEED = 10;
const BULLET_LIFE = 1.8;

function isWall(x, y) {
  const cx = Math.floor(x);
  const cy = Math.floor(y);
  return !worldMap[cy] || worldMap[cy][cx] === 1;
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function spawnAmmoPickup() {
  const openCells = [];
  for (let y = 1; y < worldMap.length - 1; y++) {
    for (let x = 1; x < worldMap[y].length - 1; x++) {
      if (worldMap[y][x] === 0) {
        openCells.push({ x, y });
      }
    }
  }
  const cell = openCells[Math.floor(Math.random() * openCells.length)];
  if (cell && !ammoPickups.some(a => Math.floor(a.x) === cell.x && Math.floor(a.y) === cell.y)) {
    ammoPickups.push({ x: cell.x + 0.5, y: cell.y + 0.5 });
  }
}

function pickSpawnPosition() {
  const openCells = [];
  for (let y = 1; y < worldMap.length - 1; y++) {
    for (let x = 1; x < worldMap[y].length - 1; x++) {
      if (worldMap[y][x] === 0) {
        openCells.push({ x: x + 0.5, y: y + 0.5 });
      }
    }
  }
  return openCells[Math.floor(Math.random() * openCells.length)];
}

function spawnPlayer() {
  const pos = pickSpawnPosition();
  return {
    x: pos.x,
    y: pos.y,
    angle: 0,
    forward: 0,
    turn: 0,
    shoot: false,
    lastShot: 0,
    health: 100,
    score: 0,
    ammo: 12,
    alive: true
  };
}

function resetPlayer(player) {
  const pos = pickSpawnPosition();
  player.x = pos.x;
  player.y = pos.y;
  player.angle = 0;
  player.health = 100;
  player.ammo = 12;
  player.alive = true;
}

function update(dt) {
  const now = Date.now() / 1000;

  for (const id in players) {
    const player = players[id];
    if (!player.alive) continue;

    const move = player.forward * PLAYER_SPEED * dt;
    const turn = player.turn * TURN_SPEED * dt;
    player.angle += turn;

    const nextX = player.x + Math.cos(player.angle) * move;
    const nextY = player.y + Math.sin(player.angle) * move;

    if (!isWall(nextX, player.y)) {
      player.x = nextX;
    }
    if (!isWall(player.x, nextY)) {
      player.y = nextY;
    }

    if (player.shoot && now - player.lastShot > 0.2 && player.ammo > 0) {
      player.lastShot = now;
      player.ammo -= 1;
      bullets.push({
        x: player.x + Math.cos(player.angle) * 0.4,
        y: player.y + Math.sin(player.angle) * 0.4,
        dx: Math.cos(player.angle) * BULLET_SPEED,
        dy: Math.sin(player.angle) * BULLET_SPEED,
        owner: id,
        life: BULLET_LIFE
      });
    }

    for (let i = ammoPickups.length - 1; i >= 0; i--) {
      const ammo = ammoPickups[i];
      const dist = Math.hypot(player.x - ammo.x, player.y - ammo.y);
      if (dist < 0.6) {
        player.ammo = Math.min(AMMO_MAX, player.ammo + AMMO_RESTORE);
        ammoPickups.splice(i, 1);
        spawnAmmoPickup();
      }
    }
  }

  for (let i = bullets.length - 1; i >= 0; i--) {
    const bullet = bullets[i];
    bullet.x += bullet.dx * dt;
    bullet.y += bullet.dy * dt;
    bullet.life -= dt;

    if (bullet.life <= 0 || isWall(bullet.x, bullet.y)) {
      bullets.splice(i, 1);
      continue;
    }

    for (const id in players) {
      if (id === bullet.owner) continue;
      const player = players[id];
      if (!player.alive) continue;
      const dist = Math.hypot(player.x - bullet.x, player.y - bullet.y);
      if (dist < 0.4) {
        player.health -= 30;
        if (player.health <= 0) {
          player.alive = false;
          players[bullet.owner].score += 1;
          setTimeout(() => resetPlayer(player), 1200);
        }
        bullets.splice(i, 1);
        break;
      }
    }
  }
}

function broadcastState() {
  const payload = {
    type: 'state',
    players: Object.entries(players).map(([id, p]) => ({
      id,
      x: p.x,
      y: p.y,
      angle: p.angle,
      health: p.health,
      score: p.score,
      ammo: p.ammo,
      alive: p.alive
    })),
    bullets: bullets.map(b => ({ x: b.x, y: b.y })),
    ammoPickups: ammoPickups.map(a => ({ x: a.x, y: a.y }))
  };
  const message = JSON.stringify(payload);
  wss.clients.forEach(client => {
    if (client.readyState === WebSocket.OPEN) {
      client.send(message);
    }
  });
}

setInterval(() => update(1 / TICK_RATE), 1000 / TICK_RATE);
setInterval(broadcastState, 1000 / 20);

wss.on('connection', ws => {
  const id = String(nextPlayerId++);
  const player = spawnPlayer();
  players[id] = player;
  ws.id = id;

  ws.send(JSON.stringify({ type: 'welcome', id, map: worldMap }));

  ws.on('message', message => {
    try {
      const data = JSON.parse(message);
      if (data.type === 'input') {
        const p = players[id];
        if (p) {
          p.forward = clamp(data.forward || 0, -1, 1);
          p.turn = clamp(data.turn || 0, -1, 1);
          p.shoot = !!data.shoot;
        }
      }
    } catch (error) {
      console.warn('Bad client message', error);
    }
  });

  ws.on('close', () => {
    delete players[id];
  });

  if (ammoPickups.length < 4) {
    for (let i = ammoPickups.length; i < 4; i++) {
      spawnAmmoPickup();
    }
  }
});

const port = process.env.PORT || 3000;
server.listen(port, () => {
  console.log('Server running on port', port);
});
