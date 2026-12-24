module.exports = {
  apps: [{
    name: 'trycord-api',
    script: './src/server.js',
    // API-only deployment: use this checkout, never another clone.
    cwd: __dirname,
    env_file: '.env',
    interpreter: 'node',
    exec_mode: 'fork',
    instances: 1,
    autorestart: true,
    watch: false,
    max_memory_restart: '1G'
  }]
};
