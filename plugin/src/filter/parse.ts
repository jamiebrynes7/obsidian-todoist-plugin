import { Priorities } from "@/api/domain/task";
import type { DateComparison, DateField, FilterAst, PersonRef, Term } from "@/filter/ast";
import { DatePhraseError, type PhraseToken, parseDatePhrase } from "@/filter/datePhrase";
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
    overdue: { kind: "overdue" },
    "over due": { kind: "overdue" },
    od: { kind: "overdue" },
    "no date": { kind: "noDate" },
    "no time": { kind: "noTime" },
    recurring: { kind: "recurring" },
    "no deadline": { kind: "noDeadline" },
    assigned: { kind: "assigned" },
    shared: { kind: "shared" },
  }),
);

// The offsets bounding the whole term.
type TermSpan = { start: number; end: number };

// Receives the characters after the prefix. Escapes only mean something in
// names, so only a `name` argument may contain them; a `name` argument arrives
// trimmed and non-empty.
type PrefixHandler = {
  prefix: string;
  argument: "name" | "text";
  parse: (rest: TermChar[], term: TermSpan) => Term;
};

const datePrefixHandler = (
  prefix: string,
  field: DateField,
  comparison: DateComparison,
): PrefixHandler => ({
  prefix,
  argument: "text",
  parse: (rest, term) => {
    const tokens = phraseTokens(rest);
    if (tokens.length === 0) {
      throw new FilterSyntaxError(i18n().expectedDate(prefix), term.start);
    }
    return {
      kind: "dateCompare",
      field,
      comparison,
      phrase: parsePhraseOrThrow(rest, tokens, term.end),
    };
  },
});

const dateFields: DateField[] = ["date", "due", "deadline", "created"];

const searchHandler: PrefixHandler = {
  prefix: "search:",
  argument: "text",
  parse: (rest, term) => {
    const words = phraseTokens(rest).map((token) => token.text);
    if (words.length === 0) {
      throw new FilterSyntaxError(i18n().expectedSearchWords, term.start);
    }
    return { kind: "search", words };
  },
};

const assignedToHandler: PrefixHandler = {
  prefix: "assigned to:",
  argument: "name",
  parse: (rest) => {
    return {
      kind: "assignedTo",
      who: keywordOf(rest) === "others" ? { kind: "others" } : personRef(rest),
    };
  },
};

const assignedByHandler: PrefixHandler = {
  prefix: "assigned by:",
  argument: "name",
  parse: (rest) => ({
    kind: "assignedBy",
    who: personRef(rest),
  }),
};

const addedByHandler: PrefixHandler = {
  prefix: "added by:",
  argument: "name",
  parse: (rest) => ({
    kind: "addedBy",
    who: personRef(rest),
  }),
};

function personRef(argument: TermChar[]): PersonRef {
  return keywordOf(argument) === "me"
    ? { kind: "me" }
    : { kind: "named", name: makeNamePattern(argument) };
}

// An escaped character means the user wrote a name, never a keyword.
function keywordOf(chars: TermChar[]): string | undefined {
  if (chars.some((c) => c.escaped)) {
    return undefined;
  }
  return chars
    .map((c) => c.value)
    .join("")
    .toLowerCase();
}

const workspaceHandler: PrefixHandler = {
  prefix: "workspace:",
  argument: "name",
  parse: (rest) => ({
    kind: "workspace",
    name: makeNamePattern(rest),
  }),
};

const prefixHandlers: PrefixHandler[] = [
  searchHandler,
  workspaceHandler,
  assignedToHandler,
  assignedByHandler,
  addedByHandler,
  ...dateFields.flatMap((field) => [
    datePrefixHandler(`${field}:`, field, "on"),
    datePrefixHandler(`${field} before:`, field, "before"),
    datePrefixHandler(`${field} after:`, field, "after"),
  ]),
];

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
  const end = chars[chars.length - 1].offset + 1;
  for (const handler of prefixHandlers) {
    const restIndex = matchPrefix(chars, handler.prefix);
    if (restIndex === -1) {
      continue;
    }
    const rest = chars.slice(restIndex);
    if (handler.argument === "text") {
      if (rest.some((c) => c.escaped)) {
        throw new FilterSyntaxError(i18n().unknownTerm(raw), start);
      }
      return handler.parse(rest, { start, end });
    }
    const first = rest.findIndex((c) => !isUnescapedWhitespace(c));
    if (first === -1) {
      throw new FilterSyntaxError(i18n().expectedName(handler.prefix), start);
    }
    return handler.parse(rest.slice(first), { start, end });
  }

  if (chars.some((c) => c.escaped)) {
    throw new FilterSyntaxError(i18n().unknownTerm(raw), start);
  }

  const normalized = raw.toLowerCase().replace(/\s+/g, " ");
  const keyword = keywordTerms.get(normalized);
  if (keyword !== undefined) {
    return { ...keyword };
  }

  const window = dayWindow(normalized);
  if (window !== undefined) {
    return window;
  }

  // A bare date phrase (`tomorrow`, `Jan 3`) means `date: <phrase>`. Anything
  // else is reported as an unknown term: a typo is likelier than a bad date.
  try {
    return {
      kind: "dateCompare",
      field: "date",
      comparison: "on",
      phrase: parseDatePhrase(phraseTokens(chars), end),
    };
  } catch (error: unknown) {
    if (error instanceof DatePhraseError) {
      throw new FilterSyntaxError(i18n().unknownTerm(raw), start);
    }
    throw error;
  }
}

// `N days` and `next N days` start today; `-N days` ends today.
function dayWindow(normalized: string): Term | undefined {
  const ahead = /^(?:next )?([1-9]\d{0,3}) days?$/.exec(normalized);
  if (ahead !== null) {
    return { kind: "dayWindow", from: 0, to: Number(ahead[1]) - 1 };
  }
  const behind = /^-([1-9]\d{0,3}) days?$/.exec(normalized);
  if (behind !== null) {
    return { kind: "dayWindow", from: 1 - Number(behind[1]), to: 0 };
  }
  return undefined;
}

// Returns the index just past the prefix, or -1. A space in the prefix matches
// any run of whitespace; letters match case-insensitively; escaped characters
// never match, so `date\: x` isn't a date term.
function matchPrefix(chars: TermChar[], prefix: string): number {
  let index = 0;
  for (const expected of prefix) {
    if (expected === " ") {
      const runStart = index;
      while (index < chars.length && isUnescapedWhitespace(chars[index])) {
        index++;
      }
      if (index === runStart) {
        return -1;
      }
      continue;
    }
    const c = chars[index];
    if (c === undefined || c.escaped || c.value.toLowerCase() !== expected) {
      return -1;
    }
    index++;
  }
  return index;
}

function phraseTokens(chars: TermChar[]): PhraseToken[] {
  const tokens: PhraseToken[] = [];
  let current: PhraseToken | undefined;
  for (const c of chars) {
    if (/\s/.test(c.value)) {
      current = undefined;
      continue;
    }
    if (current === undefined) {
      current = { text: "", offset: c.offset };
      tokens.push(current);
    }
    current.text += c.value.toLowerCase();
  }
  return tokens;
}

function parsePhraseOrThrow(rest: TermChar[], tokens: PhraseToken[], end: number) {
  try {
    return parseDatePhrase(tokens, end);
  } catch (error: unknown) {
    if (error instanceof DatePhraseError) {
      const phrase = rest
        .map((c) => c.value)
        .join("")
        .trim();
      throw new FilterSyntaxError(i18n().unsupportedDatePhrase(phrase), error.offset);
    }
    throw error;
  }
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
