// iPad + Apple Pencil 低延迟手写板组件
// 专项优化：拦截 iPadOS 双击/手势延迟、无缝衔接快速连笔、修复 WebKit getCoalescedEvents 空数组、O(1) 增量贝塞尔绘制与持久化防手掌误触

const PEN_ONLY_KEY = 'g4_cn_pen_only';

let memoryPenOnly = false;
try {
  memoryPenOnly = window.sessionStorage.getItem(PEN_ONLY_KEY) === '1';
} catch {
  // 忽略无痕模式异常
}

function setSavedPenOnly(val) {
  memoryPenOnly = Boolean(val);
  try {
    window.sessionStorage.setItem(PEN_ONLY_KEY, memoryPenOnly ? '1' : '0');
  } catch {
    // 忽略
  }
}

export function createPencilPad(container, options = {}) {
  const {
    mode = 'tianzige', // 'tianzige' | 'scratch'
    ghostChar = '',
    diagonal = false,
    initialColor = '#1F2D3D',
    minLength = 140,
    minStrokes = 2,
    placeholder = '用 Apple Pencil 或手指在这里写关键词、画箭头草稿',
    onMetricsChange = () => {},
  } = options;

  let strokes = []; // [{ color, points: [{ x, y, w }] }]
  let activeStroke = null;
  let activePointerId = null;
  let penOnly = memoryPenOnly;
  let currentColor = initialColor;
  let cssWidth = 0;
  let cssHeight = 0;
  let cachedRect = null;

  container.innerHTML = '';

  const frame = document.createElement('div');
  frame.className = mode === 'tianzige'
    ? `tianzige-frame${diagonal ? ' diagonal' : ''}`
    : 'scratch-frame';

  let ghostEl = null;
  if (mode === 'tianzige') {
    ghostEl = document.createElement('div');
    ghostEl.className = 'tianzige-ghost';
    ghostEl.setAttribute('aria-hidden', 'true');
    ghostEl.textContent = ghostChar;
    frame.appendChild(ghostEl);
  } else {
    const ph = document.createElement('div');
    ph.className = 'scratch-placeholder';
    ph.textContent = placeholder;
    frame.appendChild(ph);
  }

  const canvas = document.createElement('canvas');
  canvas.className = 'tianzige-canvas';
  canvas.setAttribute('aria-label', mode === 'tianzige' ? '田字格手写板' : '关键词草稿板');
  frame.appendChild(canvas);

  const toolbar = document.createElement('div');
  toolbar.className = 'pencil-toolbar';

  const modeBtn = document.createElement('button');
  modeBtn.type = 'button';
  modeBtn.className = 'btn btn-soft btn-sm';
  modeBtn.title = '检测到 Apple Pencil 后会自动开启防手掌误触，并跨字记忆';

  const undoBtn = document.createElement('button');
  undoBtn.type = 'button';
  undoBtn.className = 'btn btn-soft btn-sm';
  undoBtn.textContent = '↩️ 撤销';

  const clearBtn = document.createElement('button');
  clearBtn.type = 'button';
  clearBtn.className = 'btn btn-soft btn-sm';
  clearBtn.textContent = '🧹 清空';

  toolbar.append(modeBtn, undoBtn, clearBtn);

  const wrap = document.createElement('div');
  wrap.className = 'pencil-board-wrap';
  wrap.append(frame, toolbar);
  container.appendChild(wrap);

  // 低延迟合成提示（不支持时自动回退）
  const ctx = canvas.getContext('2d', { desynchronized: true }) || canvas.getContext('2d');

  function updateModeButton() {
    if (penOnly) {
      modeBtn.textContent = '✏️ 仅笔书写（防误触）';
      modeBtn.classList.remove('btn-soft');
      modeBtn.classList.add('btn-gold');
    } else {
      modeBtn.textContent = '🖐️ 笔+手通用';
      modeBtn.classList.add('btn-soft');
      modeBtn.classList.remove('btn-gold');
    }
  }
  updateModeButton();

  function refreshCachedRect() {
    cachedRect = canvas.getBoundingClientRect();
  }

  function resizeCanvas(force = false) {
    const rect = frame.getBoundingClientRect();
    const w = Math.max(120, Math.round(rect.width));
    const h = Math.max(100, Math.round(rect.height));
    if (!force && Math.abs(w - cssWidth) < 2 && Math.abs(h - cssHeight) < 2) {
      cachedRect = canvas.getBoundingClientRect();
      return;
    }
    const prevW = cssWidth || w;
    const prevH = cssHeight || h;
    cssWidth = w;
    cssHeight = h;

    // 横竖屏旋转或容器变化时等比缩放已有笔迹
    if (prevW > 0 && prevH > 0 && strokes.length > 0 && (prevW !== w || prevH !== h)) {
      const sx = w / prevW;
      const sy = h / prevH;
      strokes = strokes.map((s) => ({
        ...s,
        points: s.points.map((p) => ({ x: p.x * sx, y: p.y * sy, w: p.w })),
      }));
    }

    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    cachedRect = canvas.getBoundingClientRect();
    redraw();
  }

  // 绘制落笔起始圆点
  function drawDot(color, pt) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, pt.w / 2, 0, Math.PI * 2);
    ctx.fill();
  }

  // O(1) 增量绘制最新一段平滑二次贝塞尔曲线（避免 120Hz 全量重绘卡顿）
  function drawLatestSegment(stroke) {
    const pts = stroke.points;
    const len = pts.length;
    if (len === 0) return;

    ctx.strokeStyle = stroke.color;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    if (len === 1) {
      drawDot(stroke.color, pts[0]);
      return;
    }

    if (len === 2) {
      const p0 = pts[0];
      const p1 = pts[1];
      ctx.beginPath();
      ctx.lineWidth = (p0.w + p1.w) / 2;
      ctx.moveTo(p0.x, p0.y);
      ctx.lineTo(p1.x, p1.y);
      ctx.stroke();
      return;
    }

    const p0 = pts[len - 3];
    const p1 = pts[len - 2];
    const p2 = pts[len - 1];
    const mid1X = (p0.x + p1.x) / 2;
    const mid1Y = (p0.y + p1.y) / 2;
    const mid2X = (p1.x + p2.x) / 2;
    const mid2Y = (p1.y + p2.y) / 2;

    ctx.beginPath();
    ctx.lineWidth = (p0.w + p1.w + p2.w) / 3;
    ctx.moveTo(mid1X, mid1Y);
    ctx.quadraticCurveTo(p1.x, p1.y, mid2X, mid2Y);
    ctx.stroke();
  }

  // 抬笔时补齐末尾半段至真实终点，保证收锋完整
  function drawTailSegment(stroke) {
    const pts = stroke.points;
    const len = pts.length;
    if (len < 2) return;
    const pPrev = pts[len - 2];
    const pLast = pts[len - 1];
    const midX = (pPrev.x + pLast.x) / 2;
    const midY = (pPrev.y + pLast.y) / 2;
    ctx.strokeStyle = stroke.color;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = (pPrev.w + pLast.w) / 2;
    ctx.beginPath();
    ctx.moveTo(midX, midY);
    ctx.lineTo(pLast.x, pLast.y);
    ctx.stroke();
  }

  function drawFullStroke(stroke) {
    const pts = stroke.points;
    const len = pts.length;
    if (len === 0) return;
    if (len === 1) {
      drawDot(stroke.color, pts[0]);
      return;
    }

    ctx.strokeStyle = stroke.color;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    if (len === 2) {
      ctx.beginPath();
      ctx.lineWidth = (pts[0].w + pts[1].w) / 2;
      ctx.moveTo(pts[0].x, pts[0].y);
      ctx.lineTo(pts[1].x, pts[1].y);
      ctx.stroke();
      return;
    }

    // 起始半段
    ctx.beginPath();
    ctx.lineWidth = (pts[0].w + pts[1].w) / 2;
    ctx.moveTo(pts[0].x, pts[0].y);
    ctx.lineTo((pts[0].x + pts[1].x) / 2, (pts[0].y + pts[1].y) / 2);
    ctx.stroke();

    // 中间二次贝塞尔段
    for (let i = 2; i < len; i += 1) {
      const p0 = pts[i - 2];
      const p1 = pts[i - 1];
      const p2 = pts[i];
      ctx.beginPath();
      ctx.lineWidth = (p0.w + p1.w + p2.w) / 3;
      ctx.moveTo((p0.x + p1.x) / 2, (p0.y + p1.y) / 2);
      ctx.quadraticCurveTo(p1.x, p1.y, (p1.x + p2.x) / 2, (p1.y + p2.y) / 2);
      ctx.stroke();
    }

    drawTailSegment(stroke);
  }

  function redraw() {
    ctx.clearRect(0, 0, cssWidth, cssHeight);
    for (const s of strokes) {
      drawFullStroke(s);
    }
    if (activeStroke) {
      drawFullStroke(activeStroke);
    }
  }

  function computeMetrics() {
    let totalLength = 0;
    for (const s of strokes) {
      if (s.points.length === 1) {
        totalLength += 4; // 单点（如短点画）也计入少量长度
      } else {
        for (let i = 1; i < s.points.length; i += 1) {
          const dx = s.points[i].x - s.points[i - 1].x;
          const dy = s.points[i].y - s.points[i - 1].y;
          totalLength += Math.hypot(dx, dy);
        }
      }
    }
    const strokeCount = strokes.length;
    const isValid = totalLength >= minLength && strokeCount >= minStrokes;
    return { totalLength, strokeCount, isValid };
  }

  function emitMetrics() {
    const metrics = computeMetrics();
    if (mode === 'scratch') {
      const ph = frame.querySelector('.scratch-placeholder');
      if (ph) ph.style.display = metrics.strokeCount > 0 ? 'none' : 'grid';
    }
    onMetricsChange(metrics);
  }

  function getPoint(e, prevPoint = null) {
    if (!cachedRect) refreshCachedRect();
    const x = e.clientX - cachedRect.left;
    const y = e.clientY - cachedRect.top;

    let targetW = mode === 'tianzige' ? 5.8 : 3.5;
    if (e.pointerType === 'pen') {
      // Apple Pencil 轻触落笔时 Safari 可能报 pressure === 0，使用自然起笔值 0.45 避免断线
      const rawP = typeof e.pressure === 'number' && e.pressure > 0 ? e.pressure : 0.45;
      targetW = mode === 'tianzige'
        ? Math.max(3, Math.min(9.5, 2.8 + rawP * 6.7))
        : Math.max(2, Math.min(6, 1.8 + rawP * 4.2));
    }
    const w = prevPoint ? prevPoint.w * 0.65 + targetW * 0.35 : targetW;
    return { x, y, w };
  }

  function commitActiveStroke() {
    if (!activeStroke) return;
    drawTailSegment(activeStroke);
    strokes.push(activeStroke);
    activeStroke = null;
    activePointerId = null;
    emitMetrics();
  }

  function onPointerDown(e) {
    // 首次检测到 Apple Pencil 自动启用并跨字记住防手掌误触
    if (e.pointerType === 'pen' && !penOnly) {
      penOnly = true;
      setSavedPenOnly(true);
      updateModeButton();
    }
    if (penOnly && e.pointerType === 'touch') {
      return; // 忽略手掌误触
    }

    e.preventDefault();

    // 关键修复：快速连续接笔时若上一笔尚未收尾，先安全提交上一笔，绝不丢弃新笔画！
    if (activeStroke) {
      commitActiveStroke();
    }

    refreshCachedRect();
    activePointerId = e.pointerId;
    const startPt = getPoint(e, null);
    activeStroke = {
      color: currentColor,
      points: [startPt],
    };
    drawDot(activeStroke.color, startPt);

    if (mode === 'scratch') {
      const ph = frame.querySelector('.scratch-placeholder');
      if (ph) ph.style.display = 'none';
    }
  }

  function onPointerMove(e) {
    if (!activeStroke || e.pointerId !== activePointerId) return;
    e.preventDefault();

    // 关键修复：WebKit / iPad Safari 下 getCoalescedEvents() 可能返回空数组 []，必须兜底回退到 [e]
    const coalesced = typeof e.getCoalescedEvents === 'function' ? e.getCoalescedEvents() : null;
    const events = coalesced && coalesced.length > 0 ? coalesced : [e];

    for (const ev of events) {
      const last = activeStroke.points[activeStroke.points.length - 1];
      const pt = getPoint(ev, last);
      if (!last || Math.hypot(pt.x - last.x, pt.y - last.y) >= 0.7) {
        activeStroke.points.push(pt);
        drawLatestSegment(activeStroke);
      }
    }
  }

  function onPointerEnd(e) {
    if (!activeStroke || e.pointerId !== activePointerId) return;
    commitActiveStroke();
  }

  // 彻底阻止 iPadOS Safari 对画布连续快笔触发的双击缩放、滚动与长按选字等待
  function blockGesture(e) {
    e.preventDefault();
  }

  canvas.addEventListener('pointerdown', onPointerDown, { passive: false });
  canvas.addEventListener('pointermove', onPointerMove, { passive: false });
  canvas.addEventListener('pointerup', onPointerEnd);
  canvas.addEventListener('pointercancel', onPointerEnd);
  canvas.addEventListener('lostpointercapture', onPointerEnd);

  // 即使笔尖快速甩出画布外也能及时收尾，绝不锁死下一笔
  window.addEventListener('pointerup', onPointerEnd);
  window.addEventListener('pointercancel', onPointerEnd);

  canvas.addEventListener('touchstart', blockGesture, { passive: false });
  canvas.addEventListener('touchmove', blockGesture, { passive: false });
  canvas.addEventListener('touchend', blockGesture, { passive: false });
  canvas.addEventListener('gesturestart', blockGesture, { passive: false });
  canvas.addEventListener('contextmenu', blockGesture);
  canvas.addEventListener('selectstart', blockGesture);

  modeBtn.addEventListener('click', () => {
    penOnly = !penOnly;
    setSavedPenOnly(penOnly);
    updateModeButton();
  });

  undoBtn.addEventListener('click', () => {
    if (activeStroke) {
      activeStroke = null;
      activePointerId = null;
    }
    if (strokes.length === 0) return;
    strokes.pop();
    redraw();
    emitMetrics();
  });

  clearBtn.addEventListener('click', () => {
    strokes = [];
    activeStroke = null;
    activePointerId = null;
    redraw();
    emitMetrics();
  });

  const resizeObserver = typeof ResizeObserver === 'function'
    ? new ResizeObserver(() => resizeCanvas(false))
    : null;
  if (resizeObserver) {
    resizeObserver.observe(frame);
  }
  requestAnimationFrame(() => resizeCanvas(true));
  emitMetrics();

  return {
    setGhostVisible(visible) {
      if (ghostEl) {
        ghostEl.classList.toggle('visible', Boolean(visible));
      }
    },
    setGhostChar(ch) {
      if (ghostEl) {
        ghostEl.textContent = ch;
      }
    },
    setColor(color) {
      currentColor = color;
    },
    clear() {
      strokes = [];
      activeStroke = null;
      activePointerId = null;
      redraw();
      emitMetrics();
    },
    getMetrics() {
      return computeMetrics();
    },
    destroy() {
      if (resizeObserver) resizeObserver.disconnect();
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', onPointerEnd);
      canvas.removeEventListener('pointercancel', onPointerEnd);
      canvas.removeEventListener('lostpointercapture', onPointerEnd);
      window.removeEventListener('pointerup', onPointerEnd);
      window.removeEventListener('pointercancel', onPointerEnd);
      canvas.removeEventListener('touchstart', blockGesture);
      canvas.removeEventListener('touchmove', blockGesture);
      canvas.removeEventListener('touchend', blockGesture);
      canvas.removeEventListener('gesturestart', blockGesture);
      canvas.removeEventListener('contextmenu', blockGesture);
      canvas.removeEventListener('selectstart', blockGesture);
    },
  };
}
