/* ==========================================================================
   國小一年級國語學習網頁 — 方案 B：台灣教育部官方筆順教練 (stroke_coach.js)
   功能：
   1. 220×220px 標準楷體田字格＋防碰撞起筆數字圓點＋行筆方向箭頭
   2. 一鍵「▶️ 動畫示範」、「⏭ 單步拆解」與下方分步累加縮圖條
   3. 平板／觸控／滑鼠「✍️ 我要試寫」即時判錯順序 (wrong_start) 與反方向 (wrong_direction)
   4. A4 列印高對比黑白筆順字帖 (renderPrintStrokeSheet)
   支援瀏覽器 (window.G1StrokeCoach) 與 Node.js 測試 (module.exports)
   ========================================================================== */
(function (root, factory) {
  let strokeData = null;
  if (typeof module === 'object' && module.exports) {
    try {
      strokeData = require('./stroke_data_g1.js');
    } catch (e) {
      strokeData = null;
    }
  } else if (root && root.G1StrokeData) {
    strokeData = root.G1StrokeData;
  }
  const api = factory(strokeData, root);
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.G1StrokeCoach = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (strokeData, root) {
  'use strict';

  const PALETTE = [
    '#dc2626', '#2563eb', '#059669', '#d97706', '#7c3aed',
    '#db2777', '#0891b2', '#65a30d', '#ea580c', '#4f46e5'
  ];

  function getStrokeData() {
    if (strokeData) return strokeData;
    if (root && root.G1StrokeData) return root.G1StrokeData;
    return null;
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function hypot(dx, dy) {
    return Math.sqrt(dx * dx + dy * dy);
  }

  function pointToSegDist(px, py, ax, ay, bx, by) {
    const vx = bx - ax;
    const vy = by - ay;
    const wx = px - ax;
    const wy = py - ay;
    const lenSq = vx * vx + vy * vy;
    if (lenSq <= 1e-6) return hypot(px - ax, py - ay);
    let t = (wx * vx + wy * vy) / lenSq;
    if (t < 0) t = 0;
    if (t > 1) t = 1;
    return hypot(px - (ax + t * vx), py - (ay + t * vy));
  }

  function distToPolyline(px, py, pts) {
    if (!pts || pts.length === 0) return Infinity;
    if (pts.length === 1) return hypot(px - pts[0][0], py - pts[0][1]);
    let minD = Infinity;
    for (let i = 0; i < pts.length - 1; i++) {
      const d = pointToSegDist(px, py, pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]);
      if (d < minD) minD = d;
    }
    return minD;
  }

  /**
   * 依官方 <Track> 座標計算筆畫方向中文說明
   */
  function classifyStrokeDirection(trackPts) {
    if (!Array.isArray(trackPts) || trackPts.length < 2) return '依箭頭方向書寫';
    const x0 = trackPts[0][0];
    const y0 = trackPts[0][1];
    const x1 = trackPts[trackPts.length - 1][0];
    const y1 = trackPts[trackPts.length - 1][1];
    const dx = x1 - x0;
    const dy = y1 - y0;
    const dist = hypot(dx, dy);

    let hasTurn = false;
    if (trackPts.length >= 3) {
      let maxDev = 0;
      if (dist > 1) {
        for (let i = 1; i < trackPts.length - 1; i++) {
          const px = trackPts[i][0];
          const py = trackPts[i][1];
          const dev = Math.abs((y1 - y0) * px - (x1 - x0) * py + x1 * y0 - y1 * x0) / dist;
          if (dev > maxDev) maxDev = dev;
        }
      }
      if (maxDev > 140 || dist < 120) {
        const vx1 = trackPts[1][0] - x0;
        const vy1 = trackPts[1][1] - y0;
        const vx2 = x1 - trackPts[trackPts.length - 2][0];
        const vy2 = y1 - trackPts[trackPts.length - 2][1];
        const n1 = hypot(vx1, vy1);
        const n2 = hypot(vx2, vy2);
        if (n1 > 20 && n2 > 20 && (vx1 * vx2 + vy1 * vy2) / (n1 * n2) < 0.35) {
          hasTurn = true;
        }
      }
    }

    if (hasTurn) {
      const vx1 = trackPts[1][0] - x0;
      const vy1 = trackPts[1][1] - y0;
      if (Math.abs(vx1) > Math.abs(vy1) * 1.4 && vx1 > 0) return '橫折（先由左往右，再轉折）';
      if (vy1 > Math.abs(vx1) * 1.2) return '豎折／豎彎（先由上往下，再轉折）';
      return '折畫（依箭頭轉折書寫）';
    }

    if (Math.abs(dy) <= Math.abs(dx) * 0.42) {
      return dx >= 0 ? '橫（由左往右）' : '橫（由右往左）';
    }
    if (Math.abs(dx) <= Math.abs(dy) * 0.42) {
      return dy >= 0 ? '豎（由上往下）' : '豎（由下往上）';
    }
    if (dx < 0 && dy > 0) return '撇（由右上往左下）';
    if (dx > 0 && dy > 0) return dist < 240 ? '點（由左上往右下）' : '捺（由左上往右下）';
    if (dx > 0 && dy < 0) return '提（由左下往右上）';
    return '斜畫（依箭頭方向書寫）';
  }

  /**
   * 起筆數字圓點防碰撞偏移演算法，避免多筆畫起點距離過近時文字疊在一起
   * @param {Array<{x:number, y:number}>} points 0..1000 座標
   * @param {number} [minDist=82]
   * @returns {Array<{x:number, y:number, ax:number, ay:number, moved:boolean}>}
   */
  function resolveLabelCollisions(points, minDist) {
    const threshold = Number(minDist) || 82;
    const placed = (points || []).map(function (pt) {
      return {
        ax: pt.x,
        ay: pt.y,
        x: Math.max(55, Math.min(945, pt.x)),
        y: Math.max(55, Math.min(945, pt.y)),
        moved: false
      };
    });

    for (let iter = 0; iter < 16; iter++) {
      let changed = false;
      for (let i = 0; i < placed.length; i++) {
        for (let j = i + 1; j < placed.length; j++) {
          let dx = placed[j].x - placed[i].x;
          let dy = placed[j].y - placed[i].y;
          let d = hypot(dx, dy);
          if (d < threshold) {
            changed = true;
            if (d < 1) {
              dx = (j % 2 === 0 ? 1 : -1) * 14;
              dy = (j % 3 === 0 ? 1 : -1) * 14;
              d = hypot(dx, dy);
            }
            const push = (threshold - d) * 0.55;
            const ux = dx / d;
            const uy = dy / d;
            placed[i].x = Math.max(48, Math.min(952, placed[i].x - ux * push));
            placed[i].y = Math.max(48, Math.min(952, placed[i].y - uy * push));
            placed[j].x = Math.max(48, Math.min(952, placed[j].x + ux * push));
            placed[j].y = Math.max(48, Math.min(952, placed[j].y + uy * push));
          }
        }
      }
      if (!changed) break;
    }

    for (let k = 0; k < placed.length; k++) {
      placed[k].x = Math.round(placed[k].x);
      placed[k].y = Math.round(placed[k].y);
      placed[k].moved = hypot(placed[k].x - placed[k].ax, placed[k].y - placed[k].ay) > 22;
    }
    return placed;
  }

  /**
   * 評估小朋友手寫描寫的一筆是否「起點對、方向對、軌跡對」
   * 座標規格：0..1000 × 0..1000
   * @param {Array<[number, number]>} userPts
   * @param {Array<[number, number]>} refTrackPts
   */
  function evaluateUserStroke(userPts, refTrackPts) {
    if (!Array.isArray(userPts) || userPts.length < 2 || !Array.isArray(refTrackPts) || refTrackPts.length < 2) {
      return { ok: false, reason: 'too_short', message: '筆畫太短囉，請再長一點、順著箭頭寫過去！' };
    }

    const uStart = userPts[0];
    const uEnd = userPts[userPts.length - 1];
    let userLen = 0;
    for (let i = 0; i < userPts.length - 1; i++) {
      userLen += hypot(userPts[i + 1][0] - userPts[i][0], userPts[i + 1][1] - userPts[i][1]);
    }
    if (userLen < 45) {
      return { ok: false, reason: 'too_short', message: '筆畫太短囉，請沿著紅色方向箭頭畫完整！' };
    }

    const rStart = refTrackPts[0];
    const rEnd = refTrackPts[refTrackPts.length - 1];
    const dirLabel = classifyStrokeDirection(refTrackPts);

    const startDist = hypot(uStart[0] - rStart[0], uStart[1] - rStart[1]);
    const distStartToRefEnd = hypot(uStart[0] - rEnd[0], uStart[1] - rEnd[1]);

    // 先計算使用者起始行筆方向與參考首段方向之點積（抓出從終點逆著寫回起點）
    const rSegDx = refTrackPts[1][0] - rStart[0];
    const rSegDy = refTrackPts[1][1] - rStart[1];
    const rSegLen = hypot(rSegDx, rSegDy) || 1;
    const uOverallDx = uEnd[0] - uStart[0];
    const uOverallDy = uEnd[1] - uStart[1];
    const uOverallLen = hypot(uOverallDx, uOverallDy) || 1;

    // 參考整體向量（用於單純直線／斜線判定）
    const rOverallDx = rEnd[0] - rStart[0];
    const rOverallDy = rEnd[1] - rStart[1];
    const rOverallLen = hypot(rOverallDx, rOverallDy) || 1;

    // 取使用者前段（最多前 40% 距離）判斷起筆方向，避免折畫因後半折彎影響首段方向判斷
    const midIdx = Math.max(1, Math.min(userPts.length - 1, Math.floor(userPts.length * 0.45)));
    const uInitDx = userPts[midIdx][0] - uStart[0];
    const uInitDy = userPts[midIdx][1] - uStart[1];
    const uInitLen = hypot(uInitDx, uInitDy) || 1;

    const dotInit = (uInitDx * rSegDx + uInitDy * rSegDy) / (uInitLen * rSegLen);
    const dotOverall = (uOverallDx * rOverallDx + uOverallDy * rOverallDy) / (uOverallLen * rOverallLen);

    // 若使用者幾乎是從參考終點往起點畫，或方向完全相反，一律優先判為 wrong_direction
    if (refTrackPts.length === 2 && dotOverall < 0.25) {
      return {
        ok: false,
        reason: 'wrong_direction',
        message: '方向寫反了喔！這一筆要「' + dirLabel + '」',
        metrics: { startDist: Math.round(startDist), dotOverall: Number(dotOverall.toFixed(2)) }
      };
    }
    if (refTrackPts.length > 2 && dotInit < 0.15 && distStartToRefEnd < startDist) {
      return {
        ok: false,
        reason: 'wrong_direction',
        message: '方向寫反了喔！這一筆要「' + dirLabel + '」',
        metrics: { startDist: Math.round(startDist), dotInit: Number(dotInit.toFixed(2)) }
      };
    }

    // 檢查起點距離（放寬至 210 單位以相容小一手指觸控偏差）
    if (startDist > 210) {
      return {
        ok: false,
        reason: 'wrong_start',
        message: '還沒輪到這一筆，或起筆位置太偏囉！請從亮起的紅圈起點開始寫（' + dirLabel + '）。',
        metrics: { startDist: Math.round(startDist) }
      };
    }

    if (dotInit < 0.2) {
      return {
        ok: false,
        reason: 'wrong_direction',
        message: '方向寫反了喔！這一筆要「' + dirLabel + '」',
        metrics: { startDist: Math.round(startDist), dotInit: Number(dotInit.toFixed(2)) }
      };
    }

    // 檢查使用者軌跡點平均偏離參考折線距離
    let sumDist = 0;
    for (let i = 0; i < userPts.length; i++) {
      sumDist += distToPolyline(userPts[i][0], userPts[i][1], refTrackPts);
    }
    const avgDist = sumDist / userPts.length;
    const endDist = hypot(uEnd[0] - rEnd[0], uEnd[1] - rEnd[1]);

    if (avgDist > 185 || endDist > 270) {
      return {
        ok: false,
        reason: 'off_path',
        message: '筆畫歪掉或還沒寫到終點喔！請跟著箭頭軌跡寫：' + dirLabel,
        metrics: { startDist: Math.round(startDist), avgDist: Math.round(avgDist), endDist: Math.round(endDist) }
      };
    }

    return {
      ok: true,
      reason: 'ok',
      message: '太棒了！筆畫順序和方向完全正確！',
      metrics: { startDist: Math.round(startDist), avgDist: Math.round(avgDist), dotInit: Number(dotInit.toFixed(2)) }
    };
  }

  function buildTrackPathD(pts) {
    if (!pts || !pts.length) return '';
    return pts.map(function (p, idx) {
      return (idx === 0 ? 'M' : 'L') + p[0] + ' ' + p[1];
    }).join('');
  }

  function renderGridLinesSvg(strokeColor) {
    const c = strokeColor || '#fca5a5';
    return (
      '<line x1="500" y1="0" x2="500" y2="1000" stroke="' + c + '" stroke-width="6" stroke-dasharray="22 16" />' +
      '<line x1="0" y1="500" x2="1000" y2="500" stroke="' + c + '" stroke-width="6" stroke-dasharray="22 16" />'
    );
  }

  function buildGuideOverlaysSvg(entry, highlightIdx, monochrome) {
    const tracks = entry.t || [];
    const rawStarts = tracks.map(function (tr) {
      return tr && tr.length ? { x: tr[0][0], y: tr[0][1] } : { x: 500, y: 500 };
    });
    const labels = resolveLabelCollisions(rawStarts, 86);
    const defs = (
      '<defs>' +
      PALETTE.map(function (col, pi) {
        const useCol = monochrome ? '#0f172a' : col;
        return (
          '<marker id="g1-arrow-' + (monochrome ? 'mono-' : '') + pi + '" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="4.8" markerHeight="4.8" orient="auto-start-reverse">' +
          '<path d="M 0 1.2 L 8.5 5 L 0 8.8 z" fill="' + useCol + '" />' +
          '</marker>'
        );
      }).join('') +
      '</defs>'
    );

    const guides = tracks.map(function (tr, i) {
      if (!tr || tr.length < 2) return '';
      const color = monochrome ? '#0f172a' : PALETTE[i % PALETTE.length];
      const markerId = 'g1-arrow-' + (monochrome ? 'mono-' : '') + (i % PALETTE.length);
      const isHi = highlightIdx == null || highlightIdx === i;
      const opacity = isHi ? '0.92' : '0.22';
      const d = buildTrackPathD(tr);
      const lb = labels[i];

      let leader = '';
      if (lb.moved) {
        leader = '<line x1="' + lb.ax + '" y1="' + lb.ay + '" x2="' + lb.x + '" y2="' + lb.y + '" stroke="' + color + '" stroke-width="6" stroke-dasharray="10 8" opacity="' + opacity + '" />';
      }
      return (
        '<g class="stroke-guide-item" data-stroke-idx="' + i + '" opacity="' + opacity + '">' +
        '<path d="' + d + '" fill="none" stroke="' + color + '" stroke-width="12" stroke-linecap="round" stroke-linejoin="round" marker-end="url(#' + markerId + ')" />' +
        leader +
        '<circle cx="' + lb.x + '" cy="' + lb.y + '" r="34" fill="' + color + '" stroke="#ffffff" stroke-width="6" />' +
        '<text x="' + lb.x + '" y="' + (lb.y + 13) + '" text-anchor="middle" font-size="38" font-weight="900" fill="#ffffff" font-family="sans-serif">' + (i + 1) + '</text>' +
        '</g>'
      );
    }).join('');

    return defs + guides;
  }

  /**
   * 產出「方案 B：台灣教育部筆順教練」完整互動卡片 HTML
   * @param {string} char
   * @param {object} [opts] { bopomofo, initialMode: 'guide'|'practice', showStepStrip }
   */
  function renderStrokeCoach(char, opts) {
    const ch = String(char || '').trim();
    const db = getStrokeData();
    const entry = db && typeof db.getChar === 'function' ? db.getChar(ch) : null;
    if (!entry || !Array.isArray(entry.o) || entry.o.length === 0) {
      return '';
    }

    const o = opts || {};
    const total = entry.o.length;
    const firstDir = classifyStrokeDirection(entry.t && entry.t[0]);
    const outlinePaths = entry.o.map(function (d, i) {
      return '<path class="stroke-outline-path" data-stroke-idx="' + i + '" d="' + d + '" fill="#cbd5e1" stroke="#94a3b8" stroke-width="4" />';
    }).join('');

    const guideSvg = buildGuideOverlaysSvg(entry, null, false);
    const stepThumbs = (o.showStepStrip !== false) ? (
      '<div class="stroke-step-strip" aria-label="逐筆筆順拆解">' +
      entry.o.map(function (_, stepIdx) {
        const donePaths = entry.o.slice(0, stepIdx).map(function (d) {
          return '<path d="' + d + '" fill="#334155" />';
        }).join('');
        const curPath = '<path d="' + entry.o[stepIdx] + '" fill="#dc2626" />';
        return (
          '<button type="button" class="stroke-step-thumb" data-step-idx="' + stepIdx + '" title="第 ' + (stepIdx + 1) + ' 畫：' + escapeHtml(classifyStrokeDirection(entry.t[stepIdx])) + '">' +
          '<span class="stroke-step-num">' + (stepIdx + 1) + '</span>' +
          '<svg viewBox="0 0 1000 1000" width="38" height="38" aria-hidden="true">' + donePaths + curPath + '</svg>' +
          '</button>'
        );
      }).join('') +
      '</div>'
    ) : '';

    return (
      '<div class="stroke-coach-card" data-char="' + escapeHtml(ch) + '" data-total="' + total + '">' +
        '<div class="stroke-coach-header">' +
          '<div class="stroke-coach-title">✍️ 「' + escapeHtml(ch) + '」教育部標準筆順教練（共 ' + total + ' 畫・第 1 畫：' + escapeHtml(firstDir) + '）</div>' +
          '<div class="stroke-coach-toolbar">' +
            '<button type="button" class="stroke-btn is-active" data-action="guide">🔢 箭頭總覽</button>' +
            '<button type="button" class="stroke-btn" data-action="play">▶️ 動畫示範</button>' +
            '<button type="button" class="stroke-btn" data-action="step">⏭ 下一筆</button>' +
            '<button type="button" class="stroke-btn" data-action="practice">✍️ 我要試寫</button>' +
          '</div>' +
        '</div>' +
        '<div class="stroke-coach-stage-wrap">' +
          '<div class="stroke-stage">' +
            '<svg class="stroke-stage-svg" viewBox="0 0 1000 1000" aria-label="' + escapeHtml(ch) + ' 標準筆順圖">' +
              renderGridLinesSvg('#fca5a5') +
              '<g class="stroke-layer-outlines">' + outlinePaths + '</g>' +
              '<g class="stroke-layer-guides">' + guideSvg + '</g>' +
            '</svg>' +
            '<canvas class="stroke-draw-canvas" width="440" height="440" style="display:none;"></canvas>' +
          '</div>' +
          '<div class="stroke-coach-info">' +
            '<div class="stroke-feedback-box">點「▶️ 動畫示範」看一筆一筆怎麼寫，或點「✍️ 我要試寫」直接在框框裡描寫，寫錯順序或反方向會立刻提醒！</div>' +
            '<div class="char-meta-row">' +
              (entry.r ? '<span class="char-meta-badge">🧩 部首：' + escapeHtml(entry.r) + '</span>' : '') +
              '<span class="char-meta-badge is-first-stroke">🥇 首筆：' + escapeHtml(firstDir) + '</span>' +
            '</div>' +
          '</div>' +
        '</div>' +
        stepThumbs +
      '</div>'
    );
  }

  /**
   * 產出 A4 列印專用的黑白高對比「帶編號箭頭字帖＋空白練習格＋分步縮圖」
   */
  function renderPrintStrokeSheet(char, bopomofo) {
    const ch = String(char || '').trim();
    const db = getStrokeData();
    const entry = db && typeof db.getChar === 'function' ? db.getChar(ch) : null;
    if (!entry || !Array.isArray(entry.o) || entry.o.length === 0) return '';

    const outlines = entry.o.map(function (d) {
      return '<path d="' + d + '" fill="#cbd5e1" stroke="#94a3b8" stroke-width="5" />';
    }).join('');
    const guides = buildGuideOverlaysSvg(entry, null, true);

    const stepHtml = entry.o.map(function (_, idx) {
      const prev = entry.o.slice(0, idx).map(function (d) { return '<path d="' + d + '" fill="#64748b" />'; }).join('');
      const cur = '<path d="' + entry.o[idx] + '" fill="#0f172a" />';
      return (
        '<span style="display:inline-flex;flex-direction:column;align-items:center;border:0.8pt solid #94a3b8;padding:2px;width:9.5mm;">' +
        '<span style="font-size:7pt;font-weight:700;line-height:1;">' + (idx + 1) + '</span>' +
        '<svg viewBox="0 0 1000 1000" width="26" height="26">' + prev + cur + '</svg>' +
        '</span>'
      );
    }).join('');

    const blanks = [0, 1, 2, 3].map(function () {
      return (
        '<div style="position:relative;width:18mm;height:18mm;border:1pt solid #1e293b;">' +
        '<svg viewBox="0 0 1000 1000" width="100%" height="100%">' + renderGridLinesSvg('#cbd5e1') + '</svg>' +
        '</div>'
      );
    }).join('');

    return (
      '<div class="print-stroke-sheet" data-print-char="' + escapeHtml(ch) + '">' +
        '<div class="print-stroke-top">' +
          '<svg class="print-stroke-big" viewBox="0 0 1000 1000" aria-label="' + escapeHtml(ch) + ' 筆順字帖">' +
            renderGridLinesSvg('#cbd5e1') + outlines + guides +
          '</svg>' +
          '<div style="flex:1;">' +
            '<div style="font-size:10.5pt;font-weight:800;margin-bottom:4px;">筆順字帖：「' + escapeHtml(ch) + '」' + (bopomofo ? '（' + escapeHtml(bopomofo) + '）' : '') + '・共 ' + entry.o.length + ' 畫</div>' +
            '<div class="print-stroke-practice-row">' + blanks + '</div>' +
          '</div>' +
        '</div>' +
        '<div style="display:flex;flex-wrap:wrap;gap:3px;margin-top:6px;">' + stepHtml + '</div>' +
      '</div>'
    );
  }

  /**
   * 掛載瀏覽器互動事件（動畫、單步、點選縮圖、PointerEvent 手寫即時判錯）
   */
  function mountStrokeCoaches(rootEl) {
    const db = getStrokeData();
    if (!db || !rootEl || typeof rootEl.querySelectorAll !== 'function') return;

    rootEl.querySelectorAll('.stroke-coach-card').forEach(function (card) {
      if (card.dataset.mounted === '1') return;
      card.dataset.mounted = '1';

      const ch = card.dataset.char;
      const entry = db.getChar(ch);
      if (!entry) return;

      const svg = card.querySelector('.stroke-stage-svg');
      const guidesLayer = card.querySelector('.stroke-layer-guides');
      const outlinePaths = Array.from(card.querySelectorAll('.stroke-outline-path'));
      const thumbs = Array.from(card.querySelectorAll('.stroke-step-thumb'));
      const feedback = card.querySelector('.stroke-feedback-box');
      const canvas = card.querySelector('.stroke-draw-canvas');
      const btns = Array.from(card.querySelectorAll('.stroke-btn'));

      let mode = 'guide';
      let currentStep = 0;
      let practiceIdx = 0;
      let animTimer = null;

      function clearAnim() {
        if (animTimer) {
          clearTimeout(animTimer);
          animTimer = null;
        }
      }

      function setActiveBtn(action) {
        btns.forEach(function (b) {
          b.classList.toggle('is-active', b.dataset.action === action);
        });
      }

      function setFeedback(msg, cls) {
        if (!feedback) return;
        feedback.textContent = msg;
        feedback.className = 'stroke-feedback-box' + (cls ? ' ' + cls : '');
      }

      function paintOutlines(doneCount, activeIdx) {
        outlinePaths.forEach(function (p, i) {
          if (i < doneCount) {
            p.setAttribute('fill', '#1e293b');
            p.setAttribute('stroke', '#0f172a');
          } else if (i === activeIdx) {
            p.setAttribute('fill', '#fca5a5');
            p.setAttribute('stroke', '#dc2626');
          } else {
            p.setAttribute('fill', '#e2e8f0');
            p.setAttribute('stroke', '#cbd5e1');
          }
        });
        thumbs.forEach(function (tb, i) {
          tb.classList.toggle('is-current', i === activeIdx);
        });
      }

      function showGuide(highlightIdx) {
        clearAnim();
        mode = 'guide';
        setActiveBtn('guide');
        if (canvas) canvas.style.display = 'none';
        if (guidesLayer) {
          guidesLayer.style.display = '';
          guidesLayer.innerHTML = buildGuideOverlaysSvg(entry, highlightIdx, false);
        }
        paintOutlines(0, highlightIdx);
        if (highlightIdx != null) {
          setFeedback('第 ' + (highlightIdx + 1) + ' 畫：' + classifyStrokeDirection(entry.t[highlightIdx]), '');
        }
      }

      function runPlay(startIdx) {
        clearAnim();
        mode = 'play';
        setActiveBtn('play');
        if (canvas) canvas.style.display = 'none';
        if (guidesLayer) guidesLayer.style.display = '';

        let idx = startIdx || 0;
        function next() {
          if (mode !== 'play') return;
          if (idx >= entry.o.length) {
            paintOutlines(entry.o.length, null);
            if (guidesLayer) guidesLayer.innerHTML = buildGuideOverlaysSvg(entry, null, false);
            setFeedback('「' + ch + '」共 ' + entry.o.length + ' 畫示範完畢！點「✍️ 我要試寫」換你寫看看！', 'is-ok');
            return;
          }
          paintOutlines(idx, idx);
          if (guidesLayer) guidesLayer.innerHTML = buildGuideOverlaysSvg(entry, idx, false);
          setFeedback('正在示範第 ' + (idx + 1) + ' 畫：' + classifyStrokeDirection(entry.t[idx]), '');
          idx++;
          animTimer = setTimeout(next, 950);
        }
        next();
      }

      function enterPractice() {
        clearAnim();
        mode = 'practice';
        practiceIdx = 0;
        setActiveBtn('practice');
        if (canvas) {
          canvas.style.display = 'block';
          const ctx = canvas.getContext('2d');
          if (ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
        }
        paintOutlines(0, 0);
        if (guidesLayer) guidesLayer.innerHTML = buildGuideOverlaysSvg(entry, 0, false);
        setFeedback('請從紅圈「1」開始寫第 1 畫：' + classifyStrokeDirection(entry.t[0]), '');
      }

      btns.forEach(function (btn) {
        btn.addEventListener('click', function () {
          const act = btn.dataset.action;
          if (act === 'guide') {
            showGuide(null);
            setFeedback('數字 1～' + entry.o.length + ' 代表書寫順序，箭頭代表落筆行進方向！', '');
          } else if (act === 'play') {
            runPlay(0);
          } else if (act === 'step') {
            clearAnim();
            mode = 'step';
            setActiveBtn('step');
            if (canvas) canvas.style.display = 'none';
            if (guidesLayer) guidesLayer.style.display = '';
            paintOutlines(currentStep, currentStep);
            if (guidesLayer) guidesLayer.innerHTML = buildGuideOverlaysSvg(entry, currentStep, false);
            setFeedback('第 ' + (currentStep + 1) + ' / ' + entry.o.length + ' 畫：' + classifyStrokeDirection(entry.t[currentStep]), '');
            currentStep = (currentStep + 1) % entry.o.length;
          } else if (act === 'practice') {
            enterPractice();
          }
        });
      });

      thumbs.forEach(function (tb) {
        tb.addEventListener('click', function () {
          const si = Number(tb.dataset.stepIdx);
          currentStep = (si + 1) % entry.o.length;
          showGuide(si);
        });
      });

      if (canvas) {
        let drawing = false;
        let pts = [];

        function getNormPt(ev) {
          const rect = canvas.getBoundingClientRect();
          const nx = Math.max(0, Math.min(1000, ((ev.clientX - rect.left) / rect.width) * 1000));
          const ny = Math.max(0, Math.min(1000, ((ev.clientY - rect.top) / rect.height) * 1000));
          return [nx, ny];
        }

        function redrawUserStroke(strokePts, strokeColor) {
          const ctx = canvas.getContext('2d');
          if (!ctx) return;
          ctx.clearRect(0, 0, canvas.width, canvas.height);
          if (!strokePts.length) return;
          ctx.strokeStyle = strokeColor || '#2563eb';
          ctx.lineWidth = 14;
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          ctx.beginPath();
          strokePts.forEach(function (p, i) {
            const cx = (p[0] / 1000) * canvas.width;
            const cy = (p[1] / 1000) * canvas.height;
            if (i === 0) ctx.moveTo(cx, cy);
            else ctx.lineTo(cx, cy);
          });
          ctx.stroke();
        }

        canvas.addEventListener('pointerdown', function (ev) {
          if (mode !== 'practice' || practiceIdx >= entry.o.length) return;
          drawing = true;
          pts = [getNormPt(ev)];
          if (canvas.setPointerCapture) {
            try { canvas.setPointerCapture(ev.pointerId); } catch (e) {}
          }
          redrawUserStroke(pts, '#2563eb');
        });

        canvas.addEventListener('pointermove', function (ev) {
          if (!drawing) return;
          pts.push(getNormPt(ev));
          redrawUserStroke(pts, '#2563eb');
        });

        function finishStroke() {
          if (!drawing) return;
          drawing = false;
          const res = evaluateUserStroke(pts, entry.t[practiceIdx]);
          const ctx = canvas.getContext('2d');
          if (res.ok) {
            if (ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
            practiceIdx++;
            if (practiceIdx >= entry.o.length) {
              paintOutlines(entry.o.length, null);
              if (guidesLayer) guidesLayer.innerHTML = '';
              setFeedback('🌟 太厲害了！「' + ch + '」全部 ' + entry.o.length + ' 畫的順序與方向都寫對了！', 'is-ok');
            } else {
              paintOutlines(practiceIdx, practiceIdx);
              if (guidesLayer) guidesLayer.innerHTML = buildGuideOverlaysSvg(entry, practiceIdx, false);
              setFeedback('✅ 第 ' + practiceIdx + ' 畫正確！接下來請寫第 ' + (practiceIdx + 1) + ' 畫：' + classifyStrokeDirection(entry.t[practiceIdx]), 'is-ok');
            }
          } else {
            redrawUserStroke(pts, '#ef4444');
            setTimeout(function () {
              if (ctx && !drawing) ctx.clearRect(0, 0, canvas.width, canvas.height);
            }, 650);
            setFeedback('❌ ' + res.message, 'is-err');
          }
          pts = [];
        }

        canvas.addEventListener('pointerup', finishStroke);
        canvas.addEventListener('pointercancel', finishStroke);
      }

      if (svg) {
        // 初始顯示筆順箭頭總覽
        paintOutlines(0, null);
      }
    });
  }

  return {
    resolveLabelCollisions: resolveLabelCollisions,
    classifyStrokeDirection: classifyStrokeDirection,
    evaluateUserStroke: evaluateUserStroke,
    renderStrokeCoach: renderStrokeCoach,
    renderPrintStrokeSheet: renderPrintStrokeSheet,
    mountStrokeCoaches: mountStrokeCoaches
  };
});
