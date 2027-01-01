// 总控大厅脚本：汇总 8 个单元勋章墙、5 关进度、420 词掌握数与独立链接一键复制

import { getUnitProgress } from './storage.js';
import unit1 from './data/unit1.js';
import unit2 from './data/unit2.js';
import unit3 from './data/unit3.js';
import unit4 from './data/unit4.js';
import unit5 from './data/unit5.js';
import unit6 from './data/unit6.js';
import unit7 from './data/unit7.js';
import unit8 from './data/unit8.js';

const UNITS = [unit1, unit2, unit3, unit4, unit5, unit6, unit7, unit8];

function escapeHtml(str) {
  return String(str ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function initHub() {
  const root = document.getElementById('hub-app');
  if (!root) return;

  let badgeCount = 0;
  let totalStagesDone = 0;
  let totalVocab = 0;
  let totalMastered = 0;

  const cardsHtml = UNITS.map((u) => {
    const p = getUnitProgress(u.id);
    if (p.badgeEarned) badgeCount += 1;
    totalStagesDone += p.completedStages.length;

    const uVocab = Array.isArray(u.vocabList) ? u.vocabList : [];
    const masteredSet = new Set(p.masteredWords || []);
    const uMastered = uVocab.filter((it) => masteredSet.has(it.w)).length;
    totalVocab += uVocab.length;
    totalMastered += uMastered;

    const dots = [1, 2, 3, 4, 5].map((n) => (
      `<span class="mini-dot ${p.completedStages.includes(n) ? 'done' : ''}" title="第${n}关"></span>`
    )).join('');

    const statusLabel = p.badgeEarned
      ? '🏅 已获勋章'
      : p.completedStages.length > 0
        ? `进行中 (${p.completedStages.length}/5)`
        : '未开始';

    const btnText = p.badgeEarned
      ? '再次回看复习'
      : p.completedStages.length > 0
        ? `继续第${Math.min(5, p.currentStage)}关 →`
        : '进入本单元闯关 →';

    const missedTotal = p.missedChars.length + p.missedWords.length + p.missedPoints.length;

    return `
      <article class="unit-card ${p.badgeEarned ? 'completed' : ''}">
        <div class="unit-card-head">
          <div>
            <span class="pill ${p.badgeEarned ? 'success' : 'brand'}">第${u.number}单元 · ${statusLabel}</span>
            <h2 class="unit-card-title">${escapeHtml(u.caseName)}</h2>
          </div>
          <div class="unit-badge-icon" aria-hidden="true">${u.badgeEmoji}</div>
        </div>
        <p class="unit-card-lessons"><strong>课文：</strong>${escapeHtml(u.lessons)}</p>
        <p class="unit-card-element"><strong>核心要素：</strong>${escapeHtml(u.elementTitle)}</p>
        <div class="unit-mini-dots" aria-label="5个微关卡进度">
          ${dots}
          <span>${p.completedStages.length}/5 关</span>
          <span class="pill ${uMastered === uVocab.length && uVocab.length > 0 ? 'success' : 'gold'}" style="margin-left:auto;">
            默词 ${uMastered}/${uVocab.length}
          </span>
        </div>
        ${missedTotal > 0 ? `<div class="text-sm" style="color:var(--danger);font-weight:600;">⚠️ 待家长抽查：${missedTotal} 项（含 ${p.missedWords.length} 个错词）</div>` : ''}
        <div class="unit-card-actions">
          <a href="./unit${u.number}.html" class="btn ${p.badgeEarned ? 'btn-success' : ''} btn-enter">${btnText}</a>
          <button type="button" class="btn btn-soft btn-sm copy-link-btn" data-unit-file="unit${u.number}.html" title="复制本单元独立链接">
            📋 复制链接
          </button>
        </div>
      </article>
    `;
  }).join('');

  const pct = Math.round((totalStagesDone / 40) * 100);

  root.innerHTML = `
    <header class="topbar">
      <div class="topbar-inner">
        <div class="topbar-title-group">
          <span style="font-size:1.45rem;" aria-hidden="true">🕵️‍♀️</span>
          <div>
            <p class="topbar-title">金笔小侦探·抓漏事务所</p>
            <p class="topbar-subtitle">人教版 2026新版 · 四上语文（含全部 ${totalVocab} 个必默词语）</p>
          </div>
        </div>
        <span class="pill gold">5关全程序批改版</span>
      </div>
    </header>

    <main class="page-shell">
      <section class="hub-hero">
        <span class="pill" style="background:rgb(255 253 248 / 0.2);color:#FFFDF8;border-color:rgb(255 253 248 / 0.35);">
          ✨ 每单元 5 小关 · 全部程序判对错 · 错即强制红笔更正
        </span>
        <h1 class="mt-sm">集齐 8 枚侦探勋章 & 默会 ${totalVocab} 词！</h1>
        <p>完整接入新版写字表 + 词语表共 <strong>${totalVocab} 个必默词</strong>：第 2 关「词语默写营」拆成 9 词短小组，支持语音报听写 + Apple Pencil 随手写或形近字块拼词，错字立刻红笔描红并重默更正！</p>
        <div class="progress-track" aria-label="全册复习总进度">
          <div class="progress-fill" style="width:${pct}%"></div>
        </div>
        <div class="progress-meta">
          <span>🏅 侦探勋章：<strong>${badgeCount} / 8</strong> · 微关卡：<strong>${totalStagesDone} / 40</strong></span>
          <span>✍️ 全册必默词已掌握：<strong>${totalMastered} / ${totalVocab}</strong></span>
        </div>
      </section>

      <section class="hub-grid-container" aria-label="8个单元独立案卷">
        <div class="hub-grid">${cardsHtml}</div>
      </section>

      <section class="card mt-lg">
        <h2 style="font-size:1.15rem;color:var(--brand);margin-bottom:0.5rem;">📱 iPad + Apple Pencil 默写使用贴士</h2>
        <ul class="text-sm text-muted mb-0" style="padding-left:1.25rem;">
          <li><strong>100% 程序判对错、零自评敷衍：</strong>全部 5 关均由程序自动批改，答错立即标出红字/错因并切朱红笔强制描红 + 重新默写正确才放行下一题。</li>
          <li><strong>完整词表不崩溃：</strong>每单元 44～58 个必默词自动拆成 9 词短小组，完成任意 1 组即可解锁后续关卡，平时每天分天默 1～2 组最护眼专注！</li>
          <li><strong>错词巩固营自动收词：</strong>默错过的词语会自动进入「🔴 错词巩固营」和右上角「📋 家长抽查卡」，重默全对自动移出。</li>
        </ul>
      </section>
    </main>

    <div class="toast" id="hub-toast" role="status" aria-live="polite"></div>
  `;

  const toastEl = root.querySelector('#hub-toast');
  let toastTimer = null;
  function showToast(text) {
    toastEl.textContent = text;
    toastEl.classList.add('show');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('show'), 2300);
  }

  root.querySelectorAll('.copy-link-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const file = btn.dataset.unitFile;
      const url = new URL(`./${file}`, window.location.href).href;
      try {
        await navigator.clipboard.writeText(url);
        showToast(`已复制独立链接：${file}`);
      } catch {
        const ta = document.createElement('textarea');
        ta.value = url;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        try { document.execCommand('copy'); showToast(`已复制独立链接：${file}`); }
        catch { showToast(`请手动复制：${url}`); }
        ta.remove();
      }
    });
  });
}

initHub();
