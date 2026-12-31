const { parentPort, workerData } = require('node:worker_threads');
const { exportSalesHistory } = require('./sales-history-export.cjs');

exportSalesHistory(workerData.databasePath, workerData.destination, workerData.request, undefined, workerData.temporary)
  .then((result) => parentPort.postMessage({ result }))
  .catch((error) => parentPort.postMessage({ error: error.message }));
