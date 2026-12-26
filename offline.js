const storageKey = 'italy-2027/offline-guide';

export function savedGuide() {
  try {
    const copy = JSON.parse(localStorage.getItem(storageKey));
    return copy?.format === 1 && typeof copy.html === 'string' && typeof copy.uid === 'string' &&
      Number.isFinite(copy.savedAt) ? copy : null;
  } catch {
    return null;
  }
}

export function removeSavedGuide() {
  try {
    localStorage.removeItem(storageKey);
    return true;
  } catch {
    return false;
  }
}

export function storeGuide(value, uid, content) {
  // The itinerary keeps its linked booking pages, with lookup codes redacted.
  for (const code of content.querySelectorAll('#booking .booking-record code')) {
    code.replaceWith('See your original confirmation.');
  }
  for (const image of content.querySelectorAll('img[src^="https:"]')) image.remove();
  const template = document.createElement('template');
  template.content.append(content);
  const copy = { format: value.format, html: template.innerHTML, uid, savedAt: Date.now() };
  localStorage.setItem(storageKey, JSON.stringify(copy));
  return copy;
}

export async function prepareOfflineReader() {
  if (!navigator.serviceWorker) throw new Error('Offline storage is unavailable.');
  const registration = await navigator.serviceWorker.register('./offline-sw.js', { updateViaCache: 'none' });
  const worker = registration.installing ?? registration.waiting ?? registration.active;
  if (!worker || worker.state === 'redundant') throw new Error('Offline reader setup failed.');
  if (worker.state === 'activated') return;
  await new Promise((resolve, reject) => {
    const finish = (error) => {
      clearTimeout(timeout);
      worker.removeEventListener('statechange', check);
      if (error) reject(error);
      else resolve();
    };
    const check = () => {
      if (worker.state === 'activated') finish();
      if (worker.state === 'redundant') finish(new Error('Offline reader setup failed.'));
    };
    const timeout = setTimeout(() => finish(new Error('Offline reader setup timed out.')), 20000);
    worker.addEventListener('statechange', check);
    check();
  });
}
