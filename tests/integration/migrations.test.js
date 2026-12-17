'use strict';

const { Sequelize } = require('sequelize');
const { createMigrator } = require('../../src/db/migrator');

describe('PostgreSQL migrations', () => {
  let sequelize;
  let migrator;

  const tables = async () => {
    const [rows] = await sequelize.query(
      "SELECT table_name AS name FROM information_schema.tables WHERE table_schema = 'public' ORDER BY name",
    );
    return rows.map((row) => row.name);
  };

  beforeAll(() => {
    sequelize = new Sequelize(process.env.TEST_DATABASE_URL, { logging: false });
    migrator = createMigrator(sequelize);
  });
  afterAll(() => sequelize.close());

  test('all migrations are applied in order', async () => {
    const executed = await migrator.executed();
    expect(executed.map((m) => m.name)).toEqual([
      '20261218000100-create-users.js',
      '20261218000200-create-agents.js',
      '20261218000300-create-clients.js',
      '20261218000400-create-agent-clients.js',
      '20261218000500-create-contracts.js',
    ]);
    expect(await migrator.pending()).toEqual([]);
  });

  test('every migration can be reverted and re-applied', async () => {
    await migrator.down({ to: 0 });
    expect(await tables()).toEqual(['schema_migrations']);

    await migrator.up();
    expect(await tables()).toEqual(
      expect.arrayContaining(['users', 'agents', 'clients', 'agent_clients', 'contracts']),
    );
    expect(await migrator.pending()).toEqual([]);
  });
});
