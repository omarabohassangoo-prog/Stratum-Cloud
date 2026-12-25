import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { ParsedEnvDocument } from './types.ts';
import { EnvParser } from './EnvParser.ts';

/**
 * Performs atomic, comment-preserving writes to the managed `.env` file.
 * All writes use a temporary file in the same directory followed by atomic `renameSync`.
 */
export class EnvWriter {
  private readonly baseDir: string;
  private readonly targetFile: string;
  private readonly parser: EnvParser;

  constructor(baseDir: string, targetFileName = '.env', parser: EnvParser = new EnvParser()) {
    this.baseDir = path.resolve(baseDir);
    const resolved = path.resolve(this.baseDir, targetFileName);
    if (resolved !== this.baseDir && !resolved.startsWith(this.baseDir + path.sep)) {
      throw new Error('Path traversal attempt blocked in EnvWriter.');
    }
    this.targetFile = resolved;
    this.parser = parser;
  }

  /**
   * Returns the resolved file path managed by this writer.
   */
  public getTargetPath(): string {
    return this.targetFile;
  }

  /**
   * Writes raw `.env` content atomically using restricted file permissions (0600).
   */
  public writeAtomic(content: string): void {
    const dir = path.dirname(this.targetFile);
    fs.mkdirSync(dir, { recursive: true });
    const tempFile = path.join(dir, `.env.tmp.${crypto.randomBytes(6).toString('hex')}`);

    try {
      fs.writeFileSync(tempFile, content, { encoding: 'utf8', mode: 0o600 });
      fs.renameSync(tempFile, this.targetFile);
    } catch (error) {
      if (fs.existsSync(tempFile)) {
        try {
          fs.unlinkSync(tempFile);
        } catch {
          // Ignore cleanup errors after primary write failure
        }
      }
      throw error;
    }
  }

  /**
   * Updates an existing key or inserts a new key inside the target section while preserving comments.
   */
  public upsertKey(
    doc: ParsedEnvDocument,
    key: string,
    value: string,
    sectionHint = '01. APPLICATION'
  ): ParsedEnvDocument {
    if (!this.parser.isValidKey(key)) {
      throw new Error(`Invalid environment variable key: ${key}`);
    }
    // Validates against newline / null injection
    this.parser.formatValue(value);

    const nextLines = doc.lines.map((line) => ({ ...line }));
    const existingIdx = nextLines.findIndex((line) => line.kind === 'entry' && line.key === key);

    if (existingIdx >= 0) {
      nextLines[existingIdx].value = value;
    } else {
      let insertAt = nextLines.length;
      let lastSectionIdx = -1;
      for (let i = 0; i < nextLines.length; i++) {
        if (nextLines[i].section === sectionHint && nextLines[i].kind === 'entry') {
          lastSectionIdx = i;
        }
      }
      if (lastSectionIdx >= 0) {
        insertAt = lastSectionIdx + 1;
      } else {
        const endMarkerIdx = nextLines.findIndex((l) => l.raw.includes('END OF ENTERPRISE CLOUD CONFIGURATION'));
        if (endMarkerIdx > 1) {
          insertAt = endMarkerIdx - 1;
        }
      }

      nextLines.splice(insertAt, 0, {
        kind: 'entry',
        raw: `${key}=${value}`,
        key,
        value,
        quote: '',
        section: sectionHint,
        lineNumber: insertAt + 1,
      });
    }

    const nextValues = { ...doc.values, [key]: value };
    return {
      ...doc,
      lines: nextLines.map((l, idx) => ({ ...l, lineNumber: idx + 1 })),
      values: nextValues,
    };
  }

  /**
   * Removes a variable entry from the AST while keeping comments and surrounding sections intact.
   */
  public deleteKey(doc: ParsedEnvDocument, key: string): ParsedEnvDocument {
    const nextLines = doc.lines.filter((line) => !(line.kind === 'entry' && line.key === key));
    const nextValues = { ...doc.values };
    delete nextValues[key];
    return {
      ...doc,
      lines: nextLines.map((l, idx) => ({ ...l, lineNumber: idx + 1 })),
      values: nextValues,
    };
  }

  /**
   * Serializes a parsed AST and writes it atomically to disk.
   */
  public writeDocument(doc: ParsedEnvDocument): void {
    const serialized = this.parser.stringify(doc);
    this.writeAtomic(serialized);
  }
}
