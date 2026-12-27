import mongoose from "mongoose";
import { MongoMemoryReplSet } from "mongodb-memory-server-core";
import { User, Workspace, seal } from "../server/src/core.js";
import { digest } from "../server/src/auth.js";
import * as OTP from "otpauth";
import "../server/src/models.js";
export const pass = "Local-Test-Only-673189!";
export const secret = new OTP.Secret({ size: 20 }).base32;
let db;
export async function setup() {
  db = await MongoMemoryReplSet.create({
    instanceOpts: [{ launchTimeout: 90000 }],
    binary: { version: process.env.MONGOMS_VERSION || "7.0.24" },
    replSet: {
      args: [
        "--nounixsocket",
        "--setParameter",
        "diagnosticDataCollectionEnabled=false",
      ],
      count: 1,
      storageEngine: "wiredTiger",
    },
  });
  await mongoose.connect(db.getUri("test"));
  for (const m of Object.values(mongoose.models)) await m.createIndexes();
  const password = await digest(pass);
  const result = {};
  for (const name of ["alpha", "beta", "admin"]) {
    const w =
      name === "admin" ? null : await Workspace.create({ name, slug: name });
    const user = new User({
      name,
      workspaceId: w?._id,
      email: name + "@example.com",
      role: w ? "user" : "admin",
      status: "active",
      password,
    });
    if (!w) user.secret = seal(secret, user.id);
    await user.save();
    result[name] = user;
  }
  return result;
}
export async function stop() {
  await mongoose.disconnect();
  await db?.stop();
}
