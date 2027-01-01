// 总控大厅脚本：汇总 8 个单元勋章墙、断点进度与独立单元链接一键复制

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

  const cardsHtml = UNITS.map((u) => {
    const p = getUnitProgress(u.id);
    if (p.badgeEarned) badgeCount += 1;
    totalStagesDone += p.completedStages.length;

    const dots = [1, 2, 3, 4].map((n) => (
      `<span class="mini-dot ${p.completedStages.includes(n) ? 'done' : ''}" title="第${n}关"></span>`
    )).join('');

    const statusLabel = p.badgeEarned
      ? `🏅 已获勋章`
      : p.completedStages.length > 0
        ? `进行中 (${p.completedStages.length}/4)`
        : '未开始';

    const btnText = p.badgeEarned
      ? '再次回看复习'
      : p.completedStages.length > 0
        ? `继续第${Math.min(4, p.currentStage)}关 →`
        : '进入本单元闯关 →';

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

        <div class="unit-mini-dots" aria-label="4个微关卡进度">
          ${dots}
          <span>${p.completedStages.length} / 4 微关卡</span>
          ${(p.missedChars.length + p.missedPoints.length) > 0 ? `<span class="pill danger" style="margin-left:auto;">待抽查 ${p.missedChars.length + p.missedPoints.length} 项</span>` : ''}
        </div>

        <div class="unit-card-actions">
          <a href="./unit${u.number}.html" class="btn ${p.badgeEarned ? 'btn-success' : ''} btn-enter">${btnText}</a>
          <button type="button" class="btn btn-soft btn-sm copy-link-btn" data-unit-file="unit${u.number}.html" title="复制本单元独立链接，方便单独发给 iPad">
            📋 复制链接
          </button>
        </div>
      </article>
    `;
  }).join('');

  const pct = Math.round((totalStagesDone / 32) * 100);

  root.innerHTML = `
    <header class="topbar">
      <div class="topbar-inner">
        <div class="topbar-title-group">
          <span style="font-size:1.45rem;" aria-hidden="true">🕵️‍♀️</span>
          <div>
            <p class="topbar-title">金笔小侦探·抓漏事务所</p>
            <p class="topbar-subtitle">人教版（统编版）2026新版 · 小学四年级语文上册</p>
          </div>
        </div>
        <span class="pill gold">iPad + Apple Pencil 专版</span>
      </div>
    </header>

    <main class="page-shell">
      <section class="hub-hero">
        <span class="pill" style="background:rgb(255 253 248 / 0.2);color:#FFFDF8;border-color:rgb(255 253 248 / 0.35);">
          ✨ 每单元 4 小关 · 约 15 分钟 · 含 45 秒活力充电站
        </span>
        <h1 class="mt-sm">集齐 8 枚单元侦探勋章！</h1>
        <p>专为四年级上册 2026 新教材打造：先用 Apple Pencil 盲写照妖镜抓缺笔，再排雷古诗文、录音口述逐点亮灯、纠正糊涂侦探证词。一次只发 1 个单元链接到 iPad，专注不分心！</p>
        <div class="progress-track" aria-label="全册复习总进度">
          <div class="progress-fill" style="width:${pct}%"></div>
        </div>
        <div class="progress-meta">
          <span>🏅 已收集侦探勋章：<strong>${badgeCount} / 8</strong></span>
          <span>已完成微关卡：<strong>${totalStagesDone} / 32</strong>（${pct}%）</span>
        </div>
      </section>

      <section class="hub-grid-container" aria-label="8个单元独立案卷">
        <div class="hub-grid">${cardsHtml}</div>
      </section>

      <section class="card mt-lg">
        <h2 style="font-size:1.15rem;color:var(--brand);margin-bottom:0.5rem;">📱 iPad + Apple Pencil 最佳使用贴士</h2>
        <ul class="text-sm text-muted mb-0" style="padding-left:1.25rem;">
          <li><strong>添加到主屏幕全屏用：</strong>在 iPad 的 Safari 打开本页或某个单元链接 → 点右上角「分享」图标 → 选择「添加到主屏幕」，孩子点桌面图标即可无地址栏专注学习。</li>
          <li><strong>Apple Pencil 防手掌误触：</strong>进入第 1 关后，只要用 Apple Pencil 在田字格落笔 1 次，就会自动开启「仅笔书写防误触」，手掌放心靠在屏幕上不会乱画。</li>
          <li><strong>隐私与进度安全：</strong>所有学习进度、错字记录与口述录音都<strong>仅保存在当前 iPad 本地浏览器中</strong>，不会上传到任何服务器。</li>
          <li><strong>每次只发一关：</strong>点击单元卡片上的「📋 复制链接」，即可把单个单元的独立网址发给孩子，防止在网页间乱点分心。</li>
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
        // 降级选中提示
        const ta = document.createElement('textarea');
        ta.value = url;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        try {
          document.execCommand('copy');
          showToast(`已复制独立链接：${file}`);
        } catch {
          showToast(`请手动复制：${url}`);
        }
        ta.remove();
      }
    });
  });
}

initHub();
