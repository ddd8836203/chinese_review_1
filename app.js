// ============================================================================
// 一上國語特訓 (國語網頁/app.js)
// 翰林一上 L1~L7 + 統整一二/來閱讀 + 十二校期末真題 SPA 核心引擎
// 整合：G1RubyEngine (右置直排注音＆破音校正)、G1CharGrid (田字格紅字拆解)、
//       G1AccountSync (Lan 帳號保護鎖與雲端同步)、造句 3~4 範句＆自檢 3 關卡
// ============================================================================

const STORAGE_PREFIX = 'g1_chinese_';
const ACTIVE_USER_KEY = 'g1_chinese_active_user';
const BOPOMOFO_KEY = 'g1_chinese_bopomofo_enabled';
const CLOUD_SYNC_URL_KEY = 'g1_chinese_firebase_db_url';
const DEFAULT_FIREBASE_DB_URL = 'https://math-review-6-default-rtdb.asia-southeast1.firebasedatabase.app';

const USER_THEME_MAP = {
  Lucas:    { role: '正式學員', color: '#3a735b', primaryDark: '#2b5845', bg: '#e3f0e9', border: '#c2dcd0', strip: '#5e9c81', themeLabel: '森野恐龍綠' },
  test1:    { role: '測試帳號', color: '#64748b', primaryDark: '#475569', bg: '#eaedf2', border: '#d3dae4', strip: '#94a3b8', themeLabel: '測試淺素灰' },
  test2:    { role: '測試帳號', color: '#64748b', primaryDark: '#475569', bg: '#eaedf2', border: '#d3dae4', strip: '#94a3b8', themeLabel: '測試淺素灰' },
  test3:    { role: '測試帳號', color: '#64748b', primaryDark: '#475569', bg: '#eaedf2', border: '#d3dae4', strip: '#94a3b8', themeLabel: '測試淺素灰' }
};

function getSyncEngine() {
  return window.G1AccountSync || null;
}

function migrateLegacyAccountStorage() {
  try {
    const legacyIds = ['lucas'];
    const keys = ['errorBook', 'errorCounts', 'correctCounts', 'masteredIds', 'uncertainIds', 'full_history', 'unitProgress', 'recent_answer_logs', 'syncMeta'];
    legacyIds.forEach(oldId => {
      keys.forEach(k => {
        const newKey = `${STORAGE_PREFIX}u_Lucas_${k}`;
        const oldKey = `${STORAGE_PREFIX}u_${oldId}_${k}`;
        if (localStorage.getItem(newKey) === null && localStorage.getItem(oldKey) !== null) {
          localStorage.setItem(newKey, localStorage.getItem(oldKey));
        }
      });
    });
    const activeSaved = localStorage.getItem(ACTIVE_USER_KEY);
    if (activeSaved && legacyIds.includes(activeSaved.toLowerCase())) {
      localStorage.setItem(ACTIVE_USER_KEY, 'Lucas');
    }
  } catch (e) {}
}

migrateLegacyAccountStorage();

const USERS = (() => {
  const sync = getSyncEngine();
  const base = (sync && Array.isArray(sync.ACCOUNTS)) ? sync.ACCOUNTS : [
    { id: 'Lucas',    name: 'Lucas',    icon: '🦕', isTest: false, protected: true },
    { id: 'test1',    name: 'Test 1',   icon: '🧪', isTest: true,  protected: false },
    { id: 'test2',    name: 'Test 2',   icon: '🔬', isTest: true,  protected: false },
    { id: 'test3',    name: 'Test 3',   icon: '🤖', isTest: true,  protected: false }
  ];
  return base.map(acc => {
    const syncTheme = (sync && typeof sync.getAccountTheme === 'function') ? sync.getAccountTheme(acc.id) : acc.theme;
    const fallback = USER_THEME_MAP[acc.id] || { role: acc.isTest ? '測試帳號' : '正式學員', color: '#4f46e5', primaryDark: '#3730a3', bg: '#eef2ff', border: '#c7d2fe', strip: '#4f46e5', themeLabel: '' };
    if (syncTheme) {
      return {
        ...acc,
        role: acc.isTest ? '測試帳號' : '正式學員',
        color: syncTheme.primary,
        primaryDark: syncTheme.primaryDark,
        bg: syncTheme.soft,
        border: syncTheme.border,
        strip: syncTheme.topbarStrip,
        themeLabel: syncTheme.label,
        theme: syncTheme
      };
    }
    return { ...acc, ...fallback };
  });
})();

const ALL_BATCH_TYPES = ['寫國字', '寫注音', '造句短語', '課本精選', '段考真題'];

const PRINT_BATCH_DEFS = [
  { id: 'ALL', label: '全部題型' },
  { id: '寫國字', label: '✍️ 寫國字', match: q => (q.batch || getEffectiveBatch(q)) === '寫國字' },
  { id: '寫注音', label: '🔤 寫注音', match: q => (q.batch || getEffectiveBatch(q)) === '寫注音' },
  { id: '造句短語', label: '📝 造句短語', match: q => (q.batch || getEffectiveBatch(q)) === '造句短語' },
  { id: '課本精選', label: '📘 課本精選', match: q => (q.batch || getEffectiveBatch(q)) === '課本精選' },
  { id: '段考真題', label: '🏫 段考真題', match: q => (q.batch || getEffectiveBatch(q)) === '段考真題' }
];

const PRINT_BAND_DEFS = [
  { id: 'ALL', label: '全部難度' },
  { id: 'easy', label: '🟢 基礎 ★1-2', match: q => (q.difficulty || 2) <= 2 },
  { id: 'mid',  label: '🟡 中等 ★3',   match: q => (q.difficulty || 2) === 3 },
  { id: 'hard', label: '🔴 進階 ★4-5', match: q => (q.difficulty || 2) >= 4 }
];

const UNKNOWN_DEVICE_DEFAULT_USER_ID = 'test1';

function hasExistingLegacyLucasData() {
  try {
    const legacyKeys = ['errorCounts', 'correctCounts', 'masteredIds', 'errorBook', 'full_history'];
    return legacyKeys.some(k => {
      const raw = localStorage.getItem(`${STORAGE_PREFIX}u_Lucas_${k}`);
      if (!raw) return false;
      const trimmed = raw.trim();
      return trimmed.length > 2 && trimmed !== '{}' && trimmed !== '[]';
    });
  } catch (e) {
    return false;
  }
}

function getInitialUserId() {
  const saved = localStorage.getItem(ACTIVE_USER_KEY);
  const sync = getSyncEngine();
  const norm = (sync && typeof sync.normalizeUserId === 'function' && saved) ? sync.normalizeUserId(saved) : saved;
  if (norm && USERS.some(u => u.id === norm)) return norm;

  if (hasExistingLegacyLucasData()) {
    try { localStorage.setItem(ACTIVE_USER_KEY, 'Lucas'); } catch (e) {}
    return 'Lucas';
  }
  return UNKNOWN_DEVICE_DEFAULT_USER_ID;
}

function hasSavedUserOnDevice() {
  try {
    const saved = localStorage.getItem(ACTIVE_USER_KEY);
    const sync = getSyncEngine();
    const norm = (sync && typeof sync.normalizeUserId === 'function' && saved) ? sync.normalizeUserId(saved) : saved;
    if (norm && USERS.some(u => u.id === norm)) return true;

    if (hasExistingLegacyLucasData()) {
      localStorage.setItem(ACTIVE_USER_KEY, 'Lucas');
      return true;
    }
  } catch (e) {}
  return false;
}

function buildUserShareUrl(uid) {
  return `${window.location.origin}${window.location.pathname}?user=${encodeURIComponent(uid)}`;
}

async function copyTextWithFallback(text) {
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch (e) {}
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.top = '-9999px';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return !!ok;
  } catch (e) {
    return false;
  }
}

function getInitialBopomofoEnabled() {
  const raw = localStorage.getItem(BOPOMOFO_KEY);
  if (raw === null) return true;
  return raw !== '0' && raw !== 'false';
}

const state = {
  currentUser: getInitialUserId(),
  bopomofoEnabled: getInitialBopomofoEnabled(),
  view: 'dashboard', // 'dashboard' | 'quiz' | 'result' | 'error_book' | 'print' | 'export'
  selectedBatches: [...ALL_BATCH_TYPES],
  examSchools: { EXAM_FINAL: 'ALL' },

  // Quiz session
  quizTitle: '',
  quizMode: 'unit', // 'unit' | 'topic' | 'topic_errors' | 'unit_errors' | 'filtered_errors' | 'error_book' | 'qr_sheet'
  currentUnitId: null,
  currentTopicId: null,
  quizQuestions: [],
  quizIndex: 0,
  resumeTargetIdx: null,
  answers: {},          // qId -> { result, selectedOptionText, chosenOpt, revealed, wrongBlanks, checkedSteps, pendingOptIdx }
  groupRevealed: {},    // passageId -> boolean
  optionOrders: {},     // qId -> options array
  imgModeQuestions: {}, // qId -> boolean
  questionStartTimes: {},
  sessionHistory: [],
  lastFinishedSession: null,

  // Error book filter
  errorFilterUnit: null,
  errorFilterTopic: null,

  // Print setup config
  printConfig: {
    unitIds: ['L1'],
    topicId: null,
    batch: 'ALL',
    band: 'ALL',
    count: 10,
    printMode: 'student', // 'student' | 'parent' | 'raw_exam'
    rawSchool: '',        // '' = custom draw, else school name from EXAM_RAW_PAPERS
    rawDocType: 'question', // 'question' | 'answer'
    includeStrokeSheet: true
  },
  printSelectionIds: null,

  // Cloud sync
  cloudDbUrl: localStorage.getItem(CLOUD_SYNC_URL_KEY) || DEFAULT_FIREBASE_DB_URL
};

// ============================================================================
// 1. 本地儲存與 Firebase 雲端同步（委託 lib/g1_account_sync.js 防洗白守衛）
// ============================================================================
function getUserKey(key, userId = state.currentUser) {
  return `${STORAGE_PREFIX}u_${userId}_${key}`;
}

function getCurrentUserObj() {
  return USERS.find(u => u.id === state.currentUser) || USERS[0];
}

function getErrorBook(uid = state.currentUser) {
  try { return JSON.parse(localStorage.getItem(getUserKey('errorBook', uid)) || '[]'); }
  catch { return []; }
}
function saveErrorBook(list, uid = state.currentUser) {
  localStorage.setItem(getUserKey('errorBook', uid), JSON.stringify([...new Set(list)]));
  if (uid === state.currentUser) updateNavBadge();
}

function getErrorCounts(uid = state.currentUser) {
  try { return JSON.parse(localStorage.getItem(getUserKey('errorCounts', uid)) || '{}'); }
  catch { return {}; }
}
function saveErrorCounts(map, uid = state.currentUser) {
  localStorage.setItem(getUserKey('errorCounts', uid), JSON.stringify(map));
}

function getCorrectCounts(uid = state.currentUser) {
  try { return JSON.parse(localStorage.getItem(getUserKey('correctCounts', uid)) || '{}'); }
  catch { return {}; }
}
function saveCorrectCounts(map, uid = state.currentUser) {
  localStorage.setItem(getUserKey('correctCounts', uid), JSON.stringify(map));
}

function getMasteredIds(uid = state.currentUser) {
  try { return JSON.parse(localStorage.getItem(getUserKey('masteredIds', uid)) || '[]'); }
  catch { return []; }
}
function saveMasteredIds(list, uid = state.currentUser) {
  localStorage.setItem(getUserKey('masteredIds', uid), JSON.stringify([...new Set(list)]));
}

function getSlowIds(uid = state.currentUser) {
  try { return JSON.parse(localStorage.getItem(getUserKey('uncertainIds', uid)) || '[]'); }
  catch { return []; }
}
function saveSlowIds(list, uid = state.currentUser) {
  localStorage.setItem(getUserKey('uncertainIds', uid), JSON.stringify([...new Set(list)]));
}

function getFullHistory(uid = state.currentUser) {
  try { return JSON.parse(localStorage.getItem(getUserKey('full_history', uid)) || '[]'); }
  catch { return []; }
}
function saveFullHistory(list, uid = state.currentUser) {
  localStorage.setItem(getUserKey('full_history', uid), JSON.stringify(list));
}

function getUnitProgressMap(uid = state.currentUser) {
  try { return JSON.parse(localStorage.getItem(getUserKey('unitProgress', uid)) || '{}'); }
  catch { return {}; }
}
function saveUnitProgress(unitId, index) {
  if (!unitId) return;
  const map = getUnitProgressMap();
  map[unitId] = { index, updatedAt: Date.now() };
  localStorage.setItem(getUserKey('unitProgress'), JSON.stringify(map));
}

function getMetaTimestamps(uid = state.currentUser) {
  try { return JSON.parse(localStorage.getItem(getUserKey('syncMeta', uid)) || '{}'); }
  catch { return {}; }
}
function saveMetaTimestamps(meta, uid = state.currentUser) {
  localStorage.setItem(getUserKey('syncMeta', uid), JSON.stringify(meta || {}));
}
function touchUserUpdatedAt(uid = state.currentUser) {
  const meta = getMetaTimestamps(uid);
  meta.updatedAt = Date.now();
  saveMetaTimestamps(meta, uid);
}

function packUserData(uid = state.currentUser) {
  const meta = getMetaTimestamps(uid);
  return {
    errorCounts: getErrorCounts(uid),
    correctCounts: getCorrectCounts(uid),
    errorBook: getErrorBook(uid),
    masteredIds: getMasteredIds(uid),
    uncertainIds: getSlowIds(uid),
    unitProgress: getUnitProgressMap(uid),
    full_history: getFullHistory(uid),
    updatedAt: Number(meta.updatedAt) || 0,
    resetAt: Number(meta.resetAt) || 0
  };
}

function applyUserData(uid, data) {
  if (!data || typeof data !== 'object') return;
  saveErrorCounts(data.errorCounts || {}, uid);
  saveCorrectCounts(data.correctCounts || {}, uid);
  saveErrorBook(Array.isArray(data.errorBook) ? data.errorBook : [], uid);
  saveMasteredIds(Array.isArray(data.masteredIds) ? data.masteredIds : [], uid);
  saveSlowIds(Array.isArray(data.uncertainIds) ? data.uncertainIds : [], uid);
  localStorage.setItem(getUserKey('unitProgress', uid), JSON.stringify(data.unitProgress || {}));
  if (Array.isArray(data.full_history)) {
    saveFullHistory(data.full_history.slice(0, 50), uid);
  }
  saveMetaTimestamps({
    updatedAt: Number(data.updatedAt) || Date.now(),
    resetAt: Number(data.resetAt) || 0
  }, uid);
}

function getCloudClient() {
  const sync = getSyncEngine();
  if (!sync || !state.cloudDbUrl) return null;
  return sync.createCloudClient({
    subject: 'chinese',
    dbUrl: state.cloudDbUrl.replace(/\/+$/, '')
  });
}

function loadUserStatsSummary(uid) {
  const bank = getCleanBank();
  const eb = getErrorBook(uid);
  const ms = getMasteredIds(uid);
  const fh = getFullHistory(uid);
  const mastered = bank.filter(q => ms.includes(q.id) && !eb.includes(q.id)).length;
  const pct = bank.length > 0 ? Math.round((mastered / bank.length) * 100) : 0;
  return { errCount: eb.length, mastered, pct, sessions: fh.length };
}

let cloudTimer = null;
function scheduleCloudPush(uid = state.currentUser) {
  if (!state.cloudDbUrl) return;
  touchUserUpdatedAt(uid);
  if (cloudTimer) clearTimeout(cloudTimer);
  cloudTimer = setTimeout(() => pushToCloud(uid), 800);
}

async function pushToCloud(uid = state.currentUser, options = {}) {
  const client = getCloudClient();
  if (!client) return { ok: false };
  const localData = packUserData(uid);
  const res = await client.pushUser(uid, localData, options);
  if (res && res.ok && res.merged) {
    const merged = {
      ...res.merged,
      full_history: localData.full_history
    };
    applyUserData(uid, merged);
  }
  return res;
}

async function syncFromCloud(uid = state.currentUser, notify = false) {
  const sync = getSyncEngine();
  const client = getCloudClient();
  if (!sync || !client) return;
  try {
    let remote = await client.fetchRemoteUser(uid);
    let migratedFromLegacy = false;
    if (uid === 'Lan' && (!remote || sync.isLocalStateEffectivelyEmpty(remote))) {
      const legacyRemote = await client.fetchRemoteUser('hugo_bro');
      if (legacyRemote && typeof legacyRemote === 'object' && !sync.isLocalStateEffectivelyEmpty(legacyRemote)) {
        remote = legacyRemote;
        migratedFromLegacy = true;
      }
    }
    const local = packUserData(uid);
    if (remote && typeof remote === 'object') {
      const merged = sync.mergeUserStats(local, remote);
      const localHist = Array.isArray(local.full_history) ? local.full_history : [];
      const remoteHist = Array.isArray(remote.full_history) ? remote.full_history : [];
      const useRemoteHist = (Number(remote.resetAt) || 0) > (Number(local.resetAt) || 0) ||
        remoteHist.length > localHist.length;
      merged.full_history = useRemoteHist ? remoteHist : localHist;
      applyUserData(uid, merged);
      if (migratedFromLegacy) {
        await pushToCloud(uid, { allowEmptyPush: false });
      }
      updateNavBadge();
      if (state.view === 'dashboard') renderDashboardView();
      if (state.view === 'quiz') renderQuizQuestion();
      if (notify) showToast('✅ 已從雲端同步最新累積學習紀錄！');
    } else if (!sync.isLocalStateEffectivelyEmpty(local)) {
      await pushToCloud(uid, { allowEmptyPush: false });
      if (notify) showToast('☁️ 已將本機進度備份至雲端！');
    } else if (notify) {
      showToast('☁️ 目前雲端尚無紀錄，開始練習後將自動同步！');
    }
  } catch (e) {
    if (notify) showToast('⚠️ 雲端連線失敗，目前使用本機儲存');
  }
}

// ============================================================================
// 2. 自給自足日誌 (buildSlimLogEntry) 與帳號保護切換
// ============================================================================
function buildSlimLogEntry(q, resultState, chosenOpt, userText, durationSec) {
  let optsStr = '';
  if (q.type === 'mcq' && Array.isArray(q.options)) {
    optsStr = q.options.map(o => {
      const lbl = o.label ? `[${o.label}] ` : '';
      const star = o.isCorrect ? '*' : '';
      return `${lbl}${o.text}${star}`;
    }).join(' | ');
  } else if (q.type === 'sentence') {
    const sc = q.sentenceCoach || {};
    const firstSample = (Array.isArray(sc.samples) && sc.samples[0]) ? sc.samples[0].text : '';
    optsStr = `句型: ${sc.pattern || ''} ｜ 範句: ${firstSample}`;
  } else {
    optsStr = `手寫正解: ${q.correctAnswer || ''}`;
  }

  let studentAns = '';
  if (chosenOpt) {
    studentAns = (chosenOpt.label ? `[${chosenOpt.label}] ` : '') + (chosenOpt.text || '');
  } else {
    studentAns = userText || (resultState === 'ok' ? '全對熟練' : resultState === 'slow' ? '寫對想很久' : '要重練');
  }

  const nowMs = Date.now();
  const nowStr = (window.AIExportCore && window.AIExportCore.formatTaipeiTime)
    ? window.AIExportCore.formatTaipeiTime(nowMs)
    : new Date(nowMs).toLocaleString('zh-TW', { timeZone: 'Asia/Taipei', hour12: false });

  const extra = {
    code: q.code || '',
    dom: q.domain || '',
    tags: Array.isArray(q.tags) ? q.tags : [],
    tgts: Array.isArray(q.targets) ? q.targets : []
  };

  if (window.AIExportCore && typeof window.AIExportCore.createSlimLogEntry === 'function') {
    return window.AIExportCore.createSlimLogEntry({
      ts: nowMs,
      t: nowStr,
      subj: 'g1_chinese',
      id: q.id,
      unit: q.lessonId || '',
      cat: q.category || q.batch || '',
      sch: q.school || '課本特訓',
      q: formatPlainStem(q.question),
      opts: optsStr,
      correct: getQuestionRefAnswer(q),
      ans: studentAns,
      res: resultState,
      sec: durationSec || 1,
      trap: q.trap || (q.detail4D && q.detail4D.trapCode) || '',
      concept: (q.detail4D && q.detail4D.examPurpose) || '',
      extra
    });
  }

  return {
    v: 2,
    ts: nowMs,
    t: nowStr,
    subj: 'g1_chinese',
    id: q.id,
    unit: q.lessonId || '',
    code: extra.code,
    dom: extra.dom,
    tags: extra.tags,
    tgts: extra.tgts,
    sch: q.school || '課本特訓',
    cat: q.category || q.batch || '',
    q: formatPlainStem(q.question),
    opts: optsStr,
    correct: getQuestionRefAnswer(q),
    ans: studentAns,
    res: resultState, // 'ok' | 'slow' | 'bad'
    sec: durationSec || 1,
    trap: q.trap || '',
    concept: (q.detail4D && q.detail4D.examPurpose) || ''
  };
}

async function pushSlimLogToCloud(q, resultState, chosenOpt, userText, durationSec) {
  const entry = buildSlimLogEntry(q, resultState, chosenOpt, userText, durationSec);

  try {
    const raw = localStorage.getItem(getUserKey('recent_answer_logs')) || '[]';
    const arr = JSON.parse(raw);
    arr.unshift(entry);
    if (arr.length > 200) arr.length = 200;
    localStorage.setItem(getUserKey('recent_answer_logs'), JSON.stringify(arr));
  } catch (e) {}

  const client = getCloudClient();
  if (!client) return;
  const uid = state.currentUser;
  const logKey = `${Date.now()}_${q.id}`;
  client.pushAnswerLog(uid, logKey, entry).catch(() => {});
}

function switchUser(uid) {
  if (!USERS.some(u => u.id === uid)) return;
  state.currentUser = uid;
  localStorage.setItem(ACTIVE_USER_KEY, uid);
  updateNavUserUI();
  updateNavBadge();
  syncFromCloud(uid, false);
  state.view = 'dashboard';
  renderDashboardView();
  showToast(`已切換為：${getCurrentUserObj().icon} ${getCurrentUserObj().name}`);
}

function resetTestUser(uid) {
  const sync = getSyncEngine();
  const uObj = USERS.find(x => x.id === uid);
  if (!uObj || (sync ? !sync.canResetUser(uid) : !uObj.isTest)) {
    showToast(`🔒 正式學員 ${uObj ? uObj.name : 'Ian'} 資料受保護，禁止清空！`);
    return;
  }

  let emptyData = null;
  if (sync) {
    try {
      emptyData = sync.resetUser(uid);
    } catch (err) {
      showToast('🔒 ' + err.message);
      return;
    }
  } else {
    emptyData = {
      errorCounts: {}, correctCounts: {}, errorBook: [],
      masteredIds: [], uncertainIds: [], unitProgress: {},
      updatedAt: Date.now(), resetAt: Date.now()
    };
  }

  ['errorBook', 'errorCounts', 'correctCounts', 'masteredIds', 'uncertainIds', 'full_history', 'unitProgress', 'recent_answer_logs', 'syncMeta'].forEach(k => {
    localStorage.removeItem(getUserKey(k, uid));
  });
  applyUserData(uid, { ...emptyData, full_history: [] });

  if (state.cloudDbUrl && sync) {
    const base = state.cloudDbUrl.replace(/\/+$/, '');
    const paths = sync.getFirebasePaths('chinese', uid);
    fetch(`${base}${paths.userPath}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(emptyData)
    }).catch(() => {});
    fetch(`${base}${paths.logPath}.json`, { method: 'DELETE' }).catch(() => {});
  }
  updateNavBadge();
  if (state.view === 'dashboard') renderDashboardView();
  showToast(`🧹 已清空測試帳號【${uObj.name}】的所有紀錄`);
}

// ============================================================================
// 3. 注音渲染引擎 (G1RubyEngine) 與防洩題遮罩
// ============================================================================
function applyBopomofoState() {
  document.body.classList.toggle('bopomofo-off', !state.bopomofoEnabled);
  const btn = document.getElementById('nav-bopomofo-toggle');
  if (btn) {
    btn.classList.toggle('is-on', state.bopomofoEnabled);
    btn.setAttribute('aria-pressed', state.bopomofoEnabled ? 'true' : 'false');
    btn.innerHTML = `🔤 <span class="nav-label">全句注音：${state.bopomofoEnabled ? '開' : '關'}</span><span class="nav-short-state" aria-hidden="true">${state.bopomofoEnabled ? '開' : '關'}</span>`;
  }
}

function toggleBopomofoMode() {
  state.bopomofoEnabled = !state.bopomofoEnabled;
  localStorage.setItem(BOPOMOFO_KEY, state.bopomofoEnabled ? '1' : '0');
  applyBopomofoState();
  showToast(state.bopomofoEnabled ? '🔤 已開啟全句注音輔助' : '📖 已切換為「僅考點注音」進階閱讀');
}

function escapeHtml(str) {
  return String(str == null ? '' : str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function extractQuotedTargets(text) {
  const targets = [];
  const regex = /[「『]([^」』]{1,8})[」』]/g;
  let m;
  while ((m = regex.exec(String(text || ''))) !== null) {
    if (m[1]) targets.push(m[1]);
  }
  return targets;
}

function isPhoneticQuestion(q) {
  if (!q) return false;
  if (q.domain === 'PHO') return true;
  const cat = String(q.category || '');
  return /多音|字音|破音|讀音|聲調|寫注音/.test(cat);
}

function buildMaskTargets(q, isRevealed) {
  const base = Array.isArray(q && q.maskTargets) ? [...q.maskTargets] : [];
  if (q && (isPhoneticQuestion(q) || (!isRevealed && (q.domain === 'CHR' || q.domain === 'ERR')))) {
    extractQuotedTargets(q.question).forEach(t => {
      if (!base.includes(t)) base.push(t);
    });
  }
  return base;
}

function annotateRuby(text, options = {}) {
  const src = String(text == null ? '' : text);
  if (!src) return '';
  const eng = window.G1RubyEngine;
  if (!eng || typeof eng.annotateText !== 'function') {
    return escapeHtml(src).replace(/\n/g, '<br>');
  }
  return eng.annotateText(src, options).replace(/\n/g, '<br>');
}

function renderAnnotatedSample(text, coach) {
  const raw = String(text || '');
  if (!raw) return '';
  const keywords = [];
  if (coach) {
    if (Array.isArray(coach.highlightWords)) {
      coach.highlightWords.forEach(w => { if (w) keywords.push(String(w)); });
    }
    if (Array.isArray(coach.patternTokens)) {
      coach.patternTokens.forEach(tok => {
        const t = String(tok || '').trim();
        if (t && !/^(誰|什麼|哪裡|時候|動作|形容|名詞|動詞|地方|理由|結果|原因|事物|誰或什麼|人或物|事情|[A-Z0-9○□]+)$/.test(t) && t.length <= 6) {
          keywords.push(t);
        }
      });
    }
    if (coach.pattern) {
      const SKIP_PARTICLES = new Set(['的', '了', '嗎', '呢', '啊', '吧']);
      String(coach.pattern)
        .split(/[…．.、()（）\[\]／/＋+\s○□＿_]+/)
        .map(s => s.trim())
        .filter(s => s.length >= 1 && s.length <= 4 && !/^[A-Za-z0-9]+$/.test(s) && !SKIP_PARTICLES.has(s))
        .forEach(w => keywords.push(w));
    }
  }
  const uniqKeywords = [...new Set(keywords)].sort((a, b) => b.length - a.length);
  if (uniqKeywords.length === 0) {
    return annotateRuby(raw);
  }
  const escapedKws = uniqKeywords.map(k => k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const splitRe = new RegExp(`(${escapedKws.join('|')})`, 'g');
  return raw.split(splitRe).map(seg => {
    if (!seg) return '';
    if (uniqKeywords.includes(seg)) {
      return `<span class="pattern-hl">${annotateRuby(seg)}</span>`;
    }
    return annotateRuby(seg);
  }).join('');
}

function renderBopomofoInline(zyText) {
  const eng = window.G1RubyEngine;
  const raw = String(zyText || '').trim();
  if (!raw) return '';
  if (!eng || typeof eng.renderToneParts !== 'function') return escapeHtml(raw);
  return raw.split(/\s+/).map(syllable => {
    if (/^[ㄅ-ㄦˊˇˋ˙]+$/.test(syllable)) {
      return `<span class="zy-rt zy-rt-rich" style="height:auto;font-size:0.86em;">${eng.renderToneParts(syllable)}</span>`;
    }
    return escapeHtml(syllable);
  }).join(' ');
}

// ============================================================================
// 4. 介面共用輔助 (Toast、Topbar、Lightbox、帳號設定彈窗、QR Code)
// ============================================================================
let toastTimer = null;
function showToast(msg) {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = msg;
  el.classList.add('show');
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2600);
}

function updateNavBadge() {
  const badge = document.getElementById('nav-error-count');
  if (!badge) return;
  const cnt = getErrorBook().length;
  badge.textContent = cnt;
  if (cnt === 0) badge.classList.add('zero');
  else badge.classList.remove('zero');
}

function updateNavUserUI() {
  const curUser = getCurrentUserObj();
  const sync = getSyncEngine();
  if (sync && typeof sync.applyAccountTheme === 'function') {
    sync.applyAccountTheme(curUser.id, document);
  }
  const btn = document.getElementById('nav-user');
  const iconEl = document.getElementById('nav-user-icon');
  const nameEl = document.getElementById('nav-user-name');
  if (iconEl) iconEl.textContent = curUser.icon;
  if (nameEl) nameEl.textContent = curUser.name;
  if (btn) {
    btn.style.borderColor = curUser.color;
    btn.style.background = curUser.bg;
    btn.style.color = curUser.primaryDark || curUser.color;
  }
}

function getCleanBank() {
  return (typeof QUESTION_BANK !== 'undefined' ? QUESTION_BANK : []).filter(Boolean);
}

function isExamUnitId(unitId) {
  if (!unitId) return false;
  const u = typeof LESSONS !== 'undefined' ? LESSONS.find(x => x.id === unitId) : null;
  return !!(u && u.isExam) || String(unitId).startsWith('EXAM_');
}

function belongsToUnit(q, unitId) {
  if (!q || !unitId) return false;
  if (q.lessonId === unitId) return true;
  return Array.isArray(q.lessonRefs) && q.lessonRefs.includes(unitId);
}

function getSelectedSchool(unitId) {
  if (!unitId) return 'ALL';
  return (state.examSchools && state.examSchools[unitId]) || 'ALL';
}

function setSelectedSchool(unitId, schoolVal) {
  if (!unitId) return;
  if (!state.examSchools) state.examSchools = {};
  state.examSchools[unitId] = schoolVal || 'ALL';
}

function getExamSchoolsList(unitId = 'EXAM_FINAL') {
  const bank = getCleanBank().filter(q => q.lessonId === unitId);
  const map = {};
  bank.forEach(q => {
    if (q.school) map[q.school] = (map[q.school] || 0) + 1;
  });
  const schoolCount = Object.keys(map).length;
  const list = [{ id: 'ALL', shortName: `🏫 全部 ${schoolCount} 校合輯`, count: bank.length }];
  Object.keys(map).forEach(s => {
    list.push({ id: s, shortName: `🏫 ${s}`, count: map[s] });
  });
  return list;
}

function stripStemNumber(text) {
  if (typeof window !== 'undefined' && window.PrintQRCore && typeof window.PrintQRCore.stripLeadingQuestionNumber === 'function') {
    return window.PrintQRCore.stripLeadingQuestionNumber(text);
  }
  return String(text == null ? '' : text).replace(/^\s*\d+[.．]\s+/, '');
}

function formatPlainStem(questionText) {
  return stripStemNumber(questionText).replace(/\[\[(國字|注音):(.*?):(.*?)\]\]/g, '【$2 ➔ ？】');
}

function getQuestionRefAnswer(q) {
  if (!q) return '';
  if (q.type === 'handwriting') return q.correctAnswer || '';
  if (q.type === 'sentence') {
    const sc = q.sentenceCoach || {};
    const first = Array.isArray(sc.samples) && sc.samples[0] ? sc.samples[0].text : '';
    return first || sc.pattern || q.correctAnswer || '';
  }
  return (Array.isArray(q.options) ? q.options.find(o => o.isCorrect)?.text : '') || '';
}

const TRAP_CODE_LABELS = {
  CHN_RADICAL_CONFUSE: '部首形旁混淆',
  CHN_HOMOPHONE_TRAP: '同音錯別字',
  CHN_POLYPHONE_MIX: '多音字讀音混淆',
  CHN_SHAPE_SIMILAR: '形近字看錯',
  CHN_STROKE_COUNT: '筆畫數算錯',
  CHN_PUNC_MISUSE: '頓號與標點誤用',
  CHN_PUNC_MISREAD: '標點符號誤判',
  CHN_POS_SWAP: '詞性動詞名詞錯配',
  CHN_MEASURE_WRONG: '量詞搭配不當',
  CHN_PATTERN_MISUSE: '句型關係誤判',
  CHN_TEXT_DETAIL_MISS: '課文細節漏看',
  CHN_SEMANTIC_DRIFT: '詞義語境滑動',
  CHN_TONE_MISUSE: '聲調誤判',
  CHN_CONTEXT_OVERINFER: '文意推論偏離',
  CHN_IDIOM_LITERAL: '成語望文生義',
  CHN_RHETORIC_SWAP: '譬喻排比修辭錯配',
  CHN_STRUCTURE_BLIND: '段落重點誤讀'
};

function renderLevelBadge(q) {
  if (!q || !q.level) return '';
  const lv = Number(q.level);
  if (lv <= 3) return `<span class="tag level-badge basic">🟢 基礎 L${lv}</span>`;
  if (lv <= 6) return `<span class="tag level-badge turn">🟡 轉彎 L${lv}</span>`;
  return `<span class="tag level-badge deep">🔴 挑戰 L${lv}</span>`;
}

// ============================================================================
// 5. 二上親和版 4D 詳解、6 種視覺積木與家長陪讀小抄 (.parent-crib-sheet)
// ============================================================================
function renderVisualBlockHtml(visual) {
  if (!visual || !visual.kind) return '';
  const titleHtml = visual.title ? `<div class="vis-title">${annotateRuby(visual.title)}</div>` : '';

  // 1. 田字格部首筆畫卡片 (radical_char_box)
  if (visual.kind === 'radical_char_box') {
    const items = Array.isArray(visual.items) ? visual.items : (visual.char ? [visual] : []);
    if (window.G1CharGrid && items.length > 0) {
      return `<div class="vis-block">${titleHtml}${window.G1CharGrid.renderCharCardList(items)}</div>`;
    }
  }

  // 2. 多音字交通燈對照 (polyphone_traffic)
  if (visual.kind === 'polyphone_traffic' && Array.isArray(visual.items)) {
    const rows = visual.items.map(it => {
      const st = it.status === 'ok' ? 'ok' : it.status === 'bad' ? 'bad' : 'warn';
      const dot = st === 'ok' ? '🟢' : st === 'bad' ? '🔴' : '🟡';
      const zy = it.bopomofo || it.reading || '';
      const wordLabel = it.word || it.label || '';
      const ex = it.example || it.meaning || it.note || '';
      return `
        <div class="traffic-row ${st}">
          <span class="traffic-lbl">${dot} ${escapeHtml(wordLabel)}</span>
          ${zy ? `<span class="poly-zy-pill">${escapeHtml(zy)}</span>` : ''}
          ${ex ? `<span class="traffic-ex">${annotateRuby(ex)}</span>` : ''}
        </div>
      `;
    }).join('');
    return `<div class="vis-block">${titleHtml}<div class="poly-traffic-list">${rows}</div></div>`;
  }

  // 3. 句型公式藍圖 (sentence_blueprint)
  if (visual.kind === 'sentence_blueprint') {
    const tokens = Array.isArray(visual.tokens) ? visual.tokens
      : Array.isArray(visual.parts) ? visual.parts
      : Array.isArray(visual.nodes) ? visual.nodes.map(n => n.text || n.label || '')
      : [];
    const tokensHtml = tokens.map((tok, i) => {
      const isObj = tok && typeof tok === 'object';
      const txt = isObj ? (tok.text || tok.label || '') : String(tok || '');
      const isSlot = isObj ? !!tok.isSlot : /^(誰|什麼|哪裡|動作|名詞|動詞|形容|原因|結果|地方|時間|○|□)/.test(txt);
      return `${i > 0 ? '<span class="flow-arrow" aria-hidden="true">＋</span>' : ''}<span class="pattern-token ${isSlot ? 'slot' : ''}">${escapeHtml(txt)}</span>`;
    }).join('');
    const exHtml = visual.example
      ? `<div class="blueprint-example">✨ <b>例句：</b>${annotateRuby(visual.example)}</div>`
      : '';
    return `<div class="vis-block">${titleHtml}<div class="blueprint-box"><div class="blueprint-tokens">${tokensHtml}</div>${exHtml}</div></div>`;
  }

  // 4. 形近字對照矩陣 (radical_matrix)
  if (visual.kind === 'radical_matrix' && Array.isArray(visual.items)) {
    const cards = visual.items.map(it => `
      <div class="radical-card ${it.highlight ? 'is-target' : ''}">
        <div class="rad-char font-kai">${escapeHtml(it.char || '')}</div>
        ${it.bopomofo ? `<div class="rad-zy">${escapeHtml(it.bopomofo)}</div>` : ''}
        <div class="rad-part">${escapeHtml(it.radical || '')}</div>
        <div class="rad-mean">${annotateRuby(it.meaning || '')}</div>
      </div>
    `).join('');
    return `<div class="vis-block">${titleHtml}<div class="radical-grid">${cards}</div></div>`;
  }

  // 5. 詞語紅綠燈 (idiom_traffic)
  if (visual.kind === 'idiom_traffic' && Array.isArray(visual.items)) {
    const rows = visual.items.map(it => {
      const st = it.status === 'ok' ? 'ok' : it.status === 'bad' ? 'bad' : 'warn';
      const dot = st === 'ok' ? '🟢' : st === 'bad' ? '🔴' : '🟡';
      return `
        <div class="traffic-row ${st}">
          <span class="traffic-lbl">${dot} ${escapeHtml(it.label || '')}</span>
          <span class="traffic-ex">${annotateRuby(it.example || '')}</span>
        </div>
      `;
    }).join('');
    return `<div class="vis-block">${titleHtml}<div class="traffic-list">${rows}</div></div>`;
  }

  // 6. 故事／步驟流程條 (structure_flow)
  if (visual.kind === 'structure_flow' && Array.isArray(visual.nodes)) {
    const nodesHtml = visual.nodes.map((nd, idx) => `
      ${idx > 0 ? '<span class="flow-arrow" aria-hidden="true">➔</span>' : ''}
      <div class="flow-node">
        <span class="flow-lbl">${escapeHtml(nd.label || '')}</span>
        <span class="flow-txt">${annotateRuby(nd.text || '')}</span>
      </div>
    `).join('');
    return `<div class="vis-block">${titleHtml}<div class="flow-strip">${nodesHtml}</div></div>`;
  }

  return '';
}

function renderParentCribSheetHtml(ext, q) {
  if (!ext && !(q && q.parentTips)) return '';
  return `
    <details class="parent-crib-sheet">
      <summary>
        <span>👨‍👩‍👦 家長陪讀小抄（延伸記憶・雙胞胎對照・考題變形提醒）</span>
        <span>展開 ▾</span>
      </summary>
      <div class="parent-crib-body">
        ${ext && Array.isArray(ext.coreRules) && ext.coreRules.length > 0 ? `
          <div class="ext-sec">
            <h5>🔑 核心陪讀重點</h5>
            <ul>${ext.coreRules.map(r => `<li>${escapeHtml(r)}</li>`).join('')}</ul>
          </div>
        ` : ''}
        ${ext && ext.conceptCompare ? `
          <div class="ext-sec">
            <h5>⚖️ 易混雙胞胎對照</h5>
            <p>${escapeHtml(ext.conceptCompare)}</p>
          </div>
        ` : ''}
        ${ext && ext.examVariations ? `
          <div class="ext-sec">
            <h5>🔮 學校期末考變形提醒</h5>
            <p>${escapeHtml(ext.examVariations)}</p>
          </div>
        ` : ''}
        ${q && q.parentTips ? `
          <div class="ext-sec">
            <h5>💬 親子引導問句</h5>
            <p>${escapeHtml(q.parentTips)}</p>
          </div>
        ` : ''}
      </div>
    </details>
  `;
}

function render4DExplanationHtml(q, orderedOptions = []) {
  const d4 = q && q.detail4D;
  if (!d4) return '';
  const ext = q.extensionStudy || null;
  const letters = ['A', 'B', 'C', 'D'];

  const stepsHtml = Array.isArray(d4.steps)
    ? d4.steps.map(s => `<li>${annotateRuby(s)}</li>`).join('')
    : '';
  const visualHtml = renderVisualBlockHtml(d4.visual);

  let d3Html = '';
  if (q.type === 'mcq' && Array.isArray(orderedOptions) && orderedOptions.length > 0) {
    const dMap = d4.distractorAnalysis || {};
    const items = orderedOptions.map((opt, idx) => {
      const badge = opt.label || letters[idx] || (idx + 1);
      if (opt.isCorrect) {
        return `<li class="d3-ok"><b>(${escapeHtml(badge)}) ${annotateRuby(opt.text)}</b>：✅ ${annotateRuby(opt.explanation || '正解！')}</li>`;
      }
      const codeLabel = opt.trapCode ? (TRAP_CODE_LABELS[opt.trapCode] || opt.trapCode) : '';
      const reason = dMap[opt.text] || opt.explanation || '';
      return `
        <li class="d3-bad">
          <b>(${escapeHtml(badge)}) ${annotateRuby(opt.text)}</b>
          ${codeLabel ? `<span class="trap-code-chip">${escapeHtml(codeLabel)}</span>` : ''}
          ：❌ ${annotateRuby(reason)}
        </li>
      `;
    }).join('');
    d3Html = `<ol class="d3-list">${items}</ol>`;
  } else if (Array.isArray(d4.commonTraps) && d4.commonTraps.length > 0) {
    d3Html = `<ul class="d3-list">${d4.commonTraps.map(t => `<li class="d3-bad">⚠️ ${annotateRuby(t)}</li>`).join('')}</ul>`;
  }

  const cribHtml = renderParentCribSheetHtml(ext, q);

  return `
    <div class="exp-4d-grid">
      <div class="exp-row exp-purpose">
        <h4>🎯 這題考什麼？</h4>
        <div>${annotateRuby(d4.examPurpose || '')}</div>
      </div>

      ${(stepsHtml || d4.insight) ? `
        <div class="exp-row exp-steps">
          <h4>📐 跟著這樣想（小步解題）</h4>
          ${stepsHtml ? `<ol class="d2-steps">${stepsHtml}</ol>` : ''}
          ${d4.insight ? `<div class="d2-insight">💡 <b>秒懂小口訣：</b>${annotateRuby(d4.insight)}</div>` : ''}
        </div>
      ` : ''}

      ${visualHtml ? `
        <div class="exp-row exp-visual">
          <h4>🧩 看圖秒懂小積木</h4>
          ${visualHtml}
        </div>
      ` : ''}

      ${d3Html ? `
        <div class="exp-row exp-distractors">
          <h4>🕵️ 小心陷阱在哪裡？</h4>
          ${d3Html}
        </div>
      ` : ''}

      ${cribHtml}
    </div>
  `;
}

function parseHandwritingBlanks(questionText) {
  const regex = /\[\[(國字|注音):(.*?):(.*?)\]\]/g;
  const blanks = [];
  let match;
  let idx = 0;
  while ((match = regex.exec(questionText)) !== null) {
    blanks.push({ index: idx++, mode: match[1], prompt: match[2], answer: match[3] });
  }
  return blanks;
}

function makeQRCode(url) {
  if (typeof qrcode === 'undefined') return '';
  try {
    const qr = qrcode(0, 'L');
    qr.addData(url);
    qr.make();
    return qr.createSvgTag({ cellSize: 2, margin: 1 });
  } catch (e) {
    return '';
  }
}

function openLightbox(imgSrc, title = '考卷原圖檢視') {
  let modal = document.getElementById('lightbox-modal');
  if (!modal) {
    modal = document.createElement('div');
    modal.id = 'lightbox-modal';
    modal.className = 'lightbox-modal';
    document.body.appendChild(modal);
  }
  modal.innerHTML = `
    <div class="lightbox-header">
      <span class="lightbox-title">📷 ${escapeHtml(title)}</span>
      <button type="button" class="lightbox-close-btn" id="lightbox-close" title="關閉">✕</button>
    </div>
    <div class="lightbox-body" id="lightbox-body">
      <img src="${escapeHtml(imgSrc)}" alt="${escapeHtml(title)}">
    </div>
  `;
  modal.style.display = 'flex';
  const closeModal = () => { modal.style.display = 'none'; };
  document.getElementById('lightbox-close').onclick = closeModal;
  modal.onclick = (e) => {
    if (e.target === modal || e.target.id === 'lightbox-body') closeModal();
  };
}

function openUserModal(options = {}) {
  const isFirstVisit = !!(options && options.firstVisit);
  let modal = document.getElementById('user-modal');
  if (!modal) {
    modal = document.createElement('div');
    modal.id = 'user-modal';
    modal.className = 'user-modal-backdrop';
    document.body.appendChild(modal);
  }

  const renderUserCards = (list) => list.map(u => {
    const isCurrent = !isFirstVisit && u.id === state.currentUser;
    const st = loadUserStatsSummary(u.id);
    const uBorder = u.border || u.color;
    const uStrip = u.strip || u.color;
    return `
      <div class="user-profile-card ${isCurrent ? 'active' : ''}" style="--u-color: ${u.color}; --u-bg: ${u.bg}; --u-border: ${uBorder}; --u-strip: ${uStrip};">
        <div class="u-card-left" data-pick-user="${u.id}">
          <span class="u-avatar">${u.icon}</span>
          <div class="u-info">
            <div class="u-name-row">
              <b>${escapeHtml(u.name)}</b>
              <span class="u-role-tag" style="background:#ffffff; color:${u.primaryDark || u.color}; border:1px solid ${uBorder};">${escapeHtml(u.themeLabel || u.role)}</span>
              ${isCurrent ? `<span class="u-cur-badge" style="color:${u.primaryDark || u.color};">✔ 使用中</span>` : ''}
            </div>
            <div class="u-stats-row">
              <span>掌握度 <b>${st.pct}%</b> (${st.mastered}題)</span>
              <span>·</span>
              <span class="${st.errCount > 0 ? 'err-txt' : ''}">錯題 <b>${st.errCount}</b></span>
              <span>·</span>
              <span>練習 <b>${st.sessions}</b> 場</span>
            </div>
          </div>
        </div>
        <div class="u-card-actions">
          ${isFirstVisit ? `
            <button type="button" class="btn btn-sm btn-primary" data-pick-user="${u.id}" style="background:${u.color};border-color:${u.color};color:#fff;box-shadow:none;">選擇</button>
          ` : `
            ${!isCurrent ? `<button type="button" class="btn btn-sm btn-primary" data-pick-user="${u.id}" style="background:${u.color};border-color:${u.color};color:#fff;box-shadow:none;">切換</button>` : ''}
            ${u.isTest ? `
              <button type="button" class="btn btn-sm btn-ghost btn-reset-test" data-reset-user="${u.id}">🧹 清空</button>
            ` : `
              <button type="button" class="btn btn-sm btn-ghost btn-copy-link" data-copy-user-link="${u.id}" title="複製專屬網址傳給家長">🔗 連結</button>
              <span class="u-protect-tag">🔒 保護中</span>
            `}
          `}
        </div>
      </div>
    `;
  }).join('');

  const renderModalContent = () => {
    const formalUsers = USERS.filter(u => !u.isTest);
    const testUsers = USERS.filter(u => u.isTest);

    modal.innerHTML = `
      <div class="user-modal-panel glass" role="dialog" aria-label="${isFirstVisit ? '首次使用請選擇學員' : '切換學習帳號與雲端設定'}">
        <div class="user-modal-head">
          <div>
            <h3>${isFirstVisit ? '👋 歡迎！請先點選你的名字' : '👥 切換使用人員（錯題本與進度獨立隔離）'}</h3>
            <p class="muted" style="font-size: 13px; margin: 4px 0 0;">${isFirstVisit
              ? '點選一次後這台裝置就會自動記住你的帳號，每位學員進度與錯題完全獨立。'
              : '每位正式學員皆有獨立雲端進度與保護鎖；點「🔗 連結」可複製專屬網址給家長。'}</p>
          </div>
          ${isFirstVisit ? '' : '<button type="button" class="btn-close-drawer" id="user-modal-close">✕</button>'}
        </div>

        <div class="user-modal-body">
          <div class="user-group-title">🎓 正式學員（${formalUsers.length} 位・進度保護中）</div>
          <div class="user-cards-list">${renderUserCards(formalUsers)}</div>

          <div class="user-group-title">🧪 測試隔離帳號（可一鍵清空）</div>
          <div class="user-cards-list">${renderUserCards(testUsers)}</div>

          ${isFirstVisit ? '' : `
            <div class="cloud-sync-box">
              <div class="cloud-sync-head">
                <span>☁️ 跨裝置雲端同步（Firebase Realtime DB）</span>
                <span class="cloud-badge ${state.cloudDbUrl ? 'on' : ''}">${state.cloudDbUrl ? '🟢 已掛載 /g1_chinese_users' : '⚪ 本機獨立儲存'}</span>
              </div>
              <div class="cloud-input-row">
                <input type="url" id="input-cloud-url" placeholder="貼上 https://你的專案.firebasedatabase.app" value="${escapeHtml(state.cloudDbUrl || '')}">
                <button type="button" class="btn btn-primary btn-sm" id="btn-save-cloud">儲存並同步</button>
              </div>
              <div class="cloud-sync-hint">
                與二年級、六年級完全隔離，一上國語進度獨立儲存在 <code>/g1_chinese_users/${escapeHtml(state.currentUser)}.json</code>。
              </div>
            </div>
          `}
        </div>
      </div>
    `;

    const closeBtn = document.getElementById('user-modal-close');
    if (closeBtn) closeBtn.onclick = () => { modal.style.display = 'none'; };

    modal.querySelectorAll('[data-pick-user]').forEach(el => {
      el.onclick = () => {
        switchUser(el.getAttribute('data-pick-user'));
        modal.style.display = 'none';
      };
    });

    modal.querySelectorAll('[data-copy-user-link]').forEach(btn => {
      btn.onclick = async (e) => {
        e.stopPropagation();
        const uid = btn.getAttribute('data-copy-user-link');
        const uObj = USERS.find(x => x.id === uid);
        const shareUrl = buildUserShareUrl(uid);
        const ok = await copyTextWithFallback(shareUrl);
        if (ok) {
          showToast(`🔗 已複製 ${uObj ? uObj.name : uid} 的專屬連結！`);
        } else {
          window.prompt(`複製 ${uObj ? uObj.name : uid} 的專屬連結：`, shareUrl);
        }
      };
    });

    modal.querySelectorAll('[data-reset-user]').forEach(btn => {
      btn.onclick = (e) => {
        e.stopPropagation();
        const uid = btn.getAttribute('data-reset-user');
        const uObj = USERS.find(x => x.id === uid);
        if (uObj && confirm(`確定要清空測試帳號【${uObj.name}】的所有錯題本與練習進度嗎？`)) {
          resetTestUser(uid);
          renderModalContent();
        }
      };
    });

    const saveCloudBtn = document.getElementById('btn-save-cloud');
    if (saveCloudBtn) {
      saveCloudBtn.onclick = async () => {
        const val = (document.getElementById('input-cloud-url')?.value || '').trim();
        state.cloudDbUrl = val;
        localStorage.setItem(CLOUD_SYNC_URL_KEY, val);
        if (val) {
          saveCloudBtn.disabled = true;
          saveCloudBtn.textContent = '同步中...';
          await syncFromCloud(state.currentUser, true);
        }
        renderModalContent();
      };
    }
  };

  modal.onclick = (e) => {
    if (!isFirstVisit && e.target === modal) modal.style.display = 'none';
  };
  renderModalContent();
  modal.style.display = 'flex';
}

// ============================================================================
// 6. 首頁 (Dashboard View) — 雙置頂專項卡 + L7~L12 / 統整二 / 十校期末考
// ============================================================================
function getEffectiveBatch(q) {
  if (!q) return '課本精選';
  if (ALL_BATCH_TYPES.includes(q.batch)) return q.batch;
  if (q.lessonId === 'EXAM_FINAL') return '段考真題';
  if (q.type === 'sentence') return '造句短語';
  if (q.type === 'handwriting') {
    if (q.category === '寫注音' || (String(q.question || '').includes('[[注音:') && !String(q.question || '').includes('[[國字:'))) {
      return '寫注音';
    }
    return '寫國字';
  }
  return '課本精選';
}

function filterQuestionsByBatches(list) {
  if (!state.selectedBatches || state.selectedBatches.length === 0 || state.selectedBatches.length === ALL_BATCH_TYPES.length) {
    return list;
  }
  return list.filter(q => state.selectedBatches.includes(getEffectiveBatch(q)));
}

function getUnitStats(unitId) {
  const bank = getCleanBank();
  let all = bank.filter(q => belongsToUnit(q, unitId));
  if (isExamUnitId(unitId)) {
    const selSch = getSelectedSchool(unitId);
    if (selSch !== 'ALL') {
      all = all.filter(q => q.school === selSch);
    }
  }
  const active = filterQuestionsByBatches(all);
  const pool = active.length > 0 ? active : all;
  const eb = getErrorBook();
  const ms = getMasteredIds();
  const errCount = pool.filter(q => eb.includes(q.id)).length;
  const mastered = pool.filter(q => ms.includes(q.id) && !eb.includes(q.id)).length;
  const pct = pool.length > 0 ? Math.round((mastered / pool.length) * 100) : 0;
  const hwCount = pool.filter(q => q.type === 'handwriting').length;
  const sntCount = pool.filter(q => q.type === 'sentence').length;
  const examCount = !isExamUnitId(unitId) ? pool.filter(q => q.lessonId === 'EXAM_FINAL').length : 0;
  return { total: pool.length, errCount, mastered, pct, hwCount, sntCount, examCount, rawTotal: all.length };
}

function getCleanTopics() {
  return typeof TOPICS !== 'undefined' && Array.isArray(TOPICS) ? TOPICS : [];
}

function getTopicPool(topicId) {
  const bank = getCleanBank();
  return bank.filter(q => q.domain === topicId || (Array.isArray(q.tags) && q.tags.includes(topicId)));
}

function getTopicStats(topicId) {
  const all = getTopicPool(topicId);
  const active = filterQuestionsByBatches(all);
  const pool = active.length > 0 ? active : all;
  const eb = getErrorBook();
  const ms = getMasteredIds();
  const errCount = pool.filter(q => eb.includes(q.id)).length;
  const mastered = pool.filter(q => ms.includes(q.id) && !eb.includes(q.id)).length;
  const pct = pool.length > 0 ? Math.round((mastered / pool.length) * 100) : 0;
  return { total: pool.length, errCount, mastered, pct, rawTotal: all.length };
}

function getGlobalStats() {
  const bank = getCleanBank();
  const active = filterQuestionsByBatches(bank);
  const eb = getErrorBook();
  const ms = getMasteredIds();
  const mastered = active.filter(q => ms.includes(q.id) && !eb.includes(q.id)).length;
  const pct = active.length > 0 ? Math.round((mastered / active.length) * 100) : 0;
  return { total: active.length, mastered, pct, errors: eb.length };
}

function updatePrintPageStyle(isLandscape) {
  let el = document.getElementById('dynamic-print-page-style');
  if (!el) {
    el = document.createElement('style');
    el.id = 'dynamic-print-page-style';
    document.head.appendChild(el);
  }
  el.textContent = isLandscape
    ? '@media print { @page { size: A4 landscape; margin: 0; } }'
    : '@media print { @page { size: A4 portrait; margin: 0; } }';
}

function renderDashboardView() {
  state.view = 'dashboard';
  updatePrintPageStyle(false);
  const g = getGlobalStats();
  const curUser = getCurrentUserObj();
  const lessonsList = typeof LESSONS !== 'undefined' ? LESSONS : [];

  const iconMap = {
    '寫國字': '✍️ ',
    '寫注音': '🗣️ ',
    '造句短語': '📝 ',
    '課本精選': '📖 ',
    '段考真題': '🏆 '
  };

  const chipsHtml = ALL_BATCH_TYPES.map(b => {
    const on = state.selectedBatches.includes(b);
    return `<button type="button" class="chip ${on ? 'on' : ''}" data-batch="${b}"><span class="dot"></span>${iconMap[b] || ''}${b}</button>`;
  }).join('');

  const unitCardsHtml = lessonsList.map(u => {
    const st = getUnitStats(u.id);
    const isLocked = st.total === 0;
    const isExamUnit = !!u.isExam;
    const isReviewUnit = u.id === 'U2';
    const unitExamSchools = isExamUnit ? getExamSchoolsList(u.id) : [];
    const schCount = Math.max(0, unitExamSchools.length - 1);
    const curSch = isExamUnit ? getSelectedSchool(u.id) : 'ALL';
    const lessonTag = isExamUnit
      ? '🏆 期末十校全真考卷'
      : isReviewUnit
        ? '📚 統整活動二'
        : `第 ${u.id.replace('L', '')} 課`;

    return `
      <article class="unit-card ${isExamUnit ? 'exam-card' : ''} ${isLocked ? 'locked' : ''}" style="--hue: ${u.hue || 250}">
        <span class="u-no">${lessonTag} · ${u.pages || ''}</span>
        <h3>${escapeHtml(u.title)}</h3>
        <div class="progress" title="掌握度 ${st.pct}%"><i style="width: ${st.pct}%"></i></div>
        <div class="u-meta">
          <span class="tag ${st.pct === 100 ? 'ok' : ''}">掌握 ${st.pct}%</span>
          ${st.errCount > 0 ? `<span class="tag bad">🔥 ${st.errCount} 題待消滅</span>` : ''}
          ${isExamUnit
            ? `<span class="tag exam-badge">🏆 ${schCount}校真題</span>`
            : `<span class="tag lv">✍️ 寫字 ${st.hwCount}</span><span class="tag">📝 造句 ${st.sntCount}</span>`}
          ${!isExamUnit && st.examCount > 0 ? `<span class="tag exam-badge">🏆 段考 ${st.examCount} 題</span>` : ''}
          <span class="tag">${st.total} 題</span>
        </div>

        ${isExamUnit ? `
          <div class="exam-card-quick-select" style="margin-top: 6px;">
            <select class="exam-school-select" data-exam-select="${u.id}" style="width: 100%; padding: 8px 10px; border-radius: 10px; border: 1.5px solid #fcd34d; font-size: 13px; font-weight: 700; color: #78350f; background: #fffdf5; outline: none; cursor: pointer;">
              ${unitExamSchools.map(sch => `<option value="${escapeHtml(sch.id)}" ${curSch === sch.id ? 'selected' : ''}>${escapeHtml(sch.shortName)} (${sch.count}題)</option>`).join('')}
            </select>
          </div>
        ` : ''}

        ${st.errCount > 0 ? `
          <div class="u-actions has-errors" style="margin-top: ${isExamUnit ? '10px' : 'auto'};">
            <div class="u-actions-top-row">
              <button class="btn btn-primary" data-start-unit="${u.id}" ${isLocked ? 'disabled' : ''}>
                ${isExamUnit ? '🏆 開始段考' : '開始特訓'}
              </button>
              <button class="btn btn-kill-err" data-kill-unit-errors="${u.id}">
                🔥 消滅錯題 (${st.errCount})
              </button>
            </div>
            <button class="btn btn-ghost btn-block" data-print-unit="${u.id}" ${isLocked ? 'disabled' : ''}>
              🖨️ A4 出卷
            </button>
          </div>
        ` : `
          <div class="u-actions" style="margin-top: ${isExamUnit ? '10px' : 'auto'};">
            <button class="btn btn-primary" data-start-unit="${u.id}" ${isLocked ? 'disabled' : ''}>
              ${isExamUnit ? '🏆 開始段考' : '開始特訓'}
            </button>
            <button class="btn btn-ghost" data-print-unit="${u.id}" ${isLocked ? 'disabled' : ''}>
              🖨️ A4 出卷
            </button>
          </div>
        `}
      </article>
    `;
  }).join('');

  const curStats = loadUserStatsSummary(curUser.id);
  const userSwitcherHtml = `
    <section class="user-switcher-bar glass" style="--active-user-color: ${curUser.color}; --active-user-bg: ${curUser.bg};">
      <div class="user-bar-left">
        <span class="user-bar-label">👤 目前學員：</span>
        <span class="user-active-chip" style="--u-color: ${curUser.color}; --u-bg: ${curUser.bg};">
          <span>${curUser.icon} ${escapeHtml(curUser.name)}</span>
          ${curStats.errCount > 0 ? `<b class="u-err-dot" title="${curStats.errCount} 題待消滅">${curStats.errCount}</b>` : ''}
        </span>
        ${curUser.isTest ? `
          <span class="test-mode-tag">🧪 測試隔離模式（不影響正式學員紀錄）</span>
        ` : `
          <span class="hugo-mode-tag" style="background: ${curUser.bg}; color: ${curUser.color}; border-color: ${curUser.color}33;">🔒 正式學習模式（進度保護中）</span>
        `}
      </div>
      <div class="user-bar-right">
        ${curUser.isTest ? `
          <button type="button" class="btn btn-sm btn-ghost btn-clear-cur-test" id="btn-dash-reset-test">🧹 清空 ${escapeHtml(curUser.name)} 紀錄</button>
        ` : ''}
        <button type="button" class="btn btn-sm btn-primary" id="btn-open-user-modal">👥 切換帳號 / 雲端</button>
      </div>
    </section>
  `;

  const topicsList = getCleanTopics();
  const topicCardsHtml = topicsList.map(t => {
    const st = getTopicStats(t.id);
    const isLocked = st.total === 0;
    const isHighlight = !!t.isHighlight;
    const highlightCls = t.id === 'CHR' ? 'topic-highlight-chr' : t.id === 'SNT' ? 'topic-highlight-snt' : '';
    const badgeCls = t.id === 'SNT' ? 'exam-badge' : t.id === 'CHR' ? 'chr-badge' : 'lv';

    return `
      <article class="unit-card topic-card ${highlightCls} ${isLocked ? 'locked' : ''}" style="--hue: ${t.hue || 250}">
        <span class="u-no">🏷️ 專項 ${t.id} · ${escapeHtml(t.pages || '')}</span>
        <h3>${escapeHtml(t.title)}</h3>
        <div class="progress" title="掌握度 ${st.pct}%"><i style="width: ${st.pct}%"></i></div>
        <div class="u-meta">
          <span class="tag ${st.pct === 100 ? 'ok' : ''}">掌握 ${st.pct}%</span>
          ${st.errCount > 0 ? `<span class="tag bad">🔥 ${st.errCount} 題待消滅</span>` : ''}
          <span class="tag ${badgeCls}">${escapeHtml(t.badge || '')}</span>
          <span class="tag">${st.total} 題</span>
        </div>

        ${st.errCount > 0 ? `
          <div class="u-actions has-errors" style="margin-top: auto;">
            <div class="u-actions-top-row">
              <button class="btn btn-primary" data-start-topic="${t.id}" ${isLocked ? 'disabled' : ''}>
                ${isHighlight ? '🔥 立即練功' : '🎯 開始特訓'}
              </button>
              <button class="btn btn-kill-err" data-kill-topic-errors="${t.id}">
                🔥 消滅錯題 (${st.errCount})
              </button>
            </div>
            <button class="btn btn-ghost btn-block" data-print-topic="${t.id}" ${isLocked ? 'disabled' : ''}>
              🖨️ A4 出卷
            </button>
          </div>
        ` : `
          <div class="u-actions" style="margin-top: auto;">
            <button class="btn btn-primary" data-start-topic="${t.id}" ${isLocked ? 'disabled' : ''}>
              ${isHighlight ? '🔥 立即練功' : '🎯 開始特訓'}
            </button>
            <button class="btn btn-ghost" data-print-topic="${t.id}" ${isLocked ? 'disabled' : ''}>
              🖨️ A4 出卷
            </button>
          </div>
        `}
      </article>
    `;
  }).join('');

  const app = document.getElementById('app');
  app.innerHTML = `
    <div class="view dashboard">
      ${userSwitcherHtml}
      <section class="glass hero">
        <div>
          <h2>${curUser.icon} ${escapeHtml(curUser.name)} 的一上國語特訓 <span class="grad">期末滿分起跑</span></h2>
          <p>支援「課本右置直排注音一鍵開關」、大型田字格紅字筆畫拆解與造句 3~4 範句對答案。</p>
          <div class="filters">
            <span class="label">題型篩選：</span>
            ${chipsHtml}
          </div>
        </div>
        <div class="stats">
          <div class="stat pri"><b>${g.pct}%</b><span>全冊掌握度</span></div>
          <div class="stat bad"><b>${g.errors}</b><span>待消滅錯題</span></div>
          <div class="stat ok"><b>${g.total}</b><span>上線題數</span></div>
        </div>
      </section>

      ${g.errors > 0 ? `
        <aside class="banner-error">
          <div>
            <h3>🔥 跨課錯題消滅戰</h3>
            <p>目前累積 ${g.errors} 個弱點題，答對即可徹底移出錯題本！</p>
          </div>
          <button class="btn btn-lg" id="btn-kill-errors">立即消滅錯題</button>
        </aside>
      ` : ''}

      ${topicsList.length > 0 ? `
        <div class="section-title">
          <h2>🎯 一上國語八大弱點專項卡</h2>
          <span class="muted">先練置頂「造句短語」＆「生字田字格」，再逐項擊破多音・形近・頓號</span>
        </div>
        <section class="unit-grid topic-grid">
          ${topicCardsHtml}
        </section>
      ` : ''}

      <div class="section-title">
        <h2>📚 翰林一上課次進度地圖</h2>
        <span class="muted">第一課～第七課 ＋ 統整活動一二＆來閱讀 ＋ 12 校期末真題</span>
      </div>
      <section class="unit-grid">
        ${unitCardsHtml}
      </section>
    </div>
  `;

  app.querySelectorAll('.chip[data-batch]').forEach(btn => {
    btn.addEventListener('click', () => {
      const b = btn.getAttribute('data-batch');
      if (state.selectedBatches.includes(b)) {
        if (state.selectedBatches.length > 1) {
          state.selectedBatches = state.selectedBatches.filter(x => x !== b);
        } else {
          showToast('至少保留一個題型範圍喔！');
          return;
        }
      } else {
        state.selectedBatches.push(b);
      }
      renderDashboardView();
    });
  });

  const resetTestBtn = document.getElementById('btn-dash-reset-test');
  if (resetTestBtn) {
    resetTestBtn.addEventListener('click', () => {
      if (confirm(`確定要清空測試帳號【${curUser.name}】的所有紀錄嗎？`)) {
        resetTestUser(curUser.id);
      }
    });
  }
  const openModalBtn = document.getElementById('btn-open-user-modal');
  if (openModalBtn) openModalBtn.addEventListener('click', () => openUserModal());

  app.querySelectorAll('[data-exam-select]').forEach(sel => {
    sel.addEventListener('change', () => {
      const uId = sel.getAttribute('data-exam-select');
      setSelectedSchool(uId, sel.value);
      renderDashboardView();
    });
  });

  app.querySelectorAll('[data-start-topic]').forEach(btn => {
    btn.addEventListener('click', () => startQuiz('topic', btn.getAttribute('data-start-topic')));
  });
  app.querySelectorAll('[data-kill-topic-errors]').forEach(btn => {
    btn.addEventListener('click', () => startQuiz('topic_errors', btn.getAttribute('data-kill-topic-errors')));
  });
  app.querySelectorAll('[data-print-topic]').forEach(btn => {
    btn.addEventListener('click', () => {
      state.printConfig.topicId = btn.getAttribute('data-print-topic');
      state.printConfig.batch = selectedBatchesToPrintBatch(state.selectedBatches);
      state.printConfig.rawSchool = '';
      if (state.printConfig.printMode === 'raw_exam') state.printConfig.printMode = 'student';
      state.printSelectionIds = null;
      renderPrintSetupView();
    });
  });

  app.querySelectorAll('[data-start-unit]').forEach(btn => {
    btn.addEventListener('click', () => {
      const uId = btn.getAttribute('data-start-unit');
      startQuiz('unit', uId, getSelectedSchool(uId));
    });
  });
  app.querySelectorAll('[data-kill-unit-errors]').forEach(btn => {
    btn.addEventListener('click', () => startQuiz('unit_errors', btn.getAttribute('data-kill-unit-errors')));
  });
  app.querySelectorAll('[data-print-unit]').forEach(btn => {
    btn.addEventListener('click', () => {
      const uId = btn.getAttribute('data-print-unit');
      state.printConfig.topicId = null;
      state.printConfig.unitIds = [uId];
      state.printConfig.batch = selectedBatchesToPrintBatch(state.selectedBatches);
      if (isExamUnitId(uId)) {
        const sch = getSelectedSchool(uId);
        if (sch && sch !== 'ALL') {
          state.printConfig.rawSchool = sch;
          state.printConfig.printMode = 'raw_exam';
          state.printConfig.rawDocType = 'question';
        } else {
          state.printConfig.rawSchool = '';
          if (state.printConfig.printMode === 'raw_exam') state.printConfig.printMode = 'student';
        }
      } else {
        state.printConfig.rawSchool = '';
        if (state.printConfig.printMode === 'raw_exam') state.printConfig.printMode = 'student';
      }
      state.printSelectionIds = null;
      renderPrintSetupView();
    });
  });

  const killAllBtn = document.getElementById('btn-kill-errors');
  if (killAllBtn) {
    killAllBtn.addEventListener('click', () => startQuiz('error_book'));
  }
}

// ============================================================================
// 7. 作答頁 (Quiz View) — 支援 mcq / handwriting / sentence 與同頁閱讀／短文題組
// ============================================================================
function expandAndOrderPassageGroups(pool) {
  const bank = getCleanBank();
  const seenIds = new Set();
  const result = [];
  for (const q of pool) {
    if (!q || seenIds.has(q.id)) continue;
    if (q.passageId) {
      const groupItems = bank
        .filter(x => x.passageId === q.passageId)
        .sort((a, b) => (a.passageOrder || 0) - (b.passageOrder || 0));
      for (const item of groupItems) {
        if (!seenIds.has(item.id)) {
          seenIds.add(item.id);
          result.push(item);
        }
      }
    } else {
      seenIds.add(q.id);
      result.push(q);
    }
  }
  return result;
}

function getActivePassageGroup(questions, idx) {
  const q = questions[idx];
  if (!q) return { startIdx: idx, endIdx: idx, items: [], isGroup: false };
  if (!q.passageId) return { startIdx: idx, endIdx: idx, items: [q], isGroup: false };
  let startIdx = idx;
  while (startIdx > 0 && questions[startIdx - 1].passageId === q.passageId) startIdx--;
  let endIdx = idx;
  while (endIdx < questions.length - 1 && questions[endIdx + 1].passageId === q.passageId) endIdx++;
  const items = questions.slice(startIdx, endIdx + 1);
  return {
    startIdx,
    endIdx,
    passageId: q.passageId,
    passageKind: q.passageKind || 'reading',
    passageTitle: q.passageTitle || '',
    passageText: q.passageText || '',
    items,
    isGroup: items.length > 1 || !!q.passageText
  };
}

function startQuiz(mode, unitId = null, schoolFilter = null) {
  const bank = getCleanBank();
  const eb = getErrorBook();
  let pool = [];
  let nextUnitId = null;
  let nextTopicId = null;

  if (mode === 'error_book') {
    pool = bank.filter(q => eb.includes(q.id));
    state.quizTitle = '🔥 跨課錯題消滅戰';
  } else if (mode === 'filtered_errors' && unitId && typeof unitId === 'object') {
    pool = bank.filter(q => {
      if (!eb.includes(q.id)) return false;
      if (unitId.unit && !belongsToUnit(q, unitId.unit)) return false;
      if (unitId.topic && !(q.domain === unitId.topic || (Array.isArray(q.tags) && q.tags.includes(unitId.topic)))) return false;
      return true;
    });
    const uObj = unitId.unit ? LESSONS.find(x => x.id === unitId.unit) : null;
    const tObj = unitId.topic ? getCleanTopics().find(x => x.id === unitId.topic) : null;
    const parts = [uObj ? uObj.shortTitle || uObj.title : null, tObj ? tObj.shortTitle || tObj.title : null].filter(Boolean);
    state.quizTitle = `🔥 篩選錯題消滅${parts.length ? ' · ' + parts.join(' / ') : ''}`;
    nextUnitId = unitId.unit || null;
    nextTopicId = unitId.topic || null;
  } else if (mode === 'unit_errors') {
    pool = bank.filter(q => belongsToUnit(q, unitId) && eb.includes(q.id));
    const u = LESSONS.find(x => x.id === unitId);
    state.quizTitle = `🔥 ${u ? u.title : unitId} · 錯題消滅`;
    nextUnitId = unitId;
  } else if (mode === 'topic_errors') {
    pool = getTopicPool(unitId).filter(q => eb.includes(q.id));
    const tObj = getCleanTopics().find(x => x.id === unitId);
    state.quizTitle = `🔥 ${tObj ? tObj.title : unitId} · 錯題消滅`;
    nextTopicId = unitId;
  } else if (mode === 'topic') {
    nextTopicId = unitId;
    const allTopic = getTopicPool(unitId);
    pool = filterQuestionsByBatches(allTopic);
    if (pool.length === 0) pool = allTopic;
    const tObj = getCleanTopics().find(x => x.id === unitId);
    state.quizTitle = tObj ? tObj.title : unitId;
  } else {
    nextUnitId = unitId;
    const isExam = isExamUnitId(unitId);
    const targetSchool = isExam ? (schoolFilter || getSelectedSchool(unitId)) : 'ALL';
    if (isExam) setSelectedSchool(unitId, targetSchool);
    let allUnit = bank.filter(q => belongsToUnit(q, unitId));
    if (isExam && targetSchool !== 'ALL') {
      allUnit = allUnit.filter(q => q.school === targetSchool);
    }
    if (!isExam) {
      allUnit.sort((a, b) => (a.lessonId === unitId ? 0 : 1) - (b.lessonId === unitId ? 0 : 1));
    }
    pool = filterQuestionsByBatches(allUnit);
    if (pool.length === 0) pool = allUnit;
    const u = LESSONS.find(x => x.id === unitId);
    state.quizTitle = (isExam && targetSchool !== 'ALL')
      ? `${u ? u.title : unitId} · ${targetSchool}`
      : (u ? u.title : '一上國語特訓');
  }

  if (pool.length === 0) {
    showToast('目前篩選範圍內沒有題目喔！');
    return;
  }

  pool = expandAndOrderPassageGroups(pool);

  state.quizMode = mode;
  state.currentUnitId = nextUnitId;
  state.currentTopicId = nextTopicId;
  state.quizQuestions = pool;
  state.quizIndex = 0;
  state.answers = {};
  state.groupRevealed = {};
  state.optionOrders = {};
  state.imgModeQuestions = {};
  state.questionStartTimes = {};
  state.sessionHistory = [];

  const progMap = getUnitProgressMap();
  const activeSch = (mode === 'unit' && isExamUnitId(unitId)) ? getSelectedSchool(unitId) : 'ALL';
  const progKey = (mode === 'unit' && unitId)
    ? (activeSch !== 'ALL' ? `${unitId}_${activeSch}` : unitId)
    : (mode === 'topic' && unitId)
      ? `TOPIC_${unitId}`
      : null;
  const saved = progKey ? progMap[progKey] : null;
  state.resumeTargetIdx = (saved && saved.index > 0 && saved.index < pool.length) ? saved.index : null;

  pool.forEach(q => {
    if (q.type === 'mcq' && Array.isArray(q.options)) {
      state.optionOrders[q.id] = (isExamUnitId(q.lessonId) || q.options.length > 4)
        ? [...q.options]
        : [...q.options].sort(() => Math.random() - 0.5);
    }
  });

  state.view = 'quiz';
  renderQuizQuestion();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function recordQuizAnswer(q, resultState, userText = '', chosenOpt = null, durationSec = 1) {
  let eb = getErrorBook();
  let ec = getErrorCounts();
  let cc = getCorrectCounts();
  let ms = getMasteredIds();
  let sl = getSlowIds();

  if (resultState === 'ok') {
    cc[q.id] = (cc[q.id] || 0) + 1;
    if (!ms.includes(q.id)) ms.push(q.id);
    sl = sl.filter(id => id !== q.id);
    eb = eb.filter(id => id !== q.id);
  } else if (resultState === 'slow') {
    cc[q.id] = (cc[q.id] || 0) + 1;
    if (!sl.includes(q.id)) sl.push(q.id);
    ms = ms.filter(id => id !== q.id);
    if (!eb.includes(q.id)) eb.push(q.id);
  } else if (resultState === 'bad') {
    ec[q.id] = (ec[q.id] || 0) + 1;
    if (!eb.includes(q.id)) eb.push(q.id);
    ms = ms.filter(id => id !== q.id);
  }

  saveErrorBook(eb);
  saveErrorCounts(ec);
  saveCorrectCounts(cc);
  saveMasteredIds(ms);
  saveSlowIds(sl);
  scheduleCloudPush();

  pushSlimLogToCloud(q, resultState, chosenOpt, userText, durationSec);

  const rec = {
    qId: q.id,
    unitId: q.lessonId,
    category: q.category || q.batch,
    result: resultState,
    userText: userText || (resultState === 'ok' ? '👍 全對熟練' : resultState === 'slow' ? '⏳ 想很久/小失誤' : '❌ 需重練'),
    correctAns: getQuestionRefAnswer(q),
    time: new Date().toISOString()
  };

  const existIdx = state.sessionHistory.findIndex(x => x.qId === q.id);
  if (existIdx >= 0) state.sessionHistory[existIdx] = rec;
  else state.sessionHistory.push(rec);
}

function renderHandwritingStemHtml(q, isRevealed, wrongBlanks = [], customQId = '') {
  let blankCounter = 0;
  const maskTargets = buildMaskTargets(q, isRevealed);
  const src = stripStemNumber(q.question || '');
  const regex = /\[\[(國字|注音):(.*?):(.*?)\]\]/g;
  const qidAttr = escapeHtml(customQId || q.id || '');
  let out = '';
  let lastIdx = 0;
  let match;

  while ((match = regex.exec(src)) !== null) {
    if (match.index > lastIdx) {
      out += annotateRuby(src.slice(lastIdx, match.index), { suppressBrackets: true, maskTargets });
    }
    const mode = match[1];
    const prompt = match[2];
    const answer = match[3];
    const bIdx = blankCounter++;
    const isWrong = wrongBlanks.includes(bIdx);
    const statusIcon = isRevealed
      ? (isWrong ? '<span class="hw-blank-status" style="color:#e11d48;">❌</span>' : '<span class="hw-blank-status" style="color:#059669;">✅</span>')
      : '';
    // 防洩題：mode==='注音' 絕對不對 prompt 標音；mode==='國字' 若 prompt 為注音則直排顯示
    const promptHtml = mode === '國字' ? renderBopomofoInline(prompt) : escapeHtml(prompt);
    const ansHtml = isRevealed
      ? (mode === '注音' ? renderBopomofoInline(answer) : escapeHtml(answer))
      : '？';

    out += `
      <span class="hw-inline-blank ${isRevealed ? 'revealed' : ''} ${isWrong ? 'wrong-blank' : ''}"
            data-hw-blank="${bIdx}"
            data-hw-qid="${qidAttr}"
            title="${isRevealed ? '點擊可單獨標記此字寫錯或寫對' : '點擊揭曉答案'}">
        <span class="hw-tag">寫${mode}</span>
        <span class="hw-prompt">${promptHtml}</span>
        <span class="hw-ans font-kai">${ansHtml}</span>
        ${statusIcon}
      </span>
    `;
    lastIdx = regex.lastIndex;
  }
  if (lastIdx < src.length) {
    out += annotateRuby(src.slice(lastIdx), { suppressBrackets: true, maskTargets });
  }
  return out;
}

function renderSentencePatternFormula(coach) {
  if (!coach) return '';
  if (Array.isArray(coach.patternTokens) && coach.patternTokens.length > 0) {
    return coach.patternTokens.map((tok, idx) => {
      const isObj = tok && typeof tok === 'object';
      const txt = isObj ? (tok.text || tok.label || '') : String(tok || '');
      const isSlot = isObj ? !!tok.isSlot : /^(誰|什麼|哪裡|時候|動作|形容|名詞|動詞|地方|理由|結果|原因|事物|誰或什麼|人或物|事情|[A-Z0-9○□]+)$/.test(txt);
      return `${idx > 0 ? '<span class="flow-arrow" aria-hidden="true">＋</span>' : ''}<span class="pattern-token ${isSlot ? 'slot' : ''}">${escapeHtml(txt)}</span>`;
    }).join('');
  }
  return `<span class="pattern-token">${escapeHtml(coach.pattern || '')}</span>`;
}

function getSampleLabelClass(label) {
  const s = String(label || '');
  if (s.includes('課本')) return 'ctx-textbook';
  if (s.includes('校園') || s.includes('學校')) return 'ctx-school';
  if (s.includes('家') || s.includes('生活')) return 'ctx-family';
  if (s.includes('加長') || s.includes('滿分') || s.includes('進階')) return 'ctx-bonus';
  return '';
}

function renderSentenceCoachBoxHtml(q, ans) {
  const coach = q.sentenceCoach || { pattern: '', samples: [], selfCheck: [] };
  const samples = Array.isArray(coach.samples) ? coach.samples : [];
  const selfCheck = Array.isArray(coach.selfCheck) ? coach.selfCheck : [];
  const checkedSteps = Array.isArray(ans.checkedSteps) ? ans.checkedSteps : [];

  const samplesHtml = samples.map((s, si) => `
    <div class="sample-card">
      <div class="sample-card-head">
        <span class="sample-label ${getSampleLabelClass(s.label)}">${si + 1}. ${escapeHtml(s.label || '範句')}</span>
      </div>
      <div class="sample-text">${renderAnnotatedSample(s.text || '', coach)}</div>
    </div>
  `).join('');

  const checkListHtml = selfCheck.map((item, ci) => {
    const checked = checkedSteps.includes(ci);
    return `
      <li>
        <label class="self-check-item ${checked ? 'checked' : ''}" data-selfcheck-idx="${ci}">
          <input type="checkbox" ${checked ? 'checked' : ''} data-selfcheck-input="${ci}" data-sc-qid="${escapeHtml(q.id)}">
          <span><b>第 ${ci + 1} 關：</b>${annotateRuby(item)}</span>
        </label>
      </li>
    `;
  }).join('');

  return `
    <div class="sentence-coach-box">
      <div class="sentence-coach-head">
        <h4>✨ 3~4 種生活情境高分範句（沒有唯一標準答案，意思通順就給分！）</h4>
        <div class="pattern-formula-strip">${renderSentencePatternFormula(coach)}</div>
      </div>

      <div class="sample-list">${samplesHtml}</div>

      ${selfCheck.length > 0 ? `
        <div class="self-check-box">
          <div class="self-check-head">
            <h5>🔍 小老師自檢 3 關卡（跟爸爸媽媽或自己檢查一遍）</h5>
            <span class="self-check-count">已核對 ${checkedSteps.length} / ${selfCheck.length} 關</span>
          </div>
          <ul class="self-check-list">${checkListHtml}</ul>
        </div>
      ` : ''}
    </div>
  `;
}

function renderPassageGroupQuizHtml(group, isGroupRevealed) {
  const letters = ['A', 'B', 'C', 'D'];
  const items = group.items || [];

  if (group.passageKind === 'handwriting_story') {
    const segsHtml = items.map((subQ, si) => {
      const globalNo = group.startIdx + si + 1;
      const subAns = state.answers[subQ.id] || {};
      const subRevealed = isGroupRevealed || !!subAns.revealed;
      const stemHtml = renderHandwritingStemHtml(subQ, subRevealed, subAns.wrongBlanks || [], subQ.id);
      const stPill = subAns.result === 'ok'
        ? '<span class="tag ok">✅ 全對熟練</span>'
        : subAns.result === 'slow'
        ? '<span class="tag" style="background:#fef3c7;color:#92400e;">⏳ 待複習</span>'
        : subAns.result === 'bad'
        ? '<span class="tag bad">❌ 有錯字</span>'
        : '';
      const charGridHtml = (window.G1CharGrid && Array.isArray(subQ.charGrid) && subQ.charGrid.length > 0)
        ? `<div class="box char-grid-section" style="margin-top:8px;">
             <h4>📐 生字大型田字格＆紅字易錯筆畫拆解</h4>
             ${window.G1CharGrid.renderCharCardList(subQ.charGrid)}
           </div>`
        : '';

      return `
        <div class="hw-story-seg" data-sub-qid="${escapeHtml(subQ.id)}">
          <div class="hw-story-seg-head">
            <span class="sub-q-num">第 ${si + 1} 段（第 ${globalNo} 題）</span>
            <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;">
              ${subQ.code ? `<span class="tag code-badge">🏷️ ${escapeHtml(subQ.code)}</span>` : ''}
              ${stPill}
            </div>
          </div>
          <div class="hw-story-seg-body font-kai">${stemHtml}</div>
          ${subRevealed ? `
            <div class="hw-story-seg-fb">
              <div style="font-size:15px;font-weight:800;color:#065f46;margin-bottom:8px;">
                🎯 本段正解：<span class="font-kai" style="font-size:18px;">${escapeHtml(subQ.correctAnswer || '')}</span>
              </div>
              ${(charGridHtml || subQ.detail4D) ? `
                <details class="parent-crib-sheet" style="margin-bottom:10px;">
                  <summary><span>📖 查看第 ${si + 1} 段田字格與 4D 解析</span><span>展開 ▾</span></summary>
                  <div style="margin-top:8px;">
                    ${charGridHtml}
                    ${subQ.detail4D ? render4DExplanationHtml(subQ) : ''}
                  </div>
                </details>
              ` : ''}
              <div class="fb-row">
                <button type="button" class="fb ok ${subAns.result === 'ok' ? 'picked' : subAns.result ? 'dim' : ''}" data-group-fb-qid="${escapeHtml(subQ.id)}" data-fb="ok">
                  <span class="emo">👍</span><span>本段全對</span>
                </button>
                <button type="button" class="fb slow ${subAns.result === 'slow' ? 'picked' : subAns.result ? 'dim' : ''}" data-group-fb-qid="${escapeHtml(subQ.id)}" data-fb="slow">
                  <span class="emo">⏳</span><span>寫對想很久</span>
                </button>
                <button type="button" class="fb bad ${subAns.result === 'bad' ? 'picked' : subAns.result ? 'dim' : ''}" data-group-fb-qid="${escapeHtml(subQ.id)}" data-fb="bad">
                  <span class="emo">❌</span><span>本段有錯字</span>
                </button>
              </div>
            </div>
          ` : ''}
        </div>
      `;
    }).join('');

    const unratedCount = items.filter(it => !(state.answers[it.id] && state.answers[it.id].result)).length;

    return `
      <div class="paper-hint">
        <span>✍️</span>
        <span>${escapeHtml(group.passageTitle || '整篇短文寫國字與注音')}：請先拿紙和筆依序寫出整篇所有段落的國字或注音，寫完後點擊下方「一併對答案」！</span>
      </div>
      <div class="hw-story-box">${segsHtml}</div>
      ${!isGroupRevealed ? `
        <div class="group-reveal-bar">
          <button type="button" class="btn btn-primary btn-lg btn-block" id="btn-reveal-group">
            👀 整篇寫好了，一併對答案！（共 ${items.length} 段）
          </button>
        </div>
      ` : `
        <div class="group-summary-banner">
          <span>🎯 整篇答案已揭曉！請點擊上方各字框標記錯字，或完成各段自評。</span>
          ${unratedCount > 0 ? `
            <button type="button" class="btn btn-primary btn-sm" id="btn-group-all-ok">
              ✨ 一鍵標記其餘 ${unratedCount} 段「全對熟練 👍」
            </button>
          ` : ''}
        </div>
      `}
    `;
  }

  // 閱讀／短文題組 (reading)
  let mcqTotal = 0;
  let mcqPicked = 0;
  let okCount = 0;
  let badCount = 0;

  const subCardsHtml = items.map((subQ, si) => {
    const globalNo = group.startIdx + si + 1;
    const subAns = state.answers[subQ.id] || {};
    const subAnswered = !!subAns.result;
    if (subAns.result === 'ok') okCount++;
    else if (subAns.result === 'bad') badCount++;

    const statusBadge = !isGroupRevealed
      ? (subQ.type === 'mcq' && subAns.pendingOptIdx != null
          ? '<span class="tag ok">✔ 已選答案</span>'
          : '<span class="tag">待作答</span>')
      : subAns.result === 'ok'
      ? '<span class="tag ok">✅ 答對</span>'
      : subAns.result === 'slow'
      ? '<span class="tag" style="background:#fef3c7;color:#92400e;">⏳ 再複習</span>'
      : subAns.result === 'bad'
      ? '<span class="tag bad">❌ 答錯</span>'
      : '<span class="tag">請自評對錯</span>';

    let bodyHtml = '';
    if (subQ.type === 'mcq') {
      mcqTotal++;
      if (subAns.pendingOptIdx != null || subAnswered) mcqPicked++;
      const options = state.optionOrders[subQ.id] || subQ.options || [];
      const correctOpt = options.find(o => o.isCorrect);
      const maskTargets = buildMaskTargets(subQ, isGroupRevealed);
      const suppressOptionRuby = isPhoneticQuestion(subQ);

      const optsHtml = options.map((opt, oIdx) => {
        let stateCls = '';
        if (isGroupRevealed) {
          if (opt.isCorrect) stateCls = 'opt-correct';
          else if (subAns.selectedOptionText === opt.text && !opt.isCorrect) stateCls = 'opt-wrong';
          else stateCls = 'opt-dim';
        } else if (subAns.pendingOptIdx === oIdx) {
          stateCls = 'opt-selected-pending';
        }
        const badge = opt.label || letters[oIdx] || (oIdx + 1);
        const optHtml = suppressOptionRuby
          ? escapeHtml(opt.text)
          : annotateRuby(opt.text, { maskTargets: isGroupRevealed ? [] : maskTargets });
        return `
          <button type="button" class="opt-btn ${stateCls}" data-group-opt-qid="${escapeHtml(subQ.id)}" data-opt-idx="${oIdx}" ${isGroupRevealed ? 'disabled' : ''}>
            <span class="opt-letter">${escapeHtml(badge)}</span>
            <span class="opt-text">${optHtml}</span>
          </button>
        `;
      }).join('');

      const expSteps = options.map((opt, oIdx) => {
        if (!opt.explanation) return '';
        const mark = opt.isCorrect ? '✅' : '❌';
        const badge = opt.label || letters[oIdx] || (oIdx + 1);
        return `<li><b>(${escapeHtml(badge)}) ${annotateRuby(opt.text)}</b>：${mark} ${annotateRuby(opt.explanation)}</li>`;
      }).filter(Boolean).join('');

      bodyHtml = `
        <div class="sub-q-text">${annotateRuby(stripStemNumber(subQ.question), { suppressBrackets: true, maskTargets })}</div>
        ${subQ.questionImage ? `<div class="q-question-img-wrap"><img src="${escapeHtml(subQ.questionImage)}" alt="題目附圖" class="q-question-img"></div>` : ''}
        <div class="options-grid ${options.length > 4 ? 'multi-opts' : ''}">${optsHtml}</div>
        ${isGroupRevealed ? `
          <div class="mental-feedback-alert ${subAns.result === 'ok' ? 'ok' : 'bad'}" style="margin-top:10px;">
            ${subAns.result === 'ok'
              ? '🎯 <b>答對了！</b>'
              : subAns.result === 'slow'
              ? '⏳ <b>已標記為「想很久不熟」！</b>'
              : `💡 <b>標準正解：${correctOpt ? annotateRuby(correctOpt.text) : ''}</b>`}
          </div>
          <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;margin-bottom:8px;">
            ${subAns.result === 'ok' ? `
              <button type="button" class="btn btn-ghost btn-sm" data-group-slow-qid="${escapeHtml(subQ.id)}">
                ⏳ 雖然選對但想很久（點此標記）
              </button>
            ` : '<span></span>'}
          </div>
          <details class="parent-crib-sheet" ${subAns.result === 'bad' ? 'open' : ''}>
            <summary><span>📖 查看第 ${si + 1} 小題 4D 詳解與選項分析</span><span>展開 ▾</span></summary>
            <div style="margin-top:10px;">
              ${subQ.detail4D ? render4DExplanationHtml(subQ, options) : `
                ${expSteps ? `<div class="box steps"><h4>📖 選項逐一解析</h4><ol>${expSteps}</ol></div>` : ''}
                ${subQ.trap ? `<div class="box trap"><h4>⚠️ 小心陷阱提醒</h4><div>${annotateRuby(subQ.trap)}</div></div>` : ''}
              `}
            </div>
          </details>
        ` : ''}
      `;
    } else if (subQ.type === 'sentence') {
      const coach = subQ.sentenceCoach || { pattern: '', samples: [], selfCheck: [] };
      bodyHtml = `
        <div class="sub-q-text">${annotateRuby(stripStemNumber(subQ.question))}</div>
        ${coach.pattern ? `
          <div class="sentence-pattern-preview">
            <span class="sp-label">🧩 句型／寫法提示：</span>
            <div class="pattern-formula-strip">${renderSentencePatternFormula(coach)}</div>
          </div>
        ` : ''}
        ${isGroupRevealed ? `
          <div class="answer" style="margin-top:14px;">
            ${renderSentenceCoachBoxHtml(subQ, subAns)}
            ${subQ.detail4D ? render4DExplanationHtml(subQ) : ''}
            <div class="feedback">
              <p>這題你在紙上寫得怎麼樣？（點擊自評）</p>
              <div class="fb-row">
                <button type="button" class="fb ok ${subAns.result === 'ok' ? 'picked' : subAnswered ? 'dim' : ''}" data-group-fb-qid="${escapeHtml(subQ.id)}" data-fb="ok">
                  <span class="emo">👍</span><span>寫對了</span>
                </button>
                <button type="button" class="fb slow ${subAns.result === 'slow' ? 'picked' : subAnswered ? 'dim' : ''}" data-group-fb-qid="${escapeHtml(subQ.id)}" data-fb="slow">
                  <span class="emo">⏳</span><span>少標點或錯字</span>
                </button>
                <button type="button" class="fb bad ${subAns.result === 'bad' ? 'picked' : subAnswered ? 'dim' : ''}" data-group-fb-qid="${escapeHtml(subQ.id)}" data-fb="bad">
                  <span class="emo">❌</span><span>要重練</span>
                </button>
              </div>
            </div>
          </div>
        ` : ''}
      `;
    } else {
      const stemHtml = renderHandwritingStemHtml(subQ, isGroupRevealed, subAns.wrongBlanks || [], subQ.id);
      bodyHtml = `
        <div class="hw-stem-box font-kai">${stemHtml}</div>
        ${isGroupRevealed ? `
          <div class="answer" style="margin-top:14px;">
            <div class="box final">
              <h4>🎯 標準正解</h4>
              <div class="ans font-kai">${escapeHtml(subQ.correctAnswer || '')}</div>
            </div>
            ${subQ.detail4D ? render4DExplanationHtml(subQ) : ''}
            <div class="feedback">
              <div class="fb-row">
                <button type="button" class="fb ok ${subAns.result === 'ok' ? 'picked' : subAnswered ? 'dim' : ''}" data-group-fb-qid="${escapeHtml(subQ.id)}" data-fb="ok">
                  <span class="emo">👍</span><span>全對且熟練</span>
                </button>
                <button type="button" class="fb slow ${subAns.result === 'slow' ? 'picked' : subAnswered ? 'dim' : ''}" data-group-fb-qid="${escapeHtml(subQ.id)}" data-fb="slow">
                  <span class="emo">⏳</span><span>寫對想很久</span>
                </button>
                <button type="button" class="fb bad ${subAns.result === 'bad' ? 'picked' : subAnswered ? 'dim' : ''}" data-group-fb-qid="${escapeHtml(subQ.id)}" data-fb="bad">
                  <span class="emo">❌</span><span>我有寫錯字</span>
                </button>
              </div>
            </div>
          </div>
        ` : ''}
      `;
    }

    return `
      <div class="sub-q-card" data-sub-qid="${escapeHtml(subQ.id)}">
        <div class="sub-q-head">
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
            <span class="sub-q-num">第 ${si + 1} 小題（總第 ${globalNo} 題）</span>
            <span class="tag lv">${escapeHtml(subQ.category || getEffectiveBatch(subQ))}</span>
            ${subQ.code ? `<span class="tag code-badge">🏷️ ${escapeHtml(subQ.code)}</span>` : ''}
            ${renderLevelBadge(subQ)}
          </div>
          ${statusBadge}
        </div>
        ${bodyHtml}
      </div>
    `;
  }).join('');

  const unratedOpenCount = items.filter(it => it.type !== 'mcq' && !(state.answers[it.id] && state.answers[it.id].result)).length;

  return `
    ${group.passageText ? `
      <section class="passage-box">
        <div class="passage-box-head">
          <span class="passage-box-title">📖 ${escapeHtml(group.passageTitle || '閱讀短文')}</span>
          <span class="passage-count-pill">本篇共 ${items.length} 題（一併作答對答案）</span>
        </div>
        <div class="passage-box-body">${annotateRuby(group.passageText)}</div>
      </section>
    ` : ''}

    <div class="passage-sub-list">${subCardsHtml}</div>

    ${!isGroupRevealed ? `
      <div class="group-reveal-bar">
        <div class="muted" style="font-size:14px;font-weight:700;">
          ${mcqTotal > 0 ? `選擇題進度：已點選 <b>${mcqPicked} / ${mcqTotal}</b> 題（選擇後可自由更改，點擊下方按鈕一次對答案）` : '請依序完成上方所有小題後，點擊下方按鈕一次對答案！'}
        </div>
        <button type="button" class="btn btn-primary btn-lg btn-block" id="btn-reveal-group">
          👀 我全部作答完了，一併對答案！（共 ${items.length} 題）
        </button>
      </div>
    ` : `
      <div class="group-summary-banner">
        <span>🎯 本篇 ${items.length} 題已一併揭曉答案！${mcqTotal > 0 ? `（選擇題目前答對 ${okCount} 題${badCount > 0 ? `，需複習 ${badCount} 題` : ''}）` : ''}</span>
        ${unratedOpenCount > 0 ? `
          <button type="button" class="btn btn-primary btn-sm" id="btn-group-all-ok">
            ✨ 其餘 ${unratedOpenCount} 題寫作題皆寫對 👍
          </button>
        ` : ''}
      </div>
    `}
  `;
}

function bindPassageGroupQuizEvents(app, group, isGroupRevealed) {
  const items = group.items || [];

  app.querySelectorAll('[data-group-opt-qid]').forEach(btn => {
    btn.onclick = () => {
      if (isGroupRevealed) return;
      const qId = btn.getAttribute('data-group-opt-qid');
      const oIdx = parseInt(btn.getAttribute('data-opt-idx'), 10);
      const subQ = items.find(x => x.id === qId);
      if (!subQ) return;
      const options = state.optionOrders[subQ.id] || subQ.options || [];
      const chosen = options[oIdx];
      if (!chosen) return;
      state.answers[subQ.id] = {
        ...(state.answers[subQ.id] || {}),
        pendingOptIdx: oIdx,
        selectedOptionText: chosen.text,
        chosenOpt: chosen
      };
      renderQuizQuestion();
    };
  });

  const revealBtn = document.getElementById('btn-reveal-group');
  if (revealBtn) {
    revealBtn.onclick = () => {
      state.groupRevealed[group.passageId] = true;
      items.forEach(subQ => {
        const startTime = state.questionStartTimes[subQ.id] || Date.now();
        const durationSec = Math.max(1, Math.round((Date.now() - startTime) / 1000));
        if (subQ.type === 'mcq') {
          const prev = state.answers[subQ.id] || {};
          const options = state.optionOrders[subQ.id] || subQ.options || [];
          const chosen = prev.pendingOptIdx != null ? options[prev.pendingOptIdx] : null;
          if (chosen) {
            const resState = chosen.isCorrect ? 'ok' : 'bad';
            state.answers[subQ.id] = {
              ...prev,
              result: resState,
              selectedOptionText: chosen.text,
              chosenOpt: chosen,
              revealed: true
            };
            recordQuizAnswer(subQ, resState, chosen.text, chosen, durationSec);
          } else {
            state.answers[subQ.id] = {
              ...prev,
              result: 'bad',
              selectedOptionText: '未作答',
              chosenOpt: null,
              revealed: true
            };
            recordQuizAnswer(subQ, 'bad', '未作答', null, durationSec);
          }
        } else {
          state.answers[subQ.id] = {
            ...(state.answers[subQ.id] || {}),
            revealed: true
          };
        }
      });
      renderQuizQuestion();
    };
  }

  app.querySelectorAll('[data-group-slow-qid]').forEach(btn => {
    btn.onclick = () => {
      const qId = btn.getAttribute('data-group-slow-qid');
      const subQ = items.find(x => x.id === qId);
      if (!subQ || !state.answers[qId]) return;
      state.answers[qId].result = 'slow';
      const chosen = state.answers[qId].chosenOpt || null;
      const startTime = state.questionStartTimes[qId] || Date.now();
      const durationSec = Math.max(1, Math.round((Date.now() - startTime) / 1000));
      recordQuizAnswer(subQ, 'slow', state.answers[qId].selectedOptionText + ' (想很久)', chosen, durationSec);
      renderQuizQuestion();
    };
  });

  app.querySelectorAll('[data-hw-blank]').forEach(el => {
    el.onclick = () => {
      const bIdx = parseInt(el.getAttribute('data-hw-blank'), 10);
      const qId = el.getAttribute('data-hw-qid');
      const subQ = items.find(x => x.id === qId);
      if (!subQ) return;
      const curAns = state.answers[qId] || { revealed: true, wrongBlanks: [] };
      if (!curAns.revealed && !isGroupRevealed) return;
      const arr = curAns.wrongBlanks || [];
      const p = arr.indexOf(bIdx);
      if (p >= 0) arr.splice(p, 1);
      else arr.push(bIdx);
      curAns.wrongBlanks = arr;
      curAns.revealed = true;
      state.answers[qId] = curAns;
      renderQuizQuestion();
    };
  });

  app.querySelectorAll('[data-sc-qid]').forEach(inp => {
    inp.onchange = () => {
      const qId = inp.getAttribute('data-sc-qid');
      const cIdx = parseInt(inp.getAttribute('data-selfcheck-input'), 10);
      const curAns = state.answers[qId] || { revealed: true, checkedSteps: [] };
      const arr = Array.isArray(curAns.checkedSteps) ? [...curAns.checkedSteps] : [];
      if (inp.checked && !arr.includes(cIdx)) arr.push(cIdx);
      else if (!inp.checked) {
        const p = arr.indexOf(cIdx);
        if (p >= 0) arr.splice(p, 1);
      }
      curAns.checkedSteps = arr;
      state.answers[qId] = curAns;
      renderQuizQuestion();
    };
  });

  app.querySelectorAll('[data-group-fb-qid]').forEach(btn => {
    btn.onclick = () => {
      const qId = btn.getAttribute('data-group-fb-qid');
      const val = btn.getAttribute('data-fb');
      const subQ = items.find(x => x.id === qId);
      if (!subQ) return;
      const curAns = state.answers[qId] || { revealed: true, wrongBlanks: [], checkedSteps: [] };
      curAns.revealed = true;
      curAns.result = val;
      state.answers[qId] = curAns;

      let desc = val === 'ok' ? '👍 全對且熟練' : val === 'slow' ? '⏳ 寫對但想很久' : '❌ 我有寫錯';
      if (subQ.type === 'handwriting' && val === 'bad' && curAns.wrongBlanks && curAns.wrongBlanks.length > 0) {
        const blanks = parseHandwritingBlanks(subQ.question);
        const missed = curAns.wrongBlanks.map(i => blanks[i] ? `${blanks[i].prompt}➔${blanks[i].answer}` : '').filter(Boolean);
        desc = `❌ 寫錯：${missed.join('、')}`;
      }
      const startTime = state.questionStartTimes[qId] || Date.now();
      const durationSec = Math.max(1, Math.round((Date.now() - startTime) / 1000));
      recordQuizAnswer(subQ, val, desc, null, durationSec);
      renderQuizQuestion();
    };
  });

  const allOkBtn = document.getElementById('btn-group-all-ok');
  if (allOkBtn) {
    allOkBtn.onclick = () => {
      items.forEach(subQ => {
        if (subQ.type === 'mcq') return;
        const curAns = state.answers[subQ.id] || { revealed: true };
        if (curAns.result) return;
        curAns.revealed = true;
        curAns.result = 'ok';
        state.answers[subQ.id] = curAns;
        const startTime = state.questionStartTimes[subQ.id] || Date.now();
        const durationSec = Math.max(1, Math.round((Date.now() - startTime) / 1000));
        recordQuizAnswer(subQ, 'ok', '👍 全對且熟練', null, durationSec);
      });
      renderQuizQuestion();
      showToast('✅ 已將本篇未評分段落一鍵標記為全對！');
    };
  }
}

function renderQuizQuestion() {
  const total = state.quizQuestions.length;
  const idx = state.quizIndex;
  const q = state.quizQuestions[idx];
  if (!q) return;

  const group = getActivePassageGroup(state.quizQuestions, idx);
  const activeIdx = group.isGroup ? group.startIdx : idx;

  if (state.quizMode === 'unit' && state.currentUnitId) {
    const curSch = isExamUnitId(state.currentUnitId) ? getSelectedSchool(state.currentUnitId) : 'ALL';
    const saveKey = curSch !== 'ALL' ? `${state.currentUnitId}_${curSch}` : state.currentUnitId;
    saveUnitProgress(saveKey, activeIdx);
  } else if (state.quizMode === 'topic' && state.currentTopicId) {
    saveUnitProgress(`TOPIC_${state.currentTopicId}`, activeIdx);
  }

  group.items.forEach(it => {
    if (!state.questionStartTimes[it.id]) {
      state.questionStartTimes[it.id] = Date.now();
    }
  });

  const cur = (group.isGroup ? group.endIdx : idx) + 1;
  const pct = Math.round((cur / total) * 100);
  const ans = state.answers[q.id] || {};
  const isAnswered = group.isGroup
    ? group.items.every(it => !!(state.answers[it.id] && state.answers[it.id].result))
    : !!ans.result;
  const isGroupRevealed = group.isGroup && !!(
    state.groupRevealed[group.passageId] ||
    group.items.every(it => !!(state.answers[it.id] && (state.answers[it.id].revealed || state.answers[it.id].result)))
  );
  const inImgMode = !!state.imgModeQuestions[q.id];

  let schoolTabsHtml = '';
  if (state.quizMode === 'unit' && isExamUnitId(state.currentUnitId)) {
    const schools = getExamSchoolsList(state.currentUnitId);
    const activeSch = getSelectedSchool(state.currentUnitId);
    schoolTabsHtml = `
      <div class="exam-school-tabs-wrap">
        <div class="exam-tabs-header">
          <span class="exam-tabs-title">🏫 切換期末學校試卷：</span>
        </div>
        <div class="exam-school-tabs">
          ${schools.map(s => `
            <button type="button" class="school-tab-btn ${activeSch === s.id ? 'active' : ''}" data-school-tab="${escapeHtml(s.id)}">
              <span>${escapeHtml(s.shortName)}</span>
              <span class="badge-cnt">${s.count}</span>
            </button>
          `).join('')}
        </div>
      </div>
    `;
  }

  const resumeBarHtml = (state.resumeTargetIdx && activeIdx === 0) ? `
    <div class="resume-hint-bar">
      <span>📌 上次練習記錄進行到 <b>第 ${state.resumeTargetIdx + 1} 題</b></span>
      <button type="button" class="btn-jump-resume" id="btn-resume-jump" data-resume-idx="${state.resumeTargetIdx}">
        👉 直接跳轉至第 ${state.resumeTargetIdx + 1} 題
      </button>
    </div>
  ` : '';

  const ecMap = getErrorCounts();
  const ccMap = getCorrectCounts();

  const drawerBtnsHtml = state.quizQuestions.map((item, i) => {
    const curCls = i === idx ? 'current' : '';
    const grpCls = (group.isGroup && i >= group.startIdx && i <= group.endIdx) ? 'current-group' : '';
    const errCnt = ecMap[item.id] || 0;
    const okCnt = ccMap[item.id] || 0;
    const netErr = errCnt - okCnt;

    let heatCls = 'heat-none';
    if (errCnt > 0 || okCnt > 0) {
      if (netErr >= 3) heatCls = 'heat-bad-heavy';
      else if (netErr >= 2) heatCls = 'heat-bad-mid';
      else if (netErr >= 1) heatCls = 'heat-bad-light';
      else if (netErr === 0) heatCls = 'heat-tie';
      else if (netErr <= -3) heatCls = 'heat-ok-heavy';
      else if (netErr <= -1) heatCls = 'heat-ok-light';
    }

    return `
      <button type="button" class="drawer-q-btn ${heatCls} ${grpCls} ${curCls}" data-jump-idx="${i}" title="第 ${i + 1} 題：答對 ${okCnt} 次 · 答錯 ${errCnt} 次 (淨錯 ${netErr})">
        ${okCnt > 0 ? `<span class="q-badge-ok">${okCnt}</span>` : ''}
        ${errCnt > 0 ? `<span class="q-badge-bad">${errCnt}</span>` : ''}
        <span class="q-num-center">${i + 1}</span>
      </button>
    `;
  }).join('');

  const qImgHtml = (q.image || q.questionImage) ? `
    <div class="q-question-img-wrap" id="q-question-img-wrap" title="點擊放大檢視題目附圖">
      <img src="${escapeHtml((q.image || q.questionImage))}" alt="題目附圖" class="q-question-img">
      <span class="crop-zoom-hint">🔍 點擊放大</span>
    </div>
  ` : '';

  let questionContentHtml = '';

  if (group.isGroup) {
    questionContentHtml = renderPassageGroupQuizHtml(group, isGroupRevealed);
  } else if (q.type === 'handwriting') {
    const isRevealed = !!ans.revealed;
    const wrongBlanks = ans.wrongBlanks || [];
    const stemHtml = renderHandwritingStemHtml(q, isRevealed, wrongBlanks);
    const coachChars = [];
    if (window.G1StrokeCoach && window.G1StrokeData) {
      const seenC = new Set();
      (Array.isArray(q.charGrid) ? q.charGrid : []).forEach(it => {
        if (it && it.char && !seenC.has(it.char) && window.G1StrokeData.hasChar(it.char)) {
          seenC.add(it.char);
          coachChars.push(it.char);
        }
      });
      if (coachChars.length === 0 && q.correctAnswer) {
        for (const c of String(q.correctAnswer)) {
          if (window.G1StrokeData.hasChar(c) && !seenC.has(c)) {
            seenC.add(c);
            coachChars.push(c);
          }
        }
      }
    }
    const strokeCoachHtml = (window.G1StrokeCoach && coachChars.length > 0)
      ? `<div class="box stroke-coach-section">
           <h4>✍️ 台灣教育部標準筆順教練（點「▶️ 動畫」或「✍️ 我要試寫」檢查筆順與方向）</h4>
           ${coachChars.slice(0, 4).map(c => window.G1StrokeCoach.renderStrokeCoach(c)).join('')}
         </div>`
      : '';
    const charGridHtml = (window.G1CharGrid && Array.isArray(q.charGrid) && q.charGrid.length > 0)
      ? `<div class="box char-grid-section">
           <h4>📐 生字大型田字格＆部件・筆順重點</h4>
           ${window.G1CharGrid.renderCharCardList(q.charGrid)}
           ${strokeCoachHtml}
         </div>`
      : (strokeCoachHtml ? `<div class="box char-grid-section">${strokeCoachHtml}</div>` : '');

    questionContentHtml = `
      <div class="paper-hint">
        <span>✍️</span>
        <span>請先拿紙和筆寫出國字或注音（沒學過的字可先寫注音），再點擊下方「對答案」（揭曉後可展開教育部筆順教練與試寫！）。</span>
      </div>

      <div class="hw-stem-box font-kai">
        ${stemHtml}
      </div>

      ${qImgHtml}

      ${!isRevealed ? `
        <div class="reveal">
          <button type="button" class="btn btn-primary btn-lg btn-block" id="btn-show-answer">
            👀 我寫好了，對答案！
          </button>
        </div>
      ` : `
      <div class="answer" id="answer-area">
        <div class="box final">
          <h4>🎯 標準正解（點擊上方字框可切換 ✅/❌）</h4>
          <div class="ans font-kai">${escapeHtml(q.correctAnswer || '')}</div>
        </div>

        ${charGridHtml}

        ${q.detail4D ? render4DExplanationHtml(q) : `
          ${q.explanation ? `<div class="box insight"><h4>💡 字詞解析與記憶重點</h4><div>${annotateRuby(q.explanation)}</div></div>` : ''}
          ${q.trap ? `<div class="box trap"><h4>⚠️ 常犯錯誤提醒</h4><div>${annotateRuby(q.trap)}</div></div>` : ''}
        `}

        <div class="feedback">
          <p>這題你在紙上寫對了嗎？（點擊後自動記錄）</p>
          <div class="fb-row">
            <button type="button" class="fb ok ${ans.result === 'ok' ? 'picked' : isAnswered ? 'dim' : ''}" data-fb="ok">
              <span class="emo">👍</span>
              <span>全對且熟練</span>
              <small>秒殺移出錯題</small>
            </button>
            <button type="button" class="fb slow ${ans.result === 'slow' ? 'picked' : isAnswered ? 'dim' : ''}" data-fb="slow">
              <span class="emo">⏳</span>
              <span>寫對但想很久</span>
              <small>標記待複習</small>
            </button>
            <button type="button" class="fb bad ${ans.result === 'bad' ? 'picked' : isAnswered ? 'dim' : ''}" data-fb="bad">
              <span class="emo">❌</span>
              <span>我有寫錯字</span>
              <small>加入錯題本</small>
            </button>
          </div>
        </div>
      </div>
      `}
    `;
  } else if (q.type === 'sentence') {
    const isRevealed = !!ans.revealed;
    const coach = q.sentenceCoach || { pattern: '', samples: [], selfCheck: [] };

    questionContentHtml = `
      <div class="paper-hint">
        <span>📝</span>
        <span>請準備紙和筆寫出句子／短語（✏️ 沒學過的字可以寫注音），寫完再點擊下方「看範句對答案」！</span>
      </div>

      <div class="q-text">${annotateRuby(stripStemNumber(q.question))}</div>

      ${coach.pattern ? `
        <div class="sentence-pattern-preview">
          <span class="sp-label">🧩 句型骨架提示：</span>
          <div class="pattern-formula-strip">${renderSentencePatternFormula(coach)}</div>
        </div>
      ` : ''}

      ${qImgHtml}

      ${!isRevealed ? `
        <div class="reveal">
          <button type="button" class="btn btn-primary btn-lg btn-block" id="btn-show-answer">
            👀 我寫好了，看範句對答案！
          </button>
        </div>
      ` : `
      <div class="answer" id="answer-area">
        ${renderSentenceCoachBoxHtml(q, ans)}

        ${q.detail4D ? render4DExplanationHtml(q) : ''}

        <div class="feedback">
          <p>比對範句和小老師 3 關卡後，你寫得怎麼樣呢？</p>
          <div class="fb-row">
            <button type="button" class="fb ok ${ans.result === 'ok' ? 'picked' : isAnswered ? 'dim' : ''}" data-fb="ok">
              <span class="emo">👍</span>
              <span>寫對了</span>
              <small>句型字詞標點全對</small>
            </button>
            <button type="button" class="fb slow ${ans.result === 'slow' ? 'picked' : isAnswered ? 'dim' : ''}" data-fb="slow">
              <span class="emo">⏳</span>
              <span>少標點或錯字</span>
              <small>小地方再注意</small>
            </button>
            <button type="button" class="fb bad ${ans.result === 'bad' ? 'picked' : isAnswered ? 'dim' : ''}" data-fb="bad">
              <span class="emo">❌</span>
              <span>要重練</span>
              <small>加入錯題本多練</small>
            </button>
          </div>
        </div>
      </div>
      `}
    `;
  } else {
    // 選擇題 (MCQ)
    const options = state.optionOrders[q.id] || q.options || [];
    const letters = ['A', 'B', 'C', 'D'];
    const correctOpt = options.find(o => o.isCorrect);
    const maskTargets = buildMaskTargets(q, isAnswered);
    const suppressOptionRuby = isPhoneticQuestion(q);

    const optsGridHtml = options.map((opt, oIdx) => {
      let stateCls = '';
      if (isAnswered) {
        if (opt.isCorrect) stateCls = 'opt-correct';
        else if (ans.selectedOptionText === opt.text && !opt.isCorrect) stateCls = 'opt-wrong';
        else stateCls = 'opt-dim';
      }
      const badge = opt.label || letters[oIdx] || (oIdx + 1);
      const optHtml = suppressOptionRuby
        ? escapeHtml(opt.text)
        : annotateRuby(opt.text, { maskTargets: isAnswered ? [] : maskTargets });

      return `
        <button type="button" class="opt-btn ${stateCls}" data-opt-idx="${oIdx}" ${isAnswered ? 'disabled' : ''}>
          <span class="opt-letter">${escapeHtml(badge)}</span>
          <span class="opt-text">${optHtml}</span>
        </button>
      `;
    }).join('');

    const expSteps = options.map((opt, oIdx) => {
      if (!opt.explanation) return '';
      const mark = opt.isCorrect ? '✅' : '❌';
      const badge = opt.label || letters[oIdx] || (oIdx + 1);
      return `<li><b>(${escapeHtml(badge)}) ${annotateRuby(opt.text)}</b>：${mark} ${annotateRuby(opt.explanation)}</li>`;
    }).filter(Boolean).join('');

    questionContentHtml = `
      <div class="q-text">${annotateRuby(stripStemNumber(q.question), { suppressBrackets: true, maskTargets })}</div>

      ${qImgHtml}

      <div class="options-grid ${options.length > 4 ? 'multi-opts' : ''}">
        ${optsGridHtml}
      </div>

      ${isAnswered ? `
      <div id="mental-feedback-alert" class="mental-feedback-alert ${ans.result === 'ok' ? 'ok' : 'bad'}">
        ${ans.result === 'ok'
          ? '🎯 <b>答對了！觀念好清楚！</b>'
          : ans.result === 'slow'
          ? '⏳ <b>已標記為「想很久不熟」，考前會再幫你複習！</b>'
          : '💡 <b>差一點點！快看下方的圖解和口訣：</b>'}
      </div>

      <div class="answer" id="answer-area">
        <div class="box final" style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px;">
          <div>
            <h4>🎯 標準正解</h4>
            <div class="ans">${correctOpt ? annotateRuby(correctOpt.text) : ''}</div>
          </div>
          ${ans.result === 'ok' ? `
            <button type="button" class="btn btn-ghost btn-sm" id="btn-mark-slow">
              ⏳ 雖然選對但想很久（點此標記）
            </button>
          ` : ''}
        </div>

        ${q.detail4D ? render4DExplanationHtml(q, options) : `
          ${expSteps ? `<div class="box steps"><h4>📖 選項逐一解析</h4><ol>${expSteps}</ol></div>` : ''}
          ${q.trap ? `<div class="box trap"><h4>⚠️ 小心陷阱提醒</h4><div>${annotateRuby(q.trap)}</div></div>` : ''}
        `}
      </div>
      ` : ''}
    `;
  }

  const countLabel = (group.isGroup && group.items.length > 1)
    ? `🔢 第 ${group.startIdx + 1}~${group.endIdx + 1} / ${total} 題 ▾`
    : `🔢 第 ${cur} / ${total} 題 ▾`;
  const isAtStart = group.startIdx === 0;
  const isAtEnd = group.endIdx === total - 1;

  const app = document.getElementById('app');
  app.innerHTML = `
    <div class="view quiz">
      ${schoolTabsHtml}
      ${resumeBarHtml}

      <div class="quiz-head">
        <div class="quiz-nav-left">
          <button type="button" class="btn btn-ghost btn-sm" id="btn-quit-quiz">← 返回</button>
          <span class="crumb">${escapeHtml(state.quizTitle)}</span>
        </div>
        <div class="progress"><i style="width: ${pct}%"></i></div>
        <div style="display:flex;align-items:center;gap:8px;">
          <button type="button" class="btn btn-ghost btn-sm" id="btn-prev-q-top" ${isAtStart ? 'disabled' : ''}>← 上一題</button>
          <button type="button" class="count-badge-btn" id="btn-toggle-drawer" title="展開題號速跳盤">
            ${countLabel}
          </button>
          <button type="button" class="btn btn-ghost btn-sm" id="btn-next-q-top">
            ${isAtEnd ? '結算 🏁' : '下一題 →'}
          </button>
        </div>
      </div>

      <div id="quiz-grid-drawer" class="quiz-grid-drawer" style="display: none;">
        <div class="grid-drawer-head">
          <div class="drawer-legend-bar">
            <span class="leg-item"><b class="leg-dot ok"></b> 綠小字=答對次數</span>
            <span class="leg-item"><b class="leg-dot bad"></b> 紅小字=答錯次數</span>
            <span class="leg-item"><b class="leg-dot red-shade"></b> 底色越紅代表錯越多</span>
          </div>
          <button type="button" class="btn-close-drawer" id="btn-close-drawer">✕</button>
        </div>
        <div class="drawer-q-grid">${drawerBtnsHtml}</div>
      </div>

      <article class="glass q-card">
        <div class="q-top-action-bar">
          <div class="q-tags" style="margin-bottom:0;">
            <span class="tag">${escapeHtml(LESSONS.find(x => x.id === q.lessonId)?.title || q.lessonId)}</span>
            ${(q.lessonId === 'EXAM_FINAL' && Array.isArray(q.lessonRefs) && q.lessonRefs.length > 0) ? `<span class="tag">📖 ${escapeHtml(LESSONS.find(x => x.id === q.lessonRefs[0])?.shortTitle || q.lessonRefs[0])}</span>` : ''}
            ${q.school ? `<span class="tag exam-badge">🏫 ${escapeHtml(q.school)}</span>` : ''}
            ${(Array.isArray(q.alsoInSchools) && q.alsoInSchools.length > 0) ? `<span class="also-in-schools-badge" title="亦曾出現於：${escapeHtml(q.alsoInSchools.join('、'))}">🔥 ${q.alsoInSchools.length + 1} 校常考</span>` : ''}
            ${(window.G1TTS && window.G1TTS.isSupported()) ? `<button type="button" class="tts-btn" id="btn-tts-speak" title="念題目給我聽">🔊 念題目</button>` : ''}
            <span class="tag lv">${escapeHtml(group.isGroup && group.items.length > 1 ? `共文題組 (${group.items.length}題)` : (q.category || getEffectiveBatch(q)))}</span>
            ${!group.isGroup && q.code ? `<span class="tag code-badge" title="知識點分類代碼">🏷️ ${escapeHtml(q.code)}</span>` : ''}
            ${!group.isGroup ? renderLevelBadge(q) : ''}
            ${!group.isGroup ? `<span class="stars">${'★'.repeat(q.difficulty || 2)}</span>` : ''}
          </div>
          ${q.examPageImage ? `
            <button type="button" class="btn-crop-toggle ${inImgMode ? 'active' : ''}" id="btn-crop-toggle">
              ${inImgMode ? '📝 返回文字題目' : '📷 查看考卷原圖'}
            </button>
          ` : ''}
        </div>

        ${q.examPageImage ? `
          <div id="crop-image-container" class="crop-image-container" style="display: ${inImgMode ? 'block' : 'none'};">
            <div class="crop-img-wrap" id="crop-img-wrap">
              <img src="${escapeHtml(q.examPageImage)}" alt="考卷原圖" class="exam-crop-img">
              <span class="crop-zoom-hint">🔍 點擊全螢幕放大</span>
            </div>
          </div>
        ` : ''}

        <div id="q-content" style="display: ${inImgMode ? 'none' : 'block'}; margin-top: 10px;">
          ${questionContentHtml}
        </div>

        <div class="quiz-bottom-nav" style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;">
          <div style="display:flex;gap:8px;">
            <button type="button" class="btn btn-ghost" id="btn-prev-q" ${isAtStart ? 'disabled' : ''}>← 上一題</button>
            <button type="button" class="btn btn-ghost" id="btn-bottom-drawer">🔢 題號盤</button>
          </div>
          <button type="button" class="btn ${isAnswered ? 'btn-primary btn-lg' : 'btn-ghost'}" id="btn-next-q">
            ${isAtEnd ? '完成測驗並結算 🏁' : isAnswered ? '進入下一題 →' : '跳過，看下一題 →'}
          </button>
        </div>
      </article>
    </div>
  `;

  document.getElementById('btn-quit-quiz').onclick = () => renderDashboardView();
  const handlePrev = () => {
    if (group.startIdx > 0) {
      const prevGrp = getActivePassageGroup(state.quizQuestions, group.startIdx - 1);
      state.quizIndex = prevGrp.startIdx;
      renderQuizQuestion();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };
  const handleNext = () => {
    if (group.endIdx < state.quizQuestions.length - 1) {
      state.quizIndex = group.endIdx + 1;
      renderQuizQuestion();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } else {
      finishQuiz();
    }
  };
  document.getElementById('btn-prev-q-top').onclick = handlePrev;
  document.getElementById('btn-prev-q').onclick = handlePrev;
  document.getElementById('btn-next-q-top').onclick = handleNext;
  document.getElementById('btn-next-q').onclick = handleNext;

  const toggleDrawer = () => {
    const d = document.getElementById('quiz-grid-drawer');
    if (d) d.style.display = d.style.display === 'none' ? 'block' : 'none';
  };
  document.getElementById('btn-toggle-drawer').onclick = toggleDrawer;
  document.getElementById('btn-bottom-drawer').onclick = toggleDrawer;
  document.getElementById('btn-close-drawer').onclick = toggleDrawer;

  app.querySelectorAll('[data-jump-idx]').forEach(btn => {
    btn.onclick = () => {
      state.quizIndex = parseInt(btn.getAttribute('data-jump-idx'), 10);
      renderQuizQuestion();
    };
  });

  const resumeBtn = document.getElementById('btn-resume-jump');
  if (resumeBtn) {
    resumeBtn.onclick = () => {
      const target = parseInt(resumeBtn.getAttribute('data-resume-idx'), 10);
      state.resumeTargetIdx = null;
      state.quizIndex = target;
      renderQuizQuestion();
    };
  }

  app.querySelectorAll('[data-school-tab]').forEach(btn => {
    btn.onclick = () => {
      const targetSch = btn.getAttribute('data-school-tab');
      if (getSelectedSchool(state.currentUnitId) === targetSch) return;
      startQuiz('unit', state.currentUnitId, targetSch);
    };
  });

  const cropToggle = document.getElementById('btn-crop-toggle');
  if (cropToggle) {
    cropToggle.onclick = () => {
      state.imgModeQuestions[q.id] = !state.imgModeQuestions[q.id];
      renderQuizQuestion();
    };
  }
  const cropWrap = document.getElementById('crop-img-wrap');
  if (cropWrap) {
    cropWrap.onclick = () => openLightbox(q.examPageImage, `${q.school || '段考'} - 原始考卷檢視`);
  }
  const qImgWrap = document.getElementById('q-question-img-wrap');
  if (qImgWrap) {
    qImgWrap.onclick = () => openLightbox((q.image || q.questionImage), `${q.school || '題目'} - 題目附圖檢視`);
  }

  const ttsBtn = document.getElementById('btn-tts-speak');
  if (ttsBtn && window.G1TTS) {
    ttsBtn.onclick = () => {
      const qContentEl = document.getElementById('q-content');
      window.G1TTS.speak(qContentEl || stripStemNumber(q.question), ttsBtn);
    };
  }
  if (window.G1StrokeCoach && typeof window.G1StrokeCoach.mountStrokeCoaches === 'function') {
    window.G1StrokeCoach.mountStrokeCoaches(app);
  }
  if (group.isGroup) {
    bindPassageGroupQuizEvents(app, group, isGroupRevealed);
  } else if (q.type === 'handwriting') {
    const showBtn = document.getElementById('btn-show-answer');
    if (showBtn) {
      showBtn.onclick = () => {
        state.answers[q.id] = { ...(state.answers[q.id] || {}), revealed: true, wrongBlanks: [] };
        renderQuizQuestion();
      };
    }

    app.querySelectorAll('[data-hw-blank]').forEach(el => {
      el.onclick = () => {
        const bIdx = parseInt(el.getAttribute('data-hw-blank'), 10);
        const curAns = state.answers[q.id] || { revealed: false, wrongBlanks: [] };
        if (!curAns.revealed) {
          curAns.revealed = true;
          state.answers[q.id] = curAns;
          renderQuizQuestion();
          return;
        }
        const arr = curAns.wrongBlanks || [];
        const p = arr.indexOf(bIdx);
        if (p >= 0) arr.splice(p, 1);
        else arr.push(bIdx);
        curAns.wrongBlanks = arr;
        state.answers[q.id] = curAns;
        renderQuizQuestion();
      };
    });

    app.querySelectorAll('[data-fb]').forEach(btn => {
      btn.onclick = () => {
        const val = btn.getAttribute('data-fb');
        const curAns = state.answers[q.id] || { revealed: true, wrongBlanks: [] };
        curAns.revealed = true;
        curAns.result = val;
        state.answers[q.id] = curAns;

        const blanks = parseHandwritingBlanks(q.question);
        let desc = val === 'ok' ? '👍 全對且熟練' : val === 'slow' ? '⏳ 寫對但想很久' : '❌ 我有寫錯字';
        if (val === 'bad' && curAns.wrongBlanks && curAns.wrongBlanks.length > 0) {
          const missed = curAns.wrongBlanks.map(i => blanks[i] ? `${blanks[i].prompt}➔${blanks[i].answer}` : '').filter(Boolean);
          desc = `❌ 寫錯：${missed.join('、')}`;
        }
        const startTime = state.questionStartTimes[q.id] || Date.now();
        const durationSec = Math.max(1, Math.round((Date.now() - startTime) / 1000));
        recordQuizAnswer(q, val, desc, null, durationSec);
        renderQuizQuestion();
      };
    });
  } else if (q.type === 'sentence') {
    const showBtn = document.getElementById('btn-show-answer');
    if (showBtn) {
      showBtn.onclick = () => {
        state.answers[q.id] = { ...(state.answers[q.id] || {}), revealed: true, checkedSteps: [] };
        renderQuizQuestion();
      };
    }

    app.querySelectorAll('[data-selfcheck-input]').forEach(inp => {
      inp.onchange = () => {
        const cIdx = parseInt(inp.getAttribute('data-selfcheck-input'), 10);
        const curAns = state.answers[q.id] || { revealed: true, checkedSteps: [] };
        const arr = Array.isArray(curAns.checkedSteps) ? [...curAns.checkedSteps] : [];
        if (inp.checked && !arr.includes(cIdx)) arr.push(cIdx);
        else if (!inp.checked) {
          const p = arr.indexOf(cIdx);
          if (p >= 0) arr.splice(p, 1);
        }
        curAns.checkedSteps = arr;
        state.answers[q.id] = curAns;
        renderQuizQuestion();
      };
    });

    app.querySelectorAll('[data-fb]').forEach(btn => {
      btn.onclick = () => {
        const val = btn.getAttribute('data-fb');
        const curAns = state.answers[q.id] || { revealed: true, checkedSteps: [] };
        curAns.revealed = true;
        curAns.result = val;
        state.answers[q.id] = curAns;
        const desc = val === 'ok' ? '👍 造句寫對了' : val === 'slow' ? '⏳ 少標點或錯字' : '❌ 造句要重練';
        const startTime = state.questionStartTimes[q.id] || Date.now();
        const durationSec = Math.max(1, Math.round((Date.now() - startTime) / 1000));
        recordQuizAnswer(q, val, desc, null, durationSec);
        renderQuizQuestion();
      };
    });
  } else {
    const options = state.optionOrders[q.id] || q.options || [];
    app.querySelectorAll('.opt-btn').forEach(btn => {
      btn.onclick = () => {
        const oIdx = parseInt(btn.getAttribute('data-opt-idx'), 10);
        const chosen = options[oIdx];
        if (!chosen) return;
        const resState = chosen.isCorrect ? 'ok' : 'bad';
        state.answers[q.id] = {
          result: resState,
          selectedOptionText: chosen.text,
          chosenOpt: chosen,
          revealed: true
        };
        const startTime = state.questionStartTimes[q.id] || Date.now();
        const durationSec = Math.max(1, Math.round((Date.now() - startTime) / 1000));
        recordQuizAnswer(q, resState, chosen.text, chosen, durationSec);
        renderQuizQuestion();
      };
    });

    const slowBtn = document.getElementById('btn-mark-slow');
    if (slowBtn) {
      slowBtn.onclick = () => {
        if (!state.answers[q.id]) return;
        state.answers[q.id].result = 'slow';
        const chosen = state.answers[q.id].chosenOpt || null;
        const startTime = state.questionStartTimes[q.id] || Date.now();
        const durationSec = Math.max(1, Math.round((Date.now() - startTime) / 1000));
        recordQuizAnswer(q, 'slow', state.answers[q.id].selectedOptionText + ' (想很久)', chosen, durationSec);
        renderQuizQuestion();
      };
    }
  }
}

// ============================================================================
// 8. 場次結算 (Result View)
// ============================================================================
function finishQuiz() {
  const testTotal = state.quizQuestions.length;
  const answeredList = Object.values(state.answers).filter(a => a && a.result);
  const answeredTotal = answeredList.length;

  if (answeredTotal === 0) {
    showToast('本場次尚未作答任何題目，已返回首頁');
    renderDashboardView();
    return;
  }

  const okCnt = answeredList.filter(a => a.result === 'ok').length;
  const slowCnt = answeredList.filter(a => a.result === 'slow').length;
  const badCnt = answeredList.filter(a => a.result === 'bad').length;
  const skippedCnt = Math.max(0, testTotal - answeredTotal);
  const score = Math.round(((okCnt + slowCnt) / testTotal) * 100);

  const sessionSnapshot = {
    date: new Date().toLocaleString('zh-TW', { timeZone: 'Asia/Taipei' }),
    title: state.quizTitle,
    mode: state.quizMode,
    unitId: state.currentUnitId,
    total: testTotal,
    answeredTotal,
    skippedCnt,
    okCnt,
    slowCnt,
    badCnt,
    score,
    questions: [...state.quizQuestions],
    answersMap: JSON.parse(JSON.stringify(state.answers))
  };
  state.lastFinishedSession = sessionSnapshot;

  const fh = getFullHistory();
  fh.unshift({
    date: sessionSnapshot.date,
    title: sessionSnapshot.title,
    score,
    total: testTotal,
    okCnt,
    slowCnt,
    badCnt,
    details: [...state.sessionHistory]
  });
  saveFullHistory(fh.slice(0, 50));
  scheduleCloudPush();

  const reviewItemsHtml = state.quizQuestions.map((q, idx) => {
    const a = state.answers[q.id];
    const u = LESSONS.find(x => x.id === q.lessonId) || { title: q.lessonId };
    const isAnswered = !!(a && a.result);
    const isOk = a && a.result === 'ok';
    const isSlow = a && a.result === 'slow';
    const correctAns = getQuestionRefAnswer(q);
    const expText = (q.detail4D && q.detail4D.insight)
      ? q.detail4D.insight
      : q.type === 'mcq'
        ? (q.options.find(o => o.isCorrect)?.explanation || '')
        : (q.explanation || '');

    const statusTag = !isAnswered
      ? '<span class="tag" style="background:#f1f5f9; color:#64748b; font-weight:700;">⚪ 未作答 (已跳過)</span>'
      : isOk
      ? '<span class="tag ok">✅ 熟練過關</span>'
      : isSlow
      ? '<span class="tag" style="background:#eef2ff; color:#3730a3; font-weight:700;">⏳ 再複習</span>'
      : '<span class="tag bad">❌ 答錯入庫</span>';

    let userChoiceLabel = '⚪ 本題跳過未作答';
    if (isAnswered) {
      if (q.type === 'handwriting') {
        userChoiceLabel = isOk ? '👍 全寫對且熟練' : isSlow ? '⏳ 寫對但想很久' : '❌ 我有寫錯字';
      } else if (q.type === 'sentence') {
        userChoiceLabel = isOk ? '👍 寫對了' : isSlow ? '⏳ 少標點或錯字' : '❌ 要重練';
      } else {
        userChoiceLabel = a.selectedOptionText || '';
      }
    }

    return `
      <div class="review-item ${!isAnswered ? 'skipped' : a.result}">
        <div class="review-item-head">
          <div class="review-item-meta">
            <span class="review-q-num">第 ${idx + 1} 題</span>
            <span class="tag">${escapeHtml(u.title)}</span>
            <span class="tag lv">${escapeHtml(q.category || getEffectiveBatch(q))}</span>
            ${q.code ? `<span class="tag code-badge">🏷️ ${escapeHtml(q.code)}</span>` : ''}
            ${statusTag}
          </div>
          <button type="button" class="btn btn-ghost btn-sm btn-toggle-detail" data-target="detail-${idx}">
            📖 看詳解 ▾
          </button>
        </div>

        <div class="review-q-text">${annotateRuby(formatPlainStem(q.question))}</div>
        ${(q.image || q.questionImage) ? `<div style="margin:8px 0;"><img src="${escapeHtml((q.image || q.questionImage))}" alt="題目附圖" style="max-width:340px;max-height:180px;border-radius:8px;border:1px solid #e2e8f0;"></div>` : ''}

        <div class="review-choice-grid">
          <div class="review-choice-pill ${!isAnswered ? 'skipped' : isOk ? 'correct' : isSlow ? 'slow' : 'wrong'}">
            <span class="label">你的作答：</span>
            <b>${escapeHtml(userChoiceLabel)}</b>
          </div>
          <div class="review-choice-pill correct">
            <span class="label">參考正解：</span>
            <b class="font-kai">${escapeHtml(correctAns)}</b>
          </div>
        </div>

        <div class="review-sol-panel" id="detail-${idx}" style="display: ${a && a.result === 'bad' ? 'grid' : 'none'};">
          ${expText ? `
            <div class="box insight">
              <h4>💡 秒懂口訣 / 解析</h4>
              <div>${annotateRuby(expText)}</div>
            </div>
          ` : ''}
          ${q.trap ? `
            <div class="box trap">
              <h4>⚠️ 小心陷阱提醒</h4>
              <div>${annotateRuby(q.trap)}</div>
            </div>
          ` : ''}
        </div>
      </div>
    `;
  }).join('');

  const ebCount = getErrorBook().length;
  const app = document.getElementById('app');
  app.innerHTML = `
    <div class="view result">
      <div class="glass result-card wide" style="padding: 40px; margin: 0 auto;">
        <div style="font-size: 64px; line-height: 1">
          ${score >= 85 ? '🎉' : score >= 60 ? '💪' : '🌱'}
        </div>
        <div class="big" style="color: ${score >= 85 ? 'var(--ok)' : score >= 60 ? 'var(--slow)' : 'var(--bad)'}; margin: 12px 0;">
          ${score} 分
        </div>
        <p class="muted">
          ${escapeHtml(state.quizTitle)} · 已作答 ${answeredTotal} 題 ${skippedCnt > 0 ? `（另有 ${skippedCnt} 題跳過未作答）` : ''} · 總題數 ${testTotal} 題
        </p>

        <div class="result-bars">
          <div class="stat ok"><b>${okCnt}</b><span>熟練過關</span></div>
          <div class="stat pri"><b>${slowCnt}</b><span>想很久/小失誤</span></div>
          <div class="stat bad"><b>${badCnt}</b><span>錯題加強</span></div>
        </div>

        <div class="result-actions">
          <button class="btn btn-primary btn-lg" id="btn-restart-unit">再練一次</button>
          ${ebCount > 0 ? `<button class="btn btn-ghost btn-lg" id="btn-goto-errors">查看錯題本 (${ebCount})</button>` : ''}
          <button class="btn btn-ghost btn-lg" id="btn-dl-session-md">📥 下載本次報告 (.md)</button>
          <button class="btn btn-ghost btn-lg" id="btn-res-home">返回首頁</button>
        </div>

        <div class="review-section">
          <div class="review-header-bar">
            <h3>📋 本次測驗答題明細回顧 (${testTotal} 題)</h3>
            <span style="font-size: 13px; color: var(--ink-2);">答錯題目已預設展開詳解</span>
          </div>
          <div class="review-list">${reviewItemsHtml}</div>
        </div>
      </div>
    </div>
  `;

  document.getElementById('btn-restart-unit').onclick = () => {
    if (state.quizMode === 'topic' || state.quizMode === 'topic_errors') {
      startQuiz(state.quizMode, state.currentTopicId);
    } else if (state.quizMode === 'filtered_errors') {
      startQuiz('filtered_errors', { unit: state.currentUnitId, topic: state.currentTopicId });
    } else if (state.quizMode === 'qr_sheet') {
      state.quizIndex = 0;
      state.answers = {};
      state.groupRevealed = {};
      state.imgModeQuestions = {};
      state.questionStartTimes = {};
      state.sessionHistory = [];
      state.view = 'quiz';
      renderQuizQuestion();
    } else {
      startQuiz(state.quizMode, state.currentUnitId, getSelectedSchool(state.currentUnitId));
    }
  };
  const errBtn = document.getElementById('btn-goto-errors');
  if (errBtn) errBtn.onclick = () => renderErrorBookView(null, null);
  document.getElementById('btn-dl-session-md').onclick = () => downloadMarkdownReport(true);
  document.getElementById('btn-res-home').onclick = () => renderDashboardView();

  app.querySelectorAll('.btn-toggle-detail').forEach(btn => {
    btn.onclick = () => {
      const panel = document.getElementById(btn.getAttribute('data-target'));
      if (panel) {
        const hidden = panel.style.display === 'none';
        panel.style.display = hidden ? 'grid' : 'none';
        btn.textContent = hidden ? '收起詳解 ▴' : '📖 看詳解 ▾';
      }
    };
  });
}

// ============================================================================
// 9. 雙維錯題本 (Error Book View)
// ============================================================================
function renderErrorBookView(filterUnit = null, filterTopic = null) {
  state.view = 'error_book';
  state.errorFilterUnit = filterUnit;
  state.errorFilterTopic = filterTopic;
  const eb = getErrorBook();
  const ecMap = getErrorCounts();
  const bank = getCleanBank();
  const errorQuestions = bank.filter(q => eb.includes(q.id));

  let displayed = errorQuestions;
  if (filterUnit) {
    displayed = displayed.filter(q => belongsToUnit(q, filterUnit));
  }
  if (filterTopic) {
    displayed = displayed.filter(q => q.domain === filterTopic || (Array.isArray(q.tags) && q.tags.includes(filterTopic)));
  }

  const unitTabsHtml = [
    `<button class="chip ${!filterUnit ? 'on' : ''}" data-filter-unit="all">全部課次 (${errorQuestions.length})</button>`,
    ...LESSONS.map(u => {
      const cnt = errorQuestions.filter(q => belongsToUnit(q, u.id)).length;
      if (cnt === 0) return '';
      const titleText = u.isExam ? `🏆 ${u.shortTitle || u.title} (${cnt})` : `${u.title} (${cnt})`;
      return `<button class="chip ${filterUnit === u.id ? 'on' : ''}" data-filter-unit="${u.id}">${escapeHtml(titleText)}</button>`;
    })
  ].join('');

  const topicsList = getCleanTopics();
  const topicTabsHtml = topicsList.length > 0 ? [
    `<button class="chip ${!filterTopic ? 'on' : ''}" data-filter-topic="all">全部弱點 (${errorQuestions.length})</button>`,
    ...topicsList.map(t => {
      const cnt = errorQuestions.filter(q => q.domain === t.id || (Array.isArray(q.tags) && q.tags.includes(t.id))).length;
      if (cnt === 0) return '';
      return `<button class="chip ${filterTopic === t.id ? 'on' : ''}" data-filter-topic="${t.id}">${t.icon} ${escapeHtml(t.shortTitle)} (${cnt})</button>`;
    })
  ].join('') : '';

  const listHtml = displayed.length > 0 ? displayed.map(q => {
    const u = LESSONS.find(x => x.id === q.lessonId) || {};
    const ec = ecMap[q.id] || 1;
    const correctAns = getQuestionRefAnswer(q);
    return `
      <div class="err-item">
        <div>
          <div class="q-mini">${annotateRuby(formatPlainStem(q.question))}</div>
          <div style="margin-top:6px;font-size:15px;color:#047857;font-weight:800;">
            ✅ 參考答案：<span class="font-kai">${escapeHtml(correctAns)}</span>
          </div>
          <div class="meta">
            <span class="tag">${escapeHtml(u.title || q.lessonId)}</span>
            ${q.school ? `<span class="tag" style="background:#e0e7ff; color:#3730a3; font-weight:700;">🏫 ${escapeHtml(q.school)}</span>` : ''}
            <span class="tag">${escapeHtml(q.category || getEffectiveBatch(q))}</span>
            ${q.code ? `<span class="tag code-badge">🏷️ ${escapeHtml(q.code)}</span>` : ''}
            <span class="tag bad">🔥 累計錯 ${ec} 次</span>
            ${q.trap ? `<span class="tag" style="background: #fef2f2; color: #991b1b">盲點：${escapeHtml(q.trap)}</span>` : ''}
          </div>
        </div>
        <div style="display:flex;flex-direction:column;gap:6px;">
          <button class="btn btn-primary btn-sm" data-retry-q="${q.id}">重做此題</button>
          <button class="btn btn-ghost btn-sm" data-remove-err="${q.id}">✔ 已學會</button>
        </div>
      </div>
    `;
  }).join('') : `
    <div class="empty">
      <div class="emo">🌟</div>
      <h3>${errorQuestions.length === 0 ? '太棒了！目前沒有待消滅的錯題' : '這個篩選分類目前沒有錯題喔！'}</h3>
      <p class="muted">繼續保持，可以在首頁挑選弱點專項或課次挑戰！</p>
    </div>
  `;

  const isFiltered = !!(filterUnit || filterTopic);
  const curUser = getCurrentUserObj();
  const app = document.getElementById('app');
  app.innerHTML = `
    <div class="view error-book">
      <div class="section-title">
        <h2>🔥 ${curUser.icon} ${escapeHtml(curUser.name)} 的終身錯題本</h2>
        <div style="display: flex; gap: 8px; flex-wrap: wrap;">
          ${displayed.length > 0 && isFiltered ? `<button class="btn btn-primary" id="btn-drill-filtered-errors">🔥 消滅目前篩選錯題 (${displayed.length})</button>` : ''}
          ${errorQuestions.length > 0 && !isFiltered ? `<button class="btn btn-primary" id="btn-drill-all-errors">一鍵消滅全部錯題 (${errorQuestions.length})</button>` : ''}
          ${errorQuestions.length > 0 ? `<button class="btn btn-ghost" id="btn-print-errors">🖨️ 列印錯題卷</button>` : ''}
          <button class="btn btn-ghost" id="btn-err-back">← 回首頁</button>
        </div>
      </div>

      <div class="err-tabs">${unitTabsHtml}</div>
      ${topicTabsHtml ? `<div class="err-tabs" style="margin-top:-6px;">${topicTabsHtml}</div>` : ''}
      <div class="err-list">${listHtml}</div>
    </div>
  `;

  document.getElementById('btn-err-back').onclick = () => renderDashboardView();
  const printErrBtn = document.getElementById('btn-print-errors');
  if (printErrBtn) {
    printErrBtn.onclick = () => {
      state.printConfig.rawSchool = '';
      if (state.printConfig.printMode === 'raw_exam') state.printConfig.printMode = 'student';
      state.printConfig.unitIds = ['ERROR_BOOK'];
      state.printConfig.topicId = null;
      state.printConfig.batch = 'ALL';
      state.printConfig.band = 'ALL';
      state.printSelectionIds = null;
      renderPrintSetupView();
    };
  }
  const drillBtn = document.getElementById('btn-drill-all-errors');
  if (drillBtn) drillBtn.onclick = () => startQuiz('error_book');
  const drillFilteredBtn = document.getElementById('btn-drill-filtered-errors');
  if (drillFilteredBtn) {
    drillFilteredBtn.onclick = () => {
      if (filterTopic && !filterUnit) startQuiz('topic_errors', filterTopic);
      else if (filterUnit && !filterTopic) startQuiz('unit_errors', filterUnit);
      else startQuiz('filtered_errors', { unit: filterUnit, topic: filterTopic });
    };
  }

  app.querySelectorAll('[data-filter-unit]').forEach(btn => {
    btn.onclick = () => {
      const u = btn.getAttribute('data-filter-unit');
      renderErrorBookView(u === 'all' ? null : u, filterTopic);
    };
  });

  app.querySelectorAll('[data-filter-topic]').forEach(btn => {
    btn.onclick = () => {
      const t = btn.getAttribute('data-filter-topic');
      renderErrorBookView(filterUnit, t === 'all' ? null : t);
    };
  });

  app.querySelectorAll('[data-retry-q]').forEach(btn => {
    btn.onclick = () => {
      const qId = btn.getAttribute('data-retry-q');
      const q = bank.find(x => x.id === qId);
      if (q) {
        state.quizQuestions = [q];
        state.quizIndex = 0;
        state.quizMode = 'error_book';
        state.currentUnitId = q.lessonId;
        state.currentTopicId = null;
        state.quizTitle = `🎯 單題重練 · ${q.category || ''}`;
        state.answers = {};
        state.questionStartTimes = {};
        state.sessionHistory = [];
        if (q.type === 'mcq' && Array.isArray(q.options)) state.optionOrders[q.id] = [...q.options];
        state.view = 'quiz';
        renderQuizQuestion();
      }
    };
  });

  app.querySelectorAll('[data-remove-err]').forEach(btn => {
    btn.onclick = () => {
      const qId = btn.getAttribute('data-remove-err');
      saveErrorBook(getErrorBook().filter(id => id !== qId));
      const ms = getMasteredIds();
      if (!ms.includes(qId)) saveMasteredIds([...ms, qId]);
      scheduleCloudPush();
      renderErrorBookView(filterUnit, filterTopic);
      showToast('✔ 已從錯題本移出並標記為精熟！');
    };
  });
}

// ============================================================================
// 10. A4 雙模式考卷出卷系統 (原卷直印 / 學生田字格＋造句橫線 / 家長詳解攻略＋QR碼)
// ============================================================================
function getRawPapersList() {
  return (typeof EXAM_RAW_PAPERS !== 'undefined' && Array.isArray(EXAM_RAW_PAPERS)) ? EXAM_RAW_PAPERS : [];
}

function getPrintBasePool() {
  const bank = getCleanBank();
  const rawSchool = state.printConfig.rawSchool || '';
  if (rawSchool) {
    return bank.filter(q => q.lessonId === 'EXAM_FINAL' && q.school === rawSchool);
  }
  const activeTopicId = state.printConfig.topicId;
  if (activeTopicId) {
    return getTopicPool(activeTopicId);
  }
  const unitIds = Array.isArray(state.printConfig.unitIds) ? state.printConfig.unitIds : [];
  const hasErrorBook = unitIds.includes('ERROR_BOOK');
  const normalUnitIds = unitIds.filter(id => id !== 'ERROR_BOOK');
  if (hasErrorBook) {
    const eb = getErrorBook();
    const errPool = bank.filter(q => eb.includes(q.id));
    return normalUnitIds.length > 0
      ? errPool.filter(q => normalUnitIds.some(uId => belongsToUnit(q, uId)))
      : errPool;
  }
  return bank.filter(q => normalUnitIds.some(uId => belongsToUnit(q, uId)));
}

function selectedBatchesToPrintBatch(selBatches) {
  if (!Array.isArray(selBatches) || selBatches.length === 0) return 'ALL';
  const valid = ALL_BATCH_TYPES.filter(b => selBatches.includes(b));
  if (valid.length === 0 || valid.length >= ALL_BATCH_TYPES.length) return 'ALL';
  return valid.length === 1 ? valid[0] : valid;
}

function normalizePrintSelection(raw, defs, counts) {
  if (typeof window !== 'undefined' && window.PrintQRCore && typeof window.PrintQRCore.normalizeMultiSelection === 'function') {
    return window.PrintQRCore.normalizeMultiSelection(raw, defs, counts);
  }
  const validNonAll = (Array.isArray(defs) ? defs : []).map(d => d.id).filter(id => id && id !== 'ALL');
  const nonZeroIds = counts ? validNonAll.filter(id => (counts[id] || 0) > 0) : validNonAll;
  if (raw == null || raw === '' || raw === 'ALL') return ['ALL'];
  const rawArr = Array.isArray(raw) ? raw : [raw];
  if (rawArr.length === 0 || rawArr.includes('ALL')) return ['ALL'];
  const rawSet = new Set(rawArr.map(v => String(v)));
  const filtered = nonZeroIds.filter(id => rawSet.has(id));
  if (filtered.length === 0 || (nonZeroIds.length > 0 && filtered.length >= nonZeroIds.length)) {
    return ['ALL'];
  }
  return filtered;
}

function togglePrintSelection(current, clickedId, defs, counts) {
  if (typeof window !== 'undefined' && window.PrintQRCore && typeof window.PrintQRCore.toggleMultiSelection === 'function') {
    return window.PrintQRCore.toggleMultiSelection(current, clickedId, defs, counts);
  }
  if (!clickedId || clickedId === 'ALL') return ['ALL'];
  const cur = normalizePrintSelection(current, defs, counts);
  if (cur.includes('ALL')) return normalizePrintSelection([clickedId], defs, counts);
  const next = cur.includes(clickedId) ? cur.filter(id => id !== clickedId) : [...cur, clickedId];
  return normalizePrintSelection(next, defs, counts);
}

function isPrintSelectionActive(activeVal, id) {
  if (typeof window !== 'undefined' && window.PrintQRCore && typeof window.PrintQRCore.isSelectionActive === 'function') {
    return window.PrintQRCore.isSelectionActive(activeVal, id);
  }
  if (Array.isArray(activeVal)) {
    if (activeVal.length === 0 || activeVal.includes('ALL')) return id === 'ALL';
    return id !== 'ALL' && activeVal.includes(id);
  }
  if (!activeVal || activeVal === 'ALL') return id === 'ALL';
  return activeVal === id;
}

function getPrintCascadeData() {
  const basePool = getPrintBasePool();
  const reqBatch = state.printConfig.batch || 'ALL';
  const reqBand = state.printConfig.band || 'ALL';

  let cascadeRes;
  if (typeof window !== 'undefined' && window.PrintQRCore && typeof window.PrintQRCore.computeCascadeCounts === 'function') {
    cascadeRes = window.PrintQRCore.computeCascadeCounts({
      basePool,
      batchDefs: PRINT_BATCH_DEFS,
      bandDefs: PRINT_BAND_DEFS,
      activeBatch: reqBatch,
      activeBatches: reqBatch,
      activeBand: reqBand,
      activeBands: reqBand
    });
  } else {
    const batchCounts = { ALL: basePool.length };
    PRINT_BATCH_DEFS.forEach(def => {
      if (def.id !== 'ALL') batchCounts[def.id] = basePool.filter(q => def.match(q)).length;
    });
    const activeBatches = normalizePrintSelection(reqBatch, PRINT_BATCH_DEFS, batchCounts);
    const activeBatchDefs = PRINT_BATCH_DEFS.filter(d => activeBatches.includes(d.id));
    const batchPool = activeBatches.includes('ALL')
      ? basePool
      : basePool.filter(q => activeBatchDefs.some(def => def.match(q)));

    const bandCounts = { ALL: batchPool.length };
    PRINT_BAND_DEFS.forEach(def => {
      if (def.id !== 'ALL') bandCounts[def.id] = batchPool.filter(q => def.match(q)).length;
    });
    const activeBands = normalizePrintSelection(reqBand, PRINT_BAND_DEFS, bandCounts);
    const activeBandDefs = PRINT_BAND_DEFS.filter(d => activeBands.includes(d.id));
    const pool = activeBands.includes('ALL')
      ? batchPool
      : batchPool.filter(q => activeBandDefs.some(def => def.match(q)));

    const activeBatch = activeBatches.length === 1 ? activeBatches[0] : activeBatches;
    const activeBand = activeBands.length === 1 ? activeBands[0] : activeBands;
    cascadeRes = { basePool, batchPool, pool, batchCounts, bandCounts, activeBatch, activeBand, activeBatches, activeBands };
  }

  state.printConfig.batch = cascadeRes.activeBatch;
  state.printConfig.band = cascadeRes.activeBand;
  return cascadeRes;
}

function getPrintPool() {
  const rawSchool = state.printConfig.rawSchool || '';
  if (rawSchool) {
    return getPrintBasePool();
  }
  return getPrintCascadeData().pool;
}

function selectQuestionsForPrint(pool, targetCount) {
  const bank = getCleanBank();
  const units = [];
  const seenIds = new Set();

  for (const q of pool) {
    if (!q || seenIds.has(q.id)) continue;
    if (q.passageId) {
      const grp = bank
        .filter(x => x.passageId === q.passageId)
        .sort((a, b) => (a.passageOrder || 0) - (b.passageOrder || 0));
      grp.forEach(x => seenIds.add(x.id));
      units.push(grp);
    } else {
      seenIds.add(q.id);
      units.push([q]);
    }
  }

  let chosenUnits = [];
  if (targetCount >= pool.length) {
    chosenUnits = units;
  } else {
    const shuffled = [...units].sort(() => Math.random() - 0.5);
    let totalPicked = 0;
    for (const u of shuffled) {
      if (totalPicked + u.length <= targetCount) {
        chosenUnits.push(u);
        totalPicked += u.length;
      }
      if (totalPicked >= targetCount) break;
    }
    if (chosenUnits.length === 0 && shuffled.length > 0) {
      chosenUnits.push(shuffled[0]);
    }
  }

  const bucketRank = unit => {
    const first = unit[0];
    if (!first) return 2;
    if (first.type === 'handwriting') return 0;
    if (first.type === 'mcq') return 1;
    return 2;
  };
  chosenUnits.sort((a, b) => bucketRank(a) - bucketRank(b));
  return chosenUnits.flat();
}

function buildPrintCheckUrl(selected) {
  const unitIds = Array.isArray(state.printConfig.unitIds) ? state.printConfig.unitIds : [];
  const hasErrorBook = unitIds.includes('ERROR_BOOK');
  const defaultPublicUrl = 'https://ddd8836203.github.io/chinese_review_1/';
  const bank = getCleanBank();
  const fallbackUnit = unitIds.find(id => id !== 'ERROR_BOOK') || 'L7';

  if (typeof window !== 'undefined' && window.PrintQRCore && typeof window.PrintQRCore.buildPrintQrUrl === 'function') {
    return window.PrintQRCore.buildPrintQrUrl({
      defaultPublicUrl,
      user: state.currentUser,
      mode: hasErrorBook ? 'error_book' : '',
      school: state.printConfig.rawSchool || '',
      selected,
      bank,
      compactThreshold: 15,
      maxUrlLen: 1800,
      fallbackParams: { unit: fallbackUnit }
    });
  }

  const base = `${defaultPublicUrl}?user=${encodeURIComponent(state.currentUser)}${hasErrorBook ? '&mode=error_book' : ''}`;
  if (state.printConfig.rawSchool) {
    return `${base}&school=${encodeURIComponent(state.printConfig.rawSchool)}`;
  }
  if (selected.length <= 15) {
    const qIds = selected.map(q => q.id).join(',');
    return `${base}&quiz_ids=${encodeURIComponent(qIds)}`;
  }
  const idxMap = new Map(bank.map((q, i) => [q.id, i]));
  const compact = selected
    .map(q => idxMap.get(q.id))
    .filter(n => n != null)
    .map(n => n.toString(36))
    .join('.');
  const compactUrl = `${base}&q_idx=${compact}`;
  if (compactUrl.length <= 1800) return compactUrl;
  return `${base}&unit=${encodeURIComponent(fallbackUnit)}`;
}

function renderPrintSetupView() {
  state.view = 'print';
  const rawPapers = getRawPapersList();
  const rawSchool = state.printConfig.rawSchool || '';
  const isRawSchoolSelected = !!rawSchool;

  if (!Array.isArray(state.printConfig.unitIds) || !state.printConfig.unitIds.some(id => id === 'ERROR_BOOK' || LESSONS.some(l => l.id === id))) {
    state.printConfig.unitIds = ['L7'];
  }

  const eb = getErrorBook();
  const errCount = eb.length;
  const isErrChecked = state.printConfig.unitIds.includes('ERROR_BOOK');
  const errorBookCheckHtml = `
    <label class="unit-error-book ${errCount === 0 && !isErrChecked ? 'disabled' : ''}" title="${errCount === 0 ? '目前沒有任何待消滅錯題' : '從個人錯題本中篩選出題（可與課次交集）'}">
      <input type="checkbox" value="ERROR_BOOK" ${isErrChecked ? 'checked' : ''} ${errCount === 0 && !isErrChecked ? 'disabled' : ''} data-print-unit-toggle>
      <span>🔥 個人錯題本 (${errCount} 題)</span>
    </label>
  `;

  const unitChecksHtml = errorBookCheckHtml + LESSONS.map(u => {
    const chk = state.printConfig.unitIds.includes(u.id) ? 'checked' : '';
    const labelText = u.isExam ? `🏆 ${u.title}` : u.title;
    return `
      <label>
        <input type="checkbox" value="${u.id}" ${chk} data-print-unit-toggle>
        <span>${escapeHtml(labelText)}</span>
      </label>
    `;
  }).join('');

  const cascade = isRawSchoolSelected ? null : getPrintCascadeData();
  const availCount = isRawSchoolSelected ? getPrintPool().length : cascade.pool.length;

  const batchChipsHtml = cascade ? PRINT_BATCH_DEFS.map(b => {
    const cnt = cascade.batchCounts[b.id] || 0;
    const isOn = isPrintSelectionActive(cascade.activeBatches, b.id);
    const disabled = b.id !== 'ALL' && cnt === 0 ? 'disabled' : '';
    return `<button type="button" class="chip ${isOn ? 'on' : ''}" data-print-batch="${escapeHtml(b.id)}" aria-pressed="${isOn ? 'true' : 'false'}" ${disabled}>${escapeHtml(b.label)} <small>(${cnt})</small></button>`;
  }).join('') : '';

  const bandChipsHtml = cascade ? PRINT_BAND_DEFS.map(bd => {
    const cnt = cascade.bandCounts[bd.id] || 0;
    const isOn = isPrintSelectionActive(cascade.activeBands, bd.id);
    const disabled = bd.id !== 'ALL' && cnt === 0 ? 'disabled' : '';
    const cls = bd.id !== 'ALL' ? `diff-${bd.id}` : '';
    return `<button type="button" class="chip ${cls} ${isOn ? 'on' : ''}" data-print-band="${escapeHtml(bd.id)}" aria-pressed="${isOn ? 'true' : 'false'}" ${disabled}>${escapeHtml(bd.label)} <small>(${cnt})</small></button>`;
  }).join('') : '';

  const topicsList = getCleanTopics();
  const curPrintMode = isRawSchoolSelected
    ? (state.printConfig.printMode || 'raw_exam')
    : (state.printConfig.printMode === 'raw_exam' ? 'student' : (state.printConfig.printMode || 'student'));
  if (!isRawSchoolSelected && state.printConfig.printMode === 'raw_exam') {
    state.printConfig.printMode = 'student';
  }

  const maxCount = Math.max(1, availCount);
  const clampedCount = Math.min(Math.max(1, Number(state.printConfig.count) || 10), maxCount);
  state.printConfig.count = clampedCount;

  const app = document.getElementById('app');
  app.innerHTML = `
    <div class="view print-setup">
      <aside class="glass setup-panel no-print">
        <h3>🖨️ A4 一上國語考卷設定</h3>

        ${rawPapers.length > 0 ? `
          <div class="field">
            <label>🏫 各校期末測驗卷專區（直接印原始考卷）：</label>
            <select id="print-raw-school-select" class="exam-school-select" style="width:100%;padding:9px 10px;border-radius:10px;border:1.5px solid #fcd34d;font-size:13.5px;font-weight:700;background:#fffdf5;color:#78350f;cursor:pointer;">
              <option value="">✨ 自訂題庫抽題出卷（依下方課次與題數）</option>
              ${rawPapers.map(p => `<option value="${escapeHtml(p.school)}" ${rawSchool === p.school ? 'selected' : ''}>🏫 ${escapeHtml(p.school)}${p.answerPages && p.answerPages.length ? '（附官方解答）' : ''}</option>`).join('')}
            </select>
          </div>
        ` : ''}

        <div class="field">
          <label>輸出模式：</label>
          <div class="seg print-mode-seg" style="display: flex; gap: 6px; flex-wrap: wrap;">
            ${isRawSchoolSelected ? `
              <button type="button" class="chip ${curPrintMode === 'raw_exam' ? 'on' : ''}" data-print-mode="raw_exam">📄 原始學校題目卷</button>
              <button type="button" class="chip ${curPrintMode === 'parent' ? 'on' : ''}" data-print-mode="parent">🔑 家長詳解攻略卷</button>
              <button type="button" class="chip ${curPrintMode === 'student' ? 'on' : ''}" data-print-mode="student">📝 網頁排版空白卷</button>
            ` : `
              <button type="button" class="chip ${curPrintMode === 'student' ? 'on' : ''}" data-print-mode="student">📄 學生空白測驗卷</button>
              <button type="button" class="chip ${curPrintMode === 'parent' ? 'on' : ''}" data-print-mode="parent">🔑 家長詳解攻略卷</button>
            `}
          </div>
        </div>

        <div id="print-custom-controls" style="display: ${isRawSchoolSelected ? 'none' : 'block'};">
          ${topicsList.length > 0 ? `
            <div class="field">
              <label>依八大弱點專項出卷（選填）：</label>
              <select id="print-topic-select" class="exam-school-select" style="width:100%;padding:8px 10px;border-radius:10px;border:1.5px solid var(--line);font-size:13.5px;font-weight:700;background:#fff;cursor:pointer;">
                <option value="">不限專項（依下方勾選課次）</option>
                ${topicsList.map(t => `<option value="${t.id}" ${state.printConfig.topicId === t.id ? 'selected' : ''}>${escapeHtml(t.title)}</option>`).join('')}
              </select>
            </div>
          ` : ''}

          <div class="field">
            <label>1. 選擇出題課次／錯題本：</label>
            <div class="check-list">${unitChecksHtml}</div>
          </div>

          <div class="field">
            <label>2. 考卷題型分類：</label>
            <div class="seg" id="print-batch-seg">${batchChipsHtml}</div>
          </div>

          <div class="field">
            <label>3. ⭐ 題目難度：</label>
            <div class="seg" id="print-band-seg">${bandChipsHtml}</div>
          </div>

          <div class="field">
            <label>題目數量（不限 16 題，可自行輸入）：</label>
            <div class="range-row">
              <input type="range" id="print-q-count" min="1" max="${maxCount}" value="${clampedCount}">
              <input type="number" id="print-q-count-input" class="print-count-num-input" min="1" max="9999" value="${clampedCount}" aria-label="輸入題目數量">
              <button type="button" class="btn btn-ghost btn-sm" id="btn-print-max-count" title="印出目前範圍全部題目">全部 (${availCount})</button>
            </div>
            <div id="print-count-hint" class="print-count-hint">目前所選範圍共有 <b>${availCount}</b> 題可印</div>
          </div>
          <div class="field">
            <label style="display:flex;align-items:center;gap:8px;cursor:pointer;">
              <input type="checkbox" id="chk-print-stroke-sheet" ${state.printConfig.includeStrokeSheet !== false ? 'checked' : ''}>
              <span>✍️ 考卷末附「生字筆順練習字帖」（帶編號箭頭）</span>
            </label>
          </div>
        </div>

        <button class="btn btn-primary btn-lg btn-block" id="btn-do-print">
          🖨️ 立即列印此考卷 (${isRawSchoolSelected && curPrintMode === 'raw_exam' ? 'A4 橫向原卷' : 'A4'})
        </button>
        ${!isRawSchoolSelected ? `
          <button class="btn btn-ghost btn-block" id="btn-shuffle-print" style="margin-top: 8px;">
            🎲 換一批題目
          </button>
        ` : ''}
        <button class="btn btn-ghost btn-block" id="btn-print-back" style="margin-top: 8px;">
          ← 取消回首頁
        </button>
      </aside>

      <section class="preview-wrap">
        <div id="paper-container"></div>
      </section>
    </div>
  `;

  renderPaperSheet();

  const rawSchoolSel = document.getElementById('print-raw-school-select');
  if (rawSchoolSel) {
    rawSchoolSel.onchange = () => {
      const val = rawSchoolSel.value || '';
      state.printConfig.rawSchool = val;
      state.printConfig.rawDocType = 'question';
      state.printSelectionIds = null;
      state.printConfig.printMode = val ? 'raw_exam' : 'student';
      renderPrintSetupView();
    };
  }

  app.querySelectorAll('[data-print-mode]').forEach(btn => {
    btn.onclick = () => {
      state.printConfig.printMode = btn.getAttribute('data-print-mode') || 'student';
      app.querySelectorAll('[data-print-mode]').forEach(b => b.classList.remove('on'));
      btn.classList.add('on');
      const doPrintBtn = document.getElementById('btn-do-print');
      if (doPrintBtn) {
        doPrintBtn.textContent = (state.printConfig.rawSchool && state.printConfig.printMode === 'raw_exam')
          ? '🖨️ 立即列印此考卷 (A4 橫向原卷)'
          : '🖨️ 立即列印此考卷 (A4)';
      }
      renderPaperSheet();
    };
  });

  const rangeInput = document.getElementById('print-q-count');
  const countInput = document.getElementById('print-q-count-input');
  const maxBtn = document.getElementById('btn-print-max-count');
  const countHint = document.getElementById('print-count-hint');

  const syncPrintCountBounds = (requestedVal, poolLenOverride = null) => {
    const rawLen = poolLenOverride != null ? poolLenOverride : getPrintPool().length;
    const actualMax = Math.max(1, rawLen);
    const desired = requestedVal != null ? requestedVal : state.printConfig.count;
    const clamped = Math.min(Math.max(1, Number(desired) || 1), actualMax);
    state.printConfig.count = clamped;
    if (rangeInput) {
      rangeInput.max = String(actualMax);
      rangeInput.value = String(clamped);
    }
    if (maxBtn) maxBtn.textContent = `全部 (${rawLen})`;
    if (countHint) {
      if (requestedVal != null && requestedVal > rawLen && rawLen > 0) {
        countHint.className = 'print-count-hint clamped';
        countHint.innerHTML = `⚠️ 輸入 <b>${requestedVal}</b> 超過總題數，僅顯示最多 <b>${rawLen}</b> 題`;
      } else {
        countHint.className = 'print-count-hint';
        countHint.innerHTML = `目前所選範圍共有 <b>${rawLen}</b> 題可印`;
      }
    }
    return { actualMax, rawLen, clamped };
  };

  const syncPrintCascadeUI = (requestedVal = null) => {
    const nextCascade = getPrintCascadeData();
    const batchSeg = document.getElementById('print-batch-seg');
    if (batchSeg) {
      batchSeg.querySelectorAll('[data-print-batch]').forEach(btn => {
        const bid = btn.getAttribute('data-print-batch');
        const cnt = nextCascade.batchCounts[bid] || 0;
        const isOn = isPrintSelectionActive(nextCascade.activeBatches, bid);
        btn.classList.toggle('on', isOn);
        btn.setAttribute('aria-pressed', isOn ? 'true' : 'false');
        btn.disabled = bid !== 'ALL' && cnt === 0;
        const sm = btn.querySelector('small');
        if (sm) sm.textContent = `(${cnt})`;
      });
    }
    const bandSeg = document.getElementById('print-band-seg');
    if (bandSeg) {
      bandSeg.querySelectorAll('[data-print-band]').forEach(btn => {
        const bdid = btn.getAttribute('data-print-band');
        const cnt = nextCascade.bandCounts[bdid] || 0;
        const isOn = isPrintSelectionActive(nextCascade.activeBands, bdid);
        btn.classList.toggle('on', isOn);
        btn.setAttribute('aria-pressed', isOn ? 'true' : 'false');
        btn.disabled = bdid !== 'ALL' && cnt === 0;
        const sm = btn.querySelector('small');
        if (sm) sm.textContent = `(${cnt})`;
      });
    }
    const { clamped } = syncPrintCountBounds(requestedVal, nextCascade.pool.length);
    if (countInput) countInput.value = String(clamped);
    renderPaperSheet();
  };

  const printTopicSel = document.getElementById('print-topic-select');
  if (printTopicSel) {
    printTopicSel.onchange = () => {
      state.printConfig.topicId = printTopicSel.value || null;
      state.printSelectionIds = null;
      syncPrintCascadeUI();
    };
  }

  app.querySelectorAll('[data-print-unit-toggle]').forEach(chk => {
    chk.onchange = () => {
      const uId = chk.value;
      if (chk.checked) {
        if (!state.printConfig.unitIds.includes(uId)) state.printConfig.unitIds.push(uId);
      } else {
        state.printConfig.unitIds = state.printConfig.unitIds.filter(x => x !== uId);
      }
      if (state.printConfig.unitIds.length === 0) {
        chk.checked = true;
        state.printConfig.unitIds.push(uId);
        showToast('至少勾選一個出題範圍！');
        return;
      }
      state.printConfig.topicId = null;
      state.printSelectionIds = null;
      if (printTopicSel) printTopicSel.value = '';
      syncPrintCascadeUI();
    };
  });

  app.querySelectorAll('[data-print-batch]').forEach(btn => {
    btn.onclick = () => {
      if (btn.disabled) return;
      const clickedId = btn.getAttribute('data-print-batch') || 'ALL';
      const curCascade = getPrintCascadeData();
      const nextList = togglePrintSelection(
        curCascade.activeBatches,
        clickedId,
        PRINT_BATCH_DEFS,
        curCascade.batchCounts
      );
      state.printConfig.batch = nextList.length === 1 ? nextList[0] : nextList;
      state.printSelectionIds = null;
      syncPrintCascadeUI();
    };
  });

  app.querySelectorAll('[data-print-band]').forEach(btn => {
    btn.onclick = () => {
      if (btn.disabled) return;
      const clickedId = btn.getAttribute('data-print-band') || 'ALL';
      const curCascade = getPrintCascadeData();
      const nextList = togglePrintSelection(
        curCascade.activeBands,
        clickedId,
        PRINT_BAND_DEFS,
        curCascade.bandCounts
      );
      state.printConfig.band = nextList.length === 1 ? nextList[0] : nextList;
      state.printSelectionIds = null;
      syncPrintCascadeUI();
    };
  });

  if (rangeInput) {
    rangeInput.oninput = () => {
      const val = parseInt(rangeInput.value, 10) || 1;
      const { clamped } = syncPrintCountBounds(val);
      if (countInput) countInput.value = String(clamped);
      state.printSelectionIds = null;
      renderPaperSheet();
    };
  }

  if (countInput) {
    countInput.oninput = () => {
      const raw = parseInt(countInput.value, 10);
      if (isNaN(raw) || raw < 1) return;
      syncPrintCountBounds(raw);
      state.printSelectionIds = null;
      renderPaperSheet();
    };
    countInput.onchange = () => {
      const raw = parseInt(countInput.value, 10);
      const { clamped } = syncPrintCountBounds(isNaN(raw) || raw < 1 ? 1 : raw);
      countInput.value = String(clamped);
      state.printSelectionIds = null;
      renderPaperSheet();
    };
  }

  if (maxBtn) {
    maxBtn.onclick = () => {
      const rawLen = getPrintPool().length;
      if (rawLen <= 0) {
        showToast('目前篩選條件下沒有可用題目喔！');
        return;
      }
      const { clamped } = syncPrintCountBounds(rawLen, rawLen);
      if (countInput) countInput.value = String(clamped);
      state.printSelectionIds = null;
      renderPaperSheet();
      showToast(`📄 已設定印出全部 ${clamped} 題！`);
    };
  }

  const strokeChk = document.getElementById('chk-print-stroke-sheet');
  if (strokeChk) {
    strokeChk.onchange = () => {
      state.printConfig.includeStrokeSheet = !!strokeChk.checked;
      renderPaperSheet();
    };
  }
  const shuffleBtn = document.getElementById('btn-shuffle-print');
  if (shuffleBtn) {
    shuffleBtn.onclick = () => {
      state.printSelectionIds = null;
      renderPaperSheet();
      showToast('🎲 已隨機換一批考卷題目！');
    };
  }
  document.getElementById('btn-do-print').onclick = () => window.print();
  document.getElementById('btn-print-back').onclick = () => renderDashboardView();
}

function renderPrintHandwritingBlank(mode, prompt, ans, isParentMode) {
  const cg = window.G1CharGrid;
  const eng = window.G1RubyEngine;

  if (!isParentMode && cg && typeof cg.renderBlankGridForPrint === 'function') {
    if (mode === '國字') {
      const chars = Array.from(String(ans || '').replace(/[\s，。、]/g, ''));
      const zys = String(prompt || '').trim().split(/\s+/);
      if (chars.length > 0 && chars.length === zys.length) {
        const slots = chars.map((ch, idx) => cg.renderBlankGridForPrint({
          char: ch,
          bopomofo: zys[idx],
          mode: 'write_char'
        })).join('');
        return `<span class="print-char-row">${slots}</span>`;
      }
      if (chars.length === 1) {
        return `<span class="print-char-row">${cg.renderBlankGridForPrint({ char: chars[0], bopomofo: prompt, mode: 'write_char' })}</span>`;
      }
    } else if (mode === '注音') {
      const quoted = String(prompt || '').match(/[「『]([^」』]+)[」』]/);
      if (quoted) {
        const prefix = String(prompt).replace(/[「『][^」』]+[」』]/g, '');
        const zys = String(ans || '').trim().split(/\s+/);
        const chars = Array.from(quoted[1]);
        const slots = chars.map((ch, idx) => cg.renderBlankGridForPrint({
          char: ch,
          bopomofo: zys[idx] || ans,
          mode: 'write_zy'
        })).join('');
        return `${prefix ? escapeHtml(prefix) : ''}<span class="print-char-row">${slots}</span>`;
      }
      const cleanChars = Array.from(String(prompt || '').replace(/[\s，。、]/g, ''));
      if (cleanChars.length > 0) {
        const zys = String(ans || '').trim().split(/\s+/);
        const slots = cleanChars.map((ch, idx) => cg.renderBlankGridForPrint({
          char: ch,
          bopomofo: zys[idx] || ans,
          mode: 'write_zy'
        })).join('');
        return `<span class="print-char-row">${slots}</span>`;
      }
    }
  }

  // 家長詳解卷或複合字詞回退格式：同時繪製右側注音框田字格並填入答案
  if (isParentMode && cg && typeof cg.renderTianSvg === 'function') {
    const chars = mode === '國字'
      ? Array.from(String(ans || '').replace(/[\s，。、]/g, ''))
      : Array.from(String(prompt || '').replace(/[「」『』\s]/g, ''));
    const zys = mode === '國字'
      ? String(prompt || '').trim().split(/\s+/)
      : String(ans || '').trim().split(/\s+/);
    if (chars.length > 0) {
      const slots = chars.map((ch, i) => {
        const zy = zys[i] || (zys.length === 1 ? zys[0] : '');
        const zyHtml = eng ? eng.renderToneParts(zy) : escapeHtml(zy);
        return `
          <span class="print-char-slot" data-mode="parent">
            <span class="print-tian-box">${cg.renderTianSvg('#cbd5e1')}<span class="print-tian-glyph" style="color:#047857;">${escapeHtml(ch)}</span></span>
            <span class="print-zy-box" style="color:#be123c;">${zyHtml}</span>
          </span>
        `;
      }).join('');
      return `<span class="print-char-row">${slots}</span>`;
    }
  }

  // 一般通用空白框
  return `
    <span class="print-char-row">
      <span class="print-char-slot">
        <span class="print-tian-box">${cg ? cg.renderTianSvg('#cbd5e1') : ''}${isParentMode ? `<span class="print-tian-glyph">${escapeHtml(mode === '國字' ? ans : prompt)}</span>` : ''}</span>
        <span class="print-zy-box">${isParentMode || mode === '國字' ? escapeHtml(mode === '國字' ? prompt : ans) : ''}</span>
      </span>
    </span>
  `;
}

function renderPrintHandwritingStem(q, isParentMode) {
  const src = stripStemNumber(q.question || '');
  const maskTargets = buildMaskTargets(q, isParentMode);
  const regex = /\[\[(國字|注音):(.*?):(.*?)\]\]/g;
  let out = '';
  let lastIdx = 0;
  let match;

  while ((match = regex.exec(src)) !== null) {
    if (match.index > lastIdx) {
      out += annotateRuby(src.slice(lastIdx, match.index), { suppressBrackets: true, maskTargets });
    }
    out += renderPrintHandwritingBlank(match[1], match[2], match[3], isParentMode);
    lastIdx = regex.lastIndex;
  }
  if (lastIdx < src.length) {
    out += annotateRuby(src.slice(lastIdx), { suppressBrackets: true, maskTargets });
  }
  return out;
}

function renderPaperSheet() {
  const container = document.getElementById('paper-container');
  if (!container) return;

  const rawSchool = state.printConfig.rawSchool || '';
  const curMode = state.printConfig.printMode || (rawSchool ? 'raw_exam' : 'student');

  // 1. 各校原始題目卷 1:1 橫向原圖直印模式
  if (rawSchool && curMode === 'raw_exam') {
    const rawPapers = getRawPapersList();
    const rawObj = rawPapers.find(p => p.school === rawSchool);
    if (!rawObj) {
      updatePrintPageStyle(false);
      container.innerHTML = `<div class="paper"><div class="empty"><h3>找不到 ${escapeHtml(rawSchool)} 原始考卷檔案</h3></div></div>`;
      return;
    }
    updatePrintPageStyle(rawObj.orientation !== 'portrait');
    const hasAnsPages = Array.isArray(rawObj.answerPages) && rawObj.answerPages.length > 0;
    const docType = (state.printConfig.rawDocType === 'answer' && hasAnsPages) ? 'answer' : 'question';
    const pages = docType === 'answer' ? rawObj.answerPages : rawObj.questionPages;
    const pdfHref = docType === 'answer' ? rawObj.answerPdf : rawObj.questionPdf;

    const sheetsHtml = (pages || []).map((imgPath, i) => `
      <div class="raw-exam-sheet">
        <img src="${escapeHtml(imgPath)}" alt="${escapeHtml(rawObj.school)} ${docType === 'answer' ? '官方解答卷' : '原始題目卷'} 第 ${i + 1} 頁">
      </div>
    `).join('');

    container.innerHTML = `
      <div class="raw-exam-toolbar no-print">
        <div>
          <b style="font-size:15.5px;color:#1e1b4b;">🏫 ${escapeHtml(rawObj.school)}・${docType === 'answer' ? '✅ 官方原始解答卷' : '📄 原始學校題目卷'}</b>
          <span class="muted" style="font-size:13px;margin-left:6px;">（共 ${(pages || []).length} 頁，已自動切換 A4 橫向滿版列印）</span>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
          ${hasAnsPages ? `
            <button type="button" class="btn btn-sm ${docType === 'question' ? 'btn-primary' : 'btn-ghost'}" data-raw-doc="question">
              📄 原始題目卷 (${rawObj.questionPages.length}頁)
            </button>
            <button type="button" class="btn btn-sm ${docType === 'answer' ? 'btn-primary' : 'btn-ghost'}" data-raw-doc="answer">
              ✅ 官方解答卷 (${rawObj.answerPages.length}頁)
            </button>
          ` : `
            <button type="button" class="btn btn-sm btn-ghost" id="btn-switch-school-parent">
              🔑 查看網頁版家長詳解攻略卷（對答案）
            </button>
          `}
          ${pdfHref ? `
            <a class="btn btn-ghost btn-sm" href="${encodeURI(pdfHref)}" target="_blank" rel="noopener" style="text-decoration:none;">
              📂 開啟原始 PDF
            </a>
          ` : ''}
        </div>
      </div>
      ${sheetsHtml}
    `;

    container.querySelectorAll('[data-raw-doc]').forEach(btn => {
      btn.onclick = () => {
        state.printConfig.rawDocType = btn.getAttribute('data-raw-doc') || 'question';
        renderPaperSheet();
      };
    });
    const swParentBtn = document.getElementById('btn-switch-school-parent');
    if (swParentBtn) {
      swParentBtn.onclick = () => {
        state.printConfig.printMode = 'parent';
        renderPrintSetupView();
      };
    }
    return;
  }

  // 2. 題庫出卷 / 該校原卷順序詳解與空白卷（A4 直向）
  updatePrintPageStyle(false);
  const cascade = rawSchool ? null : getPrintCascadeData();
  const pool = rawSchool ? getPrintBasePool() : cascade.pool;

  if (pool.length === 0) {
    const hasErrorBook = !rawSchool && Array.isArray(state.printConfig.unitIds) && state.printConfig.unitIds.includes('ERROR_BOOK');
    if (!rawSchool) state.printSelectionIds = null;
    container.innerHTML = `
      <div class="paper">
        <div class="empty" style="padding: 60px 20px;">
          <div class="emo">${hasErrorBook ? '🔥' : '📄'}</div>
          <h3>${hasErrorBook ? '目前個人錯題本在這個篩選條件下沒有待消滅題目' : '目前所選範圍在這個條件內沒有題目'}</h3>
          <p class="muted">請在左側調整出題課次／錯題本、題型分類或難度，即可立即產生 A4 測驗卷與家長攻略卷。</p>
        </div>
      </div>
    `;
    return;
  }

  let selected = [];
  if (rawSchool) {
    // 選定特定學校切換至「家長詳解」或「網頁空白卷」時，依原卷第 1 題至最後 1 題完整呈現
    selected = [...pool];
  } else {
    if (Array.isArray(state.printSelectionIds) && state.printSelectionIds.length > 0) {
      selected = state.printSelectionIds.map(id => pool.find(q => q.id === id)).filter(Boolean);
    }
    if (selected.length === 0) {
      selected = selectQuestionsForPrint(pool, state.printConfig.count);
      state.printSelectionIds = selected.map(q => q.id);
    }
  }

  const isParentMode = curMode === 'parent';
  const curUser = getCurrentUserObj();
  const checkUrl = buildPrintCheckUrl(selected);
  const qrSvg = makeQRCode(checkUrl);

  const activeTopicId = state.printConfig.topicId;
  const topicObj = activeTopicId ? getCleanTopics().find(t => t.id === activeTopicId) : null;
  const titleUnits = rawSchool
    ? `${rawSchool}（全卷依原題順序）`
    : topicObj
      ? `${topicObj.title}（專項特訓）`
      : state.printConfig.unitIds.map(uId => {
          if (uId === 'ERROR_BOOK') return `🔥 ${curUser.name} 個人錯題本`;
          const u = LESSONS.find(x => x.id === uId);
          return u ? u.title : uId;
        }).join('、');

  const renderParentNote = q => {
    if (!isParentMode) return '';
    const letters = ['A', 'B', 'C', 'D'];
    if (q.type === 'sentence') {
      const sc = q.sentenceCoach || {};
      const samples = Array.isArray(sc.samples) ? sc.samples : [];
      const selfCheck = Array.isArray(sc.selfCheck) ? sc.selfCheck : [];
      return `
        <div class="print-parent-sol">
          <div><b>✨ 參考範句（3~4 種寫法皆可）：</b></div>
          <ol class="print-parent-samples">
            ${samples.map(s => `<li><b>[${escapeHtml(s.label || '範句')}]</b> ${annotateRuby(s.text || '')}</li>`).join('')}
          </ol>
          ${selfCheck.length > 0 ? `<div class="print-parent-red">🔍 批改重點：${selfCheck.map(escapeHtml).join(' ／ ')}</div>` : ''}
          ${q.trap ? `<div class="print-parent-red">⚠️ 避坑提醒：${escapeHtml(q.trap)}</div>` : ''}
        </div>
      `;
    }

    const cIdx = q.type === 'mcq' ? (q.options || []).findIndex(o => o.isCorrect) : -1;
    const cOpt = cIdx >= 0 ? q.options[cIdx] : null;
    const cLbl = cOpt ? (cOpt.label || letters[cIdx] || (cIdx + 1)) : '';
    const ansText = q.type === 'handwriting' ? q.correctAnswer : (cOpt ? `(${cLbl}) ${cOpt.text}` : '');
    const insight = (q.detail4D && q.detail4D.insight) ? q.detail4D.insight : (q.explanation || '');
    const gridTips = (Array.isArray(q.charGrid) && q.charGrid.length > 0)
      ? q.charGrid.map(c => `${c.char}（${c.radical || ''} ${c.strokes ? c.strokes + '畫' : ''}）：${c.tip || ''}`).join(' ｜ ')
      : '';
    return `
      <div class="print-parent-sol">
        <div><b>✅ 正解：</b><span class="font-kai">${escapeHtml(ansText)}</span></div>
        ${gridTips ? `<div class="print-parent-red">✍️ 筆畫批改重點：${escapeHtml(gridTips)}</div>` : ''}
        ${insight ? `<div><b>💡 口訣：</b>${escapeHtml(insight)}</div>` : ''}
        ${q.trap ? `<div class="print-parent-red">⚠️ 避坑：${escapeHtml(q.trap)}</div>` : ''}
      </div>
    `;
  };

  const renderSinglePrintItem = (q, qNo, inGroup = false) => {
    const wrapCls = inGroup ? 'print-passage-sub' : 'pq';
    if (q.type === 'handwriting') {
      return `
        <div class="${inGroup ? 'print-hw-seg' : 'pq'}">
          <div class="pq-title">
            <span class="pq-no">${qNo}.</span>
            <div class="font-kai" style="flex:1;font-size:15pt;line-height:2.2;">
              <small style="font-family:var(--font);font-size:9.5pt;color:#555;">[${escapeHtml(q.code || q.category || '國字注音')}]</small>
              ${renderPrintHandwritingStem(q, isParentMode)}
              ${(q.image || q.questionImage) ? `<div><img src="${escapeHtml((q.image || q.questionImage))}" alt="附圖" class="print-q-img"></div>` : ''}
              ${renderParentNote(q)}
            </div>
          </div>
        </div>
      `;
    }
    if (q.type === 'sentence') {
      const sc = q.sentenceCoach || {};
      return `
        <div class="${wrapCls}">
          <div class="pq-title">
            <span class="pq-no">${qNo}.</span>
            <div style="flex:1;">
              <div><small style="font-size:9.5pt;color:#555;">[${escapeHtml(q.code || '造句與短語')}]</small> ${annotateRuby(stripStemNumber(q.question))}</div>
              ${sc.pattern ? `<div class="print-sentence-hint">🧩 <b>句型提示：</b>${escapeHtml(sc.pattern)}</div>` : ''}
              ${!isParentMode ? `
                <div class="print-sentence-lines">
                  <div class="print-sentence-line"></div>
                  <div class="print-sentence-line"></div>
                </div>
              ` : ''}
              ${renderParentNote(q)}
            </div>
          </div>
        </div>
      `;
    }
    const maskTargets = buildMaskTargets(q, isParentMode);
    const suppressOpt = isPhoneticQuestion(q);
    const optsHtml = (q.options || []).map((o, oi) => {
      const badge = o.label || ['A', 'B', 'C', 'D'][oi] || (oi + 1);
      const oHtml = suppressOpt ? escapeHtml(o.text) : annotateRuby(o.text, { maskTargets: isParentMode ? [] : maskTargets });
      return `<div>(${escapeHtml(badge)}) ${oHtml}</div>`;
    }).join('');
    return `
      <div class="${wrapCls}">
        <div class="pq-title">
          <span class="pq-no">${qNo}.</span>
          <div style="flex:1;">
            <div><b>(　　)</b> <small style="font-size:9.5pt;color:#555;">[${escapeHtml(q.code || q.category || '')}]</small> ${annotateRuby(stripStemNumber(q.question), { suppressBrackets: true, maskTargets })}</div>
            ${(q.image || q.questionImage) ? `<div><img src="${escapeHtml((q.image || q.questionImage))}" alt="附圖" class="print-q-img"></div>` : ''}
            <div class="print-mcq-grid">${optsHtml}</div>
            ${renderParentNote(q)}
          </div>
        </div>
      </div>
    `;
  };

  // 將相鄰同 passageId 的題目聚合成題組，共文文章只印一次
  const renderChunks = [];
  let i = 0;
  while (i < selected.length) {
    const q = selected[i];
    if (q.passageId) {
      let end = i;
      while (end + 1 < selected.length && selected[end + 1].passageId === q.passageId) {
        end++;
      }
      const chunkItems = selected.slice(i, end + 1);
      if (q.passageKind === 'handwriting_story') {
        renderChunks.push(`
          <div class="print-hw-story-group">
            ${q.passageTitle ? `<div class="print-passage-title">${escapeHtml(q.passageTitle)}（共 ${chunkItems.length} 段）</div>` : ''}
            ${chunkItems.map((item, offset) => renderSinglePrintItem(item, i + offset + 1, true)).join('')}
          </div>
        `);
      } else {
        renderChunks.push(`
          <div class="print-passage-group">
            ${q.passageText ? `
              <div class="print-passage-box">
                <div class="print-passage-title">📖 ${escapeHtml(q.passageTitle || '閱讀短文')}（以下第 ${i + 1}～${end + 1} 題請依據本文作答）</div>
                <div>${annotateRuby(q.passageText)}</div>
              </div>
            ` : ''}
            ${chunkItems.map((item, offset) => renderSinglePrintItem(item, i + offset + 1, true)).join('')}
          </div>
        `);
      }
      i = end + 1;
    } else {
      renderChunks.push(renderSinglePrintItem(q, i + 1, false));
      i++;
    }
  }

  const batchLabel = (!rawSchool && cascade && Array.isArray(cascade.activeBatches) && !cascade.activeBatches.includes('ALL'))
    ? PRINT_BATCH_DEFS.filter(b => b.id !== 'ALL' && cascade.activeBatches.includes(b.id)).map(b => b.label).join('＋')
    : '';
  const bandLabel = (!rawSchool && cascade && Array.isArray(cascade.activeBands) && !cascade.activeBands.includes('ALL'))
    ? PRINT_BAND_DEFS.filter(bd => bd.id !== 'ALL' && cascade.activeBands.includes(bd.id)).map(bd => bd.label).join('＋')
    : '';

  container.innerHTML = `
    <div class="paper">
      <div class="paper-head">
        <div>
          <h2>一上國語特訓・${isParentMode ? '🔑 家長詳解攻略卷' : '隨堂實戰測驗卷'}</h2>
          <div class="sub">範圍：${escapeHtml(titleUnits)}${batchLabel ? ` ｜ 題型：${escapeHtml(batchLabel)}` : ''}${bandLabel ? ` ｜ 難度：${escapeHtml(bandLabel)}` : ''}（共 ${selected.length} 題）</div>
          <div class="paper-fields">
            <span>姓名：<b>${escapeHtml(curUser.name)}</b></span>
            <span>日期：<i></i></span>
            <span>得分：<i></i> 分</span>
          </div>
        </div>
        <div class="paper-qr">
          ${qrSvg}
          <div>📱 掃描秒對答案</div>
        </div>
      </div>

      <div class="paper-body">
        ${renderChunks.join('')}
        ${(() => {
          if (state.printConfig.includeStrokeSheet === false || !window.G1StrokeCoach || !window.G1StrokeData) return '';
          const seenPrintC = new Set();
          const printChars = [];
          selected.forEach(item => {
            (Array.isArray(item.charGrid) ? item.charGrid : []).forEach(cg => {
              if (cg && cg.char && !seenPrintC.has(cg.char) && window.G1StrokeData.hasChar(cg.char)) {
                seenPrintC.add(cg.char);
                printChars.push({ char: cg.char, bop: cg.bopomofo || '' });
              }
            });
          });
          if (printChars.length === 0) return '';
          return '<div style="margin-top:16px;border-top:1.5pt dashed #64748b;padding-top:10px;"><h3 style="font-size:12pt;margin:0 0 8px;">✍️ 本卷生字筆順練習字帖（台灣教育部標準筆順）</h3>' +
            printChars.slice(0, 8).map(pc => window.G1StrokeCoach.renderPrintStrokeSheet(pc.char, pc.bop)).join('') +
            '</div>';
        })()}
      </div>

      <div class="paper-foot">
        作答完畢後，用手機或平板掃描右上角 QR Code，即可開啟本卷專屬題目對答案並記錄錯題本。
      </div>
    </div>
  `;
}

// ============================================================================
// 11. 匯出給 AI (Export View)
// ============================================================================
function buildMarkdownReport(singleSession = false) {
  const curUser = getCurrentUserObj();
  const bank = getCleanBank();
  const eb = getErrorBook();
  const ec = getErrorCounts();
  const errQs = bank.filter(q => eb.includes(q.id));

  const lines = [
    `# 📊 一上國語特訓 學習診斷與錯題報告`,
    `- **學生**：${curUser.name} (${curUser.role})`,
    `- **匯出時間**：${new Date().toLocaleString('zh-TW')}`,
    ``
  ];

  if (singleSession && state.lastFinishedSession) {
    const s = state.lastFinishedSession;
    lines.push(`## 一、本次測驗成績摘要`);
    lines.push(`- **單元**：${s.title}`);
    lines.push(`- **百分制得分**：**${s.score} 分**（共 ${s.total} 題）`);
    lines.push(`- **三態統計**：✅ 熟練 ${s.okCnt} 題 ｜ ⏳ 想很久/小失誤 ${s.slowCnt} 題 ｜ ❌ 要重練 ${s.badCnt} 題`);
    lines.push(``);
    lines.push(`## 二、本次題目明細`);
    s.questions.forEach((q, i) => {
      const a = s.answersMap[q.id];
      const st = a && a.result ? a.result : 'skipped';
      lines.push(`${i + 1}. **[${st.toUpperCase()}]** ${formatPlainStem(q.question)} ｜ 參考正解：\`${getQuestionRefAnswer(q)}\``);
    });
  } else {
    lines.push(`## 一、目前錯題本弱點清單（共 ${errQs.length} 題）`);
    errQs.forEach((q, i) => {
      lines.push(`${i + 1}. **[${q.code || q.lessonId} ${q.category || ''}]** (累計錯 ${ec[q.id] || 1} 次)`);
      lines.push(`   - 題目：${formatPlainStem(q.question)}`);
      lines.push(`   - 參考正解：\`${getQuestionRefAnswer(q)}\``);
      if (q.trap) lines.push(`   - 盲點診斷：${q.trap}`);
    });
  }

  lines.push(``);
  lines.push(`---`);
  lines.push(`請 AI 家教用國小二年級小朋友聽得懂的溫柔口吻，幫孩子整理易錯字音字形小口訣，並出 5 題趣味對答小題目！`);
  return lines.join('\n');
}

function downloadMarkdownReport(singleSession = false) {
  const md = buildMarkdownReport(singleSession);
  const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `一上國語診斷報告_${getCurrentUserObj().name}_${new Date().toISOString().slice(0, 10)}.md`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function renderExportView() {
  state.view = 'export';
  const app = document.getElementById('app');
  if (window.AIExportCore && typeof window.AIExportCore.mountExportCenter === 'function') {
    const bank = getCleanBank();
    const lessonTitleMap = {};
    if (typeof LESSONS !== 'undefined') LESSONS.forEach(l => { lessonTitleMap[l.id] = l.title; });
    const allQuestionsMap = {};
    bank.forEach(q => {
      let optsStr = '';
      if (q.type === 'mcq' && Array.isArray(q.options)) {
        optsStr = q.options.map(o => `${o.label ? `[${o.label}] ` : ''}${o.text}${o.isCorrect ? '*' : ''}`).join(' | ');
      } else if (q.type === 'sentence') {
        const sc = q.sentenceCoach || {};
        optsStr = `句型：${sc.pattern || ''}`;
      }
      allQuestionsMap[q.id] = {
        code: q.code || '',
        unit: lessonTitleMap[q.lessonId] || q.lessonId || '綜合課次',
        cat: q.category || q.batch || '',
        sch: q.school || '翰林課本',
        q: formatPlainStem(q.question),
        opts: optsStr,
        correct: getQuestionRefAnswer(q),
        trap: q.trap || '',
        concept: (q.detail4D && q.detail4D.examPurpose) || '',
        passage: q.passageText || '',
        qType: q.type || ''
      };
    });
    let localLogs = [];
    try { localLogs = JSON.parse(localStorage.getItem(getUserKey('recent_answer_logs')) || '[]'); } catch (e) {}

    window.AIExportCore.mountExportCenter(app, {
      subjectKey: 'g1_chinese',
      dbUrl: state.cloudDbUrl,
      logsNode: 'g1_chinese_logs',
      uid: state.currentUser,
      user: getCurrentUserObj(),
      supportsSlow: true,
      allQuestionsMap,
      errorBookIds: getErrorBook(),
      errorCounts: getErrorCounts(),
      slowIds: getSlowIds(),
      localLogs,
      onBack: () => renderDashboardView(),
      onToast: showToast,
      downloadFilenamePrefix: '一上國語AI練習'
    });
    return;
  }

  const md = buildMarkdownReport(false);
  app.innerHTML = `
    <div class="view export">
      <div class="glass q-card">
        <div class="section-title" style="margin-top:0;">
          <h2>📤 匯出給 AI 家教進行弱點加強</h2>
          <button class="btn btn-ghost" id="btn-exp-back">← 回首頁</button>
        </div>
        <textarea id="ai-prompt-box" readonly style="width:100%;min-height:360px;padding:16px;border-radius:16px;border:1.5px solid var(--line);font-family:monospace;font-size:14px;line-height:1.6;">${escapeHtml(md)}</textarea>
      </div>
    </div>
  `;
  document.getElementById('btn-exp-back').onclick = () => renderDashboardView();
}

// ============================================================================
// 12. 初始化與 QR 深層連結解析
// ============================================================================
function checkDeepLinkOnLoad() {
  const bank = getCleanBank();
  const sync = getSyncEngine();
  let resolved = null;
  if (typeof window !== 'undefined' && window.PrintQRCore && typeof window.PrintQRCore.resolveOrderedItemsFromParams === 'function') {
    resolved = window.PrintQRCore.resolveOrderedItemsFromParams(window.location.search, bank, {
      filterBySchool: (list, sch) => list.filter(q => q.lessonId === 'EXAM_FINAL' && q.school === sch),
      filterByUnit: (list, uId) => list.filter(q => belongsToUnit(q, uId))
    });
  } else {
    const params = new URLSearchParams(window.location.search);
    const userParam = (params.get('user') || '').trim();
    const modeParam = (params.get('mode') || '').trim();
    const schoolParam = (params.get('school') || '').trim();
    const unitParam = (params.get('unit') || '').trim();
    const qIdsParam = (params.get('quiz_ids') || '').trim();
    const qIdxParam = (params.get('q_idx') || '').trim();
    const byId = new Map(bank.map(q => [q.id, q]));
    const seen = new Set();
    const items = [];
    if (qIdsParam) {
      qIdsParam.split(',').map(s => s.trim()).filter(Boolean).forEach(id => {
        const found = byId.get(id);
        if (found && !seen.has(id)) {
          seen.add(id);
          items.push(found);
        }
      });
    } else if (qIdxParam) {
      qIdxParam.split('.').map(tok => parseInt(tok, 36)).forEach(n => {
        if (!isNaN(n) && n >= 0 && n < bank.length) {
          const found = bank[n];
          if (found && !seen.has(found.id)) {
            seen.add(found.id);
            items.push(found);
          }
        }
      });
    } else if (schoolParam) {
      bank.filter(q => q.lessonId === 'EXAM_FINAL' && q.school === schoolParam).forEach(q => items.push(q));
    } else if (unitParam) {
      bank.filter(q => belongsToUnit(q, unitParam)).forEach(q => items.push(q));
    }
    resolved = { items, userParam, modeParam, schoolParam, unitParam };
  }

  const rawUParam = resolved.userParam;
  const uParam = (sync && typeof sync.normalizeUserId === 'function' && rawUParam) ? sync.normalizeUserId(rawUParam) : rawUParam;

  if (uParam && USERS.some(u => u.id === uParam)) {
    state.currentUser = uParam;
    localStorage.setItem(ACTIVE_USER_KEY, uParam);
    updateNavUserUI();
    updateNavBadge();
  }

  if (resolved.items && resolved.items.length > 0) {
    const matched = expandAndOrderPassageGroups(resolved.items);
    if (matched.length > 0) {
      window.history.replaceState({}, document.title, window.location.pathname);
      const isErrSheet = resolved.modeParam === 'error_book';
      state.quizTitle = isErrSheet
        ? `🔥 A4 錯題消滅卷掃碼對答案 (${matched.length}題)`
        : resolved.schoolParam
          ? `🏫 ${resolved.schoolParam}・掃碼對答案 (${matched.length}題)`
          : `🖨️ A4 考卷掃碼對答案 (${matched.length}題)`;
      state.quizMode = isErrSheet ? 'error_book' : 'qr_sheet';
      state.currentUnitId = null;
      state.currentTopicId = null;
      state.quizQuestions = matched;
      state.quizIndex = 0;
      state.answers = {};
      state.groupRevealed = {};
      state.optionOrders = {};
      state.imgModeQuestions = {};
      state.questionStartTimes = {};
      matched.forEach(q => {
        if (q.type === 'mcq' && Array.isArray(q.options)) state.optionOrders[q.id] = [...q.options];
      });
      state.view = 'quiz';
      renderQuizQuestion();
      showToast(isErrSheet ? '🔥 已載入 A4 錯題消滅卷專屬題目，答對自動消滅錯題！' : '📱 已載入 A4 考卷專屬題目，開始對答案！');
      return true;
    }
  }
  return false;
}

window.addEventListener('DOMContentLoaded', () => {
  applyBopomofoState();
  const openedByDeepLink = checkDeepLinkOnLoad();
  const needsFirstPick = !openedByDeepLink && !hasSavedUserOnDevice();

  updateNavUserUI();
  updateNavBadge();

  const bopoBtn = document.getElementById('nav-bopomofo-toggle');
  if (bopoBtn) bopoBtn.onclick = toggleBopomofoMode;
  document.getElementById('nav-home').onclick = () => renderDashboardView();
  document.getElementById('nav-user').onclick = () => openUserModal();
  document.getElementById('nav-errors').onclick = () => renderErrorBookView(null, null);
  document.getElementById('nav-print').onclick = () => renderPrintSetupView();
  document.getElementById('nav-export').onclick = () => renderExportView();

  if (!openedByDeepLink) {
    renderDashboardView();
  }

  if (needsFirstPick) {
    openUserModal({ firstVisit: true });
  } else {
    syncFromCloud(state.currentUser, false);
  }
});
