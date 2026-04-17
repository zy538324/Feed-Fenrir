import bcrypt from "bcryptjs";
import { readFile } from "node:fs/promises";

const inputPath = process.argv[2] || "users.local.json";
const raw = await readFile(inputPath, "utf8");
const users = JSON.parse(raw);

if (!Array.isArray(users) || users.length === 0) {
  console.error("The input file must contain an array of users.");
  process.exit(1);
}

const payload = await Promise.all(
  users.map(async (user) => {
    if (!user.username || !user.displayName || !user.password) {
      throw new Error("Each user must include username, displayName, and password.");
    }

    return {
      username: user.username,
      displayName: user.displayName,
      hash: await bcrypt.hash(user.password, 12),
    };
  }),
);

console.log(JSON.stringify(payload, null, 2));
