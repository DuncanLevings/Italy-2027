export function mountGuide(uid, signal) {
  const search = document.querySelector('#search');
  const segmentFilter = document.querySelector('#segment-filter');
  const results = document.querySelector('#results');
  const days = Array.from(document.querySelectorAll('.days > .day[id]'));
  const searchableDays = days.map((day) => day.textContent.toLocaleLowerCase());
  const calendarLinks = Array.from(document.querySelectorAll('.date-bar a'));
  
  function filterDays() {
    const terms = search.value.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
    const segment = segmentFilter.value;
    let visible = 0;
    days.forEach((day, i) => {
      day.hidden = Boolean(segment && !day.dataset.segments.split(' ').includes(segment)) ||
        !terms.every((term) => searchableDays[i].includes(term));
      calendarLinks[i].hidden = day.hidden;
      if (!day.hidden) visible++;
    });
    results.textContent = visible ? visible + (visible === 1 ? ' day' : ' days') : 'No matching days.';
  }
  
  function markDate() {
    for (const anchor of calendarLinks) {
      if (anchor.hash === location.hash) anchor.setAttribute('aria-current', 'date');
      else anchor.removeAttribute('aria-current');
    }
  }
  
  search.addEventListener('input', filterDays);
  segmentFilter.addEventListener('change', filterDays);
  document.querySelector('#clear').addEventListener('click', () => {
    search.value = '';
    segmentFilter.value = '';
    filterDays();
    search.focus();
  });
  
  document.addEventListener('click', (event) => {
    const anchor = event.target.closest('a[href^="#day-"]');
    if (!anchor) return;
    const target = document.getElementById(anchor.hash.slice(1));
    if (target?.hidden) {
      search.value = '';
      segmentFilter.value = '';
      filterDays();
    }
  }, { signal });
  
  window.addEventListener('hashchange', markDate, { signal });
  filterDays();
  markDate();
  
  for (const image of document.querySelectorAll('#trip img')) {
    const fail = () => image.classList.add('failed');
    image.addEventListener('error', fail);
    if (image.complete && !image.naturalWidth) fail();
  }
  
  const budget = document.querySelector('#budget');
  const rooms = Array.from(document.querySelectorAll('[data-room]'));
  const chosenExtras = Array.from(document.querySelectorAll('[data-extra]'));
  const savedInputs = document.querySelectorAll('[data-room], [data-extra], [data-task]');
  const formatCAD = new Intl.NumberFormat('en-CA', { style: 'currency', currency: 'CAD', minimumFractionDigits: 0, maximumFractionDigits: 2 });
  const storageKey = 'italy-private/' + uid + '/';
  const progressKey = 'day-step/';
  let storageAvailable = true;
  
  for (const day of days) {
    const steps = [...day.querySelectorAll('[data-step]')];
    const main = steps.filter((input) => !input.closest('details'));
    const status = day.querySelector('.day-progress');
    const update = () => {
      const count = main.filter((input) => input.checked).length;
      status.textContent = count + ' of ' + main.length + ' route steps checked';
    };
    for (const step of steps) {
      const key = storageKey + progressKey + step.dataset.step;
      try { step.checked = localStorage.getItem(key) === 'true'; } catch { storageAvailable = false; }
      step.addEventListener('change', () => {
        try { localStorage.setItem(key, step.checked); } catch { storageAvailable = false; }
        update();
      });
    }
    update();
  }
  
  for (const input of savedInputs) {
    const key = input.hasAttribute('data-room') ? 'room/' + input.dataset.room
      : input.hasAttribute('data-extra') ? 'extra/' + input.dataset.extra : 'task/' + input.dataset.task;
    try {
      const previous = localStorage.getItem(storageKey + key);
      if (previous !== null) {
        if (input.type === 'checkbox') input.checked = previous === 'true';
        else input.value = previous;
      }
    } catch {
      storageAvailable = false;
    }
    input.addEventListener('input', () => {
      try {
        localStorage.setItem(storageKey + key, input.type === 'checkbox' ? input.checked : input.value);
      } catch {
        storageAvailable = false;
      }
      updateBudget();
    });
  }
  
  function updateBudget() {
    if (!budget) return;
    const missing = rooms.filter((room) => !(room.value && room.validity.valid)).length;
    const lodging = rooms.reduce((cents, room) => cents + (room.validity.valid ? Math.round(Number(room.value) * 100) : 0), 0) / 100;
    const extras = chosenExtras.reduce((total, option) => total + (option.checked ? Number(option.value) : 0), 0);
    const fixed = Number(budget.dataset.paid) + lodging + extras;
    const total = document.querySelector('#trip-total');
    total.textContent = 'CA' + formatCAD.format(fixed + Number(budget.dataset.low)) + '–' + formatCAD.format(fixed + Number(budget.dataset.high));
    const status = missing > 0
      ? missing + (missing === 1 ? ' booked lodging total is' : ' booked lodging totals are') + ' missing.'
      : 'Includes lodging and any selected extras.';
    document.querySelector('#budget-status').textContent = storageAvailable ? status : status + ' This browser could not save changes.';
  }
  updateBudget();
}
