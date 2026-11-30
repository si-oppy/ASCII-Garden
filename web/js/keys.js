/* Hotkey definitions and helpers shared by the Electron main process, the settings menu and the pond UI.
   Combos use Electron accelerator syntax, e.g. "Alt+X", "Ctrl+Shift+F5", "1". */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PondKeys = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  // global: work anywhere while the app runs; local: inside the pond in interact mode
  const GLOBAL = [
    { id: 'menu', label: 'Open settings menu', def: 'Alt+X' },
    { id: 'interact', label: 'Toggle interact mode', def: 'Alt+Shift+X' },
    { id: 'pause', label: 'Pause / resume', def: '' },
    { id: 'feed', label: 'Feed the fish', def: '' },
    { id: 'theme', label: 'Cycle time of day', def: '' },
  ];
  const LOCAL = [
    { id: 'feed', label: 'Tool: feed', def: '1' },
    { id: 'touch', label: 'Tool: touch', def: '2' },
    { id: 'plant', label: 'Tool: plant', def: '3' },
    { id: 'fish', label: 'Tool: fish', def: '4' },
    { id: 'wild', label: 'Tool: wildlife', def: '5' },
    { id: 'select', label: 'Tool: inspect', def: '6' },
    { id: 'remove', label: 'Tool: remove', def: '7' },
    { id: 'shape', label: 'Tool: shape pond', def: '8' },
    { id: 'net', label: 'Tool: net / vacuum', def: '9' },
    { id: 'gear', label: 'Tool: equipment', def: '0' },
    { id: 'water', label: 'Water panel', def: 'W' },
    { id: 'guide', label: 'Show setup guide', def: 'G' },
    { id: 'settings', label: 'Settings', def: 'S' },
    { id: 'help', label: 'Help', def: 'Shift+/' },
    { id: 'hide', label: 'Hide toolbar', def: 'H' },
    { id: 'back', label: 'Close panel / back to wallpaper', def: 'Escape' },
  ];
  const defaults = () => ({
    global: Object.fromEntries(GLOBAL.map((k) => [k.id, k.def])),
    local: Object.fromEntries(LOCAL.map((k) => [k.id, k.def])),
  });

  const NAMED = {
    Space: 'Space', Tab: 'Tab', Enter: 'Enter', Backspace: 'Backspace', Delete: 'Delete', Insert: 'Insert', Escape: 'Escape',
    Home: 'Home', End: 'End', PageUp: 'PageUp', PageDown: 'PageDown', ArrowUp: 'Up', ArrowDown: 'Down', ArrowLeft: 'Left', ArrowRight: 'Right',
    Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']', Backslash: '\\', Semicolon: ';', Quote: "'", Comma: ',', Period: '.', Slash: '/', Backquote: '`',
    NumpadAdd: 'numadd', NumpadSubtract: 'numsub', NumpadMultiply: 'nummult', NumpadDivide: 'numdiv', NumpadDecimal: 'numdec',
  };
  function keyName(code) {
    let m;
    if ((m = /^Key([A-Z])$/.exec(code))) return m[1];
    if ((m = /^Digit(\d)$/.exec(code))) return m[1];
    if ((m = /^Numpad(\d)$/.exec(code))) return 'num' + m[1];
    if ((m = /^F(\d{1,2})$/.exec(code))) return 'F' + m[1];
    return NAMED[code] || null;
  }
  // KeyboardEvent -> accelerator string (null while only modifiers are held)
  function fromEvent(e) {
    const k = keyName(e.code);
    if (!k) return null;
    const mods = [];
    if (e.ctrlKey) mods.push('Ctrl');
    if (e.altKey) mods.push('Alt');
    if (e.shiftKey) mods.push('Shift');
    if (e.metaKey) mods.push('Super');
    return mods.concat(k).join('+');
  }
  // global shortcuts need a real modifier (or an F-key) so they don't swallow normal typing
  function globalOk(combo) {
    if (!combo) return true;
    const parts = combo.split('+'), key = parts[parts.length - 1];
    return parts.some((p) => p === 'Ctrl' || p === 'Alt' || p === 'Super') || /^F\d+$/.test(key);
  }
  const isMac = typeof navigator !== 'undefined' ? /Mac/.test(navigator.platform) : typeof process !== 'undefined' && process.platform === 'darwin';
  const pretty = (combo) => (combo ? combo.replace(/^Shift\+\/$/, '?').replace('Super', isMac ? 'Cmd' : 'Win') : '--');

  return { GLOBAL, LOCAL, defaults, fromEvent, globalOk, pretty, keyName };
});
