'use strict';

const choices = new Set(['ember', 'dusk']);
exports.valid = value => value === null || choices.has(value);
exports.read = value => choices.has(value) ? value : null;
