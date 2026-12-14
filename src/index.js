require('dotenv').config();
const app = require('./app');
const { sequelize } = require('./models');

const PORT = process.env.PORT || 5002;

sequelize
  .authenticate()
  .then(() => {
    console.log('MySQL connected');
    app.listen(PORT, () => console.log(`TenantKit API running on port ${PORT}`));
  })
  .catch((err) => {
    console.error('Database connection failed:', err.message);
    process.exit(1);
  });
