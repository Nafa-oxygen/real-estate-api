'use strict';

const { Sequelize } = require('sequelize');

/**
 * Creates the Sequelize (ORM) instance for PostgreSQL.
 * Twelve-Factor, factor IV (Backing services): the database is an attached
 * resource identified only by DATABASE_URL.
 */
function createSequelize({ url, ssl = false, poolMax = 10, logSql = false }, logger) {
  return new Sequelize(url, {
    dialect: 'postgres',
    logging: logSql && logger ? (sql) => logger.debug({ sql }, 'SQL query') : false,
    pool: { max: poolMax, min: 0, idle: 10000, acquire: 30000 },
    dialectOptions: ssl ? { ssl: { require: true, rejectUnauthorized: true } } : {},
    define: { underscored: true, timestamps: true },
  });
}

module.exports = { createSequelize };
