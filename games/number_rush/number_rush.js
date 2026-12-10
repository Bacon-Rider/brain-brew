const tileCount = 25;
const recordLimit = 5;
const storageKey = "brain-brew.number-rush.5x5.v1";
const board = document.querySelector("#board");
const nextLabel = document.querySelector("#next");
const timer = document.querySelector("#timer");
const statusMessage = document.querySelector("#status");
const overlay = document.querySelector("#overlay");
const start = document.querySelector("#start");
const replay = document.querySelector("#replay");
const recordsList = document.querySelector("#records");
const storageNote = document.querySelector("#storage-note");

let nextNumber = 1;
let startedAt = null;
let timerFrame;
let incorrectTile;
let records = loadRecords();

function showStorageFallback() {
  storageNote.textContent = "저장소를 사용할 수 없어 이 페이지를 닫으면 기록이 사라집니다.";
}

function loadRecords() {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey));
    if (Array.isArray(saved)) {
      return saved.filter(time => Number.isSafeInteger(time) && time >= 0)
        .sort((a, b) => a - b).slice(0, recordLimit);
    }
  } catch {
    showStorageFallback();
  }
  return [];
}

function formatTime(milliseconds) {
  const minutes = String(Math.floor(milliseconds / 60000)).padStart(2, "0");
  const seconds = String(Math.floor(milliseconds / 1000) % 60).padStart(2, "0");
  const fraction = String(milliseconds % 1000).padStart(3, "0");
  return minutes + ":" + seconds + "." + fraction;
}

function renderRecords() {
  const rows = Array.from({ length: recordLimit }, (_, index) => {
    const row = document.createElement("li");
    row.textContent = records[index] === undefined ? "기록 없음" : formatTime(records[index]);
    return row;
  });
  recordsList.replaceChildren(...rows);
}

function prepareRound() {
  const numbers = Array.from({ length: tileCount }, (_, index) => index + 1);
  for (let index = numbers.length - 1; index > 0; index -= 1) {
    const other = Math.floor(Math.random() * (index + 1));
    [numbers[index], numbers[other]] = [numbers[other], numbers[index]];
  }

  const tiles = numbers.map(number => {
    const tile = document.createElement("button");
    tile.type = "button";
    tile.className = "tile";
    tile.disabled = true;
    tile.dataset.number = number;
    tile.addEventListener("click", () => selectNumber(tile, number));
    return tile;
  });
  board.replaceChildren(...tiles);
  nextNumber = 1;
  nextLabel.textContent = nextNumber;
  timer.textContent = formatTime(0);
  statusMessage.textContent = "시작하기를 누르면 시간이 흐르기 시작합니다.";
  overlay.hidden = false;
  replay.hidden = true;
}

function updateTimer() {
  timer.textContent = formatTime(Math.round(performance.now() - startedAt));
  timerFrame = requestAnimationFrame(updateTimer);
}

function selectNumber(tile, number) {
  if (startedAt === null || tile.disabled) return;
  incorrectTile?.classList.remove("is-incorrect");
  incorrectTile = undefined;
  if (number !== nextNumber) {
    tile.classList.add("is-incorrect");
    incorrectTile = tile;
    statusMessage.textContent = nextNumber + "번을 먼저 누르세요.";
    return;
  }

  const hadFocus = document.activeElement === tile;
  tile.disabled = true;
  tile.classList.add("is-complete");
  if (number === tileCount) {
    finishRound();
    return;
  }

  nextNumber += 1;
  nextLabel.textContent = nextNumber;
  statusMessage.textContent = "다음 숫자 " + nextNumber;
  if (hadFocus) {
    const tiles = [...board.children];
    const nextTile = tiles.slice(tiles.indexOf(tile) + 1).find(button => !button.disabled);
    (nextTile || board.querySelector("button:enabled")).focus();
  }
}

function finishRound() {
  const elapsed = Math.round(performance.now() - startedAt);
  startedAt = null;
  cancelAnimationFrame(timerFrame);
  timer.textContent = formatTime(elapsed);
  nextLabel.textContent = "완료";
  statusMessage.textContent = "완료 기록 " + formatTime(elapsed);
  records = [...records, elapsed].sort((a, b) => a - b).slice(0, recordLimit);
  try {
    localStorage.setItem(storageKey, JSON.stringify(records));
  } catch {
    showStorageFallback();
  }
  renderRecords();
  replay.hidden = false;
  replay.focus();
}

start.addEventListener("click", () => {
  if (overlay.hidden) return;
  startedAt = performance.now();
  overlay.hidden = true;
  for (const tile of board.children) {
    tile.textContent = tile.dataset.number;
    tile.disabled = false;
  }
  statusMessage.textContent = "다음 숫자 1";
  board.firstElementChild.focus();
  updateTimer();
});

replay.addEventListener("click", () => {
  prepareRound();
  start.focus();
});

prepareRound();
renderRecords();
