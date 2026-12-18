// Reels Kontrol — Instagram web için basılı tut 2×, klavyeyle sarma ve video hizalı ilerleme çubuğu.
// Sürüm 0.2.0 (deneysel)
(() => {
  'use strict';

  const HOLD_MS = 180;        // bu süre basılı kalırsa "basılı tut" sayılır, altı normal tıklama
  const MOVE_PX = 20;         // tutma başlamadan önce bu kadar hareket = sürükleme, tutma iptal
  const HOLD_RATE = 2;        // basılı tutunca hız
  const ENFORCE_MS = 80;      // tutma sırasında hızı tekrar tekrar uygulama aralığı
  const CLICK_BLOCK_MS = 250; // bırakınca gelen tıklamanın Instagram'da durdur/oynat açmasını engelleme süresi

  // ---------- durum ----------
  let bar, track, fill, thumb, curEl, durEl, toolsEl, badge, toast;
  let speedBtns = [];
  const SPEEDS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 2.5, 3];
  let speed = 1;
  try {
    const saved = parseFloat(localStorage.getItem('igrc-speed'));
    if (SPEEDS.includes(saved)) speed = saved;
  } catch {}
  let barDragging = false;
  let dragVideo = null;
  let barVideo = null;
  let hoverOn = false;
  let lastX = 0, lastY = 0, hasPointer = false;
  let uiGuardUntil = 0;
  let uiActive = false;

  function armUiGuard(ms = 350) {
    uiGuardUntil = performance.now() + ms;
  }

  const hold = { active: false, kind: null, video: null, baseRate: 1, wasPaused: false, enforce: 0 };
  let suppressClickUntil = 0;
  let pTimer = 0, pStart = null, pVideo = null;
  let lastPointerTs = 0;
  let spTimer = 0, spDown = false, spVideo = null;
  let toastTimer = 0;

  // ---------- yardımcılar ----------
  const isStories = () => location.pathname.startsWith('/stories');
  const isReelsPath = () => /^\/(reels?)(\/|$)/.test(location.pathname);

  // Stories'te önceki/sonraki hikâye butonunu bulup tıklar (birkaç dildeki etiketler)
  function clickStoryNav(kind) {
    const re = kind === 'prev'
      ? /^(previous|go back|geri|önceki|zurück|anterior|précédent|atrás|назад)/i
      : /^(next|ileri|sonraki|weiter|siguiente|suivant|вперёд)/i;
    for (const el of document.querySelectorAll('button, [role="button"]')) {
      const label = ((el.getAttribute('aria-label') || '') + ' ' + (el.getAttribute('title') || '')).trim();
      if (!label || !re.test(label)) continue;
      const r = el.getBoundingClientRect();
      if (r.width < 8 || r.height < 8) continue;
      el.click();
      return true;
    }
    return false;
  }

  const isEditable = (el) =>
    el instanceof Element &&
    (el.isContentEditable || !!el.closest('input, textarea, select, [contenteditable=""], [contenteditable="true"]'));

  function fmt(t) {
    if (!isFinite(t) || t < 0) t = 0;
    const s = Math.floor(t);
    return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
  }

  function visibleArea(r) {
    const w = Math.min(r.right, innerWidth) - Math.max(r.left, 0);
    const h = Math.min(r.bottom, innerHeight) - Math.max(r.top, 0);
    return w > 0 && h > 0 ? w * h : 0;
  }

  // Ekranda en büyük görünen video = aktif video
  function getActiveVideo() {
    let best = null, bestArea = 0;
    for (const v of document.querySelectorAll('video')) {
      const r = v.getBoundingClientRect();
      if (r.width < 120 || r.height < 120) continue;
      const area = visibleArea(r);
      if (area > bestArea) { bestArea = area; best = v; }
    }
    return best;
  }

  // Verilen noktanın altındaki video
  function videoAtPoint(x, y) {
    let hit = null, bestArea = 0;
    for (const v of document.querySelectorAll('video')) {
      const r = v.getBoundingClientRect();
      if (r.width < 120 || r.height < 120) continue;
      if (x < r.left || x > r.right || y < r.top || y > r.bottom) continue;
      const area = visibleArea(r);
      if (area > bestArea) { bestArea = area; hit = v; }
    }
    return hit;
  }

  // Basılı tutmaya izin var mı? Küçük butonlar (ses, beğen...) hariç; videoyu kaplayan
  // büyük tıklama katmanları / linkler kabul (Instagram videoyu böyle sarmalıyor).
  function allowHoldAt(x, y, v) {
    if (!(v instanceof HTMLVideoElement)) return false;
    const el = document.elementFromPoint(x, y);
    if (!el) return false;
    if (el.closest('#igrc-bar, #igrc-badge, #igrc-toast')) return false;
    if (isEditable(el)) return false;
    const ctrl = el.closest('button, [role="button"], a, input, textarea, select, [contenteditable="true"]');
    if (!ctrl) return true;
    const cr = ctrl.getBoundingClientRect();
    const vr = v.getBoundingClientRect();
    const ctrlArea = cr.width * cr.height;
    const videoArea = vr.width * vr.height;
    // Video alanının yarısından büyükse bu bir sarmalayıcıdır, tutmaya engel değil
    return videoArea > 0 && ctrlArea >= videoArea * 0.45;
  }

  // ---------- 2× basılı tutma ----------
  function startHold(kind, video) {
    if (hold.active || !(video instanceof HTMLVideoElement) || !video.isConnected) return;
    hold.active = true;
    hold.kind = kind;
    hold.video = video;
    hold.baseRate = video.playbackRate || 1;
    hold.wasPaused = video.paused;
    if (hold.wasPaused && isStories()) {
      // hikâyede uzun basış duraklatmasın; 2× gerçekten görünsün
      video.play().catch(() => {});
    }
    if (hold.baseRate < HOLD_RATE) {
      try { video.playbackRate = HOLD_RATE; } catch {}
    }
    console.debug('[Reels Kontrol] 2× başladı:', hold.baseRate, '→', video.playbackRate);
    hold.enforce = setInterval(() => {
      const v = hold.video;
      if (!v || !v.isConnected) { endHold(); return; }
      if (hold.baseRate < HOLD_RATE && Math.abs(v.playbackRate - HOLD_RATE) > 0.01) {
        try { v.playbackRate = HOLD_RATE; } catch {}
      }
    }, ENFORCE_MS);
    positionBadge(video);
    badge.classList.add('on');
  }

  function endHold() {
    if (!hold.active) return;
    hold.active = false;
    clearInterval(hold.enforce);
    const v = hold.video;
    if (v && v.isConnected) {
      try { v.playbackRate = hold.baseRate || 1; } catch {}
      if (hold.wasPaused && isStories()) {
        try { v.pause(); } catch {}
      }
    }
    hold.video = null;
    hold.kind = null;
    badge.classList.remove('on');
  }

  // ---------- sarma ----------
  function seek(v, t, label) {
    const d = isFinite(v.duration) && v.duration > 0 ? v.duration : 0;
    let nt = Math.max(0, t);
    if (d) nt = Math.min(nt, Math.max(0, d - 0.05));
    try { v.currentTime = nt; } catch {}
    if (label) showToast(label + ' · ' + fmt(v.currentTime) + ' / ' + fmt(v.duration));
  }

  function showToast(text) {
    toast.textContent = text;
    toast.classList.add('on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove('on'), 1000);
  }

  // ---------- hız ----------
  function applySpeedLabel() {
    for (const b of speedBtns) b.classList.toggle('sel', Number(b.dataset.speed) === speed);
  }

  function setSpeed(s) {
    if (!SPEEDS.includes(s)) return;
    speed = s;
    try { localStorage.setItem('igrc-speed', String(s)); } catch {}
    applySpeedLabel();
    const v = barVideo || getActiveVideo();
    if (v && !hold.active) { try { v.playbackRate = s; } catch {} }
  }

  function cycleSpeed(dir) {
    const i = SPEEDS.indexOf(speed);
    const ns = SPEEDS[(i < 0 ? SPEEDS.indexOf(1) : i + dir + SPEEDS.length) % SPEEDS.length];
    setSpeed(ns);
    showToast('Hız: ' + ns + '×');
  }

  // ---------- arayüz ----------
  const CSS = `
#igrc-bar{position:absolute;left:0;top:0;width:100%;height:100%;display:none;align-items:flex-end;z-index:2147483000;pointer-events:none;opacity:.55;transition:opacity .08s;user-select:none}
#igrc-bar.on{display:flex}
#igrc-bar.hover,#igrc-bar:hover,#igrc-bar.drag{opacity:1}
#igrc-bar .igrc-track{position:relative;width:100%;height:4px;border-radius:99px;background:rgba(0,0,0,.45);box-shadow:inset 0 0 0 1px rgba(255,255,255,.3),0 1px 4px rgba(0,0,0,.45);cursor:pointer;transition:height .06s;touch-action:none;pointer-events:auto}
#igrc-bar .igrc-track::before{content:"";position:absolute;left:0;right:0;top:-12px;bottom:-12px}
#igrc-bar.hover .igrc-track,#igrc-bar:hover .igrc-track,#igrc-bar.drag .igrc-track{height:8px}
#igrc-bar .igrc-fill{position:absolute;left:0;top:0;bottom:0;width:0;border-radius:99px;background:#fff;box-shadow:0 0 3px rgba(0,0,0,.35);pointer-events:none}
#igrc-bar .igrc-thumb{position:absolute;top:50%;left:0;width:14px;height:14px;margin:-7px 0 0 -7px;border-radius:50%;background:#fff;box-shadow:0 1px 4px rgba(0,0,0,.5);opacity:0;transition:opacity .12s;pointer-events:none}
#igrc-bar.hover .igrc-thumb,#igrc-bar:hover .igrc-thumb,#igrc-bar.drag .igrc-thumb{opacity:1}
#igrc-bar .igrc-time{position:absolute;bottom:9px;font:600 11px/1 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:#fff;background:rgba(0,0,0,.55);padding:3px 5px;border-radius:5px;font-variant-numeric:tabular-nums;opacity:0;transition:opacity .1s;pointer-events:none;white-space:nowrap}
#igrc-bar .igrc-cur{left:0}
#igrc-bar .igrc-dur{right:0}
#igrc-bar .igrc-tools{position:absolute;left:50%;bottom:30px;transform:translateX(-50%);width:max-content;max-width:calc(100% - 16px);display:flex;flex-wrap:wrap;align-items:center;justify-content:center;gap:3px;opacity:0;transition:opacity .1s;pointer-events:none}
#igrc-bar.hover .igrc-tools,#igrc-bar:hover .igrc-tools,#igrc-bar.drag .igrc-tools{opacity:1}
#igrc-bar.hover .igrc-time,#igrc-bar:hover .igrc-time,#igrc-bar.drag .igrc-time{opacity:1}
#igrc-bar .igrc-btn{display:inline-flex;align-items:center;justify-content:center;font:600 10px/1 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:#fff;background:rgba(0,0,0,.62);border:0;border-radius:5px;padding:3px 4px;min-height:20px;cursor:pointer;pointer-events:none;transition:background .1s}
#igrc-bar.hover .igrc-btn,#igrc-bar:hover .igrc-btn,#igrc-bar.drag .igrc-btn{pointer-events:auto}
#igrc-bar .igrc-btn:hover{background:rgba(0,0,0,.9)}
#igrc-bar .igrc-btn.sel{background:#fff;color:#000}
#igrc-badge{position:fixed;transform:translateX(-50%);z-index:2147483000;padding:6px 11px;border-radius:999px;background:rgba(0,0,0,.75);color:#fff;font:700 13px/1 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;opacity:0;transition:opacity .12s;pointer-events:none;white-space:nowrap}
#igrc-badge.on{opacity:1}
#igrc-toast{position:fixed;transform:translateX(-50%);z-index:2147483000;padding:7px 12px;border-radius:999px;background:rgba(0,0,0,.8);color:#fff;font:600 13px/1 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;opacity:0;transition:opacity .15s,transform .15s;pointer-events:none;white-space:nowrap}
#igrc-toast.on{opacity:1}
`;

  function mount() {
    const style = document.createElement('style');
    style.id = 'igrc-style';
    style.textContent = CSS;
    (document.head || document.documentElement).appendChild(style);

    bar = document.createElement('div');
    bar.id = 'igrc-bar';
    const speedHtml = SPEEDS.map((s) =>
      '<button type="button" class="igrc-btn igrc-speed" data-speed="' + s + '">' + s + '×</button>'
    ).join('');
    bar.innerHTML =
      '<div class="igrc-track">' +
      '<div class="igrc-fill"></div>' +
      '<div class="igrc-thumb"></div>' +
      '<span class="igrc-time igrc-cur">0:00</span>' +
      '<span class="igrc-time igrc-dur">0:00</span>' +
      '<span class="igrc-tools">' +
      speedHtml +
      '</span>' +
      '</div>';
    track = bar.querySelector('.igrc-track');
    fill = bar.querySelector('.igrc-fill');
    thumb = bar.querySelector('.igrc-thumb');
    curEl = bar.querySelector('.igrc-cur');
    durEl = bar.querySelector('.igrc-dur');
    toolsEl = bar.querySelector('.igrc-tools');
    speedBtns = Array.from(bar.querySelectorAll('.igrc-speed'));

    badge = document.createElement('div');
    badge.id = 'igrc-badge';
    badge.textContent = '2×';

    toast = document.createElement('div');
    toast.id = 'igrc-toast';

    document.body.append(bar, badge, toast);

    bar.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      if (e.button !== 0) return;
      e.preventDefault();
      startDrag(e);
    });
    bar.addEventListener('pointerup', endDrag);
    bar.addEventListener('pointercancel', endDrag);
    for (const t of ['click', 'dblclick', 'mousedown', 'mouseup']) {
      bar.addEventListener(t, (e) => { e.stopPropagation(); e.preventDefault(); });
    }
  }

  function startDrag(e) {
    const v = barVideo || getActiveVideo();
    if (!v || !isFinite(v.duration) || v.duration <= 0) return;
    dragVideo = v;
    barDragging = true;
    bar.classList.add('drag');
    document.documentElement.style.userSelect = 'none';
    if (typeof e.pointerId === 'number') {
      try { track.setPointerCapture(e.pointerId); } catch {}
    }
    console.debug('[Reels Kontrol] çubuk sürükleme başladı', e.clientX);
    paintDrag(e);
  }

  function endDrag() {
    if (!barDragging) return;
    barDragging = false;
    bar.classList.remove('drag');
    dragVideo = null;
    document.documentElement.style.userSelect = '';
    suppressClickUntil = performance.now() + CLICK_BLOCK_MS;
  }

  function paintDrag(e) {
    const v = dragVideo;
    if (!v) return;
    const r = track.getBoundingClientRect();
    if (r.width <= 0) return;
    const ratio = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
    const d = v.duration;
    const target = Math.min(Math.max(0, ratio * d), Math.max(0, d - 0.05));
    try { v.currentTime = target; } catch {}
    fill.style.width = (ratio * 100) + '%';
    thumb.style.left = (ratio * 100) + '%';
    curEl.textContent = fmt(target);
  }

  // 2× rozetini videonun üst kenarına, yatay olarak ortala
  function positionBadge(video) {
    const r = video.getBoundingClientRect();
    badge.style.left = Math.round(r.left + r.width / 2) + 'px';
    badge.style.top = Math.round(Math.max(r.top, 0) + 14) + 'px';
  }

  // Çubuğu videonun kendi kapsayıcısına yerleştir: tarayıcı videoyla birlikte kaydırır,
  // kaydırma sırasında JS gecikmesi olmaz.
  function setPx(style, prop, val) {
    const s = Math.round(val) + 'px';
    if (style[prop] !== s) style[prop] = s;
  }

  function hideBar() {
    bar.classList.remove('on', 'hover');
    hoverOn = false;
    barVideo = null;
  }

  function placeBar(v) {
    const parent = v.parentElement;
    if (!parent) { hideBar(); return; }
    if (bar.parentElement !== parent) {
      parent.appendChild(bar);
    }
    if (getComputedStyle(parent).position === 'static') parent.style.position = 'relative';
    const vr = v.getBoundingClientRect();
    if (vr.width < 160 || vr.height < 120) { hideBar(); return; }
    if (v.offsetParent === parent) {
      setPx(bar.style, 'left', v.offsetLeft);
      setPx(bar.style, 'top', v.offsetTop);
      setPx(bar.style, 'width', v.offsetWidth);
      setPx(bar.style, 'height', v.offsetHeight);
    } else {
      const pr = parent.getBoundingClientRect();
      setPx(bar.style, 'left', vr.left - pr.left);
      setPx(bar.style, 'top', vr.top - pr.top);
      setPx(bar.style, 'width', vr.width);
      setPx(bar.style, 'height', vr.height);
    }
    bar.classList.add('on');
    toast.style.left = Math.round(vr.left + vr.width / 2) + 'px';
    toast.style.bottom = Math.round(innerHeight - vr.bottom) + 26 + 'px';
  }

  // paintProgress=false iken sadece konum güncellenir (kaydırma sırasında hızlı takip)
  function refresh(paintProgress) {
    const v = getActiveVideo();
    if (!v || !isFinite(v.duration) || v.duration <= 0) {
      hideBar();
      barVideo = null;
      return;
    }
    barVideo = v;
    placeBar(v);
    if (!hold.active && Math.abs(v.playbackRate - speed) > 0.01) {
      try { v.playbackRate = speed; } catch {}
    }
    if (!paintProgress || barDragging) return;

    const ratio = Math.min(1, Math.max(0, v.currentTime / v.duration));
    fill.style.width = (ratio * 100) + '%';
    thumb.style.left = (ratio * 100) + '%';
    curEl.textContent = fmt(v.currentTime);
    durEl.textContent = fmt(v.duration);
  }

  let rafPending = 0;
  function scheduleRefresh() {
    if (rafPending) return;
    rafPending = requestAnimationFrame(() => {
      rafPending = 0;
      refresh(false);
      if (hasPointer) updateHover(lastX, lastY);
    });
  }

  window.addEventListener('scroll', scheduleRefresh, { capture: true, passive: true });
  window.addEventListener('resize', scheduleRefresh, { passive: true });

  function startUpdater() {
    setInterval(() => {
      refresh(true);
      if (hold.active && hold.video && hold.video.isConnected) positionBadge(hold.video);
    }, 120);
  }

  // İmleç çubuğun tutma alanında mı? (olay hedefi Instagram katmanı olsa bile çalışsın)
  function barHit(x, y) {
    if (!bar || !track || !bar.classList.contains('on')) return false;
    const r = track.getBoundingClientRect();
    if (r.width <= 0) return false;
    return x >= r.left - 6 && x <= r.right + 6 && y >= r.top - 14 && y <= r.bottom + 14;
  }

  function hitRect(el, x, y, pad = 3) {
    if (!el) return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && x >= r.left - pad && x <= r.right + pad && y >= r.top - pad && y <= r.bottom + pad;
  }

  // İmleç çubuğun veya hemen üstündeki düğme kümesinin üzerinde mi?
  function overBar(x, y) {
    if (barHit(x, y)) return true;
    if (!bar || !bar.classList.contains('on')) return false;
    return hitRect(toolsEl, x, y, 8) || hitRect(curEl, x, y, 4) || hitRect(durEl, x, y, 4);
  }

  // CSS :hover üstteki Instagram katmanına takıldığı için hover'ı elle yönetiyoruz
  function updateHover(x, y) {
    const h = overBar(x, y);
    if (h === hoverOn) return;
    hoverOn = h;
    bar.classList.toggle('hover', h);
  }

  // ---------- fare ile basılı tut ----------
  window.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || !e.isPrimary) return;
    lastPointerTs = performance.now();
    uiActive = false;
    const toolsOn = hoverOn || (bar && bar.classList.contains('drag'));
    if (toolsOn) {
      const sb = speedBtns.find((b) => hitRect(b, e.clientX, e.clientY, 3));
      if (sb) {
        armUiGuard();
        uiActive = true;
        e.preventDefault();
        e.stopPropagation();
        const s = Number(sb.dataset.speed);
        setSpeed(s);
        showToast('Hız: ' + s + '×');
        return;
      }
    }
    if (barHit(e.clientX, e.clientY)) {
      armUiGuard();
      uiActive = true;
      e.preventDefault();
      e.stopPropagation();
      startDrag(e);
      return;
    }
    if (hold.active) return;
    if (isEditable(e.target)) return;
    const v = videoAtPoint(e.clientX, e.clientY);
    if (!v || !allowHoldAt(e.clientX, e.clientY, v)) return;
    pStart = { x: e.clientX, y: e.clientY, id: e.pointerId };
    pVideo = v;
    clearTimeout(pTimer);
    pTimer = setTimeout(() => {
      if (!pStart) return;
      startHold('pointer', pVideo);
    }, HOLD_MS);
  }, true);

  // pointerdown engellenirse (Instagram katmanı) yedek yol: mousedown
  window.addEventListener('mousedown', (e) => {
    if (e.button !== 0) return;
    if (performance.now() - lastPointerTs < 500) return;
    if (!barHit(e.clientX, e.clientY)) return;
    armUiGuard();
    uiActive = true;
    e.preventDefault();
    e.stopPropagation();
    startDrag(e);
  }, true);

  window.addEventListener('pointermove', (e) => {
    lastX = e.clientX;
    lastY = e.clientY;
    hasPointer = true;
    updateHover(lastX, lastY);
    if (barDragging) {
      e.preventDefault();
      e.stopPropagation();
      paintDrag(e);
      return;
    }
    if (!pStart || e.pointerId !== pStart.id || hold.active) return;
    if (Math.hypot(e.clientX - pStart.x, e.clientY - pStart.y) > MOVE_PX) {
      clearTimeout(pTimer);
      pStart = null;
    }
  }, true);

  function finishPointer(e) {
    const wasUi = uiActive || barDragging;
    if (uiActive) { uiActive = false; armUiGuard(); }
    if (barDragging) endDrag();
    if (pStart && e.pointerId === pStart.id) {
      clearTimeout(pTimer);
      pStart = null;
    }
    if (hold.active && hold.kind === 'pointer') {
      endHold();
      suppressClickUntil = performance.now() + CLICK_BLOCK_MS;
    }
    if (wasUi) {
      armUiGuard();
      e.preventDefault();
      e.stopPropagation();
    }
    updateHover(e.clientX, e.clientY);
  }
  window.addEventListener('pointerup', finishPointer, true);
  window.addEventListener('pointercancel', finishPointer, true);

  // Basılı tutma / çubuk / düğme tıklamalarında Instagram'a giden tıklamayı engelle
  window.addEventListener('click', (e) => {
    if (isEditable(e.target)) return;
    if (performance.now() < suppressClickUntil || performance.now() < uiGuardUntil) {
      e.stopImmediatePropagation();
      e.preventDefault();
    }
  }, true);
  for (const type of ['mousedown', 'mouseup', 'dblclick', 'auxclick']) {
    window.addEventListener(type, (e) => {
      if (isEditable(e.target)) return;
      if (performance.now() < uiGuardUntil) {
        e.stopImmediatePropagation();
        e.preventDefault();
      }
    }, true);
  }

  // Video öğesini sürükleyip bırakmayı engelle (basılı tutarken hayalet görüntü çıkmasın)
  window.addEventListener('dragstart', (e) => {
    if (e.target instanceof HTMLVideoElement) e.preventDefault();
  }, true);

  // ---------- klavye ----------
  // Space: basılı tut = 2×, kısa dokunuş = oynat/duraklat
  function spaceTarget() {
    const v = getActiveVideo();
    if (!v) return null;
    if (!v.paused || isReelsPath() || isStories()) return v;
    return null;
  }

  window.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (isEditable(e.target)) return;

    if (e.code === 'Space') {
      const v = spaceTarget();
      if (!v) return; // ilgili video yoksa sayfanın kendi davranışı (kaydırma) bozulmasın
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e.repeat || spDown) return;
      spDown = true;
      spVideo = v;
      clearTimeout(spTimer);
      spTimer = setTimeout(() => { if (spDown) startHold('space', spVideo); }, HOLD_MS);
      return;
    }

    if (e.code === 'ArrowLeft' || e.code === 'ArrowRight') {
      const v = getActiveVideo();
      if (!v) return;
      // Stories: en baştaysak geri sarma yerine önceki hikâyeye geç
      if (isStories() && e.code === 'ArrowLeft' && v.currentTime < 0.5) {
        if (clickStoryNav('prev')) {
          e.preventDefault();
          e.stopImmediatePropagation();
        }
        return;
      }
      e.preventDefault();
      e.stopImmediatePropagation();
      const step = e.shiftKey ? 10 : 5;
      const dir = e.code === 'ArrowRight' ? 1 : -1;
      seek(v, v.currentTime + dir * step, (dir > 0 ? '+' : '−') + step + ' sn');
      return;
    }

    if (e.code === 'Home') {
      const v = getActiveVideo();
      if (!v) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      seek(v, 0, 'Başa döndü');
      return;
    }

    if (e.key === '[' || e.key === ']') {
      e.preventDefault();
      e.stopImmediatePropagation();
      cycleSpeed(e.key === ']' ? 1 : -1);
      return;
    }
  }, true);

  window.addEventListener('keyup', (e) => {
    if (!spDown || e.code !== 'Space') return;
    e.preventDefault();
    e.stopImmediatePropagation();
    spDown = false;
    clearTimeout(spTimer);
    if (hold.active && hold.kind === 'space') { endHold(); return; }
    // kısa dokunuş: oynat / duraklat
    const v = spVideo && spVideo.isConnected ? spVideo : getActiveVideo();
    spVideo = null;
    if (!v) return;
    if (v.paused) v.play().catch(() => {}); else v.pause();
  }, true);

  // Sekme değişince takılı kalma
  window.addEventListener('blur', () => {
    clearTimeout(spTimer);
    clearTimeout(pTimer);
    spDown = false;
    pStart = null;
    endDrag();
    endHold();
  });

  // ---------- başlat ----------
  mount();
  applySpeedLabel();
  startUpdater();
})();
