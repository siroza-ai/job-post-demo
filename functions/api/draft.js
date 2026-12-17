import { handleAssistRequest } from '../../lib/assist-core.js';

// Cloudflare Pages の原稿 API を共通処理へ渡す。
export async function onRequest(context) {
  return handleAssistRequest(context.request, context.env, {
    clientIp: context.request.headers.get('CF-Connecting-IP') || 'unknown',
    fetchImpl: context.fetch ?? fetch,
  });
}
