const { createLunchApp } = require('../server');

const { server } = createLunchApp();

module.exports = (req, res) => {
  server.emit('request', req, res);
};
