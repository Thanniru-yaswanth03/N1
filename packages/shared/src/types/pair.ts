export type PairSessionStatus =
  | 'WAITING_GUEST'
  | 'PENDING_CONFIRMATION'
  | 'CONNECTED'
  | 'REVOKED'
  | 'EXPIRED';

export type PairRole = 'host' | 'guest';

export interface PairSessionSummary {
  code: string;
  status: PairSessionStatus;
  hostLabel: string;
  guestLabel: string | null;
  hostConfirmed: boolean;
  guestConfirmed: boolean;
  createdAt: string;
  expiresAt: string;
}

export type PairSocketClientMessage =
  | {
      type: 'AUTH';
      code: string;
      pairToken: string;
    }
  | {
      type: 'SDP_OFFER';
      sdp: string;
    }
  | {
      type: 'SDP_ANSWER';
      sdp: string;
    }
  | {
      type: 'ICE_CANDIDATE';
      candidate: {
        candidate: string;
        sdpMid?: string | null;
        sdpMLineIndex?: number | null;
      };
    }
  | {
      type: 'PEER_STATE';
      action: 'DISCONNECT' | 'FALLBACK_DROP';
      dropCode?: string;
    };

export type PairSocketServerMessage =
  | {
      type: 'AUTHENTICATED';
      role: PairRole;
      session: PairSessionSummary;
      peerOnline: boolean;
    }
  | {
      type: 'SESSION_UPDATE';
      session: PairSessionSummary;
      peerOnline: boolean;
    }
  | {
      type: 'SDP_OFFER';
      fromRole: PairRole;
      sdp: string;
    }
  | {
      type: 'SDP_ANSWER';
      fromRole: PairRole;
      sdp: string;
    }
  | {
      type: 'ICE_CANDIDATE';
      fromRole: PairRole;
      candidate: {
        candidate: string;
        sdpMid?: string | null;
        sdpMLineIndex?: number | null;
      };
    }
  | {
      type: 'PEER_DISCONNECTED';
      reason: string;
    }
  | {
      type: 'SESSION_REVOKED';
      reason: string;
    }
  | {
      type: 'FALLBACK_DROP_SHARED';
      fromRole: PairRole;
      dropCode: string;
    }
  | {
      type: 'ERROR';
      code: string;
      message: string;
    };
