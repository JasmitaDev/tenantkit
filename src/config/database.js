const { Sequelize } = require('sequelize');

// MySQL in dev/prod. Tests use in-memory SQLite (DB_DIALECT=sqlite) so they run without a server.
const sequelize =
  process.env.DB_DIALECT === 'sqlite'
    ? new Sequelize({ dialect: 'sqlite', storage: ':memory:', logging: false })
    : new Sequelize(process.env.DB_NAME, process.env.DB_USER, process.env.DB_PASS, {
        host: process.env.DB_HOST,
        port: Number(process.env.DB_PORT || 3306),
        dialect: 'mysql',
        logging: false,
        define: { underscored: true },
        pool: { max: 10, min: 0, idle: 10000 },
      });

module.exports = sequelize;
