// Mock of google.script.run backed by an in-memory "sheet"
(() => {
  // rows survive a reload (sessionStorage) so "come back later" flows can be tested
  const saved = (() => { try { return JSON.parse(sessionStorage.getItem("__mockSheet") || "null"); } catch (e) { return null; } })();
  const rows = saved || { players: [], plays: [] };
  const persist = () => { try { sessionStorage.setItem("__mockSheet", JSON.stringify(rows)); } catch (e) {} };
  const cfg = { prizeLine: "Top scores win a prize at the stand", event: "Event 1", sheetUrl: "https://docs.google.com/spreadsheets/d/mock", opensAt: window.__opensAt || "", closesAt: "" };
  window.__cfg = cfg;
  let seq = rows.players.length + rows.plays.length;
  const fns = {
    getConfig: () => ({ ...cfg, opensAt: window.__opensAt || "" }),
    getPlays: (event) => rows.plays.filter(p => p.event === event).map(p => ({ id: p.id, playerId: p.playerId, name: p.name, company: p.company, game: p.game, score: p.score, createdAt: p.createdAt, tie: p.tie, correct: p.correct })),
    addPlayer: (d) => { if (!d.name || d.name.length < 2) throw new Error("Name is required"); const id = "p" + (++seq); rows.players.push({ id, ...d }); persist(); return { id }; },
    addPlay: (d) => { const id = "y" + (++seq); rows.plays.push({ id, ...d }); persist(); return { id }; },
  };
  window.__sheet = rows;
  const make = (ok, fail) => new Proxy({}, { get: (_, name) => {
    if (name === "withSuccessHandler") return (f) => make(f, fail);
    if (name === "withFailureHandler") return (f) => make(ok, f);
    return (...args) => { setTimeout(() => { try { const r = fns[name](...JSON.parse(JSON.stringify(args))); ok && ok(r); } catch (e) { fail ? fail(e) : console.error(e); } }, 40); };
  }});
  if (window.__REMOTE) {
    // GitHub Pages mode: the page talks to the script with fetch(POST JSON) -> {result}|{error}
    const realFetch = window.fetch.bind(window);
    window.fetch = (url, opts) => {
      if (typeof url === "string" && url.startsWith("https://script.google.com/")) {
        return new Promise((resolve) => setTimeout(() => {
          let out;
          try { const b = JSON.parse(opts.body); out = { result: fns[b.fn](...b.args) }; } catch (e) { out = { error: String(e.message || e) }; }
          resolve(new Response(JSON.stringify(out), { status: 200, headers: { "Content-Type": "application/json" } }));
        }, 40));
      }
      return realFetch(url, opts);
    };
  } else {
    window.google = { script: { run: make(null, null) } };
  }
})();
