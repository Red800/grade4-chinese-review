// 「金笔小侦探·抓漏事务所」统一 5 关互动引擎（2026新版人教统编版四上语文）
// 融入 PDF 全部 420 个写字表+词语表必默词语分组默写营
// 全程 100% 程序自动判对错 + 答错立即强制引导改错更正（零自评！）

import {
  getUnitProgress,
  saveUnitProgress,
  recordMissedChar,
  recordMissedWord,
  removeMissedWord,
  recordMasteredWord,
  recordMissedPoint,
  resetUnitProgress,
} from './storage.js';
import { playTap, playSuccess, playHint, playBadge, toggleMute, isMuted } from './sound.js';
import { createPencilPad } from './pencil-canvas.js?v=4';
import { createVoiceRecorder } from './voice-recorder.js';
import { getDistractorChars, speakChinese } from './vocab-distractors.js';

const STAGE_META = [
  { id: 1, short: '①显微镜', title: '第 1 关：缺笔画显微镜' },
  { id: 2, short: '②默写营', title: '第 2 关：完整词语默写营' },
  { id: 3, short: '③排雷战', title: '第 3 关：古诗文 / 积累排雷' },
  { id: 4, short: '④口述关', title: '第 4 关：语文要素核查' },
  { id: 5, short: '⑤破案关', title: '第 5 关：防敷衍综合破案' },
];

const PACK_SIZE = 9;

function escapeHtml(str) {
  return String(str ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function hashSeed(str) {
  let h = 2166136261;
  const s = String(str || '');
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function shuffleOptions(options, seedStr) {
  const arr = [...options];
  let seed = hashSeed(seedStr);
  for (let i = arr.length - 1; i > 0; i -= 1) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const j = seed % (i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  if (arr.length > 1 && arr[0] === options[0]) {
    [arr[0], arr[1]] = [arr[1], arr[0]];
  }
  return arr;
}

function shuffleWithIndex(items, seedStr = 'seq') {
  const arr = items.map((text, origIndex) => ({ text, origIndex }));
  let seed = hashSeed(seedStr);
  for (let i = arr.length - 1; i > 0; i -= 1) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const j = seed % (i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  if (arr.length > 1 && arr.every((item, idx) => item.origIndex === idx)) {
    [arr[0], arr[1]] = [arr[1], arr[0]];
  }
  return arr;
}

function chunkVocab(list, size = PACK_SIZE) {
  const packs = [];
  for (let i = 0; i < list.length; i += size) {
    packs.push(list.slice(i, i + size));
  }
  return packs;
}

function normalizeInput(s) {
  return String(s || '').replace(/\s+/g, '').trim();
}

export function initUnitApp(unitData) {
  const unitId = unitData.id;
  const vocabList = Array.isArray(unitData.vocabList) ? unitData.vocabList : [];
  const vocabPacks = chunkVocab(vocabList, PACK_SIZE);

  let progress = getUnitProgress(unitId);
  let activeViewStage = progress.currentStage >= 1 && progress.currentStage <= 6 ? progress.currentStage : 1;
  let activeCleanup = () => {};
  let toastTimer = null;

  document.title = `第${unitData.number}单元·${unitData.caseName} — 金笔小侦探`;

  const root = document.getElementById('app');
  if (!root) return;

  root.innerHTML = `
    <header class="topbar">
      <div class="topbar-inner">
        <div class="topbar-title-group">
          <a href="./index.html" class="btn btn-soft btn-sm" aria-label="返回总控大厅">← 大厅</a>
          <div style="min-inline-size:0;">
            <p class="topbar-title">第${unitData.number}单元 · ${escapeHtml(unitData.caseName)}</p>
            <p class="topbar-subtitle">2026新版四上语文 · ${escapeHtml(unitData.lessons)}</p>
          </div>
        </div>
        <div class="topbar-actions">
          <button type="button" class="btn btn-soft btn-sm" id="btn-parent-card">📋 家长抽查卡</button>
          <button type="button" class="btn btn-ghost btn-sm" id="btn-mute" aria-label="切换音效开关"></button>
        </div>
      </div>
    </header>

    <main class="page-shell">
      <section class="case-banner" aria-label="本单元案卷简介">
        <div>
          <span class="pill">🕵️‍♀️ 2026新教材 · 5关升级版 · 必默 ${vocabList.length} 词</span>
          <h1>${unitData.badgeEmoji} ${escapeHtml(unitData.title)}</h1>
          <p><strong>核心要素：</strong>${escapeHtml(unitData.elementTitle)} — ${escapeHtml(unitData.elementSummary)}</p>
        </div>
        <div class="row-wrap">
          <span class="pill" id="banner-status">准备开查</span>
        </div>
      </section>

      <nav class="stage-nav" aria-label="闯关进度导航" id="stage-nav"></nav>
      <section id="stage-host" aria-live="polite"></section>
    </main>

    <!-- 45秒活力充电站原生弹窗 -->
    <dialog id="break-dialog" aria-labelledby="break-dialog-title">
      <div class="dialog-body text-center">
        <div class="pill gold">⚡ 闯关微休时间</div>
        <h1 id="break-dialog-title" class="mt-sm">45 秒活力充电站</h1>
        <div id="break-emoji" style="font-size:2.6rem;line-height:1.1;margin:0.35rem 0;" aria-hidden="true"></div>
        <p id="break-action" style="font-size:1.1rem;font-weight:700;color:var(--brand);margin:0.35rem 0;"></p>
        <p id="break-eye" class="text-sm text-muted"></p>
        <div class="break-ring-wrap" aria-label="休息倒计时">
          <svg viewBox="0 0 120 120" aria-hidden="true">
            <circle cx="60" cy="60" r="52" fill="none" stroke="#E6DCCB" stroke-width="10"></circle>
            <circle id="break-ring-progress" cx="60" cy="60" r="52" fill="none" stroke="#2A7F62" stroke-width="10"
              stroke-linecap="round" stroke-dasharray="326.73" stroke-dashoffset="0"></circle>
          </svg>
          <span class="break-ring-text" id="break-countdown">45</span>
        </div>
        <form method="dialog" class="row-wrap" style="justify-content:center;">
          <button type="submit" value="next" class="btn btn-success btn-lg" id="break-continue-btn" autofocus>
            精力满满，进入下一关 →
          </button>
        </form>
      </div>
    </dialog>

    <!-- 家长 1 分钟抽查卡原生弹窗 -->
    <dialog id="parent-dialog" aria-labelledby="parent-dialog-title">
      <div class="dialog-body">
        <div class="dialog-header">
          <div>
            <span class="pill brand">👨‍👩‍👧 伴学验收助手</span>
            <h1 id="parent-dialog-title" class="mt-sm">家长 1 分钟抽查卡</h1>
          </div>
          <form method="dialog">
            <button type="submit" value="close" class="btn btn-soft btn-sm" aria-label="关闭抽查卡">✕ 关闭</button>
          </form>
        </div>
        <div id="parent-dialog-content"></div>
      </div>
    </dialog>

    <div class="toast" id="toast" role="status" aria-live="polite"></div>
  `;

  const stageNav = root.querySelector('#stage-nav');
  const stageHost = root.querySelector('#stage-host');
  const bannerStatus = root.querySelector('#banner-status');
  const muteBtn = root.querySelector('#btn-mute');
  const parentCardBtn = root.querySelector('#btn-parent-card');
  const breakDialog = root.querySelector('#break-dialog');
  const parentDialog = root.querySelector('#parent-dialog');
  const toastEl = root.querySelector('#toast');

  function showToast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('show'), 2400);
  }

  function updateMuteUI() {
    const muted = isMuted();
    muteBtn.textContent = muted ? '🔇 静音' : '🔊 音效';
    muteBtn.setAttribute('aria-pressed', muted ? 'true' : 'false');
  }

  function refreshProgress() { progress = getUnitProgress(unitId); }

  function isStageUnlocked(stageNum) {
    if (stageNum <= 2) return true; // 允许家长和孩子随时直达第 2 关专项默写词语！
    if (progress.badgeEarned) return true;
    return progress.completedStages.includes(stageNum - 1) || progress.currentStage >= stageNum;
  }

  function renderNav() {
    const doneCount = progress.completedStages.length;
    const masteredCount = progress.masteredWords.length;
    bannerStatus.textContent = progress.badgeEarned
      ? `🏅 已通关 · 词表 ${masteredCount}/${vocabList.length}`
      : `闯关 ${doneCount}/5 · 默词 ${masteredCount}/${vocabList.length}`;

    stageNav.innerHTML = STAGE_META.map((meta) => {
      const done = progress.completedStages.includes(meta.id);
      const active = activeViewStage === meta.id;
      const unlocked = isStageUnlocked(meta.id);
      const icon = done ? '✅' : active ? '🔍' : unlocked ? '' : '🔒';
      return `
        <button type="button"
          class="stage-step ${active ? 'active' : ''} ${done ? 'done' : ''}"
          data-stage="${meta.id}"
          ${unlocked ? '' : 'disabled'}
          aria-current="${active ? 'step' : 'false'}">
          ${icon ? `<span>${icon}</span>` : ''}
          <span>${meta.short}</span>
        </button>
      `;
    }).join('');

    stageNav.querySelectorAll('button[data-stage]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const target = Number(btn.dataset.stage);
        if (!isStageUnlocked(target)) return;
        playTap();
        goToStage(target);
      });
    });
  }

  function setStageDone(stageNum) {
    const set = new Set(progress.completedStages);
    set.add(stageNum);
    const completedStages = Array.from(set).sort((a, b) => a - b);
    const nextStage = Math.max(progress.currentStage, Math.min(6, stageNum + 1));
    progress = saveUnitProgress(unitId, {
      completedStages,
      currentStage: nextStage,
      badgeEarned: progress.badgeEarned || stageNum === 5,
    });
  }

  let breakInterval = null;
  function openBreakDialog(breakIndex, nextStage) {
    const info = unitData.microBreaks[breakIndex] || unitData.microBreaks[0];
    root.querySelector('#break-dialog-title').textContent = info.title;
    root.querySelector('#break-emoji').textContent = info.emoji;
    root.querySelector('#break-action').textContent = info.actionText;
    root.querySelector('#break-eye').textContent = `护眼贴士：${info.eyeTip}`;
    root.querySelector('#break-continue-btn').textContent = '精力满满，进入下一关 →';

    const countdownEl = root.querySelector('#break-countdown');
    const ring = root.querySelector('#break-ring-progress');
    const circumference = 2 * Math.PI * 52;
    let remaining = 45;
    countdownEl.textContent = String(remaining);
    ring.style.strokeDashoffset = '0';

    if (breakInterval) clearInterval(breakInterval);
    breakInterval = setInterval(() => {
      remaining -= 1;
      if (remaining <= 0) {
        clearInterval(breakInterval);
        breakInterval = null;
        countdownEl.textContent = '0';
        ring.style.strokeDashoffset = String(circumference);
        playSuccess();
        root.querySelector('#break-continue-btn').textContent = '🎉 充电完成！立刻出发 →';
      } else {
        countdownEl.textContent = String(remaining);
        ring.style.strokeDashoffset = String(circumference * (1 - remaining / 45));
      }
    }, 1000);

    const onClose = () => {
      if (breakInterval) { clearInterval(breakInterval); breakInterval = null; }
      breakDialog.returnValue = '';
      breakDialog.removeEventListener('close', onClose);
      goToStage(nextStage);
    };
    breakDialog.addEventListener('close', onClose);
    breakDialog.showModal();
  }

  function openParentDialog() {
    refreshProgress();
    const content = root.querySelector('#parent-dialog-content');
    const missedChars = progress.missedChars || [];
    const missedWords = progress.missedWords || [];
    const missedPoints = progress.missedPoints || [];
    const masteredCount = progress.masteredWords.length;

    const wordHtml = missedWords.length > 0
      ? missedWords.map((mw) => `
          <div class="soft-panel warn mt-sm">
            <strong>「${escapeHtml(mw.w)}」</strong>（${escapeHtml(mw.p)}）
            ${mw.wrongInput ? ` — 当时误写：<span style="color:var(--danger);text-decoration:line-through;">${escapeHtml(mw.wrongInput)}</span>` : ''}
          </div>
        `).join('')
      : `<div class="soft-panel success mt-sm">目前零错词！已默对掌握 ${masteredCount} / ${vocabList.length} 词。</div>`;

    const charHtml = missedChars.length > 0
      ? missedChars.map((c) => `
          <div class="soft-panel warn mt-sm">
            <strong>「${escapeHtml(c.char)}」</strong>（${escapeHtml(c.word)}）— ${escapeHtml(c.trap)}
          </div>
        `).join('')
      : '<div class="soft-panel success mt-sm">太棒啦！程序判题未记录到易错单字。</div>';

    const pointHtml = missedPoints.length > 0
      ? `<ul class="mt-sm mb-0" style="padding-left:1.2rem;">${missedPoints.map((p) => `<li>${escapeHtml(p)}</li>`).join('')}</ul>`
      : '<div class="soft-panel success mt-sm">太棒啦！排雷、口述核查与破案全部一次过！</div>';

    const qaHtml = unitData.parentCheck.map((item, idx) => `
      <details class="qa-item">
        <summary>快问 ${idx + 1}：${escapeHtml(item.q)}</summary>
        <p class="text-sm" style="color:var(--danger);margin:0 0 0.35rem;"><strong>防敷衍抓漏点：</strong>${escapeHtml(item.trap)}</p>
        <p class="text-sm mb-0"><strong>参考回答：</strong>${escapeHtml(item.a)}</p>
      </details>
    `).join('');

    content.innerHTML = `
      <p class="text-sm text-muted mb-0">以下是<strong>程序自动判定并记录</strong>的错词、错字与漏点（本单元已默会 <strong>${masteredCount} / ${vocabList.length}</strong> 词）：</p>
      <h2 style="font-size:1.05rem;color:var(--brand);margin:1rem 0 0.25rem;">📝 词语默写错词本（${missedWords.length}）</h2>
      ${wordHtml}
      <h2 style="font-size:1.05rem;color:var(--brand);margin:1rem 0 0.25rem;">✏️ 易错生字（${missedChars.length}）</h2>
      ${charHtml}
      <h2 style="font-size:1.05rem;color:var(--brand);margin:1rem 0 0.25rem;">🧩 知识漏点（${missedPoints.length}）</h2>
      ${pointHtml}
      <h2 style="font-size:1.05rem;color:var(--brand);margin:1rem 0 0.5rem;">🗣️ 3 道 1 分钟口头抓漏快问（点开看答案）</h2>
      ${qaHtml}
      <div class="row-wrap mt-lg" style="justify-content:space-between;border-top:1px dashed var(--border-strong);padding-top:0.9rem;">
        <button type="button" class="btn btn-soft btn-sm" id="btn-reset-unit">🔄 清空本单元进度重练</button>
        <button type="button" class="btn btn-sm" id="btn-close-parent">我知道了</button>
      </div>
    `;

    content.querySelector('#btn-close-parent').addEventListener('click', () => parentDialog.close());

    let confirmReset = false;
    const resetBtn = content.querySelector('#btn-reset-unit');
    resetBtn.addEventListener('click', () => {
      if (!confirmReset) {
        confirmReset = true;
        resetBtn.classList.remove('btn-soft');
        resetBtn.classList.add('btn-danger');
        resetBtn.textContent = '⚠️ 再点一次确认清空重练';
        return;
      }
      resetUnitProgress(unitId);
      refreshProgress();
      parentDialog.close();
      showToast('已重置本单元，重新开查！');
      goToStage(1);
    });

    const onParentClose = () => {
      parentDialog.returnValue = '';
      parentDialog.removeEventListener('close', onParentClose);
    };
    parentDialog.addEventListener('close', onParentClose);
    parentDialog.showModal();
  }

  function goToStage(stageNum) {
    activeCleanup();
    activeCleanup = () => {};
    activeViewStage = stageNum;
    renderNav();
    window.scrollTo({ top: 0, behavior: 'smooth' });

    if (stageNum === 1) renderStage1();
    else if (stageNum === 2) renderStage2Dictation();
    else if (stageNum === 3) renderStage3Elimination();
    else if (stageNum === 4) renderStage4OralCheck();
    else if (stageNum === 5) renderStage5CaseBreaker();
    else renderVictory();
  }

  // ===== 第 1 关：缺笔画显微镜（100% 程序判题 + 错即强制红影描红 & 改选正确） =====
  function renderStage1() {
    const chars = unitData.stage1Chars;
    let idx = Math.min(Math.max(0, progress.stageState.charIndex || 0), chars.length - 1);
    let results = { ...(progress.stageState.charResults || {}) };
    let pad = null;

    function renderCurrentChar() {
      if (pad) { pad.destroy(); pad = null; }
      const item = chars[idx];
      const v = item.verify;
      const shuffledOpts = shuffleOptions(v.options, `${unitId}-${item.char}`);
      let draftValid = false;
      let madeMistake = false;
      let answerSolved = false;
      let redRewriteValid = false;

      const dots = chars.map((c, i) => {
        const res = results[c.char];
        const cls = i === idx ? 'current' : res === 'passed' ? 'passed' : res === 'missed' ? 'missed' : '';
        const label = res === 'passed' ? `${c.char} ✓` : res === 'missed' ? `${c.char} 改` : `字${i + 1}`;
        return `<span class="char-dot ${cls}">${escapeHtml(label)}</span>`;
      }).join('');

      stageHost.innerHTML = `
        <article class="card">
          <div class="stage-header">
            <div>
              <h2>🔬 第 1 关：缺笔画显微镜</h2>
              <p class="text-sm text-muted mb-0">先盲写 → 再由<strong>程序批改易错结构</strong>；答错立刻亮出红影并强制红笔描红 + 改选正确！</p>
            </div>
            <span class="pill gold">约 3~4 分钟 · 第 ${idx + 1} / ${chars.length} 字</span>
          </div>

          <div class="char-progress-dots" aria-label="生字进度">${dots}</div>

          <div class="write-layout-container">
            <div class="write-layout">
              <div id="pad-host"></div>
              <div>
                <span class="pill brand">🕵️‍♀️ 盲写线索（先别偷看字形哦）</span>
                <p class="clue-pinyin mt-sm mb-0">${escapeHtml(item.pinyin)}</p>
                <p class="clue-word">${escapeHtml(item.word.replaceAll(item.char, '（　）'))}</p>
                <p class="text-muted">${escapeHtml(item.clue.replaceAll(item.char, '（　）'))}</p>

                <div class="soft-panel info mt-md">
                  <div class="row-wrap" style="justify-content:space-between;">
                    <span class="pill brand">🤖 程序自动批改</span>
                    <span class="text-sm text-muted" id="s1-stroke-tip">请先在左边田字格盲写（至少 2 笔）</span>
                  </div>
                  <p style="font-weight:700;margin:0.5rem 0 0;">${escapeHtml(v.question)}</p>
                  <div class="option-grid" id="s1-options" style="grid-template-columns:1fr;">
                    ${shuffledOpts.map((opt) => `<button type="button" class="option-btn" data-opt="${escapeHtml(opt)}" disabled style="justify-content:flex-start;"><span>${escapeHtml(opt)}</span></button>`).join('')}
                  </div>
                </div>

                <div class="soft-panel warn mt-md" id="s1-correct-guide" hidden>
                  <p style="font-weight:700;color:var(--danger);margin:0 0 0.35rem;">🚨 程序判定有误 · 立即改错更正！</p>
                  <p class="text-sm mb-0" id="s1-wrong-hint"></p>
                  <div class="row-wrap mt-sm">
                    <span class="pill danger" id="badge-rewrite">① 红笔照影描红 1 遍：未完成</span>
                    <span class="pill danger" id="badge-reanswer">② 改选正确答案：未完成</span>
                  </div>
                </div>

                <div class="trap-card" id="s1-trap-card" hidden>
                  <div class="row-wrap" style="align-items:flex-start;">
                    <span class="trap-card-char">${escapeHtml(item.char)}</span>
                    <div style="flex:1 1 180px;">
                      <span class="pill danger">⚠️ 易缺漏警报</span>
                      <p style="font-weight:700;margin:0.35rem 0 0.2rem;color:var(--danger);">${escapeHtml(item.trapTitle)}</p>
                      <p class="text-sm mb-0">${escapeHtml(item.trapDetail)}</p>
                      <p class="text-sm mt-sm mb-0"><strong>💡 侦探口诀：</strong>${escapeHtml(item.mnemonic)}</p>
                    </div>
                  </div>
                </div>

                <div class="soft-panel success mt-md" id="s1-pass-msg" hidden></div>
                <div class="mt-md" id="s1-next-wrap" hidden>
                  <button type="button" class="btn btn-success btn-lg btn-block" id="s1-next-btn"></button>
                </div>
              </div>
            </div>
          </div>
        </article>
      `;

      const strokeTip = stageHost.querySelector('#s1-stroke-tip');
      const optBtns = Array.from(stageHost.querySelectorAll('#s1-options .option-btn'));
      const correctGuide = stageHost.querySelector('#s1-correct-guide');
      const wrongHintEl = stageHost.querySelector('#s1-wrong-hint');
      const badgeRewrite = stageHost.querySelector('#badge-rewrite');
      const badgeReanswer = stageHost.querySelector('#badge-reanswer');
      const trapCard = stageHost.querySelector('#s1-trap-card');
      const passMsg = stageHost.querySelector('#s1-pass-msg');
      const nextWrap = stageHost.querySelector('#s1-next-wrap');
      const nextBtn = stageHost.querySelector('#s1-next-btn');

      function updateUnlockState() {
        if (madeMistake) {
          badgeRewrite.className = `pill ${redRewriteValid ? 'success' : 'danger'}`;
          badgeRewrite.textContent = redRewriteValid ? '① 红笔照影描红 1 遍：✅ 已完成' : '① 红笔照影描红 1 遍：未完成';
          badgeReanswer.className = `pill ${answerSolved ? 'success' : 'danger'}`;
          badgeReanswer.textContent = answerSolved ? '② 改选正确答案：✅ 已更正' : '② 改选正确答案：未完成';
        }
        const canAdvance = answerSolved && (!madeMistake || redRewriteValid);
        nextWrap.hidden = !canAdvance;
        if (canAdvance) {
          passMsg.hidden = false;
          passMsg.textContent = madeMistake
            ? `🎯 改错更正完成！已用红笔把「${item.char}」描全并选对正确答案～`
            : `✅ 程序批改正确！请对照红影确认「${item.char}」一笔不差。`;
          nextBtn.textContent = idx >= chars.length - 1
            ? '✅ 第 1 关通过，去充 45 秒电再默词语 →'
            : (madeMistake ? '✅ 已更正，继续下一字 →' : '✅ 答对了，继续下一字 →');
        }
      }

      pad = createPencilPad(stageHost.querySelector('#pad-host'), {
        mode: 'tianzige',
        ghostChar: item.char,
        diagonal: true,
        minLength: 140,
        minStrokes: 2,
        onMetricsChange(metrics) {
          if (!madeMistake && !answerSolved) {
            draftValid = metrics.isValid;
            optBtns.forEach((btn) => { btn.disabled = !draftValid; });
            strokeTip.textContent = draftValid
              ? '✨ 笔迹完整！请回答下方程序检验题'
              : `请先在左边田字格盲写（当前已写 ${metrics.strokeCount} 笔）`;
          } else if (madeMistake) {
            redRewriteValid = metrics.isValid;
            updateUnlockState();
          }
        },
      });

      optBtns.forEach((btn) => {
        btn.addEventListener('click', () => {
          if (answerSolved) return;
          if (btn.dataset.opt === v.answer) {
            answerSolved = true;
            playSuccess();
            btn.classList.add('correct');
            optBtns.forEach((b) => { b.disabled = true; });
            pad.setGhostVisible(true);
            trapCard.hidden = false;
            strokeTip.textContent = '✅ 程序已判对';
            if (madeMistake && !redRewriteValid) {
              showToast(`选对啦！别忘了在左侧照着红影把「${item.char}」描完 1 遍！`);
            }
            updateUnlockState();
          } else {
            playHint();
            btn.classList.add('incorrect');
            btn.disabled = true;
            if (!madeMistake) {
              madeMistake = true;
              redRewriteValid = false;
              recordMissedChar(unitId, { char: item.char, word: item.word, trap: item.trapTitle });
              refreshProgress();
              pad.setColor('#C93B2B');
              pad.clear();
              pad.setGhostVisible(true);
              showToast(`答错啦！已亮出红影并切朱红笔，快描红更正「${item.char}」！`);
            } else {
              showToast('还是不对哦，对照口诀再改选一次！');
            }
            correctGuide.hidden = false;
            wrongHintEl.textContent = v.wrongHint;
            trapCard.hidden = false;
            strokeTip.textContent = '⚠️ 请完成红笔描红并改选正确';
            updateUnlockState();
          }
        });
      });

      nextBtn.addEventListener('click', () => {
        results[item.char] = madeMistake ? 'missed' : 'passed';
        const isLast = idx >= chars.length - 1;
        progress = saveUnitProgress(unitId, {
          stageState: { charIndex: isLast ? 0 : idx + 1, charResults: results },
        });
        if (!isLast) {
          playSuccess();
          idx += 1;
          renderCurrentChar();
        } else {
          playBadge();
          setStageDone(1);
          showToast('第 1 关通关！充会儿电进入词语默写营！');
          openBreakDialog(0, 2);
        }
      });
    }

    renderCurrentChar();
    activeCleanup = () => { if (pad) { pad.destroy(); pad = null; } };
  }

  // ===== 第 2 关：完整词表分组默写营（PDF 全部 420 词 · 9 词短回合 · 100% 程序逐字批改 + 错即强制描红 & 重默） =====
  function renderStage2Dictation() {
    let activePackIdx = Number.isInteger(progress.stageState.s2PackIndex) ? progress.stageState.s2PackIndex : 0;
    if (activePackIdx >= vocabPacks.length) activePackIdx = 0;
    if (activePackIdx === -1 && progress.missedWords.length === 0) activePackIdx = 0;

    let inputMode = 'text'; // 'text'（手写/Apple Pencil 随手写/键盘） | 'tiles'（形近字块拼词）
    let subView = 'preview'; // 'preview' | 'quiz' | 'packDone'
    let wordIdx = 0;
    let currentPackWords = [];
    let pad = null;

    function destroyPad() {
      if (pad) { pad.destroy(); pad = null; }
    }

    function getPackWords(pIdx) {
      if (pIdx === -1) {
        return progress.missedWords.map((mw) => ({ w: mw.w, p: mw.p }));
      }
      return vocabPacks[pIdx] || [];
    }

    function renderPackHeaderHtml() {
      refreshProgress();
      const masteredSet = new Set(progress.masteredWords);
      const totalMastered = vocabList.filter((it) => masteredSet.has(it.w)).length;
      const pct = vocabList.length > 0 ? Math.round((totalMastered / vocabList.length) * 100) : 0;
      const allDone = totalMastered === vocabList.length && vocabList.length > 0;

      const packBtns = vocabPacks.map((pack, i) => {
        const doneInPack = pack.filter((it) => masteredSet.has(it.w)).length;
        const isDone = doneInPack === pack.length;
        const isActive = activePackIdx === i;
        return `<button type="button" class="pack-btn ${isActive ? 'active' : ''} ${isDone ? 'done' : ''}" data-pack="${i}">${isDone ? '✅ ' : ''}第${i + 1}组 (${doneInPack}/${pack.length})</button>`;
      }).join('');

      const wrongCount = progress.missedWords.length;
      const wrongPackBtn = wrongCount > 0
        ? `<button type="button" class="pack-btn wrong-pack ${activePackIdx === -1 ? 'active' : ''}" data-pack="-1">🔴 错词巩固营 (${wrongCount})</button>`
        : '';

      return `
        <div class="stage-header">
          <div>
            <h2>✍️ 第 2 关：完整词语默写营（写字表 + 词语表）</h2>
            <p class="text-sm text-muted mb-0">共 <strong>${vocabList.length} 个必默词</strong>，拆成 ${vocabPacks.length} 个短小组。完成任意 1 组即可解锁第 3 关，可分天默完拿大满贯！</p>
          </div>
          <span class="pill ${allDone ? 'success' : 'gold'}">${allDone ? '🏅 全词表默写大满贯' : `总掌握 ${totalMastered} / ${vocabList.length} 词 (${pct}%)`}</span>
        </div>
        <div class="progress-track mb-0" style="background:var(--bg-subtle);block-size:10px;">
          <div class="progress-fill" style="width:${pct}%;background:var(--success);"></div>
        </div>
        <div class="pack-grid" aria-label="词表分组">${packBtns}${wrongPackBtn}</div>
      `;
    }

    function bindPackSwitchers() {
      stageHost.querySelectorAll('.pack-btn[data-pack]').forEach((btn) => {
        btn.addEventListener('click', () => {
          playTap();
          destroyPad();
          activePackIdx = Number(btn.dataset.pack);
          saveUnitProgress(unitId, { stageState: { s2PackIndex: activePackIdx } });
          wordIdx = 0;
          currentPackWords = getPackWords(activePackIdx);
          subView = activePackIdx === -1 ? 'quiz' : 'preview';
          render();
        });
      });
    }

    function renderPreview() {
      destroyPad();
      currentPackWords = getPackWords(activePackIdx);
      if (currentPackWords.length === 0) {
        activePackIdx = 0;
        currentPackWords = getPackWords(0);
      }

      const packTitle = activePackIdx === -1
        ? `🔴 错词巩固营（共 ${currentPackWords.length} 词）`
        : `第 ${activePackIdx + 1} 组 · 本组 ${currentPackWords.length} 个必默词`;

      stageHost.innerHTML = `
        <article class="card">
          ${renderPackHeaderHtml()}
          <div class="soft-panel info">
            <div class="row-wrap" style="justify-content:space-between;">
              <strong>📖 30 秒速览复习卡 · ${escapeHtml(packTitle)}</strong>
              <span class="text-sm text-muted">点击任意词卡可听读音 🔊</span>
            </div>
            <div class="vocab-preview-grid">
              ${currentPackWords.map((it) => `
                <button type="button" class="vocab-preview-card" data-speak="${escapeHtml(it.w)}">
                  <span class="vocab-preview-py">${escapeHtml(it.p)}</span>
                  <span class="vocab-preview-word">${escapeHtml(it.w)}</span>
                </button>
              `).join('')}
            </div>
            <p class="text-sm text-muted mb-0">小提示：看准每个易错字的偏旁与笔画，点击下方开始后<strong>词卡会立刻隐藏</strong>，由程序逐字批改默写！</p>
          </div>
          <div class="mt-md">
            <button type="button" class="btn btn-gold btn-lg btn-block" id="btn-start-dictation">
              ✍️ 记好啦，隐藏词卡开始程序默写（${currentPackWords.length} 词）→
            </button>
          </div>
        </article>
      `;

      bindPackSwitchers();
      stageHost.querySelectorAll('.vocab-preview-card').forEach((card) => {
        card.addEventListener('click', () => {
          playTap();
          speakChinese(card.dataset.speak);
        });
      });
      stageHost.querySelector('#btn-start-dictation').addEventListener('click', () => {
        playTap();
        wordIdx = 0;
        subView = 'quiz';
        render();
      });
    }

    function renderQuiz() {
      destroyPad();
      if (wordIdx >= currentPackWords.length) {
        subView = 'packDone';
        render();
        return;
      }

      const target = currentPackWords[wordIdx];
      const answerChars = Array.from(target.w);
      const distractors = getDistractorChars(target.w, vocabList, Math.max(4, answerChars.length + 1));
      const tilePool = shuffleWithIndex([...answerChars, ...distractors], `${unitId}-vp-${activePackIdx}-${target.w}`);

      let placedTiles = []; // tilePool index[]
      let isComposing = false;
      let madeMistake = false;
      let firstWrongChar = answerChars[0];
      let redTraceDone = false;
      let correctionSolved = false;
      let firstPassSolved = false;

      stageHost.innerHTML = `
        <article class="card">
          ${renderPackHeaderHtml()}

          <div class="soft-panel" style="background:var(--bg-paper);">
            <div class="row-wrap" style="justify-content:space-between;">
              <span class="pill brand">${activePackIdx === -1 ? '🔴 错词重默' : `第 ${activePackIdx + 1} 组`} · 第 ${wordIdx + 1} / ${currentPackWords.length} 词</span>
              <button type="button" class="btn btn-soft btn-sm" id="btn-speak-word">🔊 报听写语音</button>
            </div>

            <p class="dictation-pinyin">${escapeHtml(target.p)}</p>
            <p class="text-sm text-muted text-center mb-0" id="dict-mode-hint">
              ${inputMode === 'text' ? '可用 iPad Apple Pencil 随手写（或手写/拼音键盘）直接输入汉字：' : '按顺序点击下面字块拼出正确词语（里面混入了形近干扰字哦！）：'}
            </p>

            <div class="mode-switch-row">
              <button type="button" class="btn btn-sm ${inputMode === 'text' ? 'btn-gold' : 'btn-soft'}" id="mode-text">✍️ 手写 / 键盘默写</button>
              <button type="button" class="btn btn-sm ${inputMode === 'tiles' ? 'btn-gold' : 'btn-soft'}" id="mode-tiles">🧩 形近字块拼词</button>
            </div>

            <!-- 模式 A：直接默写输入框 -->
            <div id="dict-text-area" class="mt-md" ${inputMode === 'text' ? '' : 'hidden'}>
              <input type="text" class="dictation-input" id="dict-input"
                placeholder="在此默写 ${answerChars.length} 个汉字"
                autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" enterkeyhint="done" />
              <div class="row-wrap mt-sm" style="justify-content:center;">
                <button type="button" class="btn btn-gold btn-lg" id="btn-submit-text">🤖 提交程序批改</button>
              </div>
            </div>

            <!-- 模式 B：形近字块拼词 -->
            <div id="dict-tiles-area" class="mt-md" ${inputMode === 'tiles' ? '' : 'hidden'}>
              <div class="builder-slots" id="dict-slots" style="justify-content:center;"></div>
              <div class="builder-pool" id="dict-pool" style="justify-content:center;"></div>
              <div class="row-wrap mt-sm" style="justify-content:center;">
                <button type="button" class="btn btn-gold btn-lg" id="btn-submit-tiles" disabled>🤖 提交程序批改</button>
                <button type="button" class="btn btn-soft btn-sm" id="btn-clear-tiles">↩️ 清空重拼</button>
              </div>
            </div>
          </div>

          <!-- 程序一次判对反馈 -->
          <div class="soft-panel success mt-md" id="dict-pass-box" hidden>
            <p class="mb-0 text-center" style="font-size:1.15rem;font-weight:700;" id="dict-pass-text"></p>
          </div>

          <!-- 程序判错 → 强制双条件改错更正 -->
          <div class="soft-panel warn mt-md" id="dict-error-box" hidden>
            <p style="font-weight:700;color:var(--danger);margin:0 0 0.25rem;">🚨 程序判定有误 · 立即改错更正！</p>
            <p class="text-sm mb-0">已自动收录进「🔴 错词巩固营」与「家长抽查卡」。看看哪一字写错/漏写了：</p>
            <div class="diff-row" id="dict-diff-row"></div>

            <div class="write-layout-container mt-md">
              <div class="write-layout">
                <div id="dict-trace-pad"></div>
                <div class="stack">
                  <div class="row-wrap">
                    <span class="pill danger" id="dict-badge-trace">① 红笔描红错字：未完成</span>
                    <span class="pill danger" id="dict-badge-rewrite">② 更正框默写全对：未完成</span>
                  </div>
                  <p class="text-sm mb-0" id="dict-trace-tip"></p>
                  <label class="text-sm" style="font-weight:700;" for="dict-fix-input">在这里把正确词语完整重默 1 遍：</label>
                  <input type="text" class="dictation-input" id="dict-fix-input"
                    placeholder="对照重默「${escapeHtml(target.w)}」"
                    autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" enterkeyhint="done" />
                  <button type="button" class="btn btn-danger" id="btn-submit-fix">🤖 核验更正默写</button>
                  <p class="text-sm mb-0" id="dict-fix-fb" hidden></p>
                </div>
              </div>
            </div>
          </div>

          <div class="mt-md" id="dict-next-wrap" hidden>
            <button type="button" class="btn btn-success btn-lg btn-block" id="btn-dict-next">
              ${wordIdx >= currentPackWords.length - 1 ? '🎉 完成本组最后 1 词 →' : '✅ 下一词 →'}
            </button>
          </div>
        </article>
      `;

      bindPackSwitchers();

      const speakBtn = stageHost.querySelector('#btn-speak-word');
      const modeTextBtn = stageHost.querySelector('#mode-text');
      const modeTilesBtn = stageHost.querySelector('#mode-tiles');
      const textArea = stageHost.querySelector('#dict-text-area');
      const tilesArea = stageHost.querySelector('#dict-tiles-area');
      const modeHint = stageHost.querySelector('#dict-mode-hint');
      const dictInput = stageHost.querySelector('#dict-input');
      const submitTextBtn = stageHost.querySelector('#btn-submit-text');
      const slotsEl = stageHost.querySelector('#dict-slots');
      const poolEl = stageHost.querySelector('#dict-pool');
      const submitTilesBtn = stageHost.querySelector('#btn-submit-tiles');
      const clearTilesBtn = stageHost.querySelector('#btn-clear-tiles');
      const passBox = stageHost.querySelector('#dict-pass-box');
      const passText = stageHost.querySelector('#dict-pass-text');
      const errorBox = stageHost.querySelector('#dict-error-box');
      const diffRow = stageHost.querySelector('#dict-diff-row');
      const badgeTrace = stageHost.querySelector('#dict-badge-trace');
      const badgeRewrite = stageHost.querySelector('#dict-badge-rewrite');
      const traceTip = stageHost.querySelector('#dict-trace-tip');
      const fixInput = stageHost.querySelector('#dict-fix-input');
      const submitFixBtn = stageHost.querySelector('#btn-submit-fix');
      const fixFb = stageHost.querySelector('#dict-fix-fb');
      const nextWrap = stageHost.querySelector('#dict-next-wrap');
      const nextBtn = stageHost.querySelector('#btn-dict-next');

      speakBtn.addEventListener('click', () => {
        playTap();
        const ok = speakChinese(target.w);
        if (!ok) showToast(`当前浏览器不支持语音播报，请看拼音「${target.p}」`);
      });

      modeTextBtn.addEventListener('click', () => {
        if (firstPassSolved || madeMistake) return;
        playTap();
        inputMode = 'text';
        textArea.hidden = false;
        tilesArea.hidden = true;
        modeTextBtn.className = 'btn btn-sm btn-gold';
        modeTilesBtn.className = 'btn btn-sm btn-soft';
        modeHint.textContent = '可用 iPad Apple Pencil 随手写（或手写/拼音键盘）直接输入汉字：';
      });

      modeTilesBtn.addEventListener('click', () => {
        if (firstPassSolved || madeMistake) return;
        playTap();
        inputMode = 'tiles';
        textArea.hidden = true;
        tilesArea.hidden = false;
        modeTextBtn.className = 'btn btn-sm btn-soft';
        modeTilesBtn.className = 'btn btn-sm btn-gold';
        modeHint.textContent = '按顺序点击下面字块拼出正确词语（里面混入了形近干扰字哦！）：';
        renderTiles();
      });

      function renderTiles() {
        slotsEl.innerHTML = placedTiles.length === 0
          ? `<span class="text-sm text-muted">点击下方字块拼满 ${answerChars.length} 个字…</span>`
          : placedTiles.map((poolIdx, pos) => `
              <button type="button" class="builder-chip placed" data-pos="${pos}" style="font-family:var(--font-kai);font-size:1.45rem;">
                ${escapeHtml(tilePool[poolIdx].text)}
              </button>
            `).join('');

        poolEl.innerHTML = tilePool.map((entry, poolIdx) => `
          <button type="button" class="builder-chip" data-pool-idx="${poolIdx}"
            style="font-family:var(--font-kai);font-size:1.45rem;min-inline-size:56px;"
            ${placedTiles.includes(poolIdx) || firstPassSolved || madeMistake ? 'disabled' : ''}>
            ${escapeHtml(entry.text)}
          </button>
        `).join('');

        submitTilesBtn.disabled = placedTiles.length !== answerChars.length || firstPassSolved || madeMistake;

        slotsEl.querySelectorAll('button[data-pos]').forEach((b) => {
          b.addEventListener('click', () => {
            if (firstPassSolved || madeMistake) return;
            playTap();
            placedTiles.splice(Number(b.dataset.pos), 1);
            renderTiles();
          });
        });
        poolEl.querySelectorAll('button[data-pool-idx]').forEach((b) => {
          b.addEventListener('click', () => {
            if (firstPassSolved || madeMistake || placedTiles.length >= answerChars.length) return;
            playTap();
            placedTiles.push(Number(b.dataset.poolIdx));
            renderTiles();
          });
        });
      }
      renderTiles();

      clearTilesBtn.addEventListener('click', () => {
        if (firstPassSolved || madeMistake) return;
        playTap();
        placedTiles = [];
        renderTiles();
      });

      function updateCorrectionUnlock() {
        badgeTrace.className = `pill ${redTraceDone ? 'success' : 'danger'}`;
        badgeTrace.textContent = redTraceDone
          ? `① 红笔描红「${firstWrongChar}」：✅ 已完成`
          : `① 红笔描红「${firstWrongChar}」：未完成`;
        badgeRewrite.className = `pill ${correctionSolved ? 'success' : 'danger'}`;
        badgeRewrite.textContent = correctionSolved
          ? '② 更正框默写全对：✅ 已更正'
          : '② 更正框默写全对：未完成';

        const ok = redTraceDone && correctionSolved;
        nextWrap.hidden = !ok;
        if (ok) {
          passBox.hidden = false;
          passText.textContent = `🎯 改错更正完成！记住「${target.w}」（${target.p}）！`;
          nextBtn.textContent = wordIdx >= currentPackWords.length - 1 ? '✅ 已更正，完成本组 →' : '✅ 已更正，下一词 →';
        }
      }

      function evaluateAttempt(rawGot) {
        const got = normalizeInput(rawGot);
        if (!got) {
          showToast('先写完这个词语再提交批改哦～');
          return;
        }
        if (firstPassSolved || madeMistake) return;

        if (got === target.w) {
          firstPassSolved = true;
          playSuccess();
          recordMasteredWord(unitId, target.w);
          if (activePackIdx === -1) {
            removeMissedWord(unitId, target.w);
          }
          refreshProgress();
          dictInput.disabled = true;
          dictInput.classList.add('ok');
          submitTextBtn.disabled = true;
          submitTilesBtn.disabled = true;
          clearTilesBtn.disabled = true;
          passBox.hidden = false;
          passText.textContent = `✅ 程序批改全对！「${target.w}」（${target.p}）`;
          nextWrap.hidden = false;
        } else {
          madeMistake = true;
          playHint();
          recordMissedWord(unitId, { w: target.w, p: target.p, wrongInput: got });
          refreshProgress();
          dictInput.disabled = true;
          dictInput.classList.add('bad');
          submitTextBtn.disabled = true;
          submitTilesBtn.disabled = true;
          clearTilesBtn.disabled = true;

          // 逐字对比 Diff
          const gotChars = Array.from(got);
          firstWrongChar = answerChars[0];
          let pickedWrong = false;
          diffRow.innerHTML = answerChars.map((stdCh, i) => {
            const g = gotChars[i] || '';
            const ok = g === stdCh;
            if (!ok && !pickedWrong) {
              firstWrongChar = stdCh;
              pickedWrong = true;
            }
            return `
              <div class="diff-char ${ok ? 'ok' : 'bad'}">
                <span class="dc-std">${escapeHtml(stdCh)}</span>
                <span class="dc-got">${ok ? '✓ 写对' : g ? `误写:${escapeHtml(g)}` : '漏写'}</span>
              </div>
            `;
          }).join('');

          traceTip.innerHTML = `请用 Apple Pencil 在左侧田字格照红影把写错的「<strong style="color:var(--danger);">${escapeHtml(firstWrongChar)}</strong>」描红 1 遍：`;
          errorBox.hidden = false;
          updateCorrectionUnlock();

          destroyPad();
          pad = createPencilPad(stageHost.querySelector('#dict-trace-pad'), {
            mode: 'tianzige',
            ghostChar: firstWrongChar,
            diagonal: true,
            initialColor: '#C93B2B',
            minLength: 120,
            minStrokes: 2,
            onMetricsChange(metrics) {
              redTraceDone = metrics.isValid;
              updateCorrectionUnlock();
            },
          });
          pad.setGhostVisible(true);
          showToast(`发现错字！快用红笔描红「${firstWrongChar}」并在更正框重默！`);
        }
      }

      dictInput.addEventListener('compositionstart', () => { isComposing = true; });
      dictInput.addEventListener('compositionend', () => { isComposing = false; });
      dictInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !isComposing) {
          e.preventDefault();
          evaluateAttempt(dictInput.value);
        }
      });
      submitTextBtn.addEventListener('click', () => evaluateAttempt(dictInput.value));
      submitTilesBtn.addEventListener('click', () => {
        evaluateAttempt(placedTiles.map((idx) => tilePool[idx].text).join(''));
      });

      let fixComposing = false;
      function checkFixInput() {
        const val = normalizeInput(fixInput.value);
        if (val === target.w) {
          correctionSolved = true;
          playSuccess();
          fixInput.disabled = true;
          fixInput.classList.remove('bad');
          fixInput.classList.add('ok');
          submitFixBtn.disabled = true;
          fixFb.hidden = false;
          fixFb.style.color = 'var(--success)';
          fixFb.textContent = redTraceDone
            ? '✅ 重默完全正确！'
            : '✅ 重默完全正确！再完成左侧红笔描红 1 遍就能继续下一词！';
          updateCorrectionUnlock();
        } else {
          playHint();
          fixInput.classList.add('bad');
          fixFb.hidden = false;
          fixFb.style.color = 'var(--danger)';
          fixFb.textContent = `还差一点哦！请对照上方大字重新完整输入「${target.w}」。`;
        }
      }
      fixInput.addEventListener('compositionstart', () => { fixComposing = true; });
      fixInput.addEventListener('compositionend', () => { fixComposing = false; });
      fixInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !fixComposing) {
          e.preventDefault();
          checkFixInput();
        }
      });
      submitFixBtn.addEventListener('click', checkFixInput);

      nextBtn.addEventListener('click', () => {
        destroyPad();
        wordIdx += 1;
        if (wordIdx >= currentPackWords.length) {
          playBadge();
          setStageDone(2);
          subView = 'packDone';
        }
        render();
      });
    }

    function renderPackDone() {
      destroyPad();
      refreshProgress();
      const masteredSet = new Set(progress.masteredWords);
      const totalMastered = vocabList.filter((it) => masteredSet.has(it.w)).length;
      const nextPack = vocabPacks.findIndex((pack) => pack.some((it) => !masteredSet.has(it.w)));

      stageHost.innerHTML = `
        <article class="card text-center">
          ${renderPackHeaderHtml()}
          <div style="font-size:3rem;line-height:1.1;margin:0.5rem 0;">🎉</div>
          <h2 style="color:var(--brand);margin:0 0 0.4rem;">
            ${activePackIdx === -1 ? '错词巩固营这一轮全部更正通过！' : `第 ${activePackIdx + 1} 组 ${currentPackWords.length} 个词全部默写通关！`}
          </h2>
          <p class="text-muted">本单元必默词表已掌握 <strong>${totalMastered} / ${vocabList.length} 词</strong>。已解锁第 3 关，你也可以趁热再默一组！</p>
          <div class="row-wrap" style="justify-content:center;margin-top:1rem;">
            <button type="button" class="btn btn-success btn-lg" id="btn-go-break-s3">⚡ 去充 45 秒电，闯第 3 关 →</button>
            ${nextPack !== -1 ? `<button type="button" class="btn btn-gold btn-lg" id="btn-next-pack">📚 趁热再默第 ${nextPack + 1} 组</button>` : ''}
            ${progress.missedWords.length > 0 ? `<button type="button" class="btn btn-danger btn-sm" id="btn-retry-wrong">🔴 立刻清零错词营 (${progress.missedWords.length})</button>` : ''}
          </div>
        </article>
      `;

      bindPackSwitchers();
      stageHost.querySelector('#btn-go-break-s3').addEventListener('click', () => openBreakDialog(1, 3));
      const nextPackBtn = stageHost.querySelector('#btn-next-pack');
      if (nextPackBtn) {
        nextPackBtn.addEventListener('click', () => {
          activePackIdx = nextPack;
          saveUnitProgress(unitId, { stageState: { s2PackIndex: activePackIdx } });
          currentPackWords = getPackWords(activePackIdx);
          wordIdx = 0;
          subView = 'preview';
          render();
        });
      }
      const retryWrongBtn = stageHost.querySelector('#btn-retry-wrong');
      if (retryWrongBtn) {
        retryWrongBtn.addEventListener('click', () => {
          activePackIdx = -1;
          currentPackWords = getPackWords(-1);
          wordIdx = 0;
          subView = 'quiz';
          render();
        });
      }
    }

    function render() {
      if (subView === 'preview') renderPreview();
      else if (subView === 'quiz') renderQuiz();
      else renderPackDone();
    }

    render();
    activeCleanup = () => { destroyPad(); };
  }

  // ===== 第 3 关：古诗文 / 日积月累排雷（100% 程序判对错） =====
  function renderStage3Elimination() {
    const items = unitData.stage2Items;
    const doneSet = new Set(progress.stageState.s3Done || []);
    let idx = Math.min(Math.max(0, progress.stageState.s3Index || 0), items.length - 1);

    function renderItem() {
      const item = items[idx];
      const dots = items.map((_, i) => {
        const cls = i === idx ? 'current' : doneSet.has(i) ? 'passed' : '';
        return `<span class="char-dot ${cls}">雷${i + 1}</span>`;
      }).join('');

      if (item.type === 'spot_error') {
        const chars = Array.from(item.flawedText);
        const punctRegex = /[，。？！、；：“”‘’（）《》·—…\s]/;
        const fixOpts = shuffleOptions(item.fixOptions, `${unitId}-s3-fix-${idx}`);
        let found = false;
        let chosenFix = false;

        stageHost.innerHTML = `
          <article class="card">
            <div class="stage-header">
              <div>
                <h2>💣 第 3 关：古诗文 / 积累排雷</h2>
                <p class="text-sm text-muted mb-0">题型：火眼金睛抓错字 — 揪出卧底错字并立即改对，程序判对才过关！</p>
              </div>
              <span class="pill gold">约 3~4 分钟 · 第 ${idx + 1} / ${items.length} 题</span>
            </div>

            <div class="char-progress-dots">${dots}</div>
            <span class="pill brand">📍 ${escapeHtml(item.source)}</span>
            <p class="text-sm text-muted mt-sm">${escapeHtml(item.instruction || '仔细逐字检查，点出那个写错的字：')}</p>

            <div class="sentence-box" id="s3-sentence">
              ${chars.map((ch, i) => (punctRegex.test(ch)
                ? `<span class="punct-span">${escapeHtml(ch)}</span>`
                : `<button type="button" class="char-tile-btn" data-idx="${i}">${escapeHtml(ch)}</button>`)).join('')}
            </div>

            <div class="soft-panel info" id="s3-feedback" hidden></div>
            <div id="s3-fix-area" class="mt-md" hidden>
              <p style="font-weight:700;margin:0;color:var(--brand);">抓到卧底「<span style="color:var(--danger);">${escapeHtml(item.wrongChar)}</span>」啦！请立即选出正确的字替换它：</p>
              <div class="option-grid" id="s3-fix-options">
                ${fixOpts.map((opt) => `<button type="button" class="option-btn" data-opt="${escapeHtml(opt)}" style="justify-content:center;font-family:var(--font-kai);font-size:1.5rem;">${escapeHtml(opt)}</button>`).join('')}
              </div>
            </div>

            <div class="mt-lg" id="s3-next-wrap" hidden>
              <button type="button" class="btn btn-success btn-lg btn-block" id="s3-next-btn">
                ${idx >= items.length - 1 ? '✅ 排雷完成，进入活力充电站 →' : '✅ 排雷成功，下一题 →'}
              </button>
            </div>
          </article>
        `;

        const feedback = stageHost.querySelector('#s3-feedback');
        const fixArea = stageHost.querySelector('#s3-fix-area');
        const nextWrap = stageHost.querySelector('#s3-next-wrap');

        stageHost.querySelectorAll('.char-tile-btn').forEach((btn) => {
          btn.addEventListener('click', () => {
            if (found) return;
            const pickedChar = btn.textContent;
            const pickedIdx = Number(btn.dataset.idx);
            const isCorrectTarget = typeof item.wrongIndex === 'number'
              ? pickedIdx === item.wrongIndex
              : pickedChar === item.wrongChar;
            if (isCorrectTarget) {
              found = true;
              playSuccess();
              btn.classList.add('found');
              fixArea.hidden = false;
              feedback.hidden = true;
            } else {
              playHint();
              btn.classList.add('wrong-pick');
              recordMissedPoint(unitId, `${item.source}：误点「${pickedChar}」`);
              feedback.hidden = false;
              feedback.className = 'soft-panel warn';
              feedback.innerHTML = `「${escapeHtml(pickedChar)}」没有错哦～再放慢速度逐字盯仔细！`;
            }
          });
        });

        stageHost.querySelectorAll('#s3-fix-options .option-btn').forEach((optBtn) => {
          optBtn.addEventListener('click', () => {
            if (chosenFix) return;
            const val = optBtn.dataset.opt;
            if (val === item.rightChar) {
              chosenFix = true;
              playSuccess();
              optBtn.classList.add('correct');
              stageHost.querySelectorAll('#s3-fix-options .option-btn').forEach((b) => { b.disabled = true; });
              feedback.hidden = false;
              feedback.className = 'soft-panel success';
              feedback.innerHTML = `<strong>🎯 程序判对！</strong>${escapeHtml(item.explanation)}`;
              nextWrap.hidden = false;
              doneSet.add(idx);
              progress = saveUnitProgress(unitId, { stageState: { s3Done: Array.from(doneSet), s3Index: idx } });
            } else {
              playHint();
              optBtn.classList.add('incorrect');
              optBtn.disabled = true;
              recordMissedPoint(unitId, `${item.source}：易混「${item.wrongChar} / ${item.rightChar}」`);
              feedback.hidden = false;
              feedback.className = 'soft-panel warn';
              feedback.innerHTML = `🚨 改错不对哦！不是「${escapeHtml(val)}」，想想偏旁和意思立即重选！`;
            }
          });
        });

        stageHost.querySelector('#s3-next-btn').addEventListener('click', () => {
          if (idx < items.length - 1) {
            idx += 1;
            saveUnitProgress(unitId, { stageState: { s3Index: idx } });
            renderItem();
          } else {
            playBadge();
            setStageDone(3);
            showToast('第 3 关通关！起来伸个懒腰吧～');
            openBreakDialog(2, 4);
          }
        });
      } else {
        const parts = item.template.split('____');
        const fillOpts = shuffleOptions(item.options, `${unitId}-s3-fill-${idx}`);
        let solved = false;

        stageHost.innerHTML = `
          <article class="card">
            <div class="stage-header">
              <div>
                <h2>💣 第 3 关：古诗文 / 积累排雷</h2>
                <p class="text-sm text-muted mb-0">题型：高频易错关键字精准填空 — 程序判对才解锁下一题！</p>
              </div>
              <span class="pill gold">约 3~4 分钟 · 第 ${idx + 1} / ${items.length} 题</span>
            </div>

            <div class="char-progress-dots">${dots}</div>
            <span class="pill brand">📍 ${escapeHtml(item.source)}</span>
            <div class="sentence-box mt-sm">
              ${escapeHtml(parts[0])}<span class="blank-slot" id="s3-blank">？</span>${escapeHtml(parts[1] || '')}
            </div>
            ${item.hint ? `<p class="text-sm text-muted"><strong>线索：</strong>${escapeHtml(item.hint)}</p>` : ''}

            <div class="option-grid" id="s3-fill-options">
              ${fillOpts.map((opt) => `<button type="button" class="option-btn" data-opt="${escapeHtml(opt)}" style="justify-content:center;font-family:var(--font-kai);font-size:1.3rem;">${escapeHtml(opt)}</button>`).join('')}
            </div>

            <div class="soft-panel info mt-md" id="s3-feedback" hidden></div>
            <div class="mt-lg" id="s3-next-wrap" hidden>
              <button type="button" class="btn btn-success btn-lg btn-block" id="s3-next-btn">
                ${idx >= items.length - 1 ? '✅ 排雷完成，进入活力充电站 →' : '✅ 答对了，下一题 →'}
              </button>
            </div>
          </article>
        `;

        const blankEl = stageHost.querySelector('#s3-blank');
        const feedback = stageHost.querySelector('#s3-feedback');
        const nextWrap = stageHost.querySelector('#s3-next-wrap');

        stageHost.querySelectorAll('#s3-fill-options .option-btn').forEach((btn) => {
          btn.addEventListener('click', () => {
            if (solved) return;
            const val = btn.dataset.opt;
            if (val === item.answer) {
              solved = true;
              playSuccess();
              btn.classList.add('correct');
              stageHost.querySelectorAll('#s3-fill-options .option-btn').forEach((b) => { b.disabled = true; });
              blankEl.textContent = val;
              blankEl.classList.add('correct');
              feedback.hidden = false;
              feedback.className = 'soft-panel success mt-md';
              feedback.innerHTML = `<strong>🎯 程序判对！</strong>${escapeHtml(item.explanation)}`;
              nextWrap.hidden = false;
              doneSet.add(idx);
              progress = saveUnitProgress(unitId, { stageState: { s3Done: Array.from(doneSet), s3Index: idx } });
            } else {
              playHint();
              btn.classList.add('incorrect');
              btn.disabled = true;
              recordMissedPoint(unitId, `${item.source}：易错填空「${item.answer}」`);
              feedback.hidden = false;
              feedback.className = 'soft-panel warn mt-md';
              feedback.innerHTML = `🚨 「${escapeHtml(val)}」不对哦，想想字义立刻重选！`;
            }
          });
        });

        stageHost.querySelector('#s3-next-btn').addEventListener('click', () => {
          if (idx < items.length - 1) {
            idx += 1;
            saveUnitProgress(unitId, { stageState: { s3Index: idx } });
            renderItem();
          } else {
            playBadge();
            setStageDone(3);
            showToast('第 3 关通关！起来伸个懒腰吧～');
            openBreakDialog(2, 4);
          }
        });
      }
    }

    renderItem();
  }

  // ===== 第 4 关：语文要素口述核查（录音 + 100% 程序逐条出题检验，零自评！） =====
  function renderStage4OralCheck() {
    const sc = unitData.stage3SelfCheck;
    let recorded = Boolean(progress.stageState.s4Recorded);
    const passedIds = new Set(Array.isArray(progress.stageState.s4Passed) ? progress.stageState.s4Passed : []);
    let scratchPad = null;
    let recorder = null;

    stageHost.innerHTML = `
      <article class="card">
        <div class="stage-header">
          <div>
            <h2>🎙️ 第 4 关：语文要素核查</h2>
            <p class="text-sm text-muted mb-0">先开口说满 5 秒，再由<strong>程序逐条出题检验</strong>核心要点，答错立即纠偏重选！</p>
          </div>
          <span class="pill gold">约 4 分钟</span>
        </div>

        <div class="soft-panel info">
          <span class="pill brand">🕵️‍♀️ 案情自述任务</span>
          <p style="font-size:1.06rem;font-weight:700;margin:0.45rem 0 0.25rem;">${escapeHtml(sc.prompt)}</p>
          <p class="text-sm text-muted mb-0"><strong>悄悄话提示：</strong>${escapeHtml(sc.scaffoldingHint)}</p>
        </div>

        <div class="mt-md">
          <p style="font-weight:700;font-size:0.95rem;margin:0 0 0.4rem;">✏️ Apple Pencil 关键词草稿区（选填，边写提纲边说更容易答全）</p>
          <div id="s4-scratch"></div>
        </div>

        <div class="mt-md" id="s4-recorder"></div>

        <section class="mt-lg" id="s4-checklist-wrap" ${recorded ? '' : 'hidden'}>
          <div class="row-wrap" style="justify-content:space-between;">
            <h3 style="font-size:1.1rem;color:var(--brand);margin:0;">🤖 程序逐条核查核心得分点</h3>
            <span class="pill" id="s4-progress-pill">0 / ${sc.checkpoints.length} 经程序判对</span>
          </div>
          <p class="text-sm text-muted mt-sm mb-0">不靠自己打勾！每条测验经程序判对才亮绿灯；选错请立刻看纠错提示更正并大声复述。</p>
          <div class="checkpoint-list" id="s4-list"></div>
          <div class="soft-panel success mt-md" id="s4-summary-box" hidden>
            <p style="font-weight:700;margin:0 0 0.35rem;">🎉 全部得分点经程序核查通过！参考完整骨架：</p>
            <p class="mb-0">${escapeHtml(sc.sampleSummary)}</p>
          </div>
          <div class="mt-lg">
            <button type="button" class="btn btn-success btn-lg btn-block" id="s4-finish-btn" disabled>
              ✅ 全部核查通过，进入活力充电站 →
            </button>
          </div>
        </section>
      </article>
    `;

    scratchPad = createPencilPad(stageHost.querySelector('#s4-scratch'), {
      mode: 'scratch',
      minLength: 1,
      minStrokes: 1,
      placeholder: '用 Apple Pencil 随手写几个关键词或箭头',
    });

    const checklistWrap = stageHost.querySelector('#s4-checklist-wrap');
    const listEl = stageHost.querySelector('#s4-list');
    const pillEl = stageHost.querySelector('#s4-progress-pill');
    const summaryBox = stageHost.querySelector('#s4-summary-box');
    const finishBtn = stageHost.querySelector('#s4-finish-btn');

    const wrongState = {};
    const shuffledMap = {};
    sc.checkpoints.forEach((cp) => {
      shuffledMap[cp.id] = shuffleOptions(cp.options, `${unitId}-s4-${cp.id}`);
      wrongState[cp.id] = new Set();
    });

    function updateCompletionUI() {
      const cleared = sc.checkpoints.filter((cp) => passedIds.has(cp.id)).length;
      pillEl.textContent = `${cleared} / ${sc.checkpoints.length} 经程序判对`;
      const allCleared = cleared === sc.checkpoints.length;
      summaryBox.hidden = !allCleared;
      finishBtn.disabled = !allCleared;
    }

    function renderCheckpoints() {
      listEl.innerHTML = sc.checkpoints.map((cp, i) => {
        const isPassed = passedIds.has(cp.id);
        const wrongs = wrongState[cp.id];
        const hasWrong = wrongs.size > 0;
        return `
          <div class="checkpoint-item ${isPassed ? 'hit' : hasWrong ? 'miss' : ''}">
            <div class="row-wrap" style="justify-content:space-between;">
              <strong>核查 ${i + 1}：${escapeHtml(cp.label)}</strong>
              <span class="pill ${isPassed ? 'success' : hasWrong ? 'danger' : ''}">
                ${isPassed ? '✅ 程序判对' : hasWrong ? '⚠️ 答错待更正' : '待检验'}
              </span>
            </div>
            <p style="font-weight:700;margin:0.5rem 0 0;">${escapeHtml(cp.quizPrompt)}</p>
            <div class="option-grid" style="grid-template-columns:1fr;">
              ${shuffledMap[cp.id].map((opt) => {
                const isWrongPick = wrongs.has(opt);
                const isCorrectPick = isPassed && opt === cp.answer;
                const stateCls = isCorrectPick ? 'correct' : isWrongPick ? 'incorrect' : '';
                return `<button type="button" class="option-btn ${stateCls}" data-cp-id="${escapeHtml(cp.id)}" data-opt="${escapeHtml(opt)}" ${isPassed || isWrongPick ? 'disabled' : ''} style="justify-content:flex-start;">${escapeHtml(opt)}</button>`;
              }).join('')}
            </div>
            ${!isPassed && hasWrong ? `<div class="soft-panel warn mt-sm"><p class="text-sm mb-0"><strong>🚨 错啦！立即更正：</strong>${escapeHtml(cp.wrongHint)}</p></div>` : ''}
            ${isPassed ? `<p class="text-sm mt-sm mb-0" style="color:#1C5E48;"><strong>巩固记忆：</strong>${escapeHtml(cp.detail)}</p>` : ''}
          </div>
        `;
      }).join('');

      listEl.querySelectorAll('button[data-cp-id]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const id = btn.dataset.cpId;
          const opt = btn.dataset.opt;
          const cpObj = sc.checkpoints.find((c) => c.id === id);
          if (!cpObj || passedIds.has(id)) return;
          if (opt === cpObj.answer) {
            playSuccess();
            passedIds.add(id);
            progress = saveUnitProgress(unitId, {
              stageState: { s4Recorded: recorded, s4Passed: Array.from(passedIds) },
            });
            showToast('✅ 程序判对！继续核查下一条');
          } else {
            playHint();
            wrongState[id].add(opt);
            recordMissedPoint(unitId, `口述核查错点：${cpObj.label}`);
            showToast('选错啦！快看红色纠错提示马上更正并复述！');
          }
          renderCheckpoints();
          updateCompletionUI();
        });
      });

      updateCompletionUI();
    }

    recorder = createVoiceRecorder(stageHost.querySelector('#s4-recorder'), {
      minSeconds: 5,
      fallbackSeconds: 8,
      alreadyCompleted: recorded,
      onComplete() {
        recorded = true;
        progress = saveUnitProgress(unitId, { stageState: { s4Recorded: true } });
        playSuccess();
        checklistWrap.hidden = false;
        showToast('口述已解锁！请接受程序逐条核查～');
        checklistWrap.scrollIntoView({ behavior: 'smooth', block: 'start' });
      },
    });

    renderCheckpoints();
    finishBtn.addEventListener('click', () => {
      playBadge();
      setStageDone(4);
      showToast('第 4 关通关！最后一次活力充电！');
      openBreakDialog(3, 5);
    });

    activeCleanup = () => {
      if (scratchPad) scratchPad.destroy();
      if (recorder) recorder.destroy();
    };
  }

  // ===== 第 5 关：防敷衍破案通关（100% 程序判对错） =====
  function renderStage5CaseBreaker() {
    const cases = unitData.stage4Cases;
    const doneSet = new Set(progress.stageState.s5Done || []);
    let idx = Math.min(Math.max(0, progress.stageState.s5Index || 0), cases.length - 1);

    function renderCase() {
      const c = cases[idx];
      const dots = cases.map((_, i) => {
        const cls = i === idx ? 'current' : doneSet.has(i) ? 'passed' : '';
        return `<span class="char-dot ${cls}">案${i + 1}</span>`;
      }).join('');

      const selectedFlaws = new Set();
      let flawsSolved = false;
      const pool = shuffleWithIndex(c.orderedTiles, `${unitId}-s5-${idx}`);
      const placed = [];
      let rebuildSolved = false;

      stageHost.innerHTML = `
        <article class="card">
          <div class="stage-header">
            <div>
              <h2>🏆 第 5 关：防敷衍破案通关</h2>
              <p class="text-sm text-muted mb-0">找出“糊涂侦探阿迷”的 2 处缺漏，再把满分骨架积木按顺序拼出来！</p>
            </div>
            <span class="pill gold">约 4 分钟 · 案件 ${idx + 1} / ${cases.length}</span>
          </div>

          <div class="char-progress-dots">${dots}</div>
          <span class="pill brand">📌 考试原题情境</span>
          <p style="font-size:1.05rem;font-weight:700;margin:0.4rem 0 0;">${escapeHtml(c.question)}</p>

          <div class="flawed-quote">
            <span class="pill gold" style="margin-bottom:0.35rem;">🥴 糊涂侦探“阿迷”的证词（看着长，其实缺胳膊少腿！）</span>
            <p class="mb-0">${escapeHtml(c.flawedAnswer)}</p>
          </div>

          <p style="font-weight:700;margin:0;">第一步：请精准选出阿迷漏掉或答偏的 <span style="color:var(--danger);">2 个关键问题</span>：</p>
          <div class="option-grid" id="s5-flaw-opts" style="grid-template-columns:1fr;">
            ${c.flawOptions.map((opt, i) => `<button type="button" class="option-btn" data-i="${i}" style="justify-content:flex-start;"><span>⬜</span><span>${escapeHtml(opt)}</span></button>`).join('')}
          </div>

          <div class="row-wrap mt-md">
            <button type="button" class="btn btn-gold" id="s5-check-flaws" disabled>🔍 提交抓漏判断（已选 0/2）</button>
          </div>
          <div class="soft-panel info mt-md" id="s5-flaw-fb" hidden></div>

          <section class="mt-lg" id="s5-rebuild" hidden>
            <p style="font-weight:700;margin:0;color:var(--brand);">第二步：${escapeHtml(c.rebuildPrompt)}</p>
            <p class="text-sm text-muted mt-sm mb-0">按正确顺序点击下方积木（点已放好的积木可退回）：</p>
            <div class="builder-slots" id="s5-slots"></div>
            <div class="builder-pool" id="s5-pool"></div>
            <div class="row-wrap mt-md">
              <button type="button" class="btn btn-gold" id="s5-check-build" disabled>🧩 检查满分骨架</button>
              <button type="button" class="btn btn-soft btn-sm" id="s5-clear-build">↩️ 重排</button>
            </div>
            <div class="soft-panel info mt-md" id="s5-build-fb" hidden></div>
          </section>

          <div class="mt-lg" id="s5-next-wrap" hidden>
            <button type="button" class="btn btn-success btn-lg btn-block" id="s5-next-btn">
              ${idx >= cases.length - 1 ? '🏅 全部破案！领取单元侦探勋章 →' : '✅ 本案已破，继续下一案 →'}
            </button>
          </div>
        </article>
      `;

      const flawBtns = Array.from(stageHost.querySelectorAll('#s5-flaw-opts .option-btn'));
      const checkFlawsBtn = stageHost.querySelector('#s5-check-flaws');
      const flawFb = stageHost.querySelector('#s5-flaw-fb');
      const rebuildSec = stageHost.querySelector('#s5-rebuild');
      const slotsEl = stageHost.querySelector('#s5-slots');
      const poolEl = stageHost.querySelector('#s5-pool');
      const checkBuildBtn = stageHost.querySelector('#s5-check-build');
      const clearBuildBtn = stageHost.querySelector('#s5-clear-build');
      const buildFb = stageHost.querySelector('#s5-build-fb');
      const nextWrap = stageHost.querySelector('#s5-next-wrap');

      flawBtns.forEach((btn) => {
        btn.addEventListener('click', () => {
          if (flawsSolved) return;
          const i = Number(btn.dataset.i);
          playTap();
          if (selectedFlaws.has(i)) {
            selectedFlaws.delete(i);
            btn.classList.remove('selected');
            btn.firstElementChild.textContent = '⬜';
          } else if (selectedFlaws.size < 2) {
            selectedFlaws.add(i);
            btn.classList.add('selected');
            btn.firstElementChild.textContent = '☑️';
          } else {
            showToast('只需选 2 个关键问题哦，先取消一个再选～');
          }
          checkFlawsBtn.textContent = `🔍 提交抓漏判断（已选 ${selectedFlaws.size}/2）`;
          checkFlawsBtn.disabled = selectedFlaws.size !== 2;
        });
      });

      checkFlawsBtn.addEventListener('click', () => {
        const expected = [...c.correctIndices].sort((a, b) => a - b);
        const actual = Array.from(selectedFlaws).sort((a, b) => a - b);
        if (expected.length === actual.length && expected.every((v, k) => v === actual[k])) {
          flawsSolved = true;
          playSuccess();
          flawBtns.forEach((btn) => {
            const i = Number(btn.dataset.i);
            btn.disabled = true;
            if (expected.includes(i)) {
              btn.classList.remove('selected');
              btn.classList.add('correct');
              btn.firstElementChild.textContent = '✅';
            }
          });
          checkFlawsBtn.hidden = true;
          flawFb.hidden = false;
          flawFb.className = 'soft-panel success mt-md';
          flawFb.innerHTML = `<strong>🎯 程序判对！</strong>${escapeHtml(c.flawExplanation)}`;
          rebuildSec.hidden = false;
          renderBuilder();
        } else {
          playHint();
          recordMissedPoint(unitId, `抓漏题${idx + 1}：未能一次找准阿迷的 2 处缺漏`);
          flawFb.hidden = false;
          flawFb.className = 'soft-panel warn mt-md';
          const hitCount = actual.filter((v) => expected.includes(v)).length;
          flawFb.innerHTML = hitCount === 1
            ? '🚨 抓对了 1 个，还有 1 个找偏啦！再对照题干要求修改重提！'
            : '🚨 还没揪出阿迷真正的痛点哦！仔细想想他说了一堆废话漏了哪两个关键得分点，重选 2 项！';
        }
      });

      function renderBuilder() {
        slotsEl.innerHTML = placed.length === 0
          ? '<span class="text-sm text-muted">点击下方积木，按顺序拼成完整满分回答…</span>'
          : placed.map((origIdx, pos) => `<button type="button" class="builder-chip placed" data-pos="${pos}"><span>${pos + 1}.</span><span>${escapeHtml(c.orderedTiles[origIdx])}</span></button>`).join('');
        poolEl.innerHTML = pool.map((entry) => `<button type="button" class="builder-chip" data-orig="${entry.origIndex}" ${placed.includes(entry.origIndex) || rebuildSolved ? 'disabled' : ''}>${escapeHtml(entry.text)}</button>`).join('');
        checkBuildBtn.disabled = placed.length !== c.orderedTiles.length || rebuildSolved;
        slotsEl.querySelectorAll('button[data-pos]').forEach((btn) => {
          btn.addEventListener('click', () => {
            if (rebuildSolved) return;
            playTap();
            placed.splice(Number(btn.dataset.pos), 1);
            renderBuilder();
          });
        });
        poolEl.querySelectorAll('button[data-orig]').forEach((btn) => {
          btn.addEventListener('click', () => {
            if (rebuildSolved) return;
            playTap();
            placed.push(Number(btn.dataset.orig));
            renderBuilder();
          });
        });
      }

      clearBuildBtn.addEventListener('click', () => {
        if (rebuildSolved) return;
        playTap();
        placed.length = 0;
        buildFb.hidden = true;
        renderBuilder();
      });

      checkBuildBtn.addEventListener('click', () => {
        if (placed.every((origIdx, pos) => origIdx === pos)) {
          rebuildSolved = true;
          playSuccess();
          renderBuilder();
          checkBuildBtn.hidden = true;
          clearBuildBtn.hidden = true;
          buildFb.hidden = false;
          buildFb.className = 'soft-panel success mt-md';
          buildFb.innerHTML = `<strong>✨ 程序判对！满分骨架拼好啦！</strong>请把上面排好的这句话<strong>大声读 1 遍</strong>记在脑子里！`;
          nextWrap.hidden = false;
          doneSet.add(idx);
          progress = saveUnitProgress(unitId, { stageState: { s5Done: Array.from(doneSet), s5Index: idx } });
        } else {
          playHint();
          buildFb.hidden = false;
          buildFb.className = 'soft-panel warn mt-md';
          buildFb.innerHTML = '🚨 顺序不对哦！点上面已放错的积木退回，按先后逻辑立即重排！';
        }
      });

      stageHost.querySelector('#s5-next-btn').addEventListener('click', () => {
        if (idx < cases.length - 1) {
          idx += 1;
          saveUnitProgress(unitId, { stageState: { s5Index: idx } });
          renderCase();
        } else {
          playBadge();
          setStageDone(5);
          goToStage(6);
        }
      });
    }

    renderCase();
  }

  function renderVictory() {
    refreshProgress();
    const missedCount = (progress.missedChars?.length || 0) + (progress.missedWords?.length || 0) + (progress.missedPoints?.length || 0);
    const masteredCount = progress.masteredWords.length;
    const nextUnitNum = unitData.number < 8 ? unitData.number + 1 : null;

    stageHost.innerHTML = `
      <article class="card victory-card">
        <div class="victory-badge" aria-hidden="true">${unitData.badgeEmoji}</div>
        <div class="pill success">🎉 第${unitData.number}单元全部 5 关通过程序验收！</div>
        <h2 style="font-size:clamp(1.45rem,3.5vw,1.9rem);color:var(--brand);margin:0.65rem 0 0.4rem;">
          恭喜获得「${escapeHtml(unitData.badgeName)}」
        </h2>
        <p class="text-muted" style="max-inline-size:54ch;margin:0 auto 1.1rem;">
          全单元 5 关全部由程序严格批改验收！词表已默会 <strong>${masteredCount} / ${vocabList.length} 词</strong>。
          ${missedCount > 0 ? `本次抓出 <strong>${missedCount}</strong> 个错词/易错字/漏点，已收进下方“家长 1 分钟抽查卡”～` : '本次实现 <strong>零失误全一次过</strong>，简直是王牌金笔小侦探！'}
        </p>
        <div class="row-wrap" style="justify-content:center;">
          <button type="button" class="btn btn-gold btn-lg" id="victory-parent-btn">📋 打开家长 1 分钟抽查卡</button>
          ${masteredCount < vocabList.length ? `<button type="button" class="btn btn-soft btn-lg" id="victory-vocab-btn">✍️ 继续默写剩余词语 (${vocabList.length - masteredCount})</button>` : ''}
          ${nextUnitNum ? `<a href="./unit${nextUnitNum}.html" class="btn btn-success btn-lg">前往第${nextUnitNum}单元 →</a>` : ''}
          <a href="./index.html" class="btn btn-soft btn-lg">回到总控大厅看勋章墙</a>
        </div>
      </article>
    `;

    stageHost.querySelector('#victory-parent-btn').addEventListener('click', openParentDialog);
    const vBtn = stageHost.querySelector('#victory-vocab-btn');
    if (vBtn) vBtn.addEventListener('click', () => goToStage(2));
  }

  muteBtn.addEventListener('click', () => { toggleMute(); updateMuteUI(); });
  parentCardBtn.addEventListener('click', openParentDialog);
  updateMuteUI();
  goToStage(activeViewStage);
}
