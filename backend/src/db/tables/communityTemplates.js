module.exports = engine => [
  `CREATE TABLE IF NOT EXISTS community_templates (
    id           VARCHAR(64) PRIMARY KEY,
    server_id    VARCHAR(64) NOT NULL UNIQUE,
    owner_id     VARCHAR(64) NOT NULL,
    title        VARCHAR(64) NOT NULL,
    summary      TEXT NOT NULL,
    layout       TEXT NOT NULL,
    published_at VARCHAR(64) NOT NULL,
    FOREIGN KEY (server_id) REFERENCES servers(id) ON DELETE CASCADE
  )${engine}`,
];
