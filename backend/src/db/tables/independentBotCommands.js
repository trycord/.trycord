'use strict';

module.exports = engine => [
  `CREATE TABLE IF NOT EXISTS independent_bot_commands (
    id VARCHAR(64) PRIMARY KEY,
    application_id VARCHAR(64) NOT NULL,
    name VARCHAR(32) NOT NULL,
    description VARCHAR(255),
    response TEXT NOT NULL,
    options TEXT,
    created_at VARCHAR(64) NOT NULL,
    updated_at VARCHAR(64) NOT NULL,
    UNIQUE (application_id, name),
    FOREIGN KEY (application_id) REFERENCES independent_bot_applications(id) ON DELETE CASCADE
  )${engine}`,
];
