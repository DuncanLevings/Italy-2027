export function mountGuide(uid, signal) {
  const guide = document.querySelector('#trip') ?? document;
  const search = guide.querySelector('#search');
  const segmentFilter = guide.querySelector('#segment-filter');
  const results = guide.querySelector('#results');
  const days = [...guide.querySelectorAll('.days > .day[id]')];
  const searchableDays = days.map((day) => day.textContent.toLocaleLowerCase());
  const calendarLinks = [...guide.querySelectorAll('.date-bar a')];
  const storageKey = uid ? 'italy-private/' + uid + '/' : 'italy-2027-guide/';
  const formatCAD = new Intl.NumberFormat('en-CA', { style: 'currency', currency: 'CAD', minimumFractionDigits: 0, maximumFractionDigits: 2 });
  let storageAvailable = true;
  let active = days.findIndex((day) => '#' + day.id === location.hash);
  if (active < 0) active = 0;

  function renderDays() {
    const terms = search.value.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
    const segment = segmentFilter.value;
    const matches = days.map((day, i) =>
      (!segment || day.dataset.segments.split(' ').includes(segment)) &&
      terms.every((term) => searchableDays[i].includes(term)));
    if (!matches[active]) active = matches.indexOf(true);
    days.forEach((day, i) => {
      day.hidden = i !== active;
      calendarLinks[i].hidden = !matches[i];
      if (i === active) calendarLinks[i].setAttribute('aria-current', 'date');
      else calendarLinks[i].removeAttribute('aria-current');
    });
    const count = matches.filter(Boolean).length;
    results.textContent = count
      ? (terms.length || segment ? count + (count === 1 ? ' matching day' : ' matching days') : 'Select a date to see that day’s plan.')
      : 'No matching days.';
  }

  function selectDate(hash) {
    const next = days.findIndex((day) => '#' + day.id === hash);
    if (next < 0) return;
    if (calendarLinks[next].hidden) {
      search.value = '';
      segmentFilter.value = '';
    }
    active = next;
    renderDays();
  }

  search.addEventListener('input', renderDays);
  segmentFilter.addEventListener('change', renderDays);
  guide.querySelector('#clear').addEventListener('click', () => {
    search.value = '';
    segmentFilter.value = '';
    renderDays();
    search.focus();
  });
  guide.addEventListener('click', (event) => {
    const anchor = event.target.closest('a[href^="#day-"]');
    if (anchor) selectDate(anchor.hash);
  }, { signal });
  window.addEventListener('hashchange', () => selectDate(location.hash), { signal });
  renderDays();

  for (const image of guide.querySelectorAll('img')) {
    const fail = () => image.classList.add('failed');
    image.addEventListener('error', fail, { once: true });
    if (image.complete && !image.naturalWidth) fail();
  }

  for (const day of days) {
    const steps = [...day.querySelectorAll('[data-step]')];
    const main = steps.filter((input) => !input.closest('details:not(.slot)'));
    const slots = [...day.querySelectorAll('.slot')];
    const activeSlots = slots.filter((slot) => !slot.parentElement.closest('details'));
    const status = day.querySelector('.day-progress');

    function updateProgress() {
      const count = main.filter((input) => input.checked).length;
      status.textContent = count + ' of ' + main.length + ' route steps checked';
      for (const slot of slots) {
        const items = [...slot.querySelectorAll('[data-step]')];
        const checked = items.filter((input) => input.checked).length;
        slot.querySelector('.slot-count').textContent = checked + '/' + items.length;
        slot.classList.toggle('slot-done', items.length > 0 && checked === items.length);
      }
    }

    for (const toggle of day.querySelectorAll('[data-slots]')) {
      toggle.addEventListener('click', () => {
        for (const slot of activeSlots) slot.open = toggle.dataset.slots === 'open';
      });
    }
    for (const step of steps) {
      const key = storageKey + 'day-step/' + step.dataset.step;
      try { step.checked = localStorage.getItem(key) === 'true'; } catch { storageAvailable = false; }
      step.addEventListener('change', () => {
        try { localStorage.setItem(key, step.checked); } catch { storageAvailable = false; }
        updateProgress();
      });
    }
    updateProgress();
  }

  const budget = guide.querySelector('#budget');
  const rooms = [...guide.querySelectorAll('[data-room]')];
  const chosenExtras = [...guide.querySelectorAll('[data-extra]')];
  for (const input of guide.querySelectorAll('[data-room], [data-extra], [data-task]')) {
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
    const missing = rooms.filter((room) => !(room.value && room.validity.valid)).length;
    const lodging = rooms.reduce((cents, room) => cents + (room.validity.valid ? Math.round(Number(room.value) * 100) : 0), 0) / 100;
    const extras = chosenExtras.reduce((total, option) => total + (option.checked ? Number(option.value) : 0), 0);
    const fixed = Number(budget.dataset.paid) + lodging + extras;
    guide.querySelector('#trip-total').textContent = 'CA' + formatCAD.format(fixed + Number(budget.dataset.low)) + '–' + formatCAD.format(fixed + Number(budget.dataset.high));
    const status = missing > 0
      ? missing + (missing === 1 ? ' booked lodging total is' : ' booked lodging totals are') + ' missing.'
      : 'Includes lodging and any selected extras.';
    guide.querySelector('#budget-status').textContent = storageAvailable ? status : status + ' This browser could not save changes.';
  }

  updateBudget();
}
