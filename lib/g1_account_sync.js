/* ==========================================================================
   國小一年級國語學習網頁 — Lucas 帳號保護鎖、命名空間隔離與 Firebase 雲端同步引擎
   (g1_account_sync.js)
   支援瀏覽器 (window.G1AccountSync) 與 Node.js 測試 (module.exports)
   ========================================================================== */
(function (root, factory) {
  const api = factory(root);
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.G1AccountSync = api;
    root.G2AccountSync = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const FIREBASE_DB_URL = 'https://math-review-6-default-rtdb.asia-southeast1.firebasedatabase.app';
  const DEFAULT_USER_ID = 'Lucas';
  const STORAGE_PREFIX = 'g1_chinese_';

  const ACCOUNT_THEMES = {
    Lucas: {
      id: 'Lucas',
      label: '森野恐龍綠',
      bg: '#f2f7f4',
      primary: '#3a735b',
      primaryDark: '#2b5845',
      primary2: '#4d8b70',
      soft: '#e3f0e9',
      border: '#c2dcd0',
      topbarStrip: '#5e9c81',
      topbarBg: 'rgba(242, 247, 244, 0.92)',
      blob1: '#cde3d7',
      blob2: '#d7ebe0',
      blob3: '#c8e0d6',
      gradEnd: '#4d8b70',
      shadow: 'rgba(58, 115, 91, 0.16)'
    },
    test: {
      id: 'test',
      label: '測試淺素灰',
      bg: '#f7f8fa',
      primary: '#64748b',
      primaryDark: '#475569',
      primary2: '#7c8ba1',
      soft: '#eaedf2',
      border: '#d3dae4',
      topbarStrip: '#94a3b8',
      topbarBg: 'rgba(247, 248, 250, 0.92)',
      blob1: '#dfe4ec',
      blob2: '#e6eaf0',
      blob3: '#edf0f4',
      gradEnd: '#7c8ba1',
      shadow: 'rgba(100, 116, 139, 0.12)'
    }
  };

  const ACCOUNTS = [
    { id: 'Lucas', name: 'Lucas',  icon: '🦕', isTest: false, protected: true,  theme: ACCOUNT_THEMES.Lucas },
    { id: 'test1', name: 'Test 1', icon: '🧪', isTest: true,  protected: false, theme: ACCOUNT_THEMES.test },
    { id: 'test2', name: 'Test 2', icon: '🔬', isTest: true,  protected: false, theme: ACCOUNT_THEMES.test },
    { id: 'test3', name: 'Test 3', icon: '🤖', isTest: true,  protected: false, theme: ACCOUNT_THEMES.test }
  ];

  function getAccountTheme(uid) {
    const acc = getAccount(uid) || ACCOUNTS[0];
    return acc.theme || ACCOUNT_THEMES[acc.isTest ? 'test' : acc.id] || ACCOUNT_THEMES.Lucas;
  }

  function applyAccountTheme(uid, doc) {
    const acc = getAccount(uid) || ACCOUNTS[0];
    const t = getAccountTheme(acc.id);
    const targetDoc = doc || (typeof document !== 'undefined' ? document : null);
    if (!targetDoc || !targetDoc.documentElement) return t;
    const el = targetDoc.documentElement;
    if (typeof el.setAttribute === 'function') {
      el.setAttribute('data-user-theme', acc.id);
      el.setAttribute('data-is-test-user', acc.isTest ? '1' : '0');
    }
    if (el.style && typeof el.style.setProperty === 'function') {
      el.style.setProperty('--bg', t.bg);
      el.style.setProperty('--primary', t.primary);
      el.style.setProperty('--primary-dark', t.primaryDark);
      el.style.setProperty('--primary-2', t.primary2);
      el.style.setProperty('--primary-soft', t.soft);
      el.style.setProperty('--theme-border', t.border);
      el.style.setProperty('--theme-strip', t.topbarStrip);
      el.style.setProperty('--theme-topbar-bg', t.topbarBg);
      el.style.setProperty('--theme-blob-1', t.blob1);
      el.style.setProperty('--theme-blob-2', t.blob2);
      el.style.setProperty('--theme-blob-3', t.blob3);
      el.style.setProperty('--theme-grad-end', t.gradEnd);
      el.style.setProperty('--theme-shadow', t.shadow);
    }
    if (typeof targetDoc.querySelector === 'function') {
      const metaTheme = targetDoc.querySelector('meta[name="theme-color"]');
      if (metaTheme && typeof metaTheme.setAttribute === 'function') {
        metaTheme.setAttribute('content', t.primary);
      }
    }
    return t;
  }

  function normalizeUserId(uid) {
    const raw = String(uid || '').trim();
    if (!raw) return DEFAULT_USER_ID;
    const lower = raw.toLowerCase();
    const matched = ACCOUNTS.find(function (u) {
      return u.id.toLowerCase() === lower || u.name.toLowerCase() === lower;
    });
    return matched ? matched.id : raw;
  }

  function getAccount(uid) {
    const norm = normalizeUserId(uid);
    return ACCOUNTS.find(function (u) { return u.id === norm; }) || null;
  }

  function isProtectedAccount(uid) {
    const acc = getAccount(uid);
    return !!(acc && (acc.protected || !acc.isTest));
  }

  function canResetUser(uid) {
    const acc = getAccount(uid);
    return !!(acc && acc.isTest === true && !acc.protected);
  }

  function getFirebasePaths(subject, uid) {
    const cleanUid = String(uid || DEFAULT_USER_ID).replace(/[^a-zA-Z0-9_-]/g, '');
    if (subject === 'chinese' || subject === 'g1_chinese' || !subject) {
      return {
        userPath: '/g1_chinese_users/' + cleanUid + '.json',
        logPath: '/g1_chinese_logs/' + cleanUid
      };
    }
    throw new Error('Unsupported subject for G1 Firebase paths: ' + subject);
  }

  function getStorageKey(uid) {
    return STORAGE_PREFIX + 'state_' + normalizeUserId(uid);
  }

  function createEmptyUserData(resetAt) {
    return {
      errorCounts: {},
      correctCounts: {},
      errorBook: [],
      masteredIds: [],
      uncertainIds: [],
      unitProgress: {},
      updatedAt: resetAt || 0,
      resetAt: resetAt || 0
    };
  }

  function isLocalStateEffectivelyEmpty(data) {
    if (!data || typeof data !== 'object') return true;
    const hasErr = data.errorCounts && Object.keys(data.errorCounts).length > 0;
    const hasOk = data.correctCounts && Object.keys(data.correctCounts).length > 0;
    const hasBook = Array.isArray(data.errorBook) && data.errorBook.length > 0;
    const hasMaster = Array.isArray(data.masteredIds) && data.masteredIds.length > 0;
    const hasProg = data.unitProgress && Object.keys(data.unitProgress).length > 0;
    return !(hasErr || hasOk || hasBook || hasMaster || hasProg);
  }

  function shouldBlockEmptyPush(localData, remoteData, allowEmptyPush) {
    if (allowEmptyPush === true) return false;
    const localEmpty = isLocalStateEffectivelyEmpty(localData);
    const remoteHasData = remoteData && !isLocalStateEffectivelyEmpty(remoteData);
    return !!(localEmpty && remoteHasData);
  }

  function mergeCountsMax(a, b) {
    const out = Object.assign({}, a || {});
    const srcB = b || {};
    Object.keys(srcB).forEach(function (k) {
      const va = Number(out[k]) || 0;
      const vb = Number(srcB[k]) || 0;
      out[k] = Math.max(va, vb);
    });
    return out;
  }

  function unionStrings(arrA, arrB) {
    const s = new Set();
    (Array.isArray(arrA) ? arrA : []).forEach(function (x) { if (x) s.add(x); });
    (Array.isArray(arrB) ? arrB : []).forEach(function (x) { if (x) s.add(x); });
    return Array.from(s);
  }

  function mergeUserStats(localData, remoteData) {
    const loc = localData || createEmptyUserData(0);
    const rem = remoteData || createEmptyUserData(0);

    const locReset = Number(loc.resetAt) || 0;
    const remReset = Number(rem.resetAt) || 0;

    if (remReset > locReset) {
      return Object.assign(createEmptyUserData(remReset), rem);
    }
    if (locReset > remReset) {
      return Object.assign(createEmptyUserData(locReset), loc);
    }

    const mergedErrCounts = mergeCountsMax(loc.errorCounts, rem.errorCounts);
    const mergedOkCounts = mergeCountsMax(loc.correctCounts, rem.correctCounts);
    const mastered = unionStrings(loc.masteredIds, rem.masteredIds);
    const uncertain = unionStrings(loc.uncertainIds, rem.uncertainIds);

    const useRemBookFirst = (Number(rem.updatedAt) || 0) > (Number(loc.updatedAt) || 0);
    const mergedBook = unionStrings(loc.errorBook, rem.errorBook);
    const masteredSet = new Set(mastered);
    const finalBook = useRemBookFirst
      ? (Array.isArray(rem.errorBook) ? rem.errorBook.slice() : mergedBook)
      : mergedBook.filter(function (id) { return !masteredSet.has(id) || (mergedErrCounts[id] || 0) > (mergedOkCounts[id] || 0); });

    const mergedProgress = Object.assign({}, loc.unitProgress || {});
    Object.keys(rem.unitProgress || {}).forEach(function (k) {
      const rp = rem.unitProgress[k];
      const lp = mergedProgress[k];
      if (!lp || (Number(rp && rp.updatedAt) || 0) >= (Number(lp && lp.updatedAt) || 0)) {
        mergedProgress[k] = rp;
      }
    });

    return {
      errorCounts: mergedErrCounts,
      correctCounts: mergedOkCounts,
      errorBook: finalBook,
      masteredIds: mastered,
      uncertainIds: uncertain,
      unitProgress: mergedProgress,
      updatedAt: Math.max(Number(loc.updatedAt) || 0, Number(rem.updatedAt) || 0),
      resetAt: Math.max(locReset, remReset)
    };
  }

  function resetUser(uid, options) {
    if (!canResetUser(uid)) {
      throw new Error('保護帳號 ' + (getAccount(uid) ? getAccount(uid).name : uid) + ' 禁止重置或清除！');
    }
    const opts = options || {};
    const now = Date.now();
    const emptyState = createEmptyUserData(now);
    if (opts.storage && opts.storageKey) {
      try {
        opts.storage.setItem(opts.storageKey, JSON.stringify(emptyState));
      } catch (e) {}
    }
    return emptyState;
  }

  function createCloudClient(config) {
    const cfg = config || {};
    const subject = cfg.subject || 'chinese';
    const dbUrl = cfg.dbUrl || FIREBASE_DB_URL;
    let pushTimer = null;

    async function fetchRemoteUser(uid) {
      if (typeof fetch !== 'function') return null;
      const paths = getFirebasePaths(subject, uid);
      try {
        const res = await fetch(dbUrl + paths.userPath, { method: 'GET' });
        if (!res.ok) return null;
        return await res.json();
      } catch (e) {
        return null;
      }
    }

    async function pushUser(uid, localData, options) {
      if (typeof fetch !== 'function') return { ok: false, reason: 'no_fetch' };
      const opts = options || {};
      const paths = getFirebasePaths(subject, uid);
      try {
        const remote = await fetchRemoteUser(uid);
        if (shouldBlockEmptyPush(localData, remote, opts.allowEmptyPush)) {
          return { ok: false, reason: 'blocked_empty_push', remote: remote };
        }
        const payload = opts.allowEmptyPush ? localData : mergeUserStats(localData, remote);
        const res = await fetch(dbUrl + paths.userPath, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
        return { ok: res.ok, merged: payload };
      } catch (e) {
        return { ok: false, reason: e.message };
      }
    }

    function schedulePush(uid, getLocalData) {
      if (pushTimer) clearTimeout(pushTimer);
      pushTimer = setTimeout(function () {
        const data = typeof getLocalData === 'function' ? getLocalData() : getLocalData;
        pushUser(uid, data, { allowEmptyPush: false });
      }, 450);
    }

    async function pushAnswerLog(uid, logKey, slimEntry) {
      if (typeof fetch !== 'function') return false;
      const paths = getFirebasePaths(subject, uid);
      try {
        const cleanKey = String(logKey || Date.now()).replace(/[^a-zA-Z0-9_-]/g, '_');
        const res = await fetch(dbUrl + paths.logPath + '/' + cleanKey + '.json', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(slimEntry)
        });
        return res.ok;
      } catch (e) {
        return false;
      }
    }

    return {
      fetchRemoteUser: fetchRemoteUser,
      pushUser: pushUser,
      schedulePush: schedulePush,
      pushAnswerLog: pushAnswerLog
    };
  }

  return {
    FIREBASE_DB_URL: FIREBASE_DB_URL,
    DEFAULT_USER_ID: DEFAULT_USER_ID,
    STORAGE_PREFIX: STORAGE_PREFIX,
    ACCOUNT_THEMES: ACCOUNT_THEMES,
    ACCOUNTS: ACCOUNTS,
    normalizeUserId: normalizeUserId,
    getAccount: getAccount,
    getAccountTheme: getAccountTheme,
    applyAccountTheme: applyAccountTheme,
    isProtectedAccount: isProtectedAccount,
    canResetUser: canResetUser,
    resetUser: resetUser,
    getFirebasePaths: getFirebasePaths,
    getStorageKey: getStorageKey,
    createEmptyUserData: createEmptyUserData,
    isLocalStateEffectivelyEmpty: isLocalStateEffectivelyEmpty,
    shouldBlockEmptyPush: shouldBlockEmptyPush,
    mergeUserStats: mergeUserStats,
    createCloudClient: createCloudClient
  };
});
