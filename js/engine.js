// 「金笔小侦探·抓漏事务所」统一 4 关互动引擎（适配 2026 新版人教统编版四上语文）

import {
  getUnitProgress,
  saveUnitProgress,
  recordMissedChar,
  recordMissedPoint,
  resetUnitProgress,
} from './storage.js';
import {
  playTap,
  playSuccess,
  playHint,
  playBadge,
  toggleMute,
  isMuted,
} from './sound.js';
import { createPencilPad } from './pencil-canvas.js?v=2';
import { createVoiceRecorder } from './voice-recorder.js';

const STAGE_META = [
  { id: 1, short: '① 显微镜', title: '第 1 关：缺笔画显微镜' },
  { id: 2, short: '② 排雷战', title: '第 2 关：古诗文 / 积累排雷' },
  { id: 3, short: '③ 口述关', title: '第 3 关：语文要素骨架自述' },
  { id: 4, short: '④ 破案关', title: '第 4 关：防敷衍综合破案' },
];

function escapeHtml(str) {
  return String(str ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function shuffleWithIndex(items) {
  const arr = items.map((text, origIndex) => ({ text, origIndex }));
  // 确定性微打乱，避免每次刷新顺序完全一样且绝不等于原序
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = (i * 7 + 3) % (i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  if (arr.length > 1 && arr.every((item, idx) => item.origIndex === idx)) {
    [arr[0], arr[1]] = [arr[1], arr[0]];
  }
  return arr;
}

export function initUnitApp(unitData) {
  const unitId = unitData.id;
  let progress = getUnitProgress(unitId);
  let activeViewStage = progress.currentStage >= 1 && progress.currentStage <= 5 ? progress.currentStage : 1;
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
          <span class="pill">🕵️‍♀️ 2026新教材 · 第${unitData.number}单元案卷</span>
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

    <!-- 45秒活力充电站原生弹窗（无 role="dialog" 或 aria-modal） -->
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
    toastTimer = setTimeout(() => {
      toastEl.classList.remove('show');
    }, 2400);
  }

  function updateMuteUI() {
    const muted = isMuted();
    muteBtn.textContent = muted ? '🔇 静音' : '🔊 音效';
    muteBtn.setAttribute('aria-pressed', muted ? 'true' : 'false');
  }

  function refreshProgress() {
    progress = getUnitProgress(unitId);
  }

  function isStageUnlocked(stageNum) {
    if (stageNum === 1) return true;
    if (progress.badgeEarned) return true;
    return progress.completedStages.includes(stageNum - 1) || progress.currentStage >= stageNum;
  }

  function renderNav() {
    const doneCount = progress.completedStages.length;
    bannerStatus.textContent = progress.badgeEarned
      ? `🏅 已通关 · 获得${unitData.badgeName}`
      : `已完成 ${doneCount} / 4 关`;

    stageNav.innerHTML = STAGE_META.map((meta) => {
      const done = progress.completedStages.includes(meta.id);
      const active = activeViewStage === meta.id;
      const unlocked = isStageUnlocked(meta.id);
      const icon = done ? '✅' : active ? '🔍' : unlocked ? '▫️' : '🔒';
      return `
        <button type="button"
          class="stage-step ${active ? 'active' : ''} ${done ? 'done' : ''}"
          data-stage="${meta.id}"
          ${unlocked ? '' : 'disabled'}
          aria-current="${active ? 'step' : 'false'}">
          <span>${icon}</span>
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
    const nextStage = Math.max(progress.currentStage, Math.min(5, stageNum + 1));
    progress = saveUnitProgress(unitId, {
      completedStages,
      currentStage: nextStage,
      badgeEarned: progress.badgeEarned || stageNum === 4,
    });
  }

  // ===== 45秒活力充电站 =====
  let breakInterval = null;

  function openBreakDialog(breakIndex, nextStage) {
    const info = unitData.microBreaks[breakIndex] || unitData.microBreaks[0];
    root.querySelector('#break-dialog-title').textContent = info.title;
    root.querySelector('#break-emoji').textContent = info.emoji;
    root.querySelector('#break-action').textContent = info.actionText;
    root.querySelector('#break-eye').textContent = `护眼贴士：${info.eyeTip}`;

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
        const fraction = 1 - remaining / 45;
        ring.style.strokeDashoffset = String(circumference * fraction);
      }
    }, 1000);

    const onClose = () => {
      if (breakInterval) {
        clearInterval(breakInterval);
        breakInterval = null;
      }
      breakDialog.returnValue = '';
      breakDialog.removeEventListener('close', onClose);
      goToStage(nextStage);
    };
    breakDialog.addEventListener('close', onClose);
    breakDialog.showModal();
  }

  // ===== 家长 1 分钟抽查卡 =====
  function openParentDialog() {
    refreshProgress();
    const content = root.querySelector('#parent-dialog-content');
    const missedChars = progress.missedChars || [];
    const missedPoints = progress.missedPoints || [];

    const charHtml = missedChars.length > 0
      ? missedChars.map((c) => `
          <div class="soft-panel warn mt-sm">
            <strong>「${escapeHtml(c.char)}」</strong>（${escapeHtml(c.word)}）— ${escapeHtml(c.trap)}
          </div>
        `).join('')
      : '<div class="soft-panel success mt-sm">太棒啦！目前没有标记缺笔画或错偏旁的字。</div>';

    const pointHtml = missedPoints.length > 0
      ? `<ul class="mt-sm mb-0" style="padding-left:1.2rem;">${missedPoints.map((p) => `<li>${escapeHtml(p)}</li>`).join('')}</ul>`
      : '<div class="soft-panel success mt-sm">太棒啦！口述与综合题里没有遗漏的得分点。</div>';

    const qaHtml = unitData.parentCheck.map((item, idx) => `
      <details class="qa-item">
        <summary>快问 ${idx + 1}：${escapeHtml(item.q)}</summary>
        <p class="text-sm" style="color:var(--danger);margin:0 0 0.35rem;"><strong>防敷衍抓漏点：</strong>${escapeHtml(item.trap)}</p>
        <p class="text-sm mb-0"><strong>参考回答：</strong>${escapeHtml(item.a)}</p>
      </details>
    `).join('');

    content.innerHTML = `
      <p class="text-sm text-muted mb-0">
        下面是孩子在本单元自己标出的“容易缺胳膊少腿”处，请家长用 1 分钟口头抽查验收：
      </p>
      <h2 style="font-size:1.05rem;color:var(--brand);margin:1rem 0 0.25rem;">✏️ 本次抓到的易错字（${missedChars.length}）</h2>
      ${charHtml}
      <h2 style="font-size:1.05rem;color:var(--brand);margin:1rem 0 0.25rem;">🧩 本次漏掉的知识点（${missedPoints.length}）</h2>
      ${pointHtml}
      <h2 style="font-size:1.05rem;color:var(--brand);margin:1rem 0 0.5rem;">🗣️ 3 道 1 分钟口头抓漏快问（点开看答案）</h2>
      ${qaHtml}
      <div class="row-wrap mt-lg" style="justify-content:space-between;border-top:1px dashed var(--border-strong);padding-top:0.9rem;">
        <button type="button" class="btn btn-soft btn-sm" id="btn-reset-unit">🔄 清空本单元进度重练</button>
        <button type="button" class="btn btn-sm" id="btn-close-parent">我知道了</button>
      </div>
    `;

    content.querySelector('#btn-close-parent').addEventListener('click', () => {
      parentDialog.close();
    });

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

  // ===== 切换关卡 =====
  function goToStage(stageNum) {
    activeCleanup();
    activeCleanup = () => {};
    activeViewStage = stageNum;
    renderNav();
    window.scrollTo({ top: 0, behavior: 'smooth' });

    if (stageNum === 1) renderStage1();
    else if (stageNum === 2) renderStage2();
    else if (stageNum === 3) renderStage3();
    else if (stageNum === 4) renderStage4();
    else renderVictory();
  }

  // ===== 第 1 关：缺笔画显微镜（Apple Pencil 盲写 + 照妖镜 + 红笔描红） =====
  function renderStage1() {
    const chars = unitData.stage1Chars;
    let idx = Math.min(Math.max(0, progress.stageState.charIndex || 0), chars.length - 1);
    let results = { ...(progress.stageState.charResults || {}) };
    let pad = null;
    let subPhase = 'write'; // 'write' | 'compare' | 'rewrite'

    function renderCurrentChar() {
      if (pad) {
        pad.destroy();
        pad = null;
      }
      subPhase = 'write';
      const item = chars[idx];
      const dots = chars.map((c, i) => {
        const res = results[c.char];
        const cls = i === idx ? 'current' : res === 'passed' ? 'passed' : res === 'missed' ? 'missed' : '';
        const label = res === 'passed' ? `${c.char} ✓` : res === 'missed' ? `${c.char} !` : `字${i + 1}`;
        return `<span class="char-dot ${cls}">${escapeHtml(label)}</span>`;
      }).join('');

      stageHost.innerHTML = `
        <article class="card">
          <div class="stage-header">
            <div>
              <h2>🔬 第 1 关：缺笔画显微镜</h2>
              <p class="text-sm text-muted mb-0">先盲写 → 再开“照妖镜”抓漏 → 有缺漏就用红笔描红重练 1 遍！</p>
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

                <div class="mt-md" id="s1-action-area">
                  <button type="button" class="btn btn-gold btn-lg btn-block" id="btn-mirror" disabled>
                    🔍 写完后开启“照妖镜”核对
                  </button>
                  <p class="text-sm text-muted mt-sm mb-0" id="s1-stroke-tip">
                    提示：请先在左边田字格认真写出这个字（至少 2 笔且笔迹完整），照妖镜才会解锁。
                  </p>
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

                <div class="mt-md stack" id="s1-check-area" hidden>
                  <p style="font-weight:700;margin:0;color:var(--brand);">
                    对照左边红影范字，诚实自检你的字有没有“缺胳膊少腿”？
                  </p>
                  <div class="row-wrap">
                    <button type="button" class="btn btn-success" id="btn-char-ok" style="flex:1 1 160px;">
                      ✅ 一笔不差，写全啦！
                    </button>
                    <button type="button" class="btn btn-danger" id="btn-char-miss" style="flex:1 1 160px;">
                      🔴 抓到缺漏！红笔描红重练
                    </button>
                  </div>
                </div>

                <div class="soft-panel warn mt-md" id="s1-rewrite-area" hidden>
                  <p style="font-weight:700;margin:0 0 0.45rem;color:var(--danger);">
                    已切换到朱红纠错笔！请照着田字格里的范字红影，一笔一画重新完整描一遍：
                  </p>
                  <button type="button" class="btn btn-success btn-block" id="btn-rewrite-done" disabled>
                    ✅ 补漏重写完成，继续下一字
                  </button>
                </div>
              </div>
            </div>
          </div>
        </article>
      `;

      const mirrorBtn = stageHost.querySelector('#btn-mirror');
      const strokeTip = stageHost.querySelector('#s1-stroke-tip');
      const trapCard = stageHost.querySelector('#s1-trap-card');
      const checkArea = stageHost.querySelector('#s1-check-area');
      const rewriteArea = stageHost.querySelector('#s1-rewrite-area');
      const rewriteDoneBtn = stageHost.querySelector('#btn-rewrite-done');

      pad = createPencilPad(stageHost.querySelector('#pad-host'), {
        mode: 'tianzige',
        ghostChar: item.char,
        diagonal: true,
        minLength: 140,
        minStrokes: 2,
        onMetricsChange(metrics) {
          if (subPhase === 'write') {
            mirrorBtn.disabled = !metrics.isValid;
            strokeTip.textContent = metrics.isValid
              ? '✨ 检测到完整笔迹！快点“照妖镜”抓漏吧！'
              : `提示：请先在左边田字格认真写出这个字（当前已写 ${metrics.strokeCount} 笔）。`;
          } else if (subPhase === 'rewrite') {
            rewriteDoneBtn.disabled = !metrics.isValid;
          }
        },
      });

      mirrorBtn.addEventListener('click', () => {
        subPhase = 'compare';
        playTap();
        pad.setGhostVisible(true);
        trapCard.hidden = false;
        checkArea.hidden = false;
        mirrorBtn.hidden = true;
        strokeTip.hidden = true;
      });

      function advanceChar(status) {
        results[item.char] = status;
        const isLast = idx >= chars.length - 1;
        progress = saveUnitProgress(unitId, {
          stageState: {
            charIndex: isLast ? 0 : idx + 1,
            charResults: results,
          },
        });
        if (!isLast) {
          playSuccess();
          idx += 1;
          renderCurrentChar();
        } else {
          playBadge();
          setStageDone(1);
          showToast('第 1 关通关！去充会儿电吧～');
          openBreakDialog(0, 2);
        }
      }

      stageHost.querySelector('#btn-char-ok').addEventListener('click', () => {
        advanceChar('passed');
      });

      stageHost.querySelector('#btn-char-miss').addEventListener('click', () => {
        playHint();
        recordMissedChar(unitId, {
          char: item.char,
          word: item.word,
          trap: item.trapTitle,
        });
        refreshProgress();
        subPhase = 'rewrite';
        checkArea.hidden = true;
        rewriteArea.hidden = false;
        pad.setColor('#C93B2B');
        pad.clear();
        pad.setGhostVisible(true);
        showToast(`已记入家长抽查卡，快用红笔把「${item.char}」描全！`);
      });

      rewriteDoneBtn.addEventListener('click', () => {
        advanceChar('missed');
      });
    }

    renderCurrentChar();
    activeCleanup = () => {
      if (pad) {
        pad.destroy();
        pad = null;
      }
    };
  }

  // ===== 第 2 关：古诗文 / 日积月累排雷 =====
  function renderStage2() {
    const items = unitData.stage2Items;
    let doneSet = new Set(progress.stageState.s2Done || []);
    let idx = Math.min(Math.max(0, progress.stageState.s2Index || 0), items.length - 1);

    function renderItem() {
      const item = items[idx];
      const dots = items.map((_, i) => {
        const cls = i === idx ? 'current' : doneSet.has(i) ? 'passed' : '';
        return `<span class="char-dot ${cls}">雷${i + 1}</span>`;
      }).join('');

      if (item.type === 'spot_error') {
        const chars = Array.from(item.flawedText);
        const punctRegex = /[，。？！、；：“”‘’（）《》·—…\s]/;
        let found = false;
        let chosenFix = false;

        stageHost.innerHTML = `
          <article class="card">
            <div class="stage-header">
              <div>
                <h2>💣 第 2 关：古诗文 / 积累排雷</h2>
                <p class="text-sm text-muted mb-0">题型：火眼金睛抓错字 — 句子里藏了 1 个“卧底错别字”，点出来！</p>
              </div>
              <span class="pill gold">约 3~4 分钟 · 第 ${idx + 1} / ${items.length} 题</span>
            </div>

            <div class="char-progress-dots">${dots}</div>

            <span class="pill brand">📍 ${escapeHtml(item.source)}</span>
            <p class="text-sm text-muted mt-sm">${escapeHtml(item.instruction || '仔细逐字检查，用手指或 Apple Pencil 点出那个写错的字：')}</p>

            <div class="sentence-box" id="s2-sentence">
              ${chars.map((ch, i) => (punctRegex.test(ch)
                ? `<span class="punct-span">${escapeHtml(ch)}</span>`
                : `<button type="button" class="char-tile-btn" data-idx="${i}">${escapeHtml(ch)}</button>`)).join('')}
            </div>

            <div class="soft-panel info" id="s2-feedback" hidden></div>

            <div id="s2-fix-area" class="mt-md" hidden>
              <p style="font-weight:700;margin:0;color:var(--brand);">抓到卧底「<span style="color:var(--danger);">${escapeHtml(item.wrongChar)}</span>」啦！请选出正确的字替换它：</p>
              <div class="option-grid" id="s2-fix-options">
                ${item.fixOptions.map((opt) => `<button type="button" class="option-btn" data-opt="${escapeHtml(opt)}" style="justify-content:center;font-family:var(--font-kai);font-size:1.5rem;">${escapeHtml(opt)}</button>`).join('')}
              </div>
            </div>

            <div class="mt-lg" id="s2-next-wrap" hidden>
              <button type="button" class="btn btn-success btn-lg btn-block" id="s2-next-btn">
                ${idx >= items.length - 1 ? '✅ 排雷完成，进入活力充电站 →' : '✅ 排雷成功，下一题 →'}
              </button>
            </div>
          </article>
        `;

        const feedback = stageHost.querySelector('#s2-feedback');
        const fixArea = stageHost.querySelector('#s2-fix-area');
        const nextWrap = stageHost.querySelector('#s2-next-wrap');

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
              feedback.hidden = false;
              feedback.className = 'soft-panel warn';
              feedback.innerHTML = `「${escapeHtml(pickedChar)}」没有错哦～再放慢速度，逐字盯仔细！`;
            }
          });
        });

        stageHost.querySelectorAll('#s2-fix-options .option-btn').forEach((optBtn) => {
          optBtn.addEventListener('click', () => {
            if (chosenFix) return;
            const val = optBtn.dataset.opt;
            if (val === item.rightChar) {
              chosenFix = true;
              playSuccess();
              optBtn.classList.add('correct');
              feedback.hidden = false;
              feedback.className = 'soft-panel success';
              feedback.innerHTML = `<strong>🎯 漂亮！</strong>${escapeHtml(item.explanation)}`;
              nextWrap.hidden = false;
              doneSet.add(idx);
              progress = saveUnitProgress(unitId, {
                stageState: { s2Done: Array.from(doneSet), s2Index: idx },
              });
            } else {
              playHint();
              optBtn.classList.add('incorrect');
              optBtn.disabled = true;
              recordMissedPoint(unitId, `${item.source}：易混「${item.wrongChar} / ${item.rightChar}」`);
              feedback.hidden = false;
              feedback.className = 'soft-panel warn';
              feedback.innerHTML = `再仔细看看偏旁和意思哦～这不是「${escapeHtml(val)}」。`;
            }
          });
        });

        stageHost.querySelector('#s2-next-btn').addEventListener('click', () => {
          if (idx < items.length - 1) {
            idx += 1;
            saveUnitProgress(unitId, { stageState: { s2Index: idx } });
            renderItem();
          } else {
            playBadge();
            setStageDone(2);
            showToast('第 2 关通关！起来伸个懒腰吧～');
            openBreakDialog(1, 3);
          }
        });
      } else {
        // fill_key 精准填空
        const parts = item.template.split('____');
        let solved = false;

        stageHost.innerHTML = `
          <article class="card">
            <div class="stage-header">
              <div>
                <h2>💣 第 2 关：古诗文 / 积累排雷</h2>
                <p class="text-sm text-muted mb-0">题型：高频易错关键字精准填空 — 别选同音替身！</p>
              </div>
              <span class="pill gold">约 3~4 分钟 · 第 ${idx + 1} / ${items.length} 题</span>
            </div>

            <div class="char-progress-dots">${dots}</div>

            <span class="pill brand">📍 ${escapeHtml(item.source)}</span>
            <div class="sentence-box mt-sm">
              ${escapeHtml(parts[0])}<span class="blank-slot" id="s2-blank">？</span>${escapeHtml(parts[1] || '')}
            </div>
            ${item.hint ? `<p class="text-sm text-muted"><strong>线索：</strong>${escapeHtml(item.hint)}</p>` : ''}

            <div class="option-grid" id="s2-fill-options">
              ${item.options.map((opt) => `<button type="button" class="option-btn" data-opt="${escapeHtml(opt)}" style="justify-content:center;font-family:var(--font-kai);font-size:1.3rem;">${escapeHtml(opt)}</button>`).join('')}
            </div>

            <div class="soft-panel info mt-md" id="s2-feedback" hidden></div>

            <div class="mt-lg" id="s2-next-wrap" hidden>
              <button type="button" class="btn btn-success btn-lg btn-block" id="s2-next-btn">
                ${idx >= items.length - 1 ? '✅ 排雷完成，进入活力充电站 →' : '✅ 答对了，下一题 →'}
              </button>
            </div>
          </article>
        `;

        const blankEl = stageHost.querySelector('#s2-blank');
        const feedback = stageHost.querySelector('#s2-feedback');
        const nextWrap = stageHost.querySelector('#s2-next-wrap');

        stageHost.querySelectorAll('#s2-fill-options .option-btn').forEach((btn) => {
          btn.addEventListener('click', () => {
            if (solved) return;
            const val = btn.dataset.opt;
            if (val === item.answer) {
              solved = true;
              playSuccess();
              btn.classList.add('correct');
              blankEl.textContent = val;
              blankEl.classList.add('correct');
              feedback.hidden = false;
              feedback.className = 'soft-panel success mt-md';
              feedback.innerHTML = `<strong>🎯 精准命中！</strong>${escapeHtml(item.explanation)}`;
              nextWrap.hidden = false;
              doneSet.add(idx);
              progress = saveUnitProgress(unitId, {
                stageState: { s2Done: Array.from(doneSet), s2Index: idx },
              });
            } else {
              playHint();
              btn.classList.add('incorrect');
              btn.disabled = true;
              recordMissedPoint(unitId, `${item.source}：易错填空「${item.answer}」`);
              feedback.hidden = false;
              feedback.className = 'soft-panel warn mt-md';
              feedback.innerHTML = `差点掉坑里啦！「${escapeHtml(val)}」不对，想想字义再选一次～`;
            }
          });
        });

        stageHost.querySelector('#s2-next-btn').addEventListener('click', () => {
          if (idx < items.length - 1) {
            idx += 1;
            saveUnitProgress(unitId, { stageState: { s2Index: idx } });
            renderItem();
          } else {
            playBadge();
            setStageDone(2);
            showToast('第 2 关通关！起来伸个懒腰吧～');
            openBreakDialog(1, 3);
          }
        });
      }
    }

    renderItem();
  }

  // ===== 第 3 关：语文要素骨架自述（录音 + 草稿板 + 逐条亮灯查漏） =====
  function renderStage3() {
    const sc = unitData.stage3SelfCheck;
    let recorded = Boolean(progress.stageState.s3Recorded);
    let checks = { ...(progress.stageState.s3Checks || {}) };
    let patched = new Set(progress.stageState.s3Patched || []);
    let scratchPad = null;
    let recorder = null;

    stageHost.innerHTML = `
      <article class="card">
        <div class="stage-header">
          <div>
            <h2>🎙️ 第 3 关：语文要素骨架自述</h2>
            <p class="text-sm text-muted mb-0">不许只用眼睛扫！先开口说满 5 秒，再逐条核对有没有漏掉核心得分点。</p>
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
          <div id="s3-scratch"></div>
        </div>

        <div class="mt-md" id="s3-recorder"></div>

        <section class="mt-lg" id="s3-checklist-wrap" ${recorded ? '' : 'hidden'}>
          <div class="row-wrap" style="justify-content:space-between;">
            <h3 style="font-size:1.1rem;color:var(--brand);margin:0;">💡 逐条亮灯查漏（回放录音，诚实勾选）</h3>
            <span class="pill" id="s3-progress-pill">0 / ${sc.checkpoints.length} 已亮灯</span>
          </div>
          <p class="text-sm text-muted mt-sm mb-0">漏掉的要点不要紧，点“漏了这一条”，再把缺失的关键词积木补上并补说一遍，才算真记住！</p>
          <div class="checkpoint-list" id="s3-list"></div>

          <div class="soft-panel success mt-md" id="s3-summary-box" hidden>
            <p style="font-weight:700;margin:0 0 0.35rem;">🎉 全部得分点都亮灯啦！参考完整骨架：</p>
            <p class="mb-0">${escapeHtml(sc.sampleSummary)}</p>
          </div>

          <div class="mt-lg">
            <button type="button" class="btn btn-success btn-lg btn-block" id="s3-finish-btn" disabled>
              ✅ 完成自述查漏，进入活力充电站 →
            </button>
          </div>
        </section>
      </article>
    `;

    scratchPad = createPencilPad(stageHost.querySelector('#s3-scratch'), {
      mode: 'scratch',
      minLength: 1,
      minStrokes: 1,
      placeholder: '用 Apple Pencil 随手写几个关键词或箭头（不用写长句）',
    });

    const checklistWrap = stageHost.querySelector('#s3-checklist-wrap');
    const listEl = stageHost.querySelector('#s3-list');
    const pillEl = stageHost.querySelector('#s3-progress-pill');
    const summaryBox = stageHost.querySelector('#s3-summary-box');
    const finishBtn = stageHost.querySelector('#s3-finish-btn');

    function updateCompletionUI() {
      let cleared = 0;
      sc.checkpoints.forEach((cp) => {
        if (checks[cp.id] === 'hit' || (checks[cp.id] === 'miss' && patched.has(cp.id))) {
          cleared += 1;
        }
      });
      pillEl.textContent = `${cleared} / ${sc.checkpoints.length} 已亮灯`;
      const allCleared = cleared === sc.checkpoints.length;
      summaryBox.hidden = !allCleared;
      finishBtn.disabled = !allCleared;
    }

    function renderCheckpoints() {
      listEl.innerHTML = sc.checkpoints.map((cp, i) => {
        const status = checks[cp.id];
        const isPatched = patched.has(cp.id);
        const cls = status === 'hit' || isPatched ? 'hit' : status === 'miss' ? 'miss' : '';
        return `
          <div class="checkpoint-item ${cls}" data-cp="${escapeHtml(cp.id)}">
            <div class="row-wrap" style="justify-content:space-between;">
              <strong>得分点 ${i + 1}：${escapeHtml(cp.label)}</strong>
              <span class="pill ${status === 'hit' || isPatched ? 'success' : status === 'miss' ? 'danger' : ''}">
                ${status === 'hit' ? '✅ 讲到了' : isPatched ? '✅ 已补漏' : status === 'miss' ? '⚠️ 待补漏' : '待核对'}
              </span>
            </div>
            <p class="text-sm text-muted mt-sm mb-0">${escapeHtml(cp.detail)}</p>
            <div class="checkpoint-actions">
              <button type="button" class="btn btn-soft btn-sm" data-act="hit" data-id="${escapeHtml(cp.id)}">✅ 我讲到了</button>
              <button type="button" class="btn btn-soft btn-sm" data-act="miss" data-id="${escapeHtml(cp.id)}">❌ 漏了这一条</button>
            </div>
            ${status === 'miss' && !isPatched ? `
              <div class="soft-panel warn mt-sm">
                <p class="text-sm mb-0" style="font-weight:700;">补漏任务：先大声把下面这个关键词补说一遍，再点击装入脑海：</p>
                <div class="row-wrap mt-sm">
                  <button type="button" class="btn btn-danger btn-sm" data-act="patch" data-id="${escapeHtml(cp.id)}">
                    🧩 补齐积木：「${escapeHtml(cp.missingTile || cp.label)}」— 我已补说一遍！
                  </button>
                </div>
              </div>
            ` : ''}
          </div>
        `;
      }).join('');

      listEl.querySelectorAll('button[data-act]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const id = btn.dataset.id;
          const act = btn.dataset.act;
          const cpObj = sc.checkpoints.find((c) => c.id === id);
          if (act === 'hit') {
            playSuccess();
            checks[id] = 'hit';
          } else if (act === 'miss') {
            playHint();
            checks[id] = 'miss';
            patched.delete(id);
            if (cpObj) {
              recordMissedPoint(unitId, `口述漏点：${cpObj.label}`);
            }
          } else if (act === 'patch') {
            playSuccess();
            patched.add(id);
            showToast('补漏成功！这下记牢啦～');
          }
          progress = saveUnitProgress(unitId, {
            stageState: {
              s3Recorded: recorded,
              s3Checks: checks,
              s3Patched: Array.from(patched),
            },
          });
          renderCheckpoints();
          updateCompletionUI();
        });
      });

      updateCompletionUI();
    }

    recorder = createVoiceRecorder(stageHost.querySelector('#s3-recorder'), {
      minSeconds: 5,
      fallbackSeconds: 8,
      alreadyCompleted: recorded,
      onComplete() {
        recorded = true;
        progress = saveUnitProgress(unitId, {
          stageState: { s3Recorded: true },
        });
        playSuccess();
        checklistWrap.hidden = false;
        showToast('口述解锁成功！快逐条亮灯核对吧～');
        checklistWrap.scrollIntoView({ behavior: 'smooth', block: 'start' });
      },
    });

    renderCheckpoints();

    finishBtn.addEventListener('click', () => {
      playBadge();
      setStageDone(3);
      showToast('第 3 关通关！最后一次活力充电！');
      openBreakDialog(2, 4);
    });

    activeCleanup = () => {
      if (scratchPad) scratchPad.destroy();
      if (recorder) recorder.destroy();
    };
  }

  // ===== 第 4 关：防敷衍破案通关（2道“糊涂侦探证词”双选抓漏 + 积木顺序拼装） =====
  function renderStage4() {
    const cases = unitData.stage4Cases;
    let doneSet = new Set(progress.stageState.s4Done || []);
    let idx = Math.min(Math.max(0, progress.stageState.s4Index || 0), cases.length - 1);

    function renderCase() {
      const c = cases[idx];
      const dots = cases.map((_, i) => {
        const cls = i === idx ? 'current' : doneSet.has(i) ? 'passed' : '';
        return `<span class="char-dot ${cls}">案${i + 1}</span>`;
      }).join('');

      const selectedFlaws = new Set();
      let flawsSolved = false;
      const pool = shuffleWithIndex(c.orderedTiles);
      const placed = []; // origIndex[]
      let rebuildSolved = false;

      stageHost.innerHTML = `
        <article class="card">
          <div class="stage-header">
            <div>
              <h2>🏆 第 4 关：防敷衍破案通关</h2>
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
          <div class="option-grid" id="s4-flaw-opts" style="grid-template-columns:1fr;">
            ${c.flawOptions.map((opt, i) => `
              <button type="button" class="option-btn" data-i="${i}" style="justify-content:flex-start;">
                <span>⬜</span>
                <span>${escapeHtml(opt)}</span>
              </button>
            `).join('')}
          </div>

          <div class="row-wrap mt-md">
            <button type="button" class="btn btn-gold" id="s4-check-flaws" disabled>🔍 提交抓漏判断（已选 0/2）</button>
          </div>
          <div class="soft-panel info mt-md" id="s4-flaw-fb" hidden></div>

          <section class="mt-lg" id="s4-rebuild" hidden>
            <p style="font-weight:700;margin:0;color:var(--brand);">第二步：${escapeHtml(c.rebuildPrompt)}</p>
            <p class="text-sm text-muted mt-sm mb-0">按正确顺序点击下方积木（点上面已放好的积木可退回）：</p>
            <div class="builder-slots" id="s4-slots" aria-label="已拼装的答案骨架"></div>
            <div class="builder-pool" id="s4-pool"></div>
            <div class="row-wrap mt-md">
              <button type="button" class="btn btn-gold" id="s4-check-build" disabled>🧩 检查满分骨架</button>
              <button type="button" class="btn btn-soft btn-sm" id="s4-clear-build">↩️ 重排</button>
            </div>
            <div class="soft-panel info mt-md" id="s4-build-fb" hidden></div>
          </section>

          <div class="mt-lg" id="s4-next-wrap" hidden>
            <button type="button" class="btn btn-success btn-lg btn-block" id="s4-next-btn">
              ${idx >= cases.length - 1 ? '🏅 全部破案！领取单元侦探勋章 →' : '✅ 本案已破，继续下一案 →'}
            </button>
          </div>
        </article>
      `;

      const flawBtns = Array.from(stageHost.querySelectorAll('#s4-flaw-opts .option-btn'));
      const checkFlawsBtn = stageHost.querySelector('#s4-check-flaws');
      const flawFb = stageHost.querySelector('#s4-flaw-fb');
      const rebuildSec = stageHost.querySelector('#s4-rebuild');
      const slotsEl = stageHost.querySelector('#s4-slots');
      const poolEl = stageHost.querySelector('#s4-pool');
      const checkBuildBtn = stageHost.querySelector('#s4-check-build');
      const clearBuildBtn = stageHost.querySelector('#s4-clear-build');
      const buildFb = stageHost.querySelector('#s4-build-fb');
      const nextWrap = stageHost.querySelector('#s4-next-wrap');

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
        const isExact = expected.length === actual.length && expected.every((v, k) => v === actual[k]);

        if (isExact) {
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
          flawFb.innerHTML = `<strong>🎯 火眼金睛！</strong>${escapeHtml(c.flawExplanation)}`;
          rebuildSec.hidden = false;
          renderBuilder();
        } else {
          playHint();
          recordMissedPoint(unitId, `抓漏题${idx + 1}：未能一次找准阿迷的 2 处缺漏`);
          flawFb.hidden = false;
          flawFb.className = 'soft-panel warn mt-md';
          const hitCount = actual.filter((v) => expected.includes(v)).length;
          flawFb.innerHTML = hitCount === 1
            ? '抓对了 1 个，还有 1 个找偏啦！再把阿迷的话和题干要求对比一遍。'
            : '还没揪出阿迷真正的痛点哦！仔细想想：他说了一堆废话，到底漏了哪两个关键得分点？';
        }
      });

      function renderBuilder() {
        slotsEl.innerHTML = placed.length === 0
          ? '<span class="text-sm text-muted">点击下方积木，按顺序拼成完整满分回答…</span>'
          : placed.map((origIdx, pos) => `
              <button type="button" class="builder-chip placed" data-pos="${pos}">
                <span>${pos + 1}.</span>
                <span>${escapeHtml(c.orderedTiles[origIdx])}</span>
              </button>
            `).join('');

        poolEl.innerHTML = pool.map((entry) => `
          <button type="button" class="builder-chip" data-orig="${entry.origIndex}" ${placed.includes(entry.origIndex) || rebuildSolved ? 'disabled' : ''}>
            ${escapeHtml(entry.text)}
          </button>
        `).join('');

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
        const ok = placed.every((origIdx, pos) => origIdx === pos);
        if (ok) {
          rebuildSolved = true;
          playSuccess();
          renderBuilder();
          checkBuildBtn.hidden = true;
          clearBuildBtn.hidden = true;
          buildFb.hidden = false;
          buildFb.className = 'soft-panel success mt-md';
          buildFb.innerHTML = `<strong>✨ 满分骨架拼好啦！</strong>请你把上面排好的这句话<strong>大声读 1 遍</strong>记在脑子里！`;
          nextWrap.hidden = false;
          doneSet.add(idx);
          progress = saveUnitProgress(unitId, {
            stageState: { s4Done: Array.from(doneSet), s4Index: idx },
          });
        } else {
          playHint();
          buildFb.hidden = false;
          buildFb.className = 'soft-panel warn mt-md';
          buildFb.innerHTML = '顺序还差一点点！点上面已放错的积木可以退回，想想逻辑顺序再拼一次。';
        }
      });

      stageHost.querySelector('#s4-next-btn').addEventListener('click', () => {
        if (idx < cases.length - 1) {
          idx += 1;
          saveUnitProgress(unitId, { stageState: { s4Index: idx } });
          renderCase();
        } else {
          playBadge();
          setStageDone(4);
          goToStage(5);
        }
      });
    }

    renderCase();
  }

  // ===== 通关勋章页 =====
  function renderVictory() {
    refreshProgress();
    const missedCount = (progress.missedChars?.length || 0) + (progress.missedPoints?.length || 0);
    const nextUnitNum = unitData.number < 8 ? unitData.number + 1 : null;

    stageHost.innerHTML = `
      <article class="card victory-card">
        <div class="victory-badge" aria-hidden="true">${unitData.badgeEmoji}</div>
        <div class="pill success">🎉 第${unitData.number}单元全部破案通关！</div>
        <h2 style="font-size:clamp(1.45rem,3.5vw,1.9rem);color:var(--brand);margin:0.65rem 0 0.4rem;">
          恭喜获得「${escapeHtml(unitData.badgeName)}」
        </h2>
        <p class="text-muted" style="max-inline-size:52ch;margin:0 auto 1.1rem;">
          你靠自己的认真检查、大声口述和火眼金睛抓漏，完成了 2026 新版第${unitData.number}单元全部 4 关！
          ${missedCount > 0 ? `本次抓出 <strong>${missedCount}</strong> 个易缺漏处，已贴心收进下方“家长 1 分钟抽查卡”～` : '本次竟然实现了 <strong>零缺漏</strong>，简直是王牌金笔小侦探！'}
        </p>

        <div class="row-wrap" style="justify-content:center;">
          <button type="button" class="btn btn-gold btn-lg" id="victory-parent-btn">📋 打开家长 1 分钟抽查卡</button>
          ${nextUnitNum ? `<a href="./unit${nextUnitNum}.html" class="btn btn-success btn-lg">前往第${nextUnitNum}单元 →</a>` : ''}
          <a href="./index.html" class="btn btn-soft btn-lg">回到总控大厅看勋章墙</a>
        </div>
      </article>
    `;

    stageHost.querySelector('#victory-parent-btn').addEventListener('click', openParentDialog);
  }

  // 绑定顶部按钮
  muteBtn.addEventListener('click', () => {
    toggleMute();
    updateMuteUI();
  });
  parentCardBtn.addEventListener('click', openParentDialog);

  updateMuteUI();
  goToStage(activeViewStage);
}
