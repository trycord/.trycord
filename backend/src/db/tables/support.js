module.exports = (engine) => [
  `CREATE TABLE IF NOT EXISTS support_tickets (
      id            VARCHAR(64) PRIMARY KEY,
      requester_id  VARCHAR(64) NOT NULL,
      category      VARCHAR(32) NOT NULL,
      subject       VARCHAR(160) NOT NULL,
      status        VARCHAR(32) NOT NULL,
      created_at    VARCHAR(64) NOT NULL,
      updated_at    VARCHAR(64) NOT NULL,
      revision      INTEGER NOT NULL,
      FOREIGN KEY (requester_id) REFERENCES users(id) ON DELETE CASCADE
    )${engine}`,
  `CREATE TABLE IF NOT EXISTS support_ticket_entries (
      ticket_id     VARCHAR(64) NOT NULL,
      revision      INTEGER NOT NULL,
      author_kind   VARCHAR(16) NOT NULL,
      body          TEXT NOT NULL,
      status       VARCHAR(32),
      created_at    VARCHAR(64) NOT NULL,
      PRIMARY KEY (ticket_id, revision),
      FOREIGN KEY (ticket_id) REFERENCES support_tickets(id) ON DELETE CASCADE
    )${engine}`,
];
