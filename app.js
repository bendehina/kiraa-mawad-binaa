// =========================================================================
// Storage Keys & Default Materials Catalog
// =========================================================================
const STORE_RENTALS = 'kiraa_mawad_rentals_v1';
const STORE_SETTINGS = 'kiraa_mawad_settings_v1';
const STORE_FIRED = 'kiraa_mawad_fired_alarms_v1';
const STORE_MATERIALS = 'kiraa_mawad_catalog_v1';

const DEFAULT_MATERIALS = [
  { name: 'المادري', totalStock: null },
  { name: 'بيدروى', totalStock: null },
  { name: 'بوطوات', totalStock: null },
  { name: 'مورس بوطو', totalStock: null },
  { name: 'سرجوانات', totalStock: null },
  { name: 'بسان كبير', totalStock: null },
  { name: 'بسان صغير', totalStock: null },
  { name: 'التيجات', totalStock: null },
  { name: 'قوالب نافذات', totalStock: null },
  { name: 'قوالب روڨار', totalStock: null }
];

const DEFAULT_SETTINGS = {
  defaultAlarmTime: '08:00',
  tone: 'classic',
  volume: 0.85,
  repeatAlarm: true,
  browserNotifications: false,
  currency: 'دج',
  businessName: 'إدارة كراء مواد البناء'
};

let rentals = [];
let settings = { ...DEFAULT_SETTINGS };
let materialsCatalog = [];
let firedAlarms = {};
let snoozedAlarms = [];
let currentTab = 'active';
let confirmCallback = null;
let lastSavedRentalId = null;

// Modal state
let modalQuantities = {};
let modalExtraNames = [];

// Audio state
let audioCtx = null;
let audioUnlocked = false;
let alarmLoopTimer = null;
let activeAlarmRentalId = null;

// PWA Install state
let deferredInstallPrompt = null;
let swRegistration = null;

// =========================================================================
// PWA Registration & Install Handling
// =========================================================================
function isStandaloneMode() {
  return window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
}

function isIOS() {
  return /iphone|ipad|ipod/i.test(navigator.userAgent);
}

function updatePWAStatusUI() {
  const statusEl = document.getElementById('pwaStatusText');
  const headerBtn = document.getElementById('installAppBtn');
  const settingsBtn = document.getElementById('settingsInstallBtn');

  if (isStandaloneMode()) {
    if (statusEl) {
      statusEl.textContent = '✓ مثبت كتطبيق مستقل';
      statusEl.className = 'badge tint-success';
    }
    if (headerBtn) headerBtn.classList.add('hidden');
    if (settingsBtn) settingsBtn.classList.add('hidden');
  } else if (deferredInstallPrompt) {
    if (statusEl) {
      statusEl.textContent = 'جاهز للتثبيت الآن';
      statusEl.className = 'badge tint-primary';
    }
    if (headerBtn) headerBtn.classList.remove('hidden');
    if (settingsBtn) settingsBtn.classList.remove('hidden');
  } else {
    if (statusEl) {
      statusEl.textContent = 'يعمل عبر المتصفح';
      statusEl.className = 'badge tint-muted';
    }
    if (headerBtn) headerBtn.classList.toggle('hidden', !isIOS());
    if (settingsBtn) settingsBtn.classList.remove('hidden');
  }
}

function initServiceWorker() {
  const swEl = document.getElementById('swStatusText');
  if (!('serviceWorker' in navigator)) {
    if (swEl) swEl.textContent = 'غير مدعوم في هذا المتصفح';
    return;
  }
  if (location.protocol !== 'https:' && location.hostname !== 'localhost' && location.hostname !== '127.0.0.1') {
    if (swEl) swEl.textContent = 'يتطلب HTTPS أو localhost للتفعيل';
    return;
  }
  navigator.serviceWorker.register('./sw.js', { scope: './' })
    .then((reg) => {
      swRegistration = reg;
      if (swEl) swEl.textContent = '✓ جاهز للعمل بدون إنترنت';
    })
    .catch(() => {
      if (swEl) swEl.textContent = 'تعذر التفعيل حالياً';
    });
}

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredInstallPrompt = e;
  updatePWAStatusUI();
});

window.addEventListener('appinstalled', () => {
  deferredInstallPrompt = null;
  updatePWAStatusUI();
  showToast('تم تثبيت التطبيق على جهازك بنجاح! 🎉');
});

function handleInstallClick() {
  if (deferredInstallPrompt) {
    deferredInstallPrompt.prompt();
    deferredInstallPrompt.userChoice.then((choice) => {
      if (choice && choice.outcome === 'accepted') {
        showToast('جاري تثبيت التطبيق...');
      }
      deferredInstallPrompt = null;
      updatePWAStatusUI();
    }).catch(() => {});
    return;
  }

  const body = document.getElementById('installGuideBody');
  if (isIOS()) {
    body.innerHTML = `
      <ol class="ios-steps">
        <li>افتح التطبيق في متصفح <strong>Safari</strong> على الآيفون.</li>
        <li>اضغط زر <strong>المشاركة (Share)</strong> أسفل الشاشة.</li>
        <li>اختر <strong>«إضافة إلى الشاشة الرئيسية» (Add to Home Screen)</strong>.</li>
        <li>اضغط <strong>«إضافة»</strong> في الأعلى وسيظهر التطبيق مع أيقونته مثل باقي التطبيقات.</li>
      </ol>
    `;
  } else {
    body.innerHTML = `
      <ol class="ios-steps">
        <li>افتح قائمة المتصفح (<strong>⋮</strong>) في متصفح <strong>Chrome</strong> أو <strong>Edge</strong>.</li>
        <li>اختر <strong>«تثبيت التطبيق»</strong> أو <strong>«إضافة إلى الشاشة الرئيسية»</strong>.</li>
        <li>تأكد أن التطبيق مفتوح عبر رابط <strong>HTTPS</strong> (أو <code>localhost</code>) لتفعيل التثبيت والعمل بدون إنترنت.</li>
      </ol>
    `;
  }
  document.getElementById('installGuideModal').classList.remove('hidden');
}

function closeInstallGuide() {
  document.getElementById('installGuideModal').classList.add('hidden');
}

// =========================================================================
// Date & Formatting Utilities
// =========================================================================
function toLocalDateStr(d = new Date()) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function toLocalTimeStr(d = new Date()) {
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function parseLocalDate(str) {
  if (!str) return new Date();
  const [y, m, d] = str.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1, 0, 0, 0, 0);
}

function addDays(dateStr, days) {
  const d = parseLocalDate(dateStr);
  d.setDate(d.getDate() + days);
  return toLocalDateStr(d);
}

function diffDaysFromToday(dateStr) {
  const today = parseLocalDate(toLocalDateStr());
  const target = parseLocalDate(dateStr);
  return Math.round((target - today) / 86400000);
}

function formatArabicDate(dateStr) {
  if (!dateStr) return '—';
  const d = parseLocalDate(dateStr);
  try {
    return d.toLocaleDateString('ar-DZ', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
  } catch {
    return dateStr;
  }
}

function formatNumber(n) {
  const num = Number(n) || 0;
  return num.toLocaleString('en-US', { maximumFractionDigits: 2 });
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// =========================================================================
// Items Helpers
// =========================================================================
function getRentalItems(r) {
  if (Array.isArray(r.items) && r.items.length > 0) {
    return r.items
      .filter(it => it && it.name && Number(it.qty) > 0)
      .map(it => ({ name: String(it.name), qty: Number(it.qty) }));
  }
  if (r.material) {
    return [{ name: String(r.material), qty: Math.max(1, Number(r.quantity) || 1) }];
  }
  return [];
}

function formatItemsSummary(r, sep = '، ') {
  return getRentalItems(r).map(it => `${it.name} × ${it.qty}`).join(sep);
}

function getTotalPieces(r) {
  return getRentalItems(r).reduce((s, it) => s + it.qty, 0);
}

// =========================================================================
// Phone & WhatsApp Helpers (Algeria-aware)
// =========================================================================
function cleanPhone(phone) {
  return String(phone || '').replace(/[^\d+]/g, '');
}

function toWhatsAppNumber(phone) {
  let digits = String(phone || '').replace(/\D/g, '');
  if (digits.startsWith('00')) digits = digits.slice(2);
  else if (digits.startsWith('0') && digits.length === 10) digits = '213' + digits.slice(1);
  return digits;
}

function buildWhatsAppUrl(r) {
  const num = toWhatsAppNumber(r.phone);
  const rem = getRemainingAmount(r);
  const itemsText = getRentalItems(r).map(it => `- ${it.name}: ${it.qty}`).join('\n');
  let msg = `السلام عليكم ${r.customerName}،\nنذكركم بأن موعد إنتهاء كراء المواد التالية هو يوم ${r.endDate}:\n${itemsText}`;
  if (r.paymentStatus !== 'paid' && rem > 0) {
    msg += `\n\nالمبلغ المتبقي للدفع: ${formatNumber(rem)} ${settings.currency}.`;
  } else if (r.paymentStatus === 'unpaid') {
    msg += `\n\nمع التذكير بتسوية مستحقات الكراء.`;
  }
  msg += `\nبارك الله فيكم.`;
  return `https://wa.me/${num}?text=${encodeURIComponent(msg)}`;
}

function getRemainingAmount(r) {
  const total = Number(r.totalAmount) || 0;
  const paid = Number(r.paidAmount) || 0;
  if (r.paymentStatus === 'paid') return 0;
  if (r.paymentStatus === 'unpaid') return total;
  return Math.max(0, total - paid);
}

// =========================================================================
// Demo Seed & Persistence
// =========================================================================
function buildDemoRentals() {
  const today = toLocalDateStr();
  return [
    {
      id: 'demo-v2-1',
      customerName: 'كريم بن علي',
      phone: '0555 24 18 90',
      items: [
        { name: 'المادري', qty: 20 },
        { name: 'سرجوانات', qty: 16 },
        { name: 'بسان كبير', qty: 2 }
      ],
      startDate: addDays(today, -3),
      endDate: today,
      alarmEnabled: true,
      alarmTime: '09:00',
      paymentStatus: 'unpaid',
      totalAmount: 7500,
      paidAmount: 0,
      notes: 'ورشة حي النصر — دفع عند الإرجاع',
      returned: false,
      returnedAt: null,
      createdAt: new Date(Date.now() - 3 * 86400000).toISOString(),
      isDemo: true
    },
    {
      id: 'demo-v2-2',
      customerName: 'يوسف بوزيد',
      phone: '0661 88 42 15',
      items: [
        { name: 'بوطوات', qty: 12 },
        { name: 'مورس بوطو', qty: 8 },
        { name: 'التيجات', qty: 24 },
        { name: 'قوالب روڨار', qty: 2 }
      ],
      startDate: addDays(today, -7),
      endDate: addDays(today, -1),
      alarmEnabled: true,
      alarmTime: '08:30',
      paymentStatus: 'partial',
      totalAmount: 12000,
      paidAmount: 5000,
      notes: 'دفع عربون 5000 دج',
      returned: false,
      returnedAt: null,
      createdAt: new Date(Date.now() - 7 * 86400000).toISOString(),
      isDemo: true
    },
    {
      id: 'demo-v2-3',
      customerName: 'محمد أمين قادري',
      phone: '0770 33 51 09',
      items: [
        { name: 'بيدروى', qty: 15 },
        { name: 'بسان صغير', qty: 4 },
        { name: 'قوالب نافذات', qty: 3 }
      ],
      startDate: today,
      endDate: addDays(today, 3),
      alarmEnabled: true,
      alarmTime: '17:00',
      paymentStatus: 'paid',
      totalAmount: 5000,
      paidAmount: 5000,
      notes: 'تم الدفع كاملاً مسبقاً',
      returned: false,
      returnedAt: null,
      createdAt: new Date().toISOString(),
      isDemo: true
    }
  ];
}

function loadData() {
  try {
    const s = JSON.parse(localStorage.getItem(STORE_SETTINGS) || 'null');
    if (s) settings = { ...DEFAULT_SETTINGS, ...s };
  } catch {}

  try {
    const f = JSON.parse(localStorage.getItem(STORE_FIRED) || 'null');
    if (f && typeof f === 'object') firedAlarms = f;
  } catch {}

  try {
    const c = JSON.parse(localStorage.getItem(STORE_MATERIALS) || 'null');
    if (Array.isArray(c) && c.length > 0) {
      materialsCatalog = c.map(it => typeof it === 'string'
        ? { name: it, totalStock: null }
        : { name: String(it.name), totalStock: it.totalStock == null || it.totalStock === '' ? null : Number(it.totalStock) });
    } else {
      materialsCatalog = DEFAULT_MATERIALS.map(m => ({ ...m }));
      saveCatalog();
    }
  } catch {
    materialsCatalog = DEFAULT_MATERIALS.map(m => ({ ...m }));
  }

  try {
    const raw = localStorage.getItem(STORE_RENTALS);
    if (raw === null) {
      rentals = buildDemoRentals();
      saveRentals();
    } else {
      rentals = JSON.parse(raw) || [];
    }
  } catch {
    rentals = [];
  }
}

function saveRentals() {
  try {
    localStorage.setItem(STORE_RENTALS, JSON.stringify(rentals));
    return true;
  } catch {
    showToast('تعذّر الحفظ في ذاكرة الجهاز');
    return false;
  }
}

function saveCatalog() {
  try { localStorage.setItem(STORE_MATERIALS, JSON.stringify(materialsCatalog)); } catch {}
}

function saveSettings() {
  try { localStorage.setItem(STORE_SETTINGS, JSON.stringify(settings)); } catch {}
}

function saveFiredAlarms() {
  try { localStorage.setItem(STORE_FIRED, JSON.stringify(firedAlarms)); } catch {}
}

// =========================================================================
// Web Audio API Alarm Synthesizer
// =========================================================================
function ensureAudioContext() {
  const AudioContextClass = window.AudioContext || window.webkitAudioContext;
  if (!AudioContextClass) return null;
  if (!audioCtx) audioCtx = new AudioContextClass();
  if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
  audioUnlocked = audioCtx.state === 'running';
  updateAudioStatusBadge();
  return audioCtx;
}

function unlockAudioQuietly() {
  const ctx = ensureAudioContext();
  if (ctx) {
    ctx.resume().then(() => {
      audioUnlocked = ctx.state === 'running';
      updateAudioStatusBadge();
    }).catch(() => {});
  }
}

function updateAudioStatusBadge() {
  const btn = document.getElementById('audioUnlockBtn');
  const icon = document.getElementById('audioStatusIcon');
  const text = document.getElementById('audioStatusText');
  if (audioUnlocked) {
    btn.className = 'btn tint-success';
    icon.textContent = '🔊';
    text.textContent = 'الصوت مفعّل';
  } else {
    btn.className = 'btn tint-muted';
    icon.textContent = '🔇';
    text.textContent = 'تفعيل الصوت';
  }
}

function handleAudioToggle() {
  unlockAudioQuietly();
  playOneToneBurst(settings.tone);
  showToast('تم تفعيل صوت المنبه وتجربته بنجاح ✓');
}

function playOsc(ctx, freq, startOffset, duration, type = 'sine', peakGain = 0.3, endFreq = null) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  const t = ctx.currentTime + startOffset;
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  if (endFreq !== null) osc.frequency.linearRampToValueAtTime(endFreq, t + duration);
  const vol = Math.min(1, Math.max(0.05, Number(settings.volume) || 0.85));
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.exponentialRampToValueAtTime(peakGain * vol, t + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(t);
  osc.stop(t + duration + 0.04);
}

function playOneToneBurst(tone = settings.tone) {
  const ctx = ensureAudioContext();
  if (!ctx) return;

  if (tone === 'classic') {
    for (let i = 0; i < 4; i++) {
      const base = i * 0.22;
      playOsc(ctx, 880, base, 0.2, 'triangle', 0.38);
      playOsc(ctx, 1320, base, 0.16, 'sine', 0.22);
    }
  } else if (tone === 'digital') {
    [0, 0.15, 0.30, 0.45].forEach(offset => playOsc(ctx, 1050, offset, 0.1, 'square', 0.18));
  } else if (tone === 'chime') {
    [523.25, 659.25, 783.99, 1046.5].forEach((freq, idx) => playOsc(ctx, freq, idx * 0.14, 0.55, 'sine', 0.28));
  } else if (tone === 'siren') {
    playOsc(ctx, 620, 0, 0.45, 'sawtooth', 0.2, 980);
    playOsc(ctx, 980, 0.45, 0.45, 'sawtooth', 0.2, 620);
  }
}

function startAlarmLoop(tone = settings.tone) {
  stopSoundOnly();
  playOneToneBurst(tone);
  if (settings.repeatAlarm) {
    alarmLoopTimer = setInterval(() => playOneToneBurst(tone), 1600);
  }
}

function stopSoundOnly() {
  if (alarmLoopTimer) {
    clearInterval(alarmLoopTimer);
    alarmLoopTimer = null;
  }
}

function testAlarmSound() {
  unlockAudioQuietly();
  playOneToneBurst(settings.tone);
  showToast('تشغيل نغمة المنبه للتجربة...');
}

function requestBrowserNotifications() {
  if (!('Notification' in window)) {
    showToast('متصفحك لا يدعم إشعارات النظام');
    return;
  }
  Notification.requestPermission().then(perm => {
    settings.browserNotifications = perm === 'granted';
    saveSettings();
    updateNotifLabel();
    showToast(perm === 'granted' ? 'تم تفعيل الإشعارات ✓' : 'لم يتم منح إذن الإشعارات');
  }).catch(() => showToast('تعذر طلب إذن الإشعارات'));
}

function updateNotifLabel() {
  const el = document.getElementById('notifBtnLabel');
  if (!el) return;
  if (!('Notification' in window)) el.textContent = 'إشعارات المتصفح غير مدعومة هنا';
  else if (Notification.permission === 'granted') el.textContent = '✓ إشعارات المتصفح مفعّلة';
  else if (Notification.permission === 'denied') el.textContent = 'إشعارات المتصفح مرفوضة من الإعدادات';
  else el.textContent = 'تفعيل إشعارات المتصفح بجانب الصوت';
}

// =========================================================================
// Live Clock & Alarm Scheduler
// =========================================================================
function updateClockAndCheckAlarms() {
  const now = new Date();
  const clockEl = document.getElementById('liveClock');
  const dateEl = document.getElementById('liveDate');
  if (clockEl) {
    clockEl.textContent = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}`;
  }
  if (dateEl) {
    try {
      dateEl.textContent = now.toLocaleDateString('ar-DZ', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    } catch {
      dateEl.textContent = toLocalDateStr(now);
    }
  }

  if (activeAlarmRentalId) return;

  const nowMs = now.getTime();
  const dueSnoozeIdx = snoozedAlarms.findIndex(s => nowMs >= s.ringAt);
  if (dueSnoozeIdx !== -1) {
    const s = snoozedAlarms.splice(dueSnoozeIdx, 1)[0];
    const r = rentals.find(x => x.id === s.rentalId && !x.returned);
    if (r) {
      triggerAlarmForRental(r, false);
      return;
    }
  }

  const todayStr = toLocalDateStr(now);
  const timeStr = toLocalTimeStr(now);
  for (const r of rentals) {
    if (r.returned || !r.alarmEnabled) continue;
    if (r.endDate !== todayStr) continue;
    if ((r.alarmTime || settings.defaultAlarmTime) !== timeStr) continue;
    const key = `${r.id}|${r.endDate}|${timeStr}`;
    if (firedAlarms[key]) continue;
    firedAlarms[key] = true;
    saveFiredAlarms();
    triggerAlarmForRental(r, true);
    break;
  }
}

function triggerAlarmForRental(r, showNotif = true) {
  activeAlarmRentalId = r.id;
  document.getElementById('ringModalTitle').textContent = r.customerName;
  document.getElementById('ringModalPhone').textContent = r.phone;
  document.getElementById('ringModalTime').textContent = r.alarmTime || settings.defaultAlarmTime;

  const items = getRentalItems(r);
  document.getElementById('ringModalItems').innerHTML = items.map(it =>
    `<span class="badge badge-square tint-primary">${escapeHtml(it.name)} <strong class="tabular-nums">× ${it.qty}</strong></span>`
  ).join('');

  const payEl = document.getElementById('ringModalPay');
  const payInfo = getPaymentBadgeInfo(r);
  payEl.textContent = payInfo.label;
  payEl.className = `badge ${payInfo.cls}`;

  document.getElementById('ringContactRow').innerHTML = `
    <a href="tel:${encodeURIComponent(cleanPhone(r.phone))}" class="btn tint-primary">📞 اتصال بالزبون</a>
    <a href="${escapeHtml(buildWhatsAppUrl(r))}" target="_blank" rel="noopener" class="btn tint-success">💬 رسالة واتساب</a>
  `;

  document.getElementById('ringModal').classList.remove('hidden');
  startAlarmLoop(settings.tone);

  if (showNotif && 'Notification' in window && Notification.permission === 'granted') {
    const title = `⏰ انتهت مدة الكراء: ${r.customerName}`;
    const opts = {
      body: `${formatItemsSummary(r)} — ${r.phone} (${payInfo.label})`,
      icon: './icons/icon-192.png',
      badge: './icons/icon-192.png',
      requireInteraction: true,
      vibrate: [250, 120, 250, 120, 400]
    };
    if (swRegistration && swRegistration.showNotification) {
      swRegistration.showNotification(title, opts).catch(() => {});
    } else {
      try { new Notification(title, opts); } catch {}
    }
  }
}

function stopActiveAlarm() {
  stopSoundOnly();
  activeAlarmRentalId = null;
  document.getElementById('ringModal').classList.add('hidden');
  showToast('تم إيقاف المنبه');
}

function snoozeActiveAlarm(minutes) {
  const id = activeAlarmRentalId;
  stopSoundOnly();
  activeAlarmRentalId = null;
  document.getElementById('ringModal').classList.add('hidden');
  if (id) {
    snoozedAlarms.push({ rentalId: id, ringAt: Date.now() + minutes * 60000 });
    showToast(`تم تأجيل المنبه لمدة ${minutes} دقائق ⏰`);
  }
}

function markReturnedFromAlarm() {
  const id = activeAlarmRentalId;
  stopSoundOnly();
  activeAlarmRentalId = null;
  document.getElementById('ringModal').classList.add('hidden');
  if (id) toggleReturned(id, true);
}

function ringFirstUrgent() {
  unlockAudioQuietly();
  const target = rentals.find(r => !r.returned && diffDaysFromToday(r.endDate) <= 0);
  if (target) triggerAlarmForRental(target, false);
  else testAlarmSound();
}

// =========================================================================
// Rendering
// =========================================================================
function getPaymentBadgeInfo(r) {
  const rem = getRemainingAmount(r);
  if (r.paymentStatus === 'paid') return { label: '✅ مدفوع', cls: 'tint-success' };
  if (r.paymentStatus === 'partial') {
    const extra = rem > 0 ? ` (بقي ${formatNumber(rem)} ${settings.currency})` : '';
    return { label: `🌓 دفع جزئي${extra}`, cls: 'tint-warning' };
  }
  const extra = rem > 0 ? ` (${formatNumber(rem)} ${settings.currency})` : '';
  return { label: `⏳ غير مدفوع${extra}`, cls: 'tint-error' };
}

function getDueBadgeInfo(r) {
  if (r.returned) return { label: 'تم الإرجاع', cls: 'tint-muted' };
  const diff = diffDaysFromToday(r.endDate);
  if (diff < 0) {
    const abs = Math.abs(diff);
    return { label: abs === 1 ? 'متأخر يوم واحد' : `متأخر ${abs} أيام`, cls: 'tint-error' };
  }
  if (diff === 0) return { label: 'ينتهي اليوم!', cls: 'tint-warning' };
  if (diff === 1) return { label: 'ينتهي غداً', cls: 'tint-primary' };
  return { label: `متبقي ${diff} أيام`, cls: 'tint-muted' };
}

function updateKPIsAndTabs() {
  const active = rentals.filter(r => !r.returned);
  const todayCount = active.filter(r => diffDaysFromToday(r.endDate) === 0).length;
  const overdueCount = active.filter(r => diffDaysFromToday(r.endDate) < 0).length;
  const unpaidList = active.filter(r => r.paymentStatus !== 'paid');
  const unpaidTotal = unpaidList.reduce((sum, r) => sum + getRemainingAmount(r), 0);
  const returnedCount = rentals.filter(r => r.returned).length;

  const outSet = new Set();
  active.forEach(r => getRentalItems(r).forEach(it => outSet.add(it.name)));

  document.getElementById('kpiToday').textContent = todayCount;
  document.getElementById('kpiOverdue').textContent = overdueCount;
  document.getElementById('kpiActive').textContent = active.length;
  document.getElementById('kpiUnpaidAmount').textContent = formatNumber(unpaidTotal);
  document.getElementById('kpiCurrency').textContent = settings.currency;
  document.getElementById('kpiUnpaidCount').textContent = `${unpaidList.length} ${unpaidList.length === 1 ? 'حجز' : 'حجوزات'}`;

  document.getElementById('tabCountActive').textContent = `(${active.length})`;
  document.getElementById('tabCountUrgent').textContent = `(${todayCount + overdueCount})`;
  document.getElementById('tabCountUnpaid').textContent = `(${unpaidList.length})`;
  document.getElementById('tabCountInventory').textContent = `(${outSet.size})`;
  document.getElementById('tabCountReturned').textContent = `(${returnedCount})`;
  document.getElementById('storageStats').textContent = `${rentals.length} سجل محفوظ على جهازك`;

  const banner = document.getElementById('alertBanner');
  if (todayCount > 0 || overdueCount > 0) {
    banner.classList.remove('hidden');
    const parts = [];
    if (overdueCount > 0) parts.push(`${overdueCount} متأخر`);
    if (todayCount > 0) parts.push(`${todayCount} ينتهي اليوم`);
    document.getElementById('alertBannerTitle').textContent = `لديك مواعيد تحتاج متابعة: ${parts.join(' و ')}`;
    document.getElementById('alertBannerSub').textContent = 'تواصل مع الزبون لاسترجاع المواد أو تجديد مدة الكراء.';
  } else {
    banner.classList.add('hidden');
  }

  document.getElementById('demoNotice').classList.toggle('hidden', !rentals.some(r => r.isDemo));

  document.querySelectorAll('.tab-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.tab === currentTab);
  });

  document.getElementById('headerTitle').textContent = settings.businessName || 'إدارة كراء مواد البناء';
}

function renderRentalCard(r) {
  const due = getDueBadgeInfo(r);
  const pay = getPaymentBadgeInfo(r);
  const total = Number(r.totalAmount) || 0;
  const paid = Number(r.paidAmount) || 0;
  const alarmTime = r.alarmTime || settings.defaultAlarmTime;
  const items = getRentalItems(r);

  const alarmPill = r.returned
    ? ''
    : r.alarmEnabled
      ? `<span class="badge badge-square tint-primary mono tabular-nums" title="المنبه مضبوط يوم الإنتهاء">⏰ ${escapeHtml(alarmTime)}</span>`
      : `<span class="badge badge-square tint-muted">🔕 منبه مطفأ</span>`;

  const amountSummary = total > 0
    ? `<span class="tabular-nums">الإجمالي: <strong>${formatNumber(total)} ${escapeHtml(settings.currency)}</strong>${r.paymentStatus === 'partial' ? ` • المدفوع: ${formatNumber(paid)}` : ''}</span>`
    : '';

  const itemsChips = items.map(it =>
    `<span class="item-chip"><span>${escapeHtml(it.name)}</span><strong class="tabular-nums">× ${it.qty}</strong></span>`
  ).join('');

  const quickPayBtn = r.paymentStatus !== 'paid'
    ? `<button type="button" onclick="markPaid('${r.id}')" class="btn tint-success">✅ تأكيد الدفع</button>`
    : `<button type="button" onclick="markUnpaid('${r.id}')" class="btn tint-muted">غير مدفوع</button>`;

  const highlightCls = r.id === lastSavedRentalId ? ' card-highlight' : '';

  return `
    <article class="card rental-card${highlightCls}" data-rental-id="${escapeHtml(r.id)}">
      <div class="rental-top">
        <div>
          <div class="rental-name-row">
            <h3 class="rental-name">${escapeHtml(r.customerName)}</h3>
            <span class="badge ${due.cls}">${due.label}</span>
          </div>
          <p class="rental-sub tabular-nums">${items.length} ${items.length === 1 ? 'نوع مادة' : 'أنواع مواد'} • مجموع القطع: <strong style="color:var(--fg)">${getTotalPieces(r)}</strong></p>
        </div>
        <div class="badge-row">
          <span class="badge ${pay.cls}">${pay.label}</span>
          ${alarmPill}
        </div>
      </div>

      <div class="chips-row">${itemsChips}</div>

      <div class="meta-strip">
        <span>📞 <a href="tel:${encodeURIComponent(cleanPhone(r.phone))}" dir="ltr" class="mono tabular-nums">${escapeHtml(r.phone)}</a></span>
        <span>من: <strong class="tabular-nums">${formatArabicDate(r.startDate)}</strong></span>
        <span>إلى: <strong class="tabular-nums">${formatArabicDate(r.endDate)}</strong></span>
        ${amountSummary}
      </div>

      ${r.notes ? `<p class="notes-line">📝 ${escapeHtml(r.notes)}</p>` : ''}

      <div class="card-actions">
        <div class="actions-group">
          <a href="tel:${encodeURIComponent(cleanPhone(r.phone))}" class="btn tint-primary">📞 اتصال</a>
          <a href="${escapeHtml(buildWhatsAppUrl(r))}" target="_blank" rel="noopener" class="btn tint-success">💬 واتساب</a>
          ${!r.returned ? `<button type="button" onclick="downloadICS('${r.id}')" class="btn tint-muted">📅 للتقويم</button>` : ''}
          ${quickPayBtn}
        </div>
        <div class="actions-group">
          ${!r.returned
            ? `<button type="button" onclick="toggleReturned('${r.id}', true)" class="btn btn-secondary">↩ تم الإرجاع</button>`
            : `<button type="button" onclick="toggleReturned('${r.id}', false)" class="btn tint-primary">إعادة للنشط</button>`}
          <button type="button" onclick="openRentalModal('${r.id}')" class="btn tint-muted">تعديل</button>
          <button type="button" onclick="askDeleteRental('${r.id}')" class="btn btn-ghost-danger">حذف</button>
        </div>
      </div>
    </article>
  `;
}

function renderRentals() {
  updateKPIsAndTabs();
  if (currentTab === 'settings') return;
  if (currentTab === 'inventory') { renderInventory(); return; }

  const container = document.getElementById('rentalsContainer');
  const query = (document.getElementById('searchInput').value || '').trim().toLowerCase();
  const sortBy = document.getElementById('sortSelect').value;

  let list = rentals.filter(r => {
    if (currentTab === 'active') return !r.returned;
    if (currentTab === 'urgent') return !r.returned && diffDaysFromToday(r.endDate) <= 0;
    if (currentTab === 'unpaid') return !r.returned && r.paymentStatus !== 'paid';
    if (currentTab === 'returned') return r.returned;
    return true;
  });

  if (query) {
    list = list.filter(r =>
      (r.customerName || '').toLowerCase().includes(query) ||
      (r.phone || '').replace(/\s+/g, '').includes(query.replace(/\s+/g, '')) ||
      formatItemsSummary(r).toLowerCase().includes(query) ||
      (r.notes || '').toLowerCase().includes(query)
    );
  }

  list.sort((a, b) => {
    if (sortBy === 'dueAsc') return a.endDate.localeCompare(b.endDate);
    if (sortBy === 'newest') return (b.createdAt || '').localeCompare(a.createdAt || '');
    if (sortBy === 'unpaidFirst') {
      const rank = { unpaid: 0, partial: 1, paid: 2 };
      if (rank[a.paymentStatus] !== rank[b.paymentStatus]) return rank[a.paymentStatus] - rank[b.paymentStatus];
      return a.endDate.localeCompare(b.endDate);
    }
    if (sortBy === 'nameAsc') return (a.customerName || '').localeCompare(b.customerName || '', 'ar');
    return 0;
  });

  if (list.length === 0) {
    const emptyMsgs = {
      active: 'لا توجد عقود كراء نشطة حالياً. اضغط «تسجيل كراء جديد» للبدء.',
      urgent: 'ممتاز! لا توجد مواعيد متأخرة أو منتهية اليوم.',
      unpaid: 'ممتاز! جميع الزبائن الحاليين قاموا بالدفع.',
      returned: 'لا توجد مواد مرجعة في الأرشيف بعد.'
    };
    container.innerHTML = `
      <div class="card empty-state">
        <div class="empty-icon">${query ? '🔍' : '📋'}</div>
        <p class="empty-text">${query ? 'لا توجد نتائج تطابق بحثك.' : (emptyMsgs[currentTab] || 'القائمة فارغة')}</p>
        ${!query && currentTab === 'active'
          ? `<button type="button" onclick="openRentalModal()" class="btn btn-primary">+ تسجيل كراء جديد</button>` : ''}
      </div>
    `;
    return;
  }

  if (currentTab === 'active' && sortBy === 'dueAsc' && !query) {
    const groups = [
      { title: 'متأخر عن الموعد', items: list.filter(r => diffDaysFromToday(r.endDate) < 0), color: 'var(--error)' },
      { title: 'ينتهي اليوم', items: list.filter(r => diffDaysFromToday(r.endDate) === 0), color: 'var(--warning)' },
      { title: 'خلال الأيام الثلاثة القادمة', items: list.filter(r => { const d = diffDaysFromToday(r.endDate); return d >= 1 && d <= 3; }), color: 'var(--primary)' },
      { title: 'مواعيد لاحقة', items: list.filter(r => diffDaysFromToday(r.endDate) > 3), color: 'var(--muted)' }
    ].filter(g => g.items.length > 0);

    container.innerHTML = groups.map(g => `
      <section class="group-block">
        <h2 class="group-title" style="color:${g.color}">
          <span>${g.title}</span>
          <span class="tabular-nums" style="opacity:0.75">(${g.items.length})</span>
        </h2>
        <div class="section-stack" style="gap:10px">${g.items.map(renderRentalCard).join('')}</div>
      </section>
    `).join('');
  } else {
    container.innerHTML = `<div class="section-stack" style="gap:10px">${list.map(renderRentalCard).join('')}</div>`;
  }
}

// =========================================================================
// Inventory View
// =========================================================================
function buildInventoryEntries() {
  const active = rentals.filter(r => !r.returned);
  const statsMap = new Map();

  materialsCatalog.forEach(m => {
    statsMap.set(m.name, { name: m.name, totalStock: m.totalStock, outQty: 0, holders: [] });
  });
  active.forEach(r => {
    getRentalItems(r).forEach(it => {
      if (!statsMap.has(it.name)) {
        statsMap.set(it.name, { name: it.name, totalStock: null, outQty: 0, holders: [] });
      }
      const entry = statsMap.get(it.name);
      entry.outQty += it.qty;
      entry.holders.push({ id: r.id, customerName: r.customerName, phone: r.phone || '', qty: it.qty, endDate: r.endDate });
    });
  });

  return Array.from(statsMap.values());
}

function renderInventory() {
  const grid = document.getElementById('inventoryGrid');
  const entries = buildInventoryEntries();
  if (entries.length === 0) {
    grid.innerHTML = `<div class="card empty-state" style="grid-column:1/-1"><p class="empty-text">لا توجد مواد مسجلة في القائمة.</p></div>`;
    return;
  }

  grid.innerHTML = entries.map((entry, idx) => {
    const hasStock = entry.totalStock != null && entry.totalStock > 0;
    const avail = hasStock ? entry.totalStock - entry.outQty : null;
    const pct = hasStock ? Math.min(100, Math.round((entry.outQty / entry.totalStock) * 100)) : 0;

    const holdersHtml = entry.holders.length > 0
      ? entry.holders.map(h => `
          <div class="holder-row">
            <button type="button" onclick="openRentalModal('${h.id}')" class="holder-name truncate">${escapeHtml(h.customerName)}</button>
            <div class="holder-meta">
              <span class="tabular-nums">${h.endDate}</span>
              <span class="holder-qty tabular-nums">${h.qty}</span>
            </div>
          </div>
        `).join('')
      : `<div class="text-xs text-muted" style="padding-top:6px;border-top:1px solid var(--border-soft)">كل القطع متوفرة في المحل (لا يوجد كراء نشط)</div>`;

    const stockBar = hasStock ? `
      <div class="section-stack" style="gap:5px">
        <div class="row-between text-xs tabular-nums">
          <span class="text-muted">المخزون الكلي: ${entry.totalStock}</span>
          <span class="font-bold" style="color:${avail < 0 ? 'var(--error)' : 'var(--success)'}">
            ${avail >= 0 ? `متبقي: ${avail}` : `تجاوز بـ ${Math.abs(avail)}`}
          </span>
        </div>
        <div class="progress-track">
          <div class="progress-fill" style="width:${pct}%;background-color:${avail < 0 ? 'var(--error)' : 'var(--primary)'}"></div>
        </div>
      </div>
    ` : '';

    return `
      <article class="card inv-card">
        <div class="inv-card-top">
          <div>
            <h3>${escapeHtml(entry.name)}</h3>
            <div class="inv-stat tabular-nums">
              مُكرى حالياً: <strong>${entry.outQty}</strong>
              ${entry.holders.length > 0 ? ` عند ${entry.holders.length} ${entry.holders.length === 1 ? 'زبون' : 'زبائن'}` : ''}
            </div>
          </div>
          <label class="stock-input-label">
            <span>الكلي:</span>
            <input type="number" min="0" value="${hasStock ? entry.totalStock : ''}" placeholder="—"
              data-inv-name="${escapeHtml(entry.name)}"
              onchange="updateMaterialTotalStock(this.dataset.invName, this.value)"
              class="input input-bg stock-input tabular-nums" />
          </label>
        </div>
        ${stockBar}
        <div>${holdersHtml}</div>
      </article>
    `;
  }).join('');
}

function updateMaterialTotalStock(name, val) {
  const num = val === '' ? null : Math.max(0, parseInt(val, 10) || 0);
  const existing = materialsCatalog.find(m => m.name === name);
  if (existing) existing.totalStock = num;
  else materialsCatalog.push({ name, totalStock: num });
  saveCatalog();
  renderInventory();
  showToast(`تم تحديث مخزون «${name}»`);
}

function addCatalogMaterialFromInventory(e) {
  e.preventDefault();
  const input = document.getElementById('invNewMaterialInput');
  const name = input.value.trim();
  if (!name) return;
  if (materialsCatalog.some(m => m.name === name)) { showToast('هذه المادة موجودة مسبقاً'); return; }
  materialsCatalog.push({ name, totalStock: null });
  saveCatalog();
  input.value = '';
  renderInventory();
  showToast(`تمت إضافة «${name}» ✓`);
}

// =========================================================================
// Catalog Settings
// =========================================================================
function renderCatalogSettings() {
  const el = document.getElementById('catalogSettingsList');
  if (!el) return;
  el.innerHTML = materialsCatalog.map((m, idx) => `
    <div class="catalog-item">
      <div style="min-width:0">
        <div class="font-bold truncate" style="font-size:13.5px">${escapeHtml(m.name)}</div>
        <div class="text-xs text-muted tabular-nums">${m.totalStock != null && m.totalStock > 0 ? `المخزون: ${m.totalStock}` : 'بدون حد مخزون'}</div>
      </div>
      <button type="button" onclick="removeCatalogMaterial(${idx})" class="link-btn link-danger">حذف</button>
    </div>
  `).join('');
}

function addCatalogMaterialFromSettings(e) {
  e.preventDefault();
  const nameEl = document.getElementById('setNewMaterialName');
  const stockEl = document.getElementById('setNewMaterialStock');
  const name = nameEl.value.trim();
  if (!name) return;
  if (materialsCatalog.some(m => m.name === name)) { showToast('هذه المادة موجودة مسبقاً'); return; }
  const stockVal = stockEl.value === '' ? null : Math.max(0, parseInt(stockEl.value, 10) || 0);
  materialsCatalog.push({ name, totalStock: stockVal });
  saveCatalog();
  nameEl.value = '';
  stockEl.value = '';
  renderCatalogSettings();
  showToast(`تمت إضافة «${name}» للقائمة ✓`);
}

function removeCatalogMaterial(idx) {
  const m = materialsCatalog[idx];
  if (!m) return;
  openConfirmModal('حذف مادة من القائمة', `هل تريد حذف «${m.name}» من قائمة الاختيار؟ (لن تُحذف من العقود المسجلة سابقاً)`, () => {
    materialsCatalog.splice(idx, 1);
    saveCatalog();
    renderCatalogSettings();
    showToast('تم حذف المادة من القائمة');
  });
}

function resetDefaultCatalog() {
  openConfirmModal('إرجاع القائمة الأساسية', 'سيتم استرجاع المواد العشرة الأساسية (المادري، بيدروى، بوطوات، مورس بوطو، سرجوانات، بسان كبير، بسان صغير، التيجات، قوالب نافذات، قوالب روڨار).', () => {
    DEFAULT_MATERIALS.forEach(def => {
      if (!materialsCatalog.some(m => m.name === def.name)) materialsCatalog.push({ ...def });
    });
    saveCatalog();
    renderCatalogSettings();
    showToast('تمت استعادة المواد الأساسية ✓');
  });
}

function switchTab(tab) {
  currentTab = tab;
  document.getElementById('listSection').classList.toggle('hidden', tab === 'settings' || tab === 'inventory');
  document.getElementById('inventorySection').classList.toggle('hidden', tab !== 'inventory');
  document.getElementById('settingsSection').classList.toggle('hidden', tab !== 'settings');
  if (tab === 'settings') populateSettingsUI();
  renderRentals();
}

// =========================================================================
// Add / Edit Modal & Multi-Material Stepper Logic
// =========================================================================
function getModalMaterialNames() {
  const names = materialsCatalog.map(m => m.name);
  modalExtraNames.forEach(n => { if (!names.includes(n)) names.push(n); });
  return names;
}

function renderMaterialPicker() {
  const grid = document.getElementById('materialPickerGrid');
  const names = getModalMaterialNames();

  grid.innerHTML = names.map((name, idx) => {
    const qty = Math.max(0, Number(modalQuantities[name]) || 0);
    return `
      <div class="mat-row ${qty > 0 ? 'selected' : ''}" data-mat-row="${idx}">
        <span class="mat-name truncate">${escapeHtml(name)}</span>
        <div class="stepper">
          <button type="button" onclick="stepModalQty(${idx}, -1)" aria-label="إنقاص ${escapeHtml(name)}" class="step-btn">−</button>
          <input type="number" min="0" value="${qty > 0 ? qty : ''}" placeholder="0"
            data-mat-idx="${idx}"
            oninput="setModalQtyByIdx(${idx}, this.value)"
            aria-label="كمية ${escapeHtml(name)}"
            class="qty-input tabular-nums" />
          <button type="button" onclick="stepModalQty(${idx}, 1)" aria-label="زيادة ${escapeHtml(name)}" class="step-btn step-btn-plus">+</button>
        </div>
      </div>
    `;
  }).join('');

  updateSelectedItemsSummary();
}

function updateSelectedItemsSummary() {
  const summary = document.getElementById('selectedItemsSummary');
  const selected = Object.entries(modalQuantities)
    .filter(([_, q]) => Number(q) > 0)
    .map(([name, q]) => ({ name, qty: Number(q) }));

  if (selected.length === 0) {
    summary.classList.add('hidden');
    summary.innerHTML = '';
    return;
  }
  summary.classList.remove('hidden');
  summary.innerHTML = selected.map(it =>
    `<span class="badge badge-square tint-primary">${escapeHtml(it.name)} <strong class="tabular-nums">× ${it.qty}</strong></span>`
  ).join('');
}

function stepModalQty(idx, delta) {
  const name = getModalMaterialNames()[idx];
  if (!name) return;
  const next = Math.max(0, (Number(modalQuantities[name]) || 0) + delta);
  if (next === 0) delete modalQuantities[name];
  else modalQuantities[name] = next;
  renderMaterialPicker();
}

function setModalQtyByIdx(idx, rawVal) {
  const name = getModalMaterialNames()[idx];
  if (!name) return;
  const val = Math.max(0, parseInt(rawVal, 10) || 0);
  if (val === 0) delete modalQuantities[name];
  else modalQuantities[name] = val;

  const row = document.querySelector(`[data-mat-row="${idx}"]`);
  if (row) row.classList.toggle('selected', val > 0);
  updateSelectedItemsSummary();
}

function clearModalQuantities() {
  modalQuantities = {};
  renderMaterialPicker();
}

function addQuickCustomMaterial() {
  const input = document.getElementById('quickCustomMaterial');
  const name = input.value.trim();
  if (!name) return;
  if (!materialsCatalog.some(m => m.name === name)) {
    materialsCatalog.push({ name, totalStock: null });
    saveCatalog();
  }
  if (!modalQuantities[name]) modalQuantities[name] = 1;
  input.value = '';
  renderMaterialPicker();
  showToast(`تمت إضافة «${name}» ✓`);
}

function openRentalModal(id = null) {
  unlockAudioQuietly();
  document.getElementById('rentalForm').reset();
  document.getElementById('editId').value = id || '';
  modalQuantities = {};
  modalExtraNames = [];

  if (id) {
    const r = rentals.find(x => x.id === id);
    if (!r) return;
    document.getElementById('modalTitle').textContent = 'تعديل بيانات الكراء';
    document.getElementById('fName').value = r.customerName || '';
    document.getElementById('fPhone').value = r.phone || '';
    document.getElementById('fStartDate').value = r.startDate || toLocalDateStr();
    document.getElementById('fEndDate').value = r.endDate || toLocalDateStr();
    document.getElementById('fAlarmEnabled').checked = r.alarmEnabled !== false;
    document.getElementById('fAlarmTime').value = r.alarmTime || settings.defaultAlarmTime;
    document.getElementById('fTotal').value = r.totalAmount > 0 ? r.totalAmount : '';
    document.getElementById('fPaid').value = r.paidAmount > 0 ? r.paidAmount : '';
    document.getElementById('fNotes').value = r.notes || '';
    selectPaymentStatus(r.paymentStatus || 'unpaid');

    getRentalItems(r).forEach(it => {
      modalQuantities[it.name] = it.qty;
      if (!materialsCatalog.some(m => m.name === it.name)) modalExtraNames.push(it.name);
    });
  } else {
    document.getElementById('modalTitle').textContent = 'تسجيل كراء جديد';
    const today = toLocalDateStr();
    document.getElementById('fStartDate').value = today;
    document.getElementById('fEndDate').value = addDays(today, 1);
    document.getElementById('fAlarmEnabled').checked = true;
    document.getElementById('fAlarmTime').value = settings.defaultAlarmTime;
    selectPaymentStatus('unpaid');
  }

  renderMaterialPicker();
  toggleAlarmFieldState();
  document.getElementById('rentalModal').classList.remove('hidden');
  setTimeout(() => document.getElementById('fName').focus(), 60);
}

function closeRentalModal() {
  document.getElementById('rentalModal').classList.add('hidden');
}

function setDurationDays(days) {
  const start = document.getElementById('fStartDate').value || toLocalDateStr();
  document.getElementById('fEndDate').value = addDays(start, days);
}

function setQuickAlarm(timeStr) {
  document.getElementById('fAlarmEnabled').checked = true;
  document.getElementById('fAlarmTime').value = timeStr;
  toggleAlarmFieldState();
}

function toggleAlarmFieldState() {
  const enabled = document.getElementById('fAlarmEnabled').checked;
  document.getElementById('alarmTimeRow').classList.toggle('disabled-area', !enabled);
}

function selectPaymentStatus(status) {
  document.getElementById('fPaymentStatus').value = status;
  document.querySelectorAll('.pay-opt').forEach(btn => {
    const active = btn.dataset.pay === status;
    btn.className = 'pay-opt';
    if (active) {
      btn.classList.add(status === 'paid' ? 'tint-success' : status === 'partial' ? 'tint-warning' : 'tint-error');
    }
  });
  document.getElementById('paidAmountWrap').classList.toggle('hidden', status !== 'partial');
}

function submitRentalForm(e) {
  e.preventDefault();
  unlockAudioQuietly();

  const id = document.getElementById('editId').value;
  const customerName = document.getElementById('fName').value.trim();
  const phone = document.getElementById('fPhone').value.trim();
  const startDate = document.getElementById('fStartDate').value;
  const endDate = document.getElementById('fEndDate').value;
  const alarmEnabled = document.getElementById('fAlarmEnabled').checked;
  const alarmTime = document.getElementById('fAlarmTime').value || settings.defaultAlarmTime;
  const paymentStatus = document.getElementById('fPaymentStatus').value || 'unpaid';
  const totalAmount = Math.max(0, parseFloat(document.getElementById('fTotal').value) || 0);
  const rawPaid = Math.max(0, parseFloat(document.getElementById('fPaid').value) || 0);
  const paidAmount = paymentStatus === 'paid' ? totalAmount : (paymentStatus === 'partial' ? rawPaid : 0);
  const notes = document.getElementById('fNotes').value.trim();

  const items = Object.entries(modalQuantities)
    .filter(([_, q]) => Number(q) > 0)
    .map(([name, q]) => ({ name, qty: Number(q) }));

  if (!customerName || !phone || !startDate || !endDate) {
    showToast('يرجى ملء اسم الزبون ورقم الهاتف والتواريخ');
    return;
  }
  if (items.length === 0) {
    showToast('يرجى تحديد كمية مادة واحدة على الأقل');
    return;
  }
  if (endDate < startDate) {
    showToast('يوم الإنتهاء يجب أن يكون في نفس يوم البداية أو بعده');
    return;
  }

  let targetId = id;
  let toastMsg = '';
  if (id) {
    const idx = rentals.findIndex(x => x.id === id);
    if (idx !== -1) {
      Object.keys(firedAlarms).forEach(k => { if (k.startsWith(id + '|')) delete firedAlarms[k]; });
      saveFiredAlarms();
      rentals[idx] = {
        ...rentals[idx],
        customerName, phone, items,
        startDate, endDate, alarmEnabled, alarmTime,
        paymentStatus, totalAmount, paidAmount, notes
      };
      delete rentals[idx].material;
      delete rentals[idx].quantity;
      toastMsg = 'تم تحديث بيانات الكراء ✓';
    }
  } else {
    targetId = 'r_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    rentals.unshift({
      id: targetId,
      customerName, phone, items,
      startDate, endDate, alarmEnabled, alarmTime,
      paymentStatus, totalAmount, paidAmount, notes,
      returned: false,
      returnedAt: null,
      createdAt: new Date().toISOString()
    });
    toastMsg = alarmEnabled ? `تم الحفظ وضبط المنبه ليوم ${endDate} الساعة ${alarmTime} ⏰` : 'تم حفظ الموعد بنجاح ✓';
  }

  if (!saveRentals()) return;

  lastSavedRentalId = targetId;
  closeRentalModal();

  // Always show newly added rentals immediately by clearing search and switching to Active tab
  if (!id) {
    const searchEl = document.getElementById('searchInput');
    if (searchEl && searchEl.value) searchEl.value = '';
    if (currentTab !== 'active') {
      switchTab('active');
    } else {
      renderRentals();
    }
  } else {
    renderRentals();
  }

  showToast(toastMsg);

  // Scroll the saved card into view and clear highlight after animation
  setTimeout(() => {
    const cardEl = document.querySelector(`[data-rental-id="${targetId}"]`);
    if (cardEl && typeof cardEl.scrollIntoView === 'function') {
      cardEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, 60);
  setTimeout(() => {
    if (lastSavedRentalId === targetId) lastSavedRentalId = null;
  }, 2800);
}

// =========================================================================
// Quick Actions
// =========================================================================
function markPaid(id) {
  const r = rentals.find(x => x.id === id);
  if (!r) return;
  r.paymentStatus = 'paid';
  r.paidAmount = r.totalAmount || 0;
  saveRentals();
  renderRentals();
  showToast(`تم تسجيل الدفع للزبون ${r.customerName} ✅`);
}

function markUnpaid(id) {
  const r = rentals.find(x => x.id === id);
  if (!r) return;
  r.paymentStatus = 'unpaid';
  r.paidAmount = 0;
  saveRentals();
  renderRentals();
  showToast('تم تغيير الحالة إلى غير مدفوع');
}

function toggleReturned(id, state) {
  const r = rentals.find(x => x.id === id);
  if (!r) return;
  r.returned = state;
  r.returnedAt = state ? new Date().toISOString() : null;
  saveRentals();
  renderRentals();
  showToast(state ? `تم نقل ${r.customerName} إلى «تم الإرجاع»` : `تمت إعادة ${r.customerName} للنشط`);
}

function askDeleteRental(id) {
  const r = rentals.find(x => x.id === id);
  if (!r) return;
  openConfirmModal('حذف السجل', `هل تريد بالتأكيد حذف كراء الزبون «${r.customerName}» (${formatItemsSummary(r)})؟`, () => {
    rentals = rentals.filter(x => x.id !== id);
    saveRentals();
    renderRentals();
    showToast('تم حذف السجل');
  });
}

function askClearDemo() {
  openConfirmModal('مسح البيانات التجريبية', 'سيتم حذف السجلات التجريبية فقط والإبقاء على أي زبائن أضفتهم بنفسك.', () => {
    rentals = rentals.filter(x => !x.isDemo);
    saveRentals();
    renderRentals();
    showToast('تم مسح البيانات التجريبية ✓');
  });
}

function askClearAll() {
  openConfirmModal('مسح جميع السجلات', 'تحذير: سيتم حذف جميع بيانات الكراء المحفوظة نهائياً. يُنصح بتحميل نسخة احتياطية أولاً.', () => {
    rentals = [];
    firedAlarms = {};
    saveRentals();
    saveFiredAlarms();
    renderRentals();
    showToast('تم مسح جميع السجلات');
  });
}

function openConfirmModal(title, text, onConfirm) {
  document.getElementById('confirmTitle').textContent = title;
  document.getElementById('confirmText').textContent = text;
  confirmCallback = onConfirm;
  document.getElementById('confirmModal').classList.remove('hidden');
}

function closeConfirmModal() {
  confirmCallback = null;
  document.getElementById('confirmModal').classList.add('hidden');
}

document.getElementById('confirmYesBtn').addEventListener('click', () => {
  const cb = confirmCallback;
  closeConfirmModal();
  if (cb) cb();
});

// =========================================================================
// Settings UI
// =========================================================================
function populateSettingsUI() {
  document.getElementById('settingDefaultTime').value = settings.defaultAlarmTime || '08:00';
  document.getElementById('settingTone').value = settings.tone || 'classic';
  const pct = Math.round((Number(settings.volume) || 0.85) * 100);
  document.getElementById('settingVolume').value = pct;
  document.getElementById('volumeReadout').textContent = `${pct}%`;
  document.getElementById('settingRepeat').checked = settings.repeatAlarm !== false;
  document.getElementById('settingBusinessName').value = settings.businessName || '';
  document.getElementById('settingCurrency').value = settings.currency || 'دج';
  updateNotifLabel();
  updatePWAStatusUI();
  renderCatalogSettings();
}

function updateVolumeUI() {
  document.getElementById('volumeReadout').textContent = `${document.getElementById('settingVolume').value}%`;
}

function saveSettingsFromUI() {
  settings.defaultAlarmTime = document.getElementById('settingDefaultTime').value || '08:00';
  settings.tone = document.getElementById('settingTone').value || 'classic';
  settings.volume = (Number(document.getElementById('settingVolume').value) || 85) / 100;
  settings.repeatAlarm = document.getElementById('settingRepeat').checked;
  settings.businessName = document.getElementById('settingBusinessName').value.trim() || 'إدارة كراء مواد البناء';
  settings.currency = document.getElementById('settingCurrency').value || 'دج';
  saveSettings();
  updateKPIsAndTabs();
}

// =========================================================================
// Exports & Backup
// =========================================================================
function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function downloadICS(id) {
  const r = rentals.find(x => x.id === id);
  if (!r) return;
  const [hh, mm] = (r.alarmTime || settings.defaultAlarmTime || '08:00').split(':');
  const dateCompact = (r.endDate || toLocalDateStr()).replace(/-/g, '');
  const dtStart = `${dateCompact}T${hh.padStart(2, '0')}${mm.padStart(2, '0')}00`;
  const endDateObj = new Date(parseLocalDate(r.endDate));
  endDateObj.setHours(Number(hh), Number(mm) + 30, 0, 0);
  const dtEnd = `${toLocalDateStr(endDateObj).replace(/-/g, '')}T${String(endDateObj.getHours()).padStart(2, '0')}${String(endDateObj.getMinutes()).padStart(2, '0')}00`;

  const payText = r.paymentStatus === 'paid' ? 'مدفوع' : r.paymentStatus === 'partial' ? `دفع جزئي (المتبقي ${getRemainingAmount(r)} ${settings.currency})` : 'غير مدفوع';
  const itemsText = formatItemsSummary(r, ' | ');
  const desc = `الهاتف: ${r.phone}\\nالمواد: ${itemsText}\\nحالة الدفع: ${payText}\\n${r.notes ? 'ملاحظات: ' + r.notes.replace(/\n/g, ' ') : ''}`;

  const ics = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Kiraa Mawad Binaa PWA//AR',
    'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    `UID:${r.id}@kiraa-local`,
    `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, '').split('.')[0]}Z`,
    `DTSTART:${dtStart}`,
    `DTEND:${dtEnd}`,
    `SUMMARY:انتهاء كراء: ${r.customerName} (${itemsText})`,
    `DESCRIPTION:${desc}`,
    'BEGIN:VALARM',
    'TRIGGER:PT0S',
    'ACTION:DISPLAY',
    `DESCRIPTION:تذكير انتهاء كراء ${r.customerName} - ${r.phone}`,
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR'
  ].join('\r\n');

  downloadBlob(new Blob([ics], { type: 'text/calendar;charset=utf-8' }), `kiraa-${r.endDate}-${r.id}.ics`);
  showToast('تم تحميل ملف التذكير لتقويم ومنبه الهاتف 📅');
}

function fallbackCopyText(text) {
  return new Promise((resolve, reject) => {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    ta.style.top = '-9999px';
    document.body.appendChild(ta);
    ta.select();
    ta.setSelectionRange(0, text.length);
    let ok = false;
    try { ok = document.execCommand('copy'); } catch {}
    document.body.removeChild(ta);
    if (ok) resolve();
    else reject(new Error('copy_failed'));
  });
}

function copyTextToClipboard(text) {
  if (navigator.clipboard && window.isSecureContext) {
    return navigator.clipboard.writeText(text).catch(() => fallbackCopyText(text));
  }
  return fallbackCopyText(text);
}

function copyInventoryText() {
  const entries = buildInventoryEntries();
  if (entries.length === 0) {
    showToast('لا توجد مواد في القائمة للنسخ');
    return;
  }

  const lines = [
    `📦 جرد مواد الكراء — ${settings.businessName || 'إدارة كراء مواد البناء'}`,
    `التاريخ: ${toLocalDateStr()}`,
    '────────────────────'
  ];

  entries.forEach(entry => {
    const hasStock = entry.totalStock != null && entry.totalStock > 0;
    if (hasStock) {
      const avail = entry.totalStock - entry.outQty;
      const availText = avail >= 0 ? `المتبقي ${avail}` : `تجاوز بـ ${Math.abs(avail)}`;
      lines.push(`• ${entry.name}: مُكرى ${entry.outQty} | الكلي ${entry.totalStock} | ${availText}`);
    } else {
      lines.push(`• ${entry.name}: مُكرى ${entry.outQty}${entry.outQty === 0 ? ' (متوفر بالكامل)' : ''}`);
    }
    if (entry.holders.length > 0) {
      entry.holders.forEach(h => {
        lines.push(`   - ${h.customerName} (× ${h.qty}) — يرجع ${h.endDate}`);
      });
    }
  });

  copyTextToClipboard(lines.join('\n'))
    .then(() => showToast('تم نسخ قائمة المواد وجرد المخزون ✓'))
    .catch(() => showToast('تعذّر النسخ تلقائياً، يمكنك استخدام تصدير الملف'));
}

function exportInventoryJSON() {
  const entries = buildInventoryEntries();
  const payload = {
    type: 'inventory',
    version: 1,
    exportedAt: new Date().toISOString(),
    businessName: settings.businessName || 'إدارة كراء مواد البناء',
    materialsCatalog,
    inventory: entries.map(e => ({
      name: e.name,
      totalStock: e.totalStock,
      rentedOut: e.outQty,
      available: e.totalStock != null && e.totalStock > 0 ? e.totalStock - e.outQty : null,
      holders: e.holders
    }))
  };
  downloadBlob(
    new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }),
    `kiraa-inventory-${toLocalDateStr()}.json`
  );
  showToast('تم حفظ نسخة قائمة المواد والجرد ✓');
}

function exportInventoryCSV() {
  const entries = buildInventoryEntries();
  const headers = ['المادة', 'المخزون الكلي', 'مُكرى حالياً', 'المتبقي في المحل', 'عدد الزبائن', 'الزبائن والكميات ومواعيد الإرجاع'];
  const esc = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const rows = entries.map(entry => {
    const hasStock = entry.totalStock != null && entry.totalStock > 0;
    const avail = hasStock ? entry.totalStock - entry.outQty : '';
    const holdersText = entry.holders
      .map(h => `${h.customerName} × ${h.qty} (${h.endDate})`)
      .join(' | ');
    return [
      entry.name,
      hasStock ? entry.totalStock : '',
      entry.outQty,
      avail,
      entry.holders.length,
      holdersText
    ].map(esc).join(',');
  });

  const csv = '\uFEFF' + [headers.map(esc).join(','), ...rows].join('\r\n');
  downloadBlob(new Blob([csv], { type: 'text/csv;charset=utf-8' }), `kiraa-inventory-${toLocalDateStr()}.csv`);
  showToast('تم تصدير جدول الجرد (CSV) ✓');
}

function exportJSON() {
  const payload = { version: 2, exportedAt: new Date().toISOString(), settings, materialsCatalog, rentals };
  downloadBlob(new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }), `kiraa-backup-${toLocalDateStr()}.json`);
  showToast('تم تحميل النسخة الاحتياطية ✓');
}

function exportCSV() {
  const headers = ['الاسم', 'الهاتف', 'المواد والكميات', 'مجموع القطع', 'تاريخ البداية', 'تاريخ الإنتهاء', 'ساعة المنبه', 'حالة الدفع', 'الإجمالي', 'المدفوع', 'المتبقي', 'الحالة', 'ملاحظات'];
  const esc = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const rows = rentals.map(r => [
    r.customerName,
    r.phone,
    formatItemsSummary(r, ' | '),
    getTotalPieces(r),
    r.startDate,
    r.endDate,
    r.alarmEnabled ? (r.alarmTime || settings.defaultAlarmTime) : 'مطفأ',
    r.paymentStatus === 'paid' ? 'مدفوع' : r.paymentStatus === 'partial' ? 'دفع جزئي' : 'غير مدفوع',
    r.totalAmount || 0,
    r.paidAmount || 0,
    getRemainingAmount(r),
    r.returned ? 'تم الإرجاع' : 'نشط',
    r.notes || ''
  ].map(esc).join(','));

  const csv = '\uFEFF' + [headers.map(esc).join(','), ...rows].join('\r\n');
  downloadBlob(new Blob([csv], { type: 'text/csv;charset=utf-8' }), `kiraa-records-${toLocalDateStr()}.csv`);
  showToast('تم تصدير جدول Excel/CSV ✓');
}

function normalizeCatalogItems(list) {
  return list
    .filter(it => it && (typeof it === 'string' || it.name))
    .map(it => typeof it === 'string'
      ? { name: it, totalStock: null }
      : { name: String(it.name), totalStock: it.totalStock == null || it.totalStock === '' ? null : Number(it.totalStock) });
}

function importJSON(event) {
  const file = event.target.files?.[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const parsed = JSON.parse(String(reader.result));
      const hasRentals = Array.isArray(parsed.rentals);
      const hasCatalog = Array.isArray(parsed.materialsCatalog) && parsed.materialsCatalog.length > 0;
      if (!hasRentals && !hasCatalog) throw new Error('Invalid format');

      if (hasCatalog) {
        materialsCatalog = normalizeCatalogItems(parsed.materialsCatalog);
        saveCatalog();
      }
      if (hasRentals) {
        rentals = parsed.rentals;
        if (parsed.settings) settings = { ...DEFAULT_SETTINGS, ...parsed.settings };
        saveRentals();
        saveSettings();
        populateSettingsUI();
        renderRentals();
        showToast(`تمت استعادة ${rentals.length} سجل بنجاح ✓`);
      } else {
        populateSettingsUI();
        renderRentals();
        showToast(`تمت استعادة ${materialsCatalog.length} مادة في القائمة ✓`);
      }
    } catch {
      showToast('ملف النسخة الاحتياطية غير صالح');
    }
  };
  reader.readAsText(file);
  event.target.value = '';
}

// =========================================================================
// Toast, Shortcuts & Deep-Link Shortcuts
// =========================================================================
let toastTimer = null;
function showToast(msg) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.add('hidden'), 3000);
}

document.addEventListener('keydown', e => {
  if (e.key === 'Escape') {
    if (!document.getElementById('confirmModal').classList.contains('hidden')) closeConfirmModal();
    else if (!document.getElementById('installGuideModal').classList.contains('hidden')) closeInstallGuide();
    else if (!document.getElementById('rentalModal').classList.contains('hidden')) closeRentalModal();
  }
});

document.addEventListener('pointerdown', () => {
  if (!audioUnlocked) unlockAudioQuietly();
}, { once: true });

document.getElementById('rentalModal').addEventListener('click', e => { if (e.target.id === 'rentalModal') closeRentalModal(); });
document.getElementById('confirmModal').addEventListener('click', e => { if (e.target.id === 'confirmModal') closeConfirmModal(); });
document.getElementById('installGuideModal').addEventListener('click', e => { if (e.target.id === 'installGuideModal') closeInstallGuide(); });

// =========================================================================
// Init
// =========================================================================
loadData();
populateSettingsUI();
initServiceWorker();
updatePWAStatusUI();

// Support PWA manifest shortcuts (?tab=urgent, ?tab=inventory, ?action=new)
const params = new URLSearchParams(location.search);
const tabParam = params.get('tab');
if (tabParam && ['active', 'urgent', 'unpaid', 'inventory', 'returned', 'settings'].includes(tabParam)) {
  switchTab(tabParam);
} else {
  renderRentals();
}
if (params.get('action') === 'new') {
  openRentalModal();
}

updateAudioStatusBadge();
updateClockAndCheckAlarms();
setInterval(updateClockAndCheckAlarms, 1000);
