'use strict';

const { startFederatedInstance } = require('./helpers');

startFederatedInstance(process.argv[2], {
  ALLOW_TEST_HOOKS: 'false',
  TRYCORD_APP_MOUNT: '/app',
  TRYCORD_CLIENT_DIR: require('node:path').resolve(__dirname, '../../../frontend/dist'),
}, { jobs: false }).then(instance => {
  process.on('message', async message => {
    if (message === 'stop') { await instance.stop(); process.disconnect(); }
  });
  process.send({ baseUrl: instance.baseUrl, dir: instance.dir });
}).catch(error => {
  console.error(error);
  process.exitCode = 1;
  process.disconnect();
});
