/* The terms page and its version. An edit to the terms without a raise of
 * TERMS_VERSION would leave each agreement standing for terms nobody agreed
 * to. Each version's pages have their hashes here, so that edit fails. An
 * edit that changes nothing the rag chew asks you to accept keeps the version:
 * its hash joins that version's list. */

import { describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { TERMS_VERSION } from "@/terms";

/** The SHA-256 of each `app/public/terms.html` at each terms version. */
const HASHES: Record<number, readonly string[]> = {
  1: [
    "8e7a4b6103bd0a4b5fee7e9ac12bd7ef41eb65cda511a419bbf0a009d4b808e7",
    // The privacy section moves to privacy.html, and sections 1 and 2 name the Vail adapter.
    "2d4ed6b444b26b202d19e29d7e0c5ed5a51474d28e17027188adea8558ea573b",
  ],
};

describe("the terms", () => {
  it("raise TERMS_VERSION with each change to terms.html", () => {
    const page = readFileSync(fileURLToPath(new URL("../../public/terms.html", import.meta.url)));
    const hash = createHash("sha256").update(page).digest("hex");
    expect(hash, `terms.html changed: raise TERMS_VERSION in app/src/terms.ts and add ${TERMS_VERSION + 1}: ["${hash}"] here, or add "${hash}" to ${TERMS_VERSION} when nothing you accept changed`).toBeOneOf(HASHES[TERMS_VERSION] ?? []);
  });
});
