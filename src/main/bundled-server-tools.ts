import fs from 'node:fs';
import path from 'node:path';
import {
  BUNDLED_SERVER_TOOL_DISPLAY_NAMES,
  BUNDLED_SERVER_TOOL_IDS,
  type BundledServerToolInfo,
} from '../types/dependency-management.js';

/** A version file is a single line; anything longer than this is not a version and is ignored. */
const MAX_VERSION_FILE_LENGTH = 256;
const VERSION_PATTERN = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/u;

/**
 * Detects the tools that the Server package at `serverPackageRoot` bundles. A tool counts as bundled when
 * `bin/<tool>.mjs` is a file there; its version is the trimmed contents of `bin/<tool>.version`, or `null` when that
 * file is missing, empty, unreadable or not version-shaped. Absent tools get no entry.
 *
 * Read-only and never throws: every file-system failure means "absent" or "version unknown", and a `null` or missing
 * root returns an empty list. No process is started.
 */
export function detectBundledServerTools(serverPackageRoot: string | null | undefined): BundledServerToolInfo[] {
  try {
    const root = serverPackageRoot?.trim();
    if (!root) {
      return [];
    }

    const binRoot = path.join(root, 'bin');
    return BUNDLED_SERVER_TOOL_IDS.flatMap((id): BundledServerToolInfo[] => {
      if (!isFile(path.join(binRoot, `${id}.mjs`))) {
        return [];
      }
      return [{
        id,
        displayName: BUNDLED_SERVER_TOOL_DISPLAY_NAMES[id],
        version: readVersionFile(path.join(binRoot, `${id}.version`)),
      }];
    });
  } catch {
    return [];
  }
}

function isFile(filePath: string): boolean {
  try {
    return fs.statSync(filePath).isFile();
  } catch {
    return false;
  }
}

function readVersionFile(filePath: string): string | null {
  try {
    const text = fs.readFileSync(filePath, 'utf8');
    if (text.length > MAX_VERSION_FILE_LENGTH) {
      return null;
    }
    const version = text.trim();
    return VERSION_PATTERN.test(version) ? version : null;
  } catch {
    return null;
  }
}
