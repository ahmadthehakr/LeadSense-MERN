import mongoose from "mongoose";
import { env } from "../server/src/core.js";
import "../server/src/models.js";
await mongoose.connect(env.MONGODB_URI);
for (const m of Object.values(mongoose.models)) await m.createIndexes();
await mongoose.disconnect();
