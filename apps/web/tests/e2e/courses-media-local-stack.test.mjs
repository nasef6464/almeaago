import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateMediaStack, startOwnedRedis } from './courses-media-local-stack.mjs';
const good = { E2E_ISOLATED_STACK:'1', E2E_DATABASE_URL:'postgres://test:test@127.0.0.1:5432/doc25_test?sslmode=disable', E2E_API_BIN:'local-api', E2E_REDIS_BIN:'redis-server' };
test('valid disposable loopback configuration', () => assert.deepEqual(validateMediaStack(good), {redisPort:16388,r2Port:19090}));
for (const [name, change] of [
 ['no opt-in',{E2E_ISOLATED_STACK:'0'}], ['remote web',{E2E_WEB_URL:'http://example.invalid:14182'}], ['remote API',{E2E_API_URL:'http://example.invalid:18089'}], ['remote DB',{E2E_DATABASE_URL:'postgres://example.invalid/doc25_test?sslmode=disable'}], ['non-disposable DB',{E2E_DATABASE_URL:'postgres://localhost/doc25?sslmode=disable'}], ['production DB',{E2E_DATABASE_URL:'postgres://localhost/prod_test?sslmode=disable'}], ['fallback DB parameters',{E2E_DATABASE_URL:'postgres://localhost/doc25_test?sslmode=disable&host=example.invalid'}], ['missing SSL mode',{E2E_DATABASE_URL:'postgres://localhost/doc25_test'}], ['missing Redis binary',{E2E_REDIS_BIN:''}], ['invalid port',{E2E_REDIS_PORT:'NaN'}], ['shared port',{E2E_REDIS_PORT:'19090'}], ['HTTP credentials',{E2E_WEB_URL:'http://test:secret@localhost:14182'}]
]) test(name, () => assert.throws(() => validateMediaStack({...good,...change})));
test('missing Redis binary fails closed', async () => await assert.rejects(startOwnedRedis('/nonexistent/ch397-redis', 16388), /failed to start/));
