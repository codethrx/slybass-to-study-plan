// Creates an admin account from the terminal.
//
// Usage:
//   npm run create-admin                                  (asks questions)
//   npm run create-admin -- "Admin Name" admin@school.com secret123
import readline from 'node:readline/promises';
import { createUser } from './auth.js';

let [name, email, password] = process.argv.slice(2);

// If the details weren't passed as arguments, ask for them
if (!name || !email || !password) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  console.log('\nCreate an admin account\n');
  name = await rl.question('Name:     ');
  email = await rl.question('Email:    ');
  password = await rl.question('Password (min 6 characters): ');
  rl.close();
}

const { user, error } = await createUser({ name, email, password }, 'admin');

if (error) {
  console.error(`\n✖ Could not create admin: ${error}\n`);
  process.exit(1);
}

console.log(`\n✔ Admin created: ${user.name} <${user.email}>`);
console.log('  Start the app with "npm run dev" and log in with this email and password.\n');
