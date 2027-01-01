// 本地进度与错题存储（仅保存于当前设备浏览器 localStorage，不上传网络）

const STORAGE_KEY = 'g4_cn_detective_v1';
const MUTE_KEY = 'g4_cn_detective_muted';

function defaultUnitState() {
  return {
    currentStage: 1, // 1..4 或 5（通关）
    completedStages: [],
    badgeEarned: false,
    missedChars: [], // [{ char, word, trap }]
    missedPoints: [], // string[]
    stageState: {
      charIndex: 0,
      charResults: {}, // { [char]: 'passed' | 'missed' }
      s2Index: 0,
      s2Done: [],
      s3Recorded: false,
      s3Checks: {}, // { [id]: 'hit' | 'miss' }
      s3Patched: [], // id[]
      s4Index: 0,
      s4Done: [],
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
    // 无痕模式或存储已满时静默忽略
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
