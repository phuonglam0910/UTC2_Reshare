/* =============================================================
   lost-found.js – Trang "Tìm đồ thất lạc" (Thành viên 3)
   -------------------------------------------------------------
   1. Cấu hình & hằng số        6. Danh sách, lọc, phân trang
   2. Tiện ích                  7. Chi tiết tin & liên hệ
   3. Phiên đăng nhập & quyền   8. Biểu mẫu đăng / sửa tin
   4. Lưu trữ (LocalStorage)    9. Xóa, đổi trạng thái
   5. Xử lý hình ảnh           10. Khởi tạo & sự kiện

   Quy tắc bảo mật (phía trình duyệt):
   - Mọi nội dung người dùng chỉ được đưa vào DOM bằng textContent.
   - Dữ liệu nhập được làm sạch (bỏ ký tự điều khiển, < >) và kiểm tra lại
     trước khi lưu; dữ liệu đọc từ LocalStorage cũng được kiểm tra lại.
   - Chỉ người đăng mới được sửa / xóa / đổi trạng thái tin của mình.
   - Thông tin liên hệ chỉ hiển thị với người đã đăng nhập.
   - Sửa tin đã duyệt sẽ phải chờ quản trị viên duyệt lại.
   Lưu ý: ứng dụng chưa có API cho tin đăng nên các kiểm tra quyền này chỉ
   là lớp bảo vệ phía giao diện; muốn bảo mật tuyệt đối cần chuyển sang server.
   ============================================================= */
(function () {
  'use strict';

  /* ---------- 1. CẤU HÌNH ---------- */
  const KEYS = {
    reports: 'utc2-reshare-lost-found-v1',
    moderation: 'utc2-admin-post-statuses-v1',   // do trang quản trị ghi
    exchange: 'utc2-reshare-item-exchange-v1',
    counter: 'utc2-reshare-post-code-counter-v1',
    session: 'utc2_currentUser',                  // do trang đăng nhập ghi
    users: 'utc2_users'
  };
  const PAGE_SIZE = 8;
  const MAX_PENDING_PER_USER = 5;      // chống spam tin chờ duyệt
  const MIN_SUBMIT_INTERVAL_MS = 8000; // chống bấm đăng liên tiếp
  const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
  const IMAGE_MAX_SIDE = 720;
  const MAX_AGE_DAYS = 365;
  const CATEGORIES = [
    ['documents', 'Giấy tờ & thẻ'],
    ['electronics', 'Điện thoại & điện tử'],
    ['bag', 'Ví, túi & balo'],
    ['books', 'Sách vở & học liệu'],
    ['keys', 'Chìa khóa'],
    ['clothes', 'Quần áo & phụ kiện'],
    ['other', 'Khác']
  ];
  const CATEGORY_IDS = CATEGORIES.map(function (c) { return c[0]; });
  const EMAIL_RE = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;
  const PHONE_RE = /^(?:\+84|0)\d{9,10}$/;
  const SAFE_IMAGE_RE = /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/;

  /* ---------- DOM ---------- */
  const $ = function (id) { return document.getElementById(id); };
  const el = {
    list: $('lf-list'), empty: $('lf-empty'), emptyTitle: $('lf-empty-title'),
    emptyDesc: $('lf-empty-description'), emptyCreate: $('lf-empty-create'),
    search: $('lf-search'), type: $('lf-type-filter'), category: $('lf-category-filter'),
    status: $('lf-status-filter'), sort: $('lf-sort'), reset: $('lf-reset'),
    count: $('lf-result-count'), storageError: $('lf-storage-error'),
    more: $('lf-more'), loadMore: $('lf-load-more'), tabs: $('lf-tabs'),
    form: $('lf-report-form'), formDialog: $('lf-form-dialog'), formError: $('lf-form-error'),
    formTitle: $('lf-form-title'), submit: $('lf-submit'), moderationNote: $('lf-form-moderation'),
    detailDialog: $('lf-detail-dialog'), detailError: $('lf-detail-error'),
    confirmDialog: $('lf-confirm-dialog'), loginDialog: $('lf-login-dialog'),
    imageInput: $('lf-f-image'), imagePreview: $('lf-image-preview'), imageRemove: $('lf-image-remove')
  };

  /* ---------- Trạng thái ---------- */
  let reports = [];                  // toàn bộ bản ghi thô trong LocalStorage
  let moderation = new Map();        // id → 'approved' | 'hidden'
  let session = null;
  let storageReady = true;
  let selectedId = null;             // tin đang xem chi tiết
  let editingId = null;              // tin đang sửa (null = đăng mới)
  let formImage = null;              // data URL ảnh hiện tại của biểu mẫu
  let formSnapshot = '';
  let isSubmitting = false;
  let lastSubmitAt = 0;
  const state = { q: '', type: 'all', category: 'all', status: 'all', sort: 'newest', tab: 'all', limit: PAGE_SIZE };

  /* ---------- 2. TIỆN ÍCH ---------- */
  function normalize(value) {
    return String(value || '').toLocaleLowerCase('vi').normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd');
  }

  /* Làm sạch văn bản: bỏ ký tự điều khiển và dấu < > để tránh chèn mã. */
  function clean(value, multiline) {
    let text = String(value == null ? '' : value)
      .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
      .replace(/[<>]/g, '');
    text = multiline
      ? text.replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n')
      : text.replace(/\s+/g, ' ');
    return text.trim();
  }

  function pad(n) { return String(n).padStart(2, '0'); }
  function toDateValue(date) { return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate()); }
  function todayValue() { return toDateValue(new Date()); }
  function minDateValue() { const d = new Date(); d.setDate(d.getDate() - MAX_AGE_DAYS); return toDateValue(d); }

  function formatDate(value) {
    const date = new Date(value + 'T00:00:00');
    return Number.isNaN(date.getTime()) ? String(value) : new Intl.DateTimeFormat('vi-VN').format(date);
  }

  function categoryLabel(id) {
    const found = CATEGORIES.find(function (c) { return c[0] === id; });
    return found ? found[1] : 'Khác';
  }

  function makeId() {
    if (window.crypto && typeof window.crypto.randomUUID === 'function') return window.crypto.randomUUID();
    return Date.now().toString(36) + Math.random().toString(36).slice(2);
  }

  function addText(parent, tag, className, value) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    node.textContent = value;
    parent.appendChild(node);
    return node;
  }

  function debounce(fn, wait) {
    let timer = 0;
    return function () { window.clearTimeout(timer); timer = window.setTimeout(fn, wait); };
  }

  function openDialog(dialog) {
    if (typeof dialog.showModal === 'function') dialog.showModal();
    else dialog.setAttribute('open', '');
  }
  function closeDialog(dialog) {
    if (typeof dialog.close === 'function') { if (dialog.open) dialog.close(); }
    else dialog.removeAttribute('open');
  }

  function toast(message, type) {
    const node = document.createElement('div');
    node.className = 'lf-toast' + (type ? ' is-' + type : '');
    node.textContent = message;
    $('lf-toasts').appendChild(node);
    window.setTimeout(function () { node.remove(); }, 3600);
  }

  function showStorageError(message) {
    el.storageError.textContent = message;
    el.storageError.hidden = false;
  }

  /* Hộp xác nhận trả về Promise<boolean>. */
  function confirmAction(options) {
    return new Promise(function (resolve) {
      $('lf-confirm-title').textContent = options.title;
      $('lf-confirm-message').textContent = options.message;
      $('lf-confirm-ok').textContent = options.okText || 'Đồng ý';
      let result = false;
      const ok = $('lf-confirm-ok');
      const cancel = $('lf-confirm-cancel');
      function onOk() { result = true; closeDialog(el.confirmDialog); }
      function onCancel() { closeDialog(el.confirmDialog); }
      function onClose() {
        ok.removeEventListener('click', onOk);
        cancel.removeEventListener('click', onCancel);
        el.confirmDialog.removeEventListener('close', onClose);
        resolve(result);
      }
      ok.addEventListener('click', onOk);
      cancel.addEventListener('click', onCancel);
      el.confirmDialog.addEventListener('close', onClose);
      openDialog(el.confirmDialog);
    });
  }

  function requireLogin(message) {
    $('lf-login-message').textContent = message;
    openDialog(el.loginDialog);
  }

  /* ---------- 3. PHIÊN ĐĂNG NHẬP & QUYỀN ---------- */
  function readSession() {
    try {
      const raw = window.localStorage.getItem(KEYS.session);
      if (!raw) return null;
      const user = JSON.parse(raw);
      if (!user || typeof user !== 'object' || typeof user.id !== 'string'
        || typeof user.email !== 'string' || typeof user.fullName !== 'string') return null;
      // Tài khoản đã bị quản trị viên khóa thì coi như chưa đăng nhập.
      const users = JSON.parse(window.localStorage.getItem(KEYS.users) || '[]');
      if (Array.isArray(users)) {
        const record = users.find(function (u) { return u && u.id === user.id; });
        if (record && record.status === 'locked') return null;
      }
      return {
        id: user.id,
        email: user.email.toLowerCase(),
        fullName: clean(user.fullName),
        role: user.role === 'admin' ? 'admin' : 'user'
      };
    } catch (error) {
      return null;
    }
  }

  const canPost = function () { return Boolean(session) && session.role !== 'admin'; };
  const isOwner = function (report) { return Boolean(session) && report.ownerId === session.id; };

  function logout() {
    try {
      window.localStorage.removeItem(KEYS.session);
      ['utc2-authenticated', 'utc2-user-name', 'utc2-user-email', 'utc2-user-role']
        .forEach(function (key) { window.sessionStorage.removeItem(key); });
    } catch (error) { /* bỏ qua */ }
    refreshSession();
    closeDialog(el.detailDialog);
    toast('Đã đăng xuất.', 'success');
  }

  function refreshSession() {
    session = readSession();
    $('lf-nav-login').hidden = Boolean(session);
    $('lf-account').hidden = !session;
    if (session) $('lf-account-name').textContent = session.fullName;
    el.tabs.hidden = !session;
    if (!session && state.tab === 'mine') setTab('all');
    const note = $('lf-hero-note');
    if (!session) note.textContent = 'Đăng nhập tài khoản sinh viên để đăng tin.';
    else if (session.role === 'admin') note.textContent = 'Tài khoản quản trị duyệt tin tại trang quản trị.';
    else note.textContent = 'Tin mới sẽ hiển thị sau khi quản trị viên duyệt.';
    update();
  }

  /* ---------- 4. LƯU TRỮ ---------- */
  function isValidReport(r) {
    return Boolean(r) && typeof r === 'object' && typeof r.id === 'string'
      && typeof r.itemName === 'string' && (r.type === 'lost' || r.type === 'found')
      && (r.status === 'pending' || r.status === 'open' || r.status === 'resolved')
      && typeof r.date === 'string';
  }

  function readReports() {
    try {
      const saved = window.localStorage.getItem(KEYS.reports);
      if (saved === null) return [];
      const parsed = JSON.parse(saved);
      if (!Array.isArray(parsed)) throw new Error('Dữ liệu tin đăng đã lưu không đúng định dạng.');
      return parsed;
    } catch (error) {
      storageReady = false;
      showStorageError('Không thể đọc tin đăng đã lưu trên trình duyệt. ' + error.message);
      return [];
    }
  }

  function readModeration() {
    try {
      const saved = window.localStorage.getItem(KEYS.moderation);
      const parsed = saved === null ? [] : JSON.parse(saved);
      if (!Array.isArray(parsed)) throw new Error('Dữ liệu kiểm duyệt không đúng định dạng.');
      const map = new Map();
      parsed.forEach(function (item) {
        if (item && typeof item.id === 'string' && (item.status === 'approved' || item.status === 'hidden')) {
          map.set(item.id, item.status);
        }
      });
      return map;
    } catch (error) {
      storageReady = false;
      showStorageError('Không thể tải trạng thái kiểm duyệt. Tin chưa xác nhận sẽ không được hiển thị công khai. ' + error.message);
      return new Map();
    }
  }

  function writeJson(key, value) {
    try {
      window.localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch (error) {
      showStorageError('Không thể lưu dữ liệu. Hãy kiểm tra dung lượng hoặc quyền riêng tư của trình duyệt (nếu có ảnh, hãy thử ảnh nhỏ hơn).');
      return false;
    }
  }

  function saveReports() {
    const ok = writeJson(KEYS.reports, reports);
    if (ok) el.storageError.hidden = true;
    return ok;
  }

  /* Gỡ trạng thái "đã duyệt" / "ẩn" của một tin (khi sửa hoặc xóa). */
  function clearModeration(reportId) {
    const key = 'lost-found:' + reportId;
    if (!moderation.has(key)) return true;
    const next = new Map(moderation);
    next.delete(key);
    const list = Array.from(next, function (entry) { return { id: entry[0], status: entry[1] }; });
    if (!writeJson(KEYS.moderation, list)) return false;
    moderation = next;
    return true;
  }

  function loadAll() {
    storageReady = true;
    reports = readReports();
    moderation = readModeration();
  }

  /* Mã tin 6 chữ số dùng chung với trang trao đổi đồ cũ và trang quản trị. */
  function makePostCode() {
    function allocate() {
      const used = new Set();
      [KEYS.exchange, KEYS.reports].forEach(function (key) {
        const saved = window.localStorage.getItem(key);
        const records = saved === null ? [] : JSON.parse(saved);
        if (!Array.isArray(records)) throw new Error('Dữ liệu tin đăng đã lưu không đúng định dạng.');
        records.forEach(function (record) {
          if (record && typeof record.postCode === 'string' && /^\d{6}$/.test(record.postCode)) used.add(record.postCode);
        });
      });
      const savedCounter = window.localStorage.getItem(KEYS.counter);
      let counter = savedCounter === null ? 0 : Number(savedCounter);
      if (!Number.isInteger(counter) || counter < 0 || counter > 999999) throw new Error('Bộ đếm mã tin không hợp lệ.');
      used.forEach(function (code) { counter = Math.max(counter, Number(code)); });
      for (let next = counter + 1; next <= 999999; next += 1) {
        const code = String(next).padStart(6, '0');
        if (used.has(code)) continue;
        window.localStorage.setItem(KEYS.counter, String(next));
        return code;
      }
      throw new Error('Đã hết mã tin 6 chữ số.');
    }
    if (navigator.locks && typeof navigator.locks.request === 'function') {
      return navigator.locks.request(KEYS.counter, allocate);
    }
    return Promise.resolve().then(allocate);
  }

  /* ---------- 5. HÌNH ẢNH ---------- */
  /* Kiểm tra "chữ ký" đầu file để chắc chắn đó là ảnh thật, không chỉ dựa vào đuôi file. */
  function detectImageType(bytes) {
    if (bytes[0] === 0xFF && bytes[1] === 0xD8 && bytes[2] === 0xFF) return 'jpeg';
    if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4E && bytes[3] === 0x47) return 'png';
    if (bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46
      && bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50) return 'webp';
    return null;
  }

  function loadImageElement(file) {
    return new Promise(function (resolve, reject) {
      const url = URL.createObjectURL(file);
      const image = new Image();
      image.onload = function () { URL.revokeObjectURL(url); resolve(image); };
      image.onerror = function () { URL.revokeObjectURL(url); reject(new Error('Không đọc được ảnh.')); };
      image.src = url;
    });
  }

  /* Thu nhỏ và nén về JPEG để vừa dung lượng LocalStorage. */
  async function processImage(file) {
    if (file.size > MAX_IMAGE_BYTES) throw new Error('Ảnh vượt quá 5 MB.');
    const head = new Uint8Array(await file.slice(0, 12).arrayBuffer());
    if (!detectImageType(head)) throw new Error('Chỉ chấp nhận ảnh JPG, PNG hoặc WebP hợp lệ.');
    const image = await loadImageElement(file);
    const scale = Math.min(1, IMAGE_MAX_SIDE / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const context = canvas.getContext('2d');
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    let quality = 0.78;
    let dataUrl = canvas.toDataURL('image/jpeg', quality);
    while (dataUrl.length > 220000 && quality > 0.4) {
      quality -= 0.1;
      dataUrl = canvas.toDataURL('image/jpeg', quality);
    }
    if (!SAFE_IMAGE_RE.test(dataUrl)) throw new Error('Không thể xử lý ảnh này.');
    return dataUrl;
  }

  const safeImage = function (src) { return typeof src === 'string' && src.length < 400000 && SAFE_IMAGE_RE.test(src); };

  function setFormImage(dataUrl) {
    formImage = dataUrl;
    if (dataUrl) el.imagePreview.src = dataUrl; else el.imagePreview.removeAttribute('src');
    el.imagePreview.hidden = !dataUrl;
    el.imageRemove.hidden = !dataUrl;
  }

  /* ---------- 6. DANH SÁCH ---------- */
  /* Trạng thái duyệt của tin: null = đã duyệt, còn lại là nhãn cần hiển thị cho người đăng. */
  function moderationNote(report) {
    const status = moderation.get('lost-found:' + report.id);
    if (status === 'approved') return null;
    return status === 'hidden' ? 'Bị quản trị viên ẩn' : 'Chờ duyệt';
  }

  function viewStatus(report) { return report.status === 'resolved' ? 'resolved' : 'open'; }

  function statusLabel(report) {
    if (report.status === 'resolved') return 'Đã trao trả';
    return report.type === 'lost' ? 'Đang tìm' : 'Đang tìm chủ nhân';
  }

  /* Tin nào người xem hiện tại được phép thấy. */
  function canView(report) {
    if (moderation.get('lost-found:' + report.id) === 'approved') return true;
    return isOwner(report) || Boolean(session && session.role === 'admin');
  }

  function makeMedia(report) {
    const wrapper = document.createElement('span');
    wrapper.className = 'lf-card-media' + (report.type === 'found' ? ' is-found' : '');
    wrapper.setAttribute('aria-hidden', 'true');
    if (safeImage(report.image)) {
      const img = document.createElement('img');
      img.src = report.image;
      img.alt = '';
      img.width = 78;
      img.height = 78;
      img.loading = 'lazy';
      img.decoding = 'async';
      wrapper.appendChild(img);
    } else {
      wrapper.innerHTML = report.type === 'found'
        ? '<svg viewBox="0 0 24 24"><path d="M12 21s7-4.4 7-11V5l-7-3-7 3v5c0 6.6 7 11 7 11Z"/><path d="m9 12 2 2 4-4"/></svg>'
        : '<svg viewBox="0 0 24 24"><circle cx="10.8" cy="10.8" r="6.8"/><path d="m16 16 4 4M8 10h5m-2.5-2.5v5"/></svg>';
    }
    return wrapper;
  }

  function createCard(report) {
    const card = document.createElement('article');
    card.className = 'lf-card' + (report.status === 'resolved' ? ' is-resolved' : '');
    card.appendChild(makeMedia(report));

    const content = document.createElement('div');
    content.className = 'lf-card-content';
    const meta = document.createElement('div');
    meta.className = 'lf-card-meta';
    addText(meta, 'span', 'lf-kind' + (report.type === 'found' ? ' is-found' : ''), report.type === 'lost' ? 'Báo mất' : 'Nhặt được');
    addText(meta, 'span', '', '·');
    addText(meta, 'span', '', formatDate(report.date));
    addText(meta, 'span', '', '·');
    addText(meta, 'span', '', categoryLabel(report.category));
    content.appendChild(meta);
    addText(content, 'h3', '', report.itemName).title = report.itemName;
    addText(content, 'p', 'lf-card-location', report.location || 'Chưa rõ địa điểm');
    card.appendChild(content);

    const actions = document.createElement('div');
    actions.className = 'lf-card-actions';
    addText(actions, 'span', 'lf-status' + (report.status === 'resolved' ? ' is-resolved' : ''), statusLabel(report));
    const note = isOwner(report) || (session && session.role === 'admin') ? moderationNote(report) : null;
    if (note) addText(actions, 'span', 'lf-chip lf-chip-warn', note);
    const details = addText(actions, 'button', '', 'Xem chi tiết');
    details.type = 'button';
    details.setAttribute('aria-label', 'Xem chi tiết: ' + report.itemName);
    details.addEventListener('click', function () { showDetails(report.id); });
    card.appendChild(actions);
    return card;
  }

  function filterAndSort() {
    const term = normalize(state.q.trim());
    const items = reports.filter(isValidReport).filter(canView).filter(function (report) {
      if (state.tab === 'mine' && !isOwner(report)) return false;
      if (state.type !== 'all' && report.type !== state.type) return false;
      if (state.category !== 'all' && (report.category || 'other') !== state.category) return false;
      if (state.status !== 'all' && viewStatus(report) !== state.status) return false;
      if (term && !normalize(report.itemName + ' ' + (report.location || '')).includes(term)) return false;
      return true;
    });
    items.sort(function (a, b) {
      const diff = (a.createdAt || a.date).localeCompare(b.createdAt || b.date);
      return state.sort === 'oldest' ? diff : -diff;
    });
    return items;
  }

  function updateStats() {
    let lost = 0, found = 0, resolved = 0;
    reports.filter(isValidReport).forEach(function (report) {
      if (moderation.get('lost-found:' + report.id) !== 'approved') return;
      if (report.status === 'resolved') resolved += 1;
      else if (report.type === 'lost') lost += 1;
      else found += 1;
    });
    $('lf-stat-lost').textContent = String(lost);
    $('lf-stat-found').textContent = String(found);
    $('lf-stat-resolved').textContent = String(resolved);
  }

  function hasActiveFilters() {
    return state.q || state.type !== 'all' || state.category !== 'all' || state.status !== 'all' || state.sort !== 'newest';
  }

  function update() {
    const items = filterAndSort();
    const shown = items.slice(0, state.limit);
    el.list.replaceChildren();
    shown.forEach(function (report) { el.list.appendChild(createCard(report)); });

    el.count.textContent = items.length ? 'Hiển thị ' + shown.length + ' / ' + items.length + ' tin' : '';
    el.more.hidden = items.length <= shown.length;
    el.reset.hidden = !hasActiveFilters();
    el.empty.hidden = items.length > 0;
    el.emptyCreate.hidden = !storageReady || Boolean(hasActiveFilters()) || state.tab === 'mine' && !canPost();

    if (!items.length) {
      const total = reports.filter(isValidReport).length;
      if (state.tab === 'mine') {
        el.emptyTitle.textContent = 'Bạn chưa đăng tin nào';
        el.emptyDesc.textContent = 'Tin của bạn sẽ xuất hiện ở đây, kể cả khi đang chờ duyệt.';
      } else if (hasActiveFilters()) {
        el.emptyTitle.textContent = 'Chưa có tin phù hợp';
        el.emptyDesc.textContent = 'Hãy thử từ khóa khác hoặc xóa bộ lọc.';
      } else if (total > 0) {
        el.emptyTitle.textContent = 'Tin đang chờ kiểm duyệt';
        el.emptyDesc.textContent = 'Tin sẽ xuất hiện tại đây sau khi được quản trị viên duyệt.';
      } else {
        el.emptyTitle.textContent = 'Chưa có tin thất lạc';
        el.emptyDesc.textContent = 'Hãy đăng tin báo mất hoặc nhặt được để cộng đồng UTC2 cùng hỗ trợ.';
      }
    }
    updateStats();
  }

  function setTab(tab) {
    state.tab = tab;
    state.limit = PAGE_SIZE;
    el.tabs.querySelectorAll('.lf-tab').forEach(function (button) {
      const active = button.dataset.tab === tab;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-selected', String(active));
    });
    update();
  }

  function resetFilters() {
    state.q = ''; state.type = 'all'; state.category = 'all'; state.status = 'all'; state.sort = 'newest';
    el.search.value = ''; el.type.value = 'all'; el.category.value = 'all';
    el.status.value = 'all'; el.sort.value = 'newest';
    state.limit = PAGE_SIZE;
    update();
  }

  /* ---------- 7. CHI TIẾT ---------- */
  function makeContactButton(label, className, handler) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = label;
    if (className) button.className = className;
    button.addEventListener('click', handler);
    return button;
  }

  function copyText(text) {
    const done = function () { toast('Đã sao chép: ' + text, 'success'); };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, function () { toast('Không thể sao chép.', 'error'); });
    } else {
      toast('Trình duyệt không hỗ trợ sao chép tự động.', 'error');
    }
  }

  function renderContact(report) {
    const box = $('lf-contact');
    box.replaceChildren();
    if (!session) {
      const locked = document.createElement('div');
      locked.className = 'lf-contact-locked';
      addText(locked, 'span', '', 'Đăng nhập để xem tên và thông tin liên hệ của người đăng.');
      const link = addText(locked, 'a', 'lf-button lf-button-primary', 'Đăng nhập');
      link.href = 'login.html';
      box.appendChild(locked);
      return;
    }
    const actions = document.createElement('div');
    actions.className = 'lf-contact-actions';
    if (report.phone && PHONE_RE.test(report.phone.replace(/[\s.()-]/g, ''))) {
      const phone = report.phone.replace(/[\s.()-]/g, '');
      const call = addText(actions, 'a', '', 'Gọi ' + report.phone);
      call.href = 'tel:' + phone;
      actions.appendChild(makeContactButton('Sao chép SĐT', 'is-secondary', function () { copyText(report.phone); }));
    }
    if (report.email && EMAIL_RE.test(report.email)) {
      const mail = addText(actions, 'a', '', 'Gửi email');
      mail.href = 'mailto:' + report.email;
      actions.appendChild(makeContactButton('Sao chép email', 'is-secondary', function () { copyText(report.email); }));
    }
    if (!actions.children.length) addText(actions, 'span', 'lf-form-hint', 'Người đăng chưa để lại thông tin liên hệ hợp lệ.');
    box.appendChild(actions);
  }

  function showDetails(id) {
    const report = reports.find(function (item) { return item.id === id; });
    if (!report || !isValidReport(report) || !canView(report)) return;
    selectedId = id;
    el.detailError.hidden = true;
    $('lf-detail-type').textContent = report.type === 'lost' ? 'Tin báo mất' : 'Tin nhặt được';
    $('lf-detail-title').textContent = report.itemName;
    const status = $('lf-detail-status');
    status.textContent = statusLabel(report);
    status.classList.toggle('is-resolved', report.status === 'resolved');
    $('lf-detail-category').textContent = categoryLabel(report.category);
    const note = moderationNote(report);
    const noteChip = $('lf-detail-moderation');
    noteChip.hidden = !(note && (isOwner(report) || (session && session.role === 'admin')));
    noteChip.textContent = note || '';
    $('lf-detail-description').textContent = report.description || '';
    $('lf-detail-code').textContent = report.postCode ? '#' + report.postCode : 'Chưa cấp mã';
    $('lf-detail-location').textContent = report.location || 'Chưa rõ';
    $('lf-detail-date').textContent = formatDate(report.date);
    $('lf-detail-contact').textContent = session ? (report.contactName || 'Không rõ') : 'Đăng nhập để xem';
    const image = $('lf-detail-image');
    if (safeImage(report.image)) { image.src = report.image; image.alt = 'Ảnh: ' + report.itemName; image.hidden = false; }
    else { image.removeAttribute('src'); image.hidden = true; }
    renderContact(report);

    const owner = isOwner(report);
    $('lf-owner-actions').hidden = !owner;
    if (owner) {
      const toggle = $('lf-toggle-status');
      toggle.textContent = report.status === 'resolved' ? 'Mở lại tin' : 'Đánh dấu đã trao trả';
      toggle.disabled = !storageReady;
      $('lf-edit').disabled = !storageReady;
      $('lf-delete').disabled = !storageReady;
    }
    openDialog(el.detailDialog);
  }

  /* ---------- 8. BIỂU MẪU ---------- */
  const FIELD_NAMES = ['itemName', 'category', 'description', 'location', 'date', 'contactName', 'phone', 'email'];

  function fieldValue(name) { return el.form.elements[name].value; }

  function serializeForm() {
    return JSON.stringify([el.form.elements.type.value].concat(FIELD_NAMES.map(fieldValue), [formImage ? formImage.length : 0]));
  }

  function setFieldError(name, message) {
    const input = el.form.elements[name];
    const holder = $('lf-e-' + name);
    if (holder) holder.textContent = message || '';
    if (input && input.setAttribute) {
      if (message) input.setAttribute('aria-invalid', 'true'); else input.removeAttribute('aria-invalid');
    }
  }

  function clearErrors() {
    FIELD_NAMES.concat(['image']).forEach(function (name) { setFieldError(name, ''); });
    el.formError.hidden = true;
  }

  function showFormError(message) {
    el.formError.textContent = message;
    el.formError.hidden = false;
  }

  /* Kiểm tra dữ liệu; trả về { values, errors }. */
  function validateForm() {
    const v = {
      type: el.form.elements.type.value === 'found' ? 'found' : 'lost',
      itemName: clean(fieldValue('itemName')),
      category: fieldValue('category'),
      description: clean(fieldValue('description'), true),
      location: clean(fieldValue('location')),
      date: fieldValue('date'),
      contactName: clean(fieldValue('contactName')),
      phone: clean(fieldValue('phone')),
      email: clean(fieldValue('email')).toLowerCase()
    };
    const e = {};
    if (v.itemName.length < 2) e.itemName = 'Nhập tên đồ vật (tối thiểu 2 ký tự).';
    if (CATEGORY_IDS.indexOf(v.category) === -1) e.category = 'Chọn danh mục hợp lệ.';
    if (v.description.length < 10) e.description = 'Mô tả tối thiểu 10 ký tự để người khác nhận ra đồ vật.';
    if (v.location.length < 2) e.location = 'Nhập địa điểm xảy ra hoặc nhặt được.';
    if (!/^\d{4}-\d{2}-\d{2}$/.test(v.date) || Number.isNaN(new Date(v.date + 'T00:00:00').getTime())) {
      e.date = 'Chọn ngày hợp lệ.';
    } else if (v.date > todayValue()) {
      e.date = 'Ngày không được ở tương lai.';
    } else if (v.date < minDateValue()) {
      e.date = 'Chỉ nhận tin trong vòng ' + MAX_AGE_DAYS + ' ngày gần đây.';
    }
    if (v.contactName.length < 2) e.contactName = 'Nhập tên người liên hệ.';
    const phoneDigits = v.phone.replace(/[\s.()-]/g, '');
    if (!v.phone && !v.email) {
      e.phone = 'Cần số điện thoại hoặc email.';
      e.email = 'Cần số điện thoại hoặc email.';
    }
    if (v.phone && !PHONE_RE.test(phoneDigits)) e.phone = 'Số điện thoại chưa đúng (ví dụ 0901234567).';
    if (v.email && !EMAIL_RE.test(v.email)) e.email = 'Email chưa đúng định dạng.';
    v.phone = v.phone ? phoneDigits : '';
    return { values: v, errors: e };
  }

  function openForm(report) {
    if (!session) { requireLogin('Bạn cần đăng nhập tài khoản sinh viên để đăng tin.'); return; }
    if (!canPost()) { toast('Tài khoản quản trị không đăng tin. Hãy dùng trang quản trị để duyệt tin.', 'error'); return; }
    if (!storageReady) { showStorageError('Chưa thể đăng tin vì bộ nhớ trình duyệt không khả dụng.'); return; }
    editingId = report ? report.id : null;
    el.form.reset();
    clearErrors();
    el.form.elements.date.max = todayValue();
    el.form.elements.date.min = minDateValue();
    el.formTitle.textContent = report ? 'Sửa tin thất lạc' : 'Đăng tin thất lạc';
    el.submit.textContent = report ? 'Lưu thay đổi' : 'Đăng tin';
    el.moderationNote.textContent = report
      ? 'Sau khi sửa, tin sẽ được quản trị viên duyệt lại trước khi hiển thị công khai.'
      : 'Tin sẽ hiển thị công khai sau khi quản trị viên duyệt.';
    if (report) {
      el.form.elements.type.value = report.type;
      FIELD_NAMES.forEach(function (name) { el.form.elements[name].value = report[name] || (name === 'category' ? 'other' : ''); });
      setFormImage(safeImage(report.image) ? report.image : null);
    } else {
      el.form.elements.date.value = todayValue();
      el.form.elements.contactName.value = session.fullName;
      el.form.elements.email.value = session.email;
      setFormImage(null);
    }
    $('lf-c-description').textContent = fieldValue('description').length + '/600';
    formSnapshot = serializeForm();
    closeDialog(el.detailDialog);
    openDialog(el.formDialog);
  }

  async function requestCloseForm() {
    if (isSubmitting) return;
    if (serializeForm() !== formSnapshot) {
      const discard = await confirmAction({
        title: 'Bỏ thay đổi?', message: 'Nội dung bạn vừa nhập chưa được lưu.', okText: 'Bỏ thay đổi'
      });
      if (!discard) return;
    }
    closeDialog(el.formDialog);
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (isSubmitting) return;
    clearErrors();
    // Kiểm tra lại quyền ngay lúc gửi (phiên có thể đã hết hạn hoặc bị khóa).
    session = readSession();
    if (!canPost()) { closeDialog(el.formDialog); refreshSession(); requireLogin('Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.'); return; }

    const result = validateForm();
    const errorNames = Object.keys(result.errors);
    errorNames.forEach(function (name) { setFieldError(name, result.errors[name]); });
    if (errorNames.length) { el.form.elements[errorNames[0]].focus(); return; }
    const v = result.values;

    const existing = editingId ? reports.find(function (r) { return r.id === editingId; }) : null;
    if (editingId && (!existing || !isOwner(existing))) { showFormError('Bạn không có quyền sửa tin này.'); return; }

    // Chống trùng lặp và spam
    const mine = reports.filter(function (r) { return isValidReport(r) && isOwner(r) && r.id !== editingId; });
    if (mine.some(function (r) { return r.type === v.type && r.date === v.date && normalize(r.itemName) === normalize(v.itemName); })) {
      showFormError('Bạn đã đăng tin giống hệt tin này. Hãy kiểm tra mục "Tin của tôi".');
      return;
    }
    if (!editingId) {
      const waiting = mine.filter(function (r) { return moderation.get('lost-found:' + r.id) !== 'approved' && r.status !== 'resolved'; });
      if (waiting.length >= MAX_PENDING_PER_USER) {
        showFormError('Bạn có ' + waiting.length + ' tin đang chờ duyệt. Vui lòng đợi quản trị viên duyệt trước khi đăng thêm.');
        return;
      }
      if (Date.now() - lastSubmitAt < MIN_SUBMIT_INTERVAL_MS) { showFormError('Bạn thao tác quá nhanh, vui lòng thử lại sau vài giây.'); return; }
    }

    isSubmitting = true;
    el.submit.classList.add('is-busy');
    const snapshot = reports.slice();
    try {
      if (existing) {
        const previous = Object.assign({}, existing);
        Object.assign(existing, v, { image: formImage || '', updatedAt: new Date().toISOString() });
        if (!saveReports()) { Object.assign(existing, previous); throw new Error('save'); }
        // Tin đã sửa phải được duyệt lại
        if (!clearModeration(existing.id)) { Object.assign(existing, previous); saveReports(); throw new Error('save'); }
        toast('Đã lưu thay đổi. Tin đang chờ duyệt lại.', 'success');
      } else {
        const postCode = await makePostCode();
        reports.unshift(Object.assign({
          id: makeId(),
          postCode: postCode,
          status: 'open',
          ownerId: session.id,
          ownerEmail: session.email,
          image: formImage || '',
          createdAt: new Date().toISOString()
        }, v));
        if (!saveReports()) { reports = snapshot; throw new Error('save'); }
        lastSubmitAt = Date.now();
        toast('Đã gửi tin. Tin sẽ hiển thị sau khi được duyệt.', 'success');
      }
      closeDialog(el.formDialog);
      resetFilters();
      if (session) setTab('mine');
    } catch (error) {
      if (error.message !== 'save') showFormError('Không thể đăng tin. ' + error.message);
    } finally {
      isSubmitting = false;
      el.submit.classList.remove('is-busy');
    }
  }

  /* ---------- 9. XÓA & ĐỔI TRẠNG THÁI ---------- */
  function ownedSelected() {
    session = readSession();
    const report = reports.find(function (item) { return item.id === selectedId; });
    if (!report || !isOwner(report)) {
      el.detailError.textContent = 'Bạn không có quyền thao tác với tin này.';
      el.detailError.hidden = false;
      return null;
    }
    return report;
  }

  async function deleteSelected() {
    const report = ownedSelected();
    if (!report) return;
    const ok = await confirmAction({
      title: 'Xóa tin này?', message: 'Tin "' + report.itemName + '" sẽ bị xóa vĩnh viễn và không thể khôi phục.', okText: 'Xóa tin'
    });
    if (!ok) return;
    const snapshot = reports.slice();
    reports = reports.filter(function (item) { return item.id !== report.id; });
    if (!saveReports()) { reports = snapshot; return; }
    clearModeration(report.id);
    closeDialog(el.detailDialog);
    update();
    toast('Đã xóa tin.', 'success');
  }

  function toggleSelected() {
    const report = ownedSelected();
    if (!report) return;
    const previous = report.status;
    report.status = previous === 'resolved' ? 'open' : 'resolved';
    report.updatedAt = new Date().toISOString();
    if (!saveReports()) { report.status = previous; return; }
    closeDialog(el.detailDialog);
    update();
    toast(report.status === 'resolved' ? 'Đã đánh dấu trao trả.' : 'Đã mở lại tin.', 'success');
  }

  /* ---------- 10. KHỞI TẠO & SỰ KIỆN ---------- */
  function init() {
    // Danh mục cho bộ lọc và biểu mẫu
    CATEGORIES.forEach(function (c) {
      [el.category, $('lf-f-category')].forEach(function (select) {
        const option = document.createElement('option');
        option.value = c[0];
        option.textContent = c[1];
        select.appendChild(option);
      });
    });
    $('lf-year').textContent = String(new Date().getFullYear());

    // Bộ lọc
    const onSearch = debounce(function () { state.q = clean(el.search.value); state.limit = PAGE_SIZE; update(); }, 160);
    el.search.addEventListener('input', onSearch);
    [['type', el.type], ['category', el.category], ['status', el.status], ['sort', el.sort]].forEach(function (pair) {
      pair[1].addEventListener('change', function () { state[pair[0]] = pair[1].value; state.limit = PAGE_SIZE; update(); });
    });
    $('lf-toolbar').addEventListener('submit', function (event) { event.preventDefault(); });
    el.reset.addEventListener('click', resetFilters);
    el.loadMore.addEventListener('click', function () { state.limit += PAGE_SIZE; update(); });
    el.tabs.addEventListener('click', function (event) {
      const button = event.target.closest('[data-tab]');
      if (button) setTab(button.dataset.tab);
    });

    // Mở / đóng hộp thoại
    $('lf-open-form').addEventListener('click', function () { openForm(null); });
    el.emptyCreate.addEventListener('click', function () { openForm(null); });
    document.querySelectorAll('[data-close-dialog]').forEach(function (button) {
      button.addEventListener('click', function () {
        const dialog = button.closest('dialog');
        if (dialog === el.formDialog) requestCloseForm(); else closeDialog(dialog);
      });
    });
    document.querySelectorAll('.lf-dialog').forEach(function (dialog) {
      dialog.addEventListener('click', function (event) {
        if (event.target !== dialog) return;
        if (dialog === el.formDialog) requestCloseForm(); else closeDialog(dialog);
      });
    });
    el.formDialog.addEventListener('cancel', function (event) { event.preventDefault(); requestCloseForm(); });
    el.detailDialog.addEventListener('close', function () { selectedId = null; });

    // Biểu mẫu
    el.form.addEventListener('submit', handleSubmit);
    el.form.addEventListener('input', function (event) {
      if (event.target.name === 'description') $('lf-c-description').textContent = event.target.value.length + '/600';
      if (event.target.getAttribute && event.target.getAttribute('aria-invalid')) setFieldError(event.target.name, '');
    });
    el.imageInput.addEventListener('change', async function () {
      setFieldError('image', '');
      const file = el.imageInput.files && el.imageInput.files[0];
      if (!file) return;
      try {
        setFormImage(await processImage(file));
      } catch (error) {
        setFieldError('image', error.message);
        el.imageInput.value = '';
      }
    });
    el.imageRemove.addEventListener('click', function () { setFormImage(null); el.imageInput.value = ''; });

    // Hành động của người đăng
    $('lf-edit').addEventListener('click', function () {
      const report = ownedSelected();
      if (report) openForm(report);
    });
    $('lf-delete').addEventListener('click', deleteSelected);
    $('lf-toggle-status').addEventListener('click', toggleSelected);
    $('lf-logout').addEventListener('click', logout);

    // Đồng bộ giữa các tab / khi quản trị viên duyệt tin
    window.addEventListener('storage', function (event) {
      if (event.key === null || event.key === KEYS.reports || event.key === KEYS.moderation || event.key === KEYS.session || event.key === KEYS.users) {
        loadAll();
        refreshSession();
      }
    });

    loadAll();
    refreshSession();
  }

  init();
})();
