import { mountGuide } from './guide.js?v=7';
import { prepareOfflineReader, removeSavedGuide, savedGuide, storeGuide } from './offline.js?v=1';

const signIn = document.querySelector('#sign-in');
const signOutButton = document.querySelector('#sign-out');
const retry = document.querySelector('#retry');
const status = document.querySelector('#account-status');
const gate = document.querySelector('#gate');
const trip = document.querySelector('#trip');
const tripNav = document.querySelector('#trip-nav');
const manage = document.querySelector('#manage');
const payload = document.querySelector('#payload');
const upload = document.querySelector('#upload');
const uploadStatus = document.querySelector('#upload-status');
const offlineControls = document.querySelector('#offline-controls');
const offlineStatus = document.querySelector('#offline-status');
const saveOffline = document.querySelector('#save-full-guide');
const removeOffline = document.querySelector('#remove-full-guide');
const openSaved = document.querySelector('#open-saved');
const savedBanner = document.querySelector('#saved-banner');
const savedDate = document.querySelector('#saved-date');
const maxBytes = 920000;

let auth;
let readFromServer;
let saveFromClient;
let access;
let record;
let sessionVersion = 0;
let mounted;
let liveGuide;

function clearGuide() {
  mounted?.abort();
  mounted = undefined;
  liveGuide = undefined;
  trip.replaceChildren();
  trip.hidden = true;
  tripNav.hidden = true;
  manage.hidden = true;
  manage.open = false;
  payload.value = '';
  uploadStatus.textContent = '';
  gate.hidden = false;
  savedBanner.hidden = true;
  openSaved.hidden = true;
}

function readPayload(value) {
  if (value?.format !== 1 || typeof value.html !== 'string'
    || new TextEncoder().encode(value.html).length > maxBytes) {
    throw new Error('Choose a valid Italy trip export.');
  }

  const template = document.createElement('template');
  template.innerHTML = value.html;
  const content = template.content;
  if (!content.querySelector('#days .day') || !content.querySelector('#budget')
    || content.querySelector('script, iframe, frame, object, embed, base, meta, link, style, form, template, foreignObject, use, animate, set')) {
    throw new Error('The trip export is missing sections or contains unsupported HTML.');
  }
  for (const element of content.querySelectorAll('*')) {
    for (const { name, value: attribute } of element.attributes) {
      if (/^on/i.test(name) || /^(srcdoc|srcset|ping|download)$/i.test(name)) {
        throw new Error('The trip export contains an unsupported attribute.');
      }
      if (/(?:^|:)href$/i.test(name) && !/^(?:#|https:\/\/|mailto:|tel:)/i.test(attribute)) {
        throw new Error('The trip export contains an unsupported link.');
      }
      if (/^src$/i.test(name) && !/^https:\/\/|^data:image\/(?:png|jpeg|webp);base64,/i.test(attribute)) {
        throw new Error('The trip export contains an unsupported image.');
      }
    }
  }
  return content;
}

function render(value, uid, { offline = false } = {}) {
  const content = readPayload(value);
  mounted?.abort();
  mounted = new AbortController();
  trip.replaceChildren(content);
  trip.classList.toggle('saved-trip', offline);
  gate.hidden = true;
  trip.hidden = false;
  tripNav.hidden = false;
  const offlineCard = trip.querySelector('#offline-card');
  if (offlineCard?.querySelector('h3')) {
    offlineCard.querySelector('h3').after(offlineControls);
    const copy = savedGuide();
    offlineControls.hidden = false;
    saveOffline.hidden = offline;
    removeOffline.hidden = copy?.uid !== uid;
    offlineStatus.textContent = copy?.uid === uid
      ? 'Saved on this device. Open the guide here again to use it offline.' : '';
  }
  mountGuide(uid, mounted.signal, { offline });
}

function openOfflineGuide() {
  const copy = savedGuide();
  if (!copy || (auth?.currentUser && auth.currentUser.uid !== copy.uid)) return false;
  try {
    clearGuide();
    render(copy, copy.uid, { offline: true });
    signOutButton.hidden = true;
    savedDate.textContent = 'Offline guide · saved ' + new Date(copy.savedAt).toLocaleString([], {
      dateStyle: 'medium', timeStyle: 'short',
    });
    savedBanner.hidden = false;
    return true;
  } catch {
    removeSavedGuide();
    clearGuide();
    return false;
  }
}

function renderLiveGuide(value, user) {
  const copy = savedGuide();
  if (copy?.uid === user.uid) {
    try {
      storeGuide(value, user.uid, readPayload(value));
    } catch {
      // A successful online read still opens when the device cannot refresh storage.
    }
  }
  render(value, user.uid);
  liveGuide = { value, uid: user.uid };
}

saveOffline.addEventListener('click', async () => {
  const guide = liveGuide;
  if (!guide) return;
  saveOffline.disabled = true;
  offlineStatus.textContent = 'Saving the full guide…';
  try {
    await prepareOfflineReader();
    if (liveGuide !== guide) return;
    storeGuide(guide.value, guide.uid, readPayload(guide.value));
    removeOffline.hidden = false;
    offlineStatus.textContent = 'Saved. Try opening the guide again in airplane mode on this phone.';
  } catch {
    if (liveGuide === guide) offlineStatus.textContent = 'Could not save the guide. Check your connection and browser storage, then try again.';
  } finally {
    saveOffline.disabled = false;
  }
});

removeOffline.addEventListener('click', () => {
  if (!removeSavedGuide()) {
    offlineStatus.textContent = 'Could not remove the saved guide. Clear this site’s data in browser settings.';
    return;
  }
  if (!savedBanner.hidden) {
    clearGuide();
    status.textContent = 'Saved guide removed. Reconnect and reload to open the live guide.';
    return;
  }
  removeOffline.hidden = true;
  offlineStatus.textContent = 'Saved guide removed from this device.';
});

openSaved.addEventListener('click', () => {
  if (!openOfflineGuide()) status.textContent = 'No saved guide is available on this device.';
});
document.querySelector('#reload-live').addEventListener('click', () => window.location.reload());

async function openTrip(user) {
  const version = ++sessionVersion;
  clearGuide();
  signIn.hidden = Boolean(user);
  signOutButton.hidden = !user;
  retry.hidden = true;
  if (!user) {
    removeSavedGuide();
    status.textContent = '';
    return;
  }
  if (savedGuide()?.uid !== user.uid) removeSavedGuide();

  status.textContent = 'Checking access…';
  try {
    await readFromServer(access);
    const snapshot = await readFromServer(record);
    if (version !== sessionVersion) return;
    manage.hidden = false;
    if (!snapshot.exists()) {
      removeSavedGuide();
      status.textContent = 'The trip guide is ready for its first update. Open “Update the trip guide” below.';
      return;
    }
    renderLiveGuide(snapshot.data(), user);
  } catch (error) {
    if (version !== sessionVersion) return;
    if (error.code === 'permission-denied' || error.code === 'unauthenticated') {
      removeSavedGuide();
      status.textContent = 'This Google account has no trip access. Sign out and choose the approved account.';
    } else {
      status.textContent = 'The guide could not open. Check your connection and try again.';
      retry.hidden = false;
      if (['unavailable', 'deadline-exceeded'].includes(error.code)) {
        openSaved.hidden = savedGuide()?.uid !== user.uid;
        if (!navigator.onLine && !openSaved.hidden) openOfflineGuide();
      }
    }
  }
}

upload.addEventListener('click', async () => {
  const user = auth?.currentUser;
  const file = payload.files[0];
  const version = sessionVersion;
  if (!user || manage.hidden) return;
  if (!file || file.size > maxBytes * 1.4) {
    uploadStatus.textContent = 'Choose the private Italy trip JSON export.';
    return;
  }

  upload.disabled = true;
  uploadStatus.textContent = 'Saving the guide…';
  try {
    const data = JSON.parse(await file.text());
    readPayload(data);
    if (version !== sessionVersion) return;
    await saveFromClient(record, { format: data.format, html: data.html });
    if (version !== sessionVersion) return;
    renderLiveGuide(data, user);
    payload.value = '';
    uploadStatus.textContent = 'Guide updated.';
  } catch {
    if (version !== sessionVersion) return;
    uploadStatus.textContent = 'The guide could not be updated. Check the export and connection, then try again.';
  } finally {
    upload.disabled = false;
  }
});

async function initialize() {
  try {
    const reply = await fetch('./firebase-config.json', { cache: 'no-store' });
    if (!reply.ok) throw new Error('Missing configuration.');
    const { firebase: config } = await reply.json();
    if (!config) {
      status.textContent = 'Google sign-in is being set up.';
      return;
    }

    const [core, users, database] = await Promise.all([
      import('https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js'),
      import('https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js'),
      import('https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js'),
    ]);
    const app = core.initializeApp(config);
    auth = users.initializeAuth(app, {
      persistence: users.browserLocalPersistence,
      popupRedirectResolver: users.browserPopupRedirectResolver,
    });
    const db = database.initializeFirestore(app, { localCache: database.memoryLocalCache() });
    access = database.doc(db, 'accessCheck', 'italy-2027');
    record = database.doc(db, 'privateTrips', 'italy-2027');
    readFromServer = database.getDocFromServer;
    saveFromClient = database.setDoc;

    const provider = new users.GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    signIn.disabled = false;
    signIn.addEventListener('click', async () => {
      signIn.disabled = true;
      status.textContent = 'Opening Google sign-in…';
      try {
        await users.signInWithPopup(auth, provider);
      } catch (error) {
        status.textContent = error.code === 'auth/popup-blocked'
          ? 'Allow pop-ups for this site, then try again.'
          : 'Google sign-in could not finish. Try again in your browser.';
      } finally {
        signIn.disabled = false;
      }
    });
    signOutButton.addEventListener('click', async () => {
      ++sessionVersion;
      removeSavedGuide();
      clearGuide();
      try {
        await users.signOut(auth);
      } catch {
        status.textContent = 'Sign-out could not finish. Reload the page and try again.';
      }
    });
    retry.addEventListener('click', () => openTrip(auth.currentUser));
    users.onAuthStateChanged(auth, openTrip);
  } catch (error) {
    status.textContent = 'Sign-in could not start. Reload the page when you have a connection.';
    if (error instanceof TypeError || !navigator.onLine) openSaved.hidden = !savedGuide();
  }
}

if (navigator.onLine) {
  initialize();
} else if (!openOfflineGuide()) {
  status.textContent = 'No offline copy is saved here. Reconnect and reload to sign in and save the full guide.';
}
