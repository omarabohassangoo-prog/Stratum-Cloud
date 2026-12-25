import type { EnvLineAst, ParsedEnvDocument } from './types.ts';

const VALID_KEY_PATTERN = /^[A-Z][A-Z0-9_]{0,127}$/;

/**
 * Parses `.env` files into a lossless AST that preserves comments, section headers,
 * blank lines, quoting styles, and key ordering for clean round-trip updates.
 */
export class EnvParser {
  /**
   * Checks whether an environment variable key conforms to strict naming rules.
   */
  public isValidKey(key: string): boolean {
    return VALID_KEY_PATTERN.test(key);
  }

  /**
   * Parses raw `.env` file content into a structured document.
   */
  public parse(content: string): ParsedEnvDocument {
    const rawLines = content.split(/\r?\n/);
    const lines: EnvLineAst[] = [];
    const values: Record<string, string> = {};
    const sections: string[] = [];
    const keyOccurrences = new Map<string, number[]>();
    const syntaxWarnings: Array<{ lineNumber: number; message: string; raw: string }> = [];

    let currentSection = 'General';

    for (let i = 0; i < rawLines.length; i++) {
      const raw = rawLines[i];
      const lineNumber = i + 1;
      const trimmed = raw.trim();

      if (trimmed.length === 0) {
        lines.push({ kind: 'blank', raw, section: currentSection, lineNumber });
        continue;
      }

      if (trimmed.startsWith('#')) {
        const sectionMatch = trimmed.match(/^#\s*(\d{2}\.\s+.+)$/);
        if (sectionMatch) {
          currentSection = sectionMatch[1].trim();
          if (!sections.includes(currentSection)) {
            sections.push(currentSection);
          }
        }
        lines.push({ kind: 'comment', raw, section: currentSection, lineNumber });
        continue;
      }

      const eqIndex = raw.indexOf('=');
      if (eqIndex <= 0) {
        syntaxWarnings.push({
          lineNumber,
          message: `Line ${lineNumber} is neither a comment nor a KEY=VALUE assignment.`,
          raw: trimmed.slice(0, 80),
        });
        lines.push({ kind: 'comment', raw, section: currentSection, lineNumber });
        continue;
      }

      const key = raw.slice(0, eqIndex).trim().replace(/^export\s+/, '');
      if (!this.isValidKey(key)) {
        syntaxWarnings.push({
          lineNumber,
          message: `Invalid environment variable key "${key}" at line ${lineNumber}.`,
          raw: key,
        });
      }

      const rawValuePart = raw.slice(eqIndex + 1);
      const { value, quote, inlineComment } = this.parseValue(rawValuePart);

      const occurrences = keyOccurrences.get(key) ?? [];
      occurrences.push(lineNumber);
      keyOccurrences.set(key, occurrences);

      values[key] = value;
      lines.push({
        kind: 'entry',
        raw,
        key,
        value,
        quote,
        inlineComment,
        section: currentSection,
        lineNumber,
      });
    }

    const duplicates: Array<{ key: string; lines: number[] }> = [];
    for (const [key, lineNums] of keyOccurrences.entries()) {
      if (lineNums.length > 1) {
        duplicates.push({ key, lines: lineNums });
      }
    }

    return { lines, values, sections, duplicates, syntaxWarnings };
  }

  /**
   * Serializes a parsed AST back into `.env` file format while preserving comments and sections.
   */
  public stringify(doc: ParsedEnvDocument): string {
    return doc.lines
      .map((line) => {
        if (line.kind !== 'entry' || !line.key) {
          return line.raw;
        }
        const formatted = this.formatValue(line.value ?? '', line.quote ?? '');
        const comment = line.inlineComment ? ` ${line.inlineComment}` : '';
        return `${line.key}=${formatted}${comment}`;
      })
      .join('\n') + '\n';
  }

  /**
   * Formats a scalar value safely for `.env` output without allowing newline injection.
   */
  public formatValue(value: string, preferredQuote: '"' | "'" | '' = ''): string {
    if (value.includes('\n') || value.includes('\r') || value.includes('\0')) {
      throw new Error('Environment variable values cannot contain newline or null characters.');
    }

    if (preferredQuote === '"') {
      const escaped = value.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
      return `"${escaped}"`;
    }
    if (preferredQuote === "'") {
      if (!value.includes("'")) {
        return `'${value}'`;
      }
      const escaped = value.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
      return `"${escaped}"`;
    }

    if (/[#]/.test(value) || /^\s|\s$/.test(value)) {
      const escaped = value.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
      return `"${escaped}"`;
    }
    return value;
  }

  /**
   * Parses the right-hand side of a `KEY=VALUE` line, respecting quotes and inline comments.
   */
  private parseValue(rawRight: string): { value: string; quote: '"' | "'" | ''; inlineComment?: string } {
    const trimmedStart = rawRight.trimStart();
    if (trimmedStart.startsWith('"')) {
      let value = '';
      let escaped = false;
      for (let i = 1; i < trimmedStart.length; i++) {
        const ch = trimmedStart[i];
        if (escaped) {
          value += ch === 'n' ? '\n' : ch === 't' ? '\t' : ch;
          escaped = false;
        } else if (ch === '\\') {
          escaped = true;
        } else if (ch === '"') {
          const rest = trimmedStart.slice(i + 1).trim();
          return {
            value,
            quote: '"',
            inlineComment: rest.startsWith('#') ? rest : undefined,
          };
        } else {
          value += ch;
        }
      }
      return { value, quote: '"' };
    }

    if (trimmedStart.startsWith("'")) {
      const endQuote = trimmedStart.indexOf("'", 1);
      if (endQuote !== -1) {
        const value = trimmedStart.slice(1, endQuote);
        const rest = trimmedStart.slice(endQuote + 1).trim();
        return {
          value,
          quote: "'",
          inlineComment: rest.startsWith('#') ? rest : undefined,
        };
      }
      return { value: trimmedStart.slice(1), quote: "'" };
    }

    const hashIdx = rawRight.indexOf(' #');
    if (hashIdx !== -1) {
      return {
        value: rawRight.slice(0, hashIdx).trim(),
        quote: '',
        inlineComment: rawRight.slice(hashIdx + 1).trim(),
      };
    }

    return { value: rawRight.trim(), quote: '' };
  }
}
