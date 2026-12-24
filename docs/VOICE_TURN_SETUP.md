# Study Board Live Voice Chat — Optional STUN/TURN Setup

Study Board Live Voice Chat uses browser-native **WebRTC peer-to-peer mesh audio** (maximum **5 simultaneous voice participants** per room, 4 remote peer connections per browser). It runs on **zero paid infrastructure** by default using public STUN servers.

## Default Free Configuration (No TURN Required)

When no environment variables are set, clients use:
- `stun:stun.l.google.com:19302`
- `stun:stun1.l.google.com:19302`

Direct peer connections succeed on most home and standard broadband networks without TURN.

## Optional Environment Variables (`apps/web`)

```env
# Comma-separated STUN server URLs (optional override)
NEXT_PUBLIC_VOICE_STUN_URLS=stun:stun.l.google.com:19302,stun:stun1.l.google.com:19302

# Optional TURN URLs (DO NOT put private long-lived credentials in NEXT_PUBLIC_* vars)
# NEXT_PUBLIC_VOICE_TURN_URLS=turn:turn.example.com:3478
```

## Network Limitations & Optional TURN Relay

Strict corporate firewalls, university NATs, or symmetric mobile carrier NATs may block direct peer-to-peer UDP traffic. In those cases, users will see a **Failed** peer status with a **Retry** button, while Study Board drawing/chat continues working normally.

To support strict NAT deployments:
1. Run an open-source TURN relay (such as **coturn**) with ephemeral HMAC time-limited credentials (`use-auth-secret`), **or** use a free-tier managed TURN relay.
2. Issue **short-lived** credentials from an authenticated server endpoint (never expose long-lived TURN secrets inside `apps/web` or `NEXT_PUBLIC_*` environment variables).
3. Pass those ephemeral entries into `buildVoiceIceConfig({ dynamicTurnServers })`.

## Privacy Notes
- Live audio travels directly peer-to-peer between browsers and never passes through the Node.js WebSocket server.
- No audio, SDP offers/answers, ICE candidates, or microphone streams are recorded or stored in `localStorage`, `IndexedDB`, or MongoDB.
- Because WebRTC establishes direct peer connections, connected participants in the same voice room may observe each other's network IP addresses.
