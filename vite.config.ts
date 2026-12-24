import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath, URL } from "node:url";
/* From vitest rather than vite: the `test` key below is vitest's, and only
   vitest's defineConfig knows the type of it. */
import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import type { Plugin } from "vite";
/* The provider is a package rather than a string: vitest moved each browser
   driver out into its own, so naming one in the config is also what pulls it
   in. */
import { playwright } from "@vitest/browser-playwright";

/* Three test tiers, because the app has three kinds of code and only the first
   kind is cheap to test:

     *.test.ts          pure. No DOM, no Web Audio, no environment at all —
                        just functions over typed arrays and plain objects.
                        Most of the value lives here and it runs in
                        milliseconds.
     *.dom.test.tsx     React against jsdom: controls, markup, wiring.
     *.browser.test.ts  real Chromium. jsdom has no canvas (getContext returns
                        null) and no Web Audio whatsoever, so anything touching
                        those cannot be faked into meaning anything.

   The tier is chosen by filename rather than by directory, so a module can
   have a pure test for its math and a browser test for its rendering without
   being split in two.

   `npm test` runs pure + dom, because those need no browser download. The
   browser tier is `npm run test:browser` and needs `npx playwright install
   chromium` once. */
/* The dev server's own socket, through the app's CSP.
 *
 * index.html lets the page connect only to the visit counter and the rag chew model's download
 * hosts, and the policy says so rather than leaving it to be inferred. That
 * is true of the app and false of the dev server, whose hot-update channel is a
 * WebSocket to localhost: the browser blocks it, the client logs "connecting"
 * forever, and every edit sits on the server until the page is reloaded by
 * hand. It reads exactly like hot reloading having been turned off.
 *
 * So the loosening lives here rather than in the HTML, and `apply: "serve"`
 * is the whole point of it: the built page keeps the policy it was written
 * with, and no shipped byte knows this plugin exists. */
function devCsp(): Plugin {
  // The dev server's own origin and socket, before the counter and the model's hosts.
  const OPEN = "connect-src 'self' ws: wss:";
  /* The tag first, the directive inside it second. The prose above the tag
     quotes the directive it is explaining, so a pattern loose enough to find
     `connect-src` anywhere in the page finds the comment instead — and
     rewriting THAT swallowed the tag into the comment, which switched the
     whole policy off in dev while looking like it had done the small thing.
     The policy is full of single quotes, so the tag is matched as a tag rather
     than by trying to spell an attribute value that contains them. */
  const META = /<meta[^>]*http-equiv=["']Content-Security-Policy["'][^>]*>/i;
  return {
    name: "dev-csp",
    apply: "serve",
    transformIndexHtml(html) {
      const tag = html.match(META)?.[0];
      // A page with no policy at all is not the app's — the test runner serves
      // its own — and has nothing to loosen. Not a problem, so not a warning.
      if (!tag) return html;
      if (!/connect-src/.test(tag)) {
        // A policy that no longer names the directive, on the other hand, is
        // this plugin quietly doing nothing. Silence there would be a dev
        // server that mysteriously stops hot-reloading again.
        console.warn("[dev-csp] no connect-src in the page policy — HMR may be blocked");
        return html;
      }
      return html.replace(
        tag,
        tag.replace(/connect-src([^;"]*)/, (_, hosts: string) => `${OPEN}${hosts.replace(/\s*'none'/, "")}`),
      );
    },
  };
}

/* A green icon in dev, so a dev tab is not taken for the site.
 *
 * The dev server sends favicon.svg with its blue lettering green, the app's
 * --ok. The page links the SVG only, under a new address, so the browser
 * neither picks the blue .ico nor shows an icon it has cached. Serve-time
 * only: the build ships the blue icon as it is. */
function devIcon(): Plugin {
  const BLUE = "#6aa9ff";
  const GREEN = "#3fb950";
  const file = fileURLToPath(new URL("./app/public/favicon.svg", import.meta.url));
  return {
    name: "dev-icon",
    apply: "serve",
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if (!req.url?.split("?")[0]!.endsWith("/favicon.svg")) return next();
        const svg = readFileSync(file, "utf8");
        if (!svg.includes(BLUE)) console.warn("[dev-icon] no blue in favicon.svg — the dev icon is not green");
        res.setHeader("Content-Type", "image/svg+xml");
        res.setHeader("Cache-Control", "no-store");
        res.end(svg.replaceAll(BLUE, GREEN));
      });
    },
    transformIndexHtml(html) {
      return html
        .replace(/<link rel="icon" href="favicon\.ico"[^>]*>\n?/, "")
        .replace(/<link rel="apple-touch-icon"[^>]*>\n?/, "")
        .replace('href="favicon.svg"', 'href="favicon.svg?dev"');
    },
  };
}

/* https for the dev server, when there is a certificate to do it with.
 *
 * Only a phone needs this. The microphone is offered to secure contexts only,
 * and a device on the LAN reaches this machine by address rather than as
 * localhost — so without a certificate `navigator.mediaDevices` is simply
 * absent there, which reads as a browser that cannot record rather than as the
 * rule it is. `npm run dev:device` issues one; see `scripts/devcert.mjs`.
 *
 * Conditional on the files rather than on a flag, so the ordinary `make dev`
 * is untouched on a machine that has never run that script, and nothing has to
 * be remembered on a machine that has. Serve-time only either way: the build
 * has no server in it. */
/* Spread into `server` rather than assigned, because an explicit
   `https: undefined` is not the same as no `https` key at all — the config is
   typed under `exactOptionalPropertyTypes`, which is the setting saying so. */
function devHttps(): { https?: { cert: Buffer; key: Buffer } } {
  const cert = fileURLToPath(new URL("./.devcert/cert.pem", import.meta.url));
  const key = fileURLToPath(new URL("./.devcert/key.pem", import.meta.url));
  if (!existsSync(cert) || !existsSync(key)) return {};
  return { https: { cert: readFileSync(cert), key: readFileSync(key) } };
}

export default defineConfig({
  root: "app",
  // Relative, so the build works at the domain root or under any subpath —
  // one page, no router, nothing to resolve against wrongly.
  base: "./",
  plugins: [react(), devCsp(), devIcon()],
  server: {
    /* The port is named rather than left to drift, because it is written on
       the certificate's address in the instructions and in the Makefile's
       help. A dev server that quietly moves to 5174 when 5173 is busy would
       be a URL that no longer matches either. */
    port: 5173,
    strictPort: true,
    ...devHttps(),
    fs: {
      /* What the dev server is allowed to read off the disk and hand out.
         
         Vite's default is the whole workspace — which it finds by walking up
         from the root looking for a package.json, landing on the repository.
         That is the right default for a server on localhost and the wrong one
         for `make dev-device`, which puts this on the LAN on purpose: anything
         under the repository root is then readable by anything on the network.
         The certificate and its key are already covered by Vite's own `deny`,
         which refuses a .crt or a .pem anywhere; this is the rest of it.
         
         Absolute, because a relative entry here is resolved against the
         *project root* — which is `app/` — so "app" would name `app/app` and
         quietly allow nothing at all.
         
         Three entries rather than one, because the app does not live entirely
         in `app/`: the packages it imports are in the repository's own
         `node_modules`, and `build-info.ts` reads the version out of the root
         `package.json`, which is the one place the version lives. Narrowing to
         `app/` alone serves a white page and a 403 in the console. */
      allow: [
        fileURLToPath(new URL("./app", import.meta.url)),
        fileURLToPath(new URL("./node_modules", import.meta.url)),
        fileURLToPath(new URL("./package.json", import.meta.url)),
      ],
    },
  },
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./app/src", import.meta.url)),
    },
  },
  build: {
    outDir: "../dist",
    emptyOutDir: true,
    target: "es2022",
    // Off: the site is public and the source is on GitHub, so shipping .map
    // files next to the bundle adds weight without adding anything readable
    // that a reader could not already get from the repo.
    sourcemap: false,
  },
  test: {
    globals: true,
    projects: [
      {
        extends: true,
        test: {
          name: "pure",
          environment: "node",
          include: ["src/**/*.test.ts", "test/pure/**/*.test.ts"],
          exclude: ["src/**/*.dom.test.*", "src/**/*.browser.test.ts"],
        },
      },
      {
        extends: true,
        test: {
          name: "dom",
          environment: "jsdom",
          setupFiles: ["./test/setup-dom.ts"],
          include: ["src/**/*.dom.test.{ts,tsx}", "test/dom/**/*.test.{ts,tsx}"],
        },
      },
      {
        extends: true,
        test: {
          name: "browser",
          setupFiles: ["./test/setup-browser.ts"],
          include: ["src/**/*.browser.test.ts", "test/browser/**/*.test.ts"],
          browser: {
            enabled: true,
            /* The microphone granted up front, because otherwise this tier
               boots into the one screen that exists to ask for it. A fresh
               Chromium answers the permission query with "prompt", the landing
               page correctly offers "Grant Mic Access" instead of a record
               button, and every test that used the record button as its way of
               saying "we are on the landing screen" fails for a reason that has
               nothing to do with what it was testing.

               Granted is also the honest setting: it is the state the app
               spends all of its life in. The screen before it is covered in the
               dom tier, where the browser can be made to withhold the names on
               purpose. */
            provider: playwright({
              contextOptions: { permissions: ["microphone"] },
              /* Headless Chromium hides scrollbars. The app keeps a gutter
                 for one, and a popover can run into that gutter, so the
                 tests see the scrollbar the app is used with. */
              /* Muted: the pages still play, but not through the speakers of
                 the computer that runs the tests. */
              launchOptions: { ignoreDefaultArgs: ["--hide-scrollbars"], args: ["--mute-audio"] },
            }),
            headless: true,
            instances: [{ browser: "chromium" }],
          },
        },
      },
    ],
  },
});
