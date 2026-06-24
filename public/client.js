const canvas = document.getElementById('view');
const ctx = canvas.getContext('2d');
const status = document.getElementById('status');
const scoreboard = document.getElementById('scoreboard');

const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
const ws = new WebSocket(`${protocol}//${window.location.host}`);

const fov = Math.PI / 3;
const numRays = 120;
const maxDistance = 12;
let map = [];
let selfId = null;
let gameState = { players: [], bullets: [], ammoPickups: [] };
const input = { forward: 0, turn: 0, shoot: false };
const pressed = { up: false, down: false, left: false, right: false, space: false };

function setStatus(text) {
  status.textContent = text;
}

function sendInput() {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify({ type: 'input', forward: input.forward, turn: input.turn, shoot: input.shoot }));
  }
}

function updateInput() {
  input.forward = pressed.up ? 1 : pressed.down ? -1 : 0;
  input.turn = pressed.left ? -1 : pressed.right ? 1 : 0;
  input.shoot = pressed.space;
  sendInput();
}

window.addEventListener('keydown', event => {
  if (event.code === 'ArrowUp') pressed.up = true;
  if (event.code === 'ArrowDown') pressed.down = true;
  if (event.code === 'ArrowLeft') pressed.left = true;
  if (event.code === 'ArrowRight') pressed.right = true;
  if (event.code === 'Space') pressed.space = true;
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(event.code)) {
    event.preventDefault();
  }
  updateInput();
});

window.addEventListener('keyup', event => {
  if (event.code === 'ArrowUp') pressed.up = false;
  if (event.code === 'ArrowDown') pressed.down = false;
  if (event.code === 'ArrowLeft') pressed.left = false;
  if (event.code === 'ArrowRight') pressed.right = false;
  if (event.code === 'Space') pressed.space = false;
  updateInput();
});

ws.addEventListener('open', () => {
  setStatus('Pripojené. Čaká sa na zápas...');
});

ws.addEventListener('message', event => {
  const data = JSON.parse(event.data);
  if (data.type === 'welcome') {
    selfId = data.id;
    map = data.map;
    setStatus(`Tvoje ID: ${selfId}`);
  }
  if (data.type === 'state') {
    gameState = data;
    renderScoreboard();
  }
});

ws.addEventListener('close', () => {
  setStatus('Odpojené. Obnov stránku.');
});

setInterval(() => {
  if (ws.readyState === WebSocket.OPEN) {
    sendInput();
  }
}, 50);

function isWall(x, y) {
  const mx = Math.floor(x);
  const my = Math.floor(y);
  return !map[my] || map[my][mx] === 1;
}

function drawScene(player) {
  const width = canvas.width;
  const height = canvas.height;
  const half = height / 2;
  const stripWidth = Math.floor(width / numRays);
  const rayAngleStep = fov / numRays;
  let rayAngle = player.angle - fov / 2;

  ctx.fillStyle = '#5f7';
  ctx.fillRect(0, 0, width, half);
  ctx.fillStyle = '#333';
  ctx.fillRect(0, half, width, half);

  for (let i = 0; i < numRays; i++, rayAngle += rayAngleStep) {
    let distance = 0;
    let hit = false;
    while (distance < maxDistance && !hit) {
      distance += 0.04;
      const testX = player.x + Math.cos(rayAngle) * distance;
      const testY = player.y + Math.sin(rayAngle) * distance;
      if (isWall(testX, testY)) {
        hit = true;
      }
    }
    if (!hit) continue;
    const corrected = distance * Math.cos(rayAngle - player.angle);
    const wallHeight = Math.min(height, (1 / corrected) * height * 0.9);
    const shade = Math.max(20, 255 - corrected * 24);
    ctx.fillStyle = `rgb(${shade}, ${shade}, ${shade})`;
    const x = i * stripWidth;
    ctx.fillRect(x, half - wallHeight / 2, stripWidth + 1, wallHeight);
  }
}

function drawBullets(player) {
  const width = canvas.width;
  const height = canvas.height;
  gameState.bullets.forEach(bullet => {
    const dx = bullet.x - player.x;
    const dy = bullet.y - player.y;
    const distance = Math.hypot(dx, dy);
    const angle = Math.atan2(dy, dx) - player.angle;
    const normalizedAngle = ((angle + Math.PI) % (Math.PI * 2)) - Math.PI;
    if (Math.abs(normalizedAngle) > fov / 2) return;
    if (!isVisiblePoint(player, bullet)) return;

    const size = Math.max(4, 120 / distance);
    const screenX = ((normalizedAngle + fov / 2) / fov) * width;
    const screenY = height / 2 + (distance * 6);
    ctx.fillStyle = '#ff8855';
    ctx.beginPath();
    ctx.arc(screenX, screenY, size / 2, 0, Math.PI * 2);
    ctx.fill();
  });
}

function drawPlayers(player) {
  const width = canvas.width;
  const height = canvas.height;
  gameState.players.forEach(p => {
    if (p.id === selfId || !p.alive) return;
    const dx = p.x - player.x;
    const dy = p.y - player.y;
    const distance = Math.hypot(dx, dy);
    const angle = Math.atan2(dy, dx) - player.angle;
    const normalizedAngle = ((angle + Math.PI) % (Math.PI * 2)) - Math.PI;
    if (Math.abs(normalizedAngle) > fov / 2) return;
    if (!isVisiblePoint(player, p)) return;

    const size = Math.max(12, 160 / distance);
    const screenX = ((normalizedAngle + fov / 2) / fov) * width;
    const screenY = height / 2 + (distance * 7);
    ctx.fillStyle = '#d22';
    ctx.fillRect(screenX - size / 2, screenY - size, size, size * 1.2);
    ctx.strokeStyle = '#ff6666';
    ctx.lineWidth = 2;
    ctx.strokeRect(screenX - size / 2, screenY - size, size, size * 1.2);
  });
}

function renderAmmoHUD(player) {
  const hudText = `Ammunícia: ${player.ammo}`;
  ctx.save();
  ctx.fillStyle = 'rgba(0, 0, 0, 0.7)';
  ctx.fillRect(10, 10, 170, 40);
  ctx.fillStyle = '#fff';
  ctx.font = '16px sans-serif';
  ctx.fillText(hudText, 18, 35);
  ctx.restore();
}

function renderScoreboard() {
  if (!selfId) return;
  const lines = gameState.players
    .sort((a, b) => b.score - a.score)
    .map(p => `${p.id === selfId ? 'Ty' : 'Hráč ' + p.id}: ${p.score} bodov, HP ${Math.max(0, Math.floor(p.health))}, A ${p.ammo}`);
  scoreboard.innerHTML = lines.map(line => `<div>${line}</div>`).join('');
}

function isVisiblePoint(player, point) {
  const dx = point.x - player.x;
  const dy = point.y - player.y;
  const distance = Math.hypot(dx, dy);
  if (distance > maxDistance) return false;
  let rayX = player.x;
  let rayY = player.y;
  const step = 0.05;
  const steps = Math.floor(distance / step);
  const dirX = dx / distance;
  const dirY = dy / distance;
  for (let i = 0; i < steps; i++) {
    rayX += dirX * step;
    rayY += dirY * step;
    if (isWall(rayX, rayY)) return false;
  }
  return true;
}

function drawAmmoPickups(player) {
  const width = canvas.width;
  const height = canvas.height;
  const fixedY = height * 0.6;
  gameState.ammoPickups.forEach(ammo => {
    const dx = ammo.x - player.x;
    const dy = ammo.y - player.y;
    const distance = Math.hypot(dx, dy);
    const angle = Math.atan2(dy, dx) - player.angle;
    const normalizedAngle = ((angle + Math.PI) % (Math.PI * 2)) - Math.PI;
    if (Math.abs(normalizedAngle) > fov / 2) return;
    if (!isVisiblePoint(player, ammo)) return;

    const size = Math.max(8, 140 / distance);
    const screenX = ((normalizedAngle + fov / 2) / fov) * width;
    ctx.fillStyle = '#ffdd55';
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.rect(screenX - size / 2, fixedY - size / 2, size, size);
    ctx.fill();
    ctx.stroke();
  });
}

function drawCrosshair() {
  const centerX = canvas.width / 2;
  const centerY = canvas.height / 2;
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(centerX - 12, centerY);
  ctx.lineTo(centerX + 12, centerY);
  ctx.moveTo(centerX, centerY - 12);
  ctx.lineTo(centerX, centerY + 12);
  ctx.stroke();
}

function draw() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  const player = gameState.players.find(p => p.id === selfId);
  if (!player) {
    ctx.fillStyle = '#fff';
    ctx.font = '20px sans-serif';
    ctx.fillText('Čakám na server...', 24, 40);
    requestAnimationFrame(draw);
    return;
  }

  drawScene(player);
  drawPlayers(player);
  drawAmmoPickups(player);
  drawBullets(player);
  renderAmmoHUD(player);
  drawCrosshair();
  requestAnimationFrame(draw);
}

draw();
