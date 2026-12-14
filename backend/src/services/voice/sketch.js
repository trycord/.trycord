'use strict';

const { randomUUID } = require('node:crypto');

const LEASE_MS = 25_000;
const MAX_BOARDS = 32;
const MAX_PEOPLE = 32;
const MAX_STROKES = 150;
const MAX_POINTS = 100;
const COLORS = new Set(['ink', 'ember', 'teal', 'violet']);
const boards = new Map();
let collector;

function removeExpired(roomId, board, now) {
  for (const [userId, member] of board.people) {
    if (member.expires <= now) board.people.delete(userId);
  }
  if (!board.people.size && boards.get(roomId) === board) boards.delete(roomId);
}

function collect() {
  if (!boards.size || collector) return;
  collector = setTimeout(() => {
    collector = null;
    for (const [roomId, board] of boards) removeExpired(roomId, board, Date.now());
    collect();
  }, 5_000);
  collector.unref();
}

function activeBoard(roomId) {
  const board = boards.get(roomId);
  if (board) removeExpired(roomId, board, Date.now());
  return boards.get(roomId);
}

function snapshot(board, version) {
  return {
    version: board.version,
    count: board.people.size,
    ...(version === board.version ? {} : { strokes: board.strokes.map(({ id, color, wide, points }) => ({ id, color, wide, points })) }),
  };
}

function join(roomId, userId, seat, liveSeats) {
  let board = activeBoard(roomId);
  // A voice session ending invalidates its lease even if the app was closed
  // before it could send Leave. Don't give a new call the previous board.
  if (board) {
    for (const [id, member] of board.people) {
      if (liveSeats.get(id) !== member.seat) board.people.delete(id);
    }
    if (!board.people.size) { boards.delete(roomId); board = null; }
  }
  if (!board) {
    if (boards.size >= MAX_BOARDS) return null;
    board = { people: new Map(), strokes: [], version: 0 };
    boards.set(roomId, board);
  }
  if (!board.people.has(userId) && board.people.size >= MAX_PEOPLE) return null;
  const lease = randomUUID();
  board.people.set(userId, { lease, seat, expires: Date.now() + LEASE_MS });
  collect();
  return { lease, ...snapshot(board) };
}

function readStroke(input) {
  if (!input || typeof input !== 'object' || !COLORS.has(input.color) || typeof input.wide !== 'boolean'
      || typeof input.id !== 'string' || !/^[0-9a-f-]{36}$/i.test(input.id)
      || !Array.isArray(input.points) || !input.points.length || input.points.length > MAX_POINTS) return null;
  if (!input.points.every(point => Array.isArray(point) && point.length === 2
    && point.every(n => Number.isInteger(n) && n >= 0 && n <= 1000))) return null;
  return { id: input.id, color: input.color, wide: input.wide, points: input.points };
}

function sync(roomId, userId, seat, input) {
  const board = activeBoard(roomId);
  const member = board?.people.get(userId);
  if (!member || member.lease !== input.lease || member.seat !== seat) return null;
  member.expires = Date.now() + LEASE_MS;
  if (input.stroke !== undefined) {
    const stroke = readStroke(input.stroke);
    if (!stroke) return { invalid: true };
    const prior = board.strokes.find(item => item.id === stroke.id);
    if (prior && prior.author !== userId) return { invalid: true };
    if (!prior) {
      if (board.strokes.length >= MAX_STROKES) return { full: true };
      board.strokes.push({ ...stroke, author: userId });
      board.version++;
    }
  } else if (input.undo === true) {
    const i = board.strokes.findLastIndex(stroke => stroke.author === userId);
    if (i !== -1) { board.strokes.splice(i, 1); board.version++; }
  }
  return { ...snapshot(board, input.version), canUndo: board.strokes.some(stroke => stroke.author === userId) };
}

function leave(channelId, userId, lease) {
  const board = boards.get(channelId);
  if (!board || board.people.get(userId)?.lease !== lease) return;
  board.people.delete(userId);
  if (!board.people.size) boards.delete(channelId);
}

function leaveVoice(channelId, userId) {
  const board = boards.get(channelId);
  if (!board) return;
  board.people.delete(userId);
  if (!board.people.size) boards.delete(channelId);
}

module.exports = { join, sync, leave, leaveVoice };
