const mineflayer = require('mineflayer');
const { pathfinder, goals, Movements } = require('mineflayer-pathfinder');
const minecraftData = require('minecraft-data');
const readline = require('readline');

const host = process.env.MC_HOST || '127.0.0.1';
const port = Number(process.env.MC_PORT || '25565');
const username = process.env.MC_USERNAME || 'AIde_vstvenik';
const version = process.env.MC_VERSION || false;

const bot = mineflayer.createBot({
  host,
  port,
  username,
  version
});

bot.loadPlugin(pathfinder);

let mcData = null;
let defaultMove = null;
let stopRequested = false;
let currentTask = null;

function sendStatus(message) {
  process.stdout.write(`${JSON.stringify({ type: 'status', message })}\n`);
}

function sendError(message) {
  process.stdout.write(`${JSON.stringify({ type: 'error', message })}\n`);
}

function normalizeTaskName(task) {
  return task.trim().toLowerCase();
}

function findNearestBlock(blockName, maxDistance = 64) {
  const blockInfo = mcData.blocksByName[blockName];
  if (!blockInfo) return null;

  return bot.findBlock({
    matching: blockInfo.id,
    maxDistance
  });
}

async function moveNearBlock(block) {
  const goal = new goals.GoalNear(block.position.x, block.position.y, block.position.z, 1);
  await bot.pathfinder.goto(goal);
}

async function cmdFind(blockName) {
  const target = findNearestBlock(blockName);
  if (!target) {
    sendStatus(`Блок ${blockName} не найден рядом.`);
    return;
  }

  const p = target.position;
  sendStatus(`Нашёл ${blockName}: x=${p.x}, y=${p.y}, z=${p.z}`);
}

async function cmdFindAndBreak(blockName) {
  stopRequested = false;
  sendStatus(`Начинаю цикл: найти и сломать ${blockName}. Для остановки: "хватит".`);

  while (!stopRequested) {
    const target = findNearestBlock(blockName);
    if (!target) {
      sendStatus(`Не вижу ${blockName} рядом. Подожду 2 сек...`);
      await bot.waitForTicks(40);
      continue;
    }

    try {
      await moveNearBlock(target);
      await bot.dig(target);
      sendStatus(`Сломал ${blockName} на ${target.position}.`);
      await bot.waitForTicks(5);
    } catch (err) {
      sendError(`Ошибка при ломании ${blockName}: ${err.message}`);
      await bot.waitForTicks(20);
    }
  }

  sendStatus('Остановил текущую задачу.');
}

async function runTask(taskText) {
  if (!taskText || typeof taskText !== 'string') return;

  const task = normalizeTaskName(taskText);

  if (task === 'хватит') {
    stopRequested = true;
    bot.pathfinder.stop();
    return;
  }

  if (currentTask) {
    sendStatus('Уже выполняется задача. Сначала напиши "хватит".');
    return;
  }

  if (task.startsWith('найди ')) {
    const blockName = task.replace('найди ', '').trim();
    currentTask = cmdFind(blockName)
      .catch((err) => sendError(`Ошибка задачи: ${err.message}`))
      .finally(() => {
        currentTask = null;
      });
    return;
  }

  if (task.startsWith('найти и сломай ')) {
    const blockName = task.replace('найти и сломай ', '').trim();
    currentTask = cmdFindAndBreak(blockName)
      .catch((err) => sendError(`Ошибка задачи: ${err.message}`))
      .finally(() => {
        currentTask = null;
      });
    return;
  }

  sendStatus(`Неизвестная команда: ${taskText}`);
}

bot.once('spawn', () => {
  mcData = minecraftData(bot.version);
  defaultMove = new Movements(bot, mcData);
  bot.pathfinder.setMovements(defaultMove);
  sendStatus(`Бот ${username} заспавнился на сервере ${host}:${port} (версия ${bot.version}).`);
});

bot.on('kicked', (reason) => sendError(`Бота кикнули: ${reason}`));
bot.on('error', (err) => sendError(`Ошибка бота: ${err.message}`));
bot.on('end', () => sendStatus('Соединение закрыто.'));

const rl = readline.createInterface({
  input: process.stdin,
  crlfDelay: Infinity
});

rl.on('line', async (line) => {
  const trimmed = line.trim();
  if (!trimmed) return;

  try {
    const payload = JSON.parse(trimmed);
    if (payload.type === 'command') {
      await runTask(payload.text || '');
    }
  } catch {
    sendError(`Не удалось разобрать команду: ${trimmed}`);
  }
});
