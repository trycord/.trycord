'use strict';

module.exports = engine => [
  `CREATE TABLE IF NOT EXISTS independent_bot_applications (
    id VARCHAR(64) PRIMARY KEY,
    owner_user_id VARCHAR(64) NOT NULL,
    name VARCHAR(64) NOT NULL,
    description TEXT,
    scopes TEXT NOT NULL,
    token_hash VARCHAR(64) NOT NULL UNIQUE,
    install_code VARCHAR(64) NOT NULL UNIQUE,
    install_enabled INTEGER NOT NULL DEFAULT 1,
    created_at VARCHAR(64) NOT NULL,
    updated_at VARCHAR(64) NOT NULL,
    FOREIGN KEY (owner_user_id) REFERENCES users(id) ON DELETE CASCADE
  )${engine}`,
  `CREATE TABLE IF NOT EXISTS independent_bot_installations (
    id VARCHAR(64) PRIMARY KEY,
    application_id VARCHAR(64) NOT NULL,
    child_app_id VARCHAR(64) NOT NULL UNIQUE,
    target_server_id VARCHAR(64) NOT NULL,
    installed_by VARCHAR(64) NOT NULL,
    scopes TEXT NOT NULL,
    installed_at VARCHAR(64) NOT NULL,
    revoked_at VARCHAR(64),
    active_slot INTEGER,
    UNIQUE (application_id, target_server_id, active_slot),
    FOREIGN KEY (application_id) REFERENCES independent_bot_applications(id) ON DELETE CASCADE,
    FOREIGN KEY (child_app_id) REFERENCES bot_applications(id) ON DELETE CASCADE,
    FOREIGN KEY (target_server_id) REFERENCES servers(id) ON DELETE CASCADE
  )${engine}`,
];
