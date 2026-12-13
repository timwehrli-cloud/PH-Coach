/* Gibt die Lerninhalte von PH-Coach als JSON aus (ohne Prüfungsfragen). Aufruf: node inhalt.js */
const fs = require("fs"), vm = require("vm"), path = require("path");
const root = path.resolve(__dirname, "../..");
const ctx = { window: {} }; vm.createContext(ctx);
for (const f of ["platzhalter", "helfer", "nmg-1", "nmg-2", "nmg-3", "nmg", "sport-1", "sport-2", "sport"])
  vm.runInContext(fs.readFileSync(path.join(root, "js/inhalt", f + ".js"), "utf8"), ctx);
const out = {};
for (const fid of ["nmg", "sport"]) {
  const F = ctx.window.PHC_INHALT[fid];
  const { pool, ...pruefung } = F.pruefung;
  out[fid] = { ...F, pruefung };
}
process.stdout.write(JSON.stringify(out));
