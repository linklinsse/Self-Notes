import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';

/** The Android app's id (frontend/android/app/build.gradle, applicationId). */
export const ANDROID_PACKAGE = 'app.selfnotes';

const AssetLinksSchema = z.array(
  z.object({
    relation: z.array(z.string()),
    target: z.object({
      namespace: z.literal('android_app'),
      package_name: z.string(),
      sha256_cert_fingerprints: z.array(z.string()),
    }),
  }),
);

/**
 * NOTE-30: Android App Links. The server states that the app signed with ANDROID_CERT_SHA256 may
 * open its links (https://<server>/s/<token>). Without the variable, the route does not exist (404).
 */
export const appLinksRoutes: FastifyPluginAsyncZod = async (app) => {
  const fingerprints = app.config.androidCertSha256;
  if (fingerprints.length === 0) return;
  app.get(
    '/.well-known/assetlinks.json',
    {
      schema: {
        tags: ['health'],
        summary: 'Android App Links: the app allowed to open share links (ANDROID_CERT_SHA256)',
        security: [],
        response: { 200: AssetLinksSchema },
      },
    },
    async () => [
      {
        relation: ['delegate_permission/common.handle_all_urls'],
        target: { namespace: 'android_app' as const, package_name: ANDROID_PACKAGE, sha256_cert_fingerprints: fingerprints },
      },
    ],
  );
};
