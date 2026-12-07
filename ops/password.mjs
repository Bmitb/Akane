import { createInterface } from 'node:readline/promises';
import { hashPassword } from './auth.mjs';

const input = createInterface({ input: process.stdin });
try {
  for await (const password of input) {
    console.log(await hashPassword(password));
    break;
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally { input.close(); }
