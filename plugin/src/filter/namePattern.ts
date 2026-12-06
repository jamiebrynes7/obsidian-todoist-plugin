export type NameChar = { value: string; escaped: boolean };

export type NamePattern = {
  // The name as written, with escapes resolved.
  source: string;
  // Lowercased literal runs between unescaped `*` wildcards.
  segments: string[];
};

export function makeNamePattern(chars: NameChar[]): NamePattern {
  const segments = [""];
  for (const c of chars) {
    if (c.value === "*" && !c.escaped) {
      segments.push("");
      continue;
    }
    segments[segments.length - 1] += c.value.toLowerCase();
  }
  return { source: chars.map((c) => c.value).join(""), segments };
}

// Names match whole and case-insensitively. This is a linear scan rather than a
// regex because `.*` per wildcard backtracks polynomially: `@****…*b` against a
// long label can stall Obsidian's main thread for seconds.
export function matchesName(pattern: NamePattern, name: string): boolean {
  const { segments } = pattern;
  const target = name.toLowerCase();
  if (segments.length === 1) {
    return target === segments[0];
  }

  const first = segments[0];
  const last = segments[segments.length - 1];
  const end = target.length - last.length;
  if (end < first.length || !target.startsWith(first) || !target.endsWith(last)) {
    return false;
  }

  let pos = first.length;
  for (const segment of segments.slice(1, -1)) {
    const index = target.indexOf(segment, pos);
    if (index === -1 || index + segment.length > end) {
      return false;
    }
    pos = index + segment.length;
  }
  return true;
}
