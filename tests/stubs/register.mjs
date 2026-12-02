// Run with `node --import ./tests/stubs/register.mjs`: maps the gstatic Firebase SDK URLs to a local stub.
import { register } from 'node:module';
register('./hooks.mjs', import.meta.url);
