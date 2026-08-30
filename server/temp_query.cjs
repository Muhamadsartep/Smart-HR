const { Client } = require('pg');
const client = new Client({ connectionString: 'postgresql://postgres:k0rd1stan%40GMC@localhost:5432/erp_db?schema=public' });

async function run() {
  await client.connect();
  const res = await client.query('SELECT email, "customPermissions" FROM "Employee" WHERE email = $1', ['chnar@gmc.com']);
  console.log(JSON.stringify(res.rows, null, 2));
  process.exit(0);
}

run().catch(console.error);
