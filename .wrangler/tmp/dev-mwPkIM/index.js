var __defProp = Object.defineProperty;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });

// worker/seo.js
var SITE = "Regelbuch";
var cache = {};
async function data(env, origin, path) {
  if (!cache[path]) cache[path] = env.ASSETS.fetch(new Request(origin + path)).then((r) => r.ok ? r.json() : null).catch(() => null);
  const v = await cache[path];
  if (v == null) delete cache[path];
  return v;
}
__name(data, "data");
var esc = /* @__PURE__ */ __name((s) => String(s == null ? "" : s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]), "esc");
var slug = /* @__PURE__ */ __name((s) => String(s || "").toLowerCase().replace(/æ/g, "ae").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/['’`´]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, ""), "slug");
var dec = /* @__PURE__ */ __name((s) => {
  try {
    return decodeURIComponent(s);
  } catch (e) {
    return s;
  }
}, "dec");
var plain = /* @__PURE__ */ __name((s) => String(s || "").replace(/\{([^}]+)\}/g, "{$1}"), "plain");
var shard = /* @__PURE__ */ __name((sl) => {
  const c = sl[0] || "0";
  return c >= "a" && c <= "z" ? c : "0";
}, "shard");
var cut = /* @__PURE__ */ __name((s, n = 158) => {
  s = String(s || "").replace(/\s+/g, " ").trim();
  return s.length <= n ? s : s.slice(0, n).replace(/\s+\S*$/, "") + " \u2026";
}, "cut");
async function thing(env, origin, seg, P) {
  const i = seg.indexOf(":");
  if (i < 0) return null;
  const ty = seg.slice(0, i), v = dec(seg.slice(i + 1));
  if (ty === "kw") {
    const k = P.kw[slug(v)];
    return k ? { label: k[0], path: "kw:" + slug(k[0]) } : null;
  }
  if (ty === "topic") {
    const c = P.topics[v];
    return c ? { label: c[0], path: "topic:" + v } : null;
  }
  if (ty === "rule") return P.titles[v.slice(0, 3)] ? { label: "Rule " + v, path: "rule:" + v } : null;
  if (ty === "card") {
    const sl = slug(v), C = await data(env, origin, `/data/seo/cards-${shard(sl)}.json`);
    const c = C && C[sl];
    return c ? { label: c[0], path: "card:" + sl } : null;
  }
  return null;
}
__name(thing, "thing");
async function describe(env, url) {
  const origin = url.origin, parts = url.pathname.replace(/\/+$/, "").split("/").slice(1), [p, a, b] = parts;
  const P = await data(env, origin, "/data/seo/pages.json");
  if (!P) return null;
  const crumbs = [["Regelbuch", "/"]];
  switch (p) {
    case "kw": {
      const key = slug(dec(parts.slice(1).join("/"))), k = P.kw[key];
      if (!k) return { status: 404 };
      if (parts.slice(1).join("/") !== key) return { redirect: "/kw/" + key };
      const [name, sec, kind, rem, de] = k, what = kind === "aw" ? "ability word" : kind === "action" ? "keyword action" : "keyword ability";
      crumbs.push(["Keywords", "/keywords"], [name, url.pathname]);
      return {
        title: `${name} \u2013 MTG ${what}${kind === "aw" ? "" : ", rule " + sec} | ${SITE}`,
        description: cut(`${name}${de ? " (" + de + ")" : ""}: ${plain(rem) || "official rule text"} Official Comprehensive Rules ${sec}, reminder text in every language and all cards with ${name}.`),
        kicker: `${what} \xB7 rule ${sec}`,
        h1: name,
        lead: rem,
        crumbs
      };
    }
    case "gl": {
      const key = slug(dec(parts.slice(1).join("/"))), g = P.gl[key];
      if (!g) return { status: 404 };
      if (parts.slice(1).join("/") !== key) return { redirect: "/gl/" + key };
      crumbs.push(["Glossary", "/rules/glossary"], [g[0], url.pathname]);
      return { title: `${g[0]} \u2013 MTG rules glossary | ${SITE}`, description: cut(`${g[0]}: ${g[1]}`), kicker: "Glossary \xB7 Comprehensive Rules", h1: g[0], lead: g[1], crumbs };
    }
    case "rule": {
      const R = await data(env, origin, "/data/seo/rules.json"), tx = R && R[a];
      if (!tx || parts.length > 2) return { status: 404 };
      const head = P.titles[(a.match(/^\d{3}\.\d+/) || [])[0]] || P.titles[a.slice(0, 3)] || "";
      crumbs.push(["Comprehensive Rules", "/rules"], [`${a.slice(0, 3)}. ${P.titles[a.slice(0, 3)] || ""}`, "/rules/" + a.slice(0, 3)], ["Rule " + a, url.pathname]);
      return { title: `Rule ${a}${head ? " \u2013 " + head : ""} | MTG Comprehensive Rules | ${SITE}`, description: cut(`${a} ${tx}`), kicker: `Rule \xB7 ${P.titles[a.slice(0, 3)] || ""}`, h1: a, lead: tx, crumbs };
    }
    case "rules": {
      if (!a) return { title: `MTG Comprehensive Rules (${P.effective}) \u2013 full rulebook | ${SITE}`, description: cut(`The complete Magic: The Gathering Comprehensive Rules, effective ${P.effective}: every chapter and rule, linked to keywords, cards and the glossary. Free, works offline.`), h1: "Comprehensive Rules", lead: Object.entries(P.sections).map(([s, n]) => `${s}. ${n}`).join(" \xB7 "), crumbs: crumbs.concat([["Comprehensive Rules", "/rules"]]) };
      if (a === "glossary" && !b) return { title: `MTG rules glossary \u2013 ${Object.keys(P.gl).length} terms | ${SITE}`, description: cut("Every term from the glossary of the Magic: The Gathering Comprehensive Rules, A\u2013Z, linked to the rules."), h1: "Glossary", crumbs: crumbs.concat([["Comprehensive Rules", "/rules"], ["Glossary", url.pathname]]) };
      const ch = P.chapters[a];
      if (!ch || parts.length > 3) return { status: 404 };
      if (b) return { canonical: "/rules/" + a, noindex: true };
      crumbs.push(["Comprehensive Rules", "/rules"], [`${a}. ${ch}`, url.pathname]);
      return { title: `${a}. ${ch} \u2013 MTG Comprehensive Rules | ${SITE}`, description: cut(`Chapter ${a} \u201C${ch}\u201D of the Magic: The Gathering Comprehensive Rules (${P.effective}), every rule linked to keywords and cards.`), kicker: `${a[0]}. ${P.sections[a[0]] || ""}`, h1: `${a}. ${ch}`, crumbs };
    }
    case "topic": {
      const c = P.topics[a];
      if (!c) return { status: 404 };
      crumbs.push(["Topics", "/topics"], [c[0], url.pathname]);
      return { title: `${c[0]} \u2013 MTG rules topic | ${SITE}`, description: cut(`The Comprehensive Rules about ${c[0].toLowerCase()} in Magic: The Gathering (${c[2].join(", ")}), grouped in one place, with related topics.`), kicker: "Topic", h1: c[0], crumbs };
    }
    case "card": {
      const raw = dec(a || ""), sl = slug(raw);
      if (!sl) return { status: 404 };
      const C = await data(env, origin, `/data/seo/cards-${shard(sl)}.json`), c = C && (C[raw] || C[sl]);
      if (!c) return { status: 404 };
      const key = C[raw] ? raw : sl;
      if (a !== key || parts.length > 3) return { redirect: "/card/" + key + (b ? "/" + b : "") };
      crumbs.push([c[0], "/card/" + key]);
      return { title: `${c[0]} \u2013 rules, keywords & rulings | MTG | ${SITE}`, description: cut(`${c[0]}${c[2] ? " " + c[2] : ""} \xB7 ${c[1]}. The Magic: The Gathering rules this card touches: keywords with reminder text, Comprehensive Rules and official rulings.`), kicker: c[1], h1: c[0], canonical: "/card/" + key, crumbs };
    }
    case "x": {
      const A = a && await thing(env, origin, dec(a), P), B = b && await thing(env, origin, dec(b), P);
      if (!A || b && !B) return { noindex: true };
      const label = B ? `${A.label} \xD7 ${B.label}` : A.label;
      return { title: `${label} \u2013 MTG rules interaction | ${SITE}`, description: cut(`How ${A.label}${B ? " and " + B.label : ""} interact in Magic: The Gathering: the possibly relevant Comprehensive Rules, ranked, with rulings. Official rule text only.`), kicker: "Rules interaction", h1: label, canonical: "/x/" + [A.path, B && B.path].filter(Boolean).join("/"), crumbs };
    }
    case "keywords":
      return { title: `All MTG keywords and ability words A\u2013Z | ${SITE}`, description: cut(`Every keyword ability, keyword action and ability word of Magic: The Gathering with its Comprehensive Rules section and reminder text in every language.`), h1: "Keywords", crumbs: crumbs.concat([["Keywords", "/keywords"]]) };
    case "topics":
      return { title: `MTG rules by topic \u2013 mana, costs, card types, combat | ${SITE}`, description: cut("The Comprehensive Rules grouped by what cards do: card types, mana, costs, abilities, actions and multiplayer variants."), h1: "Topics", crumbs: crumbs.concat([["Topics", "/topics"]]) };
    case "search":
    case "decks":
    case "deck":
    case "import":
    case "settings":
      return { noindex: true };
  }
  return null;
}
__name(describe, "describe");
async function sitemap(env, url) {
  const P = await data(env, url.origin, "/data/seo/pages.json");
  if (!P) return new Response("unavailable", { status: 503 });
  const u = /* @__PURE__ */ __name((p) => `<url><loc>${esc(url.origin + p)}</loc></url>`, "u");
  const paths = ["/", "/rules", "/rules/glossary", "/keywords", "/topics"].concat(Object.keys(P.chapters).map((n) => "/rules/" + n)).concat(Object.keys(P.kw).map((k) => "/kw/" + k)).concat(Object.keys(P.topics).map((id) => "/topic/" + id)).concat(Object.keys(P.gl).map((g) => "/gl/" + g));
  return new Response(
    `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${paths.map(u).join("")}</urlset>
`,
    { headers: { "content-type": "application/xml; charset=utf-8", "cache-control": "public, max-age=3600" } }
  );
}
__name(sitemap, "sitemap");

// worker/index.js
var esc2 = /* @__PURE__ */ __name((s) => String(s == null ? "" : s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]), "esc");
var Set_ = class {
  static {
    __name(this, "Set_");
  }
  constructor(fn) {
    this.fn = fn;
  }
  element(e) {
    this.fn(e);
  }
};
var worker_default = {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (url.pathname === "/sitemap.xml") return sitemap(env, url);
    if (req.method !== "GET" && req.method !== "HEAD") return env.ASSETS.fetch(req);
    let m = null;
    try {
      m = await describe(env, url);
    } catch (e) {
      m = null;
    }
    if (m && m.redirect) return Response.redirect(url.origin + m.redirect + url.search, 301);
    const shell = await env.ASSETS.fetch(new Request(url.origin + "/", req));
    if (!m) return shell;
    const status = m.status || 200, canon = url.origin + (m.canonical || url.pathname.replace(/\/+$/, "") || "/");
    let rw = new HTMLRewriter();
    if (m.title) {
      rw = rw.on("title", new Set_((e) => e.setInnerContent(m.title))).on('meta[property="og:title"]', new Set_((e) => e.setAttribute("content", m.title.replace(/ \| Regelbuch$/, ""))));
    }
    if (m.description) {
      rw = rw.on('meta[name="description"]', new Set_((e) => e.setAttribute("content", m.description))).on('meta[property="og:description"]', new Set_((e) => e.setAttribute("content", m.description)));
    }
    rw = rw.on('link[rel="canonical"]', new Set_((e) => e.setAttribute("href", canon))).on('meta[property="og:url"]', new Set_((e) => e.setAttribute("content", canon))).on("head", new Set_((e) => {
      if (status !== 200 || m.noindex) e.append('<meta name="robots" content="noindex">', { html: true });
      if (m.crumbs && m.crumbs.length > 1) e.append(`<script type="application/ld+json">${JSON.stringify({ "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: m.crumbs.map(([name, p], i) => ({ "@type": "ListItem", position: i + 1, name, item: url.origin + p })) }).replace(/</g, "\\u003c")}<\/script>`, { html: true });
    }));
    if (m.h1) rw = rw.on("main#view", new Set_((e) => e.setInnerContent(
      `<article class="ssr">${m.kicker ? `<div class="kicker">${esc2(m.kicker)}</div>` : ""}<h1>${esc2(m.h1)}</h1>${m.lead ? `<p class="lead">${esc2(m.lead)}</p>` : ""}${m.description ? `<p class="sub">${esc2(m.description)}</p>` : ""}</article>`,
      { html: true }
    )));
    const out = rw.transform(shell);
    const h = new Headers(out.headers);
    h.set("cache-control", "public, max-age=0, must-revalidate");
    h.delete("content-length");
    return new Response(out.body, { status, headers: h });
  }
};

// ../.npm/_npx/32026684e21afda6/node_modules/wrangler/templates/middleware/middleware-ensure-req-body-drained.ts
var drainBody = /* @__PURE__ */ __name(async (request, env, _ctx, middlewareCtx) => {
  try {
    return await middlewareCtx.next(request, env);
  } finally {
    try {
      if (request.body !== null && !request.bodyUsed) {
        const reader = request.body.getReader();
        while (!(await reader.read()).done) {
        }
      }
    } catch (e) {
      console.error("Failed to drain the unused request body.", e);
    }
  }
}, "drainBody");
var middleware_ensure_req_body_drained_default = drainBody;

// ../.npm/_npx/32026684e21afda6/node_modules/wrangler/templates/middleware/middleware-miniflare3-json-error.ts
function reduceError(e) {
  return {
    name: e?.name,
    message: e?.message ?? String(e),
    stack: e?.stack,
    cause: e?.cause === void 0 ? void 0 : reduceError(e.cause)
  };
}
__name(reduceError, "reduceError");
var jsonError = /* @__PURE__ */ __name(async (request, env, _ctx, middlewareCtx) => {
  try {
    return await middlewareCtx.next(request, env);
  } catch (e) {
    const error = reduceError(e);
    const body = JSON.stringify(error);
    const headers = {
      "Content-Type": "application/json",
      "MF-Experimental-Error-Stack": "true"
    };
    const encoded = encodeURIComponent(body);
    if (encoded.length <= 8192) {
      headers["MF-Experimental-Error-Stack-Payload"] = encoded;
    }
    return new Response(body, { status: 500, headers });
  }
}, "jsonError");
var middleware_miniflare3_json_error_default = jsonError;

// .wrangler/tmp/bundle-VeniXK/middleware-insertion-facade.js
var __INTERNAL_WRANGLER_MIDDLEWARE__ = [
  middleware_ensure_req_body_drained_default,
  middleware_miniflare3_json_error_default
];
var middleware_insertion_facade_default = worker_default;

// ../.npm/_npx/32026684e21afda6/node_modules/wrangler/templates/middleware/common.ts
var __facade_middleware__ = [];
function __facade_register__(...args) {
  __facade_middleware__.push(...args.flat());
}
__name(__facade_register__, "__facade_register__");
function __facade_invokeChain__(request, env, ctx, dispatch, middlewareChain) {
  const [head, ...tail] = middlewareChain;
  const middlewareCtx = {
    dispatch,
    next(newRequest, newEnv) {
      return __facade_invokeChain__(newRequest, newEnv, ctx, dispatch, tail);
    }
  };
  return head(request, env, ctx, middlewareCtx);
}
__name(__facade_invokeChain__, "__facade_invokeChain__");
function __facade_invoke__(request, env, ctx, dispatch, finalMiddleware) {
  return __facade_invokeChain__(request, env, ctx, dispatch, [
    ...__facade_middleware__,
    finalMiddleware
  ]);
}
__name(__facade_invoke__, "__facade_invoke__");

// .wrangler/tmp/bundle-VeniXK/middleware-loader.entry.ts
var __Facade_ScheduledController__ = class ___Facade_ScheduledController__ {
  constructor(scheduledTime, cron, noRetry) {
    this.scheduledTime = scheduledTime;
    this.cron = cron;
    this.#noRetry = noRetry;
  }
  scheduledTime;
  cron;
  static {
    __name(this, "__Facade_ScheduledController__");
  }
  #noRetry;
  noRetry() {
    if (!(this instanceof ___Facade_ScheduledController__)) {
      throw new TypeError("Illegal invocation");
    }
    this.#noRetry();
  }
};
function wrapExportedHandler(worker) {
  if (__INTERNAL_WRANGLER_MIDDLEWARE__ === void 0 || __INTERNAL_WRANGLER_MIDDLEWARE__.length === 0) {
    return worker;
  }
  for (const middleware of __INTERNAL_WRANGLER_MIDDLEWARE__) {
    __facade_register__(middleware);
  }
  const fetchDispatcher = /* @__PURE__ */ __name(function(request, env, ctx) {
    if (worker.fetch === void 0) {
      throw new Error("Handler does not export a fetch() function.");
    }
    return worker.fetch(request, env, ctx);
  }, "fetchDispatcher");
  return {
    ...worker,
    fetch(request, env, ctx) {
      const dispatcher = /* @__PURE__ */ __name(function(type, init) {
        if (type === "scheduled" && worker.scheduled !== void 0) {
          const controller = new __Facade_ScheduledController__(
            Date.now(),
            init.cron ?? "",
            () => {
            }
          );
          return worker.scheduled(controller, env, ctx);
        }
      }, "dispatcher");
      return __facade_invoke__(request, env, ctx, dispatcher, fetchDispatcher);
    }
  };
}
__name(wrapExportedHandler, "wrapExportedHandler");
function wrapWorkerEntrypoint(klass) {
  if (__INTERNAL_WRANGLER_MIDDLEWARE__ === void 0 || __INTERNAL_WRANGLER_MIDDLEWARE__.length === 0) {
    return klass;
  }
  for (const middleware of __INTERNAL_WRANGLER_MIDDLEWARE__) {
    __facade_register__(middleware);
  }
  return class extends klass {
    #fetchDispatcher = /* @__PURE__ */ __name((request, env, ctx) => {
      this.env = env;
      this.ctx = ctx;
      if (super.fetch === void 0) {
        throw new Error("Entrypoint class does not define a fetch() function.");
      }
      return super.fetch(request);
    }, "#fetchDispatcher");
    #dispatcher = /* @__PURE__ */ __name((type, init) => {
      if (type === "scheduled" && super.scheduled !== void 0) {
        const controller = new __Facade_ScheduledController__(
          Date.now(),
          init.cron ?? "",
          () => {
          }
        );
        return super.scheduled(controller);
      }
    }, "#dispatcher");
    fetch(request) {
      return __facade_invoke__(
        request,
        this.env,
        this.ctx,
        this.#dispatcher,
        this.#fetchDispatcher
      );
    }
  };
}
__name(wrapWorkerEntrypoint, "wrapWorkerEntrypoint");
var WRAPPED_ENTRY;
if (typeof middleware_insertion_facade_default === "object") {
  WRAPPED_ENTRY = wrapExportedHandler(middleware_insertion_facade_default);
} else if (typeof middleware_insertion_facade_default === "function") {
  WRAPPED_ENTRY = wrapWorkerEntrypoint(middleware_insertion_facade_default);
}
var middleware_loader_entry_default = WRAPPED_ENTRY;
export {
  __INTERNAL_WRANGLER_MIDDLEWARE__,
  middleware_loader_entry_default as default
};
//# sourceMappingURL=index.js.map
