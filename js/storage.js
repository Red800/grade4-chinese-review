// 本地进度与错题存储（升级 v2 适配 5 关架构与 420 词完整默写营，仅保存于当前设备浏览器）

const STORAGE_KEY = 'g4_cn_detective_v2';
const MUTE_KEY = 'g4_cn_detective_muted';

function defaultUnitState() {
  return {
    currentStage: 1, // 1..5 或 6（通关）
    completedStages: [],
    badgeEarned: false,
    missedChars: [], // [{ char, word, trap }]
    missedWords: [], // [{ w, p, wrongInput }]
    masteredWords: [], // string[]
    missedPoints: [], // string[]
    stageState: {
      charIndex: 0,
      charResults: {},
      s2PackIndex: 0, // 0..N-1 或 -1（错词巩固营）
      s3Index: 0,
      s3Done: [],
      s4Recorded: false,
      s4Passed: [],
      s5Index: 0,
      s5Done: [],
    },
    lastUpdated: null,
  };
}

function readAllRaw() {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeAllRaw(data) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    // 忽略无痕模式异常
  }
}

export function getAllProgress() {
  return readAllRaw();
}

export function getUnitProgress(unitId) {
  const all = readAllRaw();
  const base = defaultUnitState();
  const saved = all[unitId];
  if (!saved || typeof saved !== 'object') return base;
  return {
    ...base,
    ...saved,
    completedStages: Array.isArray(saved.completedStages) ? saved.completedStages : [],
    missedChars: Array.isArray(saved.missedChars) ? saved.missedChars : [],
    missedWords: Array.isArray(saved.missedWords) ? saved.missedWords : [],
    masteredWords: Array.isArray(saved.masteredWords) ? saved.masteredWords : [],
    missedPoints: Array.isArray(saved.missedPoints) ? saved.missedPoints : [],
    stageState: {
      ...base.stageState,
      ...(saved.stageState && typeof saved.stageState === 'object' ? saved.stageState : {}),
    },
  };
}

export function saveUnitProgress(unitId, patch) {
  const all = readAllRaw();
  const current = getUnitProgress(unitId);
  const next = {
    ...current,
    ...patch,
    stageState: {
      ...current.stageState,
      ...(patch.stageState || {}),
    },
    lastUpdated: new Date().toISOString(),
  };
  all[unitId] = next;
  writeAllRaw(all);
  return next;
}

export function recordMissedChar(unitId, item) {
  const current = getUnitProgress(unitId);
  const exists = current.missedChars.some((entry) => entry.char === item.char);
  const missedChars = exists
    ? current.missedChars.map((entry) => (entry.char === item.char ? { ...entry, ...item } : entry))
    : [...current.missedChars, item];
  return saveUnitProgress(unitId, { missedChars });
}

export function recordMissedWord(unitId, item) {
  const current = getUnitProgress(unitId);
  const exists = current.missedWords.some((entry) => entry.w === item.w);
  const missedWords = exists
    ? current.missedWords.map((entry) => (entry.w === item.w ? { ...entry, ...item } : entry))
    : [...current.missedWords, item];
  return saveUnitProgress(unitId, { missedWords });
}

export function removeMissedWord(unitId, word) {
  const current = getUnitProgress(unitId);
  const missedWords = current.missedWords.filter((entry) => entry.w !== word);
  return saveUnitProgress(unitId, { missedWords });
}

export function recordMasteredWord(unitId, word) {
  const current = getUnitProgress(unitId);
  if (current.masteredWords.includes(word)) return current;
  return saveUnitProgress(unitId, {
    masteredWords: [...current.masteredWords, word],
  });
}

export function recordMissedPoint(unitId, text) {
  const current = getUnitProgress(unitId);
  if (current.missedPoints.includes(text)) return current;
  return saveUnitProgress(unitId, {
    missedPoints: [...current.missedPoints, text],
  });
}

export function resetUnitProgress(unitId) {
  const all = readAllRaw();
  delete all[unitId];
  writeAllRaw(all);
  return defaultUnitState();
}

export function isMuted() {
  try {
    return window.localStorage.getItem(MUTE_KEY) === '1';
  } catch {
    return false;
  }
}

export function setMuted(muted) {
  try {
    window.localStorage.setItem(MUTE_KEY, muted ? '1' : '0');
  } catch {
    // 忽略
  }
}
