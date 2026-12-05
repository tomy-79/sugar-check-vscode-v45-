// =========================================================================
// 2. STATE APLIKASI, PENYIMPANAN LOCALSTORAGE & AUDIO ALERT (WEB AUDIO API)
// =========================================================================
function getDateKey(dateObj = new Date()) {
  const y = dateObj.getFullYear();
  const m = String(dateObj.getMonth() + 1).padStart(2, '0');
  const d = String(dateObj.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getOffsetDateKey(daysOffset) {
  const dt = new Date();
  dt.setDate(dt.getDate() + daysOffset);
  return getDateKey(dt);
}

function formatDateIndonesian(dateKey) {
  const today = getDateKey();
  const yesterday = getOffsetDateKey(-1);
  const shortDate = (() => {
    try {
      const [y, m, d] = dateKey.split('-').map(Number);
      return new Date(y, m - 1, d).toLocaleDateString('id-ID', { day: 'numeric', month: 'short' });
    } catch (e) { return dateKey; }
  })();
  if (dateKey === today) return `Hari Ini • ${shortDate}`;
  if (dateKey === yesterday) return `Kemarin • ${shortDate}`;
  try {
    const [y, m, d] = dateKey.split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    return dt.toLocaleDateString('id-ID', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
  } catch (err) {
    return dateKey;
  }
}

function createInitialDailyHistory() {
  const today = getDateKey();
  const yesterday = getOffsetDateKey(-1);
  const twoDaysAgo = getOffsetDateKey(-2);
  return {
    [today]: [
      buildLogEntryFromProduct(getProductById('ultra-milk-full-cream'), '08:15', 101)
    ],
    [yesterday]: [
      buildLogEntryFromProduct(getProductById('teh-pucuk-melati'), '12:30', 102),
      buildLogEntryFromProduct(getProductById('hydro-coco-250'), '16:10', 103)
    ],
    [twoDaysAgo]: [
      buildLogEntryFromProduct(getProductById('nescafe-ice-black-zero'), '09:00', 104),
      buildLogEntryFromProduct(getProductById('vsoy-unsweetened'), '14:20', 105)
    ]
  };
}

function buildLogEntryFromProduct(p, timeStr, customLogId) {
  if (!p) return null;
  return {
    logId: customLogId || Date.now() + Math.floor(Math.random() * 1000),
    productId: p.id || null,
    name: p.name,
    brand: p.brand || 'Produk Kemasan',
    category: p.category || 'Minuman Kemasan',
    size: p.size || '1 Kemasan',
    sugarPerPack: Number(p.sugarPerPack) || 0,
    naturalSugar: Number(p.naturalSugar) || 0,
    addedSugar: Number(p.addedSugar) || 0,
    servingsPerPack: Number(p.servingsPerPack) || 1,
    sugarPerServing: Number(p.sugarPerServing) || Number(p.sugarPerPack) || 0,
    calories: Number(p.calories) || 0,
    fat: Number(p.fat) || 0,
    satFat: Number(p.satFat) || 0,
    carbs: Number(p.carbs) || 0,
    protein: Number(p.protein) || 0,
    sodium: Number(p.sodium) || 0,
    colorBg: p.colorBg || '#F4F7F5',
    colorAccent: p.colorAccent || '#0B3B36',
    bottleType: p.bottleType || 'bottle',
    imageUrl: p.imageUrl || null,
    time: timeStr || getCurrentTimeStr()
  };
}

const appState = {
  isLoggedIn: false,
  authTab: 'login',
  pendingRedirect: null,
  pendingLogItem: null,
  pendingAuthPhoto: null,
  currentPage: 'login',
  soundEnabled: true,
  privateEditOpen: false,
  profilTab: 'catatan',
  user: {
    name: 'Marceline',
    handle: '@marceceel',
    email: 'marceline@kampus.ac.id',
    phone: '0812-3456-7890',
    birthday: '2008-05-14',
    photoUrl: null
  },
  searchQuery: '',
  selectedPackaging: 'Semua',
  selectedCategory: 'Semua',
  selectedSugarLevel: 'Semua',
  profileQuiz: { ageGroup: 'remaja', activity: 'cukup', goal: 'umum', dailyLimit: 50 },
  compareIds: [],
  compareEditorOpen: false,
  compareSearchQuery: '',
  customCompareItems: {},
  recentlyViewedIds: ['ultra-milk-full-cream', 'teh-pucuk-melati', 'ito-en-oiocha', 'nescafe-ice-black-zero'],
  selectedDateKey: getDateKey(),
  dailyHistory: {},
  chatMessages: [],
  lastScanRegistry: {},
  guluContextMemory: {
    recentItems: [],
    lastTopic: null
  },
  llmStatus: {
    checked: false,
    available: false,
    model: null,
    apiBase: 'http://localhost:8000'
  },
  // Scanner state
  scanMode: 'live',
  cameraRunning: false,
  cameraFacing: 'environment',
  html5QrInstance: null,
  lastBarcodeTime: 0,
  manualPhotoDataUrl: null,
  manualPhotoBarcode: null
};

let lenisInstance = null;
const prefersReducedMotion = Boolean(
  window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches
);

function escapeHtml(str) {
  return String(str === null || str === undefined ? '' : str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getCurrentTimeStr() {
  const now = new Date();
  return now.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
}

// Web Audio API Alarm: Volume 75%-85% (0.80) dengan DynamicsCompressor, Durasi Tepat 1,5 Detik
let sharedAudioCtx = null;
function getUnlockedAudioContext() {
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) return null;
  if (!sharedAudioCtx) sharedAudioCtx = new AudioCtx();
  if (sharedAudioCtx.state === 'suspended') {
    sharedAudioCtx.resume().catch(() => {});
  }
  return sharedAudioCtx;
}

function playSugarLimitAlarm() {
  if (!appState.soundEnabled) return;
  try {
    const ctx = getUnlockedAudioContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') ctx.resume();

    // Master gain di 0.80 (80%, dalam rentang 70%-85%) + compressor agar nyaring tanpa pecah
    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.setValueAtTime(-10, ctx.currentTime);
    compressor.knee.setValueAtTime(12, ctx.currentTime);
    compressor.ratio.setValueAtTime(6, ctx.currentTime);
    compressor.attack.setValueAtTime(0.003, ctx.currentTime);
    compressor.release.setValueAtTime(0.15, ctx.currentTime);

    const masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(0.80, ctx.currentTime);
    masterGain.connect(compressor);
    compressor.connect(ctx.destination);

    // Pola 4 nada peringatan tegas dengan total durasi tepat 1,50 detik (0.00s s/d 1.50s)
    const now = ctx.currentTime;
    const notes = [
      { freq: 659.25, harm: 1318.50, start: 0.00, dur: 0.28 },  // E5
      { freq: 880.00, harm: 1760.00, start: 0.32, dur: 0.28 },  // A5
      { freq: 783.99, harm: 1567.98, start: 0.64, dur: 0.28 },  // G5
      { freq: 1046.50, harm: 2093.00, start: 0.96, dur: 0.54 }  // C6 -> selesai tepat di 1.50s
    ];

    notes.forEach(n => {
      const oscMain = ctx.createOscillator();
      const oscHarm = ctx.createOscillator();
      const noteGain = ctx.createGain();

      oscMain.type = 'triangle';
      oscHarm.type = 'sine';
      oscMain.frequency.setValueAtTime(n.freq, now + n.start);
      oscHarm.frequency.setValueAtTime(n.harm, now + n.start);

      const harmGain = ctx.createGain();
      harmGain.gain.setValueAtTime(0.32, now + n.start);

      noteGain.gain.setValueAtTime(0.001, now + n.start);
      noteGain.gain.linearRampToValueAtTime(0.85, now + n.start + 0.025);
      noteGain.gain.setValueAtTime(0.78, now + n.start + Math.max(n.dur - 0.08, 0.04));
      noteGain.gain.exponentialRampToValueAtTime(0.001, now + n.start + n.dur);

      oscMain.connect(noteGain);
      oscHarm.connect(harmGain);
      harmGain.connect(noteGain);
      noteGain.connect(masterGain);

      oscMain.start(now + n.start);
      oscHarm.start(now + n.start);
      oscMain.stop(now + n.start + n.dur + 0.01);
      oscHarm.stop(now + n.start + n.dur + 0.01);
    });
  } catch (err) {
    // Abaikan jika browser membatasi audio
  }
}


let alarmLoopInterval = null;

function playHarmoniousAlarmPhrase() {
  if (!appState.soundEnabled) return;
  try {
    const ctx = getUnlockedAudioContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') ctx.resume();
    const now = ctx.currentTime;
    const notes = [
      { freq: 523.25, harm: 1046.50, start: 0.00, dur: 0.36 },
      { freq: 659.25, harm: 1318.50, start: 0.26, dur: 0.36 },
      { freq: 783.99, harm: 1567.98, start: 0.52, dur: 0.40 },
      { freq: 1046.50, harm: 2093.00, start: 0.80, dur: 0.65 }
    ];
    notes.forEach(n => {
      const osc = ctx.createOscillator();
      const oscH = ctx.createOscillator();
      const gain = ctx.createGain();
      const gainH = ctx.createGain();
      osc.type = 'sine';
      oscH.type = 'triangle';
      osc.frequency.setValueAtTime(n.freq, now + n.start);
      oscH.frequency.setValueAtTime(n.harm, now + n.start);
      gainH.gain.setValueAtTime(0.18, now + n.start);
      gain.gain.setValueAtTime(0.001, now + n.start);
      gain.gain.linearRampToValueAtTime(0.42, now + n.start + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.001, now + n.start + n.dur);
      osc.connect(gain);
      oscH.connect(gainH);
      gainH.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + n.start);
      oscH.start(now + n.start);
      osc.stop(now + n.start + n.dur + 0.02);
      oscH.stop(now + n.start + n.dur + 0.02);
    });
  } catch (err) {}
}

function startContinuousSugarAlarm() {
  stopContinuousSugarAlarm();
  if (!appState.soundEnabled) return;
  playHarmoniousAlarmPhrase();
  alarmLoopInterval = setInterval(() => {
    if (!appState.soundEnabled) {
      stopContinuousSugarAlarm();
      return;
    }
    playHarmoniousAlarmPhrase();
  }, 2200);
}

function stopContinuousSugarAlarm() {
  if (alarmLoopInterval) {
    clearInterval(alarmLoopInterval);
    alarmLoopInterval = null;
  }
}

function confirmDrankWaterAndStopAlarm() {
  stopContinuousSugarAlarm();
  closeWaterAlertModal();
  showToast('Alarm dihentikan. Terima kasih sudah minum air putih!', 'success');
}

window.addEventListener('beforeunload', stopContinuousSugarAlarm);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) stopContinuousSugarAlarm();
});

function updateSoundLimitDesc() {
  const soundDesc = document.getElementById('profil-sound-desc');
  if (soundDesc) {
    soundDesc.textContent = `Alarm 1,5 detik berbunyi saat total gula harian mencapai atau melewati ${getUserDailyLimit()}g.`;
  }
}

function toggleSoundAlert() {
  appState.soundEnabled = !appState.soundEnabled;
  if (!appState.soundEnabled) stopContinuousSugarAlarm();
  saveSession();
  updateSoundToggleUI();
  showToast(appState.soundEnabled ? 'Notifikasi suara batas gula aktif.' : 'Notifikasi suara dimatikan (mute).', 'info');
}

function updateSoundToggleUI() {
  const onIcon = document.getElementById('icon-sound-on');
  const offIcon = document.getElementById('icon-sound-off');
  const btn = document.getElementById('btn-sound-toggle');
  if (onIcon && offIcon && btn) {
    onIcon.classList.toggle('hidden', !appState.soundEnabled);
    offIcon.classList.toggle('hidden', appState.soundEnabled);
    btn.title = appState.soundEnabled ? 'Suara Peringatan Batas Gula Aktif' : 'Suara Peringatan Dimatikan';
  }
  const badge = document.getElementById('profil-sound-status-badge');
  const profilBtn = document.getElementById('btn-profil-sound-toggle');
  if (badge) {
    badge.textContent = appState.soundEnabled ? 'Aktif' : 'Dimatikan';
    badge.className = appState.soundEnabled
      ? 'px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold shrink-0'
      : 'px-2.5 py-1 rounded-full bg-slate-100 border border-slate-200 text-slate-600 text-xs font-bold shrink-0';
  }
  if (profilBtn) {
    profilBtn.textContent = appState.soundEnabled ? 'Matikan Suara Notifikasi' : 'Aktifkan Suara Notifikasi';
  }
}

function testOverLimitWarning() {
  startContinuousSugarAlarm();
  openWaterAlertModal(Math.max(getDayTotalSugar(getDateKey()), getUserDailyLimit()));
}

function saveSession() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({
      isLoggedIn: appState.isLoggedIn,
      user: appState.user,
      dailyHistory: appState.dailyHistory,
      soundEnabled: appState.soundEnabled,
      profileQuiz: appState.profileQuiz,
      guluContextMemory: appState.guluContextMemory
    }));
  } catch (err) {
    // Fallback jika kuota penuh (misal foto terlalu besar)
  }
}

function loadSession() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      appState.dailyHistory = createInitialDailyHistory();
      return;
    }
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed.isLoggedIn === 'boolean') {
      appState.isLoggedIn = parsed.isLoggedIn;
      if (parsed.user) appState.user = Object.assign({}, appState.user, parsed.user);
      if (typeof parsed.soundEnabled === 'boolean') appState.soundEnabled = parsed.soundEnabled;
      if (parsed.profileQuiz && typeof parsed.profileQuiz === 'object') appState.profileQuiz = Object.assign({}, appState.profileQuiz, parsed.profileQuiz);
      if (parsed.guluContextMemory && Array.isArray(parsed.guluContextMemory.recentItems)) {
        appState.guluContextMemory = {
          recentItems: parsed.guluContextMemory.recentItems.slice(0, 5),
          lastTopic: parsed.guluContextMemory.lastTopic || null
        };
      }
      if (parsed.dailyHistory && typeof parsed.dailyHistory === 'object') {
        appState.dailyHistory = parsed.dailyHistory;
      } else {
        appState.dailyHistory = createInitialDailyHistory();
      }
    } else {
      appState.dailyHistory = createInitialDailyHistory();
    }
  } catch (err) {
    appState.dailyHistory = createInitialDailyHistory();
  }
}

// =========================================================================
// 3. MOTION ENGINE (LENIS + GSAP + SCROLLTRIGGER YANG AMAN)
// =========================================================================
function initSmoothScrollAndGSAP() {
  try {
    if (typeof window.gsap !== 'undefined' && typeof window.ScrollTrigger !== 'undefined') {
      window.gsap.registerPlugin(window.ScrollTrigger);
    }
    if (typeof window.Lenis !== 'undefined' && !prefersReducedMotion) {
      lenisInstance = new window.Lenis({
        duration: 1.0,
        easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
        orientation: 'vertical',
        gestureOrientation: 'vertical',
        smoothWheel: true,
        wheelMultiplier: 0.95,
        touchMultiplier: 1.5
      });
      if (typeof window.gsap !== 'undefined' && typeof window.ScrollTrigger !== 'undefined') {
        lenisInstance.on('scroll', window.ScrollTrigger.update);
        window.gsap.ticker.add((time) => {
          if (lenisInstance) lenisInstance.raf(time * 1000);
        });
        window.gsap.ticker.lagSmoothing(0);
      } else {
        const raf = (time) => {
          if (lenisInstance) lenisInstance.raf(time);
          requestAnimationFrame(raf);
        };
        requestAnimationFrame(raf);
      }
    }
  } catch (err) {
    lenisInstance = null;
  }
}

function pauseSmoothScroll() {
  try {
    if (lenisInstance && typeof lenisInstance.stop === 'function') lenisInstance.stop();
  } catch (err) {}
}

function resumeSmoothScroll() {
  try {
    const modals = ['product-modal', 'auth-guard-modal', 'water-alert-modal'];
    const allHidden = modals.every(id => {
      const el = document.getElementById(id);
      return !el || el.classList.contains('hidden');
    });
    if (allHidden) {
      if (appState.currentPage === 'chat') {
        document.body.style.overflow = 'hidden';
        if (lenisInstance && typeof lenisInstance.stop === 'function') lenisInstance.stop();
      } else {
        document.body.style.overflow = '';
        if (lenisInstance && typeof lenisInstance.start === 'function') lenisInstance.start();
      }
    }
  } catch (err) {}
}

function prepareSplitWords(scope) {
  if (!scope) return;
  scope.querySelectorAll('.split-words').forEach(el => {
    if (el.dataset.splitDone === 'true') return;
    const rawText = el.textContent.trim().replace(/\s+/g, ' ');
    if (!rawText) return;
    el.innerHTML = rawText.split(' ')
      .map(w => `<span class="word-mask"><span class="split-word">${escapeHtml(w)}</span></span>`)
      .join(' ');
    el.dataset.splitDone = 'true';
  });
}

function animatePageEntrance(pageId) {
  try {
    const section = document.getElementById(`page-${pageId}`);
    if (!section) return;
    prepareSplitWords(section);
    if (typeof window.gsap === 'undefined' || prefersReducedMotion) return;

    if (typeof window.ScrollTrigger !== 'undefined') {
      window.ScrollTrigger.getAll().forEach(st => st.kill());
    }

    const targets = section.querySelectorAll(
      '.split-word, .anim-login-card, .anim-login-feature, .anim-hero-meta, .anim-hero-spotlight, .anim-home-ribbon, .anim-cat-card, .anim-showcase-card, .anim-lowsugar-card, .anim-product-card, .anim-scan-panel, .anim-chat-shell, .anim-profil-panel'
    );
    window.gsap.killTweensOf(targets);
    window.gsap.set(targets, { clearProps: 'all' });

    section.querySelectorAll('.split-words').forEach((heading, idx) => {
      const words = heading.querySelectorAll('.split-word');
      if (!words.length) return;
      const inViewNow = heading.tagName === 'H1' || idx === 0 || heading.getBoundingClientRect().top < window.innerHeight * 0.95;
      if (inViewNow || typeof window.ScrollTrigger === 'undefined') {
        window.gsap.from(words, { yPercent: 105, opacity: 0, stagger: 0.038, duration: 0.62, ease: 'power3.out', clearProps: 'all' });
      } else {
        window.gsap.from(words, {
          yPercent: 105, opacity: 0, stagger: 0.038, duration: 0.62, ease: 'power3.out', clearProps: 'all',
          scrollTrigger: { trigger: heading, start: 'top 94%', once: true }
        });
      }
    });

    if (pageId === 'home') {
      const heroMeta = section.querySelectorAll('.anim-hero-meta');
      const heroSpot = section.querySelector('.anim-hero-spotlight');
      const ribbon = section.querySelector('.anim-home-ribbon');
      if (heroMeta.length) window.gsap.from(heroMeta, { y: 14, opacity: 0, stagger: 0.07, duration: 0.52, delay: 0.08, ease: 'power3.out', clearProps: 'all' });
      if (heroSpot) window.gsap.from(heroSpot, { y: 18, opacity: 0, scale: 0.985, duration: 0.6, delay: 0.12, ease: 'power3.out', clearProps: 'all' });
      if (ribbon) window.gsap.from(ribbon, { y: 12, opacity: 0, duration: 0.45, delay: 0.16, ease: 'power3.out', clearProps: 'all' });
      [['.anim-cat-card', '.anim-cats-grid'], ['.anim-lowsugar-card', '.anim-lowsugar-grid']].forEach(([itemSel, grpSel]) => {
        const items = section.querySelectorAll(itemSel);
        const grp = section.querySelector(grpSel);
        if (!items.length || !grp) return;
        const inView = grp.getBoundingClientRect().top < window.innerHeight * 0.96;
        if (inView || typeof window.ScrollTrigger === 'undefined') {
          window.gsap.from(items, { y: 16, opacity: 0, stagger: 0.04, duration: 0.48, delay: 0.12, ease: 'power3.out', clearProps: 'all' });
        } else {
          window.gsap.from(items, {
            y: 16, opacity: 0, stagger: 0.04, duration: 0.48, ease: 'power3.out', clearProps: 'all',
            scrollTrigger: { trigger: grp, start: 'top 94%', once: true }
          });
        }
      });
      section.querySelectorAll('.anim-showcase-card').forEach(card => {
        const inView = card.getBoundingClientRect().top < window.innerHeight * 0.96;
        if (inView || typeof window.ScrollTrigger === 'undefined') {
          window.gsap.from(card, { y: 18, opacity: 0, duration: 0.52, ease: 'power3.out', clearProps: 'all' });
        } else {
          window.gsap.from(card, {
            y: 18, opacity: 0, duration: 0.52, ease: 'power3.out', clearProps: 'all',
            scrollTrigger: { trigger: card, start: 'top 94%', once: true }
          });
        }
      });
    } else if (pageId === 'produk') {
      animateProductCards();
    } else if (pageId === 'scan') {
      const panels = section.querySelectorAll('.anim-scan-panel');
      if (panels.length) window.gsap.from(panels, { y: 16, opacity: 0, stagger: 0.07, duration: 0.5, ease: 'power3.out', clearProps: 'all' });
    } else if (pageId === 'chat') {
      const shell = section.querySelector('.anim-chat-shell');
      if (shell) window.gsap.from(shell, { y: 14, opacity: 0, duration: 0.45, ease: 'power3.out', clearProps: 'all' });
    } else if (pageId === 'profil') {
      const panels = section.querySelectorAll('.anim-profil-panel');
      if (panels.length) window.gsap.from(panels, { y: 16, opacity: 0, stagger: 0.07, duration: 0.5, ease: 'power3.out', clearProps: 'all' });
      renderDailyTracker();
    }

    if (typeof window.ScrollTrigger !== 'undefined') {
      requestAnimationFrame(() => { try { window.ScrollTrigger.refresh(); } catch (err) {} });
    }
  } catch (err) {}
}

function animateProductCards() {
  try {
    const grid = document.getElementById('product-grid');
    if (!grid) return;
    const cards = grid.querySelectorAll('.anim-product-card');
    if (typeof window.gsap === 'undefined' || prefersReducedMotion) return;
    window.gsap.killTweensOf(cards);
    window.gsap.set(cards, { clearProps: 'all' });
    if (cards.length) {
      window.gsap.from(cards, { y: 18, opacity: 0, stagger: { amount: Math.min(cards.length * 0.025, 0.4) }, duration: 0.45, ease: 'power3.out', clearProps: 'all' });
    }
  } catch (err) {}
}

function animateModalOpen(cardEl) {
  if (!cardEl || typeof window.gsap === 'undefined' || prefersReducedMotion) return;
  try {
    window.gsap.fromTo(cardEl, { scale: 0.96, y: 14, opacity: 0 }, { scale: 1, y: 0, opacity: 1, duration: 0.28, ease: 'power3.out', clearProps: 'all' });
  } catch (err) {}
}

// =========================================================================
// 4. HELPER VISUAL, TRAFFIC LIGHT (HIJAU, KUNING, MERAH) & SVG
// =========================================================================
function getSugarStatus(grams) {
  const g = Number(grams) || 0;
  if (g <= 5) {
    return {
      label: 'Hijau — Rendah Gula',
      shortLabel: 'Rendah',
      colorName: 'Hijau',
      badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
      darkBadgeClass: 'bg-emerald-500/20 text-emerald-200 border-emerald-400/30',
      barClass: 'bg-[#059669]',
      textClass: 'text-[#059669]',
      dotClass: 'bg-[#059669]'
    };
  } else if (g <= 15) {
    return {
      label: 'Kuning — Gula Sedang',
      shortLabel: 'Sedang',
      colorName: 'Kuning',
      badgeClass: 'bg-yellow-50 text-yellow-800 border-yellow-300',
      darkBadgeClass: 'bg-yellow-400/20 text-yellow-200 border-yellow-300/35',
      barClass: 'bg-[#EAB308]',
      textClass: 'text-[#CA8A04]',
      dotClass: 'bg-[#EAB308]'
    };
  } else {
    return {
      label: 'Merah — Tinggi Gula',
      shortLabel: 'Tinggi',
      colorName: 'Merah',
      badgeClass: 'bg-rose-50 text-rose-800 border-rose-200',
      darkBadgeClass: 'bg-rose-500/20 text-rose-200 border-rose-400/30',
      barClass: 'bg-[#DC2626]',
      textClass: 'text-[#DC2626]',
      dotClass: 'bg-[#DC2626]'
    };
  }
}

function toTeaspoons(grams) {
  const val = (Number(grams) || 0) / GRAM_PER_TSP;
  return Number.isInteger(val) ? val.toString() : val.toFixed(1).replace('.', ',');
}


function getUserDailyLimit() {
  const lim = Number(appState.profileQuiz && appState.profileQuiz.dailyLimit);
  return (lim && lim >= 10 && lim <= 100) ? lim : DEFAULT_DAILY_LIMIT_GRAM;
}

function calculateAgeFromDOB(dobStr) {
  if (!dobStr) return 20;
  const parts = String(dobStr).split('-').map(Number);
  if (parts.length !== 3 || parts.some(isNaN)) return 20;
  const now = new Date();
  let age = now.getFullYear() - parts[0];
  const mDiff = (now.getMonth() + 1) - parts[1];
  if (mDiff < 0 || (mDiff === 0 && now.getDate() < parts[2])) age--;
  return Math.max(10, Math.min(age, 100));
}

function getHarmonizedAgeInfo(age) {
  if (age <= 20) return { group: 'remaja', label: 'Remaja (13–20 thn)' };
  if (age < 50) {
    return {
      group: 'dewasa',
      label: (age >= 30 && age <= 40) ? 'Dewasa Produktif (30–40 thn)' : 'Dewasa (21–49 thn)'
    };
  }
  return { group: 'lansia', label: 'Lansia (50+ thn)' };
}

function toggleExtraProductFilters() {
  const box = document.getElementById('extra-product-filters');
  const btn = document.getElementById('btn-toggle-extra-filters');
  if (!box) return;
  const isHidden = box.classList.toggle('hidden');
  if (btn) {
    btn.setAttribute('aria-expanded', String(!isHidden));
    btn.classList.toggle('bg-[#E6F4F1]', !isHidden);
    btn.classList.toggle('border-[#0B3B36]', !isHidden);
  }
}

function toggleMobileTargetQuiz(forceOpen = null) {
  const body = document.getElementById('kontrol-target-gula-body');
  const btn = document.getElementById('btn-toggle-target-mobile');
  if (!body) return;
  const shouldOpen = forceOpen !== null ? forceOpen : body.classList.contains('hidden');
  body.classList.toggle('hidden', !shouldOpen);
  if (btn) btn.textContent = shouldOpen ? 'Tutup' : 'Atur';
}

function scrollToTargetQuiz() {
  toggleMobileTargetQuiz(true);
  const el = document.getElementById('kontrol-target-gula-section');
  if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function updateHomeCategoryCounts() {
  const grid = document.querySelector('.anim-cats-grid');
  if (!grid || typeof PRODUCTS === 'undefined') return;
  const counts = {};
  PRODUCTS.forEach(p => {
    counts[p.category] = (counts[p.category] || 0) + 1;
  });
  grid.querySelectorAll('button').forEach(btn => {
    const oc = btn.getAttribute('onclick') || '';
    const m = oc.match(/goToCategory\('([^']+)'\)/);
    if (!m) return;
    const cat = m[1];
    const sub = btn.querySelectorAll('div')[1]?.querySelectorAll('div')[1];
    if (!sub) return;
    if (cat === 'Semua') {
      sub.textContent = `${PRODUCTS.length} Produk`;
    } else if (counts[cat] !== undefined) {
      sub.textContent = `${counts[cat]} Produk`;
    }
  });
}

function toggleFilterDrawer(type) {
  const drawer = document.getElementById(`filter-drawer-${type}`);
  const btn = document.getElementById(`btn-filter-${type}`);
  if (!drawer) return;
  const isHidden = drawer.classList.toggle('hidden');
  drawer.classList.toggle('flex', !isHidden);
  if (btn) {
    btn.setAttribute('aria-expanded', String(!isHidden));
    btn.classList.toggle('bg-[#E6F4F1]', !isHidden);
    btn.classList.toggle('border-[#0B3B36]', !isHidden);
  }
}

function toggleAgePickerPanel() {
  const picker = document.getElementById('age-options-picker');
  const btn = document.getElementById('btn-toggle-age-picker');
  if (!picker) return;
  const isHidden = picker.classList.toggle('hidden');
  picker.classList.toggle('flex', !isHidden);
  if (btn) btn.textContent = isHidden ? 'Ubah' : 'Selesai';
}

function computeRecommendedDailyLimit(ageGroup, activity, goal) {
  const grp = (ageGroup === 'remaja' || ageGroup === 'dewasa' || ageGroup === 'lansia') ? ageGroup : 'remaja';
  const act = (activity === 'santai' || activity === 'cukup' || activity === 'aktif') ? activity : 'cukup';
  const gl = (goal === 'umum' || goal === 'kurangi' || goal === 'ketat') ? goal : 'umum';

  let base = grp === 'lansia' ? 30 : (grp === 'remaja' ? 40 : 50);
  let ageShortLabel = grp === 'remaja' ? 'Remaja (13–20 thn)' : (grp === 'lansia' ? 'Lansia (50+ thn)' : 'Dewasa (21–49 / 30–40 thn)');
  let ageAnalysis = '';

  if (grp === 'remaja') {
    ageAnalysis = '<strong>Acuan Dasar Usia Remaja (13–20 thn):</strong> Idealnya konsumsi gula tambahan berada di kisaran <strong>25g–40g/hari (≈ 6–10 sdt)</strong>. Di masa pertumbuhan dan aktivitas belajar, tubuh memang butuh energi, namun asupan gula cair berlebih dari minuman kemasan mudah memicu <em>sugar crash</em> (cepat mengantuk) dan penumpukan lemak. <strong>Nilai dasar ditetapkan: 40g/hari.</strong>';
  } else if (grp === 'dewasa') {
    ageAnalysis = '<strong>Acuan Dasar Usia Dewasa (21–49 / 30–40 thn):</strong> Batas maksimal umum Kemenkes RI adalah <strong>50g/hari</strong>, namun idealnya dijaga di <strong>25g–40g/hari</strong> terutama pada rentang usia 30–40 tahun ketika metabolisme mulai melambat. <strong>Nilai dasar ditetapkan: 50g/hari.</strong>';
  } else {
    ageAnalysis = '<strong>Acuan Dasar Usia Lansia (50+ thn):</strong> Kemampuan tubuh mengolah gula darah dan pembakaran energi cenderung menurun seiring usia, sehingga anjuran gula harian lebih rendah di kisaran <strong>20g–30g/hari (≈ 5–7,5 sdt)</strong>. <strong>Nilai dasar ditetapkan: 30g/hari.</strong>';
  }

  const afterActBeforeCap = act === 'santai' ? (base - 5) : (act === 'aktif' ? (base + 5) : base);
  const afterAct = Math.max(20, Math.min(afterActBeforeCap, 50));
  const actualActDiff = afterAct - base;
  const actDeltaLabel = actualActDiff > 0 ? `+${actualActDiff}g` : `${actualActDiff}g`;
  const actLabel = act === 'santai' ? 'Banyak Duduk / Santai' : (act === 'aktif' ? 'Sangat Aktif / Olahraga' : 'Cukup Aktif');

  let actAnalysis = '';
  if (act === 'santai') {
    actAnalysis = `<strong>Penyesuaian Aktivitas (Banyak Duduk / Santai):</strong> Karena pembakaran energi harian lebih rendah dari dasar usia (${base}g), porsi gula disesuaikan menjadi <strong>${actDeltaLabel}</strong> (dari ${base}g ke <strong>${afterAct}g/hari</strong>) agar kelebihan gula tidak mudah menumpuk.`;
  } else if (act === 'aktif') {
    actAnalysis = `<strong>Penyesuaian Aktivitas (Sangat Aktif / Olahraga):</strong> Dengan pembakaran energi tinggi dari olahraga/aktivitas fisik, penyesuaian dari dasar usia (${base}g) adalah <strong>${actDeltaLabel}</strong> menjadi <strong>${afterAct}g/hari</strong> (tetap dibatasi aman maksimal 50g/hari).`;
  } else {
    actAnalysis = `<strong>Penyesuaian Aktivitas (Cukup Aktif):</strong> Mobilitas harian normal (kuliah/kerja/jalan kaki ringan) seimbang dengan kebutuhan dasar usiamu (${base}g). Penyesuaian: <strong>${actDeltaLabel} &rarr; tetap ${afterAct}g/hari</strong>.`;
  }

  let finalLimit = afterAct;
  let goalLabel = 'Jaga Batas Aman Umum';
  let goalAnalysis = '';

  if (gl === 'kurangi') {
    goalLabel = 'Kurangi Minuman Manis';
    finalLimit = Math.max(20, Math.min(afterAct, 35));
    goalAnalysis = `<strong>Penyesuaian Tujuan (Kurangi Minuman Manis):</strong> Melanjutkan hasil aktivitas (${afterAct}g/hari), tujuan ini membatasi target maksimal di <strong>35g/hari</strong> sehingga target aktifmu ditetapkan menjadi <strong>${finalLimit}g/hari</strong> untuk membiasakan lidah tidak terlalu bergantung pada rasa manis.`;
  } else if (gl === 'ketat') {
    goalLabel = 'Kontrol Ketat / Diet';
    finalLimit = Math.max(20, Math.min(afterAct, 25));
    goalAnalysis = `<strong>Penyesuaian Tujuan (Kontrol Ketat / Diet):</strong> Melanjutkan hasil aktivitas (${afterAct}g/hari), tujuan kontrol ketat mengarahkan asupan ke batas ideal ketat <strong>25g/hari</strong>, sehingga target aktifmu ditetapkan menjadi <strong>${finalLimit}g/hari</strong>.`;
  } else {
    goalLabel = 'Jaga Batas Aman Umum';
    goalAnalysis = `<strong>Penyesuaian Tujuan (Jaga Batas Aman Umum):</strong> Fokus menjaga asupan tetap di bawah batas aman tanpa pemotongan ekstra dari tahap aktivitas (${afterAct}g/hari). <strong>Batas akhir: ${finalLimit}g/hari.</strong>`;
  }

  const chainSummary = `<strong>Ringkasan Keterkaitan:</strong> ${ageShortLabel} (${base}g) &rarr; ${actLabel} (${actDeltaLabel}) &rarr; ${goalLabel} = <strong>Target Aktif: ${finalLimit}g / hari (&approx; ${toTeaspoons(finalLimit)} sdt)</strong>.`;
  const practicalTip = `Dengan target ${finalLimit}g/hari, batasi konsumsi minuman manis kemasan dan utamakan pilihan berlabel Hijau (&le; 5g) atau air putih agar jatah gulamu tetap aman.`;

  return {
    limit: finalLimit,
    base,
    ageShortLabel,
    actLabel,
    actDeltaLabel,
    goalLabel,
    ageAnalysis,
    actAnalysis,
    goalAnalysis,
    reason: `${chainSummary} ${practicalTip} <div class="pt-1.5 border-t border-[#0B3B36]/15 text-xs text-[#0F766E] flex flex-wrap items-center gap-x-3 gap-y-1"><span><strong>Acuan:</strong></span><a href="https://kemkes.go.id" target="_blank" rel="noopener noreferrer" class="underline font-bold hover:text-[#0B3B36]">Kemenkes RI (Batas Gula Harian)</a><span>&bull;</span><a href="https://www.who.int/publications/i/item/9789241549028" target="_blank" rel="noopener noreferrer" class="underline font-bold hover:text-[#0B3B36]">WHO Guideline: Sugars Intake</a></div>`
  };
}

function selectQuizOption(field, value) {
  if (!appState.profileQuiz || typeof appState.profileQuiz !== 'object') {
    appState.profileQuiz = { ageGroup: 'remaja', activity: 'cukup', goal: 'umum', dailyLimit: 40 };
  }
  appState.profileQuiz[field] = value;
  const rec = computeRecommendedDailyLimit(
    appState.profileQuiz.ageGroup,
    appState.profileQuiz.activity,
    appState.profileQuiz.goal
  );
  appState.profileQuiz.dailyLimit = rec.limit;
  if (typeof saveSession === 'function') saveSession();
  syncTargetQuizUI();
  if (typeof renderDailyTracker === 'function') renderDailyTracker();
  if (typeof renderProducts === 'function') renderProducts(false);
  if (typeof showToast === 'function') {
    showToast(`Target gula harian diperbarui menjadi ${rec.limit}g/hari.`, 'success');
  }
}

function syncTargetQuizUI() {
  const q = appState.profileQuiz || { ageGroup: 'remaja', activity: 'cukup', goal: 'umum', dailyLimit: 40 };
  const rec = computeRecommendedDailyLimit(q.ageGroup, q.activity, q.goal);
  const limit = getUserDailyLimit();

  const pill = document.getElementById('quiz-active-target-pill');
  const reasonEl = document.getElementById('quiz-result-reason');
  const ageBadge = document.getElementById('profil-age-badge');
  const subEl = document.getElementById('tracker-limit-subtitle');
  const navLim = document.getElementById('nav-daily-limit');
  const userAgePillLabel = document.getElementById('age-active-user-label');
  const userAgePillTag = document.getElementById('age-active-user-tag');
  const actPillLabel = document.getElementById('act-active-user-label');
  const goalPillLabel = document.getElementById('goal-active-user-label');
  if (actPillLabel) actPillLabel.textContent = rec.actLabel;
  if (goalPillLabel) goalPillLabel.textContent = rec.goalLabel;

  const ageBox = document.getElementById('quiz-age-analysis');
  const actBox = document.getElementById('quiz-act-analysis');
  const goalBox = document.getElementById('quiz-goal-analysis');

  if (pill) pill.textContent = `Target Aktif: ${limit}g / hari (≈ ${toTeaspoons(limit)} sdt)`;
  if (reasonEl) reasonEl.innerHTML = rec.reason;
  if (subEl) subEl.textContent = `Target harian pribadimu: ${limit}g (≈ ${toTeaspoons(limit)} sendok teh)`;
  if (navLim) navLim.textContent = `${limit}g`;

  const ageNum = calculateAgeFromDOB(appState.user.birthday);
  const info = getHarmonizedAgeInfo(ageNum);
  const isAutoDetected = q.ageGroup === info.group;

  if (userAgePillLabel) userAgePillLabel.textContent = rec.ageShortLabel;
  if (userAgePillTag) {
    userAgePillTag.textContent = isAutoDetected ? `• Terdeteksi Otomatis (${ageNum} thn)` : '• Dipilih Manual';
  }
  if (ageBadge) {
    ageBadge.textContent = isAutoDetected ? `${info.label} • ${ageNum} thn` : rec.ageShortLabel;
  }

  if (ageBox) ageBox.innerHTML = rec.ageAnalysis;
  if (actBox) actBox.innerHTML = rec.actAnalysis;
  if (goalBox) goalBox.innerHTML = rec.goalAnalysis;

  const styleBtn = (sel, activeVal) => {
    document.querySelectorAll(sel).forEach(btn => {
      const active = btn.dataset.val === activeVal;
      btn.className = btn.className
        .replace(/bg-\[#0B3B36\]|text-white|border-\[#0B3B36\]|bg-white|bg-\[#F8FAF9\]|text-slate-700|border-slate-200|shadow-sm/g, '')
        .trim();
      if (active) {
        btn.classList.add('bg-[#0B3B36]', 'text-white', 'border-[#0B3B36]', 'shadow-sm');
      } else {
        btn.classList.add('bg-white', 'text-slate-700', 'border-slate-200');
      }
    });
  };
  styleBtn('.quiz-age-btn', q.ageGroup);
  styleBtn('.quiz-act-btn', q.activity);
  styleBtn('.quiz-goal-btn', q.goal);
}

function getGuluAvatarSVG(sizeClass = 'w-full h-full') {
  return `<img src="data:image/png;base64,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" alt="Gulu AI" class="w-full h-full object-cover rounded-xl" />`;
}

function getSweetenerBadgeHtml(p) {
  if (!p) return '';
  if (p.sugarPerPack === 0 && p.sweetenerType === 'pemanis_non_kalori') {
    return '<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-50 text-amber-800 border border-amber-200">0g • Pemanis Buatan</span>';
  }
  if (p.sugarPerPack === 0 && p.sweetenerType === 'tanpa_pemanis') {
    return '<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-800 border border-emerald-200">0g • Tawar Alami</span>';
  }
  if (p.packagingType === 'sachet') {
    return '<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-slate-100 text-slate-700 border border-slate-200">Saset Seduh</span>';
  }
  return '';
}

function renderProductVisual(product, sizeClass = 'w-20 h-20') {
  const svg = getBeverageSVG(product, sizeClass);
  if (product && product.imageUrl && product.imageUrl.trim() !== '') {
    return `<div class="relative inline-flex items-center justify-center"><img src="${escapeHtml(product.imageUrl)}" alt="${escapeHtml(product.name)}" class="${sizeClass} object-contain rounded-xl" onerror="this.style.display='none'; this.nextElementSibling.style.display='block';" /><div style="display:none">${svg}</div></div>`;
  }
  return svg;
}

function toDailyPercent(grams) {
  return Math.round(((Number(grams) || 0) / getUserDailyLimit()) * 100);
}

function getProductById(id) {
  return PRODUCTS.find(p => p.id === id);
}

function getBeverageSVG(product, sizeClass = 'w-16 h-16') {
  const c = product.colorAccent || '#0B3B36';
  const brandStr = product.brand || product.name || 'SC';
  const abbr = brandStr.split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase();
  if (product.bottleType === 'sachet' || product.packagingType === 'sachet') {
    return `
      <svg class="${sizeClass}" viewBox="0 0 64 64" fill="none" aria-hidden="true">
        <path d="M12 10L16 6L20 10L24 6L28 10L32 6L36 10L40 6L44 10L48 6L52 10V54L48 58L44 54L40 58L36 54L32 58L28 54L24 58L20 54L16 58L12 54V10Z" fill="white" stroke="${c}" stroke-width="2.2" stroke-linejoin="round"/>
        <rect x="16" y="16" width="32" height="32" rx="4" fill="${c}" fill-opacity="0.14"/>
        <circle cx="32" cy="32" r="9.5" fill="${c}"/>
        <text x="32" y="35.5" text-anchor="middle" fill="white" font-size="8.5" font-weight="800" font-family="Plus Jakarta Sans, sans-serif">${escapeHtml(abbr)}</text>
      </svg>`;
  }
  if (product.bottleType === 'kardus') {
    return `
      <svg class="${sizeClass}" viewBox="0 0 64 64" fill="none" aria-hidden="true">
        <path d="M12 20L24 12H52L40 20H12Z" fill="${c}" fill-opacity="0.22" stroke="${c}" stroke-width="2" stroke-linejoin="round"/>
        <path d="M12 20H40V56H12V20Z" fill="white" stroke="${c}" stroke-width="2.2" stroke-linejoin="round"/>
        <path d="M40 20L52 12V48L40 56V20Z" fill="${c}" fill-opacity="0.12" stroke="${c}" stroke-width="2" stroke-linejoin="round"/>
        <circle cx="26" cy="38" r="8.5" fill="${c}"/>
        <text x="26" y="41.5" text-anchor="middle" fill="white" font-size="8" font-weight="800" font-family="Plus Jakarta Sans, sans-serif">${escapeHtml(abbr)}</text>
      </svg>`;
  }
  if (product.bottleType === 'glass') {
    return `
      <svg class="${sizeClass}" viewBox="0 0 64 64" fill="none" aria-hidden="true">
        <rect x="27" y="5" width="10" height="5" rx="1.5" fill="${c}"/>
        <path d="M28 10L25 22L21 29V54C21 56.8 23.2 59 26 59H38C40.8 59 43 56.8 43 54V29L39 22L36 10H28Z" fill="#ECFEFF" stroke="${c}" stroke-width="2.2"/>
        <circle cx="32" cy="40" r="8.5" fill="${c}"/>
        <text x="32" y="43.5" text-anchor="middle" fill="white" font-size="8.5" font-weight="800" font-family="Plus Jakarta Sans, sans-serif">${escapeHtml(abbr)}</text>
      </svg>`;
  }

  if (product.bottleType === 'carton') {
    return `
      <svg class="${sizeClass}" viewBox="0 0 64 64" fill="none" aria-hidden="true">
        <path d="M18 17L32 7L46 17V54C46 56.2 44.2 58 42 58H22C19.8 58 18 56.2 18 54V17Z" fill="white" stroke="${c}" stroke-width="2.2"/>
        <path d="M18 17H46" stroke="${c}" stroke-width="2.2"/>
        <path d="M32 7V17" stroke="${c}" stroke-width="1.6" stroke-opacity="0.4"/>
        <rect x="21" y="23" width="22" height="24" rx="4" fill="${c}" fill-opacity="0.14"/>
        <circle cx="32" cy="35" r="8" fill="${c}"/>
        <text x="32" y="38.5" text-anchor="middle" fill="white" font-size="8.5" font-weight="800" font-family="Plus Jakarta Sans, sans-serif">${escapeHtml(abbr)}</text>
      </svg>`;
  }
  if (product.bottleType === 'can') {
    return `
      <svg class="${sizeClass}" viewBox="0 0 64 64" fill="none" aria-hidden="true">
        <rect x="18" y="12" width="28" height="44" rx="6" fill="white" stroke="${c}" stroke-width="2.2"/>
        <path d="M22 12V8.5C22 7.7 22.7 7 23.5 7H40.5C41.3 7 42 7.7 42 8.5V12" stroke="${c}" stroke-width="2.2"/>
        <rect x="20" y="20" width="24" height="28" rx="3" fill="${c}" fill-opacity="0.15"/>
        <circle cx="32" cy="34" r="9" fill="${c}"/>
        <text x="32" y="37.5" text-anchor="middle" fill="white" font-size="8.5" font-weight="800" font-family="Plus Jakarta Sans, sans-serif">${escapeHtml(abbr)}</text>
      </svg>`;
  }
  if (product.bottleType === 'pouch') {
    return `
      <svg class="${sizeClass}" viewBox="0 0 64 64" fill="none" aria-hidden="true">
        <rect x="27" y="6" width="10" height="6" rx="2" fill="${c}"/>
        <path d="M24 12H40L47 22L45 53C44.8 55.8 42.5 58 39.7 58H24.3C21.5 58 19.2 55.8 19 53L17 22L24 12Z" fill="white" stroke="${c}" stroke-width="2.2"/>
        <path d="M20 27H44L43 47H21L20 27Z" fill="${c}" fill-opacity="0.15"/>
        <circle cx="32" cy="37" r="8" fill="${c}"/>
        <text x="32" y="40.5" text-anchor="middle" fill="white" font-size="8.5" font-weight="800" font-family="Plus Jakarta Sans, sans-serif">${escapeHtml(abbr)}</text>
      </svg>`;
  }
  return `
    <svg class="${sizeClass}" viewBox="0 0 64 64" fill="none" aria-hidden="true">
      <rect x="26" y="6" width="12" height="6" rx="2" fill="${c}"/>
      <path d="M26 12L20 21V52C20 55.3 22.7 58 26 58H38C41.3 58 44 55.3 44 52V21L38 12H26Z" fill="white" stroke="${c}" stroke-width="2.2"/>
      <rect x="21.5" y="27" width="21" height="19" rx="3" fill="${c}" fill-opacity="0.15"/>
      <circle cx="32" cy="36.5" r="8" fill="${c}"/>
      <text x="32" y="40" text-anchor="middle" fill="white" font-size="8.5" font-weight="800" font-family="Plus Jakarta Sans, sans-serif">${escapeHtml(abbr)}</text>
    </svg>`;
}

function showToast(message, type = 'success') {
  const container = document.getElementById('toast-container');
  if (!container) return;
  const toast = document.createElement('div');
  const bg = type === 'error' ? 'bg-rose-700' : type === 'info' ? 'bg-slate-900' : 'bg-[#0B3B36]';
  const iconSvg = type === 'error'
    ? `<svg class="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="8" x2="12" y2="12"></line><line x1="12" y1="16" x2="12.01" y2="16"></line></svg>`
    : type === 'info'
      ? `<svg class="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="16" x2="12" y2="12"></line><line x1="12" y1="8" x2="12.01" y2="8"></line></svg>`
      : `<svg class="w-4 h-4 shrink-0 text-emerald-300" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg>`;

  toast.className = `${bg} text-white text-xs sm:text-sm font-semibold px-4 py-3 rounded-2xl shadow-lg flex items-center gap-2.5 pointer-events-auto transition-all duration-300 transform translate-y-2 opacity-0`;
  toast.innerHTML = `${iconSvg}<span>${escapeHtml(message)}</span>`;
  container.appendChild(toast);
  requestAnimationFrame(() => toast.classList.remove('translate-y-2', 'opacity-0'));
  setTimeout(() => {
    toast.classList.add('opacity-0', 'translate-y-2');
    setTimeout(() => toast.remove(), 300);
  }, 3000);
}

// =========================================================================
// 5. ALUR LOGIN, PRIVASI DATA, FOTO PROFIL & NAVIGASI SPA
// =========================================================================
const PROTECTED_PAGES = ['scan', 'chat', 'profil'];

function maskEmail(email) {
  if (!email || !email.includes('@')) return '••••@••••';
  const [userPart, domain] = email.split('@');
  const visible = userPart.slice(0, Math.min(2, userPart.length));
  return `${visible}***@${domain}`;
}

function maskPhone(phone) {
  if (!phone || phone === '-') return 'Belum diisi';
  const digits = phone.replace(/\s+/g, '');
  if (digits.length <= 6) return '••••••';
  return `${digits.slice(0, 4)}-****-${digits.slice(-4)}`;
}

function getSignupBirthdayFromInputs() {
  const dayVal = parseInt(document.getElementById('auth-birth-day')?.value || '', 10);
  const monthVal = parseInt(document.getElementById('auth-birth-month')?.value || '', 10);
  const yearVal = parseInt(document.getElementById('auth-birth-year')?.value || '', 10);
  if (!dayVal || !monthVal || !yearVal || yearVal < 1920 || yearVal > 2024) return '';
  const dd = String(Math.min(Math.max(dayVal, 1), 31)).padStart(2, '0');
  const mm = String(Math.min(Math.max(monthVal, 1), 12)).padStart(2, '0');
  return `${yearVal}-${mm}-${dd}`;
}

function previewSignupAge() {
  const el = document.getElementById('signup-age-preview');
  if (!el) return;
  const dob = getSignupBirthdayFromInputs();
  if (!dob) { el.textContent = ''; return; }
  const age = calculateAgeFromDOB(dob);
  const info = getHarmonizedAgeInfo(age);
  const rec = computeRecommendedDailyLimit(info.group, appState.profileQuiz.activity, appState.profileQuiz.goal);
  el.textContent = `Terdeteksi otomatis: Umur ${age} tahun (${info.label}) — Target gula ${rec.limit}g/hari`;
}

function switchAuthTab(mode) {
  appState.authTab = mode;
  const tabLogin = document.getElementById('tab-login');
  const tabSignup = document.getElementById('tab-signup');
  const title = document.getElementById('auth-form-title');
  const subtitle = document.getElementById('auth-form-subtitle');
  const submitBtn = document.getElementById('auth-submit-btn');
  const photoRow = document.getElementById('auth-photo-row');
  const fullnameWrap = document.getElementById('auth-fullname-wrap');
  const fullnameInput = document.getElementById('auth-fullname');
  const emailWrap = document.getElementById('auth-email-wrap');
  const emailInput = document.getElementById('auth-email');
  const extraRow = document.getElementById('auth-extra-fields-row');
  if (!tabLogin || !tabSignup) return;

  if (mode === 'login') {
    tabLogin.className = 'flex-1 py-2.5 rounded-xl text-sm font-bold bg-white text-[#0B3B36] shadow-sm transition-all';
    tabSignup.className = 'flex-1 py-2.5 rounded-xl text-sm font-semibold text-slate-500 hover:text-slate-800 transition-all';
    if (title) title.textContent = 'Selamat Datang Kembali';
    if (subtitle) subtitle.textContent = 'Masukkan Username dan Password atau Sign In dengan Akun Google.';
    if (submitBtn) submitBtn.textContent = 'Masuk Sekarang';
    if (photoRow) { photoRow.classList.add('hidden'); photoRow.classList.remove('flex'); }
    if (fullnameWrap) fullnameWrap.classList.add('hidden');
    if (fullnameInput) fullnameInput.required = false;
    if (emailWrap) emailWrap.classList.add('hidden');
    if (emailInput) emailInput.required = false;
    if (extraRow) extraRow.classList.add('hidden');
  } else {
    tabSignup.className = 'flex-1 py-2.5 rounded-xl text-sm font-bold bg-white text-[#0B3B36] shadow-sm transition-all';
    tabLogin.className = 'flex-1 py-2.5 rounded-xl text-sm font-semibold text-slate-500 hover:text-slate-800 transition-all';
    if (title) title.textContent = 'Buat Akun Sugar Check!';
    if (subtitle) subtitle.textContent = 'Lengkapi Nama, Username, Email, Password, serta Tanggal, Bulan, dan Tahun Lahir.';
    if (submitBtn) submitBtn.textContent = 'Daftar & Mulai Sekarang';
    if (photoRow) { photoRow.classList.remove('hidden'); photoRow.classList.add('flex'); }
    if (fullnameWrap) fullnameWrap.classList.remove('hidden');
    if (fullnameInput) fullnameInput.required = true;
    if (emailWrap) emailWrap.classList.remove('hidden');
    if (emailInput) emailInput.required = true;
    if (extraRow) extraRow.classList.remove('hidden');
  }
}

function handleAuthPhotoSelect(event) {
  const file = event.target.files && event.target.files[0];
  if (!file) return;
  readImageAsResizedDataUrl(file, 240, (dataUrl) => {
    appState.pendingAuthPhoto = dataUrl;
    const prev = document.getElementById('auth-photo-preview');
    if (prev) prev.innerHTML = `<img src="${dataUrl}" alt="Preview Foto" class="w-full h-full object-cover" />`;
  });
}

function readImageAsResizedDataUrl(file, maxDim, callback) {
  const reader = new FileReader();
  reader.onload = (e) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      let w = img.width;
      let h = img.height;
      if (w > maxDim || h > maxDim) {
        if (w > h) { h = Math.round((h * maxDim) / w); w = maxDim; }
        else { w = Math.round((w * maxDim) / h); h = maxDim; }
      }
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0, w, h);
      callback(canvas.toDataURL('image/jpeg', 0.82));
    };
    img.onerror = () => callback(e.target.result);
    img.src = e.target.result;
  };
  reader.readAsDataURL(file);
}

function handleProfilePhotoUpload(event) {
  const file = event.target.files && event.target.files[0];
  if (!file) return;
  readImageAsResizedDataUrl(file, 260, (dataUrl) => {
    appState.user.photoUrl = dataUrl;
    saveSession();
    syncUserProfileUI();
    showToast('Foto profil berhasil diperbarui.');
  });
  event.target.value = '';
}

function removeProfilePhoto() {
  appState.user.photoUrl = null;
  saveSession();
  syncUserProfileUI();
  showToast('Foto profil dikembalikan ke avatar inisial.', 'info');
}

function completeLogin(userObj) {
  appState.isLoggedIn = true;
  appState.user = userObj;
  appState.privateEditOpen = false;
  saveSession();
  syncUserProfileUI();
  syncTargetQuizUI();
  updateAuthUI();
  initChat();
  closeAuthGuardModal();

  if (appState.pendingLogItem) {
    const pending = appState.pendingLogItem;
    appState.pendingLogItem = null;
    addItemToDailyLog(pending);
  }

  const targetPage = appState.pendingRedirect || 'home';
  appState.pendingRedirect = null;
  navigateTo(targetPage);
  showToast(`Selamat datang di Sugar Check!, ${userObj.name}.`);
}

function handleAuthSubmit(event) {
  if (event && typeof event.preventDefault === 'function') event.preventDefault();
  const rawUser = (document.getElementById('auth-username')?.value || '').trim();
  const password = (document.getElementById('auth-password')?.value || '').trim();
  const cleanSlug = rawUser.toLowerCase().replace(/^@+/, '').replace(/[^a-z0-9._]/g, '').slice(0, 16) || 'user';

  if (appState.authTab === 'login') {
    if (!rawUser || !password) {
      showToast('Masukkan Username dan Password terlebih dahulu.', 'error');
      return;
    }
    const existingDob = appState.user?.birthday || '2006-08-15';
    const age = calculateAgeFromDOB(existingDob);
    const info = getHarmonizedAgeInfo(age);
    appState.profileQuiz.ageGroup = info.group;
    appState.profileQuiz.dailyLimit = computeRecommendedDailyLimit(info.group, appState.profileQuiz.activity, appState.profileQuiz.goal).limit;
    completeLogin({
      name: (appState.user?.handle === '@' + cleanSlug && appState.user?.name) ? appState.user.name : cleanSlug,
      handle: '@' + cleanSlug,
      email: appState.user?.email || `${cleanSlug}@sugarcheck.id`,
      phone: appState.user?.phone || '-',
      birthday: existingDob,
      photoUrl: appState.user?.photoUrl || null
    });
    return;
  }

  const fullname = (document.getElementById('auth-fullname')?.value || '').trim();
  const email = (document.getElementById('auth-email')?.value || '').trim();
  const birthday = getSignupBirthdayFromInputs();
  if (!fullname || !rawUser || !email || !password) {
    showToast('Mohon lengkapi Nama Lengkap, Username, Email, dan Password.', 'error');
    return;
  }
  if (!birthday) {
    showToast('Mohon isi Tanggal, Bulan, dan Tahun Lahir untuk deteksi usia otomatis.', 'error');
    return;
  }
  const age = calculateAgeFromDOB(birthday);
  const info = getHarmonizedAgeInfo(age);
  appState.profileQuiz.ageGroup = info.group;
  appState.profileQuiz.dailyLimit = computeRecommendedDailyLimit(info.group, appState.profileQuiz.activity, appState.profileQuiz.goal).limit;
  completeLogin({
    name: fullname,
    handle: '@' + cleanSlug,
    email,
    phone: '-',
    birthday,
    photoUrl: appState.pendingAuthPhoto || null
  });
  appState.pendingAuthPhoto = null;
}

function loginWithGoogleAccount() {
  const dob = '2006-08-15';
  const age = calculateAgeFromDOB(dob);
  const info = getHarmonizedAgeInfo(age);
  appState.profileQuiz.ageGroup = info.group;
  appState.profileQuiz.dailyLimit = computeRecommendedDailyLimit(info.group, appState.profileQuiz.activity, appState.profileQuiz.goal).limit;
  completeLogin({
    name: 'Tomy (Google)',
    handle: '@tomy.google',
    email: 'tomy.datascience@gmail.com',
    phone: '-',
    birthday: dob,
    photoUrl: null
  });
  showToast('Sign In dengan Akun Google berhasil.');
}

function loginWithDemoAccount() {
  completeLogin({
    name: 'Marceline',
    handle: '@marceceel',
    email: 'marceline@kampus.ac.id',
    phone: '0812-3456-7890',
    birthday: '2008-05-14',
    photoUrl: appState.user.photoUrl || null
  });
}

function continueAsGuest() {
  appState.isLoggedIn = false;
  appState.pendingRedirect = null;
  appState.pendingLogItem = null;
  saveSession();
  updateAuthUI();
  navigateTo('home');
  showToast('Masuk sebagai Tamu. Login kapan saja untuk akses Scan Live & Gulu AI.', 'info');
}

function handleLogout() {
  stopLiveCamera();
  appState.isLoggedIn = false;
  appState.pendingRedirect = null;
  appState.pendingLogItem = null;
  saveSession();
  updateAuthUI();
  navigateTo('login');
  showToast('Kamu telah keluar dari akun.', 'info');
}

function updateAuthUI() {
  const guestNav = document.getElementById('nav-guest-actions');
  const authNav = document.getElementById('nav-auth-actions');
  const mobileProfil = document.getElementById('mobile-nav-profil');
  const mobileLogin = document.getElementById('mobile-nav-login');
  const mobileLogout = document.getElementById('mobile-nav-logout');

  if (appState.isLoggedIn) {
    guestNav?.classList.add('hidden');
    if (authNav) { authNav.classList.remove('hidden'); authNav.classList.add('flex'); }
    mobileProfil?.classList.remove('hidden');
    mobileLogout?.classList.remove('hidden');
    mobileLogin?.classList.add('hidden');
  } else {
    guestNav?.classList.remove('hidden');
    if (authNav) { authNav.classList.add('hidden'); authNav.classList.remove('flex'); }
    mobileProfil?.classList.add('hidden');
    mobileLogout?.classList.add('hidden');
    mobileLogin?.classList.remove('hidden');
  }
}

function togglePrivateEditMode(isOpen) {
  appState.privateEditOpen = Boolean(isOpen);
  const maskedView = document.getElementById('profile-masked-view');
  const editForm = document.getElementById('profile-private-form');
  if (!maskedView || !editForm) return;
  maskedView.classList.toggle('hidden', appState.privateEditOpen);
  editForm.classList.toggle('hidden', !appState.privateEditOpen);
}

function handleProfileSave(event) {
  event.preventDefault();
  const newName = (document.getElementById('input-name')?.value || '').trim();
  const rawUser = (document.getElementById('input-username')?.value || '').trim();
  const newEmail = (document.getElementById('input-email')?.value || '').trim();
  const newPhone = (document.getElementById('input-phone')?.value || '').trim();
  const newBirthday = document.getElementById('input-birthday')?.value || '';
  if (!newName) return;

  const cleanSlug = (rawUser || newName).toLowerCase().replace(/^@+/, '').replace(/[^a-z0-9._]/g, '').slice(0, 16);
  appState.user = {
    ...appState.user,
    name: newName,
    handle: '@' + (cleanSlug || 'user'),
    email: newEmail,
    phone: newPhone || '-',
    birthday: newBirthday
  };

  if (newBirthday) {
    const a = calculateAgeFromDOB(newBirthday);
    const info = getHarmonizedAgeInfo(a);
    appState.profileQuiz.ageGroup = info.group;
    appState.profileQuiz.dailyLimit = computeRecommendedDailyLimit(info.group, appState.profileQuiz.activity, appState.profileQuiz.goal).limit;
  }
  saveSession();
  syncUserProfileUI();
  syncTargetQuizUI();
  renderDailyTracker();
  togglePrivateEditMode(false);
  showToast('Profil diperbarui dan data pribadi kembali dikunci.');
}

function renderAvatarEl(el, name, photoUrl) {
  if (!el) return;
  const initial = (name && name.charAt(0).toUpperCase()) || 'U';
  if (photoUrl) {
    el.innerHTML = `<img src="${photoUrl}" alt="${escapeHtml(name)}" class="w-full h-full object-cover" />`;
  } else {
    el.textContent = initial;
  }
}

function syncUserProfileUI() {
  const u = appState.user;
  renderAvatarEl(document.getElementById('nav-avatar'), u.name, u.photoUrl);
  renderAvatarEl(document.getElementById('profile-avatar-lg'), u.name, u.photoUrl);

  const btnRemove = document.getElementById('btn-remove-photo');
  if (btnRemove) btnRemove.classList.toggle('hidden', !u.photoUrl);

  const setTxt = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };
  const setVal = (id, val) => { const el = document.getElementById(id); if (el) el.value = val; };

  // Home & Navbar: HANYA Nama dan Username (Privasi terjaga!)
  setTxt('nav-user-name', u.name);
  setTxt('nav-user-handle', u.handle);

  // Profil header & tampilan rahasia (masked)
  setTxt('profile-display-name', u.name);
  setTxt('profile-display-handle', u.handle);
  setTxt('masked-name', u.name);
  setTxt('masked-username', u.handle);
  setTxt('masked-email', maskEmail(u.email));
  setTxt('masked-phone', maskPhone(u.phone));
  setTxt('masked-birthday', u.birthday ? '•• / •• / ••••' : 'Belum diisi');

  // Nilai form edit
  setVal('input-name', u.name);
  setVal('input-username', u.handle.replace(/^@/, ''));
  setVal('input-email', u.email);
  setVal('input-phone', u.phone === '-' ? '' : (u.phone || ''));
  setVal('input-birthday', u.birthday || '');
}

function openAuthGuardModal(customMessage) {
  const msgEl = document.getElementById('auth-guard-message');
  if (msgEl) msgEl.textContent = customMessage || 'Login dulu agar catatan gula harianmu dapat tersimpan.';
  const modal = document.getElementById('auth-guard-modal');
  if (modal) {
    modal.classList.remove('hidden');
    document.body.style.overflow = 'hidden';
    pauseSmoothScroll();
    animateModalOpen(document.getElementById('auth-guard-card'));
  }
}

function closeAuthGuardModal() {
  document.getElementById('auth-guard-modal')?.classList.add('hidden');
  resumeSmoothScroll();
}

function closeAuthGuardOnBackdrop(event) {
  if (event.target && event.target.id === 'auth-guard-modal') closeAuthGuardModal();
}

function goToLoginFromGuard() {
  closeAuthGuardModal();
  navigateTo('login');
}

function openWaterAlertModal(totalGram) {
  const desc = document.getElementById('water-alert-desc');
  const badge = document.getElementById('water-alert-limit-badge');
  const heading = document.getElementById('water-alert-heading');
  const lim = getUserDailyLimit();
  if (badge) badge.textContent = `Peringatan Batas Harian ${lim}g`;
  if (heading) heading.textContent = `Batas Gula Harian ${lim}g Terpenuhi!`;
  if (desc) {
    const lim = getUserDailyLimit();
    const excess = totalGram - lim;
    const statusPhrase = excess > 0
      ? `melebihi batas harian ${lim}g sebesar <strong>+${excess}g</strong>`
      : `telah <strong>memenuhi batas maksimal harian ${lim}g</strong>`;
    desc.innerHTML = `Total konsumsi gula hari ini mencapai <strong class="text-[#DC2626]">${totalGram}g (≈ ${toTeaspoons(totalGram)} sdt)</strong> — ${statusPhrase}. Sebaiknya hentikan dulu minuman manis kemasan dan <strong>segera minum air putih</strong> untuk menjaga hidrasi tubuh.`;
  }
  const modal = document.getElementById('water-alert-modal');
  if (modal) {
    modal.classList.remove('hidden');
    document.body.style.overflow = 'hidden';
    pauseSmoothScroll();
    animateModalOpen(document.getElementById('water-alert-card'));
  }
}

function closeWaterAlertModal() {
  document.getElementById('water-alert-modal')?.classList.add('hidden');
  resumeSmoothScroll();
}

function closeWaterAlertOnBackdrop(event) {
  if (event.target && event.target.id === 'water-alert-modal') closeWaterAlertModal();
}

function updateBottomDockVisibility(pageId) {
  const dock = document.getElementById('produk-bottom-dock');
  if (dock) dock.classList.toggle('hidden', pageId !== 'produk');
}

function openProfilPage(tabName = 'catatan') {
  appState.profilTab = tabName;
  navigateTo('profil');
  switchProfilTab(tabName);
}

function switchProfilTab(tabName) {
  appState.profilTab = tabName;
  const tabCatatan = document.getElementById('profil-tab-catatan');
  const tabAkun = document.getElementById('profil-tab-akun');
  const panelCatatan = document.getElementById('profil-panel-catatan');
  const panelAkun = document.getElementById('profil-panel-akun');
  if (!tabCatatan || !tabAkun || !panelCatatan || !panelAkun) return;

  if (tabName === 'catatan') {
    tabCatatan.className = 'flex-1 px-4 py-2.5 rounded-xl text-sm font-bold bg-white text-[#0B3B36] shadow-sm transition-all';
    tabAkun.className = 'flex-1 px-4 py-2.5 rounded-xl text-sm font-semibold text-slate-600 hover:text-slate-900 transition-all';
    panelCatatan.classList.remove('hidden');
    panelAkun.classList.add('hidden');
  } else {
    tabAkun.className = 'flex-1 px-4 py-2.5 rounded-xl text-sm font-bold bg-white text-[#0B3B36] shadow-sm transition-all';
    tabCatatan.className = 'flex-1 px-4 py-2.5 rounded-xl text-sm font-semibold text-slate-600 hover:text-slate-900 transition-all';
    panelAkun.classList.remove('hidden');
    panelCatatan.classList.add('hidden');
  }
}

function toggleScanDemoPanel() {
  const acc = document.getElementById('scan-demo-accordion');
  const chev = document.getElementById('scan-demo-chevron');
  const btn = document.getElementById('btn-toggle-scan-demo');
  if (!acc) return;
  const isNowHidden = acc.classList.toggle('hidden');
  if (chev) chev.style.transform = isNowHidden ? 'rotate(0deg)' : 'rotate(180deg)';
  if (btn) btn.setAttribute('aria-expanded', String(!isNowHidden));
}

function toggleLogItemDetail(logId) {
  const detailEl = document.getElementById(`log-detail-${logId}`);
  const chevEl = document.getElementById(`log-chevron-${logId}`);
  if (!detailEl) return;
  const isNowHidden = detailEl.classList.toggle('hidden');
  if (chevEl) chevEl.style.transform = isNowHidden ? 'rotate(0deg)' : 'rotate(180deg)';
}

function navigateTo(pageId) {
  if (!appState.isLoggedIn && PROTECTED_PAGES.includes(pageId)) {
    appState.pendingRedirect = pageId;
    let msg = 'Login dulu agar catatan gula harianmu dapat tersimpan.';
    if (pageId === 'scan') msg = 'Login terlebih dahulu untuk menggunakan pemindai kamera Scan Here.';
    else if (pageId === 'chat') msg = 'Login terlebih dahulu agar Gulu AI dapat membantu analisis kadar gula minumanmu.';
    openAuthGuardModal(msg);
    return;
  }

  // Wajib matikan kamera live saat meninggalkan halaman Scan
  if (appState.currentPage === 'scan' && pageId !== 'scan') {
    stopLiveCamera();
  }

  appState.currentPage = pageId;
  document.querySelectorAll('.page-section').forEach(sec => sec.classList.add('hidden'));
  document.getElementById(`page-${pageId}`)?.classList.remove('hidden');

  document.querySelectorAll('.nav-btn').forEach(btn => {
    const active = btn.dataset.nav === pageId;
    btn.className = active
      ? 'nav-btn btn-tactile px-4 py-2 rounded-xl text-sm font-bold bg-[#E6F4F1] text-[#0B3B36] flex items-center gap-2'
      : 'nav-btn btn-tactile px-4 py-2 rounded-xl text-sm font-semibold text-slate-600 hover:bg-slate-100 hover:text-slate-900 flex items-center gap-2';
  });

  document.querySelectorAll('.nav-btn-mobile').forEach(btn => {
    const active = btn.dataset.nav === pageId;
    btn.className = active
      ? 'nav-btn-mobile w-full text-left px-4 py-2.5 rounded-xl text-sm font-bold bg-[#E6F4F1] text-[#0B3B36]'
      : 'nav-btn-mobile w-full text-left px-4 py-2.5 rounded-xl text-sm font-semibold text-slate-600 hover:bg-slate-50';
  });

  const appMain = document.getElementById('app-main');
  if (pageId === 'chat') {
    if (appMain) appMain.className = 'flex-1 w-full p-0 m-0 max-w-none overflow-hidden';
    document.body.classList.add('chat-mode-lock');
    document.body.style.overflow = 'hidden';
    pauseSmoothScroll();
    window.scrollTo(0, 0);
  } else {
    const bottomPad = pageId === 'produk' ? 'pb-28 md:pb-12' : 'pb-12';
    if (appMain) appMain.className = `flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 pt-6 sm:pt-8 ${bottomPad}`;
    document.body.classList.remove('chat-mode-lock');
    document.body.style.overflow = '';
    resumeSmoothScroll();
    try {
      if (lenisInstance && typeof lenisInstance.scrollTo === 'function') lenisInstance.scrollTo(0, { immediate: true });
      else window.scrollTo({ top: 0, behavior: 'auto' });
    } catch (err) { window.scrollTo(0, 0); }
  }

  updateBottomDockVisibility(pageId);
  animatePageEntrance(pageId);

  if (pageId === 'chat') {
    requestAnimationFrame(() => scrollChatSmart(false));
  }
}

function toggleMobileMenu(forceState) {
  const menu = document.getElementById('mobile-menu');
  if (!menu) return;
  if (typeof forceState === 'boolean') menu.classList.toggle('hidden', !forceState);
  else menu.classList.toggle('hidden');
}

function goToCategory(category) {
  appState.selectedCategory = category;
  appState.selectedSugarLevel = 'Semua';
  appState.searchQuery = '';
  const searchEl = document.getElementById('search-input');
  if (searchEl) searchEl.value = '';
  renderCategoryFilters();
  renderSugarLevelFilters();
  renderProducts(false);
  navigateTo('produk');
}

// =========================================================================
// 6. HALAMAN PRODUK: 49 PRODUK, 7 KATEGORI & PERBANDINGAN DETAIL MAKS 6
// =========================================================================
const HOME_LOW_SUGAR_IDS = [
  'ito-en-oiocha',
  'almond-unsweetened-137',
  'vsoy-unsweetened',
  'air-kelapa-murni-200'
];

function renderHomeLowSugarShelf() {
  updateHomeCategoryCounts();
  const container = document.getElementById('home-low-sugar-shelf');
  if (!container) return;

  const items = HOME_LOW_SUGAR_IDS.map(getProductById).filter(Boolean);
  container.innerHTML = items.map(p => {
    const isCompared = appState.compareIds.includes(p.id);
    const tspText = p.sugarPerPack === 0 ? '0 sdt' : `≈ ${toTeaspoons(p.sugarPerPack)} sdt`;
    return `
      <div class="anim-lowsugar-card card-interactive group bg-white rounded-2xl sm:rounded-3xl border ${isCompared ? 'border-[#0B3B36] ring-2 ring-[#0B3B36]/15' : 'border-slate-200/90 hover:border-[#0B3B36]/40'} shadow-sm flex flex-col justify-between overflow-hidden">
        <div class="p-3 pb-2 sm:p-5 sm:pb-3 flex flex-col items-center justify-center" style="background: linear-gradient(180deg, ${p.colorBg} 0%, #FFFFFF 100%)">
          <div class="w-full flex items-center justify-end mb-1">
            <span class="inline-flex items-center gap-1 px-2 py-0.5 sm:px-2.5 sm:py-1 rounded-full text-[11px] sm:text-xs font-bold bg-emerald-50 text-emerald-800 border border-emerald-200">
              <span class="w-1.5 h-1.5 sm:w-2 sm:h-2 rounded-full bg-[#059669]"></span>
              <span>${p.sugarPerPack}g Gula</span>
            </span>
          </div>
          <div class="my-0.5 sm:my-1 bottle-float cursor-pointer" onclick="openProductDetail('${p.id}')">
            ${renderProductVisual(p, 'w-14 h-14 sm:w-20 sm:h-20')}
          </div>
        </div>

        <div class="px-3 pb-3 sm:px-5 sm:pb-5 space-y-2.5 sm:space-y-4 flex-1 flex flex-col justify-between min-w-0">
          <div class="space-y-1 sm:space-y-1.5 min-w-0">
            <div class="text-[11px] sm:text-sm font-semibold text-[#0F766E] truncate">${escapeHtml(p.brand)} &bull; ${escapeHtml(p.size)}</div>
            <h3 class="font-display font-bold text-slate-900 text-sm sm:text-base leading-snug line-clamp-1">${escapeHtml(p.name)}</h3>
            <div class="flex items-center justify-between text-[11px] sm:text-xs text-slate-600 pt-0.5 sm:pt-1">
              <span class="font-bold text-[#059669]">${tspText}</span>
              <span>${p.calories} kkal</span>
            </div>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-1.5 sm:gap-2">
            <button type="button" onclick="openProductDetail('${p.id}')" class="btn-tactile w-full min-w-0 min-h-[36px] sm:min-h-[40px] px-2.5 sm:px-3 py-1.5 sm:py-2 rounded-xl bg-[#0B3B36] hover:bg-[#115E59] text-white text-xs sm:text-sm font-bold text-center">
              Detail
            </button>
            <button type="button" onclick="compareFromHome('${p.id}')" class="btn-tactile w-full min-w-0 min-h-[36px] sm:min-h-[40px] px-2.5 sm:px-3 py-1.5 sm:py-2 rounded-xl text-xs sm:text-sm font-bold text-center border ${
              isCompared
                ? 'bg-[#E6F4F1] text-[#0B3B36] border-[#0B3B36]'
                : 'bg-white text-slate-700 border-slate-200 hover:border-[#0B3B36] hover:text-[#0B3B36]'
            }">
              ${isCompared ? 'Dipilih ✓' : 'Bandingkan'}
            </button>
          </div>
        </div>
      </div>
    `;
  }).join('');
}

function compareFromHome(productId) {
  if (!appState.compareIds.includes(productId)) {
    if (appState.compareIds.length >= MAX_COMPARE_ITEMS) {
      showToast(`Maksimal ${MAX_COMPARE_ITEMS} produk untuk dibandingkan sekaligus.`, 'info');
    } else {
      appState.compareIds.push(productId);
    }
  }
  renderProducts(false);
  renderComparePanel();
  renderHomeLowSugarShelf();
  navigateTo('produk');
  requestAnimationFrame(() => {
    const panel = document.getElementById('compare-panel');
    if (panel && !panel.classList.contains('hidden')) {
      panel.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  });
}


function renderPackagingFilters() {
  const container = document.getElementById('packaging-filters');
  if (!container || typeof PACKAGING_TYPES === 'undefined') return;
  container.innerHTML = PACKAGING_TYPES.map(pk => {
    const isActive = appState.selectedPackaging === pk.id;
    return `
      <button type="button" onclick="selectPackaging('${pk.id}')"
        class="btn-tactile whitespace-nowrap shrink-0 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold border ${
          isActive
            ? 'bg-[#0B3B36] text-white border-[#0B3B36] shadow-sm'
            : 'bg-[#F8FAF9] text-slate-600 border-slate-200 hover:border-[#0B3B36] hover:text-[#0B3B36]'
        }">
        ${escapeHtml(pk.label)}
      </button>
    `;
  }).join('');
}

function selectPackaging(pkgId) {
  appState.selectedPackaging = pkgId;
  renderPackagingFilters();
  renderProducts(true);
}

function renderValidCatalogSources() {
  const host = document.getElementById('valid-sources-list');
  if (!host || typeof VALID_CATALOG_SOURCES === 'undefined') return;
  host.innerHTML = VALID_CATALOG_SOURCES.map(src => `
    <div class="p-4 rounded-2xl bg-[#F8FAF9] border border-slate-200/80 flex flex-col justify-between gap-2.5">
      <div class="space-y-1">
        <div class="text-xs font-bold uppercase tracking-wider text-[#0F766E]">${escapeHtml(src.category)}</div>
        <div class="text-sm font-bold text-slate-900">${escapeHtml(src.name)}</div>
        <p class="text-xs text-slate-600 leading-relaxed">${escapeHtml(src.description)}</p>
      </div>
      <a href="${escapeHtml(src.url)}" target="_blank" rel="noopener noreferrer" class="text-xs font-bold text-[#0B3B36] hover:underline inline-flex items-center gap-1">
        <span>Kunjungi Sumber Resmi</span><span>&rarr;</span>
      </a>
    </div>
  `).join('');
}

function renderCategoryFilters() {
  const container = document.getElementById('category-filters');
  if (!container) return;
  container.innerHTML = CATEGORIES.map(cat => {
    const isActive = appState.selectedCategory === cat;
    const safeCat = cat.replace(/'/g, "\\'");
    return `
      <button type="button" onclick="selectCategory('${safeCat}')"
        class="btn-tactile whitespace-nowrap shrink-0 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold border ${
          isActive
            ? 'bg-[#0B3B36] text-white border-[#0B3B36] shadow-sm'
            : 'bg-[#F8FAF9] text-slate-600 border-slate-200 hover:border-[#0B3B36] hover:text-[#0B3B36]'
        }">
        ${escapeHtml(cat)}
      </button>
    `;
  }).join('');
}

function renderSugarLevelFilters() {
  const container = document.getElementById('sugar-level-filters');
  if (!container) return;
  container.innerHTML = SUGAR_LEVELS.map(lvl => {
    const isActive = appState.selectedSugarLevel === lvl.id;
    return `
      <button type="button" onclick="selectSugarLevel('${lvl.id}')"
        class="btn-tactile whitespace-nowrap shrink-0 px-3.5 py-2 rounded-xl text-xs font-semibold border inline-flex items-center gap-1.5 ${
          isActive
            ? 'bg-[#E6F4F1] text-[#0B3B36] border-[#0B3B36]'
            : 'bg-white text-slate-600 border-slate-200 hover:border-[#0B3B36]'
        }">
        ${lvl.dotColor ? `<span class="w-2 h-2 rounded-full ${lvl.dotColor}"></span>` : ''}
        <span>${escapeHtml(lvl.label)}</span>
      </button>
    `;
  }).join('');
}

function selectCategory(cat) {
  appState.selectedCategory = cat;
  renderCategoryFilters();
  renderProducts(true);
}

function selectSugarLevel(levelId) {
  appState.selectedSugarLevel = levelId;
  renderSugarLevelFilters();
  renderProducts(true);
}

function handleSearch(val) {
  appState.searchQuery = String(val || '').trim().toLowerCase();
  renderProducts(true);
}

function resetFilters() {
  appState.selectedPackaging = 'Semua';
  appState.selectedCategory = 'Semua';
  renderPackagingFilters();
  appState.selectedSugarLevel = 'Semua';
  appState.searchQuery = '';
  const searchEl = document.getElementById('search-input');
  if (searchEl) searchEl.value = '';
  renderCategoryFilters();
  renderSugarLevelFilters();
  renderProducts(true);
}

function renderProducts(shouldAnimate = false) {
  const grid = document.getElementById('product-grid');
  const empty = document.getElementById('product-empty');
  const countLabel = document.getElementById('product-count-label');
  if (!grid || !empty) return;

  const filtered = PRODUCTS.filter(p => {
    const matchPkg = appState.selectedPackaging === 'Semua' || p.packagingType === appState.selectedPackaging;
    const matchCat = appState.selectedCategory === 'Semua' || p.category === appState.selectedCategory;
    const statusShort = getSugarStatus(p.sugarPerPack).shortLabel;
    const matchLevel = appState.selectedSugarLevel === 'Semua' || statusShort === appState.selectedSugarLevel;
    const matchSearch = !appState.searchQuery ||
      p.name.toLowerCase().includes(appState.searchQuery) ||
      p.brand.toLowerCase().includes(appState.searchQuery) ||
      p.category.toLowerCase().includes(appState.searchQuery);
    const matchKw = p.searchKeywords && p.searchKeywords.toLowerCase().includes(appState.searchQuery);
    return matchPkg && matchCat && matchLevel && (matchSearch || matchKw);
  });

  if (countLabel) countLabel.textContent = `Menampilkan ${filtered.length} dari ${PRODUCTS.length} produk`;

  if (filtered.length === 0) {
    grid.innerHTML = '';
    empty.classList.remove('hidden');
    return;
  }

  empty.classList.add('hidden');
  grid.innerHTML = filtered.map(p => {
    const status = getSugarStatus(p.sugarPerPack);
    const pct = toDailyPercent(p.sugarPerPack);
    const barWidth = Math.min(pct, 100);
    const isCompared = appState.compareIds.includes(p.id);

    return `
      <div class="anim-product-card card-interactive group bg-white rounded-2xl sm:rounded-3xl border ${isCompared ? 'border-[#0B3B36] ring-2 ring-[#0B3B36]/15' : 'border-slate-200/90 hover:border-[#0B3B36]/40'} shadow-sm flex flex-col justify-between overflow-hidden">
        <div class="relative px-3 pt-3 pb-2 sm:px-5 sm:pt-4 sm:pb-3 flex flex-col items-center justify-center" style="background: linear-gradient(180deg, ${p.colorBg} 0%, #FFFFFF 100%)">
          <div class="w-full flex items-center justify-end mb-0.5 sm:mb-1">
            <span class="inline-flex items-center gap-1 px-2 py-0.5 sm:px-2.5 sm:py-1 rounded-full text-[11px] sm:text-xs font-bold border ${status.badgeClass}">
              <span class="w-1.5 h-1.5 sm:w-2 sm:h-2 rounded-full ${status.dotClass}"></span>
              <span>${status.shortLabel}</span>
            </span>
          </div>
          <div class="my-0.5 sm:my-1 bottle-float cursor-pointer" onclick="openProductDetail('${p.id}')">
            ${renderProductVisual(p, 'w-14 h-14 sm:w-20 sm:h-20')}
          </div>
        </div>

        <div class="px-3 pb-3 sm:px-5 sm:pb-5 space-y-2.5 sm:space-y-4 flex-1 flex flex-col justify-between">
          <div class="space-y-2 sm:space-y-3">
            <div>
              <div class="text-[11px] sm:text-xs font-semibold text-[#0F766E] truncate">${escapeHtml(p.brand)} &bull; ${escapeHtml(p.size)}</div>
              <h3 class="font-display font-bold text-slate-900 text-xs sm:text-base leading-snug mt-0.5 line-clamp-1">${escapeHtml(p.name)}</h3>
              <div class="hidden sm:flex mt-1 flex-wrap gap-1">${getSweetenerBadgeHtml(p)}</div>
            </div>

            <div class="space-y-1 sm:space-y-1.5">
              <div class="flex items-baseline justify-between gap-1">
                <div class="flex items-baseline gap-1">
                  <span class="font-display text-lg sm:text-2xl font-extrabold ${status.textClass}">${p.sugarPerPack}g</span>
                  <span class="text-[11px] sm:text-sm font-semibold text-slate-500">≈ ${toTeaspoons(p.sugarPerPack)} sdt</span>
                </div>
                <span class="hidden sm:inline text-xs font-bold ${status.textClass}">${pct}% / ${getUserDailyLimit()}g</span>
              </div>
              <div class="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                <div class="h-full ${status.barClass} rounded-full" style="width: ${barWidth}%"></div>
              </div>
            </div>
          </div>

          <div class="grid grid-cols-2 gap-1.5 sm:gap-2.5 pt-0.5">
            <button type="button" onclick="openProductDetail('${p.id}')" class="btn-tactile min-h-[34px] sm:min-h-[42px] px-2 sm:px-3 py-1.5 sm:py-2 rounded-xl bg-[#0B3B36] hover:bg-[#115E59] text-white text-[11px] sm:text-sm font-bold">
              Detail
            </button>
            <button type="button" onclick="toggleCompare('${p.id}')" class="btn-tactile min-h-[34px] sm:min-h-[42px] px-2 sm:px-3 py-1.5 sm:py-2 rounded-xl text-[11px] sm:text-sm font-bold border ${
              isCompared
                ? 'bg-[#E6F4F1] text-[#0B3B36] border-[#0B3B36]'
                : 'bg-white text-slate-700 border-slate-200 hover:border-[#0B3B36] hover:text-[#0B3B36]'
            }">
              ${isCompared ? '✓ Dipilih' : 'Banding'}
            </button>
          </div>
        </div>
      </div>
    `;
  }).join('');

  if (shouldAnimate && appState.currentPage === 'produk') animateProductCards();
}

// Bandingkan Maksimal 6 Produk Secara Detail (Mendukung Edit Langsung & Catatan Gula Hari Ini)
function getCustomCompareStore() {
  if (!appState.customCompareItems || typeof appState.customCompareItems !== 'object') {
    appState.customCompareItems = {};
  }
  return appState.customCompareItems;
}

function resolveCompareItem(itemId) {
  if (!itemId) return null;
  const store = getCustomCompareStore();
  if (store[itemId]) return store[itemId];
  return getProductById(itemId);
}

function normalizeProductForCompare(rawObj, forcedId = null) {
  if (!rawObj) return null;
  const id = forcedId || rawObj.id || `cmp-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
  const sugar = roundOneDec(Number(rawObj.sugarPerPack) || 0);
  const serv = Math.max(1, Number(rawObj.servingsPerPack) || 1);
  return {
    id,
    name: rawObj.name || 'Minuman Kemasan',
    brand: rawObj.brand || 'Produk Kemasan',
    category: rawObj.category || 'Minuman Kemasan',
    size: rawObj.size || '1 Kemasan',
    sugarPerPack: sugar,
    servingsPerPack: serv,
    sugarPerServing: roundOneDec(Number(rawObj.sugarPerServing) || (sugar / serv)),
    naturalSugar: roundOneDec(Number(rawObj.naturalSugar) || 0),
    addedSugar: roundOneDec(Number(rawObj.addedSugar) || 0),
    calories: roundOneDec(Number(rawObj.calories) || 0),
    fat: roundOneDec(Number(rawObj.fat) || 0),
    satFat: roundOneDec(Number(rawObj.satFat) || 0),
    carbs: roundOneDec(Number(rawObj.carbs) || 0),
    protein: roundOneDec(Number(rawObj.protein) || 0),
    sodium: Math.round(Number(rawObj.sodium) || 0),
    colorBg: rawObj.colorBg || '#F4F7F5',
    colorAccent: rawObj.colorAccent || '#0B3B36',
    bottleType: rawObj.bottleType || 'bottle',
    imageUrl: rawObj.imageUrl || ''
  };
}

function toggleCompareEditor(forceState = null) {
  appState.compareEditorOpen = typeof forceState === 'boolean' ? forceState : !appState.compareEditorOpen;
  const btn = document.getElementById('btn-toggle-compare-editor');
  if (btn) {
    btn.setAttribute('aria-expanded', String(appState.compareEditorOpen));
    btn.classList.toggle('bg-[#0B3B36]', appState.compareEditorOpen);
    btn.classList.toggle('text-white', appState.compareEditorOpen);
    btn.classList.toggle('bg-[#F4F7F5]', !appState.compareEditorOpen);
    btn.classList.toggle('text-[#0B3B36]', !appState.compareEditorOpen);
  }
  renderComparePanel();
}

function handleCompareSearchInput(val) {
  appState.compareSearchQuery = String(val || '').trim().toLowerCase();
  const listHost = document.getElementById('compare-editor-search-results');
  if (listHost) {
    listHost.innerHTML = buildCompareEditorSearchListHtml();
  }
}

function buildCompareEditorSearchListHtml() {
  const q = (appState.compareSearchQuery || '').trim().toLowerCase();
  const matches = PRODUCTS.filter(p => {
    if (!q) return true;
    return p.name.toLowerCase().includes(q) ||
      p.brand.toLowerCase().includes(q) ||
      p.category.toLowerCase().includes(q) ||
      (p.searchKeywords && p.searchKeywords.toLowerCase().includes(q));
  }).slice(0, 12);

  if (matches.length === 0) {
    return '<div class="text-xs text-slate-500 py-2 px-3">Tidak ada produk yang cocok dengan kata kunci tersebut.</div>';
  }

  return matches.map(p => {
    const isAdded = appState.compareIds.includes(p.id);
    const st = getSugarStatus(p.sugarPerPack);
    return `
      <button type="button" onclick="toggleCompare('${p.id}')"
        class="flex items-center justify-between gap-2 px-3 py-2 rounded-xl border text-left text-xs transition-all ${
          isAdded
            ? 'bg-[#E6F4F1] border-[#0B3B36] text-[#0B3B36] font-bold'
            : 'bg-white border-slate-200 hover:border-[#0B3B36] text-slate-800'
        }">
        <div class="min-w-0">
          <div class="font-bold truncate">${escapeHtml(p.name)}</div>
          <div class="text-[11px] text-slate-500 truncate">${escapeHtml(p.brand)} &bull; ${escapeHtml(p.size)}</div>
        </div>
        <div class="flex items-center gap-1.5 shrink-0">
          <span class="font-extrabold ${st.textClass}">${formatNumId(p.sugarPerPack)}g</span>
          <span class="px-2 py-0.5 rounded-lg ${isAdded ? 'bg-[#0B3B36] text-white' : 'bg-[#F4F7F5] text-[#0B3B36] font-bold'}">${isAdded ? 'Dipilih ✓' : '+ Tambah'}</span>
        </div>
      </button>
    `;
  }).join('');
}

function swapCompareProduct(oldId, newProductId) {
  if (!newProductId || oldId === newProductId) return;
  const idx = appState.compareIds.indexOf(oldId);
  if (idx === -1) return;
  if (appState.compareIds.includes(newProductId)) {
    // Jika produk pengganti sudah ada di daftar, hapus slot lama agar tidak duplikat
    appState.compareIds.splice(idx, 1);
  } else {
    appState.compareIds[idx] = newProductId;
  }
  const store = getCustomCompareStore();
  if (store[oldId] && !appState.compareIds.includes(oldId)) {
    delete store[oldId];
  }
  renderProducts(false);
  renderComparePanel();
  renderHomeLowSugarShelf();
  showToast('Produk perbandingan berhasil diganti.', 'success');
}

function addSingleTodayLogToCompare(logId) {
  const todayLogs = getDayLog(getDateKey());
  const entry = todayLogs.find(item => String(item.logId) === String(logId));
  if (!entry) return;

  const targetId = entry.productId && getProductById(entry.productId)
    ? entry.productId
    : `today-log-${entry.logId}`;

  if (!getProductById(targetId)) {
    const store = getCustomCompareStore();
    store[targetId] = normalizeProductForCompare(entry, targetId);
  }

  if (appState.compareIds.includes(targetId)) {
    showToast(`${entry.name} sudah ada di daftar perbandingan.`, 'info');
    return;
  }
  if (appState.compareIds.length >= MAX_COMPARE_ITEMS) {
    showToast(`Maksimal ${MAX_COMPARE_ITEMS} produk untuk dibandingkan sekaligus. Hapus salah satu dulu.`, 'info');
    return;
  }
  appState.compareIds.push(targetId);
  renderProducts(false);
  renderComparePanel();
  renderHomeLowSugarShelf();
  showToast(`${entry.name} ditambahkan ke perbandingan.`, 'success');
}

function compareFromTodayLog() {
  const todayKey = getDateKey();
  const todayLogs = getDayLog(todayKey);
  if (!todayLogs || todayLogs.length === 0) {
    showToast('Belum ada minuman yang dicatat di Catatan Gula — Hari Ini. Catat minuman dulu atau pilih dari katalog.', 'info');
    if (appState.currentPage !== 'produk') navigateTo('produk');
    appState.compareEditorOpen = true;
    if (appState.compareIds.length === 0) {
      appState.compareIds = ['ito-en-oiocha', 'teh-pucuk-melati'];
    }
    renderProducts(false);
    renderComparePanel();
    return;
  }

  const store = getCustomCompareStore();
  const nextIds = [];
  for (const entry of todayLogs) {
    if (nextIds.length >= MAX_COMPARE_ITEMS) break;
    const cid = (entry.productId && getProductById(entry.productId))
      ? entry.productId
      : `today-log-${entry.logId}`;
    if (!getProductById(cid)) {
      store[cid] = normalizeProductForCompare(entry, cid);
    }
    if (!nextIds.includes(cid)) {
      nextIds.push(cid);
    }
  }

  appState.compareIds = nextIds;
  appState.compareEditorOpen = true;
  if (appState.currentPage !== 'produk') {
    navigateTo('produk');
  }
  renderProducts(false);
  renderComparePanel();
  renderHomeLowSugarShelf();
  showToast(`Memuat ${nextIds.length} minuman dari Catatan Gula — Hari Ini ke Komparasi Nutrisi.`, 'success');
  requestAnimationFrame(() => {
    const panel = document.getElementById('compare-panel');
    if (panel && !panel.classList.contains('hidden')) {
      panel.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  });
}

function toggleCompare(productId) {
  const idx = appState.compareIds.indexOf(productId);
  if (idx > -1) {
    appState.compareIds.splice(idx, 1);
    const store = getCustomCompareStore();
    if (store[productId]) delete store[productId];
  } else {
    if (appState.compareIds.length >= MAX_COMPARE_ITEMS) {
      showToast(`Maksimal ${MAX_COMPARE_ITEMS} produk untuk dibandingkan sekaligus. Hapus salah satu dulu.`, 'info');
      return;
    }
    appState.compareIds.push(productId);
    const addedProd = getProductById(productId);
    if (addedProd && typeof recordGuluContextItem === 'function') {
      recordGuluContextItem(addedProd, { foundInCatalog: true, sourceType: 'katalog_internal', sourceName: 'Katalog Sugar Check!', topic: 'compare' });
    }
  }
  renderProducts(false);
  renderComparePanel();
  renderHomeLowSugarShelf();
}

function clearComparison() {
  appState.compareIds = [];
  appState.customCompareItems = {};
  appState.compareEditorOpen = false;
  renderProducts(false);
  renderComparePanel();
  renderHomeLowSugarShelf();
}

function quickCompareDemo() {
  appState.customCompareItems = {};
  appState.compareIds = ['ito-en-oiocha', 'vsoy-unsweetened', 'hydro-coco-250', 'teh-pucuk-melati'];
  renderProducts(false);
  renderComparePanel();
  const panel = document.getElementById('compare-panel');
  if (panel) panel.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function renderComparePanel() {
  const panel = document.getElementById('compare-panel');
  const content = document.getElementById('compare-content');
  const counterBadge = document.getElementById('compare-counter-badge');
  const editBtn = document.getElementById('btn-toggle-compare-editor');
  if (!panel || !content) return;

  if (appState.compareIds.length === 0) {
    panel.classList.add('hidden');
    return;
  }

  panel.classList.remove('hidden');
  if (counterBadge) counterBadge.textContent = `${appState.compareIds.length} / ${MAX_COMPARE_ITEMS} Terpilih`;
  if (editBtn) {
    const isOpen = Boolean(appState.compareEditorOpen);
    editBtn.setAttribute('aria-expanded', String(isOpen));
    editBtn.classList.toggle('bg-[#0B3B36]', isOpen);
    editBtn.classList.toggle('text-white', isOpen);
    editBtn.classList.toggle('bg-[#F4F7F5]', !isOpen);
    editBtn.classList.toggle('text-[#0B3B36]', !isOpen);
  }

  const selected = appState.compareIds.map(resolveCompareItem).filter(Boolean);
  const dailyLimit = getUserDailyLimit();
  const todayLogs = getDayLog(getDateKey());

  // Chips produk terpilih dengan dropdown ganti cepat + tombol hapus
  const chipsHtml = `
    <div class="flex flex-wrap gap-2">
      ${selected.map(p => `
        <span class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#F4F7F5] border border-slate-200 text-xs font-bold text-slate-800">
          <span>${escapeHtml(p.name)} (${formatNumId(p.sugarPerPack)}g)</span>
          <button type="button" onclick="toggleCompare('${p.id}')" class="text-slate-400 hover:text-rose-600 font-bold px-1" aria-label="Hapus">×</button>
        </span>
      `).join('')}
    </div>
  `;

  // Drawer Editor Pilihan ("Edit Pilihan"): Tambah/Ganti Produk & Ambil dari Catatan Gula — Hari Ini
  const sortedCatalogOptions = [...PRODUCTS].sort((a, b) => a.name.localeCompare(b.name));
  const todayPillsHtml = todayLogs.length > 0
    ? todayLogs.map(item => {
        const cid = (item.productId && getProductById(item.productId)) ? item.productId : `today-log-${item.logId}`;
        const already = appState.compareIds.includes(cid);
        return `
          <button type="button" onclick="addSingleTodayLogToCompare('${item.logId}')"
            class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border transition-all ${
              already
                ? 'bg-[#E6F4F1] border-[#0B3B36] text-[#0B3B36]'
                : 'bg-white border-slate-200 hover:border-[#0B3B36] text-slate-700'
            }">
            <span>${escapeHtml(item.name)} (${formatNumId(item.sugarPerPack)}g)</span>
            <span>${already ? '✓' : '+'}</span>
          </button>
        `;
      }).join('')
    : '<span class="text-xs text-slate-500">Belum ada minuman dicatat hari ini di Catatan Gula.</span>';

  const editorDrawerHtml = appState.compareEditorOpen ? `
    <div class="p-4 sm:p-5 rounded-2xl bg-[#F8FAF9] border border-slate-200/90 space-y-4">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div class="text-xs font-extrabold text-[#0B3B36] uppercase tracking-wider">Edit Daftar Komparasi Nutrisi</div>
          <p class="text-xs text-slate-500">Ganti produk yang sedang dibandingkan, cari produk lain dari 200 katalog, atau pilih dari Catatan Gula — Hari Ini.</p>
        </div>
        <button type="button" onclick="toggleCompareEditor(false)" class="text-xs font-bold text-slate-500 hover:text-slate-900 px-2.5 py-1 rounded-lg hover:bg-slate-200/60">Tutup Editor</button>
      </div>

      <!-- 1. Ganti / Tukar Slot Produk yang Sedang Dipilih -->
      <div class="space-y-2">
        <div class="text-xs font-bold text-slate-700">1. Ganti Produk Terpilih (${selected.length} / ${MAX_COMPARE_ITEMS} Slot):</div>
        <div class="grid grid-cols-1 md:grid-cols-2 gap-2.5">
          ${selected.map((p, idx) => `
            <div class="flex items-center gap-2 bg-white p-2.5 rounded-xl border border-slate-200">
              <span class="w-6 h-6 rounded-lg bg-[#0B3B36] text-white text-xs font-bold flex items-center justify-center shrink-0">${idx + 1}</span>
              <select aria-label="Ganti produk slot ${idx + 1}" onchange="swapCompareProduct('${p.id}', this.value)"
                class="flex-1 min-w-0 bg-transparent text-xs font-bold text-slate-800 focus:outline-none truncate">
                ${!getProductById(p.id) ? `<option value="${escapeHtml(p.id)}" selected>${escapeHtml(p.name)} (${formatNumId(p.sugarPerPack)}g - Catatan Hari Ini)</option>` : ''}
                ${sortedCatalogOptions.map(opt => `<option value="${opt.id}" ${opt.id === p.id ? 'selected' : ''}>${escapeHtml(opt.name)} — ${escapeHtml(opt.brand)} (${formatNumId(opt.sugarPerPack)}g)</option>`).join('')}
              </select>
              <button type="button" onclick="toggleCompare('${p.id}')" title="Hapus dari perbandingan" class="px-2 py-1 rounded-lg text-xs font-bold text-rose-600 hover:bg-rose-50 shrink-0">Hapus</button>
            </div>
          `).join('')}
        </div>
      </div>

      <!-- 2. Ambil dari Catatan Gula — Hari Ini -->
      <div class="space-y-2 pt-1 border-t border-slate-200/80">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <span class="text-xs font-bold text-slate-700">2. Minuman dari Catatan Gula — Hari Ini (${todayLogs.length} tercatat):</span>
          ${todayLogs.length > 0 ? `<button type="button" onclick="compareFromTodayLog()" class="text-xs font-bold text-[#0F766E] hover:underline">Muat Semua Catatan Hari Ini</button>` : ''}
        </div>
        <div class="flex flex-wrap gap-2">${todayPillsHtml}</div>
      </div>

      <!-- 3. Cari & Tambah Produk Lain dari Katalog -->
      <div class="space-y-2 pt-1 border-t border-slate-200/80">
        <div class="text-xs font-bold text-slate-700">3. Tambah Produk Lain dari Katalog (Maks ${MAX_COMPARE_ITEMS}):</div>
        <input type="text" value="${escapeHtml(appState.compareSearchQuery || '')}" oninput="handleCompareSearchInput(this.value)"
          placeholder="Ketik nama minuman atau merek untuk ditambahkan ke perbandingan..."
          class="w-full px-3.5 py-2 rounded-xl bg-white border border-slate-200 text-xs focus:outline-none focus:border-[#0B3B36]" />
        <div id="compare-editor-search-results" class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-48 overflow-y-auto custom-scroll pr-1">
          ${buildCompareEditorSearchListHtml()}
        </div>
      </div>
    </div>
  ` : '';

  if (selected.length === 1) {
    content.innerHTML = `
      ${chipsHtml}
      ${editorDrawerHtml}
      <div class="p-4 rounded-2xl bg-[#F8FAF9] border border-slate-200/80 text-xs sm:text-sm text-slate-600 flex flex-wrap items-center justify-between gap-3">
        <span>Pilih minimal <strong>1 produk lagi</strong> (hingga total 6 produk) dari katalog atau klik <strong>Edit Pilihan</strong> / <strong>Bandingkan Catatan Hari Ini</strong> untuk melihat tabel perbandingan nutrisi lengkap.</span>
        <button type="button" onclick="toggleCompareEditor(true)" class="px-3.5 py-2 rounded-xl bg-[#0B3B36] text-white text-xs font-bold shrink-0">+ Pilih Produk Lain</button>
      </div>
    `;
    return;
  }

  // Urutkan dari gula terendah (paling aman) ke tertinggi
  const ranked = [...selected].sort((a, b) => a.sugarPerPack - b.sugarPerPack || a.calories - b.calories);
  const safest = ranked[0];
  const highest = ranked[ranked.length - 1];
  const maxSugar = Math.max(highest.sugarPerPack, 1);
  const diffGram = roundOneDec(highest.sugarPerPack - safest.sugarPerPack);
  const avgSugar = formatNumId(selected.reduce((s, p) => s + p.sugarPerPack, 0) / selected.length);
  const zeroAddedCount = selected.filter(p => p.addedSugar === 0).length;
  const totalComparedSugar = roundOneDec(selected.reduce((s, p) => s + p.sugarPerPack, 0));

  content.innerHTML = `
    ${chipsHtml}
    ${editorDrawerHtml}

    <!-- Peringkat Visual Kadar Gula (Teraman → Tertinggi) -->
    <div class="space-y-2.5">
      <div class="text-xs font-bold uppercase tracking-wider text-slate-500">Peringkat Paling Aman ke Tertinggi Gula</div>
      <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
        ${ranked.map((p, idx) => {
          const st = getSugarStatus(p.sugarPerPack);
          const relWidth = p.sugarPerPack === 0 ? 4 : Math.max(Math.round((p.sugarPerPack / maxSugar) * 100), 8);
          return `
            <div class="p-4 rounded-2xl bg-[#F8FAF9] border ${idx === 0 ? 'border-emerald-300 ring-1 ring-emerald-200' : 'border-slate-200/80'} space-y-2.5">
              <div class="flex items-start justify-between gap-2">
                <div class="flex items-center gap-2.5 min-w-0">
                  <span class="w-6 h-6 rounded-lg ${idx === 0 ? 'bg-[#059669] text-white' : 'bg-slate-200 text-slate-700'} text-xs font-extrabold flex items-center justify-center shrink-0">#${idx + 1}</span>
                  <div class="min-w-0">
                    <div class="text-xs font-bold uppercase text-[#0F766E] truncate">${escapeHtml(p.brand)} &bull; ${escapeHtml(p.category)}</div>
                    <div class="text-xs font-bold text-slate-900 truncate">${escapeHtml(p.name)}</div>
                  </div>
                </div>
                <div class="flex items-center gap-1 shrink-0">
                  <span class="px-2 py-0.5 rounded-full text-xs font-bold border ${st.badgeClass}">${st.shortLabel}</span>
                  <button type="button" onclick="toggleCompare('${p.id}')" title="Hapus produk ini" class="w-6 h-6 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 text-xs font-bold flex items-center justify-center">×</button>
                </div>
              </div>
              <div class="space-y-1">
                <div class="flex justify-between text-xs font-semibold">
                  <span class="${st.textClass} font-extrabold">${formatNumId(p.sugarPerPack)}g <span class="font-normal text-slate-500">(≈ ${toTeaspoons(p.sugarPerPack)} sdt)</span></span>
                  <span class="text-slate-500">${toDailyPercent(p.sugarPerPack)}% / ${dailyLimit}g</span>
                </div>
                <div class="w-full h-2 bg-slate-200 rounded-full overflow-hidden">
                  <div class="h-full ${st.barClass} rounded-full" style="width:${relWidth}%"></div>
                </div>
              </div>
              <div class="text-xs text-slate-500 flex justify-between">
                <span>${formatNumId(p.calories)} kkal</span>
                <span>Tambahan: <strong>${formatNumId(p.addedSugar)}g</strong></span>
                <span>Lemak: ${formatNumId(p.fat)}g</span>
              </div>
            </div>
          `;
        }).join('')}
      </div>
    </div>

    <!-- Tabel Perbandingan Nutrisi Lengkap -->
    <div class="space-y-2">
      <div class="flex flex-wrap items-center justify-between gap-2"><div class="text-xs font-bold uppercase tracking-wider text-slate-500">Tabel Perbandingan Detail Label Gizi (Per Kemasan)</div><span class="sm:hidden text-xs font-semibold text-[#0F766E]">Geser ke kanan untuk lihat produk lain &rarr;</span></div>
      <div class="overflow-x-auto rounded-2xl border border-slate-200">
        <table class="w-full text-left text-xs border-collapse min-w-[680px]">
          <thead>
            <tr class="bg-[#0B3B36] text-white">
              <th class="py-3 px-3.5 font-bold">Parameter Gizi</th>
              ${ranked.map((p, i) => `<th class="py-3 px-3 font-bold">#${i + 1} ${escapeHtml(p.name)}<div class="text-xs font-normal text-teal-200">${escapeHtml(p.brand)} (${escapeHtml(p.size)})</div></th>`).join('')}
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-200 bg-white">
            <tr>
              <td class="py-2.5 px-3.5 font-semibold text-slate-700 bg-[#F8FAF9]">Status Warna</td>
              ${ranked.map(p => { const st = getSugarStatus(p.sugarPerPack); return `<td class="py-2.5 px-3"><span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-bold border ${st.badgeClass}"><span class="w-1.5 h-1.5 rounded-full ${st.dotClass}"></span>${st.colorName}</span></td>`; }).join('')}
            </tr>
            <tr>
              <td class="py-2.5 px-3.5 font-semibold text-slate-700 bg-[#F8FAF9]">Total Gula / Kemasan</td>
              ${ranked.map(p => { const st = getSugarStatus(p.sugarPerPack); return `<td class="py-2.5 px-3 font-extrabold ${st.textClass}">${formatNumId(p.sugarPerPack)}g (≈ ${toTeaspoons(p.sugarPerPack)} sdt)</td>`; }).join('')}
            </tr>
            <tr>
              <td class="py-2.5 px-3.5 font-semibold text-slate-700 bg-[#F8FAF9]">% Batas Harian (${dailyLimit}g)</td>
              ${ranked.map(p => `<td class="py-2.5 px-3 font-semibold text-slate-800">${toDailyPercent(p.sugarPerPack)}%</td>`).join('')}
            </tr>
            <tr>
              <td class="py-2.5 px-3.5 font-semibold text-slate-700 bg-[#F8FAF9]">Gula Alami vs Tambahan</td>
              ${ranked.map(p => `<td class="py-2.5 px-3 text-slate-600">Alami ${formatNumId(p.naturalSugar)}g &bull; <strong class="${p.addedSugar > 0 ? 'text-rose-700' : 'text-emerald-700'}">Tambahan ${formatNumId(p.addedSugar)}g</strong></td>`).join('')}
            </tr>
            <tr>
              <td class="py-2.5 px-3.5 font-semibold text-slate-700 bg-[#F8FAF9]">Energi / Kalori</td>
              ${ranked.map(p => `<td class="py-2.5 px-3 font-semibold text-slate-800">${formatNumId(p.calories)} kkal</td>`).join('')}
            </tr>
            <tr>
              <td class="py-2.5 px-3.5 font-semibold text-slate-700 bg-[#F8FAF9]">Lemak Total (Jenuh)</td>
              ${ranked.map(p => `<td class="py-2.5 px-3 text-slate-600">${formatNumId(p.fat)}g (${formatNumId(p.satFat)}g jenuh)</td>`).join('')}
            </tr>
            <tr>
              <td class="py-2.5 px-3.5 font-semibold text-slate-700 bg-[#F8FAF9]">Karbohidrat / Protein</td>
              ${ranked.map(p => `<td class="py-2.5 px-3 text-slate-600">Karbo ${formatNumId(p.carbs)}g &bull; Protein ${formatNumId(p.protein)}g</td>`).join('')}
            </tr>
            <tr>
              <td class="py-2.5 px-3.5 font-semibold text-slate-700 bg-[#F8FAF9]">Natrium (Garam)</td>
              ${ranked.map(p => `<td class="py-2.5 px-3 text-slate-600">${p.sodium} mg</td>`).join('')}
            </tr>
            <tr>
              <td class="py-2.5 px-3.5 font-semibold text-slate-700 bg-[#F8FAF9]">Takaran Saji</td>
              ${ranked.map(p => `<td class="py-2.5 px-3 text-slate-600">${p.servingsPerPack} sajian (${formatNumId(p.sugarPerServing)}g/sajian)</td>`).join('')}
            </tr>
          </tbody>
        </table>
      </div>
    </div>

    <!-- Kesimpulan Analisis Mendalam -->
    <div class="p-4 sm:p-5 rounded-2xl bg-[#F4F7F5] border border-emerald-200 text-xs sm:text-sm text-slate-800 space-y-2 leading-relaxed">
      <div class="font-display font-bold text-[#0B3B36] flex items-center gap-2">
        <svg class="w-4 h-4 text-[#059669]" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><path d="M9 12l2 2 4-4"></path></svg>
        <span>Kesimpulan Analisis Perbandingan (${selected.length} Produk)</span>
      </div>
      <p>
        <strong>Pilihan Paling Aman (#1):</strong> <strong>${escapeHtml(safest.name)} (${escapeHtml(safest.brand)})</strong> dengan total gula <strong>${formatNumId(safest.sugarPerPack)}g</strong> (≈ ${toTeaspoons(safest.sugarPerPack)} sdt, ${formatNumId(safest.calories)} kkal, gula tambahan ${formatNumId(safest.addedSugar)}g).
      </p>
      <p>
        <strong>Selisih Terbesar &amp; Total Akumulasi:</strong> Memilih <strong>${escapeHtml(safest.name)}</strong> dibanding <strong>${escapeHtml(highest.name)}</strong> (${formatNumId(highest.sugarPerPack)}g) menghemat <strong>${formatNumId(diffGram)}g gula (≈ ${toTeaspoons(diffGram)} sendok teh)</strong> dan <strong>${formatNumId(Math.max(highest.calories - safest.calories, 0))} kkal</strong>. Rata-rata gula dari ${selected.length} minuman ini adalah <strong>${avgSugar}g</strong> (total akumulasi jika diminum semua: <strong>${formatNumId(totalComparedSugar)}g</strong> dari target ${dailyLimit}g/hari), dengan <strong>${zeroAddedCount} produk</strong> bebas gula tambahan.
      </p>
    </div>
  `;
}

function addRecentlyViewed(productId) {
  appState.recentlyViewedIds = [productId, ...appState.recentlyViewedIds.filter(id => id !== productId)].slice(0, 4);
  renderRecentlyViewed();
}

function renderRecentlyViewed() {
  const container = document.getElementById('recently-viewed-list');
  if (!container) return;
  container.innerHTML = appState.recentlyViewedIds.map(id => {
    const p = getProductById(id);
    if (!p) return '';
    const st = getSugarStatus(p.sugarPerPack);
    return `
      <button type="button" onclick="openProductDetail('${p.id}')" class="w-full flex items-center justify-between gap-2 p-2.5 rounded-2xl hover:bg-[#F8FAF9] border border-transparent hover:border-slate-200 transition-all text-left">
        <div class="flex items-center gap-2.5 min-w-0">
          <div class="w-10 h-10 rounded-xl flex items-center justify-center shrink-0" style="background-color:${p.colorBg}">
            ${getBeverageSVG(p, 'w-8 h-8')}
          </div>
          <div class="min-w-0">
            <div class="text-xs font-bold text-slate-800 truncate">${escapeHtml(p.name)}</div>
            <div class="text-xs text-slate-500">${escapeHtml(p.brand)} &bull; ${p.sugarPerPack}g</div>
          </div>
        </div>
        <span class="w-2.5 h-2.5 rounded-full ${st.dotClass} shrink-0"></span>
      </button>
    `;
  }).join('');
}

function getLowSugarRecommendations(category, excludeId = null, limit = 3) {
  const sameCat = PRODUCTS
    .filter(p => p.category === category && p.id !== excludeId)
    .sort((a, b) => a.sugarPerPack - b.sugarPerPack);
  const lowSame = sameCat.filter(p => p.sugarPerPack <= 10).slice(0, limit);
  if (lowSame.length >= limit) return lowSame;
  const fallback = PRODUCTS
    .filter(p => p.id !== excludeId && p.sugarPerPack <= 5 && !lowSame.some(x => x.id === p.id))
    .sort((a, b) => a.sugarPerPack - b.sugarPerPack);
  return [...lowSame, ...fallback].slice(0, limit);
}

// Modal Detail Produk — Tabel Nutrisi Lengkap + Rekomendasi Rendah Gula Kategori Sama
function openProductDetail(productId) {
  const p = getProductById(productId);
  if (!p) return;

  addRecentlyViewed(productId);
  if (typeof recordGuluContextItem === 'function') {
    recordGuluContextItem(p, { foundInCatalog: true, sourceType: 'katalog_internal', sourceName: 'Katalog Sugar Check!', topic: 'detail_view' });
  }
  const st = getSugarStatus(p.sugarPerPack);
  const pct = toDailyPercent(p.sugarPerPack);
  const alternatives = getLowSugarRecommendations(p.category, p.id, 2);

  const modalContent = document.getElementById('modal-content');
  if (!modalContent) return;

  modalContent.innerHTML = `
    <div class="grid grid-cols-1 lg:grid-cols-12">
      <div class="lg:col-span-7 p-6 sm:p-8 space-y-5 order-2 lg:order-1">
        <div class="flex items-start justify-between gap-3">
          <div>
            <div class="text-xs font-bold uppercase tracking-wider text-[#0F766E]">${escapeHtml(p.brand)} &bull; ${escapeHtml(p.category)}</div>
            <h2 class="font-display text-2xl sm:text-3xl font-extrabold text-slate-900 leading-tight mt-0.5">${escapeHtml(p.name)}</h2>
          </div>
          <button type="button" onclick="closeProductModal()" class="hidden lg:flex p-2 rounded-xl text-slate-400 hover:bg-slate-100 hover:text-slate-700" aria-label="Tutup">
            <svg class="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
          </button>
        </div>

        <p class="text-sm text-slate-600 leading-relaxed">${escapeHtml(p.summary)}</p>

        <!-- Nutrition Facts Lengkap -->
        <div>
          <div class="text-xs font-bold uppercase tracking-wider text-slate-400 mb-2">Tabel Nilai Gizi Lengkap (Per Kemasan ${escapeHtml(p.size)})</div>
          <div class="grid grid-cols-3 sm:grid-cols-4 gap-2">
            <div class="bg-[#F8FAF9] rounded-2xl p-3.5 text-center">
              <div class="font-display text-lg font-extrabold ${st.textClass}">${p.sugarPerPack}g</div>
              <div class="text-xs font-semibold text-slate-500">Total Gula</div>
            </div>
            <div class="bg-[#F8FAF9] rounded-2xl p-3.5 text-center">
              <div class="font-display text-lg font-extrabold text-slate-900">≈ ${toTeaspoons(p.sugarPerPack)}</div>
              <div class="text-xs font-semibold text-slate-500">Sendok Teh</div>
            </div>
            <div class="bg-[#F8FAF9] rounded-2xl p-3.5 text-center">
              <div class="font-display text-lg font-extrabold text-slate-900">${p.calories}</div>
              <div class="text-xs font-semibold text-slate-500">Kalori (kkal)</div>
            </div>
            <div class="bg-[#F8FAF9] rounded-2xl p-3.5 text-center">
              <div class="font-display text-lg font-extrabold ${st.textClass}">${pct}%</div>
              <div class="text-xs font-semibold text-slate-500">Batas 50g</div>
            </div>
            <div class="bg-[#F8FAF9] border border-slate-200/80 rounded-2xl p-2.5 text-center">
              <div class="font-display text-sm font-extrabold text-slate-800">${p.fat}g</div>
              <div class="text-xs text-slate-500">Lemak (${p.satFat}g jenuh)</div>
            </div>
            <div class="bg-[#F8FAF9] border border-slate-200/80 rounded-2xl p-2.5 text-center">
              <div class="font-display text-sm font-extrabold text-slate-800">${p.carbs}g</div>
              <div class="text-xs text-slate-500">Karbohidrat</div>
            </div>
            <div class="bg-[#F8FAF9] border border-slate-200/80 rounded-2xl p-2.5 text-center">
              <div class="font-display text-sm font-extrabold text-slate-800">${p.protein}g</div>
              <div class="text-xs text-slate-500">Protein</div>
            </div>
            <div class="bg-[#F8FAF9] border border-slate-200/80 rounded-2xl p-2.5 text-center">
              <div class="font-display text-sm font-extrabold text-slate-800">${p.sodium}mg</div>
              <div class="text-xs text-slate-500">Natrium</div>
            </div>
          </div>
        </div>

        <div class="space-y-2">
          <div class="p-3.5 rounded-2xl bg-[#F4F7F5] border border-slate-200/80">
            <div class="text-xs font-bold text-[#0B3B36] mb-1">Takaran Saji (${p.servingsPerPack} sajian &times; ${p.sugarPerServing}g)</div>
            <p class="text-xs text-slate-600 leading-relaxed">${escapeHtml(p.servingNote)}</p>
          </div>
          <div class="p-3.5 rounded-2xl bg-[#FEF9EC] border border-amber-200/60 space-y-1.5">
            <div class="text-xs font-bold text-slate-900">Gula Alami (${p.naturalSugar}g) vs Gula Tambahan (${p.addedSugar}g)</div>
            <p class="text-xs text-slate-600 leading-relaxed">${escapeHtml(p.sugarTypeNote)}</p>
            ${p.labelAlert ? `<p class="text-xs font-semibold text-amber-900 bg-white/80 rounded-xl px-2.5 py-1.5 border border-amber-200/80">Catatan Label: ${escapeHtml(p.labelAlert)}</p>` : ``}
          </div>
        </div>

        ${alternatives.length > 0 ? `
          <div class="space-y-2">
            <div class="text-xs font-bold text-slate-700">Rekomendasi Lebih Rendah Gula (Kategori ${escapeHtml(p.category)})</div>
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
              ${alternatives.map(alt => `
                <button type="button" onclick="openProductDetail('${alt.id}')" class="btn-tactile flex items-center justify-between p-2.5 rounded-xl border border-slate-200 hover:border-[#0B3B36] bg-white text-left">
                  <div class="min-w-0 pr-2">
                    <div class="text-xs font-bold text-slate-900 truncate">${escapeHtml(alt.name)}</div>
                    <div class="text-xs text-[#059669] font-semibold">${escapeHtml(alt.brand)} &bull; ${alt.sugarPerPack}g (≈ ${toTeaspoons(alt.sugarPerPack)} sdt)</div>
                  </div>
                  <svg class="w-4 h-4 text-[#0B3B36] shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"></polyline></svg>
                </button>
              `).join('')}
            </div>
          </div>
        ` : ''}

        <div class="flex flex-col sm:flex-row gap-2.5 pt-1">
          <button type="button" onclick="addProductIdToDailyLog('${p.id}')" class="btn-tactile flex-1 py-3 px-4 rounded-2xl bg-[#0B3B36] hover:bg-[#115E59] text-white font-bold text-xs sm:text-sm">
            + Tambah ke Catatan Hari Ini
          </button>
          <button type="button" onclick="askGuluAboutProduct('${p.id}')" class="btn-tactile py-3 px-4 rounded-2xl bg-[#F4F7F5] hover:bg-[#E6F4F1] border border-slate-200 text-[#0B3B36] font-bold text-xs sm:text-sm flex items-center justify-center gap-2">
            <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path></svg>
            <span>Tanya Gulu</span>
          </button>
        </div>
      </div>

      <div class="lg:col-span-5 bg-gradient-to-br from-[#0B3B36] via-[#0F4F48] to-[#115E59] text-white p-6 sm:p-8 flex flex-col justify-between relative overflow-hidden order-1 lg:order-2">
        <div class="absolute -top-16 -right-16 w-48 h-48 rounded-full bg-teal-300/15 blur-2xl pointer-events-none"></div>
        <div class="absolute -bottom-16 -left-16 w-48 h-48 rounded-full bg-emerald-300/10 blur-2xl pointer-events-none"></div>
        <div class="relative flex items-center justify-between">
          <span class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold border ${st.darkBadgeClass}">
            <span class="w-2 h-2 rounded-full ${st.dotClass}"></span>
            <span>${st.label}</span>
          </span>
          <button type="button" onclick="closeProductModal()" class="lg:hidden p-2 rounded-xl bg-white/10 text-white hover:bg-white/20" aria-label="Tutup">
            <svg class="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
          </button>
        </div>
        <div class="relative py-8 flex flex-col items-center justify-center">
          <div class="bottle-hero-shadow">${getBeverageSVG(p, 'w-40 h-40 sm:w-44 sm:h-44')}</div>
        </div>
        <div class="relative flex items-end justify-between border-t border-white/15 pt-4">
          <div>
            <div class="text-xs uppercase tracking-wider text-teal-200/80 font-semibold">Isi Bersih</div>
            <div class="font-display text-2xl font-extrabold text-white">${escapeHtml(p.size)}</div>
          </div>
          <div class="text-right">
            <div class="text-xs uppercase tracking-wider text-teal-200/80 font-semibold">Kalori Total</div>
            <div class="text-sm font-bold text-teal-50">${p.calories} kkal &bull; ${p.servingsPerPack} Sajian</div>
          </div>
        </div>
      </div>
    </div>
  `;

  const modal = document.getElementById('product-modal');
  if (modal) {
    modal.classList.remove('hidden');
    document.body.style.overflow = 'hidden';
    pauseSmoothScroll();
    animateModalOpen(document.getElementById('product-modal-card'));
  }
}

function closeProductModal() {
  document.getElementById('product-modal')?.classList.add('hidden');
  resumeSmoothScroll();
}

function closeModalOnBackdrop(event) {
  if (event.target && event.target.id === 'product-modal') closeProductModal();
}

// =========================================================================
// 7. SCANNER LIVE KAMERA, FOTO KAMERA & GALERI -> LANGSUNG KE GULU AI
// =========================================================================
function initScannerUI() {
  // Deteksi SecureContext (menangani file:// di laptop dan content:// WhatsApp di HP)
  const insecureNotice = document.getElementById('insecure-context-notice');
  if (insecureNotice) {
    const isInsecure = !window.isSecureContext ||
      window.location.protocol === 'file:' ||
      window.location.protocol === 'content:';
    insecureNotice.classList.toggle('hidden', !isInsecure);
  }

  // Dropdown 49 produk untuk mode demo cepat
  const select = document.getElementById('scan-sample-select');
  if (select) {
    const grouped = CATEGORIES.filter(c => c !== 'Semua');
    select.innerHTML = grouped.map(cat => {
      const items = PRODUCTS.filter(p => p.category === cat);
      const opts = items.map(p => `<option value="${p.id}">${escapeHtml(p.brand)} — ${escapeHtml(p.name)} (${escapeHtml(p.size)} | ${p.sugarPerPack}g)</option>`).join('');
      return `<optgroup label="${escapeHtml(cat)}">${opts}</optgroup>`;
    }).join('');
    select.value = 'teh-pucuk-melati';
  }

  // Tombol sampel label bahasa asing
  const foreignWrap = document.getElementById('foreign-sample-buttons');
  if (foreignWrap && typeof FOREIGN_LABEL_SAMPLES !== 'undefined') {
    foreignWrap.innerHTML = FOREIGN_LABEL_SAMPLES.map(s => `
      <button type="button" onclick="runForeignLabelSample('${s.id}')"
        class="btn-tactile w-full p-3 rounded-2xl bg-[#F8FAF9] hover:bg-[#E6F4F1] border border-slate-200 hover:border-[#0B3B36] text-left flex items-center justify-between gap-3">
        <div class="min-w-0">
          <div class="text-xs font-bold text-slate-900 truncate">${escapeHtml(s.labelName)}</div>
          <div class="text-xs text-[#0F766E] font-medium">${escapeHtml(s.language)} &rarr; Terjemahkan &amp; Rekomendasikan</div>
        </div>
        <svg class="w-4 h-4 text-[#0B3B36] shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"></polyline></svg>
      </button>
    `).join('');
  }
}

function switchScanMode(mode) {
  appState.scanMode = mode;
  const tabLive = document.getElementById('scan-tab-live');
  const tabPhoto = document.getElementById('scan-tab-photo');
  const boxLive = document.getElementById('scan-mode-live');
  const boxPhoto = document.getElementById('scan-mode-photo');

  if (mode === 'live') {
    tabLive.className = 'py-2.5 px-3 rounded-xl text-xs sm:text-sm font-bold bg-white text-[#0B3B36] shadow-sm transition-all flex items-center justify-center gap-2';
    tabPhoto.className = 'py-2.5 px-3 rounded-xl text-xs sm:text-sm font-semibold text-teal-100 hover:bg-white/10 transition-all flex items-center justify-center gap-2';
    boxLive?.classList.remove('hidden');
    boxPhoto?.classList.add('hidden');
  } else {
    stopLiveCamera();
    tabPhoto.className = 'py-2.5 px-3 rounded-xl text-xs sm:text-sm font-bold bg-white text-[#0B3B36] shadow-sm transition-all flex items-center justify-center gap-2';
    tabLive.className = 'py-2.5 px-3 rounded-xl text-xs sm:text-sm font-semibold text-teal-100 hover:bg-white/10 transition-all flex items-center justify-center gap-2';
    boxPhoto?.classList.remove('hidden');
    boxLive?.classList.add('hidden');
  }
}

async function toggleLiveCamera() {
  if (appState.cameraRunning) {
    await stopLiveCamera();
  } else {
    await startLiveCamera();
  }
}

async function startLiveCamera() {
  const errBox = document.getElementById('camera-error-box');
  if (errBox) { errBox.classList.add('hidden'); errBox.textContent = ''; }

  const isInsecure = !window.isSecureContext ||
    window.location.protocol === 'file:' ||
    window.location.protocol === 'content:';

  if (isInsecure) {
    showCameraError('Kamera Live membutuhkan HTTPS atau server lokal (seperti VS Code Live Server / localhost). Kamu tetap bisa memakai tombol "Ambil Foto Kamera" atau "Pilih dari Galeri".');
    return;
  }

  if (typeof window.Html5Qrcode === 'undefined') {
    showCameraError('Library pemindai barcode belum termuat. Periksa koneksi internet lalu muat ulang halaman.');
    return;
  }

  // Bersihkan instance lama jika sebelumnya gagal start
  if (appState.html5QrInstance) {
    try {
      await appState.html5QrInstance.clear();
    } catch (_) {}
    appState.html5QrInstance = null;
  }

  const qrConfig = { fps: 10, qrbox: { width: 240, height: 140 }, aspectRatio: 1.333 };

  try {
    appState.html5QrInstance = new window.Html5Qrcode('qr-live-reader', {
      formatsToSupport: [
        window.Html5QrcodeSupportedFormats.EAN_13,
        window.Html5QrcodeSupportedFormats.EAN_8,
        window.Html5QrcodeSupportedFormats.UPC_A,
        window.Html5QrcodeSupportedFormats.UPC_E,
        window.Html5QrcodeSupportedFormats.CODE_128,
        window.Html5QrcodeSupportedFormats.QR_CODE
      ],
      verbose: false
    });

    try {
      await appState.html5QrInstance.start(
        { facingMode: appState.cameraFacing },
        qrConfig,
        (decodedText) => onLiveBarcodeDetected(decodedText),
        () => {}
      );
    } catch (facingErr) {
      const cameras = await window.Html5Qrcode.getCameras();
      if (!cameras || cameras.length === 0) throw facingErr;
      await appState.html5QrInstance.start(
        cameras[0].id,
        qrConfig,
        (decodedText) => onLiveBarcodeDetected(decodedText),
        () => {}
      );
    }

    appState.cameraRunning = true;
    updateLiveCameraUI(true);
    showToast('Kamera live aktif! Arahkan ke barcode atau tekan Jepret.');
  } catch (err) {
    appState.cameraRunning = false;
    updateLiveCameraUI(false);

    const errName = (err && err.name) || '';
    if (errName === 'NotAllowedError') {
      showCameraError('Izin kamera diblokir di browser. Klik ikon gembok/izin di address bar lalu ubah Camera menjadi Izinkan/Allow.');
    } else if (errName === 'NotReadableError') {
      showCameraError('Kamera sedang digunakan aplikasi atau tab lain. Tutup aplikasi/tab lain yang memakai kamera lalu coba lagi.');
    } else {
      showCameraError('Kamera tidak dapat dimulai. Pastikan izin kamera aktif atau gunakan tombol "Ambil Foto Kamera" / "Pilih dari Galeri".');
    }
  }
}

async function stopLiveCamera() {
  try {
    if (appState.html5QrInstance && appState.cameraRunning) {
      await appState.html5QrInstance.stop();
    }
  } catch (err) {}
  appState.cameraRunning = false;
  updateLiveCameraUI(false);
}

async function switchCameraFacing() {
  appState.cameraFacing = appState.cameraFacing === 'environment' ? 'user' : 'environment';
  if (appState.cameraRunning) {
    await stopLiveCamera();
    await startLiveCamera();
  }
}

function updateLiveCameraUI(running) {
  const dot = document.getElementById('live-status-dot');
  const txt = document.getElementById('live-status-text');
  const idle = document.getElementById('live-idle-overlay');
  const laser = document.getElementById('live-laser');
  const btnText = document.getElementById('btn-toggle-camera-text');
  const btnToggle = document.getElementById('btn-toggle-camera');
  const btnSwitch = document.getElementById('btn-switch-camera');
  const btnCapture = document.getElementById('btn-capture-live');

  if (running) {
    if (dot) dot.className = 'w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse';
    if (txt) txt.textContent = 'Kamera Live Aktif — Arahkan ke Barcode';
    idle?.classList.add('hidden');
    laser?.classList.remove('hidden');
    if (btnText) btnText.textContent = 'Matikan Kamera Live';
    if (btnToggle) btnToggle.className = 'btn-tactile py-2.5 px-4 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs sm:text-sm flex items-center justify-center gap-2';
    btnSwitch?.classList.remove('hidden');
    btnCapture?.classList.remove('hidden');
  } else {
    if (dot) dot.className = 'w-2.5 h-2.5 rounded-full bg-slate-400';
    if (txt) txt.textContent = 'Siap memindai';
    idle?.classList.remove('hidden');
    laser?.classList.add('hidden');
    if (btnText) btnText.textContent = 'Aktifkan Kamera Live';
    if (btnToggle) btnToggle.className = 'btn-tactile py-2.5 px-4 rounded-xl bg-white/15 hover:bg-white/25 text-white border border-white/20 font-bold text-xs sm:text-sm flex items-center justify-center gap-2';
    btnSwitch?.classList.add('hidden');
    btnCapture?.classList.add('hidden');
  }
}

function showCameraError(msg) {
  const box = document.getElementById('camera-error-box');
  if (box) {
    box.textContent = msg;
    box.classList.remove('hidden');
  }
}

function captureCurrentVideoFrame() {
  try {
    const video = document.querySelector('#qr-live-reader video');
    if (!video || !video.videoWidth) return null;
    const canvas = document.createElement('canvas');
    const maxW = 540;
    const scale = Math.min(1, maxW / video.videoWidth);
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    canvas.getContext('2d').drawImage(video, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.84);
  } catch (err) {
    return null;
  }
}

async function onLiveBarcodeDetected(decodedText) {
  const now = Date.now();
  if (now - appState.lastBarcodeTime < 2200) return;
  appState.lastBarcodeTime = now;

  const snapshot = captureCurrentVideoFrame();
  await stopLiveCamera();
  showToast(`Barcode ${decodedText} terbaca! Membuka Gulu AI...`);
  await lookupBarcodeAndSendToGulu(decodedText, snapshot, 'Kamera Live');
}

// Jepret langsung dari kamera live -> otomatis masuk ke Gulu AI dengan foto hasil jepretan
async function captureLivePhotoAndAnalyze() {
  const snapshot = captureCurrentVideoFrame();
  if (!snapshot) {
    showToast('Belum ada gambar dari kamera. Pastikan kamera aktif.', 'error');
    return;
  }
  await stopLiveCamera();
  sendCapturedPhotoDirectlyToGulu(snapshot, '', 'Kamera Live');
}

// Tombol cepat "Ambil Foto Kamera" & "Pilih dari Galeri" -> otomatis cek barcode & langsung ke Gulu AI!
function handleQuickImageScan(event, sourceType) {
  const file = event.target.files && event.target.files[0];
  if (!file) return;
  event.target.value = '';
  stopLiveCamera();

  showToast(`Memproses gambar dari ${sourceType}...`, 'info');
  readImageAsResizedDataUrl(file, 560, (dataUrl) => {
    // 1. Coba pindai barcode dari gambar terlebih dahulu
    if (typeof window.Html5Qrcode !== 'undefined') {
      try {
        const fileScanner = new window.Html5Qrcode('qr-file-temp');
        fileScanner.scanFile(file, false)
          .then(decoded => {
            showToast(`Barcode ${decoded} terdeteksi dari ${sourceType}!`);
            lookupBarcodeAndSendToGulu(decoded, dataUrl, sourceType);
          })
          .catch(() => {
            // 2. Tidak ada barcode terbaca -> cek kecocokan nama file dengan katalog, lalu kirim langsung ke Gulu AI
            sendCapturedPhotoDirectlyToGulu(dataUrl, file.name || '', sourceType);
          });
        return;
      } catch (err) {}
    }
    sendCapturedPhotoDirectlyToGulu(dataUrl, file.name || '', sourceType);
  });
}

function matchProductByFilename(fileName) {
  const baseName = String(fileName || '').replace(/\.[^.]+$/, '');
  const clean = baseName.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!clean) return null;
  // Abaikan nama file generik kamera HP / WhatsApp / screenshot agar tidak salah tebak produk
  if (/^(img|dsc|pxl|photo|image|camera|screenshot|whatsapp|vid|scan|capture)(\s|\d|$)/i.test(clean)) {
    return null;
  }
  const tokens = clean.split(' ').filter(Boolean);
  const tokenSet = new Set(tokens);
  let best = null;
  let bestScore = 0;
  PRODUCTS.forEach(p => {
    let score = 0;
    const brand = p.brand.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').trim();
    const name = p.name.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').trim();
    if (name.length >= 5 && clean.includes(name)) score += 14;
    const brandTokens = brand.split(/\s+/).filter(w => w.length >= 3);
    if (brandTokens.length > 0 && brandTokens.every(bt => tokenSet.has(bt))) score += 7;
    name.split(/\s+/).filter(w => w.length >= 4).forEach(w => {
      if (tokenSet.has(w)) score += 3;
    });
    if (score > bestScore && score >= 9) {
      bestScore = score;
      best = p;
    }
  });
  return best;
}

function sendCapturedPhotoDirectlyToGulu(imageDataUrl, fileName = '', sourceType = 'Kamera') {
  const matchedLocal = matchProductByFilename(fileName);
  if (matchedLocal) {
    addRecentlyViewed(matchedLocal.id);
    sendScanResultToGulu({
      foundInCatalog: true,
      sourceLabel: `Scan ${sourceType} • Database Sugar Check!`,
      barcode: (matchedLocal.barcodes && matchedLocal.barcodes[0]) || null,
      capturedImageUrl: imageDataUrl,
      product: { ...matchedLocal, imageUrl: imageDataUrl },
      translatedTerms: []
    });
    return;
  }

  // Produk belum ada di katalog / barcode tidak terlihat jelas -> tetap jelaskan + langsung rekomendasikan produk rendah gula!
  const predictedCat = predictCategoryFromText(fileName);
  const displayName = fileName
    ? `Foto Kemasan (${fileName.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').slice(0, 32)})`
    : `Foto Minuman dari ${sourceType}`;

  sendScanResultToGulu({
    foundInCatalog: false,
    isUnknown: true,
    sourceLabel: `Foto ${sourceType} • Produk Luar Katalog`,
    barcode: null,
    capturedImageUrl: imageDataUrl,
    product: {
      id: `photo-${Date.now()}`,
      name: displayName,
      brand: 'Produk Luar Katalog',
      category: predictedCat,
      size: 'Kemasan',
      sugarPerPack: 0, servingsPerPack: 1, sugarPerServing: 0,
      naturalSugar: 0, addedSugar: 0,
      calories: 0, fat: 0, satFat: 0, carbs: 0, protein: 0, sodium: 0,
      colorBg: '#FEF9EC', colorAccent: '#0B3B36', bottleType: 'bottle',
      imageUrl: imageDataUrl,
      summary: `Foto minuman dari ${sourceType} sudah diterima, tetapi barcode atau data gizi produk ini belum tercatat di database 49 produk Sugar Check!.`,
      servingNote: 'Cara cepat mengecek sendiri label belakang kemasanmu: lihat baris "Gula / Total Sugars" lalu kalikan dengan angka "Sajian per Kemasan" di bagian atas tabel. Jika totalnya > 15g berarti Merah (Tinggi Gula) dan sebaiknya dibatasi.',
      sugarTypeNote: 'Jika kemasanmu berbahasa asing, kamu juga bisa menempelkan teks tabel gizinya di tab "Input Teks Label Asing" agar Gulu terjemahkan otomatis.'
    },
    translatedTerms: []
  });
}

async function handleManualBarcodeSubmit(event) {
  event.preventDefault();
  const input = document.getElementById('live-barcode-input');
  const code = (input?.value || '').trim().replace(/\s+/g, '');
  if (!code) {
    showToast('Masukkan angka barcode terlebih dahulu.', 'error');
    return;
  }
  const snapshot = appState.cameraRunning ? captureCurrentVideoFrame() : null;
  await stopLiveCamera();
  await lookupBarcodeAndSendToGulu(code, snapshot, 'Input Barcode');
}

function handleManualPhotoUpload(event) {
  const file = event.target.files && event.target.files[0];
  if (!file) return;
  appState.manualPhotoBarcode = null;
  const statusEl = document.getElementById('photo-barcode-status');
  if (statusEl) { statusEl.classList.add('hidden'); statusEl.textContent = ''; }

  readImageAsResizedDataUrl(file, 520, (dataUrl) => {
    appState.manualPhotoDataUrl = dataUrl;
    const prev = document.getElementById('manual-photo-preview');
    const ph = document.getElementById('manual-photo-placeholder');
    if (prev) { prev.src = dataUrl; prev.classList.remove('hidden'); }
    ph?.classList.add('hidden');
  });

  if (typeof window.Html5Qrcode !== 'undefined') {
    try {
      const fileScanner = new window.Html5Qrcode('qr-file-temp');
      fileScanner.scanFile(file, false)
        .then(decoded => {
          appState.manualPhotoBarcode = decoded;
          if (statusEl) {
            statusEl.textContent = `Barcode terdeteksi dari foto: ${decoded}`;
            statusEl.classList.remove('hidden');
          }
          showToast(`Barcode ${decoded} terdeteksi di foto!`);
        })
        .catch(() => {
          if (statusEl) {
            statusEl.textContent = 'Foto tersimpan. Klik tombol "Analisis & Terjemahkan di Gulu AI" di bawah.';
            statusEl.classList.remove('hidden');
          }
        });
    } catch (err) {}
  }
}

// Pencocokan Barcode 2 Lapis (Lokal 49 Produk -> Open Food Facts REST API -> Penjelasan & Rekomendasi)
async function lookupBarcodeAndSendToGulu(barcode, capturedImageUrl = null, sourceType = 'Kamera') {
  const cleanCode = String(barcode || '').trim();
  const localBarcodeMatch = PRODUCTS.find(p => Array.isArray(p.barcodes) && p.barcodes.includes(cleanCode)) || null;

  // LAPIS 1 (LOKAL-FIRST): Cek katalog 200 produk Sugar Check! secara instan & bebas error offline
  if (localBarcodeMatch) {
    addRecentlyViewed(localBarcodeMatch.id);
    sendScanResultToGulu({
      foundInCatalog: true,
      sourceType: 'local',
      sourceName: 'Katalog Terverifikasi Sugar Check!',
      sourceUrl: null,
      sourceLabel: `Scan ${sourceType} • Katalog Sugar Check!`,
      barcode: cleanCode,
      capturedImageUrl: capturedImageUrl,
      product: {
        ...localBarcodeMatch,
        packagingDesc: getPackagingLabelId(localBarcodeMatch),
        per100ml: buildPer100mlFromProduct(localBarcodeMatch),
        imageUrl: capturedImageUrl || localBarcodeMatch.imageUrl || ''
      },
      translatedTerms: []
    });
    return;
  }

  // LAPIS 2 (SEKUNDER / OPSIONAL): Cek Open Food Facts jika barcode belum ada di katalog lokal
  showToast(`Barcode ${cleanCode} belum ada di katalog lokal, mengecek Open Food Facts...`, 'info');
  let offProductData = null;
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5500);
    const res = await fetch(`https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(cleanCode)}.json`, {
      signal: controller.signal
    });
    clearTimeout(timer);
    if (res.ok) {
      const data = await res.json();
      if (data && data.status === 1 && data.product) {
        offProductData = data.product;
      }
    }
  } catch (err) {
    // Offline atau timeout -> lanjut otomatis ke fallback katalog lokal
  }

  if (offProductData) {
    const prod = offProductData;
    const n = prod.nutriments || {};
    const offName = (prod.product_name_id || prod.product_name || prod.product_name_en || prod.generic_name_id || prod.generic_name || '').trim();
    const offBrand = (prod.brands || '').split(',')[0].trim();
    const localMatch = localBarcodeMatch || matchOffProductToLocalCatalog(offName, offBrand);

    const name = offName || (localMatch ? localMatch.name : `Minuman Kemasan (${cleanCode})`);
    const brand = offBrand || (localMatch ? localMatch.brand : 'Merek Luar Katalog');
    const manufacturer = (prod.brand_owner || prod.manufacturing_places || (localMatch && localMatch.manufacturer) || prod.brands || brand).trim();
    const ingredients = (prod.ingredients_text_id || prod.ingredients_text_en || prod.ingredients_text || (localMatch && localMatch.ingredients) || '').trim();
    const packagingDesc = (prod.packaging_text_id || prod.packaging_text || prod.packaging || '').trim();
    const qtyStr = (prod.quantity || (localMatch ? localMatch.size : '') || '250 ml').trim();
    const volMatch = String(qtyStr).match(/(\d+(?:[.,]\d+)?)\s*(ml|l|g)/i);
    let volNum = localMatch ? Number(localMatch.volumeMl) : 250;
    if (volMatch) {
      const parsedVol = parseFloat(volMatch[1].replace(',', '.'));
      volNum = volMatch[2].toLowerCase() === 'l' ? Math.round(parsedVol * 1000) : parsedVol;
    }
    const factor = volNum / 100;

    // Ekstrak nilai gizi per 100 ml secara presisi dari Open Food Facts
    const hasSugar100 = n.sugars_100g !== undefined && n.sugars_100g !== null && n.sugars_100g !== '';
    const hasSugarServ = n.sugars_serving !== undefined && n.sugars_serving !== null && n.sugars_serving !== '';
    const hasCal100 = (n['energy-kcal_100g'] !== undefined && n['energy-kcal_100g'] !== null) || (n.energy_100g !== undefined && n.energy_100g !== null);
    const hasCalServ = n['energy-kcal_serving'] !== undefined && n['energy-kcal_serving'] !== null;

    const cal100 = n['energy-kcal_100g'] !== undefined ? Number(n['energy-kcal_100g']) : (n.energy_100g !== undefined ? Number(n.energy_100g) / 4.184 : (hasCalServ ? Number(n['energy-kcal_serving']) / factor : 0));
    const sugar100 = hasSugar100 ? Number(n.sugars_100g) : (hasSugarServ ? Number(n.sugars_serving) / factor : (n.sugars !== undefined ? Number(n.sugars) : 0));
    const carbs100 = n.carbohydrates_100g !== undefined ? Number(n.carbohydrates_100g) : (n.carbohydrates_serving !== undefined ? Number(n.carbohydrates_serving) / factor : 0);
    const fat100 = n.fat_100g !== undefined ? Number(n.fat_100g) : (n.fat_serving !== undefined ? Number(n.fat_serving) / factor : 0);
    const satFat100 = n['saturated-fat_100g'] !== undefined ? Number(n['saturated-fat_100g']) : (n['saturated-fat_serving'] !== undefined ? Number(n['saturated-fat_serving']) / factor : 0);
    const protein100 = n.proteins_100g !== undefined ? Number(n.proteins_100g) : (n.proteins_serving !== undefined ? Number(n.proteins_serving) / factor : 0);
    const sodium100Mg = (n.sodium_100g !== undefined ? Number(n.sodium_100g) : (n.sodium_serving !== undefined ? Number(n.sodium_serving) / factor : 0)) * 1000;

    // Hitung total per kemasan dengan presisi 1 desimal (misal 7,5 × 3,5 = 26,3g)
    const sugarTotal = roundOneDec(hasSugar100 ? sugar100 * factor : (hasSugarServ ? Number(n.sugars_serving) : sugar100 * factor));
    const caloriesTotal = roundOneDec(hasCal100 ? cal100 * factor : (hasCalServ ? Number(n['energy-kcal_serving']) : cal100 * factor));
    const carbsTotal = roundOneDec(n.carbohydrates_100g !== undefined ? carbs100 * factor : (n.carbohydrates_serving !== undefined ? Number(n.carbohydrates_serving) : 0));
    const fatTotal = roundOneDec(n.fat_100g !== undefined ? fat100 * factor : (n.fat_serving !== undefined ? Number(n.fat_serving) : 0));
    const satFatTotal = roundOneDec(n['saturated-fat_100g'] !== undefined ? satFat100 * factor : (n['saturated-fat_serving'] !== undefined ? Number(n['saturated-fat_serving']) : 0));
    const proteinTotal = roundOneDec(n.proteins_100g !== undefined ? protein100 * factor : (n.proteins_serving !== undefined ? Number(n.proteins_serving) : 0));
    const sodiumTotal = Math.round(n.sodium_100g !== undefined ? sodium100Mg * factor : ((Number(n.sodium_serving) || 0) * 1000));

    const hasOffNutrition = Boolean(hasSugar100 || hasSugarServ || hasCal100 || hasCalServ || sugarTotal > 0 || caloriesTotal > 0 || carbsTotal > 0 || fatTotal > 0 || proteinTotal > 0);
    const predictedCategory = localMatch ? localMatch.category : predictCategoryFromText(`${name} ${brand} ${prod.categories || ''}`);
    const offUrl = `https://world.openfoodfacts.org/product/${encodeURIComponent(cleanCode)}`;

    if (hasOffNutrition) {
      if (localMatch) addRecentlyViewed(localMatch.id);
      const isNaturalCat = predictedCategory === 'Milk' || predictedCategory === 'Ice Coconut';
      const natSugar = localMatch && localMatch.addedSugar === 0 ? sugarTotal : (isNaturalCat ? roundOneDec(Math.min(sugarTotal, 10)) : 0);
      const addSugar = roundOneDec(Math.max(sugarTotal - natSugar, 0));
      const servings = localMatch ? localMatch.servingsPerPack : 1;

      sendScanResultToGulu({
        foundInCatalog: Boolean(localMatch),
        hasOffNutrition: true,
        sourceType: 'openfoodfacts',
        sourceName: 'Open Food Facts Indonesia',
        sourceUrl: offUrl,
        sourceLabel: `Scan ${sourceType} • Open Food Facts (Live)`,
        barcode: cleanCode,
        capturedImageUrl: capturedImageUrl || prod.image_front_small_url || prod.image_url || null,
        product: {
          id: localMatch ? localMatch.id : `ext-${cleanCode}`,
          name,
          brand,
          manufacturer,
          ingredients,
          packagingDesc: packagingDesc || (localMatch ? getPackagingLabelId(localMatch) : 'botol plastik'),
          category: predictedCategory,
          packagingType: localMatch ? localMatch.packagingType : 'rtd',
          size: qtyStr,
          volumeMl: volNum,
          sugarPerPack: sugarTotal,
          servingsPerPack: servings,
          sugarPerServing: roundOneDec(sugarTotal / Math.max(1, servings)),
          sugarPer100ml: roundOneDec(sugar100),
          naturalSugar: natSugar,
          addedSugar: addSugar,
          sweetenerType: localMatch ? localMatch.sweetenerType : (sugarTotal === 0 ? 'tanpa_pemanis' : 'gula_tambahan'),
          calories: caloriesTotal,
          fat: fatTotal,
          satFat: satFatTotal,
          carbs: carbsTotal,
          protein: proteinTotal,
          sodium: sodiumTotal,
          per100ml: {
            calories: roundOneDec(cal100),
            carbs: roundOneDec(carbs100),
            sugar: roundOneDec(sugar100),
            fat: roundOneDec(fat100),
            protein: roundOneDec(protein100),
            sodiumMg: Math.round(sodium100Mg)
          },
          colorBg: localMatch ? localMatch.colorBg : '#F4F7F5',
          colorAccent: localMatch ? localMatch.colorAccent : '#0B3B36',
          bottleType: localMatch ? localMatch.bottleType : 'bottle',
          imageUrl: capturedImageUrl || prod.image_front_small_url || prod.image_url || '',
          summary: `Data gizi diambil secara live dari Open Food Facts untuk ${name} (${qtyStr}).`,
          servingNote: `Berdasarkan nilai gizi per 100 ml (${formatNumId(sugar100)}g gula & ~${formatNumId(cal100)} kkal), total 1 kemasan (${qtyStr}) setara ${formatNumId(sugarTotal)}g gula (≈ ${toTeaspoons(sugarTotal)} sendok teh) dan ${formatNumId(caloriesTotal)} kkal.`,
          sugarTypeNote: ingredients
            ? (analyzeSugarPositionInIngredients(ingredients) || 'Periksa daftar komposisi di atas untuk memastikan sumber gula tambahannya.')
            : (localMatch ? localMatch.sugarTypeNote : 'Periksa daftar komposisi pada kemasan untuk memastikan porsi gula tambahannya.')
        },
        translatedTerms: []
      });
      return;
    }

    // Open Food Facts menemukan nama/komposisi produk, tetapi data nutrisinya kosong:
    // Jika cocok dengan katalog lokal 200 produk -> gabungkan metadata live OFF + gizi terverifikasi lokal!
    if (localMatch) {
      addRecentlyViewed(localMatch.id);
      sendScanResultToGulu({
        foundInCatalog: true,
        hasOffNutrition: false,
        sourceType: 'hybrid',
        sourceName: 'Open Food Facts + Database Sugar Check!',
        sourceUrl: offUrl,
        sourceLabel: `Scan ${sourceType} • Open Food Facts + Database Sugar Check!`,
        barcode: cleanCode,
        capturedImageUrl: capturedImageUrl || prod.image_front_small_url || prod.image_url || null,
        product: {
          ...localMatch,
          name: offName || localMatch.name,
          brand: offBrand || localMatch.brand,
          manufacturer: manufacturer || localMatch.manufacturer,
          ingredients: ingredients || localMatch.ingredients,
          packagingDesc: packagingDesc || getPackagingLabelId(localMatch),
          per100ml: buildPer100mlFromProduct(localMatch),
          imageUrl: capturedImageUrl || prod.image_front_small_url || prod.image_url || ''
        },
        translatedTerms: []
      });
      return;
    }

    // Produk luar katalog yang benar-benar belum ada nutrisinya di OFF -> jujur tanpa 0g palsu, tapi tetap tampilkan Informasi Produk
    sendScanResultToGulu({
      foundInCatalog: false,
      isUnknown: true,
      missingExternalNutrition: true,
      hasOffNutrition: false,
      sourceType: 'openfoodfacts',
      sourceName: 'Open Food Facts Indonesia',
      sourceUrl: offUrl,
      sourceLabel: `Scan ${sourceType} • Open Food Facts (Data Gizi Belum Lengkap)`,
      barcode: cleanCode,
      capturedImageUrl: capturedImageUrl || prod.image_front_small_url || prod.image_url || null,
      product: {
        id: `ext-${cleanCode}`,
        name,
        brand,
        manufacturer,
        ingredients,
        packagingDesc: packagingDesc || 'kemasan',
        category: predictedCategory,
        size: qtyStr,
        volumeMl: volNum,
        sugarPerPack: 0,
        servingsPerPack: 1,
        sugarPerServing: 0,
        naturalSugar: 0,
        addedSugar: 0,
        calories: 0, fat: 0, satFat: 0, carbs: 0, protein: 0, sodium: 0,
        colorBg: '#F4F7F5', colorAccent: '#0B3B36', bottleType: 'bottle',
        imageUrl: capturedImageUrl || prod.image_front_small_url || prod.image_url || '',
        summary: `Produk "${name}" (${brand}) ditemukan di Open Food Facts, tetapi data tabel nilai gizinya belum terisi di database tersebut. Supaya tetap akurat, Gulu tidak menampilkan angka 0g palsu.`,
        servingNote: 'Kamu bisa cek cepat langsung di tabel Informasi Nilai Gizi belakang kemasan dengan rumus: Gula Total × Jumlah Sajian per Kemasan.',
        sugarTypeNote: 'Lihat daftar komposisi di atas atau tempel teks label di tab Teks Label Asing untuk analisis instan.'
      },
      translatedTerms: []
    });
    return;
  }

  // FALLBACK LOKAL (Mode Offline / Barcode belum tersedia di Open Food Facts): Cek katalog 200 produk
  if (localBarcodeMatch) {
    addRecentlyViewed(localBarcodeMatch.id);
    sendScanResultToGulu({
      foundInCatalog: true,
      sourceType: 'local',
      sourceName: 'Database Terverifikasi Sugar Check! (Mode Lokal)',
      sourceUrl: null,
      sourceLabel: `Scan ${sourceType} • Database Sugar Check!`,
      barcode: cleanCode,
      capturedImageUrl: capturedImageUrl,
      product: {
        ...localBarcodeMatch,
        packagingDesc: getPackagingLabelId(localBarcodeMatch),
        per100ml: buildPer100mlFromProduct(localBarcodeMatch),
        imageUrl: capturedImageUrl || localBarcodeMatch.imageUrl || ''
      },
      translatedTerms: []
    });
    return;
  }

  // Kondisi produk tidak ada di Open Food Facts maupun katalog lokal -> jujur tanpa 0g palsu + 5 rekomendasi
  sendScanResultToGulu({
    foundInCatalog: false,
    isUnknown: true,
    sourceType: 'unknown',
    sourceName: 'Produk Luar Katalog',
    sourceUrl: null,
    sourceLabel: `Scan ${sourceType} • Produk Luar Katalog`,
    barcode: cleanCode,
    capturedImageUrl: capturedImageUrl,
    product: {
      id: `unknown-${cleanCode}`,
      name: `Produk Kemasan (Kode ${cleanCode})`,
      brand: 'Belum Terdaftar di Database',
      manufacturer: 'Belum teridentifikasi',
      ingredients: '',
      packagingDesc: 'kemasan',
      category: 'Teh',
      size: 'Kemasan',
      sugarPerPack: 0, servingsPerPack: 1, sugarPerServing: 0,
      naturalSugar: 0, addedSugar: 0,
      calories: 0, fat: 0, satFat: 0, carbs: 0, protein: 0, sodium: 0,
      colorBg: '#FEF9EC', colorAccent: '#CA8A04', bottleType: 'bottle',
      imageUrl: capturedImageUrl,
      summary: `Kode barcode ${cleanCode} berhasil terbaca, tetapi produk ini belum terdaftar dalam database Open Food Facts maupun Sugar Check!.`,
      servingNote: 'Cara cek manual: lihat baris "Gula / Total Sugars" di tabel gizi belakang kemasan, lalu kalikan dengan jumlah "Sajian per Kemasan" (Gula Total × Jumlah Sajian). Jika hasilnya ≤ 5g masuk kategori Hijau (aman), 6–15g Kuning (sedang), dan > 15g Merah (tinggi gula).',
      sugarTypeNote: 'Supaya pilihanmu tetap aman hari ini, Gulu siapkan 5 rekomendasi minuman rendah gula yang sudah terverifikasi di bawah ini.'
    },
    translatedTerms: []
  });
}

// Parser & Translator Multi-Bahasa untuk Label Kemasan Asing (Inggris, Jepang, Korea, Mandarin, Indonesia)
function predictCategoryFromText(text) {
  const t = String(text || '').toLowerCase();
  if (/kopi|coffee|espresso|latte|cappuccino|americano|mocha|커피|コーヒー/.test(t) && !/matcha/.test(t)) return 'Kopi';
  if (/teh|tea|matcha|ocha|oolong|jasmine|茶|녹차|홍차/.test(t)) return 'Teh';
  if (/susu|milk|soy|oat|almond|dairy|牛乳|ミルク|우유|奶/.test(t)) return 'Milk';
  if (/yogurt|yoghurt|probiot|yakult|ヨーグルト|요거트/.test(t)) return 'Yogurt';
  if (/kelapa|coconut|coco|ココナッツ|코코넛/.test(t)) return 'Ice Coconut';
  if (/jus|juice|orange|apple|guava|buah|fruit|ジュース|주스|果汁/.test(t)) return 'Juice';
  if (/soda|cola|energy|sparkling|carbonated|sprite|fanta|pepsi|炭酸|탄산/.test(t)) return 'Soda';
  return 'Teh';
}

function detectLabelLanguage(text) {
  if (/[\u3040-\u30ff]/.test(text) || /エネルギー|脂質|糖類|食塩相当量|たんぱく質/.test(text)) return 'Bahasa Jepang (日本語)';
  if (/[\uac00-\ud7af]/.test(text) || /열량|당류|지방|나트륨|단백질/.test(text)) return 'Bahasa Korea (한국어)';
  if (/热量|碳水化合物|蛋白质|脂肪|钠/.test(text)) return 'Bahasa Mandarin (中文)';
  if (/nutrition facts|calories|total sugars|total fat|sodium|serving size/i.test(text)) return 'Bahasa Inggris (English)';
  return 'Bahasa Indonesia';
}

function parseAndTranslateNutritionLabel(rawText, productNameInput = '', forcedCategory = null) {
  const txt = String(rawText || '');
  const lang = detectLabelLanguage(txt);
  const translatedTerms = [];

  const extractVal = (regexList, foreignLabelDefault, indoLabel, unit) => {
    for (const [re, termName] of regexList) {
      const m = txt.match(re);
      if (m && m[1]) {
        const val = parseFloat(m[1].replace(',', '.'));
        if (!isNaN(val)) {
          translatedTerms.push({ foreign: termName || foreignLabelDefault, indo: indoLabel, value: `${val} ${unit}` });
          return val;
        }
      }
    }
    return null;
  };

  const calories = extractVal([[/(?:calories|energy|energi|kalori|エネルギー|열량|칼로리|热量)[^0-9]{0,16}(\d+(?:[.,]\d+)?)/i, 'Calories / エネルギー / 열량']], 'Calories', 'Energi / Kalori', 'kkal');
  const sugar = extractVal([[/(?:total\s*sugars?|sugars?|gula\s*total|gula|糖類|糖質|당류|总糖|糖)[^0-9]{0,16}(\d+(?:[.,]\d+)?)/i, 'Total Sugars / 糖類 / 당류']], 'Total Sugars', 'Gula Total', 'g');
  const addedSugar = extractVal([[/(?:added\s*sugars?|gula\s*tambahan)[^0-9]{0,16}(\d+(?:[.,]\d+)?)/i, 'Added Sugars']], 'Added Sugars', 'Gula Tambahan', 'g');
  const fat = extractVal([[/(?:total\s*fat|lemak\s*total|lemak|脂質|지방|脂肪)[^0-9]{0,16}(\d+(?:[.,]\d+)?)/i, 'Total Fat / 脂質 / 지방']], 'Total Fat', 'Lemak Total', 'g');
  const satFat = extractVal([[/(?:saturated\s*fat|lemak\s*jenuh|飽和脂肪酸|포화지방|饱和脂肪)[^0-9]{0,16}(\d+(?:[.,]\d+)?)/i, 'Saturated Fat / 飽和脂肪酸 / 포화지방']], 'Saturated Fat', 'Lemak Jenuh', 'g');
  const carbs = extractVal([[/(?:total\s*carbohydrates?|carbohydrates?|karbohidrat|炭水化物|탄수화물|碳水化合物)[^0-9]{0,16}(\d+(?:[.,]\d+)?)/i, 'Carbohydrate / 炭水化物 / 탄수화물']], 'Carbohydrate', 'Karbohidrat Total', 'g');
  const protein = extractVal([[/(?:proteins?|たんぱく質|단백질|蛋白质)[^0-9]{0,16}(\d+(?:[.,]\d+)?)/i, 'Protein / たんぱく質 / 단백질']], 'Protein', 'Protein', 'g');
  const sodium = extractVal([[/(?:sodium|natrium|ナトリウム|나트륨|钠)[^0-9]{0,16}(\d+(?:[.,]\d+)?)/i, 'Sodium / ナトリウム / 나트륨']], 'Sodium', 'Natrium (Garam)', 'mg');

  const volMatch = txt.match(/(\d+(?:[.,]\d+)?)\s*(ml|g)\b/i);
  const size = volMatch ? `${volMatch[1]} ${volMatch[2].toLowerCase()}` : '250 ml';
  const predictedCategory = forcedCategory || predictCategoryFromText(`${productNameInput} ${txt}`);

  const finalSugar = sugar !== null ? Math.round(sugar) : 18;
  const finalCalories = calories !== null ? Math.round(calories) : Math.round(finalSugar * 4 + (fat || 2) * 9);
  const finalAdded = addedSugar !== null ? Math.round(addedSugar) : (predictedCategory === 'Milk' ? Math.max(finalSugar - 10, 0) : finalSugar);
  const finalNatural = Math.max(finalSugar - finalAdded, 0);

  return {
    language: lang,
    translatedTerms,
    product: {
      id: `manual-${Date.now()}`,
      name: productNameInput || `Produk Kemasan (${predictedCategory})`,
      brand: lang !== 'Bahasa Indonesia' ? `Impor • ${lang.split(' ')[1] || 'Asing'}` : 'Produk Luar Katalog',
      category: predictedCategory,
      size,
      sugarPerPack: finalSugar,
      servingsPerPack: 1,
      sugarPerServing: finalSugar,
      naturalSugar: finalNatural,
      addedSugar: finalAdded,
      calories: finalCalories,
      fat: fat !== null ? fat : 0,
      satFat: satFat !== null ? satFat : 0,
      carbs: carbs !== null ? Math.round(carbs) : Math.round(finalSugar + 2),
      protein: protein !== null ? protein : 0,
      sodium: sodium !== null ? Math.round(sodium) : 60,
      colorBg: '#FEF9EC',
      colorAccent: '#0B3B36',
      bottleType: 'bottle',
      summary: lang !== 'Bahasa Indonesia'
        ? `Label kemasan berbahasa ${lang} berhasil diterjemahkan ke Bahasa Indonesia dan diprediksi masuk kategori ${predictedCategory}.`
        : `Label kemasan luar katalog berhasil dianalisis dan diprediksi masuk kategori ${predictedCategory}.`,
      servingNote: `Berdasarkan tabel label kemasan (${size}), total gulanya adalah ${finalSugar}g (≈ ${toTeaspoons(finalSugar)} sendok teh) dengan energi ${finalCalories} kkal.`,
      sugarTypeNote: `Estimasi komposisi gula: ${finalNatural}g gula alami dan ${finalAdded}g gula tambahan.`
    }
  };
}

async function analyzeManualPhotoToGulu() {
  if (appState.manualPhotoBarcode) {
    const code = appState.manualPhotoBarcode;
    const img = appState.manualPhotoDataUrl;
    appState.manualPhotoBarcode = null;
    await lookupBarcodeAndSendToGulu(code, img, 'Foto Manual');
    return;
  }

  const nameInput = (document.getElementById('manual-product-name')?.value || '').trim();
  const labelText = (document.getElementById('manual-label-text')?.value || '').trim();

  if (!appState.manualPhotoDataUrl && !nameInput && !labelText) {
    showToast('Upload foto kemasan atau ketik isi tabel gizi terlebih dahulu.', 'error');
    return;
  }

  if (appState.manualPhotoDataUrl && !labelText) {
    sendCapturedPhotoDirectlyToGulu(appState.manualPhotoDataUrl, nameInput, 'Foto Manual');
    return;
  }

  const parsed = parseAndTranslateNutritionLabel(labelText, nameInput);
  sendScanResultToGulu({
    foundInCatalog: false,
    sourceLabel: `Label Manual • ${parsed.language}`,
    barcode: null,
    detectedLanguage: parsed.language,
    capturedImageUrl: appState.manualPhotoDataUrl,
    product: { ...parsed.product, imageUrl: appState.manualPhotoDataUrl },
    translatedTerms: parsed.translatedTerms
  });
}

function runForeignLabelSample(sampleId) {
  const sample = FOREIGN_LABEL_SAMPLES.find(s => s.id === sampleId);
  if (!sample) return;
  const parsed = parseAndTranslateNutritionLabel(sample.rawLabelText, sample.productName, sample.predictedCategory);
  sendScanResultToGulu({
    foundInCatalog: false,
    sourceLabel: `Translasi Label Asing • ${sample.language}`,
    barcode: null,
    detectedLanguage: sample.language,
    rawForeignText: sample.rawLabelText,
    capturedImageUrl: null,
    product: parsed.product,
    translatedTerms: parsed.translatedTerms
  });
}

function runCatalogScanToGulu() {
  const select = document.getElementById('scan-sample-select');
  const p = getProductById(select?.value || 'teh-pucuk-melati');
  if (!p) return;
  addRecentlyViewed(p.id);
  sendScanResultToGulu({
    foundInCatalog: true,
    sourceLabel: 'Hasil Scan Katalog Sugar Check!',
    barcode: (p.barcodes && p.barcodes[0]) || null,
    capturedImageUrl: null,
    product: { ...p },
    translatedTerms: []
  });
}

// Helper Alasan Spesifik Kenapa Produk Rekomendasi Rendah Gula Cocok
function buildRecommendationReason(recProduct, sourceProduct, isUnknownSource) {
  const reasons = [];
  if (recProduct.sugarPerPack === 0) {
    reasons.push('0g gula total & 0g gula tambahan (aman penuh untuk batas harian 50g)');
  } else {
    reasons.push(`hanya ${recProduct.sugarPerPack}g gula (≈ ${toTeaspoons(recProduct.sugarPerPack)} sdt, level Hijau)`);
  }

  if (!isUnknownSource && sourceProduct && sourceProduct.sugarPerPack > recProduct.sugarPerPack) {
    const saved = sourceProduct.sugarPerPack - recProduct.sugarPerPack;
    reasons.push(`menghemat ${saved}g gula (≈ ${toTeaspoons(saved)} sdt) dibanding ${sourceProduct.name}`);
  } else if (recProduct.addedSugar === 0) {
    reasons.push('bebas gula pasir tambahan (0g gula tambahan)');
  }

  if (sourceProduct && recProduct.category === sourceProduct.category) {
    reasons.push(`tetap di kategori ${recProduct.category} sehingga selera rasanya tetap cocok`);
  } else {
    reasons.push(`rendah kalori (${recProduct.calories} kkal) untuk hidrasi sehat harian`);
  }

  return reasons.slice(0, 3).join(', ') + '.';
}

// =========================================================================

// =========================================================================
// 8. AI GULU: COMPUTER VISION QUALITY CHECK, ANTI-0G PALSU, REKOMENDASI
//    KATEGORI SAMA DI BAWAH PRODUK DI-SCAN, 4 SKILL & LINK RUJUKAN KONDISIONAL
// =========================================================================
function cosineSimilarity7D(vecA, vecB) {
  if (!Array.isArray(vecA) || !Array.isArray(vecB) || vecA.length !== vecB.length) return 0;
  let dot = 0, normA = 0, normB = 0;
  for (let i = 0; i < vecA.length; i++) {
    dot += vecA[i] * vecB[i];
    normA += vecA[i] * vecA[i];
    normB += vecB[i] * vecB[i];
  }
  return (normA && normB) ? dot / (Math.sqrt(normA) * Math.sqrt(normB)) : 0;
}

// Computer Vision Ringan di Browser: cek ketajaman (blur), kecerahan (gelap), dan rasio bentuk kemasan
function analyzePhotoQualityCV(dataUrl) {
  return new Promise((resolve) => {
    if (!dataUrl || !String(dataUrl).startsWith('data:image')) {
      resolve(null);
      return;
    }
    const img = new Image();
    img.onload = () => {
      try {
        const w = 160;
        const h = Math.max(80, Math.round((img.height / Math.max(img.width, 1)) * w));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, w, h);
        const data = ctx.getImageData(0, 0, w, h).data;

        let lumSum = 0;
        const gray = new Float32Array(w * h);
        for (let i = 0, p = 0; i < data.length; i += 4, p++) {
          const l = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
          gray[p] = l;
          lumSum += l;
        }
        const meanBrightness = lumSum / (w * h);

        // Hitung skor ketajaman lewat gradien piksel (Laplacian approximation)
        let edgeSum = 0;
        let edgeCount = 0;
        for (let y = 1; y < h - 1; y++) {
          for (let x = 1; x < w - 1; x++) {
            const c = gray[y * w + x];
            const lap = Math.abs(4 * c - gray[(y - 1) * w + x] - gray[(y + 1) * w + x] - gray[y * w + (x - 1)] - gray[y * w + (x + 1)]);
            edgeSum += lap;
            edgeCount++;
          }
        }
        const sharpness = edgeCount ? edgeSum / edgeCount : 0;
        const aspect = img.width / Math.max(img.height, 1);
        const shapeGuess = aspect < 0.68 ? 'Botol / Kemasan Tinggi' : (aspect > 1.28 ? 'Saset / Kemasan Lebar' : 'Kotak / Kardus / Kaleng');
        const isTooDark = meanBrightness < 52;
        const isBlurry = sharpness < 8.5;

        resolve({
          brightness: Math.round(meanBrightness),
          sharpness: Number(sharpness.toFixed(1)),
          aspectRatio: Number(aspect.toFixed(2)),
          shapeGuess,
          isTooDark,
          isBlurry,
          needsRetake: isTooDark || isBlurry
        });
      } catch (err) {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = dataUrl;
  });
}

// Rekomendasi Pintar Sesuai Kesepakatan:
// - Kategori SAMA & kadar gula STRICTLY DI BAWAH produk yang di-scan (sugarPerPack < sourceSugar)
// - Jika produk di-scan sudah aman (<= 5g): fokus penjelasan aman, hanya tawarkan opsi lebih baik jika ada
//   (misal 0g pemanis buatan -> 0g tawar alami; atau 1-5g -> 0g tawar alami di kategori sama)
function getSmartScanRecommendations(sourceProduct, isUnknown = false, maxCount = 5) {
  if (!sourceProduct) return [];
  const targetCount = Math.max(1, maxCount || 5);
  const cat = sourceProduct.category || 'Teh';
  const excludeId = sourceProduct.id;
  const srcVec = sourceProduct.featureVector7D;

  const scoreSort = (arr) => [...arr].sort((a, b) => {
    if (a.sugarPerPack !== b.sugarPerPack) return a.sugarPerPack - b.sugarPerPack;
    if (srcVec && a.featureVector7D && b.featureVector7D) {
      return cosineSimilarity7D(srcVec, b.featureVector7D) - cosineSimilarity7D(srcVec, a.featureVector7D);
    }
    return a.calories - b.calories;
  });

  const picked = [];
  const pushUnique = (list, n) => {
    let rem = n;
    for (const item of list) {
      if (picked.length >= targetCount || rem <= 0) break;
      if (!picked.some(x => x.id === item.id)) {
        picked.push(item);
        rem--;
      }
    }
  };

  // Produk luar katalog yang datanya kosong -> 5 produk rendah gula (utamakan kategori sama)
  if (isUnknown) {
    const sameLow = scoreSort(PRODUCTS.filter(p => p.id !== excludeId && p.category === cat && p.sugarPerPack <= 5));
    const otherLow = scoreSort(PRODUCTS.filter(p => p.id !== excludeId && p.category !== cat && p.sugarPerPack <= 5));
    pushUnique(sameLow, targetCount);
    pushUnique(otherLow, targetCount - picked.length);
    return picked.slice(0, targetCount);
  }

  const srcSugar = Number(sourceProduct.sugarPerPack) || 0;

  // Jika produk di-scan sudah 0g:
  if (srcSugar === 0) {
    const naturalSame = scoreSort(PRODUCTS.filter(p => p.id !== excludeId && p.category === cat && p.sugarPerPack === 0 && p.sweetenerType === 'tanpa_pemanis'));
    const naturalOther = scoreSort(PRODUCTS.filter(p => p.id !== excludeId && p.category !== cat && p.sugarPerPack === 0 && p.sweetenerType === 'tanpa_pemanis'));
    pushUnique(naturalSame, targetCount);
    pushUnique(naturalOther, targetCount - picked.length);
    return picked.slice(0, targetCount);
  }

  // Untuk semua produk dengan gula > 0g:
  // STRICT: semua 5 rekomendasi HARUS di bawah gula produk yang di-scan (p.sugarPerPack < srcSugar)
  // Prioritas 1: Kategori SAMA dengan gula < srcSugar (campuran Rendah, Sedang, dan Tinggi-di-bawah-scan bila ada)
  const lowerSameCat = PRODUCTS.filter(p => p.id !== excludeId && p.category === cat && p.sugarPerPack < srcSugar);
  const lowSame = scoreSort(lowerSameCat.filter(p => p.sugarLevel === 'Rendah'));
  const medSame = scoreSort(lowerSameCat.filter(p => p.sugarLevel === 'Sedang'));
  const highSame = scoreSort(lowerSameCat.filter(p => p.sugarLevel === 'Tinggi'));

  pushUnique(lowSame, 2);
  pushUnique(medSame, 2);
  if (srcSugar > 15) pushUnique(highSame, 1);
  pushUnique(scoreSort(lowerSameCat), targetCount - picked.length);

  // Prioritas 2: Jika kategori sama punya < 5 produk di bawah srcSugar, lengkapi hingga tepat 5
  // dari kategori lain yang JUGA strictly < srcSugar (diutamakan rendah gula <= 5g dulu)
  if (picked.length < targetCount) {
    const otherLowerLow = scoreSort(PRODUCTS.filter(p => p.id !== excludeId && p.category !== cat && p.sugarPerPack < srcSugar && p.sugarPerPack <= 5));
    const otherLowerAny = scoreSort(PRODUCTS.filter(p => p.id !== excludeId && p.category !== cat && p.sugarPerPack < srcSugar));
    pushUnique(otherLowerLow, targetCount - picked.length);
    pushUnique(otherLowerAny, targetCount - picked.length);
  }

  return picked.slice(0, targetCount);
}

function buildSmartSwapReason(recProduct, sourceProduct, isUnknownSource) {
  const parts = [];
  if (recProduct.sugarPerPack === 0) {
    parts.push(recProduct.sweetenerType === 'pemanis_non_kalori'
      ? '0g gula pasir (memakai pemanis non-kalori)'
      : '0g gula tawar alami tanpa pemanis buatan');
  } else {
    parts.push(`hanya ${recProduct.sugarPerPack}g gula (≈ ${toTeaspoons(recProduct.sugarPerPack)} sdt)`);
  }
  if (!isUnknownSource && sourceProduct && sourceProduct.sugarPerPack > recProduct.sugarPerPack) {
    const saved = roundOneDec(sourceProduct.sugarPerPack - recProduct.sugarPerPack);
    parts.push(`lebih hemat ${formatNumId(saved)}g gula (≈ ${toTeaspoons(saved)} sdt) dibanding ${sourceProduct.name}`);
  }
  if (sourceProduct && recProduct.category === sourceProduct.category) {
    parts.push(`masih satu kategori (${recProduct.category})`);
  }
  return parts.join(', ') + '.';
}

function getDailyCoachSummary() {
  const todayKey = getDateKey();
  const limit = getUserDailyLimit();
  const todayTotal = getDayTotalSugar(todayKey);
  updateSoundLimitDesc();
  if (typeof renderQuizAnalysis === 'function') renderQuizAnalysis();
  const remaining = Math.max(limit - todayTotal, 0);

  // Analisis 7 hari terakhir
  const last7Keys = [];
  for (let i = 0; i < 7; i++) last7Keys.push(getOffsetDateKey(-i));
  const allEntries = [];
  let overlimitDays = 0;
  last7Keys.forEach(dk => {
    const logs = getDayLog(dk);
    const total = getDayTotalSugar(dk);
    if (total >= limit) overlimitDays++;
    logs.forEach(item => allEntries.push({ ...item, dateKey: dk }));
  });

  // Cari minuman penyumbang gula terbesar & jam rawan minum manis
  const byName = {};
  const byBucket = { 'Pagi (05:00–10:59)': 0, 'Siang (11:00–14:59)': 0, 'Sore (15:00–18:59)': 0, 'Malam (19:00–04:59)': 0 };
  allEntries.forEach(e => {
    const g = Number(e.sugarPerPack) || 0;
    byName[e.name] = (byName[e.name] || 0) + g;
    const hr = parseInt(String(e.time || '12:00').split(':')[0], 10);
    if (hr >= 5 && hr < 11) byBucket['Pagi (05:00–10:59)'] += g;
    else if (hr >= 11 && hr < 15) byBucket['Siang (11:00–14:59)'] += g;
    else if (hr >= 15 && hr < 19) byBucket['Sore (15:00–18:59)'] += g;
    else byBucket['Malam (19:00–04:59)'] += g;
  });

  const topDrink = Object.entries(byName).sort((a, b) => b[1] - a[1])[0];
  const peakTime = Object.entries(byBucket).sort((a, b) => b[1] - a[1])[0];

  return { limit, todayTotal, remaining, overlimitDays, totalDrinks7d: allEntries.length, topDrink, peakTime };
}

function initChat() {
  const lowCount = PRODUCTS.filter(p => p.sugarPerPack <= 5).length;
  const coach = getDailyCoachSummary();
  appState.chatMessages = [
    {
      id: `msg-welcome-${Date.now()}`,
      sender: 'gulu',
      type: 'text',
      text: `Halo ${appState.user.name}! Aku **Gulu AI** — hari ini gulamu tercatat **${coach.todayTotal}g / ${coach.limit}g** (sisa **${coach.remaining}g**).\n\nTanya kadar gula, bandingkan minuman, atau klik ikon kamera di bawah buat scan kemasan ya!`,
      time: getCurrentTimeStr()
    }
  ];
  renderChatMessages();
  checkGuluBackendHealth();
}

function resetChat() {
  appState.guluContextMemory = { recentItems: [], lastTopic: null };
  saveSession();
  initChat();
  showToast('Obrolan & memori konteks Gulu dimulai ulang.', 'info');
}

function matchOffProductToLocalCatalog(offName, offBrand) {
  const combined = `${offBrand || ''} ${offName || ''}`.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!combined) return null;
  const tokens = new Set(combined.split(' ').filter(w => w.length >= 2));
  const stopWords = new Set(['minuman', 'drink', 'water', 'air', 'teh', 'tea', 'kopi', 'coffee', 'susu', 'milk', 'jus', 'juice', 'soda', 'botol', 'kaleng', 'kotak', 'sachet', 'saset', 'original', 'rasa', 'flavor', 'ml', 'gr', 'gram', 'pack']);

  let best = null;
  let bestScore = 0;

  PRODUCTS.forEach(p => {
    const pBrand = p.brand.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').trim();
    const pName = p.name.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').trim();
    const brandWords = pBrand.split(/\s+/).filter(w => w.length >= 3);
    const brandMatched = brandWords.length > 0 && brandWords.every(bw => tokens.has(bw));
    if (!brandMatched) return;

    let score = 8;
    if (pName.length >= 4 && combined.includes(pName)) score += 12;

    const pNameWords = pName.split(/\s+/).filter(w => w.length >= 3 && !stopWords.has(w));
    pNameWords.forEach(w => {
      if (tokens.has(w)) score += 4;
    });

    // Penalti kuat jika satu "zero/tawar/less sugar" dan yang lain tidak
    const offIsZero = /\b(zero|tawar|unsweetened|no sugar|tanpa gula|sugar free)\b/i.test(combined);
    const prodIsZero = p.sugarPerPack === 0;
    if (offIsZero !== prodIsZero) score -= 8;

    const offIsLess = /\b(less sugar|rendah gula|light|low sugar)\b/i.test(combined);
    const prodIsLess = /less sugar|low sugar|light/i.test(pName);
    if (offIsLess !== prodIsLess) score -= 5;

    if (score > bestScore && score >= 10) {
      bestScore = score;
      best = p;
    }
  });
  return best;
}


// =========================================================================
// MEMORI KONTEKS TERSTRUKTUR GULU AI (memori_sesi_gulu) — TWO-SOURCE GROUNDING
// =========================================================================
function buildGuluContextRecord(product, meta = {}) {
  const p = product || {};
  const isCatalog = Boolean(meta.foundInCatalog);
  const isUnknown = Boolean(meta.isUnknown || meta.missingExternalNutrition);
  const hasSugarVal = !isUnknown && p.sugarPerPack !== undefined && p.sugarPerPack !== null && p.sugarPerPack !== '' && !Number.isNaN(Number(p.sugarPerPack));
  const hasCalVal = !isUnknown && p.calories !== undefined && p.calories !== null && p.calories !== '' && !Number.isNaN(Number(p.calories));

  let dataStatus = 'lengkap';
  if (isUnknown || !hasSugarVal) {
    dataStatus = 'belum_lengkap';
  } else if (!isCatalog && (!p.ingredients || !hasCalVal || (meta.sourceType === 'openfoodfacts' && !meta.foundInCatalog))) {
    dataStatus = 'sebagian';
  }

  const sugarNum = hasSugarVal ? roundOneDec(Number(p.sugarPerPack)) : null;
  const calNum = hasCalVal ? roundOneDec(Number(p.calories)) : null;
  const evalMeta = hasSugarVal && typeof evaluateDrinkFrequencyAndAccuracy === 'function'
    ? evaluateDrinkFrequencyAndAccuracy(p, meta)
    : null;

  return {
    id: p.id || `scan-${Date.now()}`,
    name: p.name || 'Minuman Kemasan',
    brand: p.brand || '',
    category: p.category || 'Minuman',
    size: p.size || 'Kemasan',
    volumeMl: Number(p.volumeMl) || null,
    packagingType: p.packagingType || 'rtd',
    barcode: meta.barcode || (Array.isArray(p.barcodes) && p.barcodes[0]) || null,
    sourceType: isCatalog ? 'katalog_internal' : 'scan_luar_katalog',
    sourceName: meta.sourceName || (isCatalog ? 'Katalog Sugar Check!' : 'Hasil Scan Luar Katalog'),
    sourceUrl: meta.sourceUrl || null,
    dataStatus: dataStatus,
    sugarPerPack: sugarNum,
    servingsPerPack: Number(p.servingsPerPack) || 1,
    sugarPerServing: hasSugarVal ? roundOneDec(Number(p.sugarPerServing ?? p.sugarPerPack)) : null,
    sugarPer100ml: (p.sugarPer100ml !== undefined && p.sugarPer100ml !== null && !Number.isNaN(Number(p.sugarPer100ml))) ? roundOneDec(Number(p.sugarPer100ml)) : null,
    naturalSugar: hasSugarVal ? roundOneDec(Number(p.naturalSugar) || 0) : null,
    addedSugar: hasSugarVal ? roundOneDec(Number(p.addedSugar) || 0) : null,
    sweetenerType: p.sweetenerType || '',
    caffeineMg: Number(p.caffeineMg) || 0,
    calories: calNum,
    fat: hasSugarVal ? roundOneDec(Number(p.fat) || 0) : null,
    carbs: hasSugarVal ? roundOneDec(Number(p.carbs) || 0) : null,
    protein: hasSugarVal ? roundOneDec(Number(p.protein) || 0) : null,
    sodium: hasSugarVal ? Math.round(Number(p.sodium) || 0) : null,
    ingredients: p.ingredients || '',
    servingNote: p.servingNote || '',
    sugarTypeNote: p.sugarTypeNote || '',
    isCalorieAnomaly: Boolean(evalMeta && evalMeta.isCalorieAnomaly),
    frequencyVerdict: evalMeta ? evalMeta.frequencyVerdict : 'Perlu Cek Label Kemasan',
    frequencyNote: evalMeta ? evalMeta.frequencyNote : 'Data gizi belum lengkap; cek langsung tabel Informasi Nilai Gizi pada kemasan.',
    cvCheck: meta.cvCheck || null,
    timestamp: Date.now()
  };
}

function recordGuluContextItem(product, meta = {}) {
  if (!appState.guluContextMemory || !Array.isArray(appState.guluContextMemory.recentItems)) {
    appState.guluContextMemory = { recentItems: [], lastTopic: null };
  }
  const rec = buildGuluContextRecord(product, meta);
  const normKey = `${String(rec.barcode || '').trim().toLowerCase()}|${rec.name.toLowerCase()}`;
  const filtered = appState.guluContextMemory.recentItems.filter(it => {
    const itKey = `${String(it.barcode || '').trim().toLowerCase()}|${String(it.name || '').toLowerCase()}`;
    return it.id !== rec.id && itKey !== normKey;
  });
  filtered.unshift(rec);
  appState.guluContextMemory.recentItems = filtered.slice(0, 5);
  if (meta.topic) appState.guluContextMemory.lastTopic = meta.topic;
  saveSession();
  return rec;
}

function updateLatestGuluContextCV(barcodeOrName, cv) {
  if (!appState.guluContextMemory || !Array.isArray(appState.guluContextMemory.recentItems)) return;
  const target = appState.guluContextMemory.recentItems.find(it =>
    (barcodeOrName && (it.barcode === barcodeOrName || it.name === barcodeOrName))
  ) || appState.guluContextMemory.recentItems[0];
  if (target) {
    target.cvCheck = cv;
    saveSession();
  }
}

function renderInlineMarkdownSafe(str) {
  let out = escapeHtml(String(str || ''));
  // Inline code `...`
  out = out.replace(/`([^`]+)`/g, '<code class="px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200 text-xs font-mono text-slate-800">$1</code>');
  // Bold **...** (and clean accidental ++...++ if ever present)
  out = out.replace(/\*\*([^*]+)\*\*/g, '<strong class="font-bold text-slate-900">$1</strong>');
  out = out.replace(/\+\+([^+]+)\+\+/g, '<strong class="font-bold text-slate-900">$1</strong>');
  // Italic *...* (avoid matching stray single asterisks around numbers)
  out = out.replace(/(^|[\s(])\*([^*\n]+)\*(?=[\s).,!?:;]|$)/g, '$1<em class="italic text-slate-700">$2</em>');
  return out;
}

function sendScanResultToGulu(scanPayload) {
  const scanKey = `scan-${Date.now()}`;
  const p = scanPayload.product || {};

  // Pastikan metadata per100ml, packagingDesc, dan manufacturer selalu siap ditampilkan
  if (!p.packagingDesc) p.packagingDesc = getPackagingLabelId(p);
  if (!p.per100ml && !scanPayload.isUnknown) p.per100ml = buildPer100mlFromProduct(p);
  if (!scanPayload.sourceName) {
    scanPayload.sourceName = scanPayload.foundInCatalog
      ? 'Database Terverifikasi Sugar Check!'
      : (scanPayload.sourceLabel || 'Analisis Label Gulu AI');
  }

  appState.lastScanRegistry[scanKey] = scanPayload;
  recordGuluContextItem(p, {
    foundInCatalog: Boolean(scanPayload.foundInCatalog),
    isUnknown: Boolean(scanPayload.isUnknown),
    missingExternalNutrition: Boolean(scanPayload.missingExternalNutrition),
    barcode: scanPayload.barcode || null,
    sourceType: scanPayload.sourceType || (scanPayload.foundInCatalog ? 'katalog_internal' : 'scan_luar_katalog'),
    sourceName: scanPayload.sourceName,
    sourceUrl: scanPayload.sourceUrl || null,
    cvCheck: scanPayload.cvCheck || null,
    topic: 'scan'
  });
  navigateTo('chat');

  appState.chatMessages.push({
    id: `msg-user-${Date.now()}`,
    sender: 'user',
    type: 'text',
    text: scanPayload.barcode
      ? `Gulu, tolong analisis hasil scan ${p.name} (kode ${scanPayload.barcode}).`
      : `Gulu, tolong cek foto minuman ${p.name} ini ya.`,
    time: getCurrentTimeStr()
  });

  const scanMsgId = `msg-scan-${Date.now() + 1}`;
  appState.chatMessages.push({
    id: scanMsgId,
    sender: 'gulu',
    type: 'scan_card',
    scanKey: scanKey,
    payload: scanPayload,
    time: getCurrentTimeStr()
  });

  renderChatMessages();
  showToast('Hasil scan langsung ditampilkan di Gulu AI.');

  // Jalankan Computer Vision Image Quality Check secara asinkron bila ada foto kemasan
  if (scanPayload.capturedImageUrl && String(scanPayload.capturedImageUrl).startsWith('data:image')) {
    analyzePhotoQualityCV(scanPayload.capturedImageUrl).then(cv => {
      if (!cv) return;
      scanPayload.cvCheck = cv;
      updateLatestGuluContextCV(scanPayload.barcode || p.name, cv);
      renderChatMessages(false);
    });
  }
}

function handleGuluAddScannedToLog(scanKey) {
  const payload = appState.lastScanRegistry[scanKey];
  if (!payload || !payload.product) return;
  addItemToDailyLog(payload.product);
}

function handleGuluRecommendForScan(scanKey) {
  const payload = appState.lastScanRegistry[scanKey];
  if (!payload || !payload.product) return;
  const p = payload.product;
  const recs = getSmartScanRecommendations(p, Boolean(payload.isUnknown), 5);

  appState.chatMessages.push({
    id: `msg-rec-req-${Date.now()}`,
    sender: 'user',
    type: 'text',
    text: `Tampilkan pilihan yang lebih rendah gula di kategori ${p.category} dibanding ${p.name}.`,
    time: getCurrentTimeStr()
  });

  appState.chatMessages.push({
    id: `msg-rec-res-${Date.now() + 1}`,
    sender: 'gulu',
    type: 'recommend_card',
    category: p.category,
    sourceProduct: p,
    sourceName: p.name,
    sourceSugar: p.sugarPerPack,
    recommendations: recs,
    time: getCurrentTimeStr()
  });

  renderChatMessages();
}

function toggleQuickPromptsBar() {
  const bar = document.getElementById('quick-prompts-bar');
  const chev = document.getElementById('quick-prompts-chevron');
  if (!bar) return;
  const isNowHidden = bar.classList.toggle('hidden');
  if (chev) chev.style.transform = isNowHidden ? 'rotate(180deg)' : 'rotate(0deg)';
}

function scrollChatSmart(isTyping = false) {
  const container = document.getElementById('chat-messages');
  if (!container) return;
  if (isTyping) {
    container.scrollTo({ top: container.scrollHeight, behavior: 'smooth' });
    return;
  }
  const items = container.querySelectorAll('[data-chat-msg]');
  if (!items.length) return;
  if (items.length === 1) {
    container.scrollTop = 0;
    return;
  }
  const lastEl = items[items.length - 1];
  if (lastEl.dataset.sender === 'user') {
    container.scrollTo({ top: container.scrollHeight, behavior: 'smooth' });
  } else {
    container.scrollTo({ top: Math.max(0, lastEl.offsetTop - 16), behavior: 'smooth' });
  }
}

function formatGuluEditorialText(rawText) {
  const blocks = String(rawText || '').split(/\n\n+/);
  return blocks.map(block => {
    const lines = block.split('\n').filter(l => l.trim() !== '');
    const allBullets = lines.length > 0 && lines.every(l => l.trim().startsWith('•'));
    if (allBullets) {
      return `<ul class="space-y-1.5 pl-1">${lines.map(l => `
        <li class="flex items-start gap-2.5">
          <span class="w-1.5 h-1.5 rounded-full bg-[#0F766E] mt-2 shrink-0"></span>
          <span>${renderInlineMarkdownSafe(l.trim().replace(/^•\s*/, ''))}</span>
        </li>`).join('')}</ul>`;
    }
    return `<div class="space-y-1.5">${lines.map(l => {
      const trimmed = l.trim();
      if (trimmed.startsWith('•')) {
        return `<div class="flex items-start gap-2.5 pl-1"><span class="w-1.5 h-1.5 rounded-full bg-[#0F766E] mt-2 shrink-0"></span><span>${renderInlineMarkdownSafe(trimmed.replace(/^•\s*/, ''))}</span></div>`;
      }
      return `<p>${renderInlineMarkdownSafe(trimmed)}</p>`;
    }).join('')}</div>`;
  }).join('');
}

function renderGuluTopLabel(timeStr, accentBg = 'bg-gradient-to-br from-[#0B3B36] to-[#115E59]') {
  return `
    <div class="flex items-center gap-2 mb-2.5">
      <div class="w-7 h-7 rounded-lg ${accentBg} text-white flex items-center justify-center shrink-0 shadow-sm">${getGuluAvatarSVG('w-4 h-4')}</div>
      <span class="font-display text-xs sm:text-[13px] font-extrabold text-[#0B3B36]">Gulu AI</span>
      <span class="text-xs text-slate-400">&bull; ${escapeHtml(timeStr)}</span>
    </div>
  `;
}


function evaluateDrinkFrequencyAndAccuracy(p, pl = {}) {
  const sugar = Number(p.sugarPerPack) || 0;
  const cal = Number(p.calories) || 0;
  const carbs = Number(p.carbs) || 0;
  const fat = Number(p.fat) || 0;
  const caffeine = Number(p.caffeineMg) || 0;
  const sweet = p.sweetenerType || '';
  const nameAndCat = `${p.name || ''} ${p.brand || ''} ${p.category || ''} ${p.ingredients || ''}`.toLowerCase();

  const isEnergyOrStimulant =
    caffeine >= 40 ||
    /energy|energi|kratingdaeng|red bull|kuku bima|extra joss|caffeine|kafein|taurin/.test(nameAndCat);
  const isNonCaloricSweetener = sweet === 'pemanis_non_kalori' || /zero sugar|diet|stevia|sukralosa|aspartam|asesulfam/.test(nameAndCat);
  const isPlainHydration = /air mineral|air putih|air alkali|tawar|unsweetened|oi ocha/.test(nameAndCat) && sugar === 0 && !isEnergyOrStimulant;

  // Deteksi anomali data gizi (misal kalori ekstrem tidak wajar untuk 1 kemasan minuman)
  const isCalorieAnomaly = cal > 450 || (sugar === 0 && fat === 0 && carbs <= 2 && cal > 60);

  let frequencyVerdict = 'Aman Diminum Rutin';
  let frequencyBadgeClass = 'bg-emerald-50 text-emerald-800 border-emerald-200';
  let frequencyNote = 'Cocok sebagai pilihan harian karena gula rendah, tidak mengandung stimulan berlebih, dan data gizinya wajar.';

  if (isEnergyOrStimulant) {
    frequencyVerdict = 'Boleh, Jangan Terlalu Sering (Ada Stimulan / Kafein)';
    frequencyBadgeClass = 'bg-amber-50 text-amber-900 border-amber-300';
    frequencyNote = 'Meski gulanya rendah atau 0g, minuman energi/berkafein sebaiknya tidak diminum terlalu sering agar tidak memicu jantung berdebar, gangguan tidur, atau kelelahan berlebih.';
  } else if (isNonCaloricSweetener && sugar <= 5) {
    frequencyVerdict = 'Boleh, Batasi Frekuensinya (Pemanis Non-Kalori)';
    frequencyBadgeClass = 'bg-amber-50 text-amber-900 border-amber-300';
    frequencyNote = 'Bebas gula pasir (0g gula), tetapi memakai pemanis non-kalori. Lebih baik dijadikan selingan sesekali dan utamakan air putih untuk kebutuhan cairan harian.';
  } else if (sugar > 15) {
    frequencyVerdict = 'Perlu Dibatasi / Ditukar (Tinggi Gula)';
    frequencyBadgeClass = 'bg-rose-50 text-rose-800 border-rose-200';
    frequencyNote = 'Kadar gulanya tinggi untuk satu kemasan—sebaiknya tidak dikonsumsi rutin setiap hari atau tukar ke opsi rendah gula (≤ 5g).';
  } else if (sugar > 5 || !isPlainHydration) {
    frequencyVerdict = 'Boleh, Minum Secukupnya';
    frequencyBadgeClass = 'bg-yellow-50 text-yellow-900 border-yellow-300';
    frequencyNote = 'Masih masuk kisaran sedang/wajar jika porsinya terkontrol, tetap perhatikan total gula dari makanan dan minuman lain sepanjang hari.';
  }

  // Tingkat akurasi & transparansi sumber
  let accuracyLevel = 'Tinggi';
  let sourceSummary = 'Sumber: Database Terverifikasi Sugar Check!';
  if (pl.isUnknown || pl.missingExternalNutrition) {
    accuracyLevel = 'Rendah (Data Gizi Belum Lengkap)';
    sourceSummary = `Sumber: ${pl.sourceName || 'Sumber Eksternal / Pencarian Luar'} — data gizi belum lengkap di database, perlu cek label fisik.`;
  } else if (isCalorieAnomaly) {
    accuracyLevel = 'Perlu Verifikasi Label (Terdeteksi Angka Ganjil)';
    sourceSummary = `Sumber: ${pl.sourceName || 'Sumber Eksternal'} — gula/lemak terdata, namun angka kalori (${formatNumId(cal)} kkal) perlu dicek ulang ke label asli.`;
  } else if (pl.sourceType === 'openfoodfacts' && !pl.foundInCatalog) {
    accuracyLevel = 'Menengah–Tinggi (Data Eksternal / Open Food Facts)';
    sourceSummary = `Sumber: ${pl.sourceName || 'Open Food Facts'} (belum ada di katalog inti Sugar Check!) — cocokkan kembali takaran saji dengan kemasan fisik.`;
  } else if (pl.foundInCatalog) {
    accuracyLevel = 'Tinggi (Cocok dengan Katalog Sugar Check!)';
    sourceSummary = 'Sumber: Katalog Sugar Check! (prioritas data terstruktur internal).';
  }

  return {
    isEnergyOrStimulant,
    isNonCaloricSweetener,
    isCalorieAnomaly,
    frequencyVerdict,
    frequencyBadgeClass,
    frequencyNote,
    accuracyLevel,
    sourceSummary
  };
}

function renderChatMessages(isTyping = false) {
  const container = document.getElementById('chat-messages');
  if (!container) return;

  const userLimit = getUserDailyLimit();
  const todayTotal = getDayTotalSugar(getDateKey());

  let innerHtml = appState.chatMessages.map((msg, idx) => {
    const isUser = msg.sender === 'user';

    if (msg.type === 'scan_card' && msg.payload) {
      const pl = msg.payload;
      const p = pl.product;
      const st = getSugarStatus(p.sugarPerPack);
      const pct = toDailyPercent(p.sugarPerPack);
      const afterDrinkTotal = roundOneDec(todayTotal + (Number(p.sugarPerPack) || 0));
      const remainingAfter = roundOneDec(Math.max(userLimit - afterDrinkTotal, 0));
      const per100 = !pl.isUnknown ? buildPer100mlFromProduct(p) : null;
      const sugarPosNote = analyzeSugarPositionInIngredients(p.ingredients || '');
      const evalMeta = !pl.isUnknown ? evaluateDrinkFrequencyAndAccuracy(p, pl) : {
        frequencyVerdict: 'Perlu Cek Label Kemasan',
        frequencyBadgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
        frequencyNote: 'Data gizi belum lengkap di database; cek langsung tabel Informasi Nilai Gizi pada kemasan.',
        accuracyLevel: 'Rendah (Data Belum Lengkap)',
        sourceSummary: `Sumber: ${pl.sourceName || 'Sumber Eksternal'} — belum terdaftar lengkap di katalog Sugar Check!.`
      };

      // Computer Vision quality badge
      const cvHtml = pl.cvCheck ? (
        pl.cvCheck.needsRetake
          ? `<div class="p-3.5 rounded-2xl bg-amber-50 border border-amber-300 text-xs sm:text-[13px] text-amber-950 space-y-1">
               <div class="font-bold text-amber-900">Filter Kualitas Foto (Computer Vision): Foto Terdeteksi ${pl.cvCheck.isBlurry ? 'Kurang Tajam / Buram' : ''}${pl.cvCheck.isBlurry && pl.cvCheck.isTooDark ? ' & ' : ''}${pl.cvCheck.isTooDark ? 'Terlalu Gelap' : ''}</div>
               <p>Bentuk kemasan terbaca: <strong>${escapeHtml(pl.cvCheck.shapeGuess)}</strong> (ketajaman ${pl.cvCheck.sharpness}, kecerahan ${pl.cvCheck.brightness}). Supaya pembacaan tabel gizi makin akurat, coba potret ulang bagian <strong>Informasi Nilai Gizi</strong> dari jarak lebih dekat di tempat terang ya.</p>
             </div>`
          : `<div class="px-3.5 py-2 rounded-xl bg-emerald-50/80 border border-emerald-200/80 text-xs text-emerald-900 flex flex-wrap items-center justify-between gap-2">
               <span><strong>Cek Kualitas Foto (CV):</strong> Jelas &amp; cukup terang</span>
               <span class="text-emerald-700 font-semibold">Bentuk: ${escapeHtml(pl.cvCheck.shapeGuess)}</span>
             </div>`
      ) : '';

      const mediaHtml = pl.capturedImageUrl
        ? `<div class="rounded-2xl overflow-hidden bg-slate-100 border border-slate-200/80">
             <img src="${pl.capturedImageUrl}" alt="${escapeHtml(p.name)}" class="w-full max-h-60 sm:max-h-68 object-contain mx-auto bg-slate-900/5" />
             <div class="px-3.5 py-1.5 bg-white/90 border-t border-slate-200/70 text-xs font-medium text-slate-500 flex items-center justify-between">
               <span>Foto dari ${escapeHtml(pl.sourceLabel)}</span>
               ${pl.barcode ? `<span class="font-mono text-slate-400">${escapeHtml(pl.barcode)}</span>` : ''}
             </div>
           </div>`
        : `<div class="w-full py-5 px-4 rounded-2xl flex flex-col sm:flex-row items-center justify-center gap-4 border border-slate-200/70" style="background: linear-gradient(135deg, ${p.colorBg || '#F4F7F5'} 0%, #FFFFFF 100%)">
             <div class="bottle-float shrink-0">${renderProductVisual(p, 'w-20 h-20 sm:w-24 sm:h-24')}</div>
             <div class="text-center sm:text-left space-y-1">
               <div class="text-xs font-bold uppercase tracking-wider text-[#0F766E]">${escapeHtml(p.brand)} &bull; Kategori ${escapeHtml(p.category)}</div>
               <h3 class="font-display text-xl sm:text-2xl font-extrabold text-slate-900 leading-tight">${escapeHtml(p.name)}</h3>
               <div class="text-xs text-slate-500">Isi Bersih ${escapeHtml(p.size)} ${pl.barcode ? `&bull; Barcode ${escapeHtml(pl.barcode)}` : ''}</div>
             </div>
           </div>`;

      // BLOK "INFORMASI PRODUK" LENGKAP (Merek & Varian, Ukuran & Kemasan, Produsen, Komposisi, Gizi per 100 ml, Badge & Tautan Sumber Aktif)
      const sourceOriginLabel = pl.sourceType === 'openfoodfacts'
        ? 'menurut Open Food Facts'
        : pl.sourceType === 'hybrid'
          ? 'menurut Open Food Facts & Database Sugar Check!'
          : 'menurut Database Sugar Check!';

      const sourceLinkPill = pl.sourceUrl
        ? `<a href="${escapeHtml(pl.sourceUrl)}" target="_blank" rel="noopener noreferrer" class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white hover:bg-[#E6F4F1] border border-slate-200 text-xs font-bold text-[#0B3B36] transition-colors">
             <span class="w-2 h-2 rounded-full bg-[#059669]"></span>
             <span>${escapeHtml(pl.sourceName || 'Open Food Facts Indonesia')}</span>
             <span aria-hidden="true">&#8599;</span>
           </a>`
        : `<span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white border border-slate-200 text-xs font-semibold text-slate-600">
             <span class="w-2 h-2 rounded-full bg-[#0F766E]"></span>
             <span>${escapeHtml(pl.sourceName || 'Database Sugar Check!')}</span>
           </span>`;

      const brandVariantDisplay = (p.name && p.brand && p.name.toLowerCase().includes(p.brand.toLowerCase()))
        ? p.name
        : `${p.brand ? p.brand + ' — ' : ''}${p.name}`;

      const infoProdukCardHtml = `
        <div class="p-4 sm:p-5 rounded-2xl bg-[#F8FAF9] border border-slate-200/90 space-y-3">
          <div class="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200/80">
            <h4 class="font-display text-sm sm:text-base font-extrabold text-[#0B3B36]">Informasi Produk</h4>
            ${sourceLinkPill}
          </div>
          <ul class="space-y-2 text-[13px] sm:text-[14px] text-slate-700 leading-relaxed">
            <li class="flex items-start gap-2">
              <span class="w-1.5 h-1.5 rounded-full bg-[#0F766E] mt-2 shrink-0"></span>
              <span><strong class="text-slate-900">Merek &amp; Varian:</strong> ${escapeHtml(brandVariantDisplay)}</span>
            </li>
            <li class="flex items-start gap-2">
              <span class="w-1.5 h-1.5 rounded-full bg-[#0F766E] mt-2 shrink-0"></span>
              <span><strong class="text-slate-900">Ukuran &amp; Kemasan:</strong> ${escapeHtml(p.size || 'Kemasan')}, ${escapeHtml(getPackagingLabelId(p))}</span>
            </li>
            <li class="flex items-start gap-2">
              <span class="w-1.5 h-1.5 rounded-full bg-[#0F766E] mt-2 shrink-0"></span>
              <span><strong class="text-slate-900">Produsen:</strong> ${escapeHtml(p.manufacturer || p.brand || 'Belum teridentifikasi')}</span>
            </li>
            <li class="flex items-start gap-2">
              <span class="w-1.5 h-1.5 rounded-full bg-[#0F766E] mt-2 shrink-0"></span>
              <span><strong class="text-slate-900">Komposisi (${escapeHtml(sourceOriginLabel)}):</strong> ${escapeHtml(p.ingredients || 'Data komposisi belum tercantum di database — silakan cek bagian komposisi di belakang kemasan.')}</span>
            </li>
            ${per100 ? `
              <li class="flex items-start gap-2">
                <span class="w-1.5 h-1.5 rounded-full bg-[#0F766E] mt-2 shrink-0"></span>
                <span><strong class="text-slate-900">Informasi Gizi per 100 ml (${escapeHtml(sourceOriginLabel)}):</strong> Energi ~${formatNumId(per100.calories)} kkal, karbohidrat ${formatNumId(per100.carbs)} g, gula <strong>${formatNumId(per100.sugar)} g</strong>, lemak ${formatNumId(per100.fat)} g, protein ${formatNumId(per100.protein)} g.</span>
              </li>
            ` : `
              <li class="flex items-start gap-2">
                <span class="w-1.5 h-1.5 rounded-full bg-amber-500 mt-2 shrink-0"></span>
                <span><strong class="text-slate-900">Informasi Gizi per 100 ml:</strong> Belum tersedia di database eksternal (Gulu tidak mengisi angka 0g palsu).</span>
              </li>
            `}
          </ul>
        </div>
      `;

      const translationHtml = (pl.translatedTerms && pl.translatedTerms.length > 0) ? `
        <div class="p-4 rounded-2xl bg-[#FEF9EC] border border-yellow-300/80 space-y-2.5">
          <div class="text-xs sm:text-sm font-bold text-yellow-900">Terjemahan Label (${escapeHtml(pl.detectedLanguage || 'Bahasa Asing')} &rarr; Bahasa Indonesia)</div>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs sm:text-[13px]">
            ${pl.translatedTerms.map(t => `
              <div class="flex items-center justify-between bg-white px-3 py-2 rounded-xl border border-yellow-200">
                <span class="text-slate-600 pr-2">${escapeHtml(t.indo)}</span>
                <span class="font-bold text-slate-900 shrink-0">${escapeHtml(t.value)}</span>
              </div>
            `).join('')}
          </div>
        </div>
      ` : '';

      // 1 & 2. STATUS EVALUASI KADAR GULA + DAMPAK KE CATATAN HARIANMU HARI INI
      let healthVerdictHtml = '';
      if (pl.isUnknown) {
        healthVerdictHtml = `
          <div class="p-4 rounded-2xl bg-slate-50 border border-slate-200 text-[13.5px] sm:text-[14.5px] text-slate-800 leading-relaxed space-y-2">
            <div class="font-bold text-[#0B3B36]">${pl.missingExternalNutrition ? `Produk Ditemukan: ${escapeHtml(p.name)} — Data Gizi Eksternal Belum Lengkap` : 'Data Gizi Belum Tersedia — Gulu Tidak Mengisi 0g Palsu'}</div>
            <p>${escapeHtml(p.summary)}</p>
            <p><strong>Cara hitung cepat dari label kemasan:</strong> Kalikan angka <em>Gula Total</em> dengan <em>Jumlah Sajian per Kemasan</em> (<code class="px-1.5 py-0.5 rounded bg-white border border-slate-200 text-xs">Gula Total × Jumlah Sajian</code>). Jika hasilnya ≤ 5g berarti aman (Hijau), 6–15g sedang (Kuning), dan > 15g tinggi (Merah).</p>
          </div>
        `;
      } else if (p.sugarPerPack <= 5) {
        const isArt = p.sugarPerPack === 0 && p.sweetenerType === 'pemanis_non_kalori';
        healthVerdictHtml = `
          <div class="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-[13.5px] sm:text-[14.5px] text-emerald-950 leading-relaxed space-y-1.5">
            <div class="font-bold text-emerald-900">1. Status: Sudah Aman &amp; Ramah Batas Harian (Hijau — Rendah Gula)</div>
            <p>Pilihan ini sudah aman banget, ${escapeHtml(appState.user.name)}! Kadar gulanya hanya <strong>${formatNumId(p.sugarPerPack)}g</strong> per kemasan (≈ ${toTeaspoons(p.sugarPerPack)} sdt, atau <strong>${pct}%</strong> dari target harianmu ${userLimit}g/hari)${isArt ? ' dengan pemanis non-kalori' : ' tanpa lonjakan gula berlebih'}.</p>
            <p><strong>2. Dampak ke catatan harianmu:</strong> Asupanmu hari ini ${formatNumId(todayTotal)}g; jika diminum habis totalnya menjadi <strong>${formatNumId(afterDrinkTotal)}g / ${userLimit}g</strong> (sisa jatah <strong>${formatNumId(remainingAfter)}g</strong>). Tidak perlu diganti, tapi di bawah tetap ada 5 opsi sejenis yang sama-sama aman.</p>
          </div>
        `;
      } else if (p.sugarPerPack <= 15) {
        healthVerdictHtml = `
          <div class="p-4 rounded-2xl bg-yellow-50 border border-yellow-300 text-[13.5px] sm:text-[14.5px] text-yellow-950 leading-relaxed space-y-1.5">
            <div class="font-bold text-yellow-900">1. Status: Kadar Gula Sedang (Kuning — Aman Dibatasi Secukupnya)</div>
            <p>Minuman ini mengandung <strong>${formatNumId(p.sugarPerPack)}g gula</strong> per kemasan (≈ ${toTeaspoons(p.sugarPerPack)} sdt), menyumbang <strong>${pct}%</strong> dari target harianmu (${userLimit}g/hari).</p>
            <p><strong>2. Dampak ke catatan harianmu:</strong> Asupanmu hari ini ${formatNumId(todayTotal)}g; jika diminum habis totalnya naik menjadi <strong>${formatNumId(afterDrinkTotal)}g / ${userLimit}g</strong> (${afterDrinkTotal >= userLimit ? '<strong>sudah mencapai/melewati batas harian — imbangi dengan air putih!</strong>' : `sisa jatah <strong>${formatNumId(remainingAfter)}g</strong>`}).</p>
          </div>
        `;
      } else {
        healthVerdictHtml = `
          <div class="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-[13.5px] sm:text-[14.5px] text-rose-950 leading-relaxed space-y-1.5">
            <div class="font-bold text-rose-900">1. Status: Tinggi Gula (Merah — Sebaiknya Tukar atau Batasi)</div>
            <p>Satu kemasan ini mengandung <strong>${formatNumId(p.sugarPerPack)}g gula total</strong> (≈ ${toTeaspoons(p.sugarPerPack)} sendok teh), langsung menghabiskan <strong>${pct}%</strong> dari target harianmu (${userLimit}g/hari).</p>
            <p><strong>2. Dampak ke catatan harianmu:</strong> Asupanmu hari ini ${formatNumId(todayTotal)}g; jika diminum habis totalnya naik menjadi <strong>${formatNumId(afterDrinkTotal)}g / ${userLimit}g</strong> (${afterDrinkTotal >= userLimit ? '<strong>melewati batas harian — pertimbangkan tukar minuman & minum air putih!</strong>' : `sisa jatah tinggal <strong>${formatNumId(remainingAfter)}g</strong>`}).</p>
          </div>
        `;
      }

      // 3. BEDAH KOMPOSISI & TAKARAN SAJI (Otomatis deteksi posisi gula di komposisi + edukasi saset/pemanis/2 sajian)
      const eduNotes = [];
      if (sugarPosNote) {
        eduNotes.push(`<strong>Posisi Gula di Komposisi:</strong> ${escapeHtml(sugarPosNote)}`);
      }
      if (p.packagingType === 'sachet') {
        eduNotes.push('<strong>Catatan Saset Seduh:</strong> Angka gula di atas adalah takaran murni 1 saset sebelum ditambah gula pasir, sirup, atau susu kental manis.');
      }
      if (!pl.isUnknown && p.sugarPerPack === 0 && p.sweetenerType === 'pemanis_non_kalori') {
        eduNotes.push('<strong>Catatan Pemanis Non-Kalori &amp; Frekuensi (0g):</strong> Gula 0g bukan berarti boleh diminum sesering mungkin. Produk berpemanis non-kalori atau berkafein/energi sebaiknya dibatasi frekuensinya dan tetap utamakan air putih untuk hidrasi utama.');
      }
      if (!pl.isUnknown && p.servingsPerPack >= 2) {
        eduNotes.push(`<strong>Waspada Takaran Saji:</strong> 1 kemasan ini berisi <strong>${p.servingsPerPack} takaran saji</strong> (${formatNumId(p.sugarPerServing)}g × ${p.servingsPerPack} ≈ <strong>${formatNumId(p.sugarPerPack)}g</strong> jika diminum habis).`);
      }

      const nutritionBlock = pl.isUnknown ? '' : `
        <div class="space-y-3">
          <div class="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-center">
            <div class="bg-[#F8FAF9] rounded-2xl p-3.5 border border-slate-200/60">
              <div class="font-display text-xl font-extrabold ${st.textClass}">${formatNumId(p.sugarPerPack)}g</div>
              <div class="text-xs text-slate-500 mt-0.5">Total Gula (≈ ${toTeaspoons(p.sugarPerPack)} sdt)</div>
            </div>
            <div class="bg-[#F8FAF9] rounded-2xl p-3.5 border border-slate-200/60">
              <div class="font-display text-xl font-extrabold text-slate-900">${formatNumId(p.calories)}</div>
              <div class="text-xs text-slate-500 mt-0.5">Total Kalori (kkal)</div>
            </div>
            <div class="bg-[#F8FAF9] rounded-2xl p-3.5 border border-slate-200/60">
              <div class="font-display text-xl font-extrabold text-slate-900">${formatNumId(p.fat)}g</div>
              <div class="text-xs text-slate-500 mt-0.5">Lemak (${formatNumId(p.satFat)}g jenuh)</div>
            </div>
            <div class="bg-[#F8FAF9] rounded-2xl p-3.5 border border-slate-200/60">
              <div class="font-display text-xl font-extrabold text-slate-900">${Math.round(Number(p.sodium) || 0)}mg</div>
              <div class="text-xs text-slate-500 mt-0.5">Natrium</div>
            </div>
          </div>
          <div class="flex flex-wrap items-center justify-between gap-2 text-xs sm:text-[13px] bg-[#F4F7F5] rounded-xl px-4 py-2.5 text-slate-700">
            <span>Karbo: <strong>${formatNumId(p.carbs)}g</strong></span>
            <span>Protein: <strong>${formatNumId(p.protein)}g</strong></span>
            <span>Alami / Tambahan: <strong>${formatNumId(p.naturalSugar)}g / ${formatNumId(p.addedSugar)}g</strong></span>
            <span>Target ${userLimit}g: <strong class="${st.textClass}">${pct}%</strong></span>
          </div>
          <div class="p-3.5 rounded-2xl bg-[#F4F7F5] border border-slate-200/80 text-xs sm:text-[13.5px] text-slate-700 space-y-1.5 leading-relaxed">
            <div class="font-bold text-slate-900">3. Bedah Komposisi &amp; Takaran Saji</div>
            ${eduNotes.map(n => `<p>${n}</p>`).join('')}
            <p>${escapeHtml(p.servingNote)} ${escapeHtml(p.sugarTypeNote)}</p>
          </div>
        </div>
      `;

      // 4. 5 REKOMENDASI LEBIH RENDAH GULA (STRICTLY < sugarPerPack, PRIORITAS KATEGORI SAMA)
      const smartRecs = getSmartScanRecommendations(p, Boolean(pl.isUnknown), 5);
      const recHeading = pl.isUnknown
        ? `4. 5 Rekomendasi Rendah Gula Sejenis (Kategori ${escapeHtml(p.category)})`
        : p.sugarPerPack <= 5
          ? `4. 5 Opsi Sejenis yang Sama-Sama Aman / Lebih Alami (Kategori ${escapeHtml(p.category)})`
          : `4. 5 Rekomendasi Lebih Rendah Gula (< ${formatNumId(p.sugarPerPack)}g • Prioritas ${escapeHtml(p.category)})`;

      const autoRecHtml = smartRecs.length > 0 ? `
        <div class="space-y-3 pt-1">
          <div class="text-xs sm:text-sm font-bold text-[#0B3B36] flex items-center gap-2">
            <span class="w-2 h-2 rounded-full bg-[#059669]"></span>
            <span>${recHeading}</span>
          </div>
          <div class="grid grid-cols-1 gap-2.5">
            ${smartRecs.map(r => {
              const rst = getSugarStatus(r.sugarPerPack);
              const reason = buildSmartSwapReason(r, p, Boolean(pl.isUnknown));
              return `
                <div class="p-3.5 rounded-2xl bg-[#F8FAF9] border border-slate-200/70 space-y-2">
                  <div class="flex items-center justify-between gap-3">
                    <div class="flex items-center gap-3 min-w-0">
                      <div class="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 bg-white border border-slate-200/70" style="background-color:${r.colorBg}">${renderProductVisual(r, 'w-8 h-8')}</div>
                      <div class="min-w-0">
                        <div class="flex flex-wrap items-center gap-1.5">
                          <span class="text-sm font-bold text-slate-900 truncate">${escapeHtml(r.name)}</span>
                          <span class="px-2 py-0.5 rounded-full text-[11px] font-bold border ${rst.badgeClass}">${rst.shortLabel}</span>
                        </div>
                        <div class="text-xs text-slate-600">${escapeHtml(r.brand)} &bull; <strong class="${rst.textClass}">${formatNumId(r.sugarPerPack)}g gula</strong> (≈ ${toTeaspoons(r.sugarPerPack)} sdt) &bull; ${formatNumId(r.calories)} kkal</div>
                      </div>
                    </div>
                    <div class="flex items-center gap-1.5 shrink-0">
                      <button type="button" onclick="openProductDetail('${r.id}')" class="px-3 py-1.5 rounded-xl bg-white border border-slate-200 hover:border-[#0B3B36] text-xs font-bold text-slate-700">Detail</button>
                      <button type="button" onclick="addProductIdToDailyLog('${r.id}')" class="px-3 py-1.5 rounded-xl bg-[#0B3B36] hover:bg-[#115E59] text-white text-xs font-bold">+ Catat</button>
                    </div>
                  </div>
                  <p class="text-xs text-slate-600 leading-relaxed"><strong class="text-[#059669]">Kenapa lebih sehat:</strong> ${escapeHtml(reason)}</p>
                </div>
              `;
            }).join('')}
          </div>
        </div>
      ` : '';

      return `
        <article data-chat-msg="${idx}" data-sender="gulu" class="w-full">
          ${renderGuluTopLabel(msg.time)}
          <div class="bg-white sm:bg-transparent rounded-2xl sm:rounded-none p-4 sm:p-0 border border-slate-200/80 sm:border-0 shadow-sm sm:shadow-none space-y-4">
            <div class="flex flex-wrap items-center gap-2">
              <span class="text-xs font-bold uppercase tracking-wider px-2.5 py-1 rounded-lg bg-[#E6F4F1] text-[#0B3B36]">${escapeHtml(pl.sourceLabel)}</span>
              ${!pl.isUnknown ? `<span class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border ${st.badgeClass}"><span class="w-2 h-2 rounded-full ${st.dotClass}"></span>${st.label}</span>` : ''}
            </div>
            ${cvHtml}
            ${mediaHtml}
            ${infoProdukCardHtml}
            <div class="p-3.5 sm:p-4 rounded-2xl bg-[#F4F7F5] border border-slate-200/80 space-y-2 text-xs sm:text-[13px] text-slate-700 leading-relaxed">
              <div class="flex flex-wrap items-center justify-between gap-2">
                <span class="font-bold text-[#0B3B36]">${escapeHtml(evalMeta.sourceSummary)}</span>
                <span class="px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${evalMeta.frequencyBadgeClass}">${escapeHtml(evalMeta.frequencyVerdict)}</span>
              </div>
              <div><strong>Tingkat Akurasi:</strong> ${escapeHtml(evalMeta.accuracyLevel)}</div>
              <div><strong>Anjuran Frekuensi:</strong> ${escapeHtml(evalMeta.frequencyNote)}</div>
              ${evalMeta.isCalorieAnomaly ? `<div class="p-2.5 rounded-xl bg-amber-50 border border-amber-300 text-amber-950 font-semibold">Catatan Kewajaran Data: Angka kalori (${formatNumId(p.calories)} kkal) pada sumber luar terlihat tidak wajar untuk 1 takaran minuman—jangan jadikan patokan tunggal sebelum cek label fisik.</div>` : ''}
            </div>
            ${translationHtml}
            ${healthVerdictHtml}
            ${nutritionBlock}
            ${autoRecHtml}
            <div class="pt-2 border-t border-slate-100 flex flex-col sm:flex-row gap-2.5">
              ${!pl.isUnknown ? `
                <button type="button" onclick="handleGuluAddScannedToLog('${msg.scanKey}')" class="btn-tactile flex-1 py-3 px-4 rounded-xl bg-[#0B3B36] hover:bg-[#115E59] text-white text-xs sm:text-sm font-bold">
                  + Tambahkan ke Catatan Harian Gula
                </button>
              ` : ''}
              <button type="button" onclick="handleGuluRecommendForScan('${msg.scanKey}')" class="btn-tactile flex-1 py-3 px-4 rounded-xl bg-[#F4F7F5] hover:bg-[#E6F4F1] border border-[#0B3B36]/25 text-[#0B3B36] text-xs sm:text-sm font-bold">
                Lihat 5 Opsi Lebih Rendah Gula
              </button>
            </div>
          </div>
        </article>
      `;
    }
    if (msg.type === 'recommend_card') {
      const recs = msg.recommendations || [];
      return `
        <article data-chat-msg="${idx}" data-sender="gulu" class="w-full">
          ${renderGuluTopLabel(msg.time)}
          <div class="bg-white sm:bg-transparent rounded-2xl sm:rounded-none p-4 sm:p-0 border border-slate-200/80 sm:border-0 shadow-sm sm:shadow-none space-y-3">
            <div class="text-xs font-bold text-[#059669] uppercase tracking-wider">Pilihan Lebih Rendah Gula &mdash; Kategori ${escapeHtml(msg.category)}</div>
            <p class="text-[14px] sm:text-[15px] text-slate-700 leading-relaxed">
              Berikut pilihan di kategori <strong>${escapeHtml(msg.category)}</strong> yang kadar gulanya di bawah <strong>${escapeHtml(msg.sourceName)} (${msg.sourceSugar}g)</strong>:
            </p>
            <div class="space-y-2.5">
              ${recs.map(r => {
                const st = getSugarStatus(r.sugarPerPack);
                const reason = buildSmartSwapReason(r, msg.sourceProduct, false);
                return `
                  <div class="p-3.5 rounded-2xl bg-[#F8FAF9] border border-slate-200/80 space-y-1.5">
                    <div class="flex items-center justify-between gap-3">
                      <div class="flex items-center gap-3 min-w-0">
                        <div class="w-10 h-10 rounded-xl flex items-center justify-center shrink-0" style="background-color:${r.colorBg}">${renderProductVisual(r, 'w-8 h-8')}</div>
                        <div class="min-w-0">
                          <div class="text-sm font-bold text-slate-900 truncate">${escapeHtml(r.name)} (${escapeHtml(r.brand)})</div>
                          <div class="text-xs text-slate-600"><strong class="${st.textClass}">${r.sugarPerPack}g gula</strong> (≈ ${toTeaspoons(r.sugarPerPack)} sdt) &bull; ${r.calories} kkal</div>
                        </div>
                      </div>
                      <div class="flex items-center gap-1.5 shrink-0">
                        <button type="button" onclick="openProductDetail('${r.id}')" class="px-3 py-1.5 rounded-xl bg-white border border-slate-200 hover:border-[#0B3B36] text-xs font-bold text-slate-700">Detail</button>
                        <button type="button" onclick="addProductIdToDailyLog('${r.id}')" class="px-3 py-1.5 rounded-xl bg-[#0B3B36] text-white text-xs font-bold">+ Catat</button>
                      </div>
                    </div>
                    <p class="text-xs text-slate-600">${escapeHtml(reason)}</p>
                  </div>
                `;
              }).join('')}
            </div>
          </div>
        </article>
      `;
    }

    if (isUser) {
      return `
        <div data-chat-msg="${idx}" data-sender="user" class="flex justify-end">
          <div class="max-w-[88%] sm:max-w-[75%] rounded-2xl rounded-br-md px-4 py-2.5 sm:px-5 sm:py-3 bg-[#0B3B36] text-white text-[14px] sm:text-[15px] leading-relaxed shadow-sm">
            <div class="whitespace-pre-line">${escapeHtml(msg.text)}</div>
            <div class="text-xs mt-1 text-teal-100/75 text-right">${escapeHtml(msg.time)}</div>
          </div>
        </div>
      `;
    }

    // Pesan teks Gulu AI (+ Link Rujukan Resmi HANYA bila msg.healthLinks tersedia untuk topik umum)
    const linksHtml = (Array.isArray(msg.healthLinks) && msg.healthLinks.length > 0) ? `
      <div class="pt-2.5 border-t border-slate-100 space-y-1.5">
        <div class="text-xs font-bold text-[#0F766E]">Rujukan Resmi Kesehatan:</div>
        <div class="flex flex-col gap-1">
          ${msg.healthLinks.map(lk => `<a href="${escapeHtml(lk.url)}" target="_blank" rel="noopener noreferrer" class="text-xs font-semibold text-[#0B3B36] hover:underline">&rarr; ${escapeHtml(lk.title)}</a>`).join('')}
        </div>
      </div>
    ` : '';

    return `
      <article data-chat-msg="${idx}" data-sender="gulu" class="w-full">
        ${renderGuluTopLabel(msg.time)}
        <div class="bg-white sm:bg-transparent rounded-2xl sm:rounded-none p-4 sm:p-0 border border-slate-200/80 sm:border-0 shadow-sm sm:shadow-none text-[14px] sm:text-[15px] text-slate-800 leading-[1.7] space-y-3">
          ${formatGuluEditorialText(msg.text)}
          ${linksHtml}
        </div>
      </article>
    `;
  }).join('');

  if (isTyping) {
    innerHtml += `
      <div class="w-full">
        ${renderGuluTopLabel('Mengetik...')}
        <div class="inline-flex items-center gap-1.5 bg-white border border-slate-200/80 rounded-2xl px-4 py-3 shadow-sm">
          <span class="w-2 h-2 rounded-full bg-[#0B3B36] typing-dot"></span>
          <span class="w-2 h-2 rounded-full bg-[#0B3B36] typing-dot"></span>
          <span class="w-2 h-2 rounded-full bg-[#0B3B36] typing-dot"></span>
        </div>
      </div>
    `;
  }

  container.innerHTML = `<div class="max-w-4xl mx-auto w-full px-3.5 sm:px-6 py-5 sm:py-7 space-y-6">${innerHtml}</div>`;
  requestAnimationFrame(() => scrollChatSmart(isTyping));
}

function handleChatSubmit(event) {
  event.preventDefault();
  const input = document.getElementById('chat-input');
  if (!input) return;
  const text = input.value.trim();
  if (!text) return;
  input.value = '';
  sendMessageToGulu(text);
}

function sendQuickPrompt(text) {
  sendMessageToGulu(text);
}

function askGuluAboutProduct(productId) {
  const p = getProductById(productId);
  if (!p) return;
  closeProductModal();
  if (!appState.isLoggedIn) {
    appState.pendingRedirect = 'chat';
    openAuthGuardModal('Login terlebih dahulu agar Gulu AI dapat membantumu mengecek detail minuman ini.');
    return;
  }
  navigateTo('chat');
  setTimeout(() => {
    sendMessageToGulu(`Gulu, apakah ${p.name} (${p.brand}) aman diminum setiap hari?`);
  }, 200);
}


// =========================================================================
// INTEGRASI GULU AI LLM BACKEND PROXY (OPSI B) + FALLBACK LOKAL OTOMATIS
// =========================================================================
function getGuluApiCandidates() {
  const candidates = [];
  if (typeof window !== 'undefined' && window.location && /^https?:$/i.test(window.location.protocol)) {
    candidates.push('');
  }
  candidates.push('http://localhost:8000');
  candidates.push('http://127.0.0.1:8000');
  return Array.from(new Set(candidates));
}

function updateGuluModeBadge() {
  const badge = document.getElementById("gulu-mode-badge");
  const dot = document.getElementById("gulu-mode-dot");
  const textEl = document.getElementById("gulu-mode-text");
  if (!badge || !dot || !textEl) return;

  badge.className = "inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-xs font-bold text-emerald-700 shrink-0";
  dot.className = "w-1.5 h-1.5 rounded-full bg-emerald-500";
  textEl.textContent = "Mode Lokal";
}

async function checkGuluBackendHealth() {
  appState.llmStatus.checked = true;
  appState.llmStatus.available = false;
  appState.llmStatus.apiBase = "";
  updateGuluModeBadge();
  return false;
}
function collectRelevantProductsForLLM(userText) {
  const q = String(userText || '').toLowerCase();
  const segments = q
    .split(/\s+(?:atau|vs\.?|versus|dibandingkan dengan|dibanding|dengan|dan|sama)\s+/i)
    .map(s => s.trim())
    .filter(Boolean);
  const allSegs = [q, ...segments];

  const scoredMap = new Map();
  PRODUCTS.forEach(p => {
    let best = 0;
    allSegs.forEach(seg => {
      const sc = scoreProductMatchForQuery(seg, p);
      if (sc > best) best = sc;
    });
    if (best >= 6) {
      scoredMap.set(p.id, { product: p, score: best });
    }
  });

  const matched = Array.from(scoredMap.values())
    .sort((a, b) => b.score - a.score)
    .slice(0, 6)
    .map(x => {
      const p = x.product;
      return {
        id: p.id,
        name: p.name,
        brand: p.brand,
        category: p.category,
        packagingType: p.packagingType,
        size: p.size,
        sugarPerPack: p.sugarPerPack,
        servingsPerPack: p.servingsPerPack,
        sugarPerServing: p.sugarPerServing,
        sugarPer100ml: p.sugarPer100ml,
        naturalSugar: p.naturalSugar,
        addedSugar: p.addedSugar,
        sweetenerType: p.sweetenerType,
        caffeineMg: p.caffeineMg,
        calories: p.calories,
        fat: p.fat,
        carbs: p.carbs,
        protein: p.protein,
        sodium: p.sodium,
        servingNote: p.servingNote,
        sourceType: 'katalog_internal'
      };
    });

  const lowSugar = PRODUCTS
    .filter(p => p.sugarPerPack <= 5)
    .sort((a, b) => {
      const aNat = a.sweetenerType === 'pemanis_non_kalori' ? 1 : 0;
      const bNat = b.sweetenerType === 'pemanis_non_kalori' ? 1 : 0;
      return aNat - bNat || a.sugarPerPack - b.sugarPerPack || a.calories - b.calories;
    })
    .slice(0, 4)
    .map(p => ({
      name: p.name,
      brand: p.brand,
      category: p.category,
      size: p.size,
      sugarPerPack: p.sugarPerPack,
      sweetenerType: p.sweetenerType,
      calories: p.calories
    }));

  return { matched, lowSugar };
}

function buildGuluLLMContext(userText) {
  const coach = getDailyCoachSummary();
  const quiz = (appState && appState.profileQuiz) ? appState.profileQuiz : { ageGroup: 'remaja', activity: 'cukup', goal: 'umum', dailyLimit: 40 };
  const recentMemory = (appState.guluContextMemory && Array.isArray(appState.guluContextMemory.recentItems))
    ? appState.guluContextMemory.recentItems.slice(0, 5)
    : [];
  const { matched, lowSugar } = collectRelevantProductsForLLM(userText);

  return {
    user_profile: {
      name: (appState.user && appState.user.name) || 'User',
      dailyLimit: coach.limit,
      ageGroup: quiz.ageGroup,
      activity: quiz.activity,
      goal: quiz.goal
    },
    daily_summary: {
      todayTotal: roundOneDec(coach.todayTotal),
      remaining: roundOneDec(coach.remaining),
      overlimitDays7d: coach.overlimitDays,
      totalDrinks7d: coach.totalDrinks7d,
      topDrink7d: coach.topDrink ? { name: coach.topDrink[0], totalSugar: roundOneDec(coach.topDrink[1]) } : null,
      peakTime7d: (coach.peakTime && coach.peakTime[1] > 0) ? { slot: coach.peakTime[0], totalSugar: roundOneDec(coach.peakTime[1]) } : null
    },
    recent_memory: recentMemory,
    matched_products: matched,
    low_sugar_options: lowSugar
  };
}

function mapLinkTopicsToHealthLinks(topics, recentMemory) {
  const all = typeof OFFICIAL_HEALTH_LINKS !== 'undefined' ? OFFICIAL_HEALTH_LINKS : [];
  const links = [];
  const seen = new Set();

  (topics || []).forEach(id => {
    const found = all.find(x => x.id === String(id || '').toLowerCase());
    if (found && !seen.has(found.url)) {
      seen.add(found.url);
      links.push(found);
    }
  });

  if (Array.isArray(recentMemory) && recentMemory[0] && recentMemory[0].sourceUrl && !seen.has(recentMemory[0].sourceUrl)) {
    seen.add(recentMemory[0].sourceUrl);
    links.push({
      title: `Sumber Produk: ${recentMemory[0].name} (${recentMemory[0].sourceName})`,
      url: recentMemory[0].sourceUrl
    });
  }
  return links;
}


async function lookupBarcodeViaWebProxy(cleanCode) {
  // v43 berjalan 100% lokal + Open Food Facts tanpa panggilan LLM maupun Open Food Facts
  return null;
}

async function requestGuluLLMReply(userText) {
  appState.llmStatus.checked = true;
  appState.llmStatus.available = false;
  appState.llmStatus.apiBase = "";
  updateGuluModeBadge();
  return null;
}

function sendMessageToGulu(userText) {
  appState.chatMessages.push({
    id: `u-${Date.now()}`,
    sender: 'user',
    type: 'text',
    text: userText,
    time: getCurrentTimeStr()
  });
  renderChatMessages(true);

  const response = generateGuluReply(userText);
  appState.chatMessages.push({
    id: `g-${Date.now()}`,
    sender: 'gulu',
    type: 'text',
    text: response.text,
    healthLinks: response.healthLinks || [],
    time: getCurrentTimeStr()
  });
  renderChatMessages(false);
}
function scoreProductMatchForQuery(qSegment, p) {
  const seg = String(qSegment || '').toLowerCase().trim();
  if (!seg || seg.length < 2) return 0;

  const nameLower = String(p.name || '').toLowerCase().trim();
  const brandLower = String(p.brand || '').toLowerCase().trim();
  const kwLower = String(p.searchKeywords || '').toLowerCase();

  const stopWords = new Set([
    'yang', 'lebih', 'banyak', 'tinggi', 'rendah', 'sedang', 'aman', 'sehat', 'gula', 'gulanya',
    'mana', 'atau', 'dan', 'sama', 'dengan', 'dari', 'untuk', 'rasa', 'minuman', 'minum', 'kemasan',
    'botol', 'kotak', 'kaleng', 'saset', 'sachet', 'ml', 'gram', 'gulu', 'cek', 'dong', 'ya', 'ini', 'itu',
    'sugar', 'sugars', 'sweetened', 'low', 'high', 'free', 'drink', 'drinks', 'beverage', 'beverages',
    'water', 'air', 'tanpa', 'original', 'plain', 'fresh', 'natural', 'health', 'pure', 'active', 'check',
    'jurnal', 'studi', 'penelitian', 'riset', 'artikel', 'temuan', 'guideline', 'pedoman', 'kesimpulan',
    'praktis', 'kadar', 'kalori', 'porsi', 'hari', 'harian', 'tubuh', 'risiko', 'diabetes', 'tipe',
    'berat', 'badan', 'darah', 'glukosa', 'pemanis', 'non', 'konsumsi', 'rutin', 'produk', 'katalog',
    'label', 'tabel', 'gizi', 'sajian', 'takaran', 'siap', 'kenyang', 'cepat', 'diserap', 'jangka', 'panjang'
  ]);

  const toWords = (s) => String(s || '').replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter(Boolean);
  const segWordList = toWords(seg);
  const segWordSet = new Set(segWordList);
  const nameWordSet = new Set(toWords(nameLower));
  const brandWordSet = new Set(toWords(brandLower));
  const kwWordSet = new Set(toWords(kwLower));

  let score = 0;
  // Exact whole-phrase match for full product name or brand
  const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  if (nameLower.length >= 4 && new RegExp(`(^|[^a-z0-9])${escRe(nameLower)}($|[^a-z0-9])`).test(seg)) {
    score += 24;
  }
  const brandClean = brandLower.replace(/[^a-z0-9\s]/g, '').trim();
  const brandMatched = brandClean.length >= 3 && !stopWords.has(brandClean) &&
    new RegExp(`(^|[^a-z0-9])${escRe(brandClean)}($|[^a-z0-9])`).test(seg);
  if (brandMatched) {
    score += 10;
  }

  const meaningfulSegTokens = Array.from(new Set(segWordList.filter(t => t.length >= 2 && !stopWords.has(t))));
  let matchedNameOrBrandTokens = 0;

  meaningfulSegTokens.forEach(st => {
    if (nameWordSet.has(st)) {
      score += (st.length >= 4 ? 6 : 4);
      matchedNameOrBrandTokens++;
    } else if (brandWordSet.has(st)) {
      score += 5;
      matchedNameOrBrandTokens++;
    } else if (kwWordSet.has(st)) {
      score += 2;
    }
  });

  // Bonus kombinasi spesifik umum (tetap berbasis kata utuh)
  if (segWordSet.has('uht') && nameWordSet.has('uht')) score += 4;
  if ((segWordSet.has('cokelat') || segWordSet.has('coklat') || segWordSet.has('chocolate')) &&
      (nameWordSet.has('cokelat') || nameWordSet.has('coklat') || nameWordSet.has('chocolate'))) {
    score += 5;
  }
  if ((segWordSet.has('stroberi') || segWordSet.has('strawberry')) &&
      (nameWordSet.has('stroberi') || nameWordSet.has('strawberry'))) {
    score += 5;
  }
  if ((segWordSet.has('melati') || segWordSet.has('jasmine')) &&
      (nameWordSet.has('melati') || nameWordSet.has('jasmine'))) {
    score += 4;
  }
  if ((segWordSet.has('zero') || segWordSet.has('tawar') || segWordSet.has('unsweetened')) &&
      (nameWordSet.has('zero') || nameWordSet.has('tawar') || nameWordSet.has('unsweetened'))) {
    score += 4;
  }

  // Cegah false positive jika tidak ada kecocokan merek/nama yang jelas
  if (!brandMatched && matchedNameOrBrandTokens < 2 && score < 12) {
    // Izinkan 1 token sangat khas (misal "oiocha", "pocari", "yakult", "fanta", "sprite", "floridina", "milo")
    const hasSingleDistinctive = meaningfulSegTokens.some(st => st.length >= 5 && (nameWordSet.has(st) || brandWordSet.has(st)));
    if (!hasSingleDistinctive || score < 6) return 0;
  }
  return score;
}

function normalizeCasualQueryText(rawStr) {
  return String(rawStr || '')
    .toLowerCase()
    .replace(/\bklo\b/g, 'kalau')
    .replace(/\byg\b/g, 'yang')
    .replace(/\bga\b|\bngga\b|\bgk\b/g, 'nggak')
    .replace(/\bbgt\b/g, 'banget')
    .replace(/\bbrp\b/g, 'berapa')
    .replace(/\bminm\b/g, 'minum')
    .replace(/\bsetngah\b|\bsetgh\b/g, 'setengah')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function findBestCandidateInSegment(segment, excludeIds = new Set()) {
  const seg = normalizeCasualQueryText(segment);
  if (!seg) return null;

  const recentItems = (appState.guluContextMemory && Array.isArray(appState.guluContextMemory.recentItems))
    ? appState.guluContextMemory.recentItems
    : [];
  const hasExplicitAnaphora = /\b(barusan|tadi|hasil scan|barusan di scan|produk tadi|minuman tadi)\b/.test(seg)
    || /\b(yang ini|yang itu|produk ini|minuman ini|ini|itu)\b/.test(seg);

  let best = null;
  let bestScore = 0;

  recentItems.forEach(it => {
    if (excludeIds.has(it.id)) return;
    const sc = scoreProductMatchForQuery(seg, it) + 2;
    if (sc > bestScore && sc >= 7) {
      bestScore = sc;
      best = { record: it, score: sc, fromMemory: true };
    }
  });

  PRODUCTS.forEach(p => {
    if (excludeIds.has(p.id)) return;
    const sc = scoreProductMatchForQuery(seg, p);
    if (sc > bestScore && sc >= 6) {
      bestScore = sc;
      best = {
        record: buildGuluContextRecord(p, { foundInCatalog: true, sourceType: 'katalog_internal', sourceName: 'Katalog Sugar Check!' }),
        rawProduct: p,
        score: sc,
        fromMemory: false
      };
    }
  });

  if (best) return best;

  if (hasExplicitAnaphora && recentItems.length > 0) {
    const pick = recentItems.find(it => !excludeIds.has(it.id)) || recentItems[0];
    if (pick) return { record: pick, score: 30, fromMemory: true };
  }

  return null;
}

function getRelevantHealthLinksByTopic(topic) {
  const all = typeof OFFICIAL_HEALTH_LINKS !== 'undefined' ? OFFICIAL_HEALTH_LINKS : [];
  if (!all.length) return [];
  const byId = (id) => all.find(x => x.id === id);
  if (topic === 'label_ing') {
    return [byId('bpom')].filter(Boolean);
  }
  if (topic === 'daily_limit' || topic === 'frequency_zero') {
    return [byId('kemenkes'), byId('who')].filter(Boolean);
  }
  if (topic === 'sweetener') {
    return [byId('who'), byId('bpom')].filter(Boolean);
  }
  return [];
}

function analyzeJournalOrGuidelineQuery(q, rawQuery, coach, userName) {
  const isJournalIntent = /(jurnal|studi|penelitian|riset|paper|artikel ilmiah|temuan|guideline|pedoman who|menurut who|menurut kemenkes|sugar-sweetened|\bssb\b|free sugars|gula bebas|kesimpulan praktis|tarik kesimpulan)/.test(q);
  if (!isJournalIntent) return null;

  const themeSSB = /(sugar-sweetened|\bssb\b|berpemanis|gula cair|minuman manis|tidak kenyang|rasa kenyang|lonjakan gula|diabetes|berat badan|obesitas)/.test(q);
  const themeNonCaloric = /(pemanis non-kalori|pemanis buatan|zero|stevia|sukralosa|aspartam|glukosa darah|pengganti air putih)/.test(q);
  const themeServingLabel = /(takaran saji|per sajian|per kemasan|label gizi|salah menghitung|100\s*ml)/.test(q);
  const themeTiming = /(siang|malam|jam rawan|pola minum|7 hari|catatan gula|catatan harian)/.test(q);
  const themeWHO = /(\bwho\b|free sugars|gula bebas|<\s*10%|<\s*5%|25g|kemenkes|50g)/.test(q);

  // Cek apakah di pertanyaan jurnal itu user juga menyebut 1 produk spesifik (dengan ambang ketat >= 14)
  const mentionedCand = findBestCandidateInSegment(q);
  const mentionedProd = (mentionedCand && mentionedCand.score >= 14 && mentionedCand.record) ? mentionedCand.record : null;

  const findings = [];
  const actions = [];
  const linkTopics = [];

  if (themeSSB) {
    findings.push('**Gula cair cepat diserap tanpa rasa kenyang:** Minuman berpemanis kemasan mudah membuat asupan gula harian membengkak tanpa terasa, sehingga konsumsi rutin 1–2 porsi/hari berkaitan erat dengan kenaikan berat badan dan risiko diabetes tipe 2.');
    actions.push('Gunakan aturan **lampu lalu lintas Sugar Check!**: prioritaskan label **Hijau (≤ 5g)** untuk harian, batasi **Kuning (6–15g)**, dan hindari minum rutin kategori **Merah (> 15g)**.');
    linkTopics.push('daily_limit');
  }

  if (themeNonCaloric) {
    findings.push('**Pemanis non-kalori bukan pengganti air putih:** Minuman 0g berpemanis non-kalori memang tidak memicu lonjakan gula darah seperti gula pasir, tapi tetap sebaiknya dijadikan selingan saja untuk menjaga kebiasaan minum yang netral.');
    actions.push('Jika ingin opsi `0g` untuk rutin, pilih **air mineral** atau **minuman tawar alami** (seperti *Oi Ocha* / *Teh Botol Tawar*) dibanding soda zero atau minuman energi saset setiap hari.');
    linkTopics.push('sweetener');
  }

  if (themeServingLabel) {
    findings.push('**Jebakan angka per sajian di tabel gizi:** Banyak konsumen mengira angka gula di tabel adalah isi 1 botol penuh, padahal sering kali itu baru untuk 1 takaran saji (atau per 100 ml).');
    actions.push('Selalu cek baris **Jumlah Sajian per Kemasan** lalu kalikan **Gula Total × Jumlah Sajian** sebelum dicatat atau diminum habis.');
    linkTopics.push('label_ing');
  }

  if (themeWHO) {
    findings.push('**Acuan ilmiah WHO & Kemenkes RI:** Kemenkes RI menetapkan batas maksimal **50g/hari** (≈ 12,5 sdt), sementara **WHO** merekomendasikan di bawah 10% energi dan idealnya **< 5% (≈ 25g/hari)** untuk perlindungan metabolik lebih optimal.');
    linkTopics.push('daily_limit');
  }

  if (findings.length === 0) {
    findings.push('Inti kontrol gula dari literatur kesehatan adalah membatasi **gula bebas/tambahan cair** dari minuman kemasan karena cepat diserap tubuh dan mudah menumpuk melewati batas harian.');
    actions.push('Biasakan cek kadar gula per kemasan penuh (bukan cuma per sajian) sebelum membeli, lalu catat di **Sugar Check!** agar sisa jatah harian selalu terpantau.');
    linkTopics.push('daily_limit');
  }

  // Kaitan langsung ke kondisi user saat ini (target aktif, sisa jatah, dan pola 7 hari bila ditanyakan)
  const userStatusLine = coach.todayTotal >= coach.limit
    ? `Asupan gulamu hari ini sudah **${formatNumId(roundOneDec(coach.todayTotal))}g** dari target **${coach.limit}g** (sisa **0g**), jadi sebaiknya stop minuman manis dulu dan minum air putih.`
    : `Asupan gulamu hari ini baru **${formatNumId(roundOneDec(coach.todayTotal))}g** dari target **${coach.limit}g** (masih sisa **${formatNumId(roundOneDec(coach.remaining))}g**).`;

  let timingBlock = '';
  if (themeTiming) {
    const peakTxt = (coach.peakTime && coach.peakTime[1] > 0)
      ? `jam rawan minum manismu ada di **${coach.peakTime[0]}** (${formatNumId(roundOneDec(coach.peakTime[1]))}g)`
      : 'pola jam minum manismu masih relatif terkendali';
    const topTxt = coach.topDrink
      ? `dengan penyumbang terbesar **${coach.topDrink[0]}** (${formatNumId(roundOneDec(coach.topDrink[1]))}g)`
      : '';
    timingBlock = `\n• **Evaluasi Pola 7 Hari Terakhir:** Kamu tercatat mencapai/melewati batas pada **${coach.overlimitDays} hari** (dari ${coach.totalDrinks7d} minuman), ${peakTxt} ${topTxt}.`;
  }

  let productImpactBlock = '';
  if (mentionedProd && mentionedProd.sugarPerPack !== null) {
    const pctTarget = toDailyPercent(mentionedProd.sugarPerPack);
    const pctWho25 = Math.round((mentionedProd.sugarPerPack / 25) * 100);
    const afterTotal = roundOneDec(coach.todayTotal + mentionedProd.sugarPerPack);
    productImpactBlock = `\n• **Dampak Produk yang Disebut (${mentionedProd.name}, ${mentionedProd.size}):** Mengandung **${formatNumId(mentionedProd.sugarPerPack)}g gula** (≈ ${toTeaspoons(mentionedProd.sugarPerPack)} sdt) — langsung memakan **${pctTarget}%** dari target pribadimu (${coach.limit}g) dan **${pctWho25}%** dari target ideal WHO (25g). Jika diminum hari ini, totalmu menjadi **${formatNumId(afterTotal)}g / ${coach.limit}g**.`;
  }

  // Ambil 3 rekomendasi tawar alami / rendah gula dari katalog Sugar Check!
  const safePicks = PRODUCTS
    .filter(p => p.sugarPerPack <= 5 && p.sweetenerType !== 'pemanis_non_kalori')
    .sort((a, b) => a.sugarPerPack - b.sugarPerPack || a.calories - b.calories)
    .slice(0, 3);
  const picksLine = safePicks.length
    ? safePicks.map(p => `**${p.name}** (${p.brand}, ${formatNumId(roundOneDec(p.sugarPerPack))}g)`).join(', ')
    : '**Oi Ocha**, **Teh Botol Tawar**, atau **Air Mineral**';

  actions.push(`Opsi aman dari katalog Sugar Check! yang selaras dengan temuan ini: ${picksLine}.`);

  // Gabungkan rujukan resmi yang relevan (tanpa duplikasi)
  const mergedLinks = [];
  const seenUrls = new Set();
  const topicsToUse = linkTopics.length ? Array.from(new Set(linkTopics)) : ['daily_limit'];
  topicsToUse.forEach(tp => {
    getRelevantHealthLinksByTopic(tp).forEach(lk => {
      if (lk && !seenUrls.has(lk.url)) {
        seenUrls.add(lk.url);
        mergedLinks.push(lk);
      }
    });
  });

  if (appState.guluContextMemory) appState.guluContextMemory.lastTopic = 'journal_summary';

  return {
    text: `Kesimpulan praktis dari temuan jurnal/pedoman yang kamu bawa, ${userName}:\n\n${findings.map(f => `• ${f}`).join('\n')}\n\n**Kaitannya dengan Kondisimu Saat Ini:**\n• ${userStatusLine}${timingBlock}${productImpactBlock}\n\n**Langkah Praktis di Sugar Check!:**\n${actions.map(a => `• ${a}`).join('\n')}\n\n*Catatan: Ringkasan ini memetakan temuan gizi dari kutipanmu ke data Sugar Check! serta pedoman umum Kemenkes RI/WHO (bukan diagnosis medis).*`,
    healthLinks: mergedLinks
  };
}

function generateGuluReply(query) {
  const rawQuery = String(query || '').trim();
  const q = rawQuery.toLowerCase();
  const coach = getDailyCoachSummary();
  const userName = (appState && appState.user && appState.user.name) ? appState.user.name : 'kamu';
  const quiz = (appState && appState.profileQuiz) ? appState.profileQuiz : { ageGroup: 'remaja', activity: 'cukup', goal: 'umum' };
  const recentMemory = (appState.guluContextMemory && Array.isArray(appState.guluContextMemory.recentItems))
    ? appState.guluContextMemory.recentItems
    : [];

  // 1. Penjaga Topik Ramah (tolak topik non-minuman / di luar domain gula & minuman secara sopan)
  const nonBeverageRegex = /\b(sabun|sampo|shampoo|kosmetik|skincare|bedak|lipstik|odol|pasta gigi|deterjen|parfum|nasi goreng|mie instan|bakso|seblak|burger|pizza|roti|kue|keripik|gorengan|politik|saham|crypto|cuaca|pr matematika|coding|film|drakor|game)\b/i;
  if (nonBeverageRegex.test(q)) {
    return {
      text: `Wah, kalau urusan itu di luar bahasan Gulu, ${userName}. Fokusku khusus di seputar minuman kemasan & saset, kadar gula, takaran saji, dan catatan gula harian di Sugar Check! aja ya.\n\nKalau mau cek minuman tertentu, membandingkan dua minuman, nanya alasan target gulamu, atau evaluasi catatan hari ini, langsung tanyakan aja.`
    };
  }

  // 2. Perbandingan 2+ Minuman (katalog internal maupun produk hasil scan di memori_sesi_gulu)
  const isCompareIntent = /(banding|dibanding|\bvs\b|versus|mana yang lebih|lebih banyak gula|lebih tinggi gula|lebih rendah gula|lebih aman|lebih sehat|selisih gula)/.test(q) || (/\batau\b/.test(q) && /(gula|manis|aman|sehat|kalori|banyak|tinggi|rendah)/.test(q));
  if (isCompareIntent) {
    // Pecah kalimat berdasarkan kata penghubung perbandingan
    const cleaned = q
      .replace(/^(mana yang lebih[^,?:]*[,?:]?\s*)/i, '')
      .replace(/^(bandingkan|bandingin|coba bandingkan|tolong bandingkan)\s+/i, '')
      .replace(/[?]+$/g, '')
      .trim();
    const parts = cleaned.split(/\s+(?:atau|vs\.?|versus|dibandingkan dengan|dibanding dengan|dibanding|dengan|sama)\s+/i).map(s => s.trim()).filter(Boolean);

    const foundList = [];
    const usedIds = new Set();
    parts.forEach(part => {
      const m = findBestCandidateInSegment(part, usedIds);
      if (m && m.record) {
        foundList.push(m);
        usedIds.add(m.record.id);
      }
    });

    // Jika baru ketemu 1 produk tapi user membandingkan dengan konteks terakhir di memori_sesi_gulu
    if (foundList.length === 1 && recentMemory.length > 0) {
      const memFallback = recentMemory.find(it => !usedIds.has(it.id));
      if (memFallback) {
        foundList.unshift({ record: memFallback, fromMemory: true });
        usedIds.add(memFallback.id);
      }
    }

    if (foundList.length >= 2) {
      const items = foundList.slice(0, 3).map(x => {
        if (!x.fromMemory && x.rawProduct) {
          recordGuluContextItem(x.rawProduct, { foundInCatalog: true, sourceType: 'katalog_internal', sourceName: 'Katalog Sugar Check!', topic: 'compare' });
        }
        return x.record;
      });
      if (appState.guluContextMemory) appState.guluContextMemory.lastTopic = 'compare';

      const knownItems = items.filter(it => it.sugarPerPack !== null && it.dataStatus !== 'belum_lengkap');
      const unknownItems = items.filter(it => it.sugarPerPack === null || it.dataStatus === 'belum_lengkap');

      let verdictLine = '';
      if (knownItems.length >= 2) {
        const sortedDesc = [...knownItems].sort((a, b) => b.sugarPerPack - a.sugarPerPack);
        const highest = sortedDesc[0];
        const lowest = sortedDesc[sortedDesc.length - 1];
        const diff = roundOneDec(highest.sugarPerPack - lowest.sugarPerPack);
        if (diff === 0) {
          verdictLine = `Kadar gula keduanya **sama** di angka **${formatNumId(highest.sugarPerPack)}g** per kemasan (≈ ${toTeaspoons(highest.sugarPerPack)} sdt).`;
        } else {
          verdictLine = `Yang **lebih banyak gulanya** adalah **${highest.name}** (${formatNumId(highest.sugarPerPack)}g / ≈ ${toTeaspoons(highest.sugarPerPack)} sdt), lebih tinggi **${formatNumId(diff)}g** dibanding **${lowest.name}** (${formatNumId(lowest.sugarPerPack)}g / ≈ ${toTeaspoons(lowest.sugarPerPack)} sdt).`;
        }
      } else {
        verdictLine = `Perbandingan belum bisa ditentukan pasti karena salah satu produk dari hasil scan luar katalog belum memiliki data gula lengkap (Gulu tidak mengarang angka 0g).`;
      }

      const detailLines = items.map(it => {
        const srcTag = it.sourceType === 'katalog_internal' ? 'Katalog Sugar Check!' : `${it.sourceName} (Luar Katalog)`;
        if (it.sugarPerPack === null || it.dataStatus === 'belum_lengkap') {
          return `• **${it.name}** (${it.size} — *${srcTag}*): data gula belum lengkap di sumber, silakan cek tabel Informasi Nilai Gizi pada kemasan fisik.`;
        }
        const st = getSugarStatus(it.sugarPerPack);
        const sugarKind = it.sugarPerPack === 0
          ? (it.sweetenerType === 'pemanis_non_kalori' ? '0g gula pasir (pemanis non-kalori)' : '0g tawar alami')
          : `${formatNumId(it.naturalSugar)}g alami + ${formatNumId(it.addedSugar)}g tambahan`;
        const anomNote = it.isCalorieAnomaly ? ` *(Catatan: kalori ${formatNumId(it.calories)} kkal terlihat tidak wajar, perlu cek label fisik)*` : '';
        return `• **${it.name}** (${it.brand ? it.brand + ', ' : ''}${it.size}): **${formatNumId(it.sugarPerPack)}g gula** (≈ ${toTeaspoons(it.sugarPerPack)} sdt, **${st.shortLabel}** — ${sugarKind}), ${it.calories !== null ? formatNumId(it.calories) + ' kkal' : 'kalori belum tercatat'}. *Sumber: ${srcTag}*.${anomNote}`;
      }).join('\n');

      const unknownNote = unknownItems.length > 0
        ? `\n\nCatatan: untuk produk yang datanya belum lengkap, cek baris **Gula Total × Jumlah Sajian** pada kemasan fisiknya ya.`
        : '';

      const customLinks = [];
      items.forEach(it => {
        if (it.sourceUrl && !customLinks.some(l => l.url === it.sourceUrl)) {
          customLinks.push({ title: `Sumber Produk: ${it.name} (${it.sourceName})`, url: it.sourceUrl });
        }
      });

      // Cek apakah ada varian lain di katalog untuk segmen umum (misal "UHT Rasa Cokelat")
      let variantNote = '';
      if (parts.some(pt => /(uht|susu).*(cokelat|coklat|stroberi|full cream|plain)/i.test(pt))) {
        const chocoMilkVariants = PRODUCTS.filter(p => p.category === 'Milk' && /cokelat|coklat/i.test(p.name));
        if (chocoMilkVariants.length >= 2 && items.some(it => it.category === 'Milk')) {
          const listStr = chocoMilkVariants
            .slice(0, 5)
            .map(v => `${v.name} (${v.size}: **${formatNumId(v.sugarPerPack)}g**)`)
            .join(', ');
          variantNote = `\n\nCatatan varian: di katalog ada beberapa ukuran **UHT Cokelat** (${listStr}), jadi beda ukuran kemasan juga ngaruh ke total gulanya.`;
        }
      }

      let budgetImpactLine = '';
      if (knownItems.length >= 2) {
        const lowest = [...knownItems].sort((a, b) => a.sugarPerPack - b.sugarPerPack)[0];
        const remIfLowest = roundOneDec(Math.max(coach.limit - (coach.todayTotal + lowest.sugarPerPack), 0));
        budgetImpactLine = `\n\nBuat target harianmu (${coach.limit}g, sisa **${formatNumId(coach.remaining)}g**), opsi yang lebih ringan yaitu **${lowest.name}** bakal nyisain jatah sekitar **${formatNumId(remIfLowest)}g** hari ini.`;
      }

      return {
        text: `${verdictLine}\n\nRincian perbandingannya:\n${detailLines}${unknownNote}${variantNote}${budgetImpactLine}\n\nKalau mau lihat tabel gizi lengkap berdampingan (lemak, natrium, karbo, protein), tinggal klik **Komparasi** di halaman **Produk**.`,
        healthLinks: customLinks.length > 0 ? customLinks : getRelevantHealthLinksByTopic('label_ing')
      };
    }
  }

  // 2b. Modul Ringkas Temuan Jurnal / Studi / Pedoman Ilmiah (diprioritaskan sebelum pencocokan produk tunggal)
  const journalReply = analyzeJournalOrGuidelineQuery(q, rawQuery, coach, userName);
  if (journalReply) return journalReply;

  // 3. Pertanyaan spesifik: Kenapa total gula 1 botol bisa lebih besar dari angka di tabel nilai gizi
  const asksServingVsBottle = /(1 botol|satu botol|total gula|isi bersih|per botol|per kemasan).*(lebih besar|lebih banyak|beda|tertulis|tabel|nilai gizi|sajian|100\s*ml)|(kenapa|mengapa).*(tabel nilai gizi|nilai gizi|takaran saji|per sajian|100\s*ml)/.test(q);
  if (asksServingVsBottle) {
    if (appState.guluContextMemory) appState.guluContextMemory.lastTopic = 'serving_vs_bottle';
    return {
      text: `Ini sering bikin terkecoh, ${userName}! Total gula 1 botol bisa lebih besar dari angka yang tertulis di tabel **Informasi Nilai Gizi** karena dua hal utama:\n\n• **Angka di tabel ditulis per Takaran Saji, bukan per 1 botol utuh:** Misalnya 1 botol 350 ml tertulis **2 sajian per kemasan** dengan gula 13–14g per sajian. Kalau kamu minum habis 1 botol, total gulanya otomatis dikali 2 (≈ 26–28g).\n• **Angka di label ditulis per 100 ml:** Contohnya pada **Teh Pucuk Harum Jasmine 350 ml**, kadar gulanya **7,5g per 100 ml**. Karena isi botolnya 350 ml (3,5 × 100 ml), total gula 1 botol penuhnya menjadi sekitar **26,3g** (≈ 6,6 sendok teh).\n• **Cara cek cepat sebelum minum:** Selalu lihat baris paling atas tabel gizi (*Jumlah Sajian per Kemasan*), lalu hitung **Gula Total × Jumlah Sajian** jika berencana menghabiskan 1 kemasan sekaligus.`,
      healthLinks: getRelevantHealthLinksByTopic('label_ing')
    };
  }

  // 4. Pertanyaan spesifik: Kenapa batas gula harian segini (misal 40g) & keterkaitannya dengan usia, aktivitas, tujuan, serta sisa jatah hari ini
  const asksWhyLimit = /(kenapa|mengapa|alasan|dasar|rumus|terhubung|hubungannya|kaitan).*(batas|target|jatah|gula harian|40g|50g|30g|usia|umur|aktivitas|tujuan)|(batas|target|jatah|gula harian).*(kenapa|mengapa|alasan|terhubung|usia|aktivitas|tujuan)/.test(q);
  if (asksWhyLimit) {
    const ageLabels = {
      remaja: 'Remaja (13–20 thn) — acuan dasar 40g/hari (≈ 10 sdt)',
      dewasa: 'Dewasa (21–49 / 30–40 thn) — acuan dasar 40g/hari (batas umum harian 50g/hari)',
      lansia: 'Lansia (50+ thn) — acuan dasar 30g/hari (≈ 7,5 sdt)'
    };
    const actLabels = {
      santai: 'Banyak Duduk / Santai (-5g)',
      cukup: 'Cukup Aktif (0g)',
      aktif: 'Sangat Aktif / Olahraga (+5g)'
    };
    const goalLabels = {
      umum: 'Jaga Batas Aman Umum (0g)',
      kurangi: 'Kurangi Minuman Manis (-5g)',
      ketat: 'Kontrol Ketat / Diet (-10g)'
    };

    const ageText = ageLabels[quiz.ageGroup] || ageLabels.remaja;
    const actText = actLabels[quiz.activity] || actLabels.cukup;
    const goalText = goalLabels[quiz.goal] || goalLabels.umum;
    const remStatus = coach.todayTotal >= coach.limit
      ? `sudah kepakai semua (asupan hari ini **${formatNumId(roundOneDec(coach.todayTotal))}g** dari target **${coach.limit}g**—sebaiknya stop minuman manis dulu dan minum air putih)`
      : `masih sisa **${formatNumId(roundOneDec(coach.remaining))}g** (sudah terpakai **${formatNumId(roundOneDec(coach.todayTotal))}g** dari target **${coach.limit}g**)`;

    if (appState.guluContextMemory) appState.guluContextMemory.lastTopic = 'daily_limit';
    return {
      text: `Target gulamu saat ini **${coach.limit}g/hari** (≈ ${toTeaspoons(coach.limit)} sendok teh) karena dihitung langsung dari pengaturan profil & kontrol takaran gula di Sugar Check!, bukan angka asal:\n\n• **1. Kelompok Usia:** ${ageText}.\n• **2. Aktivitas Harian:** ${actText}.\n• **3. Tujuan Kontrol Gula:** ${goalText}.\n• **Sisa Jatah Hari Ini:** Saat ini jatahmu ${remStatus}.\n\nSebagai acuan umum, **Kemenkes RI** menetapkan batas maksimal konsumsi gula **50g/hari** (≈ 12,5 sdt), sedangkan **WHO** menyarankan target lebih rendah (<10% energi, idealnya <5% atau sekitar 25g/hari). Angka **${coach.limit}g** ini adalah batas kontrol pribadimu di web—kalau mau diubah, kamu bisa atur langsung di bagian *Kontrol & Analisis Takaran Gula Harian* pada menu **Catatan Gula & Profil**.`,
      healthLinks: getRelevantHealthLinksByTopic('daily_limit')
    };
  }

  // 5. Pertanyaan spesifik: Frekuensi minum gula 0g / pemanis non-kalori / kafein / minuman energi
  const asksFrequencyOrZero = /(sesering apa|terlalu sering|boleh diminum|boleh minum|sering minum|frekuensi).*(0g|nol gula|tanpa gula|pemanis|buatan|non-kalori|kafein|energi|energy)|(0g|pemanis|buatan|non-kalori|kafein|energi).*(sesering|terlalu sering|boleh|sering|frekuensi)/.test(q);
  if (asksFrequencyOrZero) {
    if (appState.guluContextMemory) appState.guluContextMemory.lastTopic = 'frequency_zero';
    return {
      text: `Gula **0g** artinya minuman itu tidak menambah jatah gram gulamu, ${userName}—tapi **tidak otomatis berarti boleh diminum sesering mungkin**. Pembagiannya begini:\n\n• **Cocok untuk Rutin / Hidrasi:** Air mineral dan minuman tawar alami (seperti teh tawar tanpa gula dan tanpa pemanis buatan).\n• **Boleh, Tapi Batasi Frekuensinya (Pemanis Non-Kalori):** Minuman 0g berpemanis sukralosa, aspartam, asesulfam-K, atau stevia lebih aman dari lonjakan gula darah dibanding versi manis, tapi sebaiknya tetap jadi selingan dan bukan pengganti air putih.\n• **Boleh, Jangan Terlalu Sering (Kafein / Minuman Energi):** Meski gulanya 0g, kafein dan stimulan di kopi pekat atau minuman energi kalau dikonsumsi berlebih bisa memicu jantung berdebar, susah tidur, atau rasa lelah berlebih.`,
      healthLinks: getRelevantHealthLinksByTopic('frequency_zero')
    };
  }
  // 6. Pertanyaan lanjutan & fokus ke produk yang sama di memori sesi
  const normQ = normalizeCasualQueryText(q);
  const asksHalfPortion = /\b(setengah|separuh|1 2|setengahnya|sebagian|seperempat)\b/.test(normQ);
  const asksSaferSwap = /\b(ganti apa|pengganti|alternatif|lebih aman|lebih rendah|opsi lain|mirip tapi)\b/.test(normQ);
  const asksCompareOther = /\b(banding|dibanding|vs|versus|mana yang lebih|lebih banyak gula|lebih tinggi gula|lebih rendah gula|selisih gula|atau)\b/.test(normQ);
  const hasExplicitRef = /\b(barusan|tadi|hasil scan|produk ini|minuman ini|yang itu|ini|itu|tdi|brusan|yng ini|yng itu)\b/.test(normQ);

  // Deteksi apakah user menyebut produk spesifik yang jelas berbeda dari produk aktif di memori
  const queryWithoutQuestionWords = normQ
    .replace(/\b(kalau|klo|jika|bila|gimana|bagaimana|berapa|kandungan|kalori|gula|gulanya|manis|aman|sehat|porsi|setengah|separuh|setengahnya|sebagian|seperempat|ganti|pengganti|alternatif|lebih|yang|yg|sih|dong|ya|aja|deh|minum|minm|cek|tanya|gulu|hari|ini|jatah|sisa|target|boleh|cocok|efek|dampak)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const explicitProdMatch = queryWithoutQuestionWords.length >= 2 ? findBestCandidateInSegment(queryWithoutQuestionWords) : null;

  let targetItem = null;
  let targetRawProduct = null;

  if (explicitProdMatch && explicitProdMatch.record) {
    targetItem = explicitProdMatch.record;
    targetRawProduct = explicitProdMatch.rawProduct || null;
    if (!explicitProdMatch.fromMemory && targetRawProduct && typeof recordGuluContextItem === 'function') {
      recordGuluContextItem(targetRawProduct, { foundInCatalog: true, sourceType: 'katalog_internal', sourceName: 'Katalog Sugar Check!', topic: 'sticky_product' });
    }
  } else if (recentMemory.length > 0 && !asksCompareOther) {
    // Pertahankan produk yang sama dari memori sesi (scan / klik produk / obrolan sebelumnya)
    targetItem = recentMemory[0];
    if (typeof recordGuluContextItem === 'function') {
      recordGuluContextItem(targetItem, {
        foundInCatalog: targetItem.foundInCatalog !== false,
        sourceType: targetItem.sourceType || 'katalog_internal',
        sourceName: targetItem.sourceName || 'Katalog Sugar Check!',
        sourceUrl: targetItem.sourceUrl || null,
        topic: 'sticky_product'
      });
    }
  }

  if (targetItem) {
    const it = targetItem;
    const srcTag = it.sourceType === 'katalog_internal' ? 'Katalog Sugar Check!' : `${it.sourceName} (Luar Katalog)`;
    const links = it.sourceUrl ? [{ title: `Sumber Produk: ${it.name} (${it.sourceName})`, url: it.sourceUrl }] : [];

    if (it.sugarPerPack === null || it.dataStatus === 'belum_lengkap') {
      return {
        text: `Masih di **${it.name}** (${it.size} — *${srcTag}*): status datanya **Belum Terdaftar di Database / belum lengkap**, jadi Gulu nggak ngarang angka 0g ya.\n\nUntuk ngecek langsung di kemasannya, lihat baris **Gula Total** di tabel Informasi Nilai Gizi lalu kalikan dengan **Jumlah Sajian per Kemasan** (1 sdt = 4g gula). Kalau mau, kamu juga bisa tempel teks tabel gizinya di menu **Scan** biar dihitungin.`,
        healthLinks: links.length ? links : getRelevantHealthLinksByTopic('label_ing')
      };
    }

    if (asksHalfPortion) {
      const halfSugar = roundOneDec(it.sugarPerPack / 2);
      const halfCal = it.calories !== null ? roundOneDec(it.calories / 2) : null;
      const afterHalf = roundOneDec(coach.todayTotal + halfSugar);
      const remHalf = roundOneDec(Math.max(coach.limit - afterHalf, 0));
      const pctHalf = toDailyPercent(halfSugar);
      return {
        text: `Masih bahas **${it.name}** (${it.size}) ya: kalau diminum **setengahnya aja**, gulanya jadi **${formatNumId(halfSugar)}g** (≈ ${toTeaspoons(halfSugar)} sdt, atau **${pctHalf}%** dari target harianmu ${coach.limit}g)${halfCal !== null ? ` dan sekitar **${formatNumId(halfCal)} kkal**` : ''}.\n\n• **Dampak ke jatah hari ini:** Total gulamu bakal jadi **${formatNumId(afterHalf)}g / ${coach.limit}g** (${afterHalf >= coach.limit ? 'tetap mepet/melewati batas, mending imbangi air putih ya' : `sisa jatah masih aman di **${formatNumId(remHalf)}g**`}).\n• **Catatan produk:** Total 1 kemasan penuhnya **${formatNumId(it.sugarPerPack)}g gula** (${it.calories !== null ? formatNumId(it.calories) + ' kkal' : 'kalori belum tercatat'}).`,
        healthLinks: links
      };
    }

    if (asksSaferSwap) {
      const swaps = getLowSugarRecommendations(it.category || 'Teh', it.id, 3);
      const swapLines = swaps.map(p => {
        const saved = roundOneDec(Math.max(it.sugarPerPack - p.sugarPerPack, 0));
        return `• **${p.name}** (${p.brand}, ${p.size}) — **${formatNumId(p.sugarPerPack)}g gula** (${p.calories} kkal) → hemat **${formatNumId(saved)}g gula** dibanding ${it.name}.`;
      }).join('\n');
      return {
        text: `Masih fokus ke **${it.name}** (${formatNumId(it.sugarPerPack)}g gula): kalau mau opsi lain yang lebih ringan buat jatah harianmu (sisa **${formatNumId(coach.remaining)}g** dari **${coach.limit}g**), ini 3 pilihan rendah gula (≤ 5g):\n\n${swapLines}`,
        healthLinks: links
      };
    }

    const st = getSugarStatus(it.sugarPerPack);
    const pct = toDailyPercent(it.sugarPerPack);
    const afterTotal = roundOneDec(coach.todayTotal + it.sugarPerPack);
    const remAfter = roundOneDec(Math.max(coach.limit - afterTotal, 0));
    const sugarKind = it.sugarPerPack === 0
      ? (it.sweetenerType === 'pemanis_non_kalori' ? '0g gula pasir (pemanis non-kalori)' : '0g tawar alami')
      : `${formatNumId(it.naturalSugar)}g gula alami + ${formatNumId(it.addedSugar)}g gula tambahan`;
    const anomLine = it.isCalorieAnomaly
      ? `\n• **Catatan Kewajaran Data:** Kalori (${formatNumId(it.calories)} kkal) dari sumber luar terlihat tidak wajar—sebaiknya cek ulang ke label fisik.`
      : '';
    return {
      text: `Masih di **${it.name}** (${it.brand ? it.brand + ', ' : ''}${it.size} — *${srcTag}*):\n\n• **Kadar Gula:** ${st.label} — **${formatNumId(it.sugarPerPack)}g** (≈ ${toTeaspoons(it.sugarPerPack)} sdt, atau **${pct}%** dari target harianmu ${coach.limit}g).\n• **Jenis Gula:** ${sugarKind}.\n• **Kalori & Gizi Lain:** ${it.calories !== null ? formatNumId(it.calories) + ' kkal' : 'kalori belum tercatat'} | Lemak ${formatNumId(it.fat || 0)}g | Karbo ${formatNumId(it.carbs || 0)}g | Protein ${formatNumId(it.protein || 0)}g | Natrium ${it.sodium || 0}mg.\n• **Dampak ke Jatah Hari Ini:** Kalau diminum habis, total gulamu jadi **${formatNumId(afterTotal)}g / ${coach.limit}g** (${afterTotal >= coach.limit ? 'sudah melewati batas harian—segera imbangi air putih ya' : `sisa jatah tinggal **${formatNumId(remAfter)}g**`}).\n• **Catatan Porsi & Frekuensi:** ${it.servingNote || 'Perhatikan jumlah sajian pada label.'} **${it.frequencyVerdict}** — ${it.frequencyNote}${anomLine}`,
      healthLinks: links
    };
  }

  // 6d. Pendamping saat user pengen minum manis / haus / ngantuk / bingung pilih minuman
  if (/\b(pengen.*manis|ingin.*manis|lagi haus|haus banget|ngantuk|bingung mau minum|minum apa ya|enaknya minum apa)\b/.test(normQ)) {
    const isSleepy = /\b(ngantuk|kopi)\b/.test(normQ);
    const targetCat = isSleepy ? 'Kopi' : 'Teh';
    const picks = getLowSugarRecommendations(targetCat, null, 3);
    const pickLines = picks.map(p => `• **${p.name}** (${p.brand}, ${p.size}) — **${formatNumId(p.sugarPerPack)}g gula** (${p.calories} kkal)`).join('\n');
    const budgetMsg = coach.todayTotal >= coach.limit
      ? `Hari ini asupan gulamu sudah di **${formatNumId(coach.todayTotal)}g / ${coach.limit}g**, jadi sebaiknya stop dulu minuman manis dan utamakan **air putih** atau pilihan **0g gula** ya.`
      : `Sisa jatah gulamu hari ini masih **${formatNumId(coach.remaining)}g** dari target **${coach.limit}g**. Biar nggak cepat jebol, pilih dulu yang rendah gula (≤ 5g).`;
    return {
      text: `Santai, ${userName}! ${budgetMsg}\n\nKalau mau yang tetap segar${isSleepy ? ' dan bantu melek tanpa lonjakan gula' : ''}, ini 3 pilihan aman dari katalog:\n${pickLines}\n\nKalau kamu lagi pegang kemasan tertentu, tinggal scan barcodenya atau sebut namanya biar Gulu hitungkan langsung.`
    };
  }



  // 7. Coach Catatan Harian & Riwayat 3-7 Hari
  if (/riwayat|catatan|sisa jatah|jatah gula|overlimit|kelebihan|evaluasi hari|hari ini|minggu ini|3 hari|7 hari/.test(q)) {
    const topStr = coach.topDrink ? `• Penyumbang gula terbesar 7 hari terakhir: **${coach.topDrink[0]}** (total ${formatNumId(roundOneDec(coach.topDrink[1]))}g).` : '• Belum ada riwayat minuman manis yang tercatat di 7 hari terakhir.';
    const peakStr = (coach.peakTime && coach.peakTime[1] > 0) ? `• Waktu paling sering minum manis: **${coach.peakTime[0]}** (${formatNumId(roundOneDec(coach.peakTime[1]))}g).` : '• Pola jam minum manismu masih cukup terkendali.';
    const tipStr = coach.todayTotal >= coach.limit
      ? `Karena hari ini kamu sudah mencapai **${formatNumId(roundOneDec(coach.todayTotal))}g** dari target **${coach.limit}g**, tahan dulu minuman manis kemasan, minum **1–2 gelas air putih**, dan kalau butuh minuman kemasan pilih yang 0g tawar alami seperti **Oi Ocha** atau **Air Mineral**.`
      : `Sisa jatah gulamu hari ini masih **${formatNumId(roundOneDec(coach.remaining))}g** (dari target **${coach.limit}g**). Biar aman sampai malam, utamakan pilihan rendah gula ≤ 5g ya.`;
    return {
      text: `Ini gambaran catatan gulamu, ${userName} (*sumber: catatan harian pribadimu di Sugar Check! & katalog 200 produk*):\n\n• **Asupan Hari Ini:** **${formatNumId(roundOneDec(coach.todayTotal))}g** dari target **${coach.limit}g** (sisa **${formatNumId(roundOneDec(coach.remaining))}g**).\n• **7 Hari Terakhir:** mencapai/melewati batas pada **${coach.overlimitDays} hari** (dari ${coach.totalDrinks7d} minuman tercatat).\n${topStr}\n${peakStr}\n\n${tipStr}`
    };
  }

  // 8. Pencari Spesifik dari Dataset Asli (rendah gula <= 5g, kategori tertentu, saset, dll.)
  if (/(terendah|paling rendah|rendah gula|rekomendasi|bawah 5|0g|tanpa gula|alternatif)/.test(q)) {
    let pool = PRODUCTS.filter(p => p.sugarPerPack <= 5);
    if (q.includes('saset') || q.includes('sachet')) pool = pool.filter(p => p.packagingType === 'sachet');
    if (q.includes('kopi') && q.includes('teh')) pool = pool.filter(p => p.category === 'Kopi' || p.category === 'Teh');
    else if (q.includes('kopi')) pool = pool.filter(p => p.category === 'Kopi' || (p.packagingType === 'sachet' && /kopi|coffee|nescafe|kapal api|luwak|torabika|good day/i.test(p.name)));
    else if (q.includes('teh')) pool = pool.filter(p => p.category === 'Teh');
    else if (q.includes('susu') || q.includes('milk')) pool = pool.filter(p => p.category === 'Milk');
    else if (q.includes('soda')) pool = pool.filter(p => p.category === 'Soda');
    else if (q.includes('yogurt')) pool = pool.filter(p => p.category === 'Yogurt');
    else if (q.includes('jus') || q.includes('juice')) pool = pool.filter(p => p.category === 'Juice');
    else if (q.includes('kelapa') || q.includes('coconut')) pool = pool.filter(p => p.category === 'Ice Coconut');
    else if (q.includes('isotonik') || q.includes('energi') || q.includes('energy')) pool = pool.filter(p => p.category === 'Isotonik & Energi' || p.category === 'Energi & Saset');

    pool = pool.sort((a, b) => a.sugarPerPack - b.sugarPerPack || a.calories - b.calories).slice(0, 6);
    if (pool.length > 0) {
      const lines = pool.map(p => {
        const sw = p.sugarPerPack === 0
          ? (p.sweetenerType === 'pemanis_non_kalori' ? '0g • pemanis non-kalori (batasi frekuensi)' : '0g • tawar alami')
          : `${formatNumId(roundOneDec(p.sugarPerPack))}g gula`;
        return `• **[${p.category}] ${p.name}** (${p.brand}, ${p.size}): ${sw}, ${formatNumId(roundOneDec(p.calories))} kkal`;
      }).join('\n');
      return {
        text: `Berdasarkan katalog **200 produk Sugar Check!**, ini beberapa opsi rendah gula (≤ 5g) yang bisa kamu pilih:\n\n${lines}\n\nCatatan: kalau ada yang memakai pemanis non-kalori atau kafein, tetap jadikan selingan dan utamakan air putih untuk harian ya. Mau bandingkan nutrisi lengkapnya? Pilih hingga 6 produk di halaman **Produk**.`
      };
    }
  }

  // 9. Pencocokan produk tunggal (dari memori_sesi_gulu maupun katalog 200 produk)
  const singleMatch = findBestCandidateInSegment(q);
  if (singleMatch && singleMatch.record) {
    const rec = singleMatch.record;
    if (!singleMatch.fromMemory && singleMatch.rawProduct) {
      recordGuluContextItem(singleMatch.rawProduct, { foundInCatalog: true, sourceType: 'katalog_internal', sourceName: 'Katalog Sugar Check!', topic: 'product_detail' });
    }
    const srcTag = rec.sourceType === 'katalog_internal' ? 'Katalog Sugar Check!' : `${rec.sourceName} (Luar Katalog)`;
    const links = rec.sourceUrl ? [{ title: `Sumber Produk: ${rec.name} (${rec.sourceName})`, url: rec.sourceUrl }] : [];

    if (rec.sugarPerPack === null || rec.dataStatus === 'belum_lengkap') {
      return {
        text: `Produk **${rec.name}** tercatat dari *${srcTag}*, namun data gulanya belum lengkap sehingga Gulu tidak menampilkan 0g palsu. Cek langsung label **Informasi Nilai Gizi** pada kemasannya ya.`,
        healthLinks: links.length ? links : getRelevantHealthLinksByTopic('label_ing')
      };
    }

    const st = getSugarStatus(rec.sugarPerPack);
    const pct = toDailyPercent(rec.sugarPerPack);
    const afterTotal = roundOneDec(coach.todayTotal + rec.sugarPerPack);
    const remAfter = roundOneDec(Math.max(coach.limit - afterTotal, 0));
    const sweetenerNote = rec.sugarPerPack === 0
      ? (rec.sweetenerType === 'pemanis_non_kalori'
          ? 'Gulanya 0g karena menggunakan pemanis non-kalori (bukan gula pasir).'
          : 'Gulanya 0g tawar alami tanpa gula tambahan maupun pemanis buatan.')
      : `Kandungan gulanya terdiri dari ${formatNumId(rec.naturalSugar)}g gula alami dan ${formatNumId(rec.addedSugar)}g gula tambahan.`;
    const sachetNote = rec.packagingType === 'sachet'
      ? '\n• **Catatan Saset:** Angka ini adalah takaran murni 1 saset sebelum ditambah gula pasir atau kental manis.'
      : '';
    const anomNote = rec.isCalorieAnomaly
      ? `\n• **Peringatan Data:** Angka kalori (${formatNumId(rec.calories)} kkal) terlihat tidak wajar—verifikasi lagi ke kemasan fisik.`
      : '';
    const rawForRec = singleMatch.rawProduct || rec;
    const recs = getSmartScanRecommendations(rawForRec, false, 3);
    const recBlock = rec.sugarPerPack <= 5
      ? (recs.length ? `\n\nProduk ini sudah rendah gula (${formatNumId(rec.sugarPerPack)}g). Opsi lain sejenis di kategori ${rec.category}:\n` + recs.map(r => `• **${r.name}** (${r.brand}): ${formatNumId(roundOneDec(r.sugarPerPack))}g gula`).join('\n') : '')
      : (recs.length ? `\n\nAlternatif lebih rendah gula di kategori ${rec.category} (< ${formatNumId(rec.sugarPerPack)}g):\n` + recs.map(r => `• **${r.name}** (${r.brand}): ${formatNumId(roundOneDec(r.sugarPerPack))}g gula — hemat ${formatNumId(roundOneDec(rec.sugarPerPack - r.sugarPerPack))}g`).join('\n') : '');

    return {
      text: `Ini detail **${rec.name}** (${rec.brand ? rec.brand + ', ' : ''}${rec.size}) dari *${srcTag}*:\n\n• **Status Gula:** ${st.label} — **${formatNumId(rec.sugarPerPack)}g** (≈ ${toTeaspoons(rec.sugarPerPack)} sdt, atau **${pct}%** dari targetmu ${coach.limit}g).\n• **Takaran Saji & Pemanis:** ${rec.servingNote || 'Perhatikan jumlah sajian pada label kemasan.'} ${sweetenerNote}${sachetNote}\n• **Dampak ke Hari Ini:** Kalau diminum sekarang, total gulamu jadi **${formatNumId(afterTotal)}g / ${coach.limit}g** (${afterTotal >= coach.limit ? 'sudah melewati batas target—minum air putih ya!' : `sisa jatah ${formatNumId(remAfter)}g`}).\n• **Gizi Lainnya:** ${rec.calories !== null ? formatNumId(rec.calories) + ' kkal' : 'kalori belum tercatat'} | Lemak ${formatNumId(rec.fat)}g | Karbo ${formatNumId(rec.carbs)}g | Protein ${formatNumId(rec.protein)}g | Natrium ${rec.sodium}mg.\n• **Frekuensi & Sumber:** **${rec.frequencyVerdict}** — ${rec.frequencyNote} *(Sumber: ${srcTag})*${anomNote}${recBlock}`,
      healthLinks: links
    };
  }

  // 10. Topik Umum Kesehatan -> SERTAKAN LINK RUJUKAN YANG RELEVAN DENGAN TOPIK
  if (/batas|harian|50g|dampak|bahaya|penyakit|diabetes|obesitas|kemenkes|who/.test(q)) {
    return {
      text: `Secara umum, **Kemenkes RI** menetapkan batas konsumsi gula maksimal **50g/hari** (≈ 12,5 sdt), sementara **WHO** menyarankan target lebih ketat di bawah **25g/hari** (< 5% energi total) untuk perlindungan kesehatan jangka panjang.\n\nTerlalu sering kelebihan gula berkaitan dengan risiko diabetes melitus tipe 2, obesitas, kerusakan gigi, dan gangguan metabolik. Di Sugar Check!, target harianmu saat ini **${coach.limit}g/hari**—sudah disesuaikan dengan profil dan pengaturan kontrol gulamu.`,
      healthLinks: getRelevantHealthLinksByTopic('daily_limit')
    };
  }

  if (/alami|tambahan|pemanis|buatan|stevia|sukralosa|aspartam|laktosa|sukrosa|fruktosa/.test(q)) {
    return {
      text: `Bedanya tiga jenis sumber rasa manis yang sering muncul di minuman kemasan:\n\n• **Gula Alami:** Gula yang memang sudah ada di bahan dasarnya (seperti laktosa pada susu plain atau gula alami air kelapa).\n• **Gula Tambahan:** Gula pasir, sirup fruktosa, atau pemanis cair yang ditambahkan saat produksi.\n• **Pemanis Non-Kalori (0g Gula):** Memberi rasa manis tanpa gula pasir (misalnya pada varian Zero/diet atau pemanis saset). Lebih rendah gula dibanding minuman manis biasa, tapi tetap sebaiknya tidak diminum terlalu sering dan utamakan air putih.`,
      healthLinks: getRelevantHealthLinksByTopic('sweetener')
    };
  }

  if (/takaran|saji|label|tabel|nilai gizi|kalori|lemak|natrium|scan|translate|terjemah|bpom/.test(q)) {
    return {
      text: `Biar tidak salah hitung saat membaca tabel **Informasi Nilai Gizi**:\n\n• **Cek Jumlah Sajian per Kemasan:** Kalau 1 botol berisi 2 sajian, total gulanya adalah angka per sajian dikali 2.\n• **Cek Satuan per 100 ml:** Jika label memakai takaran per 100 ml, kalikan sesuai volume botol (misal 350 ml berarti × 3,5).\n• **Perhatikan Saset & Tambahan:** Angka di saset biasanya takaran murni sebelum ditambah gula pasir atau kental manis.`,
      healthLinks: getRelevantHealthLinksByTopic('label_ing')
    };
  }

  if (/^(halo|hai|hi|hello|pagi|siang|sore|malam|terima kasih|makasih|thanks|oke|ok|produk|katalog|daftar|menu)\b/.test(q)) {
    return {
      text: `Halo ${userName}! Ada yang mau dicek soal minuman kemasan, perbandingan dua minuman, alasan target harianmu (${coach.limit}g), atau catatan gulamu hari ini? Tinggal ketik aja pertanyaannya.`
    };
  }
  // 10b. Panduan fitur & cara pakai website Sugar Check!
  if (/\b(fitur|cara pakai|cara menggunakan|panduan web|menu di web|komparasi|bandingin|scan barcode|label asing|belum terdaftar di database|air putih|alarm)\b/.test(normQ)) {
    return {
      text: `Ringkasan fitur di **Sugar Check!** biar makin gampang dipake:\n\n• **Produk & Komparasi:** Cari dari 200 minuman/saset, saring berdasarkan kategori, kemasan, atau level gula (Hijau ≤ 5g, Kuning 6–15g, Merah > 15g), lalu bandingkan hingga 6 produk sekaligus.\n• **Scan:** Cek barcode 2 lapis (katalog lokal lalu Open Food Facts), cek kualitas foto, atau terjemahkan teks label bahasa asing. Kalau produk belum ada di database, Gulu jujur bilang belum terdaftar tanpa mengarang 0g.\n• **Tanya AI (Gulu):** Tanya kadar gula, simulasi setengah porsi, cari alternatif ≤ 5g, atau bandingkan minuman secara lokal & instan.\n• **Catatan Gula & Profil:** Pantau total gula harian, atur target berdasarkan usia/aktivitas/tujuan, cek kalender riwayat, dan aktifkan pengingat air putih saat batas tercapai.`
    };
  }


  // 11. Penjaga topik ramah untuk pertanyaan umum di luar domain minuman/gula
  const domainKeywords = /gula|minum|minuman|kemasan|saset|sachet|kalori|lemak|protein|karbo|natrium|garam|gizi|nutrisi|diet|sehat|diabetes|manis|tawar|kopi|teh|susu|jus|yogurt|soda|kelapa|barcode|scan|catatan|harian|sendok|katalog|banding|produk|sugar|drink|milk|juice|coffee|tea|water|air|botol|saji|label/;
  if (!domainKeywords.test(q)) {
    return {
      text: `Maaf ya ${userName}, Gulu belum bisa jawab topik di luar minuman kemasan, kadar gula, dan catatan gula harian di Sugar Check!. Coba tanyakan nama minuman, perbandingan dua minuman, cara baca label, atau evaluasi catatan gulamu hari ini.`
    };
  }

  return {
    text: `Siap bantu, ${userName}! Kamu bisa tanya nama minuman tertentu (misalnya *"Teh Melati"* atau *"Oi Ocha"*), membandingkan dua minuman (misalnya *"Teh Pucuk Harum Jasmine atau Ultra Milk Cokelat?"*), nanya kenapa target gulamu **${coach.limit}g**, atau tanya cara baca takaran saji di tabel gizi.`
  };
}

// 9. CATATAN HARIAN GULA (DETAIL PRODUK, RIWAYAT PER HARI & ALARM 50g)
// =========================================================================
function getDayLog(dateKey) {
  return Array.isArray(appState.dailyHistory[dateKey]) ? appState.dailyHistory[dateKey] : [];
}

function roundOneDec(val) {
  const n = Number(val) || 0;
  return Math.round(n * 10) / 10;
}

function formatNumId(val) {
  const r = roundOneDec(val);
  return Number.isInteger(r) ? String(r) : r.toFixed(1).replace('.', ',');
}

function getPackagingLabelId(product) {
  if (!product) return 'kemasan';
  if (product.packagingDesc && String(product.packagingDesc).trim() !== '') {
    return String(product.packagingDesc).trim();
  }
  const map = {
    bottle: 'botol plastik',
    glass: 'botol kaca',
    can: 'kaleng',
    carton: 'kotak UHT',
    kardus: 'kardus',
    pouch: 'pouch / cup',
    sachet: 'saset seduh'
  };
  return map[product.bottleType] || (product.packagingType === 'sachet' ? 'saset seduh' : 'botol plastik');
}

function buildPer100mlFromProduct(p) {
  if (p && p.per100ml && typeof p.per100ml === 'object') return p.per100ml;
  const vol = Math.max(1, Number(p?.volumeMl) || 250);
  const f = 100 / vol;
  return {
    calories: roundOneDec((Number(p?.calories) || 0) * f),
    carbs: roundOneDec((Number(p?.carbs) || 0) * f),
    sugar: p?.sugarPer100ml !== undefined ? roundOneDec(p.sugarPer100ml) : roundOneDec((Number(p?.sugarPerPack) || 0) * f),
    fat: roundOneDec((Number(p?.fat) || 0) * f),
    protein: roundOneDec((Number(p?.protein) || 0) * f),
    sodiumMg: Math.round((Number(p?.sodium) || 0) * f)
  };
}

function analyzeSugarPositionInIngredients(ingredientsText) {
  if (!ingredientsText || typeof ingredientsText !== 'string') return null;
  const parts = ingredientsText.split(/[,;]+/).map(s => s.trim()).filter(Boolean);
  if (parts.length < 2) return null;
  const sugarIdx = parts.findIndex(item => /\b(gula|sugar|sukrosa|sucrose|fruktosa|sirup|syrup|dekstrosa|glukosa)\b/i.test(item));
  if (sugarIdx === -1) return null;
  const rank = sugarIdx + 1;
  if (rank === 1) {
    return 'Gula berada di urutan ke-1 (bahan terbanyak) pada daftar komposisi.';
  }
  if (rank === 2) {
    return `Gula berada di urutan ke-2 komposisi tepat setelah ${parts[0].toLowerCase()}, menandakan porsi gula tambahan cukup dominan.`;
  }
  if (rank <= 4) {
    return `Gula tercatat pada urutan ke-${rank} dalam daftar komposisi.`;
  }
  return null;
}

function getDayTotalSugar(dateKey) {
  const sum = getDayLog(dateKey).reduce((acc, item) => acc + (Number(item.sugarPerPack) || 0), 0);
  return roundOneDec(sum);
}

function addProductIdToDailyLog(productId) {
  const p = getProductById(productId);
  if (!p) return;
  addItemToDailyLog(p);
}

function addItemToDailyLog(productObj) {
  if (!appState.isLoggedIn) {
    appState.pendingLogItem = productObj;
    appState.pendingRedirect = appState.currentPage;
    closeProductModal();
    openAuthGuardModal('Login dulu agar catatan gula harianmu dapat tersimpan.');
    return;
  }

  const todayKey = getDateKey();
  if (!Array.isArray(appState.dailyHistory[todayKey])) {
    appState.dailyHistory[todayKey] = [];
  }

  const entry = buildLogEntryFromProduct(productObj, getCurrentTimeStr());
  appState.dailyHistory[todayKey].unshift(entry);
  appState.selectedDateKey = todayKey;

  saveSession();
  renderDailyTracker();
  if (typeof renderComparePanel === 'function' && appState.compareIds.length > 0) renderComparePanel();

  const newTotal = getDayTotalSugar(todayKey);
  if (newTotal >= getUserDailyLimit()) {
    startContinuousSugarAlarm();
    openWaterAlertModal(newTotal);
    const msgWarn = newTotal > getUserDailyLimit()
      ? `Peringatan! Total gula hari ini ${newTotal}g (melebihi batas harian). Segera minum air putih!`
      : `Peringatan! Total gula hari ini sudah pas ${newTotal}g (memenuhi batas harian). Segera minum air putih!`;
    showToast(msgWarn, 'error');
  } else {
    showToast(`${entry.name} (+${entry.sugarPerPack}g gula) ditambahkan ke Catatan Hari Ini.`);
  }
}

function removeFromDailyLog(dateKey, logId) {
  if (!Array.isArray(appState.dailyHistory[dateKey])) return;
  appState.dailyHistory[dateKey] = appState.dailyHistory[dateKey].filter(item => item.logId !== logId);
  saveSession();
  renderDailyTracker();
  showToast('Item dihapus dari catatan gula.', 'info');
}

function resetSelectedDayLog() {
  const key = appState.selectedDateKey || getDateKey();
  appState.dailyHistory[key] = [];
  saveSession();
  renderDailyTracker();
  showToast(`Catatan gula tanggal ${key} telah direset.`, 'info');
}

function selectHistoryDate(dateKey) {
  if (!dateKey) return;
  appState.selectedDateKey = dateKey;
  renderDailyTracker();
}

function renderDailyTracker() {
  const todayKey = getDateKey();
  const activeKey = appState.selectedDateKey || todayKey;
  const activeLogs = getDayLog(activeKey);
  const totalGram = getDayTotalSugar(activeKey);
  const todayTotal = getDayTotalSugar(todayKey);

  // Sync Navbar badge (selalu menampilkan total HARI INI)
  const navDaily = document.getElementById('nav-daily-sugar');
  const navDot = document.getElementById('nav-sugar-dot');
  if (navDaily) navDaily.textContent = `${todayTotal}g`;
  if (navDot) {
    navDot.className = todayTotal <= 25
      ? 'w-2 h-2 rounded-full bg-[#059669]'
      : todayTotal < getUserDailyLimit()
        ? 'w-2 h-2 rounded-full bg-[#EAB308]'
        : 'w-2 h-2 rounded-full bg-[#DC2626]';
  }

  // Banner peringatan air putih (muncul otomatis jika HARI INI > 50g)
  const waterBanner = document.getElementById('overlimit-water-banner');
  const waterText = document.getElementById('overlimit-water-text');
  if (waterBanner) {
    if (todayTotal >= getUserDailyLimit()) {
      waterBanner.classList.remove('hidden');
      if (waterText) {
        const diffMsg = todayTotal > getUserDailyLimit()
          ? `melebihi batas harian sebesar +${todayTotal - getUserDailyLimit()}g`
          : `telah memenuhi batas harian 50g`;
        waterText.textContent = `Total gula hari ini sudah mencapai ${todayTotal}g (${diffMsg}). Hentikan dulu minuman manis kemasan dan segera perbanyak minum air putih.`;
      }
    } else {
      waterBanner.classList.add('hidden');
    }
  }

  const headingEl = document.getElementById('tracker-date-heading');
  const datePicker = document.getElementById('history-date-picker');
  if (headingEl) headingEl.textContent = `Catatan Gula — ${formatDateIndonesian(activeKey)}`;
  if (datePicker) datePicker.value = activeKey;

  const pct = toDailyPercent(totalGram);
  const barWidth = Math.min(pct, 100);
  const remaining = Math.max(getUserDailyLimit() - totalGram, 0);

  const totalEl = document.getElementById('tracker-total-gram');
  const tspEl = document.getElementById('tracker-total-tsp');
  const pctEl = document.getElementById('tracker-percent');
  const remEl = document.getElementById('tracker-remaining');
  const barEl = document.getElementById('tracker-progress-bar');
  const badgeEl = document.getElementById('tracker-status-badge');

  if (totalEl) totalEl.textContent = `${totalGram}g`;
  if (tspEl) tspEl.textContent = `(≈ ${toTeaspoons(totalGram)} sdt)`;
  if (pctEl) pctEl.textContent = `${pct}% dari batas harian`;
  if (remEl) {
    remEl.textContent = totalGram > getUserDailyLimit()
      ? `Melebihi batas +${totalGram - getUserDailyLimit()}g`
      : `Sisa jatah: ${remaining}g`;
  }

  if (barEl && badgeEl && totalEl) {
    if (totalGram <= 25) {
      barEl.className = 'h-full bg-[#059669] rounded-full transition-all duration-500';
      badgeEl.className = 'px-3 py-1 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800';
      badgeEl.textContent = 'Hijau — Masih Aman';
      totalEl.className = 'font-display text-3xl font-extrabold text-[#0B3B36]';
    } else if (totalGram < getUserDailyLimit()) {
      barEl.className = 'h-full bg-[#EAB308] rounded-full transition-all duration-500';
      badgeEl.className = 'px-3 py-1 rounded-full text-xs font-bold bg-yellow-100 text-yellow-900';
      badgeEl.textContent = 'Kuning — Mendekati Batas';
      totalEl.className = 'font-display text-3xl font-extrabold text-[#CA8A04]';
    } else {
      barEl.className = 'h-full bg-[#DC2626] rounded-full transition-all duration-500';
      badgeEl.className = 'px-3 py-1 rounded-full text-xs font-bold bg-rose-100 text-rose-800';
      badgeEl.textContent = totalGram > 50 ? 'Merah — Melebihi Batas Harian' : 'Merah — Batas Harian Terpenuhi';
      totalEl.className = 'font-display text-3xl font-extrabold text-[#DC2626]';
    }
    barEl.style.width = `${barWidth}%`;
  }

  // Detail Produk Lengkap di Bawah Meteran Kadar Gula
  const listEl = document.getElementById('daily-log-list');
  if (listEl) {
    if (activeLogs.length === 0) {
      listEl.innerHTML = `
        <div class="text-center py-8 bg-[#F8FAF9] rounded-2xl border border-dashed border-slate-200 space-y-2">
          <div class="w-10 h-10 mx-auto rounded-xl bg-white border border-slate-200 text-slate-400 flex items-center justify-center">
            <svg class="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2.69l5.66 5.66a8 8 0 1 1-11.31 0z"></path></svg>
          </div>
          <p class="text-xs text-slate-500">Belum ada minuman yang dicatat pada tanggal ini.</p>
        </div>
      `;
    } else {
      listEl.innerHTML = activeLogs.map(item => {
        const st = getSugarStatus(item.sugarPerPack);
        const itemPct = toDailyPercent(item.sugarPerPack);
        return `
          <div class="p-4 rounded-2xl bg-[#F8FAF9] space-y-3">
            <div class="flex items-center justify-between gap-3">
              <div class="flex items-center gap-3 min-w-0">
                <div class="w-11 h-11 rounded-xl flex items-center justify-center shrink-0 overflow-hidden bg-white" style="background-color:${item.colorBg}">
                  ${item.imageUrl ? `<img src="${item.imageUrl}" alt="${escapeHtml(item.name)}" class="w-full h-full object-cover" />` : getBeverageSVG(item, 'w-9 h-9')}
                </div>
                <div class="min-w-0">
                  <div class="flex flex-wrap items-center gap-2">
                    <span class="text-sm font-bold text-slate-900 truncate">${escapeHtml(item.name)}</span>
                    <span class="px-2 py-0.5 rounded-full text-xs font-bold border ${st.badgeClass}">${st.shortLabel}</span>
                  </div>
                  <div class="text-xs text-slate-500 mt-0.5">${escapeHtml(item.brand)} &bull; ${escapeHtml(item.size)} &bull; ${escapeHtml(item.time)}</div>
                </div>
              </div>
              <div class="text-right shrink-0">
                <div class="font-display text-lg font-extrabold ${st.textClass}">${item.sugarPerPack}g</div>
                <div class="text-xs text-slate-500">≈ ${toTeaspoons(item.sugarPerPack)} sdt</div>
              </div>
            </div>

            <!-- Baris Aksi Ringkas -->
            <div class="flex items-center justify-between gap-2 pt-2 border-t border-slate-200/70">
              <button type="button" onclick="toggleLogItemDetail(${item.logId})"
                class="text-xs font-bold text-[#0B3B36] hover:text-[#115E59] flex items-center gap-1 py-1">
                <span>Detail Gizi</span>
                <svg id="log-chevron-${item.logId}" class="w-3.5 h-3.5 transition-transform duration-200" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"></polyline></svg>
              </button>
              <div class="flex items-center gap-2">
                ${item.productId && getProductById(item.productId) ? `
                  <button type="button" onclick="openProductDetail('${item.productId}')" class="px-3 py-1 rounded-lg bg-white border border-slate-200 hover:border-[#0B3B36] text-xs font-bold text-[#0B3B36]">Info Produk</button>
                ` : ''}
                <button type="button" onclick="removeFromDailyLog('${activeKey}', ${item.logId})" title="Hapus" aria-label="Hapus item" class="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors">
                  <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>
                </button>
              </div>
            </div>

            <!-- Accordion 6 Kotak Rincian Nutrisi (Tersembunyi Default agar Tidak Sesak) -->
            <div id="log-detail-${item.logId}" class="hidden grid grid-cols-2 sm:grid-cols-3 gap-2 text-center pt-1">
              <div class="bg-white rounded-xl p-2.5">
                <div class="text-sm font-extrabold ${st.textClass}">${item.sugarPerPack}g</div>
                <div class="text-xs text-slate-500">Total Gula</div>
              </div>
              <div class="bg-white rounded-xl p-2.5">
                <div class="text-sm font-bold text-slate-800">${item.addedSugar}g</div>
                <div class="text-xs text-slate-500">Gula Tambahan</div>
              </div>
              <div class="bg-white rounded-xl p-2.5">
                <div class="text-sm font-bold text-slate-800">${item.calories} kkal</div>
                <div class="text-xs text-slate-500">Kalori</div>
              </div>
              <div class="bg-white rounded-xl p-2.5">
                <div class="text-sm font-bold text-slate-800">${item.fat}g</div>
                <div class="text-xs text-slate-500">Lemak</div>
              </div>
              <div class="bg-white rounded-xl p-2.5">
                <div class="text-sm font-bold text-slate-800">${item.sodium}mg</div>
                <div class="text-xs text-slate-500">Natrium</div>
              </div>
              <div class="bg-white rounded-xl p-2.5">
                <div class="text-sm font-bold ${st.textClass}">${itemPct}%</div>
                <div class="text-xs text-slate-500">Dari Batas Harian</div>
              </div>
            </div>
          </div>
        `;
      }).join('');
    }
  }

  renderSugarCalendarGrid();
}

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    closeProductModal();
    closeAuthGuardModal();
    closeWaterAlertModal();
  }
});

// =========================================================================


function renderSugarCalendarGrid() {
  const container = document.getElementById('daily-history-overview');
  const daysCountEl = document.getElementById('history-days-count');
  if (!container) return;

  const activeKey = appState.selectedDateKey || getDateKey();
  const [yr, mo] = activeKey.split('-').map(Number);
  const firstDay = new Date(yr, mo - 1, 1);
  const daysInMonth = new Date(yr, mo, 0).getDate();
  const startWeekday = firstDay.getDay();
  const monthTitle = firstDay.toLocaleDateString('id-ID', { month: 'long', year: 'numeric' });
  const limit = getUserDailyLimit();

  const recordedDays = Object.keys(appState.dailyHistory).filter(k => getDayLog(k).length > 0).length;
  if (daysCountEl) daysCountEl.textContent = `${recordedDays} Hari Tercatat`;

  const headers = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab']
    .map(d => `<div class="text-center text-[11px] font-bold text-slate-400 py-1">${d}</div>`).join('');

  let cells = '';
  for (let i = 0; i < startWeekday; i++) cells += '<div></div>';
  for (let day = 1; day <= daysInMonth; day++) {
    const dk = `${yr}-${String(mo).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    const total = getDayTotalSugar(dk);
    const hasLog = getDayLog(dk).length > 0;
    const isSelected = dk === activeKey;
    const dotClass = !hasLog ? 'bg-transparent' : total <= Math.round(limit * 0.5) ? 'bg-[#059669]' : total < limit ? 'bg-[#EAB308]' : 'bg-[#DC2626]';
    cells += `
      <button type="button" onclick="selectHistoryDate('${dk}')"
        class="p-1.5 rounded-xl border text-center transition-all flex flex-col items-center gap-0.5 ${
          isSelected
            ? 'bg-[#0B3B36] text-white border-[#0B3B36] font-extrabold shadow-sm'
            : 'bg-[#F8FAF9] hover:border-[#0B3B36] text-slate-800 border-slate-200/80'
        }">
        <span class="text-xs">${day}</span>
        <span class="text-[10px] ${isSelected ? 'text-teal-200' : 'text-slate-500'}">${hasLog ? total + 'g' : '-'}</span>
        <span class="w-1.5 h-1.5 rounded-full ${dotClass}"></span>
      </button>`;
  }

  container.innerHTML = `
    <div class="space-y-3">
      <div class="flex items-center justify-between gap-2">
        <button type="button" onclick="shiftCalendarMonth(-1)" class="px-2.5 py-1 rounded-lg bg-[#F4F7F5] hover:bg-[#E6F4F1] text-xs font-bold text-[#0B3B36]">&larr; Lalu</button>
        <div class="font-display text-sm font-extrabold text-slate-900 capitalize">${escapeHtml(monthTitle)}</div>
        <button type="button" onclick="shiftCalendarMonth(1)" class="px-2.5 py-1 rounded-lg bg-[#F4F7F5] hover:bg-[#E6F4F1] text-xs font-bold text-[#0B3B36]">Depan &rarr;</button>
      </div>
      <div class="grid grid-cols-7 gap-1">${headers}${cells}</div>
      <div class="flex items-center justify-center gap-4 pt-1 text-[11px] text-slate-500">
        <span class="inline-flex items-center gap-1"><span class="w-2 h-2 rounded-full bg-[#059669]"></span>Aman</span>
        <span class="inline-flex items-center gap-1"><span class="w-2 h-2 rounded-full bg-[#EAB308]"></span>Mendekati</span>
        <span class="inline-flex items-center gap-1"><span class="w-2 h-2 rounded-full bg-[#DC2626]"></span>Batas Tercapai</span>
      </div>
    </div>`;
}

function shiftCalendarMonth(delta) {
  const [yr, mo] = (appState.selectedDateKey || getDateKey()).split('-').map(Number);
  const next = new Date(yr, mo - 1 + delta, 1);
  selectHistoryDate(getDateKey(next));
}

// =========================================================================
// 10. INISIALISASI APLIKASI
// =========================================================================
document.addEventListener('DOMContentLoaded', () => {
  try {
    initSmoothScrollAndGSAP();
    loadSession();
    renderPackagingFilters();
    renderCategoryFilters();
    renderSugarLevelFilters();
    renderProducts(false);
    renderValidCatalogSources();
    renderHomeLowSugarShelf();
    renderRecentlyViewed();
    initScannerUI();
    initChat();
    syncUserProfileUI();
    syncTargetQuizUI();
    renderDailyTracker();
    updateAuthUI();
    updateSoundToggleUI();
    switchAuthTab('login');
    switchProfilTab('catatan');
    navigateTo(appState.isLoggedIn ? 'home' : 'login');
  } catch (err) {
    console.error('Gagal memuat Sugar Check!:', err);
  }
});


document.addEventListener('click', (e) => {
  const actBtn = e.target.closest('.quiz-act-btn');
  if (actBtn && actBtn.dataset && actBtn.dataset.val) {
    if (!actBtn.getAttribute('onclick')) {
      selectQuizOption('activity', actBtn.dataset.val);
    }
    return;
  }
  const goalBtn = e.target.closest('.quiz-goal-btn');
  if (goalBtn && goalBtn.dataset && goalBtn.dataset.val) {
    if (!goalBtn.getAttribute('onclick')) {
      selectQuizOption('goal', goalBtn.dataset.val);
    }
    return;
  }
  const ageBtn = e.target.closest('.quiz-age-btn');
  if (ageBtn && ageBtn.dataset && ageBtn.dataset.val) {
    if (!ageBtn.getAttribute('onclick')) {
      selectQuizOption('ageGroup', ageBtn.dataset.val);
    }
  }
});
