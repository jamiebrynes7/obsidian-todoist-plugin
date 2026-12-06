import { Priorities } from "@/api/domain/task";
import type { FilterAst, Term } from "@/filter/ast";
import { makeNamePattern, type NameChar, type NamePattern } from "@/filter/namePattern";
import { t } from "@/i18n";

export type FilterError = {
  message: string;
  // Zero-based character offset into the filter text.
  position: number;
};

export type ParseResult = { ast: FilterAst } | { error: FilterError };

export function parseFilter(text: string): ParseResult {
  try {
    return { ast: new Parser(text).parse() };
  } catch (error: unknown) {
    if (error instanceof FilterSyntaxError) {
      return { error: { message: error.message, position: error.position } };
    }
    throw error;
  }
}

class FilterSyntaxError extends Error {
  readonly position: number;

  constructor(message: string, position: number) {
    super(message);
    this.position = position;
  }
}

type TermChar = NameChar & { offset: number };

const operatorChars = new Set(["&", "|", "(", ")"]);

const keywordTerms: ReadonlyMap<string, Term> = new Map(
  Object.entries({
    p1: { kind: "priority", priority: Priorities.P1 },
    p2: { kind: "priority", priority: Priorities.P2 },
    p3: { kind: "priority", priority: Priorities.P3 },
    p4: { kind: "priority", priority: Priorities.P4 },
    "no priority": { kind: "priority", priority: Priorities.P4 },
    "no labels": { kind: "noLabels" },
    subtask: { kind: "subtask" },
    "view all": { kind: "viewAll" },
    uncompletable: { kind: "uncompletable" },
  }),
);

const searchPrefix = "search:";

// Precedence, loosest first: `|`, `&`, `!`.
class Parser {
  private readonly text: string;
  private pos = 0;

  constructor(text: string) {
    this.text = text;
  }

  parse(): FilterAst {
    const ast = this.parseOr();
    this.skipWhitespace();
    if (this.pos < this.text.length) {
      throw this.leftoverError(
        this.text[this.pos] === ")" ? i18n().unexpectedCloseParenthesis : i18n().expectedOperator,
      );
    }
    return ast;
  }

  private parseOr(): FilterAst {
    let left = this.parseAnd();
    while (this.consume("|")) {
      left = { kind: "or", left, right: this.parseAnd() };
    }
    return left;
  }

  private parseAnd(): FilterAst {
    let left = this.parseUnary();
    while (this.consume("&")) {
      left = { kind: "and", left, right: this.parseUnary() };
    }
    return left;
  }

  private parseUnary(): FilterAst {
    if (this.consume("!")) {
      return { kind: "not", operand: this.parseUnary() };
    }
    return this.parsePrimary();
  }

  private parsePrimary(): FilterAst {
    this.skipWhitespace();
    const start = this.pos;

    if (this.consume("(")) {
      const inner = this.parseOr();
      if (!this.consume(")")) {
        throw this.pos < this.text.length
          ? this.leftoverError(i18n().expectedOperator)
          : new FilterSyntaxError(i18n().unclosedParenthesis, start);
      }
      return inner;
    }

    if (start >= this.text.length || operatorChars.has(this.text[start])) {
      throw new FilterSyntaxError(i18n().expectedTerm, start);
    }

    return { kind: "term", term: classifyTerm(this.readTermChars(), start) };
  }

  private readTermChars(): TermChar[] {
    const chars: TermChar[] = [];
    while (this.pos < this.text.length) {
      const c = this.text[this.pos];
      if (c === "\\") {
        if (this.pos + 1 >= this.text.length) {
          throw new FilterSyntaxError(i18n().danglingEscape, this.pos);
        }
        chars.push({ value: this.text[this.pos + 1], escaped: true, offset: this.pos });
        this.pos += 2;
        continue;
      }
      if (operatorChars.has(c)) {
        break;
      }
      if (c === ",") {
        throw new FilterSyntaxError(i18n().commaList, this.pos);
      }
      chars.push({ value: c, escaped: false, offset: this.pos });
      this.pos++;
    }

    while (chars.length > 0 && isUnescapedWhitespace(chars[chars.length - 1])) {
      chars.pop();
    }
    return chars;
  }

  // Input left after a complete expression. A comma there is a list separator,
  // which deserves its own message rather than a generic one.
  private leftoverError(fallback: string): FilterSyntaxError {
    const message = this.text[this.pos] === "," ? i18n().commaList : fallback;
    return new FilterSyntaxError(message, this.pos);
  }

  private consume(c: string): boolean {
    this.skipWhitespace();
    if (this.text[this.pos] !== c) {
      return false;
    }
    this.pos++;
    return true;
  }

  private skipWhitespace() {
    while (this.pos < this.text.length && /\s/.test(this.text[this.pos])) {
      this.pos++;
    }
  }
}

function classifyTerm(chars: TermChar[], start: number): Term {
  const isSigil = (index: number, sigil: string) =>
    chars[index]?.value === sigil && !chars[index].escaped;

  if (isSigil(0, "#") && isSigil(1, "#")) {
    return { kind: "project", name: namePattern(chars, 2, start), includeSubprojects: true };
  }
  if (isSigil(0, "#")) {
    return { kind: "project", name: namePattern(chars, 1, start), includeSubprojects: false };
  }
  if (isSigil(0, "/")) {
    return { kind: "section", name: namePattern(chars, 1, start) };
  }
  if (isSigil(0, "@") || isSigil(0, "%")) {
    return { kind: "label", name: namePattern(chars, 1, start) };
  }

  const raw = chars.map((c) => c.value).join("");
  if (chars.some((c) => c.escaped)) {
    throw new FilterSyntaxError(i18n().unknownTerm(raw), start);
  }
  const normalized = raw.toLowerCase().replace(/\s+/g, " ");

  if (normalized.startsWith(searchPrefix)) {
    const words = normalized
      .slice(searchPrefix.length)
      .split(" ")
      .filter((w) => w !== "");
    if (words.length === 0) {
      throw new FilterSyntaxError(i18n().expectedSearchWords, start);
    }
    return { kind: "search", words };
  }

  const keyword = keywordTerms.get(normalized);
  if (keyword === undefined) {
    throw new FilterSyntaxError(i18n().unknownTerm(raw), start);
  }
  return { ...keyword };
}

function namePattern(chars: TermChar[], from: number, start: number): NamePattern {
  let skip = from;
  while (skip < chars.length && isUnescapedWhitespace(chars[skip])) {
    skip++;
  }
  const name = chars.slice(skip);
  if (name.length === 0) {
    throw new FilterSyntaxError(i18n().expectedName(chars[0].value), start);
  }
  return makeNamePattern(name);
}

function isUnescapedWhitespace(c: TermChar): boolean {
  return !c.escaped && /\s/.test(c.value);
}

const i18n = () => t().query.filterError;
