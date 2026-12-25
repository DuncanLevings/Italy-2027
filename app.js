import { mountGuide } from './guide.js?v=2';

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
const maxBytes = 850000;

let auth;
let readFromServer;
let saveFromClient;
let access;
let record;
let sessionVersion = 0;
let mounted;

function clearGuide() {
  mounted?.abort();
  mounted = undefined;
  trip.replaceChildren();
  trip.hidden = true;
  tripNav.hidden = true;
  manage.hidden = true;
  manage.open = false;
  payload.value = '';
  uploadStatus.textContent = '';
  gate.hidden = false;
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

function render(value, user) {
  const content = readPayload(value);
  mounted?.abort();
  mounted = new AbortController();
  trip.replaceChildren(content);
  gate.hidden = true;
  trip.hidden = false;
  tripNav.hidden = false;
  mountGuide(user.uid, mounted.signal);
  const anchor = location.hash && document.getElementById(location.hash.slice(1));
  if (anchor) anchor.scrollIntoView();
}

async function openTrip(user) {
  const version = ++sessionVersion;
  clearGuide();
  signIn.hidden = Boolean(user);
  signOutButton.hidden = !user;
  retry.hidden = true;
  if (!user) {
    status.textContent = '';
    return;
  }

  status.textContent = 'Checking access…';
  try {
    await readFromServer(access);
    const snapshot = await readFromServer(record);
    if (version !== sessionVersion) return;
    manage.hidden = false;
    if (!snapshot.exists()) {
      status.textContent = 'The trip guide is ready for its first update. Open “Update the trip guide” below.';
      return;
    }
    render(snapshot.data(), user);
  } catch (error) {
    if (version !== sessionVersion) return;
    if (error.code === 'permission-denied') {
      status.textContent = 'This Google account has no trip access. Sign out and choose the approved account.';
    } else {
      status.textContent = 'The guide could not open. Check your connection and try again.';
      retry.hidden = false;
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
    render(data, user);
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
      clearGuide();
      try {
        await users.signOut(auth);
      } catch {
        status.textContent = 'Sign-out could not finish. Reload the page and try again.';
      }
    });
    retry.addEventListener('click', () => openTrip(auth.currentUser));
    users.onAuthStateChanged(auth, openTrip);
  } catch {
    status.textContent = 'Sign-in could not start. Reload the page when you have a connection.';
  }
}

initialize();
