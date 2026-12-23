'use strict';
const path = require('node:path');
const fs = require('node:fs');
const { app, BrowserWindow, Menu, Tray, ipcMain, globalShortcut, nativeImage, screen } = require('electron');
const core = require('./core');
const store = require('./store');
const { readConfig, createAuth } = require('./auth');

if (process.env.FOCUS_DATA_DIR) app.setPath('userData', process.env.FOCUS_DATA_DIR);
if (!app.requestSingleInstanceLock()) app.quit();

let auth = null;
let account = null; // { id, label } once the user is past the sign-in screen
let state = core.emptyState();
let mainWindow = null;
let floatWindow = null;
let tray = null;
let quitting = false;
let lastSave = 0;

const dataDir = () => app.getPath('userData');
const dataFile = () => path.join(dataDir(), `data-${account.id}.json`);
const prefsFile = () => path.join(dataDir(), 'window.json');

function snapshot() {
  return {
    account: account && { label: account.label },
    canSignIn: Boolean(auth),
    ...core.view(state),
  };
}

function broadcast() {
  const data = snapshot();
  for (const win of [mainWindow, floatWindow]) {
    if (win && !win.isDestroyed()) win.webContents.send('state', data);
  }
}

function persist() {
  if (!account) return;
  store.save(dataFile(), state);
  lastSave = Date.now();
}

const webPreferences = {
  preload: path.join(__dirname, 'preload.js'),
  contextIsolation: true,
  nodeIntegration: false,
  sandbox: true,
};

function lockDown(win) {
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (event) => event.preventDefault());
}

function showMain() {
  if (mainWindow) { mainWindow.show(); mainWindow.focus(); return; }
  mainWindow = new BrowserWindow({ width: 880, height: 680, minWidth: 560, minHeight: 480, title: 'Focus', webPreferences });
  lockDown(mainWindow);
  mainWindow.loadFile(path.join(__dirname, 'renderer', 'main.html'));
  mainWindow.on('closed', () => { mainWindow = null; });
}

function savedBounds() {
  const area = screen.getPrimaryDisplay().workArea;
  const fallback = { width: 320, height: 440, x: area.x + area.width - 340, y: area.y + 20 };
  try {
    const b = JSON.parse(fs.readFileSync(prefsFile(), 'utf8'));
    // Ignore a position on a screen that is no longer connected.
    const visible = screen.getAllDisplays().some(({ workArea: a }) =>
      b.x < a.x + a.width - 40 && b.x + b.width > a.x + 40 && b.y >= a.y && b.y < a.y + a.height - 40);
    return visible ? b : fallback;
  } catch { return fallback; }
}

function showFloat() {
  if (!account) return showMain();
  if (floatWindow) { floatWindow.showInactive(); return; }
  floatWindow = new BrowserWindow({
    ...savedBounds(),
    minWidth: 260, minHeight: 150,
    frame: false, show: false, skipTaskbar: true,
    maximizable: false, minimizable: false, fullscreenable: false,
    title: 'Focus timer',
    webPreferences,
  });
  floatWindow.setAlwaysOnTop(true, 'floating');
  if (process.platform === 'darwin') {
    floatWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true, skipTransformProcessType: true });
  }
  lockDown(floatWindow);
  floatWindow.loadFile(path.join(__dirname, 'renderer', 'float.html'));
  floatWindow.once('ready-to-show', () => floatWindow.showInactive());
  const remember = () => fs.writeFileSync(prefsFile(), JSON.stringify(floatWindow.getBounds()));
  floatWindow.on('moved', remember);
  floatWindow.on('resized', remember);
  floatWindow.on('close', (event) => {
    if (quitting) return;
    event.preventDefault();
    floatWindow.hide();
  });
  floatWindow.on('closed', () => { floatWindow = null; });
}

const toggleFloat = () => (floatWindow?.isVisible() ? floatWindow.hide() : showFloat());

function createTray() {
  // 16px ring drawn in code, so no image asset is needed.
  const size = 32;
  const pixels = Buffer.alloc(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const d = Math.hypot(x - 15.5, y - 15.5);
      if (d >= 9 && d <= 13) pixels[(y * size + x) * 4 + 3] = 255;
    }
  }
  const icon = nativeImage.createFromBitmap(pixels, { width: size, height: size, scaleFactor: 2 });
  icon.setTemplateImage(true);
  tray = new Tray(icon);
  tray.setToolTip('Focus');
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Show or Hide Timer', click: toggleFloat },
    { label: 'Open Focus', click: showMain },
    { type: 'separator' },
    { label: 'Quit', click: () => app.quit() },
  ]));
}

function enter(next) {
  account = next;
  state = store.load(dataFile());
  showFloat();
  broadcast();
}

function leave() {
  core.pause(state, Date.now());
  persist();
  account = null;
  state = core.emptyState();
  floatWindow?.hide();
  broadcast();
}

const actions = {
  add: (input, now) => core.addTask(state, input, now),
  select: ({ id }, now) => core.select(state, id, now),
  start: (_, now) => core.start(state, now),
  pause: (_, now) => core.pause(state, now),
  finishTask: ({ id }, now) => core.finishTask(state, id, now),
  finishSubtask: ({ taskId, id }, now) => core.finishSubtask(state, taskId, id, now),
};

function registerIpc() {
  ipcMain.handle('get', () => snapshot());
  ipcMain.handle('action', (_, name, payload) => {
    if (!account || !Object.hasOwn(actions, name)) return { error: 'Sign in first.' };
    try {
      actions[name](payload || {}, Date.now());
    } catch (error) {
      return { error: error.message };
    }
    persist();
    broadcast();
    return {};
  });
  ipcMain.handle('signIn', async () => {
    if (!auth) return { error: 'Sign in with Apple is not set up yet.' };
    try {
      const user = await auth.signIn();
      enter({ id: user.id, label: user.email || 'Signed in' });
      return {};
    } catch (error) {
      return { error: error.message };
    }
  });
  // Only offered while no Supabase project is configured.
  ipcMain.handle('useLocal', () => {
    if (!auth) enter({ id: 'local', label: 'This computer only' });
  });
  ipcMain.handle('signOut', async () => {
    leave();
    await auth?.signOut();
  });
  ipcMain.handle('showMain', showMain);
  ipcMain.handle('showFloat', showFloat);
  ipcMain.handle('hideFloat', () => floatWindow?.hide());
}

app.whenReady().then(async () => {
  auth = createAuth(readConfig([dataDir(), app.getAppPath()]), dataDir());
  registerIpc();
  createTray();
  showMain();
  globalShortcut.register('CommandOrControl+Shift+F', toggleFloat);
  const user = await auth?.user().catch(() => null);
  if (user) enter({ id: user.id, label: user.email || 'Signed in' });

  setInterval(() => {
    if (state.runningSince === null) return;
    core.tick(state, Date.now());
    if (Date.now() - lastSave > 10_000) persist();
    broadcast();
  }, 500);

  const { powerMonitor } = require('electron');
  // A sleeping computer is not focus time.
  powerMonitor.on('suspend', () => { core.pause(state, Date.now()); persist(); broadcast(); });
});

app.on('second-instance', showMain);
app.on('activate', showMain);
// Closing windows leaves the timer running; Quit is in the tray menu.
app.on('window-all-closed', () => {});
app.on('before-quit', () => {
  quitting = true;
  core.pause(state, Date.now());
  persist();
});
app.on('will-quit', () => globalShortcut.unregisterAll());
