/* ==========================================================================
   國小一年級國語學習網頁 — 「🔊 念題目給我聽」語音報讀引擎 (tts_g1.js)
   移植自二上數學 tts_g2.js，針對國語注音過濾與填空語氣優化
   支援瀏覽器 (window.G1TTS) 與 Node.js 測試 (module.exports)
   ========================================================================== */
(function (root, factory) {
  const api = factory(root);
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.G1TTS = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  let activeBtn = null;

  function isSupported() {
    return typeof window !== 'undefined' &&
      typeof window.speechSynthesis !== 'undefined' &&
      typeof window.SpeechSynthesisUtterance !== 'undefined';
  }

  function stripHtmlToPlainText(rawHtml) {
    const str = String(rawHtml || '');
    if (!str) return '';

    let cleaned = str
      .replace(/<svg\b[\s\S]*?<\/svg>/gi, ' ')
      .replace(/<rt\b[^>]*>[\s\S]*?<\/rt>/gi, '')
      .replace(/<span[^>]*class="[^"]*\bzy-(?:rt|col|syms|tone|neutral)\b[^"]*"[^>]*>[\s\S]*?<\/span>/gi, '');

    cleaned = cleaned
      .replace(/<br\s*\/?>/gi, '，')
      .replace(/<[^>]+>/g, '')
      .replace(/&nbsp;/gi, ' ')
      .replace(/&lt;/gi, '')
      .replace(/&gt;/gi, '')
      .replace(/&amp;/gi, ' ')
      .replace(/&quot;/gi, '');

    return cleaned;
  }

  function normalizeChineseSpeech(text) {
    let s = String(text || '');
    if (!s) return '';

    // 顯式標記 {字|注音} 僅保留國字朗讀
    s = s.replace(/\{([^|{}]+)\|[^}]+\}/g, '$1');

    // 防洩題括號 【字】 去掉外殼直接念字
    s = s.replace(/【([^】]+)】/g, '$1');

    // 填空空格／底線 ➔ 口語「空格」
    s = s
      .replace(/[＿_]{2,}/g, '，空格，')
      .replace(/□+/g, '，空格，')
      .replace(/（\s*）/g, '，空格，')
      .replace(/\(\s*\)/g, '，空格，');

    // 去除序號圓圈、分隔箭頭與注音符號殘留
    s = s
      .replace(/[①②③④⑤●▲•]/g, ' ')
      .replace(/[\u3105-\u312f\u02ca\u02c7\u02cb\u02d9]/g, '')
      .replace(/｜/g, '，')
      .replace(/\s+/g, ' ')
      .trim();

    return s;
  }

  function extractSpeakableText(htmlOrEl) {
    if (!htmlOrEl) return '';
    let raw = '';
    if (typeof htmlOrEl === 'string') {
      raw = htmlOrEl;
    } else if (typeof htmlOrEl.cloneNode === 'function') {
      const clone = htmlOrEl.cloneNode(true);
      if (typeof clone.querySelectorAll === 'function') {
        clone.querySelectorAll('rt, .zy-rt, svg, .no-tts, .stroke-coach-card').forEach(function (n) {
          n.remove();
        });
      }
      raw = clone.textContent || '';
    } else if (typeof htmlOrEl.textContent === 'string') {
      raw = htmlOrEl.textContent;
    }
    const plain = stripHtmlToPlainText(raw);
    return normalizeChineseSpeech(plain);
  }

  function pickZhTwVoice(synth) {
    try {
      const voices = synth.getVoices ? synth.getVoices() : [];
      if (!Array.isArray(voices) || voices.length === 0) return null;
      return (
        voices.find(function (v) { return /^zh[-_]TW$/i.test(v.lang); }) ||
        voices.find(function (v) { return /^zh[-_]Hant/i.test(v.lang); }) ||
        voices.find(function (v) { return /^zh/i.test(v.lang); }) ||
        null
      );
    } catch (e) {
      return null;
    }
  }

  function resetBtnState() {
    if (activeBtn) {
      activeBtn.classList.remove('is-speaking');
      if (activeBtn.dataset && activeBtn.dataset.idleLabel) {
        activeBtn.textContent = activeBtn.dataset.idleLabel;
      }
      activeBtn = null;
    }
  }

  function stop() {
    if (isSupported()) {
      try {
        window.speechSynthesis.cancel();
      } catch (e) {}
    }
    resetBtnState();
  }

  function speak(htmlOrEl, btnEl, opts) {
    if (!isSupported()) return false;
    const synth = window.speechSynthesis;

    if (btnEl && activeBtn === btnEl && synth.speaking) {
      stop();
      return false;
    }

    stop();

    const text = extractSpeakableText(htmlOrEl);
    if (!text) return false;

    try {
      const utter = new window.SpeechSynthesisUtterance(text);
      utter.lang = 'zh-TW';
      utter.rate = (opts && Number(opts.rate)) || 0.88;
      utter.pitch = (opts && Number(opts.pitch)) || 1.05;
      const voice = pickZhTwVoice(synth);
      if (voice) utter.voice = voice;

      if (btnEl) {
        activeBtn = btnEl;
        if (!btnEl.dataset.idleLabel) {
          btnEl.dataset.idleLabel = btnEl.textContent || '🔊 念題目';
        }
        btnEl.classList.add('is-speaking');
        btnEl.textContent = '⏹️ 停止念題';
      }

      utter.onend = resetBtnState;
      utter.onerror = resetBtnState;
      synth.speak(utter);
      return true;
    } catch (e) {
      resetBtnState();
      return false;
    }
  }

  return {
    isSupported: isSupported,
    stripHtmlToPlainText: stripHtmlToPlainText,
    normalizeChineseSpeech: normalizeChineseSpeech,
    extractSpeakableText: extractSpeakableText,
    speak: speak,
    stop: stop
  };
});
