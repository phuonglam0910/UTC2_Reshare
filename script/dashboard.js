/* Trang quản trị Reshare UTC2 — đọc/ghi cùng LocalStorage với các trang khác */
(function () {
  'use strict';

  /* ---------- 1. CẤU HÌNH ---------- */
  const ADMIN_EMAIL = 'admin@st.utc2.edu.vn';
  const KEYS = {
    exchange: 'utc2-reshare-item-exchange-v1',
    lost: 'utc2-reshare-lost-found-v1',
    moderation: 'utc2-admin-post-statuses-v1', // [{id:'exchange:<id>' | 'lost-found:<id>', status:'approved'|'hidden'}]
    postCodes: 'utc2-admin-post-codes-v1',
    users: 'utc2_users',
    session: 'utc2_currentUser'
  };
  const EX_CATS = { 'sach': 'Sách & tài liệu', 'hoc-tap': 'Dụng cụ học tập', 'ca-nhan': 'Đồ dùng cá nhân', 'khac': 'Khác' };
  const LF_CATS = {
    documents: 'Giấy tờ & thẻ', electronics: 'Điện thoại & điện tử', bag: 'Ví, túi & balo',
    books: 'Sách vở & học liệu', keys: 'Chìa khóa', clothes: 'Quần áo & phụ kiện', other: 'Khác'
  };
  const KIND_LABEL = { exchange: 'Trao đổi', lost: 'Báo mất', found: 'Nhặt được' };
  const MOD_LABEL = { pending: 'Chờ duyệt', approved: 'Đã duyệt', hidden: 'Đã ẩn' };
  const ROLE_LABEL = { admin: 'Quản trị viên', user: 'Người dùng' };
  const TITLES = {
    overview: ['Thống kê hệ thống', 'Tổng quan hoạt động của cộng đồng Reshare UTC2.'],
    posts: ['Quản lý tin đăng', 'Duyệt, ẩn hoặc xóa tin trao đổi và tin thất lạc.'],
    users: ['Quản lý tài khoản', 'Xem danh sách, khóa hoặc mở khóa tài khoản.']
  };
  const SAFE_IMAGE = /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/;

  const $ = function (id) { return document.getElementById(id); };
  let data = { users: [], posts: [] };
  const filters = { post: { q: '', kind: 'all', mod: 'all' }, user: { q: '', role: 'all', status: 'all' } };

  /* ---------- 2. TIỆN ÍCH ---------- */
  function h(tag, attrs, children) {
    const node = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      const v = attrs[k];
      if (k === 'class') node.className = v;
      else if (k === 'text') node.textContent = v;
      else if (k.indexOf('on') === 0) node.addEventListener(k.slice(2), v);
      else node.setAttribute(k, v);
    });
    (children || []).forEach(function (c) { if (c) node.append(c); });
    return node;
  }
  function norm(s) {
    return String(s || '').toLocaleLowerCase('vi').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd');
  }
  function fmtDate(s) {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(s || ''));
    return m ? m[3] + '/' + m[2] + '/' + m[1] : '—';
  }
  function localDay(offset) {
    const d = new Date(); d.setDate(d.getDate() - offset);
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
  function toast(message, type) {
    const t = h('div', { class: 'ad-toast' + (type === 'error' ? ' is-error' : ''), text: message });
    $('ad-toasts').append(t);
    setTimeout(function () { t.remove(); }, 3200);
  }
  function showError(message) { $('ad-error').textContent = message; $('ad-error').hidden = !message; }

  /* ---------- 3. LƯU TRỮ ---------- */
  function readArr(key) {
    try {
      const parsed = JSON.parse(window.localStorage.getItem(key) || '[]');
      if (!Array.isArray(parsed)) throw new Error('Dữ liệu không phải danh sách.');
      return parsed.filter(function (r) { return r && typeof r === 'object'; });
    } catch (error) {
      showError('Không thể đọc dữ liệu "' + key + '": ' + error.message);
      return [];
    }
  }
  function writeArr(key, value) {
    try { window.localStorage.setItem(key, JSON.stringify(value)); return true; }
    catch (error) { toast('Không thể lưu dữ liệu vào trình duyệt.', 'error'); return false; }
  }
  function readPostCodes() {
    try {
      const parsed = JSON.parse(window.localStorage.getItem(KEYS.postCodes) || '[]');
      return Array.isArray(parsed) ? parsed.filter(function (r) {
        return r && typeof r.key === 'string' && /^\d{6}$/.test(String(r.code));
      }) : [];
    } catch (error) { return []; }
  }
  function ensurePostCodes(posts) {
    const mappings = readPostCodes();
    const byKey = new Map();
    const used = new Set();
    mappings.forEach(function (r) {
      if (!used.has(r.code)) { byKey.set(r.key, r.code); used.add(r.code); }
    });
    function hashKey(key) {
      let hash = 2166136261;
      for (let i = 0; i < key.length; i += 1) hash = Math.imul(hash ^ key.charCodeAt(i), 16777619);
      return String(100000 + (Math.abs(hash) % 900000)).padStart(6, '0');
    }
    posts.forEach(function (post) {
      let code = byKey.get(post.key);
      if (!code) {
        const start = hashKey(post.key);
        let number = Number(start);
        while (used.has(String(number).padStart(6, '0'))) number = number === 999999 ? 100000 : number + 1;
        code = String(number).padStart(6, '0');
        byKey.set(post.key, code);
        used.add(code);
      }
      post.code = code;
    });
    const keys = new Set(posts.map(function (post) { return post.key; }));
    const clean = Array.from(byKey.keys()).filter(function (key) { return keys.has(key); })
      .map(function (key) { return { key: key, code: byKey.get(key) }; });
    try { window.localStorage.setItem(KEYS.postCodes, JSON.stringify(clean)); } catch (error) {}
  }

  function load() {
    showError('');
    const mod = new Map();
    readArr(KEYS.moderation).forEach(function (m) {
      if (typeof m.id === 'string' && (m.status === 'approved' || m.status === 'hidden')) mod.set(m.id, m.status);
    });
    const posts = [];
    readArr(KEYS.exchange).forEach(function (r) {
      if (typeof r.id !== 'string' || typeof r.itemName !== 'string') return;
      const key = 'exchange:' + r.id;
      posts.push({
        key: key, id: r.id, source: 'exchange', kind: 'exchange', code: r.postCode || '',
        title: r.itemName, category: EX_CATS[r.category] || 'Khác', catKey: r.category,
        author: r.contactName || '—', phone: r.phone || '', email: r.email || '',
        location: r.location || '', date: r.date || '', sort: r.date || '', desc: r.description || '',
        progress: r.status === 'completed' ? 'Đã trao đổi' : 'Đang trao đổi',
        extra: [['Muốn nhận', r.wantedItem], ['Tình trạng đồ', r.condition]],
        image: '', mod: mod.get(key) || 'pending'
      });
    });
    readArr(KEYS.lost).forEach(function (r) {
      if (typeof r.id !== 'string' || typeof r.itemName !== 'string') return;
      const kind = r.type === 'found' ? 'found' : 'lost';
      const key = 'lost-found:' + r.id;
      posts.push({
        key: key, id: r.id, source: 'lost', kind: kind, code: r.postCode || '',
        title: r.itemName, category: LF_CATS[r.category] || 'Khác', catKey: r.category,
        author: r.contactName || '—', phone: r.phone || '', email: r.email || '',
        location: r.location || '', date: r.date || '', sort: r.createdAt || r.date || '', desc: r.description || '',
        progress: r.status === 'resolved' ? 'Đã trao trả' : (kind === 'lost' ? 'Đang tìm đồ' : 'Đang tìm chủ nhân'),
        extra: [], image: SAFE_IMAGE.test(r.image || '') ? r.image : '', mod: mod.get(key) || 'pending'
      });
    });
    posts.sort(function (a, b) { return String(b.sort).localeCompare(String(a.sort)); });
    ensurePostCodes(posts);

    const users = readArr(KEYS.users).filter(function (u) { return typeof u.id === 'string' && typeof u.email === 'string'; })
      .map(function (u) {
        return {
          id: u.id, fullName: u.fullName || '(chưa đặt tên)', email: u.email.toLowerCase(),
          studentId: u.studentId || '', role: u.role === 'admin' ? 'admin' : 'user',
          status: u.status === 'locked' ? 'locked' : 'active', createdAt: u.createdAt || ''
        };
      });
    data = { users: users, posts: posts };
  }

  function setModeration(key, status) {
    const list = readArr(KEYS.moderation).filter(function (m) { return m.id !== key; });
    if (status) list.push({ id: key, status: status });
    return writeArr(KEYS.moderation, list);
  }
  function deletePost(post) {
    const storeKey = post.source === 'exchange' ? KEYS.exchange : KEYS.lost;
    const rest = readArr(storeKey).filter(function (r) { return r.id !== post.id; });
    return writeArr(storeKey, rest) && setModeration(post.key, null);
  }
  function setUserStatus(user, status) {
    const list = readArr(KEYS.users);
    const record = list.find(function (u) { return u.id === user.id; });
    if (!record) return false;
    record.status = status;
    if (!writeArr(KEYS.users, list)) return false;
    // Đồng bộ với máy chủ nếu có (tài khoản đăng ký qua API); bỏ qua nếu lỗi.
    if (/^(user_|seed_)/.test(user.id)) {
      fetch('/api/users/' + encodeURIComponent(user.id) + '/status', {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status: status })
      }).catch(function () {});
    }
    return true;
  }

  /* ---------- 4. HỘP THOẠI ---------- */
  function confirmDialog(message, okLabel) {
    return new Promise(function (resolve) {
      const dlg = $('ad-confirm');
      $('ad-confirm-msg').textContent = message;
      $('ad-confirm-ok').textContent = okLabel || 'Đồng ý';
      function done(result) {
        $('ad-confirm-ok').onclick = null; $('ad-confirm-cancel').onclick = null; dlg.onclose = null;
        if (dlg.open) dlg.close();
        resolve(result);
      }
      $('ad-confirm-ok').onclick = function () { done(true); };
      $('ad-confirm-cancel').onclick = function () { done(false); };
      dlg.onclose = function () { done(false); };
      dlg.showModal();
    });
  }

  /* ---------- 5. HÀNH ĐỘNG DUYỆT TIN ---------- */
  function badge(kind, text) { return h('span', { class: 'ad-badge is-' + kind, text: text }); }

  function postActions(post, compact) {
    const out = [];
    if (post.mod !== 'approved') {
      out.push(h('button', { class: 'ad-mini is-ok', type: 'button', text: post.mod === 'hidden' ? 'Duyệt lại' : 'Duyệt', onclick: function () { runPost(post, 'approve'); } }));
    }
    if (post.mod !== 'hidden' && !compact) {
      out.push(h('button', { class: 'ad-mini is-warn', type: 'button', text: 'Ẩn', onclick: function () { runPost(post, 'hide'); } }));
    }
    if (!compact) {
      out.push(h('button', { class: 'ad-mini is-bad', type: 'button', text: 'Xóa', onclick: function () { runPost(post, 'delete'); } }));
    }
    return out;
  }

  function postActionMenu(post) {
    const dropdown = h('div', { class: 'ad-action-dropdown', hidden: '' });
    const menuItems = [];
    menuItems.push(h('button', {
      class: 'ad-mini is-ok',
      type: 'button',
      text: post.mod === 'hidden' ? 'Duyệt lại' : 'Duyệt',
      onclick: function () { dropdown.hidden = true; runPost(post, 'approve'); }
    }));
    menuItems.push(h('button', { class: 'ad-mini is-warn', type: 'button', text: 'Ẩn', onclick: function () { dropdown.hidden = true; runPost(post, 'hide'); } }));
    menuItems.push(h('button', { class: 'ad-mini is-bad', type: 'button', text: 'Xóa', onclick: function () { dropdown.hidden = true; runPost(post, 'delete'); } }));
    dropdown.replaceChildren.apply(dropdown, menuItems);
    document.body.append(dropdown);

    const more = h('button', { class: 'ad-action-more', type: 'button', text: '...', 'aria-label': 'Mở thao tác tin đăng', 'aria-expanded': 'false' });
    more.addEventListener('click', function (event) {
      event.stopPropagation();
      const open = more.getAttribute('aria-expanded') === 'true';
      document.querySelectorAll('.ad-action-more[aria-expanded="true"]').forEach(function (button) {
        button.setAttribute('aria-expanded', 'false');
      });
      document.querySelectorAll('.ad-action-dropdown:not([hidden])').forEach(function (menu) { menu.hidden = true; });
      more.setAttribute('aria-expanded', open ? 'false' : 'true');
      if (!open) {
        const rect = more.getBoundingClientRect();
        const menuWidth = 118;
        const menuHeight = 144;
        const left = Math.max(8, Math.min(window.innerWidth - menuWidth - 8, rect.right - menuWidth));
        const top = rect.bottom + 6 + menuHeight <= window.innerHeight
          ? rect.bottom + 6
          : Math.max(8, rect.top - menuHeight - 6);
        dropdown.style.left = left + 'px';
        dropdown.style.top = top + 'px';
        dropdown.hidden = false;
      }
    });
    return h('div', { class: 'ad-action-menu' }, [more, dropdown]);
  }

  async function runPost(post, action) {
    let ok = false;
    if (action === 'approve') { ok = setModeration(post.key, 'approved'); if (ok) toast('Đã duyệt tin “' + post.title + '”.'); }
    else if (action === 'hide') { ok = setModeration(post.key, 'hidden'); if (ok) toast('Đã ẩn tin “' + post.title + '”.'); }
    else if (action === 'delete') {
      const yes = await confirmDialog('Xóa vĩnh viễn tin “' + post.title + '”? Hành động này không thể hoàn tác.', 'Xóa tin');
      if (!yes) return;
      ok = deletePost(post);
      if (ok) toast('Đã xóa tin.');
    }
    if (ok) { if ($('ad-detail').open) $('ad-detail').close(); refresh(); }
  }

  function showPost(post) {
    $('ad-detail-kind').textContent = KIND_LABEL[post.kind] + (post.code ? ' · ' + post.code : '');
    $('ad-detail-title').textContent = post.title;
    const img = $('ad-detail-img');
    if (post.image) { img.src = post.image; img.alt = 'Ảnh: ' + post.title; img.hidden = false; }
    else { img.removeAttribute('src'); img.hidden = true; }
    $('ad-detail-badges').replaceChildren(badge(post.kind, KIND_LABEL[post.kind]), badge(post.mod, MOD_LABEL[post.mod]), badge('user', post.progress));
    const rows = [['Danh mục', post.category]].concat(post.extra, [
      ['Mô tả', post.desc || 'Không có mô tả.'], ['Địa điểm', post.location || '—'], ['Ngày', fmtDate(post.date)],
      ['Người liên hệ', post.author], ['Điện thoại', post.phone || '—'], ['Email', post.email || '—']
    ]);
    $('ad-detail-list').replaceChildren.apply($('ad-detail-list'), rows.filter(function (r) { return r[1]; }).map(function (r) {
      return h('div', {}, [h('dt', { text: r[0] }), h('dd', { text: r[1] })]);
    }));
    const actions = postActions(post, false);
    actions.push(h('button', { class: 'ad-btn ad-btn-outline', type: 'button', text: 'Đóng', onclick: function () { $('ad-detail').close(); } }));
    $('ad-detail-actions').replaceChildren.apply($('ad-detail-actions'), actions);
    $('ad-detail').showModal();
  }

  /* ---------- 6. RENDER ---------- */
  function bars(container, rows) {
    const max = Math.max.apply(null, [1].concat(rows.map(function (r) { return r.value; })));
    container.replaceChildren.apply(container, rows.map(function (r) {
      const fill = h('div', { class: 'ad-bar-fill' + (r.tone ? ' is-' + r.tone : '') });
      fill.style.width = Math.round(r.value / max * 100) + '%';
      return h('div', { class: 'ad-bar' }, [h('span', { text: r.label }), h('div', { class: 'ad-bar-track' }, [fill]), h('b', { text: String(r.value) })]);
    }));
  }
  function count(list, fn) { return list.filter(fn).length; }

  function renderStats() {
    const p = data.posts;
    const pending = count(p, function (x) { return x.mod === 'pending'; });
    const lost = count(p, function (x) { return x.kind === 'lost'; });
    const found = count(p, function (x) { return x.kind === 'found'; });
    const exchange = count(p, function (x) { return x.kind === 'exchange'; });
    const locked = count(data.users, function (u) { return u.status === 'locked'; });
    const cards = [
      ['Tổng số tin', p.length, 'Tất cả loại tin', 'is-blue', function () { goPostFilter('all', 'all'); }],
      ['Chờ duyệt', pending, 'Cần xử lý', 'is-gold', function () { goPostFilter('all', 'pending'); }],
      ['Tin trao đổi đồ cũ', exchange, count(p, function (x) { return x.kind === 'exchange' && x.mod === 'approved'; }) + ' đã duyệt', '', function () { goPostFilter('exchange', 'all'); }],
      ['Tin báo mất', lost, count(p, function (x) { return x.kind === 'lost' && x.mod === 'approved'; }) + ' đã duyệt', '', function () { goPostFilter('lost', 'all'); }],
      ['Tin nhặt được', found, count(p, function (x) { return x.kind === 'found' && x.mod === 'approved'; }) + ' đã duyệt', '', function () { goPostFilter('found', 'all'); }],
      ['Tài khoản', data.users.length, locked + ' bị khóa', '', function () { window.location.hash = 'users'; }]
    ];
    $('ad-stat-grid').replaceChildren.apply($('ad-stat-grid'), cards.map(function (c) {
      return h('button', { class: 'ad-stat ' + c[3], type: 'button', 'aria-label': c[0], onclick: c[4] }, [h('span', { text: c[0] }), h('strong', { text: String(c[1]) }), h('small', { text: c[2] })]);
    }));

    bars($('chart-kind'), [
      { label: 'Trao đổi đồ cũ', value: exchange }, { label: 'Báo mất', value: lost, tone: 'bad' }, { label: 'Nhặt được', value: found, tone: 'ok' }
    ]);
    bars($('chart-mod'), [
      { label: 'Đã duyệt', value: count(p, function (x) { return x.mod === 'approved'; }), tone: 'ok' },
      { label: 'Chờ duyệt', value: pending, tone: 'gold' },
      { label: 'Đã ẩn', value: count(p, function (x) { return x.mod === 'hidden'; }), tone: 'gray' }
    ]);
    bars($('chart-ex-cat'), Object.keys(EX_CATS).map(function (k) {
      return { label: EX_CATS[k], value: count(p, function (x) { return x.kind === 'exchange' && x.catKey === k; }) };
    }));
    bars($('chart-lf-cat'), Object.keys(LF_CATS).map(function (k) {
      return { label: LF_CATS[k], value: count(p, function (x) { return x.source === 'lost' && x.catKey === k; }), tone: 'gold' };
    }));
    const days = [];
    for (let i = 6; i >= 0; i -= 1) {
      const d = localDay(i);
      days.push({ label: fmtDate(d).slice(0, 5), value: count(p, function (x) { return String(x.date).slice(0, 10) === d; }) });
    }
    bars($('chart-days'), days);

    const waiting = p.filter(function (x) { return x.mod === 'pending'; });
    $('ad-queue').replaceChildren.apply($('ad-queue'), waiting.slice(0, 5).map(function (post) {
      return h('li', {}, [
        h('div', { class: 'ad-queue-info' }, [h('strong', { text: post.title }), h('span', { text: KIND_LABEL[post.kind] + ' · ' + post.author + ' · ' + fmtDate(post.date) })]),
        h('div', { class: 'ad-actions' }, [h('button', { class: 'ad-mini', type: 'button', text: 'Xem', onclick: function () { showPost(post); } })].concat(postActions(post, true)))
      ]);
    }));
    $('ad-queue-empty').hidden = waiting.length > 0;
    const nav = $('ad-nav-pending');
    nav.textContent = pending > 99 ? '99+' : String(pending);
    nav.hidden = pending === 0;
  }

  function renderPosts() {
    document.querySelectorAll('.ad-action-dropdown').forEach(function (menu) { menu.remove(); });
    document.querySelectorAll('.ad-action-more').forEach(function (button) { button.setAttribute('aria-expanded', 'false'); });
    const f = filters.post, term = norm(f.q.trim());
    const list = data.posts.filter(function (x) {
      return (f.kind === 'all' || x.kind === f.kind) && (f.mod === 'all' || x.mod === f.mod)
        && (!term || norm([x.title, x.code, x.author, x.location, x.category].join(' ')).includes(term));
    });
    $('post-body').replaceChildren.apply($('post-body'), list.map(function (post) {
      const actions = [
        h('button', { class: 'ad-mini', type: 'button', text: 'Xem', onclick: function () { showPost(post); } }),
        postActionMenu(post)
      ];
      return h('tr', {}, [
        h('td', { class: 'ad-code', 'data-label': 'Mã', text: post.code || '—' }),
        h('td', { 'data-label': 'Tin đăng' }, [h('div', { class: 'ad-cell-title' }, [h('strong', { text: post.title }), h('small', { text: post.category + ' · ' + post.progress })])]),
        h('td', { 'data-label': 'Loại' }, [badge(post.kind, KIND_LABEL[post.kind])]),
        h('td', { 'data-label': 'Người đăng', text: post.author }),
        h('td', { 'data-label': 'Ngày', text: fmtDate(post.date) }),
        h('td', { 'data-label': 'Kiểm duyệt' }, [badge(post.mod, MOD_LABEL[post.mod])]),
        h('td', { 'data-label': 'Thao tác' }, [h('div', { class: 'ad-actions' }, actions)])
      ]);
    }));
    $('post-count').textContent = 'Hiển thị ' + list.length + ' / ' + data.posts.length + ' tin';
    $('post-empty').hidden = list.length > 0;
  }

  function renderUsers() {
    const f = filters.user, term = norm(f.q.trim());
    const list = data.users.filter(function (u) {
      return (f.role === 'all' || u.role === f.role) && (f.status === 'all' || u.status === f.status)
        && (!term || norm([u.fullName, u.email, u.studentId].join(' ')).includes(term));
    }).sort(function (a, b) {
      if (a.role === b.role) return 0;
      return a.role === 'admin' ? -1 : 1;
    });
    $('user-body').replaceChildren.apply($('user-body'), list.map(function (user) {
      const isAdmin = user.role === 'admin';
      const btn = isAdmin ? h('span', { class: 'ad-muted', text: '—' }) : h('button', {
        class: 'ad-mini ' + (user.status === 'locked' ? 'is-ok' : 'is-bad'), type: 'button',
        text: user.status === 'locked' ? 'Mở khóa' : 'Khóa',
        onclick: async function () {
          if (user.status === 'active' && !(await confirmDialog('Khóa tài khoản ' + user.email + '? Người này sẽ không thể đăng nhập hoặc đăng tin.', 'Khóa tài khoản'))) return;
          const next = user.status === 'locked' ? 'active' : 'locked';
          if (setUserStatus(user, next)) { toast(next === 'locked' ? 'Đã khóa tài khoản.' : 'Đã mở khóa tài khoản.'); refresh(); }
        }
      });
      return h('tr', {}, [
        h('td', { 'data-label': 'Họ và tên' }, [h('strong', { text: user.fullName })]),
        h('td', { 'data-label': 'Email', text: user.email }),
        h('td', { 'data-label': 'Mã SV', text: user.studentId || '—' }),
        h('td', { 'data-label': 'Vai trò' }, [badge(user.role, ROLE_LABEL[user.role])]),
        h('td', { 'data-label': 'Ngày tạo', text: fmtDate(user.createdAt) }),
        h('td', { 'data-label': 'Trạng thái' }, [badge(user.status, user.status === 'locked' ? 'Đã khóa' : 'Hoạt động')]),
        h('td', { 'data-label': 'Thao tác' }, [h('div', { class: 'ad-actions' }, [btn])])
      ]);
    }));
    $('user-count').textContent = 'Hiển thị ' + list.length + ' / ' + data.users.length + ' tài khoản';
    $('user-empty').hidden = list.length > 0;
  }

  function refresh() { load(); renderStats(); renderPosts(); renderUsers(); }

  /* ---------- 7. ĐIỀU HƯỚNG ---------- */
  function goPostFilter(kind, mod) {
    filters.post.kind = kind;
    filters.post.mod = mod;
    $('post-kind').value = kind;
    $('post-mod').value = mod;
    renderPosts();
    window.location.hash = 'posts';
  }

  function showView() {
    const name = TITLES[location.hash.slice(1)] ? location.hash.slice(1) : 'overview';
    ['overview', 'posts', 'users'].forEach(function (v) { $('view-' + v).hidden = v !== name; });
    document.querySelectorAll('#ad-nav a').forEach(function (a) {
      const on = a.dataset.view === name;
      a.classList.toggle('is-active', on);
      if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
    $('ad-title').textContent = TITLES[name][0];
    $('ad-subtitle').textContent = TITLES[name][1];
    document.title = TITLES[name][0] + ' | Reshare UTC2';
  }

  /* ---------- 8. DỮ LIỆU MẪU ---------- */
  function seed() {
    const day = localDay;
    const ex = [
      ['demo-ex1', 'Giáo trình Giải tích 1', 'Sách Vật lý đại cương', 'sach', 'Còn rất tốt', day(0), 'Nguyễn Văn An'],
      ['demo-ex2', 'Máy tính Casio fx-580', 'Bộ thước vẽ kỹ thuật', 'hoc-tap', 'Đang sử dụng tốt', day(1), 'Trần Văn Bình'],
      ['demo-ex3', 'Áo khoác đồng phục size M', 'Balo laptop', 'ca-nhan', 'Có dấu hiệu sử dụng', day(3), 'Lê Thị Cúc']
    ].map(function (r) {
      return { id: r[0], itemName: r[1], wantedItem: r[2], category: r[3], condition: r[4], description: 'Tin mẫu phục vụ demo trang quản trị.',
        location: 'Khuôn viên UTC2', contactName: r[6], phone: '0901234567', email: '', date: r[5], status: 'open' };
    });
    const lf = [
      ['demo-lf1', 'lost', 'Thẻ sinh viên', 'documents', 'Thư viện UTC2', day(0), 'Phạm Minh Đức'],
      ['demo-lf2', 'found', 'Bình nước màu xanh', 'other', 'Giảng đường A3', day(1), 'Hoàng Thu Hà'],
      ['demo-lf3', 'lost', 'Tai nghe Bluetooth', 'electronics', 'Căng tin', day(2), 'Vũ Quang Huy'],
      ['demo-lf4', 'found', 'Chìa khóa xe máy', 'keys', 'Bãi xe', day(5), 'Đặng Mai Lan']
    ].map(function (r) {
      return { id: r[0], type: r[1], itemName: r[2], category: r[3], description: 'Tin mẫu phục vụ demo trang quản trị.', location: r[4],
        date: r[5], contactName: r[6], phone: '0987654321', email: '', image: '', status: 'open', ownerId: 'demo-user', createdAt: r[5] + 'T08:00:00.000Z' };
    });
    const users = [
      { id: 'demo-u1', fullName: 'Lê Thị Cúc', email: 'lethicuc.demo@gmail.com', role: 'user', studentId: '6251071101', status: 'active', createdAt: day(6) + 'T09:00:00.000Z' },
      { id: 'demo-u2', fullName: 'Phạm Minh Đức', email: 'phamminhduc.demo@gmail.com', role: 'user', studentId: '6251071133', status: 'active', createdAt: day(4) + 'T09:00:00.000Z' }
    ];
    function merge(key, items) {
      const cur = readArr(key), have = new Set(cur.map(function (r) { return r.id; }));
      return writeArr(key, items.filter(function (i) { return !have.has(i.id); }).concat(cur));
    }
    if (merge(KEYS.exchange, ex) && merge(KEYS.lost, lf) && merge(KEYS.users, users)) {
      setModeration('exchange:demo-ex1', 'approved'); setModeration('lost-found:demo-lf1', 'approved'); setModeration('lost-found:demo-lf3', 'hidden');
      toast('Đã nạp dữ liệu mẫu.'); refresh();
    }
  }
  function unseed() {
    [KEYS.exchange, KEYS.lost, KEYS.users].forEach(function (k) {
      writeArr(k, readArr(k).filter(function (r) { return String(r.id).indexOf('demo-') !== 0; }));
    });
    writeArr(KEYS.moderation, readArr(KEYS.moderation).filter(function (m) { return !/^(exchange|lost-found):demo-/.test(m.id); }));
    toast('Đã xóa dữ liệu mẫu.'); refresh();
  }

  /* ---------- 9. KHỞI TẠO ---------- */
  function readSession() {
    try {
      const u = JSON.parse(window.localStorage.getItem(KEYS.session) || 'null');
      return u && u.role === 'admin' && String(u.email).toLowerCase() === ADMIN_EMAIL ? u : null;
    } catch (error) { return null; }
  }
  function logout() {
    window.localStorage.removeItem(KEYS.session);
    ['utc2-authenticated', 'utc2-user-name', 'utc2-user-email', 'utc2-user-role'].forEach(function (k) { window.sessionStorage.removeItem(k); });
    window.location.href = 'login.html';
  }

  /* Gộp tài khoản đăng ký qua máy chủ (nếu có) vào danh sách quản trị. */
  function syncServerUsers() {
    fetch('/api/users', { cache: 'no-store' }).then(function (res) { return res.ok ? res.json() : null; }).then(function (body) {
      if (!body || !Array.isArray(body.users)) return;
      const list = readArr(KEYS.users), emails = new Set(list.map(function (u) { return String(u.email).toLowerCase(); }));
      let changed = false;
      body.users.forEach(function (u) {
        if (u && typeof u.email === 'string' && !emails.has(u.email.toLowerCase())) {
          list.push({ id: u.id, fullName: u.fullName, email: u.email, role: u.role === 'admin' ? 'admin' : 'user', studentId: u.studentId || '', status: u.status, createdAt: u.createdAt });
          changed = true;
        }
      });
      if (changed && writeArr(KEYS.users, list)) refresh();
    }).catch(function () {});
  }

  function init() {
    const session = readSession();
    $('ad-gate').hidden = Boolean(session);
    $('ad-app').hidden = !session;
    if (!session) return;
    $('ad-admin-name').textContent = session.fullName || 'Quản trị viên';
    $('ad-year').textContent = String(new Date().getFullYear());

    const app = $('ad-app');
    const resizer = $('ad-sidebar-resizer');
    const menuToggle = $('ad-menu-toggle');
    const sidebar = document.querySelector('.ad-sidebar');

    function closeMobileMenu() {
      sidebar.classList.remove('is-open');
      menuToggle.setAttribute('aria-expanded', 'false');
      menuToggle.setAttribute('aria-label', 'Mở menu quản trị');
    }
    menuToggle.addEventListener('click', function () {
      const open = sidebar.classList.toggle('is-open');
      menuToggle.setAttribute('aria-expanded', String(open));
      menuToggle.setAttribute('aria-label', open ? 'Đóng menu quản trị' : 'Mở menu quản trị');
    });
    document.querySelectorAll('#ad-nav a').forEach(function (link) {
      link.addEventListener('click', closeMobileMenu);
    });
    window.addEventListener('resize', function () {
      if (window.innerWidth > 991) closeMobileMenu();
    });

    let savedWidth = 250;
    try {
      const stored = Number(window.localStorage.getItem('utc2-dashboard-sidebar-width'));
      if (stored >= 180 && stored <= 420) savedWidth = stored;
    } catch (error) {}
    app.style.setProperty('--sidebar-width', savedWidth + 'px');

    function setSidebarWidth(width) {
      const next = Math.max(180, Math.min(420, Math.round(width)));
      app.style.setProperty('--sidebar-width', next + 'px');
    }
    resizer.addEventListener('pointerdown', function (event) {
      if (window.innerWidth <= 991) return;
      event.preventDefault();
      resizer.classList.add('is-resizing');
      resizer.setPointerCapture(event.pointerId);
    });
    resizer.addEventListener('pointermove', function (event) {
      if (!resizer.classList.contains('is-resizing')) return;
      setSidebarWidth(event.clientX);
    });
    function finishResize(event) {
      if (!resizer.classList.contains('is-resizing')) return;
      resizer.classList.remove('is-resizing');
      if (event && resizer.hasPointerCapture && resizer.hasPointerCapture(event.pointerId)) resizer.releasePointerCapture(event.pointerId);
      const width = getComputedStyle(app).getPropertyValue('--sidebar-width').trim();
      try { window.localStorage.setItem('utc2-dashboard-sidebar-width', parseInt(width, 10)); } catch (error) {}
    }
    resizer.addEventListener('pointerup', finishResize);
    resizer.addEventListener('pointercancel', finishResize);
    resizer.addEventListener('keydown', function (event) {
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
      event.preventDefault();
      const current = parseInt(getComputedStyle(app).getPropertyValue('--sidebar-width'), 10) || 250;
      setSidebarWidth(current + (event.key === 'ArrowRight' ? 12 : -12));
      try { window.localStorage.setItem('utc2-dashboard-sidebar-width', parseInt(getComputedStyle(app).getPropertyValue('--sidebar-width'), 10)); } catch (error) {}
    });
    document.addEventListener('click', function () {
      document.querySelectorAll('.ad-action-more[aria-expanded="true"]').forEach(function (button) {
        button.setAttribute('aria-expanded', 'false');
      });
      document.querySelectorAll('.ad-action-dropdown:not([hidden])').forEach(function (menu) { menu.hidden = true; });
    });

    document.querySelectorAll('[data-close]').forEach(function (b) { b.addEventListener('click', function () { b.closest('dialog').close(); }); });
    $('ad-logout').addEventListener('click', logout);
    $('ad-see-pending').addEventListener('click', function () {
      filters.post.mod = 'pending'; $('post-mod').value = 'pending'; renderPosts();
    });
    [['post-q', 'post', 'q'], ['post-kind', 'post', 'kind'], ['post-mod', 'post', 'mod'], ['user-q', 'user', 'q'], ['user-role', 'user', 'role'], ['user-status', 'user', 'status']].forEach(function (c) {
      $(c[0]).addEventListener('input', function (e) { filters[c[1]][c[2]] = e.target.value; (c[1] === 'post' ? renderPosts : renderUsers)(); });
    });
    ['ad-post-filters', 'ad-user-filters'].forEach(function (id) { $(id).addEventListener('submit', function (e) { e.preventDefault(); }); });

    window.addEventListener('hashchange', showView);
    // Đồng bộ khi trang khác (tab khác) thay đổi dữ liệu hoặc đăng xuất
    window.addEventListener('storage', function (e) {
      if (e.key === KEYS.session && !readSession()) { init(); return; }
      if (!e.key || Object.keys(KEYS).some(function (k) { return KEYS[k] === e.key; })) refresh();
    });
    showView();
    refresh();
    syncServerUsers();
  }

  $('ad-year') && ($('ad-year').textContent = String(new Date().getFullYear()));
  init();
})();
