const DUMMY_HASH =
  "$2a$12$yZ/iR1qTK8tV/Ul3hUrzBeAcgXcXE.WmPWX.tOO/irEfZBbd.6j72";

let cachedRaw = null;
let cachedUsers = null;

function validateUser(user) {
  return (
    user &&
    typeof user.username === "string" &&
    typeof user.displayName === "string" &&
    typeof user.hash === "string"
  );
}

export function getDummyHash() {
  return DUMMY_HASH;
}

export function getUsers(env) {
  if (!env.USERS_JSON) {
    throw new Error("USERS_JSON secret is not configured");
  }

  if (env.USERS_JSON !== cachedRaw) {
    const parsed = JSON.parse(env.USERS_JSON);
    if (!Array.isArray(parsed) || !parsed.every(validateUser)) {
      throw new Error("USERS_JSON must be a JSON array of { username, displayName, hash }");
    }
    cachedRaw = env.USERS_JSON;
    cachedUsers = parsed;
  }

  return cachedUsers;
}

export function findUser(env, username) {
  const users = getUsers(env);
  return (
    users.find(
      (user) => user.username.toLowerCase() === String(username).trim().toLowerCase(),
    ) || null
  );
}
