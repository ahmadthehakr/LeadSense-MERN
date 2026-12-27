import fs from "node:fs";
const restore = process.argv[2] === "restore";
const uri = restore ? process.env.RESTORE_URI : process.env.MONGODB_URI;
const pattern = restore
  ? /^mongodb(?:\+srv)?:\/\/[^/]+\/?(?:\?.*)?$/
  : /^mongodb(?:\+srv)?:\/\/[^/]+\/[a-zA-Z0-9_-]+(?:\?.*)?$/;
if (!pattern.test(uri)) throw new Error("Check URI and database path");
fs.writeFileSync(process.argv[3], "uri: " + JSON.stringify(uri) + "\n", {
  flag: "wx",
  mode: 0o600,
});
