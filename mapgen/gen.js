const fs = require("fs");
const topo = require("./node_modules/world-atlas/countries-110m.json");
const { feature } = require("topojson-client");
const d3 = require("d3-geo");

const fc = feature(topo, topo.objects.countries);
const RENAME = {
  "Bosnia and Herz.": "Bosnia and Herzegovina", "Central African Rep.": "Central African Republic", "Congo": "Republic of the Congo",
  "Dem. Rep. Congo": "Democratic Republic of the Congo", "Dominican Rep.": "Dominican Republic", "Eq. Guinea": "Equatorial Guinea",
  "S. Sudan": "South Sudan", "eSwatini": "Eswatini", "Macedonia": "North Macedonia", "Turkey": "Türkiye",
  "United States of America": "United States", "Vatican": "Vatican City", "Somaliland": "Somalia",
};
const NEUTRAL = new Set(["Kosovo", "N. Cyprus", "W. Sahara", "Siachen Glacier", "Indian Ocean Ter.", "Antarctica", "Fr. S. Antarctic Lands"]);
const GAME = new Set(Object.keys(JSON.parse(fs.readFileSync("/home/claude/borders/borders.json")).borders));

const W = 2000;
const proj = d3.geoMercator().scale(W / (2 * Math.PI)).translate([W / 2, W / 2]).precision(0.2);
// clip latitude range by removing polygons entirely beyond; Mercator handles the rest. We'll crop the viewBox instead.
const path = d3.geoPath(proj);
const fmt = (d) => d.replace(/(\d+\.\d)\d+/g, "$1");

const out = { countries: {}, other: [], micro: {} };
let bytes = 0;
for (const f of fc.features) {
  const raw = f.properties.name;
  if (raw === "Antarctica") continue;
  const name = RENAME[raw] || raw;
  const geom = f.geometry;
  // largest polygon for label/bbox
  let polys = geom.type === "Polygon" ? [geom.coordinates] : geom.coordinates;
  let best = null, bestA = -1;
  for (const p of polys) { const g = { type: "Polygon", coordinates: p }; const a = d3.geoArea(g); if (a > bestA) { bestA = a; best = g; } }
  const d = fmt(path(geom) || "");
  if (!d) continue;
  const entry = { d };
  if (GAME.has(name) && !NEUTRAL.has(raw)) {
    const b = path.bounds(best); const c = proj(d3.geoCentroid(best));
    entry.b = b.flat().map(v => +v.toFixed(1)); entry.c = c.map(v => +v.toFixed(1));
    if (out.countries[name]) { out.countries[name].d += " " + d; } else out.countries[name] = entry;
  } else {
    out.other.push(d);
  }
}
// microstates missing from 110m
const MICRO = { "Andorra": [1.52, 42.51], "Liechtenstein": [9.55, 47.14], "Monaco": [7.42, 43.73], "San Marino": [12.46, 43.94], "Vatican City": [12.45, 41.90] };
for (const [n, ll] of Object.entries(MICRO)) if (!out.countries[n]) { const c = proj(ll).map(v => +v.toFixed(1)); out.micro[n] = c; }
const missing = [...GAME].filter(n => !out.countries[n] && !out.micro[n]);
console.log("game countries mapped:", Object.keys(out.countries).length, "micro:", Object.keys(out.micro).length, "other:", out.other.length);
console.log("missing:", missing);
out.other = out.other.join(" ");
const json = JSON.stringify(out);
fs.writeFileSync("map.json", json);
console.log("bytes", json.length);
// world bbox for 'world view' (crop high latitudes): lat 84..-56
const top = proj([0, 84])[1], bottom = proj([0, -56])[1];
console.log("world viewBox: 0", top.toFixed(1), W, (bottom - top).toFixed(1));
