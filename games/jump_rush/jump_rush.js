const field = document.querySelector("#field");
const context = field.getContext("2d");
const overlay = document.querySelector("#overlay");
const start = document.querySelector("#start");
const result = document.querySelector("#result");
const scoreLabel = document.querySelector("#score");
const stageLabel = document.querySelector("#stage");
const speedLabel = document.querySelector("#speed");
const ranking = document.querySelector("#ranking");
const storageNote = document.querySelector("#storage-note");
const storageKey = "brain-brew.jump-rush.records.v1";
const recordLimit = 5;

const player = { x: 104, y: 155, size: 24 };
const gravity = 1000;
const maxFallSpeed = 440;
const jumpSpeed = 230;
const holdLimit = 0.18;
const obstacleWidth = 30;
const speedStepSeconds = 5;
const speedTiers = [[205, 245, 285, 325], [365, 410, 455, 500]];
const stageSeconds = speedStepSeconds * speedTiers[0].length;
const pairedStageStart = stageSeconds * speedTiers.length;
const pairedStartSpeed = 545;
const pairedSpeedTarget = 850;
const routeMargin = 90;
const maneuverReserve = 0.18;
const backgroundLayers = [
  { file: "jungle_far.png", speedRatio: 0.12, height: 186 },
  { file: "jungle_mid.png", speedRatio: 0.27, height: 138 },
  { file: "jungle_near.png", speedRatio: 0.48, height: 92 }
];
const backgroundTileWidth = 960;

let running = false;
let frame;
let lastTime;
let elapsed;
let nextSpawn;
let score;
let velocity;
let holdRemaining;
let input = null;
let obstacles = [];
let previousPassage = null;
let scrollDistance = 0;
let records = loadRecords();

const runnerImage = loadImage("jetpack_runner.png");
const flameImage = loadImage("jetpack_flame.png");
const treeImage = loadImage("tree_obstacle.png");
const vineImage = loadImage("vine_obstacle.png");
for (const layer of backgroundLayers) layer.image = loadImage(layer.file);

function loadImage(file) {
  const image = new Image();
  image.addEventListener("load", () => {
    if (!running) draw();
  });
  image.src = "./images/" + file;
  return image;
}

function showStorageFallback() {
  storageNote.textContent = "저장소를 사용할 수 없어 이 페이지를 닫으면 새 기록이 사라집니다.";
}

function rankRecords(entries) {
  return entries.sort((a, b) => b.score - a.score || b.survivalMs - a.survivalMs)
    .slice(0, recordLimit);
}

function loadRecords() {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey));
    if (Array.isArray(saved)) {
      return rankRecords(saved.filter(entry => entry && Number.isSafeInteger(entry.score)
        && entry.score >= 0 && Number.isSafeInteger(entry.survivalMs)
        && entry.survivalMs >= 0 && typeof entry.completedAt === "string"
        && Number.isFinite(Date.parse(entry.completedAt))));
    }
  } catch {
    showStorageFallback();
  }
  return [];
}

function renderRecords() {
  const pad = value => String(value).padStart(2, "0");
  const rows = Array.from({ length: recordLimit }, (_, index) => {
    const row = document.createElement("li");
    const entry = records[index];
    if (!entry) {
      row.textContent = "기록 없음";
      return row;
    }
    const date = new Date(entry.completedAt);
    const time = document.createElement("time");
    time.dateTime = entry.completedAt;
    time.textContent = [date.getFullYear(), pad(date.getMonth() + 1), pad(date.getDate())].join("-")
      + " " + [pad(date.getHours()), pad(date.getMinutes())].join(":");
    row.textContent = entry.score + "점";
    row.append(time);
    return row;
  });
  ranking.replaceChildren(...rows);
}

function pairedGap(time) {
  if (time <= 90) {
    return 150 - 38 * Math.max(0, time - pairedStageStart) / (90 - pairedStageStart);
  }
  return 112 - 24 * Math.min(1, (time - 90) / 30);
}

function draw() {
  context.clearRect(0, 0, field.width, field.height);
  const sky = context.createLinearGradient(0, 0, 0, field.height);
  sky.addColorStop(0, "#b6dce1");
  sky.addColorStop(1, "#eef2d5");
  context.fillStyle = sky;
  context.fillRect(0, 0, field.width, field.height);
  for (const layer of backgroundLayers) {
    if (!layer.image.naturalWidth) continue;
    const x = -(scrollDistance * layer.speedRatio % backgroundTileWidth);
    const y = field.height - layer.height;
    context.drawImage(layer.image, x, y, backgroundTileWidth, layer.height);
    context.drawImage(layer.image, x + backgroundTileWidth, y, backgroundTileWidth, layer.height);
  }
  context.fillStyle = "#9a5030";
  context.fillRect(0, 0, field.width, 3);
  context.fillRect(0, field.height - 3, field.width, 3);
  for (const bar of obstacles) {
    const image = bar.y === 0 ? vineImage : treeImage;
    if (image.naturalWidth) {
      context.drawImage(image, bar.x, bar.y, obstacleWidth, bar.height);
    } else {
      context.fillRect(bar.x, bar.y, obstacleWidth, bar.height);
    }
  }
  if (running && holdRemaining > 0 && flameImage.naturalWidth && runnerImage.naturalWidth) {
    context.drawImage(flameImage, player.x + 2, player.y + 17, 6, 12);
  }
  if (runnerImage.naturalWidth) {
    context.drawImage(runnerImage, player.x, player.y, player.size, player.size);
  } else {
    context.fillStyle = "#263a31";
    context.fillRect(player.x, player.y, player.size, player.size);
  }
}

function nextPassageHeight(speed) {
  const previousCenter = previousPassage?.center ?? player.y + player.size / 2;
  const approachTime = (field.width - player.x + obstacleWidth) / speed;
  const fastestApproach = difficultyAt(elapsed + approachTime).speed;
  // Count only the space between clearing one bar and entering the next.
  const distance = previousPassage
    ? field.width - previousPassage.bar.x - obstacleWidth - player.size
    : field.width - player.x - player.size;
  const maneuverTime = Math.max(0, distance / fastestApproach - maneuverReserve);
  const accelerationTime = Math.min(maneuverTime, maxFallSpeed / gravity);
  const fallDistance = gravity * accelerationTime ** 2 / 2
    + maxFallSpeed * (maneuverTime - accelerationTime);
  const highest = Math.max(routeMargin, previousCenter - jumpSpeed * maneuverTime * 0.7);
  const lowest = Math.min(field.height - routeMargin, previousCenter + fallDistance * 0.7);
  return highest + Math.random() * (lowest - highest);
}

function spawn(stageIndex, speed) {
  const x = field.width;
  const center = nextPassageHeight(speed);
  if (stageIndex === 2) {
    const gap = pairedGap(elapsed);
    const top = center - gap / 2;
    const topBar = { x, y: 0, height: top };
    obstacles.push(topBar);
    obstacles.push({ x, y: top + gap, height: field.height - top - gap });
    previousPassage = { center, bar: topBar };
    return;
  }

  const bottom = stageIndex === 0 || Math.random() < 0.5;
  const boundary = center + (bottom ? 20 : -20);
  const height = bottom ? field.height - boundary : boundary;
  const bar = { x, y: bottom ? boundary : 0, height };
  obstacles.push(bar);
  previousPassage = { center, bar };
}

function finish(message) {
  running = false;
  release();
  result.textContent = message + " 최종 점수 " + score + "점";
  records = rankRecords([...records, {
    score,
    survivalMs: Math.round(elapsed * 1000),
    completedAt: new Date().toISOString()
  }]);
  try {
    localStorage.setItem(storageKey, JSON.stringify(records));
  } catch {
    showStorageFallback();
  }
  renderRecords();
  overlay.hidden = false;
  start.textContent = "다시 하기";
  start.focus();
}

function collides(bar) {
  return player.x <= bar.x + obstacleWidth && player.x + player.size >= bar.x
    && player.y <= bar.y + bar.height && player.y + player.size >= bar.y;
}

function difficultyAt(time) {
  const stageIndex = Math.min(2, Math.floor(time / stageSeconds));
  const tier = Math.floor((time % stageSeconds) / speedStepSeconds);
  const speed = stageIndex < speedTiers.length ? speedTiers[stageIndex][tier]
    : pairedStartSpeed + (pairedSpeedTarget - pairedStartSpeed) * -Math.expm1(-(time - pairedStageStart) / 50);
  return { stageIndex, tier, speed };
}

function step(dt) {
  elapsed += dt;
  const { stageIndex, tier, speed } = difficultyAt(elapsed);
  stageLabel.textContent = stageIndex === 2 ? "3단계 · 계속 가속" : (stageIndex + 1) + "단계 · 속도 " + (tier + 1) + "/4";
  speedLabel.textContent = Math.round(speed);
  if (elapsed >= nextSpawn) {
    spawn(stageIndex, speed);
    const spacing = 400 - stageIndex * 25 - (stageIndex === 2 ? 0 : tier * 4);
    nextSpawn = elapsed + Math.max(0.78, spacing / speed);
  }

  const heldTime = Math.min(dt, holdRemaining);
  holdRemaining -= heldTime;
  player.y += velocity * heldTime;
  const fallingTime = dt - heldTime;
  player.y += velocity * fallingTime + 0.5 * gravity * fallingTime ** 2;
  velocity = Math.min(maxFallSpeed, velocity + gravity * fallingTime);
  if (player.y <= 0) {
    player.y = 0;
    finish("천장에 닿았습니다.");
    return;
  }
  for (const bar of obstacles) bar.x -= speed * dt;
  scrollDistance += speed * dt;
  if (player.y + player.size >= field.height) {
    player.y = field.height - player.size;
    finish("화면 아래에 닿았습니다.");
    return;
  }
  if (obstacles.some(collides)) {
    finish("장애물에 닿았습니다.");
    return;
  }

  obstacles = obstacles.filter(bar => {
    if (bar.x + obstacleWidth > 0) return true;
    score += 1;
    return false;
  });
  scoreLabel.textContent = score;
}

function tick(timestamp) {
  let remaining = Math.min((timestamp - lastTime) / 1000, 0.05);
  lastTime = timestamp;
  while (running && remaining > 0) {
    const dt = Math.min(remaining, 1 / 120);
    step(dt);
    remaining -= dt;
  }
  draw();
  if (running) frame = requestAnimationFrame(tick);
}

function jump(source) {
  if (!running || input !== null) return;
  input = source;
  velocity = -jumpSpeed;
  holdRemaining = holdLimit;
}

function release() {
  input = null;
  holdRemaining = 0;
}

start.addEventListener("click", () => {
  if (running) return;
  cancelAnimationFrame(frame);
  release();
  player.y = 155;
  velocity = 0;
  elapsed = 0;
  nextSpawn = 0.2;
  score = 0;
  obstacles = [];
  previousPassage = null;
  scrollDistance = 0;
  scoreLabel.textContent = 0;
  stageLabel.textContent = "1단계 · 속도 1/4";
  speedLabel.textContent = speedTiers[0][0];
  result.textContent = "";
  overlay.hidden = true;
  running = true;
  field.focus();
  draw();
  lastTime = performance.now();
  frame = requestAnimationFrame(tick);
});

window.addEventListener("keydown", event => {
  if (!running || event.code !== "Space" || event.target.closest("a, button")) return;
  event.preventDefault();
  if (!event.repeat) jump("space");
});
window.addEventListener("keyup", event => {
  if (event.code === "Space" && input === "space") release();
});
field.addEventListener("pointerdown", event => {
  if (!running || input !== null || event.button !== 0) return;
  event.preventDefault();
  field.setPointerCapture(event.pointerId);
  jump(event.pointerId);
});
for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) {
  field.addEventListener(type, event => {
    if (input === event.pointerId) release();
  });
}
window.addEventListener("blur", release);
document.addEventListener("visibilitychange", () => {
  if (document.hidden) release();
});

draw();
renderRecords();
