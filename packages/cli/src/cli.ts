/** The two commands, with I/O injected so they can be tested without a browser. */
import { USAGE, parseCommand, type Command, type PageOptions } from './args.js';
import { plainText } from './plain-text.js';
import { openSession, type Session } from './browser.js';
import { findDrift, probeRequest } from './drift.js';
import { CliError } from './errors.js';
import { readMapFile, serializeMap, writeMapFile } from './map-file.js';
import { mergeScans } from './merge.js';
import { formatCheck, formatCheckJson, summarize } from './report.js';
import { formatReview } from './review.js';

export interface Io {
  readonly stdout: (text: string) => void;
  readonly stderr: (text: string) => void;
  readonly openSession: (options: PageOptions, log: (line: string) => void) => Promise<Session>;
  readonly version: string;
}

/** Exit codes: 0 ok, 1 drift (check), 2 usage or load error. */
export type ExitCode = 0 | 1 | 2;

async function withSession<T>(io: Io, options: PageOptions, run: (session: Session) => Promise<T>): Promise<T> {
  const session = await io.openSession(options, (line) => io.stderr(plainText(`${line}\n`)));
  try {
    return await run(session);
  } finally {
    await session.close();
  }
}

async function scan(command: Extract<Command, { kind: 'scan' }>, io: Io): Promise<ExitCode> {
  const pages = await withSession(io, command.page, async (session) => {
    const results = [];
    for (const url of command.urls) results.push(await session.scan(url));
    return results;
  });
  const merged = mergeScans(pages);
  const toStdout = command.out === '-';
  if (toStdout) io.stdout(serializeMap(merged.tokenMap));
  else await writeMapFile(command.out, merged.tokenMap, command.force);
  const review = formatReview(pages, merged, toStdout ? 'the map to stdout' : command.out);
  (toStdout ? io.stderr : io.stdout)(plainText(review));
  return 0;
}

async function check(command: Extract<Command, { kind: 'check' }>, io: Io): Promise<ExitCode> {
  const file = await readMapFile(command.map);
  const request = probeRequest(file.tokenMap);
  const pages = await withSession(io, command.page, async (session) => {
    const results = [];
    for (const url of command.urls) results.push(await session.check(url, request));
    return results;
  });
  const findings = findDrift(file.tokenMap, pages, { ignoreLiterals: file.check.ignoreLiterals });
  const summary = summarize(findings, command.urls, command.map, command.strict);
  io.stdout(command.json ? formatCheckJson(summary) : plainText(formatCheck(summary)));
  return summary.ok ? 0 : 1;
}

/** Runs one invocation; never throws. */
export async function run(argv: readonly string[], io: Io): Promise<ExitCode> {
  try {
    const command = parseCommand(argv);
    if (command.kind === 'help') {
      io.stdout(USAGE);
      return 0;
    }
    if (command.kind === 'version') {
      io.stdout(`${io.version}\n`);
      return 0;
    }
    return command.kind === 'scan' ? await scan(command, io) : await check(command, io);
  } catch (error) {
    if (error instanceof CliError) io.stderr(plainText(`right-label: ${error.message}\n`));
    else io.stderr(plainText(`right-label: unexpected error: ${error instanceof Error ? (error.stack ?? error.message) : String(error)}\n`));
    return 2;
  }
}

export const defaultSession = openSession;
