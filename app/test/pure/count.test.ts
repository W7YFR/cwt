/* Which browsers send visit counts, and what one count's address holds. */

import { describe, expect, it } from "vitest";
import { COUNT_URL, countAddress, counts, type Where } from "@/io/count";
import { keyName } from "@/io/usage";

const SITE: Where = { dev: false, host: "w7yfr.github.io", webdriver: false, gpc: false, dnt: null };

describe("whether a browser counts", () => {
  it("counts on the site", () => {
    expect(counts(SITE)).toBe(true);
  });

  it("does not count on the dev server, a local address or with no host", () => {
    expect(counts({ ...SITE, dev: true })).toBe(false);
    for (const host of ["localhost", "127.0.0.1", "192.168.1.20", "10.0.0.5", "172.20.1.1", "0.0.0.0", "[::1]", ""]) {
      expect(counts({ ...SITE, host }), host).toBe(false);
    }
  });

  it("does not count in a browser a program drives", () => {
    expect(counts({ ...SITE, webdriver: true })).toBe(false);
  });

  it("does not count when the browser asks sites not to track it", () => {
    expect(counts({ ...SITE, gpc: true })).toBe(false);
    expect(counts({ ...SITE, dnt: "1" })).toBe(false);
    expect(counts({ ...SITE, dnt: "0" })).toBe(true);
  });
});

describe("a count's address", () => {
  it("goes to the counter with the path, and nothing else of the page", () => {
    const url = new URL(countAddress("/cwt/qso", false, "", 1440));
    expect(url.origin + url.pathname).toBe(COUNT_URL);
    expect([...url.searchParams.keys()].sort()).toEqual(["p", "rnd", "s"]);
    expect(url.searchParams.get("p")).toBe("/cwt/qso");
    expect(url.searchParams.get("s")).toBe("1440");
  });

  it("marks an event, and carries a referrer and a width only when given them", () => {
    const url = new URL(countAddress("cwt/rag-chew-on", true, "https://www.youtube.com", 0));
    expect(url.searchParams.get("e")).toBe("true");
    expect(url.searchParams.get("r")).toBe("https://www.youtube.com");
    expect(url.searchParams.has("s")).toBe(false);
  });
});

describe("the key a Vail adapter keyer counts as", () => {
  it("is a straight key, a bug or a paddle by program, and none when no keyer is set", () => {
    expect(keyName(1)).toBe("key-straight");
    expect(keyName(2)).toBe("key-bug");
    expect(keyName(3)).toBe("key-bug");
    for (const p of [4, 5, 6, 7, 8, 9]) expect(keyName(p)).toBe("key-paddle");
    expect(keyName(undefined)).toBeNull();
  });
});
