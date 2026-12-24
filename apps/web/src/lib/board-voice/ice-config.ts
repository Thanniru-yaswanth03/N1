/**
 * Configurable STUN/TURN ICE server parser for Study Board WebRTC mesh voice.
 *
 * Security rules:
 * - Never embed private or long-lived TURN credentials in frontend code.
 * - Free public STUN works without TURN when direct peer connectivity succeeds.
 * - Optional short-lived TURN servers can be configured via env or supplied dynamically.
 */

export const DEFAULT_STUN_SERVERS: readonly string[] = [
  'stun:stun.l.google.com:19302',
  'stun:stun1.l.google.com:19302',
];

export interface ParsedVoiceIceConfig {
  iceServers: RTCIceServer[];
  hasTurn: boolean;
}

export function buildVoiceIceConfig(options?: {
  stunUrlsEnv?: string;
  turnUrlsEnv?: string;
  dynamicTurnServers?: RTCIceServer[];
}): ParsedVoiceIceConfig {
  const stunRaw = options?.stunUrlsEnv ?? process.env.NEXT_PUBLIC_VOICE_STUN_URLS ?? '';
  const stunUrls = stunRaw
    .split(',')
    .map(s => s.trim())
    .filter(s => /^stuns?:[^\s]+$/i.test(s));

  const iceServers: RTCIceServer[] = [
    {
      urls: stunUrls.length > 0 ? stunUrls : [...DEFAULT_STUN_SERVERS],
    },
  ];

  let hasTurn = false;

  // Dynamic short-lived TURN entries (e.g. from an optional credential endpoint)
  if (Array.isArray(options?.dynamicTurnServers)) {
    for (const server of options!.dynamicTurnServers) {
      if (server && server.urls) {
        iceServers.push(server);
        const list = Array.isArray(server.urls) ? server.urls : [server.urls];
        if (list.some(u => /^turns?:/i.test(u))) hasTurn = true;
      }
    }
  }

  // Optional credential-less TURN URLs from public env (secrets must NEVER live in NEXT_PUBLIC_*)
  const turnRaw = options?.turnUrlsEnv ?? process.env.NEXT_PUBLIC_VOICE_TURN_URLS ?? '';
  const turnUrls = turnRaw
    .split(',')
    .map(s => s.trim())
    .filter(s => /^turns?:[^\s]+$/i.test(s));
  if (turnUrls.length > 0) {
    iceServers.push({ urls: turnUrls });
    hasTurn = true;
  }

  return { iceServers, hasTurn };
}
