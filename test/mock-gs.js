// Mock of google.script.run backed by an in-memory "sheet"
(() => {
  const rows = { players: [], plays: [] };
  const cfg = { prizeLine: "Top scores win a prize at the stand", event: "Event 1", sheetUrl: "https://docs.google.com/spreadsheets/d/mock", opensAt: window.__opensAt || "", closesAt: "" };
  window.__cfg = cfg;
  let seq = 0;
  const fns = {
    getConfig: () => ({ ...cfg, opensAt: window.__opensAt || "" }),
    getPlays: (event) => rows.plays.filter(p => p.event === event).map(p => ({ id: p.id, playerId: p.playerId, name: p.name, company: p.company, game: p.game, score: p.score, createdAt: p.createdAt, tie: p.tie, correct: p.correct })),
    addPlayer: (d) => { if (!d.name || d.name.length < 2) throw new Error("Name is required"); const id = "p" + (++seq); rows.players.push({ id, ...d }); return { id }; },
    addPlay: (d) => { const id = "y" + (++seq); rows.plays.push({ id, ...d }); return { id }; },
  };
  window.__sheet = rows;
  const make = (ok, fail) => new Proxy({}, { get: (_, name) => {
    if (name === "withSuccessHandler") return (f) => make(f, fail);
    if (name === "withFailureHandler") return (f) => make(ok, f);
    return (...args) => { setTimeout(() => { try { const r = fns[name](...JSON.parse(JSON.stringify(args))); ok && ok(r); } catch (e) { fail ? fail(e) : console.error(e); } }, 40); };
  }});
  window.google = { script: { run: make(null, null) } };
})();
