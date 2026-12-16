import { z } from 'zod';

const DEVICE_LABEL_SCHEMA = z.string().trim().min(1).max(40);
const PAIR_CODE_SCHEMA = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{6}$/, 'Invalid pairing code format');

export const createPairSessionSchema = z.object({
  hostLabel: DEVICE_LABEL_SCHEMA.optional().default('Host Browser'),
  ttlSeconds: z.number().int().min(60).max(300).optional().default(180),
});

export const redeemPairSessionSchema = z.object({
  code: PAIR_CODE_SCHEMA,
  redeemNonce: z
    .string()
    .trim()
    .regex(/^[a-f0-9]{16,128}$/i, 'Invalid QR credential format')
    .optional(),
  guestLabel: DEVICE_LABEL_SCHEMA.optional().default('Paired Device'),
});

export const pairSocketClientMessageSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('AUTH'),
    code: PAIR_CODE_SCHEMA,
    pairToken: z.string().trim().min(16).max(200),
  }),
  z.object({
    type: z.literal('SDP_OFFER'),
    sdp: z.string().min(10).max(64000),
  }),
  z.object({
    type: z.literal('SDP_ANSWER'),
    sdp: z.string().min(10).max(64000),
  }),
  z.object({
    type: z.literal('ICE_CANDIDATE'),
    candidate: z.object({
      candidate: z.string().max(4096),
      sdpMid: z.string().max(128).nullable().optional(),
      sdpMLineIndex: z.number().int().min(0).max(64).nullable().optional(),
    }),
  }),
  z.object({
    type: z.literal('PEER_STATE'),
    action: z.enum(['DISCONNECT', 'FALLBACK_DROP']),
    dropCode: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z0-9]{6}$/)
      .optional(),
  }),
]);
