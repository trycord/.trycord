import { UsageError } from './errors.js';
import type { CommandOption } from './types.js';

const NAME = /^[a-z0-9][a-z0-9_-]{0,31}$/i;
const OPTIONS = ['string', 'number', 'boolean', 'choice'];

/** Check a declaration before an authenticated request, including from JS. */
export function validateCommandDeclaration(command: {
  name: string; description?: string; response: string; options?: readonly CommandOption[];
}): void {
  if (!command || typeof command.name !== 'string' || !NAME.test(command.name.trim())) {
    throw new UsageError('Command name must be 1–32 letters, digits, dashes, or underscores and start with a letter or digit. Do not include /.');
  }
  if (typeof command.response !== 'string' || !command.response.length || command.response.length > 2000) {
    throw new UsageError('Command response must be 1–2,000 characters.');
  }
  if (command.description !== undefined && (typeof command.description !== 'string' || command.description.length > 255)) {
    throw new UsageError('Command description must be at most 255 characters.');
  }
  if (command.options === undefined) return;
  if (!Array.isArray(command.options) || command.options.length > 5) {
    throw new UsageError('A command can have up to five options.');
  }
  const names = new Set<string>();
  for (const option of command.options) {
    if (!option || typeof option.name !== 'string' || !NAME.test(option.name.trim())) {
      throw new UsageError('Option names must be 1–32 letters, digits, dashes, or underscores and start with a letter or digit.');
    }
    const name = option.name.trim().toLowerCase();
    if (names.has(name)) throw new UsageError('Command option names must be unique (ignoring case and outer spaces): ' + name + '.');
    names.add(name);
    if (!OPTIONS.includes(option.type)) {
      throw new UsageError('Command option type must be string, number, boolean, or choice.');
    }
    if (option.required !== undefined && typeof option.required !== 'boolean') {
      throw new UsageError('Set required to true or false.');
    }
    if (option.description != null && (typeof option.description !== 'string' || option.description.length > 255)) {
      throw new UsageError('Option descriptions must be at most 255 characters.');
    }
    if (option.type === 'choice') {
      const choices = option.choices;
      if (!Array.isArray(choices) || !choices.length || choices.length > 25) {
        throw new UsageError('A choice option needs 1–25 choices.');
      }
      // Command arguments are split on whitespace by the server, so a
      // multi-word choice could be registered but could never be invoked.
      for (const value of choices) {
        if (typeof value !== 'string' || !value || value.length > 64 || /\s/.test(value)) {
          throw new UsageError('Each choice must be a nonempty string of up to 64 characters without whitespace.');
        }
      }
      if (new Set(choices).size !== choices.length) throw new UsageError('Choices must be unique.');
    } else if (option.choices !== undefined) {
      throw new UsageError('Only a choice option can declare choices.');
    }
  }
}
