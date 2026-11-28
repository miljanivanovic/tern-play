// In-memory mock of the artifact runtime: window.claude.use("db"|"downloads"|"user")
(() => {
  // path -> {data, version}; survives a reload (sessionStorage) so "come back later" flows can be tested
  const store = new Map((() => { try { return JSON.parse(sessionStorage.getItem("__mockDb") || "[]"); } catch (e) { return []; } })());
  const persist = () => { try { sessionStorage.setItem("__mockDb", JSON.stringify([...store.entries()])); } catch (e) {} };
  const listeners = []; // {kind:'doc'|'query', path, filters, cb}
  const clone = (o) => JSON.parse(JSON.stringify(o));
  let seq = 0;
  const mkId = () => "id" + (++seq).toString(36) + Math.random().toString(36).slice(2, 6);
  const docSnap = (path) => {
    const e = store.get(path);
    return { id: path.split("/").pop(), exists: !!e, data: () => (e ? clone(e.data) : undefined), metadata: { fromCache: false, hasPendingWrites: false } };
  };
  const match = (data, filters) => filters.every(([f, op, v]) => op === "==" ? data[f] === v : op === "!=" ? data[f] !== v : true);
  const collDocs = (coll, filters) => [...store.entries()].filter(([p]) => p.startsWith(coll + "/") && p.split("/").length === coll.split("/").length + 1).filter(([, e]) => match(e.data, filters)).map(([p]) => p);
  const notify = () => {
    for (const l of listeners) {
      if (l.kind === "doc") l.cb(docSnap(l.path));
      else {
        const paths = collDocs(l.path, l.filters);
        const docs = paths.map(docSnap);
        const prev = l.prev || new Map();
        const changes = [];
        docs.forEach((d, i) => { const before = prev.get(d.id); if (!before) changes.push({ type: "added", doc: d, oldIndex: -1, newIndex: i }); else if (JSON.stringify(before) !== JSON.stringify(d.data())) changes.push({ type: "modified", doc: d, oldIndex: i, newIndex: i }); });
        for (const [id, data] of prev) if (!docs.find(d => d.id === id)) changes.push({ type: "removed", doc: { id, exists: true, data: () => data, metadata: {} }, oldIndex: 0, newIndex: -1 });
        l.prev = new Map(docs.map(d => [d.id, d.data()]));
        if (changes.length || !l.started) { l.started = true; l.cb({ docs, size: docs.length, empty: !docs.length, docChanges: () => changes, metadata: { fromCache: false, hasPendingWrites: false } }); }
      }
    }
  };
  const docRef = (path) => ({
    id: path.split("/").pop(), path,
    get: async () => docSnap(path),
    set: async (data) => { store.set(path, { data: clone(data), version: (store.get(path)?.version || 0) + 1 }); persist(); setTimeout(notify, 0); },
    update: async (data) => { const e = store.get(path); if (!e) throw { code: "invalid_argument" }; Object.assign(e.data, clone(data)); e.version++; setTimeout(notify, 0); },
    delete: async () => { store.delete(path); persist(); setTimeout(notify, 0); },
    onSnapshot: (cb) => { const l = { kind: "doc", path, cb }; listeners.push(l); setTimeout(() => cb(docSnap(path)), 0); return () => { const i = listeners.indexOf(l); if (i >= 0) listeners.splice(i, 1); }; },
    collection: (sub) => collRef(path + "/" + sub),
  });
  const query = (path, filters) => ({
    where: (f, op, v) => query(path, [...filters, [f, op, v]]),
    orderBy: () => query(path, filters), limit: () => query(path, filters),
    get: async () => { const docs = collDocs(path, filters).map(docSnap); return { docs, size: docs.length, empty: !docs.length, docChanges: () => [], metadata: {} }; },
    onSnapshot: (cb) => { const l = { kind: "query", path, filters, cb, prev: null, started: false }; listeners.push(l); setTimeout(notify, 0); return () => { const i = listeners.indexOf(l); if (i >= 0) listeners.splice(i, 1); }; },
  });
  const collRef = (path) => Object.assign(query(path, []), { path, doc: (id) => docRef(path + "/" + (id || mkId())), add: async (data) => { const r = docRef(path + "/" + mkId()); await r.set(data); return r; } });
  const db = { doc: docRef, collection: collRef };
  window.__mockStore = store;
  window.__downloads = [];
  window.claude = { use: async (name) => { await new Promise(r => setTimeout(r, 30)); if (name === "db") return db; if (name === "downloads") return { save: async ({ filename, data }) => { window.__downloads.push({ filename, data }); } }; if (name === "user") return { id: async () => "owner", isOwner: async () => true }; return null; } };
})();
