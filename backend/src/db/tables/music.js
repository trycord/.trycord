module.exports = (engine) => ['users', 'channels'].map(parent => {
  const name = parent === 'users' ? 'profile_music' : 'channel_music';
  return `CREATE TABLE IF NOT EXISTS ${name} (
    owner_id VARCHAR(64) PRIMARY KEY,
    revision VARCHAR(64) NOT NULL,
    filename VARCHAR(150) NOT NULL,
    content_type VARCHAR(32) NOT NULL,
    size_bytes INTEGER NOT NULL,
    content MEDIUMBLOB NOT NULL,
    FOREIGN KEY (owner_id) REFERENCES ${parent}(id) ON DELETE CASCADE
  )${engine}`;
});
