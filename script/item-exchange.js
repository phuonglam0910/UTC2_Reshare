(function () {
  'use strict';

  const storageKey = 'utc2-reshare-item-exchange-v1';
  const moderationKey = 'utc2-admin-post-statuses-v1';
  const postCodeCounterKey = 'utc2-reshare-post-code-counter-v1';
  const lostFoundStorageKey = 'utc2-reshare-lost-found-v1';
  const sessionKey = 'utc2_currentUser';
  const usersKey = 'utc2_users';
  const maxImageBytes = 5 * 1024 * 1024;
  const maxImageDataUrlLength = 800000;
  const list = document.getElementById('ex-list');
  const emptyState = document.getElementById('ex-empty');
  const emptyTitle = document.getElementById('ex-empty-title');
  const emptyDescription = document.getElementById('ex-empty-description');
  const searchInput = document.getElementById('ex-search');
  const categoryFilter = document.getElementById('ex-category-filter');
  const statusFilter = document.getElementById('ex-status-filter');
  const resultCount = document.getElementById('ex-result-count');
  const storageError = document.getElementById('ex-storage-error');
  const formDialog = document.getElementById('ex-form-dialog');
  const loginDialog = document.getElementById('ex-login-dialog');
  const detailDialog = document.getElementById('ex-detail-dialog');
  const listingForm = document.getElementById('ex-listing-form');
  const formError = document.getElementById('ex-form-error');
  const imageInput = document.getElementById('ex-image-input');
  const imagePreview = document.getElementById('ex-image-preview');
  const imagePreviewWrap = document.getElementById('ex-image-preview-wrap');
  const viewMineButton = document.getElementById('ex-view-mine');
  let listings = [];
  let approvedIds = new Set();
  let hiddenIds = new Set();
  let session = null;
  let isSubmitting = false;
  let selectedListingId = null;
  let editingId = null;
  let formImage = null;
  let showingMine = false;
  let storageReady = true;

  const categoryNames = {
    sach: 'Sách & tài liệu',
    'hoc-tap': 'Dụng cụ học tập',
    'ca-nhan': 'Đồ dùng cá nhân',
    khac: 'Khác'
  };

  function normalize(value) {
    return value.toLocaleLowerCase('vi').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd');
  }

  function formatDate(value) {
    const date = new Date(value + 'T00:00:00');
    return Number.isNaN(date.getTime()) ? value : new Intl.DateTimeFormat('vi-VN').format(date);
  }

  function localDateValue() {
    const now = new Date();
    return now.getFullYear() + '-'
      + String(now.getMonth() + 1).padStart(2, '0') + '-'
      + String(now.getDate()).padStart(2, '0');
  }

  function statusLabel(listing) {
    if (listing.status === 'pending') return 'Chờ duyệt';
    if (listing.status === 'hidden') return 'Đang ẩn';
    return listing.status === 'completed' ? 'Đã trao đổi' : 'Đang trao đổi';
  }

  function readSession() {
    try {
      const raw = window.localStorage.getItem(sessionKey);
      if (!raw) return null;
      const user = JSON.parse(raw);
      if (!user || typeof user !== 'object' || typeof user.id !== 'string'
        || typeof user.email !== 'string' || typeof user.fullName !== 'string') return null;
      const users = JSON.parse(window.localStorage.getItem(usersKey) || '[]');
      if (Array.isArray(users)) {
        const account = users.find(function (item) { return item && item.id === user.id; });
        if (account && account.status === 'locked') return null;
      }
      return {
        id: user.id,
        email: user.email.toLowerCase(),
        fullName: user.fullName,
        role: user.role === 'admin' ? 'admin' : 'user'
      };
    } catch (error) {
      return null;
    }
  }

  function canPost() {
    return Boolean(session) && session.role !== 'admin';
  }

  function isOwner(listing) {
    return Boolean(session) && listing.ownerId === session.id;
  }

  function setImagePreview(dataUrl) {
    formImage = dataUrl || null;
    if (formImage) imagePreview.src = formImage;
    else imagePreview.removeAttribute('src');
    imagePreviewWrap.hidden = !formImage;
  }

  function addText(parent, tagName, className, value) {
    const element = document.createElement(tagName);
    if (className) element.className = className;
    element.textContent = value;
    parent.appendChild(element);
    return element;
  }

  function safeImage(value) {
    return typeof value === 'string'
      && value.length <= maxImageDataUrlLength
      && /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(value);
  }

  function loadImage(file) {
    return new Promise(function (resolve, reject) {
      const url = URL.createObjectURL(file);
      const image = new Image();
      image.onload = function () {
        URL.revokeObjectURL(url);
        resolve(image);
      };
      image.onerror = function () {
        URL.revokeObjectURL(url);
        reject(new Error('Không thể đọc ảnh đã chọn.'));
      };
      image.src = url;
    });
  }

  async function processImage(file) {
    if (file.size > maxImageBytes) throw new Error('Ảnh không được vượt quá 5 MB.');
    const bytes = new Uint8Array(await file.slice(0, 12).arrayBuffer());
    const isJpeg = bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
    const isPng = bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47;
    const isWebp = bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46
      && bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50;
    if (!isJpeg && !isPng && !isWebp) throw new Error('Chỉ chấp nhận ảnh JPG, PNG hoặc WebP hợp lệ.');

    const image = await loadImage(file);
    const scale = Math.min(1, 720 / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Trình duyệt không thể xử lý ảnh này.');
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    for (let quality = 0.82; quality >= 0.5; quality -= 0.08) {
      const dataUrl = canvas.toDataURL('image/jpeg', quality);
      if (safeImage(dataUrl)) return dataUrl;
    }
    throw new Error('Ảnh sau khi nén vẫn quá lớn. Hãy chọn ảnh khác.');
  }

  function createIcon() {
    const icon = document.createElement('span');
    icon.className = 'ex-card-icon';
    icon.setAttribute('aria-hidden', 'true');
    icon.innerHTML = '<svg viewBox="0 0 24 24"><path d="M7 7h11l-3-3m3 3-3 3M17 17H6l3 3m-3-3 3-3"/></svg>';
    return icon;
  }

  function createCard(listing) {
    const card = document.createElement('article');
    card.className = 'ex-card';
    if (safeImage(listing.image)) {
      const image = document.createElement('img');
      image.className = 'ex-card-image';
      image.src = listing.image;
      image.alt = 'Ảnh: ' + listing.itemName;
      card.appendChild(image);
    } else {
      card.appendChild(createIcon());
    }

    const content = document.createElement('div');
    content.className = 'ex-card-content';
    const meta = document.createElement('div');
    meta.className = 'ex-card-meta';
    addText(meta, 'span', 'ex-card-category', categoryNames[listing.category]);
    addText(meta, 'span', '', '·');
    addText(meta, 'span', '', formatDate(listing.date));
    content.appendChild(meta);
    addText(content, 'h3', '', listing.itemName);
    const wanted = document.createElement('p');
    wanted.className = 'ex-card-wanted';
    const label = document.createElement('strong');
    label.textContent = 'Muốn đổi lấy: ';
    wanted.append(label, document.createTextNode(listing.wantedItem));
    content.appendChild(wanted);
    addText(content, 'p', 'ex-card-location', listing.location);
    card.appendChild(content);

    const actions = document.createElement('div');
    actions.className = 'ex-card-actions';
    const statusClass = listing.status === 'completed' ? ' is-completed'
      : listing.status === 'pending' ? ' is-pending'
        : listing.status === 'hidden' ? ' is-hidden' : '';
    const status = addText(actions, 'span', 'ex-status' + statusClass, statusLabel(listing));
    status.setAttribute('aria-label', 'Trạng thái: ' + statusLabel(listing));
    const details = addText(actions, 'button', '', 'Xem chi tiết');
    details.type = 'button';
    details.addEventListener('click', function () { showDetails(listing.id); });
    card.appendChild(actions);
    return card;
  }

  function updateList() {
    const term = normalize(searchInput.value.trim());
    const selectedCategory = categoryFilter.value;
    const selectedStatus = statusFilter.value;
    viewMineButton.hidden = !canPost();
    if (!canPost()) showingMine = false;
    viewMineButton.textContent = showingMine ? 'Xem tin công khai' : 'Tin của tôi';
    const visible = showingMine
      ? listings.filter(isOwner).map(function (listing) {
        return Object.assign({}, listing, {
          status: hiddenIds.has('exchange:' + listing.id) ? 'hidden' : listing.status
        });
      })
      : listings.filter(function (listing) {
        return approvedIds.has('exchange:' + listing.id);
      }).map(function (listing) {
        return Object.assign({}, listing, { status: listing.status === 'pending' ? 'open' : listing.status });
      });
    const filtered = visible.filter(function (listing) {
      const searchable = normalize(listing.itemName + ' ' + listing.wantedItem);
      return (!term || searchable.includes(term))
        && (selectedCategory === 'all' || listing.category === selectedCategory)
        && (selectedStatus === 'all' || listing.status === selectedStatus);
    });

    list.replaceChildren();
    filtered.forEach(function (listing) { list.appendChild(createCard(listing)); });
    emptyState.hidden = filtered.length > 0;
    resultCount.textContent = 'Hiển thị ' + filtered.length + ' / ' + visible.length + ' tin';
    if (showingMine && visible.length === 0) {
      emptyTitle.textContent = 'Chưa có tin của bạn';
      emptyDescription.textContent = 'Những tin bạn đăng sẽ xuất hiện tại đây.';
    } else if (!showingMine && visible.length === 0 && listings.length > 0) {
      emptyTitle.textContent = 'Tin đang chờ kiểm duyệt';
      emptyDescription.textContent = 'Tin sẽ xuất hiện tại đây sau khi được quản trị viên duyệt.';
    } else if (!showingMine && visible.length === 0) {
      emptyTitle.textContent = 'Chưa có tin trao đổi';
      emptyDescription.textContent = 'Đăng tin đầu tiên để món đồ hữu ích có thêm hành trình mới.';
    } else {
      emptyTitle.textContent = 'Chưa có tin phù hợp';
      emptyDescription.textContent = 'Hãy thử từ khóa khác hoặc thay đổi bộ lọc.';
    }
    document.getElementById('ex-empty-create').hidden = !storageReady;
  }

  function showStorageError(message) {
    storageError.textContent = message;
    storageError.hidden = false;
  }

  function refreshApprovals() {
    try {
      const saved = window.localStorage.getItem(moderationKey);
      const parsed = saved === null ? [] : JSON.parse(saved);
      if (!Array.isArray(parsed) || parsed.some(function (item) {
        return !item || typeof item.id !== 'string'
          || (item.status !== 'approved' && item.status !== 'hidden');
      })) {
        throw new Error('Dữ liệu kiểm duyệt đã lưu không đúng định dạng.');
      }
      approvedIds = new Set(parsed.filter(function (item) {
        return item.status === 'approved';
      }).map(function (item) { return item.id; }));
      hiddenIds = new Set(parsed.filter(function (item) {
        return item.status === 'hidden';
      }).map(function (item) { return item.id; }));
      return true;
    } catch (error) {
      approvedIds = new Set();
      hiddenIds = new Set();
      storageReady = false;
      showStorageError('Không thể tải trạng thái kiểm duyệt. Tin chưa xác nhận sẽ không được hiển thị. ' + error.message);
      return false;
    }
  }

  function readListings() {
    try {
      const saved = window.localStorage.getItem(storageKey);
      if (saved === null) return [];
      const parsed = JSON.parse(saved);
      if (!Array.isArray(parsed) || parsed.some(function (listing) {
        return !listing || typeof listing.id !== 'string'
          || typeof listing.itemName !== 'string'
          || typeof listing.wantedItem !== 'string'
          || !Object.prototype.hasOwnProperty.call(categoryNames, listing.category)
          || (listing.status !== 'pending' && listing.status !== 'open' && listing.status !== 'completed')
          || typeof listing.date !== 'string';
      })) {
        throw new Error('Dữ liệu tin trao đổi đã lưu không đúng định dạng.');
      }
      return parsed;
    } catch (error) {
      storageReady = false;
      showStorageError('Không thể tải hoặc đọc tin trao đổi đã lưu trên trình duyệt. ' + error.message);
      return [];
    }
  }

  function saveListings() {
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(listings));
      storageError.hidden = true;
      storageReady = true;
      return true;
    } catch (error) {
      storageReady = false;
      showStorageError('Không thể lưu tin trao đổi trên trình duyệt. Hãy kiểm tra dung lượng lưu trữ hoặc quyền riêng tư của trình duyệt. ' + error.message);
      return false;
    }
  }

  function removeModerationEntry(id) {
    try {
      const previousRaw = window.localStorage.getItem(moderationKey);
      const current = previousRaw === null ? [] : JSON.parse(previousRaw);
      if (!Array.isArray(current)) throw new Error('Dữ liệu kiểm duyệt không đúng định dạng.');
      const key = 'exchange:' + id;
      const next = current.filter(function (entry) { return !entry || entry.id !== key; });
      if (next.length !== current.length) {
        window.localStorage.setItem(moderationKey, JSON.stringify(next));
        approvedIds.delete(key);
        hiddenIds.delete(key);
      }
      return { raw: previousRaw, changed: next.length !== current.length };
    } catch (error) {
      showStorageError('Không thể cập nhật trạng thái kiểm duyệt của tin. ' + error.message);
      return null;
    }
  }

  function restoreModeration(snapshot) {
    if (!snapshot || !snapshot.changed) return true;
    try {
      if (snapshot.raw === null) window.localStorage.removeItem(moderationKey);
      else window.localStorage.setItem(moderationKey, snapshot.raw);
      refreshApprovals();
      return true;
    } catch (error) {
      showStorageError('Không thể khôi phục trạng thái kiểm duyệt sau lỗi lưu. ' + error.message);
      return false;
    }
  }

  function addContactLink(parent, kind, value) {
    if (!value) return;
    const link = document.createElement('a');
    if (kind === 'phone') {
      link.href = 'tel:' + value.replace(/[^\d+]/g, '');
      link.textContent = 'Gọi ' + value;
    } else {
      link.href = 'mailto:' + encodeURIComponent(value);
      link.textContent = 'Gửi email';
    }
    parent.appendChild(link);
  }

  function showDetails(id) {
    const listing = listings.find(function (item) { return item.id === id; });
    if (!listing) return;
    selectedListingId = id;
    document.getElementById('ex-detail-error').hidden = true;
    document.getElementById('ex-detail-category').textContent = categoryNames[listing.category];
    document.getElementById('ex-detail-title').textContent = listing.itemName;
    const status = document.getElementById('ex-detail-status');
    status.textContent = statusLabel(listing);
    status.classList.toggle('is-completed', listing.status === 'completed');
    status.classList.toggle('is-pending', listing.status === 'pending');
    status.classList.toggle('is-hidden', listing.status === 'hidden');
    document.getElementById('ex-detail-condition').textContent = listing.condition;
    document.getElementById('ex-detail-wanted').textContent = listing.wantedItem;
    document.getElementById('ex-detail-description').textContent = listing.description || 'Không có mô tả thêm.';
    document.getElementById('ex-detail-location').textContent = listing.location;
    document.getElementById('ex-detail-contact').textContent = listing.contactName;
    const detailImage = document.getElementById('ex-detail-image');
    if (safeImage(listing.image)) {
      detailImage.src = listing.image;
      detailImage.alt = 'Ảnh: ' + listing.itemName;
      detailImage.hidden = false;
    } else {
      detailImage.removeAttribute('src');
      detailImage.hidden = true;
    }
    const contactActions = document.getElementById('ex-contact-actions');
    contactActions.replaceChildren();
    addContactLink(contactActions, 'phone', listing.phone);
    addContactLink(contactActions, 'email', listing.email);
    const ownerActions = document.getElementById('ex-owner-actions');
    ownerActions.hidden = !isOwner(listing);
    const toggleButton = document.getElementById('ex-toggle-status');
    toggleButton.textContent = listing.status === 'completed' ? 'Mở lại tin' : 'Đánh dấu đã trao đổi';
    toggleButton.disabled = !storageReady;
    document.getElementById('ex-edit-listing').disabled = !storageReady;
    document.getElementById('ex-delete-listing').disabled = !storageReady;
    detailDialog.showModal();
  }

  function makeId() {
    if (window.crypto && typeof window.crypto.randomUUID === 'function') return window.crypto.randomUUID();
    return Date.now().toString(36) + Math.random().toString(36).slice(2);
  }

  function makePostCode() {
    function allocate() {
      const usedCodes = new Set();
      [storageKey, lostFoundStorageKey].forEach(function (key) {
        const saved = window.localStorage.getItem(key);
        const records = saved === null ? [] : JSON.parse(saved);
        if (!Array.isArray(records) || records.some(function (record) {
          return !record || typeof record !== 'object';
        })) {
          throw new Error('Dữ liệu tin đăng đã lưu không đúng định dạng.');
        }
        records.forEach(function (record) {
          if (typeof record.postCode === 'string' && /^\d{6}$/.test(record.postCode)) {
            usedCodes.add(record.postCode);
          }
        });
      });

      const savedCounter = window.localStorage.getItem(postCodeCounterKey);
      let counter = savedCounter === null ? 0 : Number(savedCounter);
      if (!Number.isInteger(counter) || counter < 0 || counter > 999999) {
        throw new Error('Bộ đếm mã tin không hợp lệ.');
      }
      usedCodes.forEach(function (code) {
        counter = Math.max(counter, Number(code));
      });
      for (let next = counter + 1; next <= 999999; next += 1) {
        const code = String(next).padStart(6, '0');
        if (usedCodes.has(code)) continue;
        window.localStorage.setItem(postCodeCounterKey, String(next));
        return code;
      }
      throw new Error('Đã hết mã tin 6 chữ số.');
    }

    if (navigator.locks && typeof navigator.locks.request === 'function') {
      return navigator.locks.request(postCodeCounterKey, allocate);
    }
    return Promise.resolve().then(allocate);
  }

  function openForm(listing) {
    session = readSession();
    if (!canPost()) {
      const loginTitle = document.getElementById('ex-login-title');
      const loginMessage = document.getElementById('ex-login-message');
      if (!session) {
        loginTitle.textContent = 'Cần đăng nhập';
        loginMessage.textContent = 'Bạn cần đăng nhập tài khoản sinh viên để đăng tin.';
      } else {
        loginTitle.textContent = 'Cần tài khoản sinh viên để đăng tin';
        loginMessage.textContent = 'Tài khoản quản trị không thể đăng tin. Hãy đăng nhập bằng tài khoản sinh viên để tiếp tục.';
      }
      loginDialog.showModal();
      return;
    }
    if (!storageReady) {
      showStorageError('Chưa thể đăng tin vì bộ nhớ trình duyệt không khả dụng.');
      return;
    }
    if (listing && !isOwner(listing)) {
      showStorageError('Bạn chỉ có thể sửa tin do chính mình đăng.');
      return;
    }
    editingId = listing ? listing.id : null;
    formError.hidden = true;
    listingForm.reset();
    imageInput.value = '';
    setImagePreview(listing && safeImage(listing.image) ? listing.image : null);
    document.getElementById('ex-form-title').textContent = listing ? 'Sửa tin trao đổi đồ cũ' : 'Đăng tin trao đổi đồ cũ';
    listingForm.querySelector('[type="submit"]').textContent = listing ? 'Lưu thay đổi' : 'Đăng tin';
    if (listing) {
      ['itemName', 'wantedItem', 'category', 'condition', 'description', 'location', 'contactName', 'phone', 'email']
        .forEach(function (name) { listingForm.elements[name].value = listing[name] || ''; });
    }
    formDialog.showModal();
  }

  document.getElementById('ex-open-form').addEventListener('click', function () { openForm(); });
  document.getElementById('ex-empty-create').addEventListener('click', function () { openForm(); });
  viewMineButton.addEventListener('click', function () {
    session = readSession();
    if (!canPost()) {
      showingMine = false;
      updateList();
      return;
    }
    showingMine = !showingMine;
    updateList();
  });
  document.getElementById('ex-edit-listing').addEventListener('click', function () {
    const listing = listings.find(function (item) { return item.id === selectedListingId; });
    if (!listing || !isOwner(listing)) return;
    detailDialog.close();
    openForm(listing);
  });
  document.getElementById('ex-delete-listing').addEventListener('click', function () {
    const index = listings.findIndex(function (item) { return item.id === selectedListingId; });
    if (index < 0 || !isOwner(listings[index])) return;
    const listing = listings[index];
    if (!window.confirm('Bạn có chắc muốn xóa tin "' + listing.itemName + '"? Hành động này không thể hoàn tác.')) return;
    const moderationSnapshot = removeModerationEntry(listing.id);
    if (!moderationSnapshot) return;
    listings.splice(index, 1);
    if (!saveListings()) {
      listings.splice(index, 0, listing);
      restoreModeration(moderationSnapshot);
      return;
    }
    detailDialog.close();
    updateList();
  });
  document.querySelectorAll('[data-close-dialog]').forEach(function (button) {
    button.addEventListener('click', function () {
      [formDialog, detailDialog].forEach(function (dialog) {
        if (dialog.open) dialog.close();
      });
      if (loginDialog.open) loginDialog.close();
    });
  });
  [formDialog, detailDialog].forEach(function (dialog) {
    dialog.addEventListener('click', function (event) {
      if (event.target === dialog) dialog.close();
    });
    loginDialog.addEventListener('click', function (event) {
      if (event.target === loginDialog) loginDialog.close();
    });
  });
  searchInput.addEventListener('input', updateList);
  categoryFilter.addEventListener('change', updateList);
  statusFilter.addEventListener('change', updateList);
  imageInput.addEventListener('change', async function () {
    const file = imageInput.files && imageInput.files[0];
    if (!file) return;
    formError.hidden = true;
    try {
      setImagePreview(await processImage(file));
    } catch (error) {
      imageInput.value = '';
      formError.textContent = error.message || 'Không thể xử lý ảnh đã chọn.';
      formError.hidden = false;
    }
  });
  document.getElementById('ex-image-remove').addEventListener('click', function () {
    imageInput.value = '';
    setImagePreview(null);
  });

  listingForm.addEventListener('submit', async function (event) {
    event.preventDefault();
    if (isSubmitting) return;
    formError.hidden = true;
    session = readSession();
    if (!canPost()) {
      formError.textContent = 'Vui lòng đăng nhập bằng tài khoản sinh viên để đăng tin.';
      formError.hidden = false;
      return;
    }
    const formData = new FormData(listingForm);
    const phone = String(formData.get('phone') || '').trim();
    const email = String(formData.get('email') || '').trim();
    if (!phone && !email) {
      formError.textContent = 'Vui lòng cung cấp số điện thoại hoặc email để người quan tâm có thể liên hệ.';
      formError.hidden = false;
      return;
    }
    if (phone && !/^\+?[\d\s().-]{8,24}$/.test(phone)) {
      formError.textContent = 'Số điện thoại chưa đúng định dạng. Vui lòng kiểm tra lại.';
      formError.hidden = false;
      return;
    }

    const existingIndex = editingId
      ? listings.findIndex(function (item) { return item.id === editingId; })
      : -1;
    if (editingId && (existingIndex < 0 || !isOwner(listings[existingIndex]))) {
      formError.textContent = 'Bạn không có quyền sửa tin này.';
      formError.hidden = false;
      return;
    }

    isSubmitting = true;
    const previousListing = existingIndex >= 0 ? listings[existingIndex] : null;
    let postCode = previousListing && previousListing.postCode;
    if (!editingId) {
      try {
        postCode = await makePostCode();
      } catch (error) {
        isSubmitting = false;
        formError.textContent = 'Không thể cấp mã tin 6 chữ số. ' + error.message;
        formError.hidden = false;
        return;
      }
    }

    const listing = Object.assign({}, previousListing || {}, {
      id: previousListing ? previousListing.id : makeId(),
      postCode: postCode,
      itemName: String(formData.get('itemName')).trim(),
      wantedItem: String(formData.get('wantedItem')).trim(),
      category: String(formData.get('category')),
      condition: String(formData.get('condition')),
      description: String(formData.get('description') || '').trim(),
      image: formImage || '',
      location: String(formData.get('location')).trim(),
      contactName: String(formData.get('contactName')).trim(),
      phone: phone,
      email: email,
      date: previousListing ? previousListing.date : localDateValue(),
      updatedAt: previousListing ? localDateValue() : undefined,
      ownerId: session.id,
      status: 'pending'
    });
    let moderationSnapshot = null;
    if (previousListing) {
      moderationSnapshot = removeModerationEntry(previousListing.id);
      if (!moderationSnapshot) {
        isSubmitting = false;
        formError.textContent = 'Không thể cập nhật trạng thái kiểm duyệt. Vui lòng thử lại.';
        formError.hidden = false;
        return;
      }
      listings[existingIndex] = listing;
    } else {
      listings.unshift(listing);
    }
    if (!saveListings()) {
      if (previousListing) {
        listings[existingIndex] = previousListing;
        restoreModeration(moderationSnapshot);
      } else {
        listings.shift();
      }
      isSubmitting = false;
      return;
    }
    isSubmitting = false;
    formDialog.close();
    editingId = null;
    showingMine = true;
    searchInput.value = '';
    categoryFilter.value = 'all';
    statusFilter.value = 'all';
    updateList();
  });

  document.getElementById('ex-toggle-status').addEventListener('click', function () {
    const listing = listings.find(function (item) { return item.id === selectedListingId; });
    if (!listing || !isOwner(listing)) return;
    const previousStatus = listing.status;
    listing.status = previousStatus === 'completed' ? 'open' : 'completed';
    if (!saveListings()) {
      listing.status = previousStatus;
      return;
    }
    updateList();
    detailDialog.close();
  });

  window.addEventListener('storage', function (event) {
    if (event.key === moderationKey) {
      refreshApprovals();
      updateList();
    } else if (event.key === storageKey) {
      listings = readListings();
      updateList();
    } else if (event.key === sessionKey || event.key === usersKey) {
      session = readSession();
      updateList();
    }
  });

  window.addEventListener('utc2:auth-changed', function () {
    session = readSession();
    updateList();
  });
  formDialog.addEventListener('close', function () {
    editingId = null;
    imageInput.value = '';
    setImagePreview(null);
  });
  document.getElementById('ex-year').textContent = String(new Date().getFullYear());
  session = readSession();
  refreshApprovals();
  listings = readListings();
  updateList();
})();
