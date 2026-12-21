'use strict';

const { ref, pathParam, requestBody, ok, ERRORS } = require('./metadata');
const { fail } = require('../../errors');
const commands = require('../../services/developer/independentBotCommands');

const collection = '/applications/self/commands';
const command = collection + '/:commandId';

function handler(action) {
  return async (req, res) => {
    const id = req.principal.independentApplicationId;
    if (req.principal.kind !== 'bot' || !id) {
      return fail(res, 'PERMISSION_DENIED', 'an account-owned application token is required', 403);
    }
    res.set('Cache-Control', 'no-store');
    return action(id, req, res);
  };
}

const common = {
  auth: 'principal', scopes: [], bots: true, tags: ['Applications'],
};

const definitions = [
  {
    ...common, method: 'get', path: collection,
    summary: 'List this app’s global slash commands',
    description: 'Account-owned application token only. A community does not need to be selected.',
    responses: {
      200: ok('The commands.', { type: 'object', required: ['commands'], properties: { commands: { type: 'array', items: ref('Command') } } }),
      401: ERRORS.unauthenticated, 403: ERRORS.forbidden,
    },
    handler: handler(async (id, _req, res) => res.json({ commands: await commands.list(id) })),
  },
  {
    ...common, method: 'put', path: collection,
    summary: 'Register or update this app’s global slash command',
    description: 'Registers a server-rendered reply template once for any active installation where the bot can post. Community commands keep precedence.',
    requestBody: requestBody({
      type: 'object', required: ['name', 'response'],
      properties: {
        name: { type: 'string' }, description: { type: 'string' }, response: { type: 'string' },
        options: { type: 'array', items: { type: 'object', additionalProperties: true } },
      },
    }, 'The command.'),
    responses: {
      200: ok('The command.', { type: 'object', required: ['command'], properties: { command: ref('Command') } }),
      400: ERRORS.badRequest, 401: ERRORS.unauthenticated, 403: ERRORS.forbidden, 404: ERRORS.missing,
      409: ok('The app has reached its command limit.', ref('Error')),
    },
    handler: handler(async (id, req, res) => {
      const row = await commands.register(id, req.body || {});
      return row ? res.json({ command: row }) : fail(res, 'NOT_FOUND', 'application not found', 404);
    }),
  },
  {
    ...common, method: 'delete', path: command,
    summary: 'Delete this app’s global slash command',
    description: 'Removes the declaration for all existing and future installations. Does not touch old replies.',
    parameters: [pathParam('commandId', 'Command id.')],
    responses: {
      200: ok('The command is gone.', { type: 'object', required: ['ok'], properties: { ok: { type: 'boolean' } } }),
      401: ERRORS.unauthenticated, 403: ERRORS.forbidden, 404: ERRORS.missing,
    },
    handler: handler(async (id, req, res) => {
      if (!await commands.remove(id, req.params.commandId)) return fail(res, 'NOT_FOUND', 'command not found', 404);
      return res.json({ ok: true });
    }),
  },
];

module.exports = { collection, command, definitions };
