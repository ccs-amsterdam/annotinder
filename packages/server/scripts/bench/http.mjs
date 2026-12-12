// The two clients of the benchmark: a researcher (setting up studies) and a
// coder (one simulated browser, with its session cookie).
import { researcherHeaders, coderHeaders, coderPaths, errorCode, paths } from "./names.mjs";

/**
 * `api(method, path, body)` as a researcher: the parsed answer, or an error
 * with the status and the body. `study`: the number of the study the
 * client is for (names.mjs `researcherHeaders`).
 */
export function researcherClient(base, study = 0) {
  const headers = researcherHeaders(study);
  return async function api(method, path, body) {
    const res = await fetch(`${base}/api${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await res.text();
    if (!res.ok) throw new Error(`${method} ${path}: ${res.status} ${text.slice(0, 500)}`);
    return parseBody(res, text);
  };
}

/** JSON when the answer is JSON; a download (an export) only counts its size. */
function parseBody(res, text) {
  if (!text) return null;
  return res.headers.get("content-type")?.includes("json") ? JSON.parse(text) : { bytes: text.length };
}

/** `read(method, path)` as a researcher, timed: `{ status, ms, kB }`. A status that isn't ok is returned, not thrown. */
export function timedReader(base) {
  return async function read(method, path) {
    const start = performance.now();
    const res = await fetch(`${base}/api${path}`, { method, headers: researcherHeaders() });
    const bytes = (await res.arrayBuffer()).byteLength;
    return { status: res.status, ms: Math.round(performance.now() - start), kB: Math.round(bytes / 1024) };
  };
}

/** A browser's cookies: kept from each answer, sent with each request. */
function cookieJar() {
  const cookies = new Map();
  return {
    keep(res) {
      for (const set of res.headers.getSetCookie()) {
        const [pair] = set.split(";");
        const at = pair.indexOf("=");
        cookies.set(pair.slice(0, at), pair.slice(at + 1));
      }
    },
    header: () => [...cookies].map(([k, v]) => `${k}=${v}`).join("; "),
  };
}

/**
 * `call(name, method, path, body)` as one coder of a study, coming in with
 * `login` (`{ secret, email }`; an expert first signs in with the
 * development login): the parsed answer, or null after an error. Every call
 * is recorded under `name`.
 */
export function coderClient(base, coderStudyId, login, recorder) {
  const jar = cookieJar();
  let signedIn = !login.email;
  const url = `${base}/api${paths.coderBase(coderStudyId)}`;
  async function signIn() {
    const res = await fetch(`${base}/api${paths.devLogin}`, {
      method: "POST",
      headers: coderHeaders(null, ""),
      body: JSON.stringify({ email: login.email }),
    });
    if (!res.ok) throw new Error(`Development login: ${res.status} ${await res.text()}`);
    jar.keep(res);
    signedIn = true;
  }
  async function send(name, method, path, body) {
    if (!signedIn) await signIn();
    const res = await fetch(url + path, {
      method,
      headers: coderHeaders(login.secret, jar.header()),
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    jar.keep(res);
    const text = await res.text();
    if (res.ok) return text ? JSON.parse(text) : {};
    recorder.recordError(name, `${res.status} ${errorCode(text) || text.slice(0, 80)}`);
    return null;
  }
  function call(name, method, path, body) {
    return recorder.time(name, () =>
      send(name, method, path, body).catch((error) => {
        recorder.recordError(name, `no answer (${error.cause?.code ?? error.message})`);
        return null;
      }),
    );
  }
  /** Opens the session's live updates (`events open`: until the answer's headers); see `openEvents`. */
  call.events = (onEvent) =>
    openEvents(url + coderPaths.events, coderHeaders(login.secret, jar.header()), recorder, onEvent);
  return call;
}

/**
 * Follows a coder's event stream: `onEvent(type)` per event. A stream the
 * server refuses, or ends before `close()`, is an error. Returns `close`.
 */
function openEvents(url, headers, recorder, onEvent) {
  const stop = new AbortController();
  const fail = (kind) => !stop.signal.aborted && recorder.recordError("events", kind);
  const start = performance.now();
  fetch(url, { headers, signal: stop.signal })
    .then(async (res) => {
      recorder.record("events open", performance.now() - start);
      if (!res.ok) return fail(`${res.status} ${errorCode(await res.text())}`);
      const decoder = new TextDecoder();
      let text = "";
      for await (const chunk of res.body) {
        text += decoder.decode(chunk, { stream: true });
        // Complete events only: up to the last blank line
        const end = text.lastIndexOf("\n\n");
        if (end < 0) continue;
        for (const [, type] of text.slice(0, end).matchAll(/^event: (\w+)$/gm)) onEvent(type);
        text = text.slice(end + 2);
      }
      fail("closed by the server");
    })
    .catch((error) => fail(`no answer (${error.cause?.code ?? error.message})`));
  return () => stop.abort();
}
