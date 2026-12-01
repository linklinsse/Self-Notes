import { afterAll, describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config.js';
import { createTestApp, prisma } from './helpers.js';

const FP = Array.from({ length: 32 }, (_, i) => i.toString(16).padStart(2, '0')).join(':');

afterAll(async () => {
  await prisma.$disconnect();
});

describe('NOTE-30: Android App Links', () => {
  it('states which signed app may open share links', async () => {
    const app = await createTestApp({ ANDROID_CERT_SHA256: ` ${FP} , ${FP.replace('00', 'FF')}` });
    try {
      const res = await app.inject({ method: 'GET', url: '/.well-known/assetlinks.json' });
      expect(res.statusCode).toBe(200);
      expect(res.headers['content-type']).toMatch(/^application\/json/);
      expect(res.json()).toEqual([
        {
          relation: ['delegate_permission/common.handle_all_urls'],
          target: {
            namespace: 'android_app',
            package_name: 'app.selfnotes',
            sha256_cert_fingerprints: [FP.toUpperCase(), FP.replace('00', 'FF').toUpperCase()],
          },
        },
      ]);
    } finally {
      await app.close();
    }
  });

  it('is not there without ANDROID_CERT_SHA256', async () => {
    const app = await createTestApp();
    try {
      expect((await app.inject({ method: 'GET', url: '/.well-known/assetlinks.json' })).statusCode).toBe(404);
    } finally {
      await app.close();
    }
  });

  it('refuses fingerprints that are not SHA-256', () => {
    const env = { DATABASE_URL: 'file:x.db', JWT_SECRET: 'x'.repeat(32) };
    expect(() => loadConfig({ ...env, ANDROID_CERT_SHA256: 'AB:CD' })).toThrow(/ANDROID_CERT_SHA256/);
  });
});
