import { describe, expect, it } from "vitest";

import { Priorities } from "@/api/domain/task";
import type { FilterAst } from "@/filter/ast";
import { matchesName } from "@/filter/namePattern";
import { parseFilter } from "@/filter/parse";

const parse = (text: string): FilterAst => {
  const result = parseFilter(text);
  if ("error" in result) {
    throw new Error(`unexpected parse error: ${result.error.message}`);
  }
  return result.ast;
};

const p = (n: 1 | 2 | 3 | 4): FilterAst => ({
  kind: "term",
  term: {
    kind: "priority",
    priority: [Priorities.P1, Priorities.P2, Priorities.P3, Priorities.P4][n - 1],
  },
});

describe("parseFilter operators", () => {
  it("binds & tighter than |", () => {
    expect(parse("p1 | p2 & p3")).toEqual({
      kind: "or",
      left: p(1),
      right: { kind: "and", left: p(2), right: p(3) },
    });
  });

  it("binds ! tighter than &", () => {
    expect(parse("!p1 & p2")).toEqual({
      kind: "and",
      left: { kind: "not", operand: p(1) },
      right: p(2),
    });
  });

  it("lets parentheses override precedence", () => {
    expect(parse("(p1 | p2) & p3")).toEqual({
      kind: "and",
      left: { kind: "or", left: p(1), right: p(2) },
      right: p(3),
    });
  });

  it("associates left", () => {
    expect(parse("p1 | p2 | p3")).toEqual({
      kind: "or",
      left: { kind: "or", left: p(1), right: p(2) },
      right: p(3),
    });
  });

  it("parses without whitespace", () => {
    expect(parse("!(p1|p2)&p3")).toEqual({
      kind: "and",
      left: { kind: "not", operand: { kind: "or", left: p(1), right: p(2) } },
      right: p(3),
    });
  });

  it("combines all three operators", () => {
    expect(parse("!p1 | p2 & p3")).toEqual({
      kind: "or",
      left: { kind: "not", operand: p(1) },
      right: { kind: "and", left: p(2), right: p(3) },
    });
  });

  it("allows nested negation", () => {
    expect(parse("!!p1")).toEqual({ kind: "not", operand: { kind: "not", operand: p(1) } });
  });
});

describe("parseFilter keyword terms", () => {
  it("returns a fresh term on each parse", () => {
    expect(parse("subtask")).not.toBe(parse("subtask"));
    const first = parse("subtask");
    const second = parse("subtask");
    if (first.kind !== "term" || second.kind !== "term") {
      throw new Error("expected terms");
    }
    expect(first.term).not.toBe(second.term);
  });
});

describe("parseFilter terms", () => {
  const term = (text: string) => {
    const ast = parse(text);
    if (ast.kind !== "term") {
      throw new Error(`expected a term, got ${ast.kind}`);
    }
    return ast.term;
  };

  it.each([
    ["p1", Priorities.P1],
    ["P2", Priorities.P2],
    ["p3", Priorities.P3],
    ["p4", Priorities.P4],
    ["no priority", Priorities.P4],
    ["No   Priority", Priorities.P4],
  ])("parses %s as a priority", (text, priority) => {
    expect(term(text)).toEqual({ kind: "priority", priority });
  });

  it.each([
    ["no labels", "noLabels"],
    ["subtask", "subtask"],
    ["view all", "viewAll"],
    ["uncompletable", "uncompletable"],
  ])("parses %s", (text, kind) => {
    expect(term(text)).toEqual({ kind });
  });

  it("distinguishes # from ##", () => {
    expect(term("#Work")).toMatchObject({ kind: "project", includeSubprojects: false });
    expect(term("##Work")).toMatchObject({ kind: "project", includeSubprojects: true });
  });

  it("treats @ and % as label queries", () => {
    expect(term("@home")).toEqual(term("%home"));
    expect(term("@home")).toMatchObject({ kind: "label" });
  });

  it("splits search words and lowercases them", () => {
    expect(term("search:  Send   Email ")).toEqual({ kind: "search", words: ["send", "email"] });
  });

  describe("name patterns", () => {
    const pattern = (text: string) => {
      const parsed = term(text);
      if (!("name" in parsed)) {
        throw new Error(`expected a named term, got ${parsed.kind}`);
      }
      return parsed.name;
    };

    it("matches whole names case-insensitively", () => {
      const name = pattern("#Work");
      expect(matchesName(name, "work")).toBe(true);
      expect(matchesName(name, "Artwork")).toBe(false);
      expect(matchesName(name, "Workshop")).toBe(false);
    });

    it("keeps unescaped spaces and trims around the name", () => {
      const name = pattern("##Design team  ");
      expect(matchesName(name, "Design team")).toBe(true);
    });

    it.each([
      ["%home*", "homework", true],
      ["%home*", "home", true],
      ["%home*", "myhome", false],
      ["#*Work", "Network", true],
      ["#*Work", "Workshop", false],
      ["/*Work*", "Homework club", true],
      ["#Welcome *", "Welcome 👋", true],
    ])("%s against %s is %s", (text, name, expected) => {
      expect(matchesName(pattern(text), name)).toBe(expected);
    });

    it("treats an escaped * literally", () => {
      const name = pattern("#Star\\*");
      expect(matchesName(name, "Star*")).toBe(true);
      expect(matchesName(name, "Stars")).toBe(false);
    });

    it.each([
      ["#One \\& Two", "One & Two"],
      ["#Shopping\\ list", "Shopping list"],
      ["#a\\(b\\)", "a(b)"],
      ["#Back\\\\slash", "Back\\slash"],
      ["#Comma\\, here", "Comma, here"],
      ["#Pipe\\|", "Pipe|"],
      ["#Trailing\\ ", "Trailing "],
    ])("unescapes %s", (text, name) => {
      expect(matchesName(pattern(text), name)).toBe(true);
    });

    it("keeps the written name with escapes resolved", () => {
      expect(pattern("#One \\& *Two").source).toBe("One & *Two");
    });

    it("ignores whitespace between the sigil and the name", () => {
      expect(pattern("#  Work").source).toBe("Work");
    });

    it("keeps unicode names intact", () => {
      expect(matchesName(pattern("#Café 👋"), "café 👋")).toBe(true);
      expect(matchesName(pattern("#\\👋*"), "👋 Welcome")).toBe(true);
    });

    it.each([
      ["#*", "", true],
      ["#*", "anything", true],
      ["#a*a", "a", false],
      ["#a*a", "aa", true],
      ["#*ab*ab*", "abab", true],
      ["#*ab*ab*", "aba", false],
      ["#a**b", "ab", true],
      ["#x*y*z", "xzyz", true],
      ["#x*y*z", "xzzy", false],
    ])("wildcard %s against '%s' is %s", (text, name, expected) => {
      expect(matchesName(pattern(text), name)).toBe(expected);
    });

    it("rejects a long near-miss against many wildcards", () => {
      const name = pattern(`@${"*a".repeat(50)}*b`);
      expect(matchesName(name, "a".repeat(10_000))).toBe(false);
      expect(matchesName(name, `${"a".repeat(10_000)}b`)).toBe(true);
    });

    it("treats regex metacharacters literally", () => {
      const name = pattern("#a.b+c");
      expect(matchesName(name, "a.b+c")).toBe(true);
      expect(matchesName(name, "axbbc")).toBe(false);
    });

    it("does not treat a mid-name ! as negation", () => {
      expect(matchesName(pattern("#Hello!"), "Hello!")).toBe(true);
    });
  });
});

describe("parseFilter errors", () => {
  it.each([
    { text: "", message: "expected a filter term", position: 0 },
    { text: "p1 &", message: "expected a filter term", position: 4 },
    { text: "p1 & | p2", message: "expected a filter term", position: 5 },
    { text: "| p1", message: "expected a filter term", position: 0 },
    { text: "!", message: "expected a filter term", position: 1 },
    { text: "()", message: "expected a filter term", position: 1 },
    { text: "(p1 | p2", message: "unclosed parenthesis", position: 0 },
    { text: "p1 & ((p2)", message: "unclosed parenthesis", position: 5 },
    { text: "p1)", message: "unexpected closing parenthesis", position: 2 },
    { text: "p1 (p2)", message: "expected '&' or '|'", position: 3 },
    { text: "(p1 (p2))", message: "expected '&' or '|'", position: 4 },
    { text: "(p1),(p2)", message: "comma-separated filter lists are not supported", position: 4 },
    { text: "(p1 ,p2)", message: "comma-separated filter lists are not supported", position: 4 },
    { text: "#Foo\\", message: "expected a character after '\\'", position: 4 },
    { text: "p1 & \\", message: "expected a character after '\\'", position: 5 },
    { text: "constructor", message: "unknown filter term 'constructor'", position: 0 },
    { text: "__proto__", message: "unknown filter term '__proto__'", position: 0 },
    { text: "p\\1", message: "unknown filter term 'p1'", position: 0 },
    { text: "no\\ labels", message: "unknown filter term 'no labels'", position: 0 },
    { text: "search: a\\ b", message: "unknown filter term 'search: a b'", position: 0 },
    { text: "p1 ! p2", message: "unknown filter term 'p1 ! p2'", position: 0 },
    { text: "#  ", message: "expected a name after '#'", position: 0 },
    { text: "p1 p2", message: "unknown filter term 'p1 p2'", position: 0 },
    { text: "p1 & tody", message: "unknown filter term 'tody'", position: 5 },
    { text: "p1, p2", message: "comma-separated filter lists are not supported", position: 2 },
    {
      text: "#Work & /A,B",
      message: "comma-separated filter lists are not supported",
      position: 10,
    },
    { text: "#", message: "expected a name after '#'", position: 0 },
    { text: "p1 & ##", message: "expected a name after '#'", position: 5 },
    { text: "/ & p1", message: "expected a name after '/'", position: 0 },
    { text: "search:", message: "expected words after 'search:'", position: 0 },
  ])("rejects '$text' at $position", ({ text, message, position }) => {
    expect(parseFilter(text)).toEqual({ error: { message, position } });
  });
});
