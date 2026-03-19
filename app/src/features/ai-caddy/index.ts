/**
 * AI Caddy Feature — public API
 */

export {
  sendCaddyMessage,
  buildOfflineFallback,
  createMessageId,
  type ChatMessage,
} from './chat-service';

export { default as CaddyChatScreen } from './caddy-chat-screen';
export { default as OfflineFallbackCard } from './offline-fallback-card';
