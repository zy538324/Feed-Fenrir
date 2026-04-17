export async function all(env, sql, params = []) {
  const statement = env.DB.prepare(sql).bind(...params);
  const result = await statement.all();
  return result.results || [];
}

export async function first(env, sql, params = []) {
  return env.DB.prepare(sql).bind(...params).first();
}

export async function run(env, sql, params = []) {
  return env.DB.prepare(sql).bind(...params).run();
}

export async function batch(env, statements) {
  if (!statements.length) return [];
  return env.DB.batch(statements);
}
