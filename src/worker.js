function isApiRequest(pathname) {
  return pathname === "/api" || pathname.startsWith("/api/");
}

function shouldFallbackToAppShell(request) {
  if (request.method !== "GET" && request.method !== "HEAD") {
    return false;
  }

  const { pathname } = new URL(request.url);
  if (isApiRequest(pathname)) {
    return false;
  }

  return !pathname.includes(".");
}

async function proxyToBackend(request, backendOrigin) {
  const incomingUrl = new URL(request.url);
  const backendUrl = new URL(incomingUrl.pathname + incomingUrl.search, backendOrigin);
  const headers = new Headers(request.headers);
  headers.delete("host");
  headers.set("x-forwarded-host", incomingUrl.host);
  headers.set("x-forwarded-proto", incomingUrl.protocol.replace(":", ""));

  const init = {
    method: request.method,
    headers,
    redirect: "manual"
  };

  if (request.method !== "GET" && request.method !== "HEAD") {
    init.body = await request.arrayBuffer();
  }

  return fetch(new Request(backendUrl.toString(), init));
}

async function serveAppShell(request, env) {
  const assetResponse = await env.ASSETS.fetch(request);
  if (assetResponse.status !== 404 || !shouldFallbackToAppShell(request)) {
    return assetResponse;
  }

  const fallbackUrl = new URL(request.url);
  fallbackUrl.pathname = "/index.html";
  return env.ASSETS.fetch(new Request(fallbackUrl.toString(), request));
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (isApiRequest(url.pathname)) {
      if (!env.BACKEND_ORIGIN) {
        return Response.json(
          { error: "BACKEND_ORIGIN is not configured for this deployment." },
          { status: 503 }
        );
      }

      return proxyToBackend(request, env.BACKEND_ORIGIN);
    }

    return serveAppShell(request, env);
  }
};