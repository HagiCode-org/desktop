import { execFile } from 'node:child_process';
import fsSync from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import type { ExistingNpmHagiInstall } from '../types/dependency-management.js';

/** The npm package that ships the `hagi` executable. */
export const HAGI_NPM_PACKAGE_NAME = '@hagicode/cli';

export interface ExistingNpmHagiCommandResult {
  exitCode: number;
  stdout: string;
}

export type ExistingNpmHagiCommandRunner = (
  command: string,
  args: string[],
) => Promise<ExistingNpmHagiCommandResult>;

export interface DetectExistingNpmHagiOptions {
  platform: NodeJS.Platform;
  runCommand?: ExistingNpmHagiCommandRunner;
  existsSync?: (targetPath: string) => boolean;
}

const execFileAsync = promisify(execFile);

async function runNpmCommand(command: string, args: string[]): Promise<ExistingNpmHagiCommandResult> {
  try {
    const { stdout } = await execFileAsync(command, args, {
      encoding: 'utf8',
      shell: process.platform === 'win32',
      timeout: 15_000,
    });
    return { exitCode: 0, stdout: String(stdout) };
  } catch (error) {
    const commandError = error as NodeJS.ErrnoException & { stdout?: string | Buffer };
    const exitCode = typeof commandError.code === 'number' ? commandError.code : 1;
    return { exitCode, stdout: String(commandError.stdout ?? '') };
  }
}

/**
 * Read-only check for an npm-installed `hagi`: asks the system npm for its global prefix and looks for the
 * `@hagicode/cli` package manifest there. Returns null when npm is unavailable or the package is absent.
 * It never installs, updates or removes anything, so an existing install is left exactly as it was.
 */
export async function detectExistingNpmHagi(
  options: DetectExistingNpmHagiOptions,
): Promise<ExistingNpmHagiInstall | null> {
  const runCommand = options.runCommand ?? runNpmCommand;
  const existsSync = options.existsSync ?? fsSync.existsSync;

  const result = await runCommand('npm', ['prefix', '-g']);
  if (result.exitCode !== 0) {
    return null;
  }
  const prefix = result.stdout.split(/\r?\n/u).map((line) => line.trim()).find(Boolean);
  if (!prefix) {
    return null;
  }

  const scopedSegments = HAGI_NPM_PACKAGE_NAME.split('/');
  const packageRoot = options.platform === 'win32'
    ? path.join(prefix, 'node_modules', ...scopedSegments)
    : path.join(prefix, 'lib', 'node_modules', ...scopedSegments);
  return existsSync(path.join(packageRoot, 'package.json')) ? { packageRoot } : null;
}
