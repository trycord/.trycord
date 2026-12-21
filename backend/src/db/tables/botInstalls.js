'use strict';

module.exports = (engine) => [
  `CREATE TABLE IF NOT EXISTS bot_install_links (
    id VARCHAR(64) PRIMARY KEY,
    source_app_id VARCHAR(64) NOT NULL,
    code_hash VARCHAR(64) NOT NULL UNIQUE,
    scopes TEXT NOT NULL,
    created_at VARCHAR(64) NOT NULL,
    expires_at VARCHAR(64) NOT NULL,
    revoked_at VARCHAR(64),
    target_server_id VARCHAR(64),
    FOREIGN KEY (source_app_id) REFERENCES bot_applications(id) ON DELETE CASCADE
  )${engine}`,
  `CREATE TABLE IF NOT EXISTS bot_installations (
    id VARCHAR(64) PRIMARY KEY,
    source_app_id VARCHAR(64) NOT NULL,
    child_app_id VARCHAR(64) NOT NULL UNIQUE,
    target_server_id VARCHAR(64) NOT NULL,
    installed_by VARCHAR(64) NOT NULL,
    scopes TEXT NOT NULL,
    installed_at VARCHAR(64) NOT NULL,
    revoked_at VARCHAR(64),
    active_slot INTEGER,
    UNIQUE (source_app_id, target_server_id, active_slot),
    FOREIGN KEY (source_app_id) REFERENCES bot_applications(id) ON DELETE CASCADE,
    FOREIGN KEY (child_app_id) REFERENCES bot_applications(id) ON DELETE CASCADE,
    FOREIGN KEY (target_server_id) REFERENCES servers(id) ON DELETE CASCADE
  )${engine}`,
];
