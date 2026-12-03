/* Origin-wide storage controls shared by the 32-bit and 64-bit runners. */
(function () {
  "use strict";
  async function clearOriginData() {
    var warning = "This permanently clears ExeBrowser data for this website on this browser: saved app files, Wine prefixes, game saves, offline caches, and service workers. It does not delete files you downloaded to your device. Continue?";
    if (!window.confirm(warning)) return;
    var errors = [];
    try { localStorage.clear(); } catch (e) { errors.push("localStorage: " + e); }
    try { sessionStorage.clear(); } catch (e) { errors.push("sessionStorage: " + e); }
    try {
      if (window.indexedDB && indexedDB.databases) {
        var dbs = await indexedDB.databases();
        await Promise.all((dbs || []).map(function (db) {
          if (!db.name) return Promise.resolve();
          return new Promise(function (resolve) {
            var req = indexedDB.deleteDatabase(db.name);
            req.onsuccess = req.onerror = req.onblocked = function () { resolve(); };
          });
        }));
      }
    } catch (e) { errors.push("IndexedDB: " + e); }
    try {
      if (window.caches) {
        var keys = await caches.keys();
        await Promise.all(keys.map(function (key) { return caches.delete(key); }));
      }
    } catch (e) { errors.push("Cache Storage: " + e); }
    try {
      if (navigator.serviceWorker) {
        var regs = await navigator.serviceWorker.getRegistrations();
        await Promise.all(regs.map(function (reg) { return reg.unregister(); }));
      }
    } catch (e) { errors.push("Service workers: " + e); }
    try {
      if (navigator.storage && navigator.storage.getDirectory) {
        var root = await navigator.storage.getDirectory();
        for await (var entry of root.values()) {
          try { await root.removeEntry(entry.name, { recursive: true }); }
          catch (e) { errors.push("OPFS " + entry.name + ": " + e); }
        }
      }
    } catch (e) { errors.push("OPFS: " + e); }
    if (errors.length) console.warn("Some origin data could not be cleared:", errors);
    alert(errors.length
      ? "Most site data was cleared, but some browser storage could not be removed. The page will reload."
      : "All available ExeBrowser data for this origin has been cleared. The page will reload.");
    window.location.reload();
  }
  window.exeBrowserClearOriginData = clearOriginData;
})();