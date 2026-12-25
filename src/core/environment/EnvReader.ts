import fs from 'node:fs';
import path from 'node:path';
import type { EnvironmentProfile, ParsedEnvDocument } from './types.ts';
import { EnvParser } from './EnvParser.ts';

export interface EnvReaderOptions {
  baseDir: string;
  envFileName?: string;
  templateFilePath?: string;
}

/**
 * Safely reads `.env`, `.env.example`, and environment-specific override files
 * while enforcing strict path-confinement boundaries.
 */
export class EnvReader {
  private readonly baseDir: string;
  private readonly envFileName: string;
  private readonly templateFilePath?: string;
  private readonly parser: EnvParser;

  constructor(options: EnvReaderOptions, parser: EnvParser = new EnvParser()) {
    this.baseDir = path.resolve(options.baseDir);
    this.envFileName = options.envFileName ?? '.env';
    this.templateFilePath = options.templateFilePath
      ? this.resolveConfinedPath(options.templateFilePath)
      : undefined;
    this.parser = parser;
  }

  /**
   * Resolves a relative file path and verifies it stays strictly inside `baseDir`.
   */
  public resolveConfinedPath(targetPath: string): string {
    const resolved = path.resolve(this.baseDir, targetPath);
    if (resolved !== this.baseDir && !resolved.startsWith(this.baseDir + path.sep)) {
      throw new Error('Path traversal attempt blocked: target path escapes workspace boundary.');
    }
    return resolved;
  }

  /**
   * Returns the resolved path to the managed primary `.env` file.
   */
  public getPrimaryEnvPath(): string {
    return this.resolveConfinedPath(this.envFileName);
  }

  /**
   * Reads and parses the primary `.env` file, falling back to the template if absent.
   */
  public readPrimary(): { document: ParsedEnvDocument; sourceFile: string; exists: boolean } {
    const primaryPath = this.getPrimaryEnvPath();
    if (fs.existsSync(primaryPath)) {
      const content = fs.readFileSync(primaryPath, 'utf8');
      return {
        document: this.parser.parse(content),
        sourceFile: this.envFileName,
        exists: true,
      };
    }

    if (this.templateFilePath && fs.existsSync(this.templateFilePath)) {
      const content = fs.readFileSync(this.templateFilePath, 'utf8');
      return {
        document: this.parser.parse(content),
        sourceFile: path.relative(this.baseDir, this.templateFilePath),
        exists: false,
      };
    }

    return {
      document: this.parser.parse(''),
      sourceFile: this.envFileName,
      exists: false,
    };
  }

  /**
   * Reads the raw text content of the primary `.env` file (server-side internal use only).
   */
  public readRawText(): string {
    const primaryPath = this.getPrimaryEnvPath();
    if (fs.existsSync(primaryPath)) {
      return fs.readFileSync(primaryPath, 'utf8');
    }
    if (this.templateFilePath && fs.existsSync(this.templateFilePath)) {
      return fs.readFileSync(this.templateFilePath, 'utf8');
    }
    return '';
  }

  /**
   * Reads an environment-specific override file (e.g. `.env.production`) if present.
   */
  public readProfileOverride(profile: EnvironmentProfile): ParsedEnvDocument | null {
    const allowed = new Set<EnvironmentProfile>(['development', 'testing', 'staging', 'production']);
    if (!allowed.has(profile)) {
      throw new Error(`Unsupported environment profile: ${profile}`);
    }
    const candidate = this.resolveConfinedPath(`${this.envFileName}.${profile}`);
    if (!fs.existsSync(candidate)) {
      return null;
    }
    return this.parser.parse(fs.readFileSync(candidate, 'utf8'));
  }

  /**
   * Reads and merges `.env` with optional profile override using controlled inheritance
   * (never mutating `process.env`).
   */
  public readMerged(profile: EnvironmentProfile): {
    document: ParsedEnvDocument;
    sourceFile: string;
    inheritedFrom: string[];
  } {
    const primary = this.readPrimary();
    const override = this.readProfileOverride(profile);
    const inheritedFrom = [primary.sourceFile];

    if (!override) {
      return {
        document: primary.document,
        sourceFile: primary.sourceFile,
        inheritedFrom,
      };
    }

    inheritedFrom.push(`${this.envFileName}.${profile}`);
    const mergedValues: Record<string, string> = {
      ...primary.document.values,
      ...override.values,
    };
    const mergedLines = [...primary.document.lines];
    for (const [key, value] of Object.entries(override.values)) {
      const idx = mergedLines.findIndex((l) => l.kind === 'entry' && l.key === key);
      if (idx >= 0) {
        mergedLines[idx] = { ...mergedLines[idx], value };
      } else {
        mergedLines.push({
          kind: 'entry',
          raw: `${key}=${value}`,
          key,
          value,
          quote: '',
          section: 'Profile Overrides',
          lineNumber: mergedLines.length + 1,
        });
      }
    }

    return {
      document: {
        lines: mergedLines,
        values: mergedValues,
        sections: primary.document.sections,
        duplicates: [...primary.document.duplicates, ...override.duplicates],
        syntaxWarnings: [...primary.document.syntaxWarnings, ...override.syntaxWarnings],
      },
      sourceFile: inheritedFrom.join(' + '),
      inheritedFrom,
    };
  }
}
