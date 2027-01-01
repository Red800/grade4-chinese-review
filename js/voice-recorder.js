// Safari 兼容口述录音组件（优先 audio/mp4；无麦克风权限时优雅降级为大声朗读计时器）

function pickMimeType() {
  if (typeof window.MediaRecorder === 'undefined') return '';
  const candidates = [
    'audio/mp4',
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/ogg;codecs=opus',
    '',
  ];
  for (const type of candidates) {
    if (!type) return '';
    try {
      if (MediaRecorder.isTypeSupported(type)) return type;
    } catch {
      // 继续尝试下一个格式
    }
  }
  return '';
}

export function createVoiceRecorder(container, options = {}) {
  const {
    minSeconds = 5,
    fallbackSeconds = 8,
    alreadyCompleted = false,
    onComplete = () => {},
  } = options;

  let mediaStream = null;
  let recorder = null;
  let audioCtx = null;
  let analyser = null;
  let rafId = null;
  let timerId = null;
  let startTime = 0;
  let objectUrl = null;
  let chunks = [];
  let isFallbackMode = !navigator.mediaDevices?.getUserMedia || typeof window.MediaRecorder === 'undefined';
  let completed = alreadyCompleted;

  container.innerHTML = '';
  const box = document.createElement('div');
  box.className = 'recorder-box';
  container.appendChild(box);

  function cleanupStream() {
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    if (timerId) {
      clearInterval(timerId);
      timerId = null;
    }
    if (mediaStream) {
      mediaStream.getTracks().forEach((t) => t.stop());
      mediaStream = null;
    }
    if (audioCtx) {
      audioCtx.close().catch(() => {});
      audioCtx = null;
      analyser = null;
    }
  }

  function revokeUrl() {
    if (objectUrl) {
      URL.revokeObjectURL(objectUrl);
      objectUrl = null;
    }
  }

  function renderFallbackMode(reasonText = '') {
    isFallbackMode = true;
    cleanupStream();
    box.innerHTML = `
      <div class="pill gold">🗣️ 大声朗读计时模式</div>
      <p class="text-sm text-muted mt-sm mb-0">
        ${reasonText || '当前设备未开启麦克风权限，已自动切换为护航计时模式：请你对着空气或爸爸妈妈大声讲完！'}
      </p>
      <div class="timer-readout mt-sm" data-role="timer">${completed ? '✅ 已完成口述' : `0.0 / ${fallbackSeconds}.0 秒`}</div>
      <div class="progress-track mt-sm" style="background: var(--bg-subtle);">
        <div class="progress-fill" data-role="bar" style="width: ${completed ? 100 : 0}%; background: var(--success);"></div>
      </div>
      <div class="row-wrap mt-md" style="justify-content: center;">
        <button type="button" class="btn btn-gold" data-role="start-read">
          ${completed ? '🔄 再大声复述一遍' : '🗣️ 开始大声自述'}
        </button>
        <button type="button" class="btn btn-success" data-role="finish-read" ${completed ? '' : 'hidden'}>
          ✅ 我说完啦，开始核对得分点
        </button>
      </div>
    `;

    const timerEl = box.querySelector('[data-role="timer"]');
    const barEl = box.querySelector('[data-role="bar"]');
    const startBtn = box.querySelector('[data-role="start-read"]');
    const finishBtn = box.querySelector('[data-role="finish-read"]');

    startBtn.addEventListener('click', () => {
      if (timerId) clearInterval(timerId);
      startBtn.disabled = true;
      startBtn.textContent = '🎤 认真大声说吧…';
      finishBtn.hidden = true;
      const t0 = Date.now();
      timerId = setInterval(() => {
        const elapsed = (Date.now() - t0) / 1000;
        const pct = Math.min(100, (elapsed / fallbackSeconds) * 100);
        barEl.style.width = `${pct}%`;
        timerEl.textContent = `${Math.min(elapsed, fallbackSeconds).toFixed(1)} / ${fallbackSeconds}.0 秒`;
        if (elapsed >= fallbackSeconds) {
          clearInterval(timerId);
          timerId = null;
          startBtn.disabled = false;
          startBtn.textContent = '🔄 再大声复述一遍';
          finishBtn.hidden = false;
          timerEl.textContent = `满 ${fallbackSeconds} 秒！讲得真棒`;
        }
      }, 100);
    });

    finishBtn.addEventListener('click', () => {
      completed = true;
      timerEl.textContent = '✅ 已完成口述';
      onComplete();
    });
  }

  function renderRecorderMode() {
    box.innerHTML = `
      <div class="row-wrap" style="justify-content: space-between;">
        <span class="pill brand">🎙️ 金笔录音笔（至少讲满 ${minSeconds} 秒）</span>
        <span class="text-sm text-muted" data-role="hint">${completed ? '✅ 已解锁下方核对' : '录音仅保存在本机，不会上传'}</span>
      </div>
      <div class="meter-row" data-role="meter" aria-hidden="true">
        ${Array.from({ length: 12 }, () => '<span class="meter-bar"></span>').join('')}
      </div>
      <div class="timer-readout" data-role="timer">${completed ? '✅ 可直接回看或重录' : '准备好了就按下录音'}</div>
      <div class="row-wrap mt-md" style="justify-content: center;">
        <button type="button" class="btn btn-gold btn-lg" data-role="record-btn">🎙️ 开始口述案情</button>
        <button type="button" class="btn btn-danger btn-lg" data-role="stop-btn" hidden>⏹️ 说完啦，停止录音</button>
        <button type="button" class="btn btn-soft btn-sm" data-role="switch-fallback">改用朗读计时</button>
      </div>
      <div data-role="preview-area"></div>
    `;

    const meterBars = Array.from(box.querySelectorAll('.meter-bar'));
    const timerEl = box.querySelector('[data-role="timer"]');
    const hintEl = box.querySelector('[data-role="hint"]');
    const recordBtn = box.querySelector('[data-role="record-btn"]');
    const stopBtn = box.querySelector('[data-role="stop-btn"]');
    const switchBtn = box.querySelector('[data-role="switch-fallback"]');
    const previewArea = box.querySelector('[data-role="preview-area"]');

    function drawMeter() {
      if (!analyser) return;
      const data = new Uint8Array(analyser.frequencyBinCount);
      analyser.getByteFrequencyData(data);
      const step = Math.max(1, Math.floor(data.length / meterBars.length));
      meterBars.forEach((bar, i) => {
        const val = data[i * step] || 0;
        const h = Math.max(8, Math.min(38, 8 + (val / 255) * 30));
        bar.style.height = `${h}px`;
        bar.classList.toggle('active', val > 22);
      });
      rafId = requestAnimationFrame(drawMeter);
    }

    switchBtn.addEventListener('click', () => renderFallbackMode('已为你切换为大声朗读计时模式～'));

    recordBtn.addEventListener('click', async () => {
      try {
        revokeUrl();
        previewArea.innerHTML = '';
        chunks = [];
        mediaStream = await navigator.mediaDevices.getUserMedia({ audio: true });
        const mimeType = pickMimeType();
        recorder = mimeType
          ? new MediaRecorder(mediaStream, { mimeType })
          : new MediaRecorder(mediaStream);

        // 实时音量条
        try {
          const Ctx = window.AudioContext || window.webkitAudioContext;
          if (Ctx) {
            audioCtx = new Ctx();
            const src = audioCtx.createMediaStreamSource(mediaStream);
            analyser = audioCtx.createAnalyser();
            analyser.fftSize = 64;
            src.connect(analyser);
            drawMeter();
          }
        } catch {
          // 音量条失败不影响录音
        }

        recorder.addEventListener('dataavailable', (e) => {
          if (e.data && e.data.size > 0) chunks.push(e.data);
        });

        recorder.addEventListener('stop', () => {
          const elapsed = (Date.now() - startTime) / 1000;
          cleanupStream();
          meterBars.forEach((bar) => {
            bar.style.height = '8px';
            bar.classList.remove('active');
          });
          recordBtn.hidden = false;
          stopBtn.hidden = true;
          recordBtn.textContent = '🔄 重录一遍';

          if (elapsed < minSeconds) {
            timerEl.textContent = `只说了 ${elapsed.toFixed(1)} 秒哦，再讲具体一点（满 ${minSeconds} 秒）`;
            hintEl.textContent = '防敷衍小侦探提醒：别匆匆结束呀';
            return;
          }

          const blobType = recorder.mimeType || mimeType || 'audio/mp4';
          const blob = new Blob(chunks, { type: blobType });
          objectUrl = URL.createObjectURL(blob);
          timerEl.textContent = `✅ 录好啦（${elapsed.toFixed(1)} 秒）！点下面回放自查`;
          hintEl.textContent = '边听边勾选下方得分点';
          previewArea.innerHTML = `
            <audio class="audio-preview" controls src="${objectUrl}" preload="metadata"></audio>
          `;
          completed = true;
          onComplete();
        });

        recorder.start();
        startTime = Date.now();
        recordBtn.hidden = true;
        stopBtn.hidden = false;
        stopBtn.disabled = false;
        timerEl.textContent = '0.0 秒 · 正在录音…';
        hintEl.textContent = `至少说满 ${minSeconds} 秒哦`;

        timerId = setInterval(() => {
          const elapsed = (Date.now() - startTime) / 1000;
          timerEl.textContent = elapsed >= minSeconds
            ? `${elapsed.toFixed(1)} 秒 · 已达标，说完可停止`
            : `${elapsed.toFixed(1)} / ${minSeconds}.0 秒 · 正在录音…`;
        }, 100);
      } catch {
        renderFallbackMode('没有检测到可用的麦克风或未允许授权，已自动切换为大声朗读计时模式！');
      }
    });

    stopBtn.addEventListener('click', () => {
      if (recorder && recorder.state === 'recording') {
        recorder.stop();
      }
    });
  }

  if (isFallbackMode) {
    renderFallbackMode();
  } else {
    renderRecorderMode();
  }

  return {
    destroy() {
      if (recorder && recorder.state === 'recording') {
        try { recorder.stop(); } catch { /* 忽略 */ }
      }
      cleanupStream();
      revokeUrl();
    },
  };
}
