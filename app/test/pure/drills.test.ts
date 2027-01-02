import { describe, expect, it } from "vitest";
import {
  CUSTOM,
  DRILLS,
  SLOTS,
  customDrills,
  drillProblems,
  fillDrill,
  fillDrills,
  groupDrills,
  normalizeDrill,
  slotsOf,
} from "@/drills";
import { EMPTY_USER, type UserInfo } from "@/io/storage";
import { CHAR_TO_MORSE, normalizeMessage, tokenize } from "@/morse";

const USER: UserInfo = {
  name: "ROB",
  callsign: "W7YFR",
  age: "42",
  yearLicensed: "2024",
  cwopsNumber: "",
  qthCity: "PORTLAND",
  qthRegionShort: "OR",
  qthRegionLong: "OREGON",
  antenna: "EFHW",
  rigManufacturer: "YAESU",
  rigModel: "FT-710",
  rigPower: "100",
};

describe("the drill catalog", () => {
  it("has unique ids", () => {
    const ids = DRILLS.map((d) => d.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  /* A playlist names its drills by id, and so do links to one. A new drill goes
     at the end of its section, so that every id keeps its text. */
  it("keeps the text of every drill a playlist names", () => {
    const text = (id: string) => DRILLS.find((d) => d.id === `daily-sending/${id}`)?.text;
    expect(text("warm-up/1")).toBe("EEEEE TTTTT IIIII MMMMM SSSSS OOOOO HHHHH 00000 55555");
    expect(text("warm-up/2")).toBe("AAAAA NNNNN UUUUU DDDDD VVVVV BBBBB 44444 66666");
    expect(text("warm-up/3")).toBe("ABCDEF GHIJK LMNOP QRSTU VWXYZ 12345 67890 / , . ?");
    expect(text("warm-up/4")).toBe("THE QUICK BROWN FOX JUMPED OVER THE LAZY DOGS BACK 70364 51289");
    expect(text("drill/1")).toBe("THE QUICK BROWN FOX JUMPED OVER THE LAZY DOGS BACK 70364 51289");
    expect(text("drill/2")).toBe("BENS BEST BENT WIRE/5");
    expect(text("drill/3")).toMatch(/^\/\/\/\/\/ ,,,,, \.{5} \?{5} (<SK>){5} (<AR>){5} (<BT>){5}$/);
    expect(text("exercise/1")).toBe("AAAAA BBBBB CCCCC DDDDD EEEEE FFFFF GGGGG HHHHH IIIII JJJJJ");
    expect(text("exercise/2")).toBe("KKKKK LLLLL MMMMM NNNNN OOOOO PPPPP QQQQQ RRRRR");
    expect(text("exercise/3")).toBe("SSSSS TTTTT UUUUU VVVVV WWWWW XXXXX YYYYY ZZZZZ");
    expect(text("exercise/4")).toBe("11111 22222 33333 44444 55555 66666 77777 88888 99999 00000");
  });

  it("uses only slots that read a user detail", () => {
    for (const d of DRILLS) {
      for (const slot of slotsOf(d.text)) expect(Object.keys(SLOTS), d.id).toContain(slot);
    }
  });

  it("fills every slot once the details are set", () => {
    for (const d of fillDrills(DRILLS, USER)) {
      expect(d.missing ?? [], d.id).toEqual([]);
      expect(d.text, d.id).not.toMatch(/[{}[\]]/);
    }
  });

  it("stores each text the way the dialog hands it over", () => {
    for (const d of fillDrills(DRILLS, USER)) expect(d.text).toBe(normalizeMessage(d.text));
  });

  it("holds only symbols that have a keying", () => {
    for (const d of fillDrills(DRILLS, USER)) {
      const missing = tokenize(d.text).filter((t) => t !== " " && !(t in CHAR_TO_MORSE));
      expect(missing, d.id).toEqual([]);
    }
  });

  it("groups by path in catalog order", () => {
    const groups = groupDrills(DRILLS);
    expect(groups.map((g) => g.name)).toEqual(["Daily Sending", "QSO", "Pangrams"]);
    expect(groups[0]!.sections.map((s) => s.name)).toEqual(["Warm Up", "Exercise", "Drill"]);
    expect(groups[1]!.sections.map((s) => s.name)).toEqual(["CQ", "Name & QTH", "Exchange"]);
    expect(groups[2]!.sections.map((s) => s.name)).toEqual(["Short", "Medium", "Long"]);
    expect(groups.flatMap((g) => g.sections.flatMap((s) => s.drills))).toEqual(DRILLS);
  });
});

describe("the pangrams", () => {
  const pangrams = DRILLS.filter((d) => d.path[0] === "Pangrams");

  it("holds all of them, short to long", () => {
    expect(pangrams).toHaveLength(36);
    expect(pangrams[0]!.text).toBe("SPHINX OF BLACK QUARTZ, JUDGE MY VOW");
  });

  it("uses every letter in each", () => {
    for (const d of pangrams) {
      expect(new Set(d.text.replace(/[^A-Z]/g, "")).size, d.text).toBe(26);
    }
  });
});

describe("the alphabet and numbers warm-up", () => {
  const drill = DRILLS.find((d) => d.id === "daily-sending/warm-up/5")!;

  it("sits in the daily warm-up", () => {
    expect(drill.path).toEqual(["Daily Sending", "Warm Up"]);
  });

  it("sends each letter, then each number, three times as its own group", () => {
    const groups = drill.text.split(" ");
    expect(groups).toHaveLength(36);
    expect(groups[0]).toBe("AAA");
    expect(groups[25]).toBe("ZZZ");
    expect(groups.slice(26)).toEqual(
      ["111", "222", "333", "444", "555", "666", "777", "888", "999", "000"],
    );
  });
});

describe("filling a drill", () => {
  const drill = { id: "t", path: ["G", "S"] as const, text: "NAME IS {name} {name} <BT> QTH HR {region_short}" };

  it("puts the user's details in its slots", () => {
    expect(fillDrill(drill, USER)).toMatchObject({
      text: "NAME IS ROB ROB <BT> QTH HR OR",
      missing: [],
    });
  });

  it("names the slots that have no value, once each", () => {
    const got = fillDrill(drill, { ...EMPTY_USER, name: "ROB" });
    expect(got.text).toBe("NAME IS ROB ROB <BT> QTH HR [REGION_SHORT]");
    expect(got.missing).toEqual(["region_short"]);
  });

  it("treats a value of only spaces as no value", () => {
    expect(fillDrill(drill, { ...USER, name: "  " }).missing).toEqual(["name"]);
  });

  it("collapses the spaces a multi-word value leaves", () => {
    expect(fillDrill(drill, { ...USER, qthRegionShort: " NEW  SOUTH WALES " }).text).toBe(
      "NAME IS ROB ROB <BT> QTH HR NEW SOUTH WALES",
    );
  });

  it("inserts a value literally, with no replacement patterns or second pass", () => {
    // `$&` and `$1` are String.replace patterns; a slot inside a value is text.
    const got = fillDrill(drill, { ...USER, name: "$&$1", qthRegionShort: "{name}" });
    expect(got.text).toBe("NAME IS $&$1 $&$1 <BT> QTH HR {name}");
  });

  it("hands back a drill with no slots unchanged", () => {
    const plain = DRILLS[0]!;
    expect(fillDrill(plain, EMPTY_USER)).toBe(plain);
  });
});

describe("custom drills", () => {
  it("normalize like the catalog, with slot names in lower case", () => {
    expect(normalizeDrill("  name is {NAME}\t{name}  <bt> ")).toBe("NAME IS {name} {name} <BT>");
  });

  it("turn each line break, or a typed break, into one break between words", () => {
    expect(normalizeDrill("\ncq de k7abc k\r\n\n\nk7abc de {callsign}|tu \n")).toBe(
      "CQ DE K7ABC K | K7ABC DE {callsign} | TU",
    );
  });

  it("accept a break as a symbol", () => {
    expect(drillProblems("CQ K | DE K")).toEqual([]);
  });

  it("have no problems when every slot and symbol is known", () => {
    expect(drillProblems("CQ DE {callsign} <SK> 73?")).toEqual([]);
  });

  it("name each unknown slot and each symbol with no Morse, once", () => {
    expect(drillProblems("HI {nmae} # # {")).toEqual([
      "{nmae} is not a slot.",
      "# has no Morse.",
      "{ has no Morse.",
    ]);
  });

  it("group after the catalog under Custom, with one unnamed section", () => {
    const custom = customDrills([{ id: "custom/a", text: "AAA" }]);
    const groups = groupDrills([...DRILLS, ...custom]);
    expect(groups.at(-1)).toEqual({ name: CUSTOM, sections: [{ name: "", drills: custom }] });
  });
});

describe("the combined drills", () => {
  const texts = (prefix: string, n: number) =>
    Array.from({ length: n }, (_, i) => DRILLS.find((d) => d.id === `${prefix}/${i + 1}`)!.text);

  it("end the warm-up with the first four warm-ups, a break between each", () => {
    const combined = DRILLS.find((d) => d.id === "daily-sending/warm-up/6")!;
    expect(combined.text).toBe(texts("daily-sending/warm-up", 4).join(" | "));
  });

  it("end the exercises with all four exercises, a break between each", () => {
    const combined = DRILLS.find((d) => d.id === "daily-sending/exercise/5")!;
    expect(combined.text).toBe(texts("daily-sending/exercise", 4).join(" | "));
  });
});
