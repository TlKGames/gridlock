// Run with Electron. Keep browser accelerators out of the game without consuming DOM key events.
function launch({ app, BrowserWindow, Menu }, address = 'http://localhost:5228') {
  const url = new URL(address);
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (url.username || url.password || !(url.protocol === 'https:' || (local && url.protocol === 'http:')))
    throw new Error('Use a local Gridlock server or an HTTPS game URL.');
  app.setName('Gridlock');
  app.setPath('userData', require('node:path').join(app.getPath('appData'), 'Gridlock'));
  app.on('window-all-closed', () => app.quit());
  return app.whenReady().then(() => {
    Menu.setApplicationMenu(null);
    const win = new BrowserWindow({
      width: 1280, height: 800, resizable: true, fullscreen: false,
      webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false },
    });
    const page = win.webContents;
    page.setIgnoreMenuShortcuts(true);
    page.setUserAgent(page.getUserAgent() + ' GridlockWindow/1');
    page.setWindowOpenHandler(() => ({ action: 'deny' }));
    const restrict = (event, target) => {
      if (new URL(target).origin !== url.origin) event.preventDefault();
    };
    page.on('will-navigate', restrict);
    page.on('will-redirect', restrict);
    const allowed = (origin, permission) => origin === url.origin && ['pointerLock', 'fullscreen'].includes(permission);
    page.session.setPermissionCheckHandler((_, permission, origin) => allowed(origin, permission));
    page.session.setPermissionRequestHandler((sender, permission, respond) =>
      respond(sender === page && allowed(new URL(sender.getURL()).origin, permission)));
    return win.loadURL(url.href).then(() => win);
  });
}

const electron = require('electron');
const script = process.argv.findIndex((arg, i) => i > 0 && !arg.startsWith('-'));
Promise.resolve().then(() => launch(electron, process.argv[script + 1])).catch(error => {
  console.error(error.message);
  electron.app.exit(1);
});
