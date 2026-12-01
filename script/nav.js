(function () {
  'use strict';

  const SESSION_KEY = 'utc2_currentUser';
  const USERS_KEY = 'utc2_users';
  const SESSION_STORAGE_KEYS = [
    'utc2-authenticated',
    'utc2-user-name',
    'utc2-user-email',
    'utc2-user-role'
  ];

  const navigation = document.getElementById('primary-navigation');
  const menuToggle = document.querySelector('.menu-toggle');
  const navLinks = Array.from(document.querySelectorAll('.primary-navigation .nav-link'));
  const navAuth = document.getElementById('nav-auth');
  const accountWrap = document.getElementById('nav-account-wrap');
  const accountTrigger = document.getElementById('nav-account-trigger');
  const accountName = document.getElementById('nav-account-name');
  const accountMenu = document.getElementById('nav-account-menu');
  const adminLink = document.getElementById('nav-admin-link');
  const logoutBtn = document.getElementById('nav-logout');
  const deleteAccountBtn = document.getElementById('nav-delete-account');

  function readCurrentUser() {
    try {
      const raw = window.localStorage.getItem(SESSION_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object' || !parsed.email) return null;
      return parsed;
    } catch {
      return null;
    }
  }

  function clearSession() {
    try {
      window.localStorage.removeItem(SESSION_KEY);
      SESSION_STORAGE_KEYS.forEach(function (key) {
        window.sessionStorage.removeItem(key);
      });
    } catch {
      /* ignore storage errors */
    }
    window.dispatchEvent(new CustomEvent('utc2:auth-changed', { detail: { user: null } }));
    renderAuthState();
  }

  function setMenuOpen(isOpen) {
    if (!accountTrigger || !accountMenu) return;
    accountTrigger.setAttribute('aria-expanded', String(isOpen));
    accountMenu.hidden = !isOpen;
  }

  function closeMobileNav() {
    if (!menuToggle || !navigation) return;
    menuToggle.setAttribute('aria-expanded', 'false');
    const label = menuToggle.querySelector('.menu-toggle-label');
    if (label) label.textContent = 'Mở menu';
    navigation.classList.remove('is-open');
  }

  function renderAuthState() {
    const user = readCurrentUser();
    const isLoggedIn = Boolean(user);

    if (navAuth) navAuth.hidden = isLoggedIn;
    if (accountWrap) accountWrap.hidden = !isLoggedIn;
    if (accountName) {
      accountName.textContent = isLoggedIn
        ? (user.fullName || user.email || 'Tài khoản')
        : '';
    }
    if (adminLink) adminLink.hidden = !isLoggedIn || user.role !== 'admin';
    if (!isLoggedIn) setMenuOpen(false);
  }

  function syncActiveHomeLink() {
    if (!navLinks.length) return;
    const isHomePage = window.location.pathname.endsWith('/index.html')
      || window.location.pathname === '/'
      || window.location.pathname === '';
    if (!isHomePage) return;

    const targetHash = window.location.hash === '#gioi-thieu' ? '#gioi-thieu' : 'index.html';
    navLinks.forEach(function (link) {
      const href = link.getAttribute('href');
      const active = href === targetHash;
      link.classList.toggle('is-current', active);
      if (active) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    });
  }

  function ensureConfirmDialog() {
    let dialog = document.getElementById('nav-delete-dialog');
    if (dialog) return dialog;

    dialog = document.createElement('dialog');
    dialog.id = 'nav-delete-dialog';
    dialog.className = 'nav-confirm-dialog';
    dialog.setAttribute('aria-labelledby', 'nav-delete-title');

    const card = document.createElement('div');
    card.className = 'nav-confirm-card';

    const title = document.createElement('h2');
    title.id = 'nav-delete-title';
    title.textContent = 'Xóa tài khoản';

    const message = document.createElement('p');
    message.textContent = 'Bạn có chắc chắn muốn xóa tài khoản này? Hành động này không thể hoàn tác.';

    const errorBox = document.createElement('p');
    errorBox.id = 'nav-delete-error';
    errorBox.className = 'nav-confirm-error';
    errorBox.setAttribute('role', 'alert');
    errorBox.hidden = true;

    const actions = document.createElement('div');
    actions.className = 'nav-confirm-actions';

    const cancelBtn = document.createElement('button');
    cancelBtn.type = 'button';
    cancelBtn.className = 'nav-confirm-btn nav-confirm-cancel';
    cancelBtn.textContent = 'Hủy';

    const confirmBtn = document.createElement('button');
    confirmBtn.type = 'button';
    confirmBtn.id = 'nav-delete-confirm';
    confirmBtn.className = 'nav-confirm-btn nav-confirm-danger';
    confirmBtn.textContent = 'Xóa tài khoản';

    actions.append(cancelBtn, confirmBtn);
    card.append(title, message, errorBox, actions);
    dialog.appendChild(card);
    document.body.appendChild(dialog);

    cancelBtn.addEventListener('click', function () {
      dialog.close();
    });

    dialog.addEventListener('click', function (event) {
      if (event.target === dialog) dialog.close();
    });

    confirmBtn.addEventListener('click', async function () {
      const user = readCurrentUser();
      if (!user) {
        dialog.close();
        renderAuthState();
        return;
      }

      confirmBtn.disabled = true;
      errorBox.hidden = true;

      try {
        if (user.id && !String(user.id).startsWith('login:')) {
          const response = await fetch('/api/users/' + encodeURIComponent(user.id), {
            method: 'DELETE'
          });
          if (!response.ok && response.status !== 404) {
            const payload = await response.json().catch(function () { return {}; });
            throw new Error(payload.message || 'Không thể xóa tài khoản.');
          }
        }

        try {
          const savedUsers = window.localStorage.getItem(USERS_KEY);
          if (savedUsers) {
            const users = JSON.parse(savedUsers);
            if (Array.isArray(users)) {
              const filtered = users.filter(function (item) {
                if (!item || typeof item !== 'object') return false;
                if (user.id && item.id === user.id) return false;
                return String(item.email || '').toLowerCase() !== String(user.email || '').toLowerCase();
              });
              window.localStorage.setItem(USERS_KEY, JSON.stringify(filtered));
            }
          }
        } catch {
          /* ignore localStorage list cleanup failure */
        }

        clearSession();
        dialog.close();
        closeMobileNav();
      } catch (error) {
        errorBox.textContent = error.message || 'Không thể xóa tài khoản.';
        errorBox.hidden = false;
      } finally {
        confirmBtn.disabled = false;
      }
    });

    return dialog;
  }

  if (menuToggle && navigation) {
    menuToggle.addEventListener('click', function () {
      const isOpen = menuToggle.getAttribute('aria-expanded') === 'true';
      menuToggle.setAttribute('aria-expanded', String(!isOpen));
      const label = menuToggle.querySelector('.menu-toggle-label');
      if (label) label.textContent = isOpen ? 'Mở menu' : 'Đóng menu';
      navigation.classList.toggle('is-open', !isOpen);
    });

    navigation.addEventListener('click', function (event) {
      if (event.target.closest('a')) closeMobileNav();
    });
  }

  navLinks.forEach(function (link) {
    link.addEventListener('click', function () {
      const href = link.getAttribute('href');
      if (href === '#gioi-thieu' || href === 'index.html') {
        navLinks.forEach(function (item) {
          const isSelected = item === link;
          item.classList.toggle('is-current', isSelected);
          if (isSelected) item.setAttribute('aria-current', 'page');
          else item.removeAttribute('aria-current');
        });
      }
    });
  });

  if (accountTrigger && accountMenu) {
    accountTrigger.addEventListener('click', function (event) {
      event.stopPropagation();
      const isOpen = accountTrigger.getAttribute('aria-expanded') === 'true';
      setMenuOpen(!isOpen);
    });
  }

  if (logoutBtn) {
    logoutBtn.addEventListener('click', function () {
      setMenuOpen(false);
      closeMobileNav();
      clearSession();
    });
  }

  if (deleteAccountBtn) {
    deleteAccountBtn.addEventListener('click', function () {
      setMenuOpen(false);
      const dialog = ensureConfirmDialog();
      const errorBox = document.getElementById('nav-delete-error');
      if (errorBox) errorBox.hidden = true;
      if (typeof dialog.showModal === 'function') dialog.showModal();
    });
  }

  document.addEventListener('click', function (event) {
    if (accountWrap && !accountWrap.contains(event.target)) {
      setMenuOpen(false);
    }
  });

  document.addEventListener('keydown', function (event) {
    if (event.key === 'Escape') {
      setMenuOpen(false);
      closeMobileNav();
    }
  });

  window.addEventListener('hashchange', syncActiveHomeLink);
  window.addEventListener('storage', function (event) {
    if (event.key === null || event.key === SESSION_KEY) {
      renderAuthState();
    }
  });

  syncActiveHomeLink();
  renderAuthState();
})();
