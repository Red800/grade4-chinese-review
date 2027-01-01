// iPad + Apple Pencil 手写板组件（支持压感笔触、智能防手掌误触、撤销/清空与有效笔画防敷衍检测）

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
  let penOnly = false;
  let detectedPen = false;
  let currentColor = initialColor;
  let cssWidth = 0;
  let cssHeight = 0;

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
  modeBtn.textContent = '🖐️ 笔+手通用';
  modeBtn.title = '检测到 Apple Pencil 后会自动防手掌误触';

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

  const ctx = canvas.getContext('2d');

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

  function resizeCanvas(force = false) {
    const rect = frame.getBoundingClientRect();
    const w = Math.max(120, Math.round(rect.width));
    const h = Math.max(100, Math.round(rect.height));
    if (!force && Math.abs(w - cssWidth) < 2 && Math.abs(h - cssHeight) < 2) {
      return;
    }
    const prevW = cssWidth || w;
    const prevH = cssHeight || h;
    cssWidth = w;
    cssHeight = h;

    // 等比缩放已有笔迹，防止横竖屏旋转时丢失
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
    redraw();
  }

  function drawStroke(stroke) {
    const pts = stroke.points;
    if (!pts.length) return;
    ctx.strokeStyle = stroke.color;
    ctx.fillStyle = stroke.color;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    if (pts.length === 1) {
      ctx.beginPath();
      ctx.arc(pts[0].x, pts[0].y, pts[0].w / 2, 0, Math.PI * 2);
      ctx.fill();
      return;
    }

    for (let i = 1; i < pts.length; i += 1) {
      const p0 = pts[i - 1];
      const p1 = pts[i];
      ctx.beginPath();
      ctx.lineWidth = (p0.w + p1.w) / 2;
      ctx.moveTo(p0.x, p0.y);
      const midX = (p0.x + p1.x) / 2;
      const midY = (p0.y + p1.y) / 2;
      ctx.quadraticCurveTo(p0.x, p0.y, midX, midY);
      ctx.lineTo(p1.x, p1.y);
      ctx.stroke();
    }
  }

  function redraw() {
    ctx.clearRect(0, 0, cssWidth, cssHeight);
    for (const s of strokes) {
      drawStroke(s);
    }
    if (activeStroke) {
      drawStroke(activeStroke);
    }
  }

  function computeMetrics() {
    let totalLength = 0;
    for (const s of strokes) {
      for (let i = 1; i < s.points.length; i += 1) {
        const dx = s.points[i].x - s.points[i - 1].x;
        const dy = s.points[i].y - s.points[i - 1].y;
        totalLength += Math.hypot(dx, dy);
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

  function getPoint(e) {
    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    let width = mode === 'tianzige' ? 6 : 3.5;
    if (e.pointerType === 'pen') {
      const p = typeof e.pressure === 'number' && e.pressure > 0 ? e.pressure : 0.5;
      width = mode === 'tianzige'
        ? Math.max(3, Math.min(10, 2.8 + p * 7.2))
        : Math.max(2, Math.min(6, 1.8 + p * 4.2));
    }
    return { x, y, w: width };
  }

  function onPointerDown(e) {
    // 首次检测到 Apple Pencil 自动进入防手掌误触模式
    if (e.pointerType === 'pen' && !detectedPen) {
      detectedPen = true;
      penOnly = true;
      updateModeButton();
    }
    if (penOnly && e.pointerType === 'touch') {
      return; // 忽略手掌误触
    }
    if (activePointerId !== null) return;

    e.preventDefault();
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {
      // 忽略旧浏览器异常
    }
    activePointerId = e.pointerId;
    activeStroke = {
      color: currentColor,
      points: [getPoint(e)],
    };
    redraw();
  }

  function onPointerMove(e) {
    if (e.pointerId !== activePointerId || !activeStroke) return;
    e.preventDefault();

    const events = typeof e.getCoalescedEvents === 'function' ? e.getCoalescedEvents() : [e];
    for (const ev of events) {
      const pt = getPoint(ev);
      const last = activeStroke.points[activeStroke.points.length - 1];
      if (!last || Math.hypot(pt.x - last.x, pt.y - last.y) >= 1.2) {
        activeStroke.points.push(pt);
      }
    }
    redraw();
  }

  function finishPointer(e) {
    if (e.pointerId !== activePointerId || !activeStroke) return;
    strokes.push(activeStroke);
    activeStroke = null;
    activePointerId = null;
    redraw();
    emitMetrics();
  }

  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerup', finishPointer);
  canvas.addEventListener('pointercancel', finishPointer);

  modeBtn.addEventListener('click', () => {
    penOnly = !penOnly;
    updateModeButton();
  });

  undoBtn.addEventListener('click', () => {
    if (strokes.length === 0) return;
    strokes.pop();
    redraw();
    emitMetrics();
  });

  clearBtn.addEventListener('click', () => {
    strokes = [];
    activeStroke = null;
    redraw();
    emitMetrics();
  });

  const resizeObserver = typeof ResizeObserver === 'function'
    ? new ResizeObserver(() => resizeCanvas(false))
    : null;
  if (resizeObserver) {
    resizeObserver.observe(frame);
  }
  // 初次渲染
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
      canvas.removeEventListener('pointerup', finishPointer);
      canvas.removeEventListener('pointercancel', finishPointer);
    },
  };
}
