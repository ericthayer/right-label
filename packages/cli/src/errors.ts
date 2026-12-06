/** An expected failure with a message for the user and no stack trace. Exit code 2. */
export class CliError extends Error {
  override readonly name = 'CliError';
}
