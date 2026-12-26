export function mountGuide(uid, signal, { offline = false } = {}) {
  const guide = document.querySelector('#trip, #main');
  const days = [...guide.querySelectorAll('.days > .day[id]')];
  mountDirections(guide);
  mountOfflineCard(guide, signal);
  const refreshMaps = mountPinMaps(guide, signal, offline);
  mountNavigation(guide, days, refreshMaps, signal);
  const storageKey = uid ? 'italy-private/' + uid + '/' : 'italy-2027-guide/';
  const formatCAD = new Intl.NumberFormat('en-CA', { style: 'currency', currency: 'CAD', minimumFractionDigits: 0, maximumFractionDigits: 2 });
  let storageAvailable = true;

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

function mountOfflineCard(guide, signal) {
  const card = guide.querySelector('#offline-card');
  const save = card?.querySelector('[data-save-offline]');
  if (!save) return;
  save.hidden = false;
  save.addEventListener('click', () => {
    const paragraphs = [...card.querySelectorAll('[data-offline-content] p')];
    const text = ['Italy 2027 · Offline travel card', ...paragraphs.map((paragraph) => paragraph.textContent.trim())].join('\n\n');
    const url = URL.createObjectURL(new Blob([text + '\n'], { type: 'text/plain;charset=utf-8' }));
    const file = document.createElement('a');
    file.href = url;
    file.download = 'Italy-2027-offline-travel-card.txt';
    document.body.append(file);
    file.click();
    file.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 30000);
  }, { signal });
}

function mountDirections(guide) {
  const catalog = guide.querySelector('[data-route-catalog]');
  if (!catalog) return;
  const { places, legs } = JSON.parse(catalog.dataset.routeCatalog);
  const modes = { walking: 'Walk', driving: 'Drive', transit: 'Transit' };
  for (const panel of guide.querySelectorAll('[data-directions]')) {
    const heading = document.createElement('p');
    heading.className = 'route-links-label';
    heading.textContent = 'Google Maps directions';
    const links = document.createElement('ul');
    links.className = 'route-links';
    for (const id of panel.dataset.directions.split(',')) {
      const [mode, origin, destination] = legs[Number(id)];
      const [fromLabel, fromQuery] = places[origin];
      const [toLabel, toQuery] = places[destination];
      const url = new URL('https://www.google.com/maps/dir/');
      url.search = new URLSearchParams({ api: '1', origin: fromQuery, destination: toQuery, travelmode: mode });
      const item = document.createElement('li');
      const anchor = document.createElement('a');
      anchor.href = url.href;
      anchor.target = '_blank';
      anchor.rel = 'noopener noreferrer';
      anchor.textContent = fromLabel + ' → ' + toLabel;
      const tag = document.createElement('small');
      tag.textContent = modes[mode] + ' ↗';
      anchor.append(tag);
      item.append(anchor);
      links.append(item);
    }
    panel.replaceChildren(heading, links);
  }
}

function mountNavigation(guide, days, refreshMaps, signal) {
  const pages = [...guide.querySelectorAll('#overview, #days, #stays, #maps, #booking, #budget')];
  const itinerary = guide.querySelector('#days');
  const calendar = guide.querySelector('.date-bar');
  const results = guide.querySelector('#results');
  const search = guide.querySelector('#search');
  const segmentFilter = guide.querySelector('#segment-filter');
  const dateLinks = [...calendar.querySelectorAll('a')];
  const searchText = days.map((day) => day.textContent.toLocaleLowerCase());
  const dateControls = [...itinerary.children].filter((child) => !child.matches('.days'));
  const overviewBar = guide.querySelector('.overview-bar');
  const manage = document.querySelector('#manage');
  const nav = document.querySelector('#trip-nav') ?? document.querySelector('.top nav');
  const navLinks = [...nav.querySelectorAll('a')];
  let current;

  results.after(calendar);
  days.forEach((day, index) => {
    const title = day.querySelector('.day-title h3').textContent;
    const link = dateLinks[index];
    const label = document.createElement('span');
    label.className = 'date-plan';
    label.textContent = title;
    link.append(label);
    link.setAttribute('aria-label', link.getAttribute('aria-label') + ' · ' + title);

    const back = document.createElement('a');
    back.className = 'chip calendar-back';
    back.href = '#days';
    back.textContent = '← All dates';
    day.prepend(back);
  });

  function filterDates() {
    const terms = search.value.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
    const segment = segmentFilter.value;
    let count = 0;
    days.forEach((day, index) => {
      const match = (!segment || day.dataset.segments.split(' ').includes(segment))
        && terms.every((term) => searchText[index].includes(term));
      dateLinks[index].hidden = !match;
      if (match) count++;
    });
    results.textContent = count === 0 ? 'No matching days.' : terms.length || segment
      ? count + (count === 1 ? ' matching day' : ' matching days') : 'Choose a date.';
  }

  function showRoute({ focus = false } = {}) {
    const anchor = document.getElementById(location.hash.slice(1));
    const page = pages.find((section) => section.contains(anchor)) ?? itinerary;
    const day = days.find((entry) => entry.contains(anchor));
    for (const section of pages) section.hidden = section !== page;
    overviewBar.hidden = page.id !== 'overview';
    if (manage) manage.hidden = page.id !== 'overview';
    for (const control of dateControls) control.hidden = Boolean(day);
    for (const entry of days) entry.hidden = entry !== day;
    itinerary.querySelector('.days').hidden = !day;
    for (const link of navLinks) {
      if (link.hash === '#' + page.id) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    }

    current = day ?? page;
    const destination = page.contains(anchor) ? anchor : current;
    for (let node = destination; node !== page; node = node.parentElement) {
      if (node instanceof HTMLDetailsElement) node.open = true;
    }
    refreshMaps(current);
    if (focus) {
      const heading = current.querySelector('h1, h2, h3');
      heading.tabIndex = -1;
      heading.focus({ preventScroll: true });
    }
    if (focus || current !== destination) destination.scrollIntoView({ block: 'start', behavior: 'instant' });
  }

  search.addEventListener('input', filterDates);
  segmentFilter.addEventListener('change', filterDates);
  guide.querySelector('#clear').addEventListener('click', () => {
    search.value = '';
    segmentFilter.value = '';
    filterDates();
    search.focus();
  });
  window.addEventListener('hashchange', () => showRoute({ focus: true }), { signal });
  document.querySelector('.skip')?.addEventListener('click', (event) => {
    event.preventDefault();
    showRoute({ focus: true });
  }, { signal });
  guide.classList.add('trip-views');
  filterDates();
  showRoute();
}

function mountPinMaps(guide, signal, offline) {
  const maps = new Map();
  const leaflet = offline ? null : globalThis.L;
  const overview = guide.querySelector('#maps .route-pin-map');

  function draw(panel) {
    if (!panel.open || !panel.isConnected || panel.closest('[hidden]')) return;
    if (maps.has(panel)) {
      maps.get(panel).invalidateSize({ pan: false });
      return;
    }
    const canvas = panel.querySelector('.pin-map-canvas');
    if (!canvas) return;
    if (!leaflet) {
      canvas.hidden = true;
      panel.querySelector('.map-status').textContent = offline
        ? 'Live maps need a connection. Place names and route diagrams are available offline.'
        : 'The map could not load. Use the numbered Google Maps links below.';
      return;
    }
    const places = [...panel.querySelectorAll('.map-pin-link[data-lat][data-lon]')];
    if (!places.length) return;

    const map = leaflet.map(canvas, { scrollWheelZoom: false, maxZoom: 19 });
    maps.set(panel, map);
    leaflet.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      referrerPolicy: 'origin',
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>',
    }).addTo(map);
    const coordinates = [];
    for (const place of places) {
      const label = place.children[1].textContent;
      const coords = [Number(place.dataset.lat), Number(place.dataset.lon)];
      const anchor = document.createElement('a');
      anchor.href = place.href;
      anchor.target = '_blank';
      anchor.rel = 'noopener noreferrer';
      anchor.className = 'leaflet-google-pin';
      anchor.title = label + ' · Google Maps';
      anchor.setAttribute('aria-label', 'Open ' + label + ' in Google Maps');
      anchor.textContent = place.firstElementChild.textContent;
      leaflet.DomEvent.disableClickPropagation(anchor);
      const icon = leaflet.divIcon({ html: anchor, className: 'leaflet-pin-shell', iconSize: [30, 36], iconAnchor: [15, 36] });
      leaflet.marker(coords, { icon, keyboard: false }).addTo(map);
      coordinates.push(coords);
    }
    if (coordinates.length === 1) map.setView(coordinates[0], 15);
    else map.fitBounds(coordinates, { padding: [28, 30], maxZoom: 16 });
  }

  for (const panel of guide.querySelectorAll('.route-pin-map')) {
    panel.addEventListener('toggle', () => draw(panel), { signal });
    if (panel.open) draw(panel);
  }
  signal?.addEventListener('abort', () => {
    for (const map of maps.values()) map.remove();
  }, { once: true });
  return (view) => {
    if (view.id === 'maps' && location.hash === '#maps' && overview) overview.open = true;
    for (const panel of view.querySelectorAll('.route-pin-map[open]')) draw(panel);
  };
}
