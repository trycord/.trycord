'use strict';
const { parentPort, threadId } = require('node:worker_threads');
const { wordsOf } = require('./search-words');
if (!parentPort) throw new Error('CPU worker must run in a worker thread');
parentPort.on('message', ({id, texts}) => {
  try {
    // The parent admits only bounded text batches. No job IDs, credentials,
    // database configuration or arbitrary executables are passed here.
    parentPort.postMessage({id, threadId, words:texts.map(wordsOf)});
  } catch { parentPort.postMessage({id,threadId,error:true}); }
});
