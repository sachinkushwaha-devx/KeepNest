const fs = require("fs");
const p = "d:/new/apps/api/src/database/__tests__/setup.ts";
let c = fs.readFileSync(p, "utf8");
// Fix missing closing paren for Promise.all(...)
// Current: ... REFRECOVERY_INDEXES) ]; } catch (err) {
// Fixed:   ... REFRECOVERY_INDEXES) ]); } catch (err) {
const oldStr = "REFRECOVERY_INDEXES) ]; }";
const newStr = "REFRECOVERY_INDEXES) ]); }";
if (c.includes(oldStr)) {
  c = c.split(oldStr).join(newStr);
  fs.writeFileSync(p, c);
  console.log("Fixed missing Promise.all closing paren");
} else {
  console.log("Pattern not found");
  const idx = c.indexOf("REFRECOVERY_INDEXES");
  if (idx >= 0) {
    console.log("Found at", idx, ":", JSON.stringify(c.substring(idx, idx + 40)));
  }
}