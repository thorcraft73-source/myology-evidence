'use strict';
const grading = require('./grade');
const checking = require('./check');

module.exports = { ...grading, ...checking };
