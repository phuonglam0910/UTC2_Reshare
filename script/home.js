(function () {
  'use strict';

  const tabs = Array.from(document.querySelectorAll('[data-listing-type]'));
  const filters = Array.from(document.querySelectorAll('[data-category]'));
  const cards = Array.from(document.querySelectorAll('.listing-card'));
  const emptyState = document.getElementById('empty-state');
  const listingGrid = document.getElementById('listing-grid');
  const lostButton = document.querySelector('[data-open-lost]');
  const currentYear = document.getElementById('current-year');

  let activeType = 'items';
  let activeCategory = 'all';

  function updateListings() {
    let visibleCount = 0;

    cards.forEach(function (card) {
      const matchesType = card.dataset.type === activeType;
      const matchesCategory = activeCategory === 'all' || card.dataset.category === activeCategory;
      const isVisible = matchesType && matchesCategory;

      card.classList.toggle('is-hidden', !isVisible);
      if (isVisible) visibleCount += 1;
    });

    emptyState.hidden = visibleCount > 0;
    listingGrid.setAttribute('aria-labelledby', activeType === 'lost' ? 'tab-lost' : 'tab-items');
  }

  tabs.forEach(function (tab) {
    tab.addEventListener('click', function () {
      activeType = tab.dataset.listingType;
      tabs.forEach(function (item) {
        const isSelected = item === tab;
        item.classList.toggle('is-active', isSelected);
        item.setAttribute('aria-selected', String(isSelected));
      });

      filters.forEach(function (filter) {
        filter.classList.toggle('is-active', filter.dataset.category === 'all');
        filter.setAttribute('aria-pressed', String(filter.dataset.category === 'all'));
      });
      activeCategory = 'all';
      updateListings();
    });
  });

  filters.forEach(function (filter) {
    filter.addEventListener('click', function () {
      activeCategory = filter.dataset.category;
      filters.forEach(function (item) {
        const isSelected = item === filter;
        item.classList.toggle('is-active', isSelected);
        item.setAttribute('aria-pressed', String(isSelected));
      });
      updateListings();
    });
  });

  lostButton.addEventListener('click', function () {
    const lostTab = document.getElementById('tab-lost');
    activeType = 'lost';
    activeCategory = 'all';
    filters.forEach(function (filter) {
      const isAll = filter.dataset.category === 'all';
      filter.classList.toggle('is-active', isAll);
      filter.setAttribute('aria-pressed', String(isAll));
    });
    tabs.forEach(function (tab) {
      const isSelected = tab === lostTab;
      tab.classList.toggle('is-active', isSelected);
      tab.setAttribute('aria-selected', String(isSelected));
    });
    updateListings();
    document.getElementById('do-dung').scrollIntoView({ behavior: 'smooth' });
  });

  currentYear.textContent = String(new Date().getFullYear());
  updateListings();
})();
