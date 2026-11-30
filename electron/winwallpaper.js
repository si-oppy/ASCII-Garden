/* Windows: re-parent a window into the desktop's WorkerW so it sits behind the desktop icons
   (the technique used by Lively / Wallpaper Engine). Uses the optional `koffi` FFI package;
   if it is missing or anything fails, the caller falls back to a plain bottom window. */
let api = null;

function load() {
  if (api !== null) return api;
  api = false;
  if (process.platform !== 'win32') return api;
  try {
    const koffi = require('koffi');
    const u = koffi.load('user32.dll');
    const EnumProc = koffi.proto('bool __stdcall EnumWindowsProc(intptr_t hwnd, intptr_t lParam)');
    api = {
      FindWindowW: u.func('intptr_t __stdcall FindWindowW(const char16_t *cls, const char16_t *name)'),
      FindWindowExW: u.func('intptr_t __stdcall FindWindowExW(intptr_t parent, intptr_t after, const char16_t *cls, const char16_t *name)'),
      EnumWindows: u.func('bool __stdcall EnumWindows(EnumWindowsProc *cb, intptr_t lParam)'),
      SendMessageTimeoutW: u.func('intptr_t __stdcall SendMessageTimeoutW(intptr_t hwnd, uint32_t msg, uintptr_t wp, intptr_t lp, uint32_t flags, uint32_t timeout, _Out_ uintptr_t *result)'),
      SetParent: u.func('intptr_t __stdcall SetParent(intptr_t child, intptr_t parent)'),
      SetWindowPos: u.func('bool __stdcall SetWindowPos(intptr_t hwnd, intptr_t after, int x, int y, int cx, int cy, uint32_t flags)'),
      GetSystemMetrics: u.func('int __stdcall GetSystemMetrics(int index)'),
      SystemParametersInfoW: u.func('bool __stdcall SystemParametersInfoW(uint32_t action, uint32_t param, void *pv, uint32_t winini)'),
      EnumProc,
    };
  } catch (e) {
    console.warn('[ascii-garden] koffi unavailable, wallpaper mode falls back to a normal window:', e.message);
  }
  return api;
}

function findWorkerW(a) {
  const progman = a.FindWindowW('Progman', null);
  if (!progman) return 0;
  const out = [0];
  a.SendMessageTimeoutW(progman, 0x052c, 0xd, 0x1, 0, 1000, out);
  a.SendMessageTimeoutW(progman, 0x052c, 0, 0, 0, 1000, out);
  // Windows 11 24H2+: the WorkerW is a child of Progman
  let worker = a.FindWindowExW(progman, 0, 'WorkerW', null);
  if (worker) return worker;
  // Classic: the WorkerW that follows the top-level window hosting SHELLDLL_DefView
  a.EnumWindows((top) => {
    if (a.FindWindowExW(top, 0, 'SHELLDLL_DefView', null)) worker = a.FindWindowExW(0, top, 'WorkerW', null);
    return true;
  }, 0);
  return worker || 0;
}

function attach(win, display) {
  const a = load();
  if (!a) return false;
  try {
    const { screen } = require('electron');
    const worker = findWorkerW(a);
    if (!worker) return false;
    const buf = win.getNativeWindowHandle();
    const hwnd = buf.length >= 8 ? Number(buf.readBigInt64LE(0)) : buf.readInt32LE(0);
    a.SetParent(hwnd, worker);
    const phys = screen.dipToScreenRect(null, display.bounds);
    const vx = a.GetSystemMetrics(76), vy = a.GetSystemMetrics(77); // SM_XVIRTUALSCREEN / SM_YVIRTUALSCREEN
    a.SetWindowPos(hwnd, 0, phys.x - vx, phys.y - vy, phys.width, phys.height, 0x0004 | 0x0010 | 0x0040);
    return true;
  } catch (e) {
    console.warn('[ascii-garden] WorkerW attach failed:', e.message);
    return false;
  }
}

// Repaint the normal wallpaper when we exit so the last pond frame doesn't linger.
function refreshDesktop() {
  const a = load();
  if (!a) return;
  try { a.SystemParametersInfoW(0x0014, 0, null, 0); } catch (e) { /* ignore */ }
}

module.exports = { attach, refreshDesktop };
