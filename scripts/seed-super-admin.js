import mongoose from "mongoose";
import * as OTP from "otpauth";
import { createInterface } from "node:readline/promises";
import { stdin, stdout } from "node:process";
import {
  env,
  email,
  str,
  User,
  seal,
  token,
  hash,
  audit,
} from "../server/src/core.js";
import { digest, password } from "../server/src/auth.js";
const rl = createInterface({ input: stdin, output: stdout });
try {
  const address = email.parse(await rl.question("Administrator email: "));
  const name = str().parse(await rl.question("Full name: "));
  const secret = new OTP.Secret({ size: 20 }).base32;
  const codes = Array.from({ length: 8 }, () => token().slice(0, 24));
  const initial = token().slice(0, 32);
  await mongoose.connect(env.MONGODB_URI);
  await User.createIndexes();
  const u = new User({
    name,
    email: address,
    password: await digest(password.parse(initial)),
    role: "admin",
    status: "active",
    codes: codes.map(hash),
  });
  u.secret = seal(secret, u.id);
  await u.save();
  await audit({ user: u }, "admin.created", u.id);
  stdout.write(
    "Keep these private. Enrol TOTP in your authenticator and change the initial password.\nPassword " +
      initial +
      "\nAuthenticator secret " +
      secret +
      "\nRecovery codes\n" +
      codes.join("\n") +
      "\n",
  );
} catch {
  console.error(
    "Seed failed. Check inputs, database connection and email uniqueness.",
  );
  process.exitCode = 1;
} finally {
  rl.close();
  await mongoose.disconnect();
}
