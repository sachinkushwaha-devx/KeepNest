import { MongoMemoryServer } from "mongodb-memory-server";
import mongoose from "mongoose";

let mongoServer = null;

async function main() {
  const t0 = Date.now();
  console.log("[download-verify] Creating MongoMemoryServer (downloads binary to cache if missing)...");
  mongoServer = await MongoMemoryServer.create();
  const uri = mongoServer.getUri();
  const t1 = Date.now();
  console.log(`[download-verify] mongod ready in ${(t1 - t0) / 1000}s, uri=${uri}`);

  await mongoose.connect(uri, { bufferCommands: false, serverSelectionTimeoutMS: 10000, family: 4 });
  const t2 = Date.now();
  console.log(`[download-verify] mongoose connected in ${(t2 - t1) / 1000}s`);

  const Test = mongoose.model("DownloadVerify", new mongoose.Schema({ name: String }));
  const doc = await Test.create({ name: "verify" });
  const found = await Test.findById(doc.id);
  console.log("[download-verify] write/read OK:", found ? found.name : "MISSING");
  await Test.db.dropDatabase();

  await mongoose.disconnect();
  const t3 = Date.now();
  console.log(`[download-verify] mongoose disconnected in ${(t3 - t2) / 1000}s`);

  await mongoServer.stop();
  const t4 = Date.now();
  console.log(`[download-verify] mongod stopped in ${(t4 - t3) / 1000}s`);
  console.log("[download-verify] TOTAL elapsed:", (t4 - t0) / 1000, "s");
  console.log("[download-verify] SUCCESS: binary cached and mongod start verified");
}

main().catch((err) => {
  console.error("[download-verify] FAILED:", err);
  process.exit(1);
});
