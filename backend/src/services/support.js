const db = require('../db');
const { now, uuid } = require('../util');

const categories = ['safety', 'privacy', 'account', 'other'];
const states = ['OPEN', 'UNDER_REVIEW', 'WAITING_FOR_YOU', 'RESOLVED'];
const fields = 'id, category, subject, status, created_at AS createdAt, updated_at AS updatedAt, revision';

function reject(code, message) { throw Object.assign(new Error(message), { code }); }
function text(value, maximum, label) {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > maximum) {
    reject('VALIDATION_ERROR', label + ' must contain 1–' + maximum + ' characters.');
  }
  return value.trim();
}

function list(requesterId, { status, offset = 0 } = {}) {
  const criteria = [];
  const vars = [];
  if (requesterId !== null) { criteria.push('requester_id = ?'); vars.push(requesterId); }
  if (status) {
    if (!states.includes(status)) reject('VALIDATION_ERROR', 'Unknown ticket status.');
    criteria.push('status = ?'); vars.push(status);
  }
  return db.all('SELECT ' + fields + (requesterId === null ? ', requester_id AS requesterId' : '') +
    ' FROM support_tickets' + (criteria.length ? ' WHERE ' + criteria.join(' AND ') : '') +
    ' ORDER BY updated_at DESC, id DESC LIMIT 50 OFFSET ?', [...vars, offset]);
}

async function detail(id, requesterId, conn = db) {
  const staff = requesterId === null;
  const row = await conn.get('SELECT ' + fields + (staff ? ', requester_id AS requesterId' : '') +
    ' FROM support_tickets WHERE id = ?' + (staff ? '' : ' AND requester_id = ?'), staff ? [id] : [id, requesterId]);
  if (!row) reject('NOT_FOUND', 'Support ticket not found.');
  const entries = await conn.all(
    'SELECT revision, author_kind AS author, body, status, created_at AS createdAt FROM support_ticket_entries WHERE ticket_id = ? ORDER BY revision ASC',
    [id]);
  return { ...row, entries };
}

function create(requesterId, input) {
  const { category } = input;
  if (!categories.includes(category)) reject('VALIDATION_ERROR', 'Choose a support category.');
  const subject = text(input.subject, 160, 'Subject');
  const body = text(input.body, 4000, 'Message');
  const id = uuid();
  const at = now();
  return db.transaction(async conn => {
    await conn.run('INSERT INTO support_tickets (id, requester_id, category, subject, status, created_at, updated_at, revision) VALUES (?, ?, ?, ?, ?, ?, ?, 1)',
      [id, requesterId, category, subject, 'OPEN', at, at]);
    await conn.run('INSERT INTO support_ticket_entries (ticket_id, revision, author_kind, body, status, created_at) VALUES (?, 1, ?, ?, ?, ?)',
      [id, 'requester', body, 'OPEN', at]);
    return detail(id, requesterId, conn);
  });
}

function update(id, requesterId, input) {
  const staff = requesterId === null;
  if (!Number.isInteger(input.revision) || input.revision < 1) reject('VALIDATION_ERROR', 'Refresh the ticket and try again.');
  const body = text(input.body, 4000, 'Reply');
  if (staff && !states.includes(input.status)) reject('VALIDATION_ERROR', 'Choose the ticket status.');
  return db.transaction(async conn => {
    const row = await conn.get('SELECT status, revision FROM support_tickets WHERE id = ?' +
      (staff ? '' : ' AND requester_id = ?'), staff ? [id] : [id, requesterId]);
    if (!row) reject('NOT_FOUND', 'Support ticket not found.');
    if (row.revision !== input.revision) reject('CONFLICT', 'The ticket changed. Refresh it before replying.');
    if (!staff && row.status === 'RESOLVED') reject('CONFLICT', 'This ticket is resolved. Open a new ticket if you still need help.');
    if (row.revision >= 200) reject('CONFLICT', 'This ticket reached its reply limit. Open a new ticket to continue.');
    const revision = row.revision + 1;
    const status = staff ? input.status : row.status === 'WAITING_FOR_YOU' ? 'UNDER_REVIEW' : row.status;
    const at = now();
    const result = await conn.run('UPDATE support_tickets SET status = ?, updated_at = ?, revision = ? WHERE id = ? AND revision = ?' +
      (staff ? '' : ' AND requester_id = ?'), [status, at, revision, id, row.revision, ...(staff ? [] : [requesterId])]);
    if (!result.changes) reject('CONFLICT', 'The ticket changed. Refresh it before replying.');
    await conn.run('INSERT INTO support_ticket_entries (ticket_id, revision, author_kind, body, status, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      [id, revision, staff ? 'staff' : 'requester', body, status !== row.status ? status : null, at]);
    return detail(id, requesterId, conn);
  });
}

async function exportFor(userId) {
  const [tickets, entries] = await Promise.all([
    db.all('SELECT ' + fields + ' FROM support_tickets WHERE requester_id = ? ORDER BY created_at', [userId]),
    db.all(`SELECT e.ticket_id AS ticketId, e.revision, e.author_kind AS author, e.body, e.status,
           e.created_at AS createdAt FROM support_ticket_entries e JOIN support_tickets t ON t.id = e.ticket_id
           WHERE t.requester_id = ? ORDER BY e.ticket_id, e.revision`, [userId]),
  ]);
  const byTicket = new Map();
  for (const { ticketId, ...entry } of entries) {
    if (!byTicket.has(ticketId)) byTicket.set(ticketId, []);
    byTicket.get(ticketId).push(entry);
  }
  return tickets.map(ticket => ({ ...ticket, entries: byTicket.get(ticket.id) || [] }));
}

function purgeFor(userId) {
  return db.transaction(async conn => {
    await conn.run('DELETE FROM support_ticket_entries WHERE ticket_id IN (SELECT id FROM support_tickets WHERE requester_id = ?)', [userId]);
    await conn.run('DELETE FROM support_tickets WHERE requester_id = ?', [userId]);
  });
}

module.exports = { create, list, detail, update, exportFor, purgeFor };
