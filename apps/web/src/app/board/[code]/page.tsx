'use client';

import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import {
  BoardElement,
  BoardShapeType,
  BoardTemplate,
  BoardVoiceRoomState,
  ConnectedBoardUser,
  BoardChatMessage,
  MAX_BOARD_VOICE_PARTICIPANTS,
  getTemplateElements,
} from '@n1/shared';
import type {
  BoardVoiceManager,
  PeerVoiceConnectionState,
} from '../../../lib/board-voice/voice-manager';
import {
  classifyBoardLoadError,
  fetchBoardRoom,
  connectBoardSocket,
  syncBoardElements,
  clearBoardElements,
  claimBoardHost,
  saveCreatorToken,
  BoardRoomDetail,
  BoardConnectionStatus,
  getStoredCreatorToken,
  isUserKickedLocally,
  markUserKicked,
} from '../../../lib/board-client';
import {
  exportBoardAsPng,
  exportBoardAsSvg,
  exportBoardAsJson,
  renderBoardToPngBlob,
} from '../../../lib/board-export';
import { fileToBoundedBoardImageElement } from '../../../lib/board-image';
import {
  BOARD_TARGET,
  IMAGE_STUDIO_TARGET,
  PDF_STUDIO_TARGET,
  handoffStore,
  useIncomingToolHandoff,
} from '../../../lib/handoff/handoff-store';
import type { ResolvedToolHandoff } from '../../../lib/handoff/types';
import { dispatchFilesToDropStaging } from '../../../lib/handoff/cross-pillar';
import { BoardCanvas, RemoteLiveStroke } from '../../../components/board/BoardCanvas';
import { BoardToolbar, CanvasTool } from '../../../components/board/BoardToolbar';
import { BoardHeader } from '../../../components/board/BoardHeader';
import { BoardSidePanel, BoardSidePane } from '../../../components/board/BoardSidePanel';
import { BoardIcons } from '../../../components/board/BoardIcons';
import { ReactionOverlay, FloatingReactionItem } from '../../../components/board/ReactionOverlay';

export default function StudyBoardRoomPage() {
  const params = useParams();
  const router = useRouter();
  const searchParams = useSearchParams();
  const roomCode = ((params?.code as string) || '').toUpperCase().trim();

  // Read host/creator token from URL query params (e.g. ?host=cr_... or ?token=cr_...)
  useEffect(() => {
    if (!roomCode || !searchParams) return;
    const urlToken = searchParams.get('host') || searchParams.get('token') || searchParams.get('creatorToken');
    if (urlToken) {
      saveCreatorToken(roomCode, urlToken);
      setIsCreator(true);
      setUserRole('admin');
    }
  }, [roomCode, searchParams]);

  // Room metadata & Role state
  const [room, setRoom] = useState<BoardRoomDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<{
    title: string;
    message: string;
  } | null>(null);
  const [isExpired, setIsExpired] = useState(false);
  const [isCreator, setIsCreator] = useState<boolean>(false);
  const [userRole, setUserRole] = useState<'admin' | 'participant'>('participant');
  const [allowParticipantEditing, setAllowParticipantEditing] = useState<boolean>(true);

  // Classroom / Presentation mode
  const [presenterUserId, setPresenterUserId] = useState<string | null>(null);
  const [isFollowingPresenter, setIsFollowingPresenter] = useState<boolean>(true);
  const [remoteViewport, setRemoteViewport] = useState<{ panX: number; panY: number; zoom: number } | null>(null);

  // Live streaming strokes & activity
  const [remoteLiveStrokes, setRemoteLiveStrokes] = useState<Map<string, RemoteLiveStroke>>(new Map());
  const [recentActivity, setRecentActivity] = useState<{
    userName: string;
    action: string;
    details?: string;
    timestamp: number;
  } | null>(null);
  const activityTimerRef = useRef<NodeJS.Timeout | null>(null);
  const toastTimerRef = useRef<NodeJS.Timeout | null>(null);
  const reactionTimersRef = useRef<Set<NodeJS.Timeout>>(new Set());
  const [boardToast, setBoardToast] = useState<string | null>(null);

  const showBoardToast = useCallback((message: string) => {
    setBoardToast(message);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setBoardToast(null), 3500);
  }, []);

  // Active canvas state
  const [elements, setElements] = useState<BoardElement[]>([]);
  const [activeTool, setActiveTool] = useState<CanvasTool>('select');
  const [activeColor, setActiveColor] = useState<string>('#ff8048');
  const [strokeWidth, setStrokeWidth] = useState<number>(2);
  const [activeShape, setActiveShape] = useState<BoardShapeType>('rectangle');
  const [zoom, setZoom] = useState<number>(1.0);

  // Undo / Redo history
  const [history, setHistory] = useState<BoardElement[][]>([]);
  const [historyIndex, setHistoryIndex] = useState<number>(-1);
  const historyIndexRef = useRef<number>(-1);
  const historyRef = useRef<BoardElement[][]>([]);

  // Collaboration state
  const [isConnected, setIsConnected] = useState<boolean>(false);
  const [connectionStatus, setConnectionStatus] = useState<BoardConnectionStatus>('CONNECTING');
  const [peerUsers, setPeerUsers] = useState<ConnectedBoardUser[]>([]);
  const [currentUser, setCurrentUser] = useState<ConnectedBoardUser | null>(null);
  const socketRef = useRef<ReturnType<typeof connectBoardSocket> | null>(null);
  const voiceManagerRef = useRef<BoardVoiceManager | null>(null);
  const voiceManagerInitPromiseRef = useRef<Promise<BoardVoiceManager> | null>(null);
  const voiceManagerInitGenRef = useRef(0);
  const [voiceState, setVoiceState] = useState<BoardVoiceRoomState>({
    enabled: true,
    maxParticipants: MAX_BOARD_VOICE_PARTICIPANTS,
    participants: [],
  });
  const [voiceJoined, setVoiceJoined] = useState(false);
  const [voiceListenOnly, setVoiceListenOnly] = useState(false);
  const [voiceMuted, setVoiceMuted] = useState(true);
  const [voicePttEnabled, setVoicePttEnabled] = useState(false);
  const [voicePttActive, setVoicePttActive] = useState(false);
  const [voiceAutoplayBlocked, setVoiceAutoplayBlocked] = useState(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [voicePeerStates, setVoicePeerStates] = useState<Record<string, PeerVoiceConnectionState>>({});
  const [voiceSpeakingIds, setVoiceSpeakingIds] = useState<Record<string, boolean>>({});
  const [voicePeerVolumes, setVoicePeerVolumes] = useState<Record<string, number>>({});
  const [voiceAudioDevices, setVoiceAudioDevices] = useState<MediaDeviceInfo[]>([]);
  const [voiceSelectedDeviceId, setVoiceSelectedDeviceId] = useState('');
  const voiceJoinedRef = useRef(false);
  const voiceMutedRef = useRef(true);
  const voiceListenOnlyRef = useRef(false);
  const voicePttEnabledRef = useRef(false);
  const voicePttActiveRef = useRef(false);
  const voiceRestrictedRef = useRef(false);

  useEffect(() => {
    voiceJoinedRef.current = voiceJoined;
    voiceMutedRef.current = voiceMuted;
    voiceListenOnlyRef.current = voiceListenOnly;
    voicePttEnabledRef.current = voicePttEnabled;
    voicePttActiveRef.current = voicePttActive;
  }, [voiceJoined, voiceMuted, voiceListenOnly, voicePttEnabled, voicePttActive]);

  const disposeVoiceSession = useCallback(() => {
    voiceManagerInitGenRef.current += 1;
    voiceManagerInitPromiseRef.current = null;
    if (voiceManagerRef.current) {
      voiceManagerRef.current.dispose();
      voiceManagerRef.current = null;
    }
    setVoiceJoined(false);
    setVoiceListenOnly(false);
    setVoiceMuted(true);
    setVoicePttActive(false);
    setVoiceAutoplayBlocked(false);
    setVoicePeerStates({});
    setVoiceSpeakingIds({});
    voiceRestrictedRef.current = false;
  }, []);

  const ensureVoiceManager = useCallback(async (selfUserId: string) => {
    if (voiceManagerRef.current) return voiceManagerRef.current;
    if (voiceManagerInitPromiseRef.current) return voiceManagerInitPromiseRef.current;
    const initGen = ++voiceManagerInitGenRef.current;
    const initPromise = (async () => {
      const mod = await import('../../../lib/board-voice/voice-manager');
      if (!mod.isWebRtcVoiceSupported()) {
        throw new Error('This browser does not support WebRTC voice chat.');
      }
      const mgr = new mod.BoardVoiceManager(selfUserId, {
        onSendSignal: (targetUserId, signalType, payload) => {
          socketRef.current?.sendVoiceSignal(targetUserId, signalType, payload);
        },
        onPeerStateChange: (peerUserId, state) => {
          setVoicePeerStates(prev => ({ ...prev, [peerUserId]: state }));
        },
        onSpeakingChange: (userId, speaking) => {
          setVoiceSpeakingIds(prev => (prev[userId] === speaking ? prev : { ...prev, [userId]: speaking }));
        },
        onAutoplayBlocked: blocked => setVoiceAutoplayBlocked(blocked),
        onError: message => {
          setVoiceError(message);
          setVoiceMuted(true);
          socketRef.current?.sendVoiceSetSelfState(true);
        },
      });
      if (voiceManagerInitGenRef.current !== initGen) {
        mgr.dispose();
        throw new Error('Voice initialization was cancelled.');
      }
      voiceManagerRef.current = mgr;
      return mgr;
    })();
    voiceManagerInitPromiseRef.current = initPromise;
    try {
      return await initPromise;
    } finally {
      if (voiceManagerInitGenRef.current === initGen) {
        voiceManagerInitPromiseRef.current = null;
      }
    }
  }, []);

  const handleJoinVoice = useCallback(
    async (listenOnly: boolean) => {
      const me = currentUserRef.current;
      if (!me) {
        setVoiceError('Wait until the board finishes connecting before joining voice.');
        return;
      }
      setVoiceError(null);
      try {
        const mgr = await ensureVoiceManager(me.id);
        let actualListenOnly = listenOnly;
        if (!listenOnly) {
          try {
            await mgr.acquireMicrophone(voiceSelectedDeviceId || undefined);
            const devices = await mgr.listAudioInputs();
            setVoiceAudioDevices(devices);
          } catch (micErr) {
            const mod = await import('../../../lib/board-voice/voice-manager');
            setVoiceError(mod.mapMicrophoneErrorMessage(micErr));
            actualListenOnly = true;
          }
        }
        setVoiceJoined(true);
        setVoiceListenOnly(actualListenOnly);
        setVoiceMuted(true);
        socketRef.current?.sendVoiceJoin(actualListenOnly, true);
        setActivePane('voice');
      } catch (err) {
        setVoiceError(err instanceof Error ? err.message : 'Unable to start voice chat.');
      }
    },
    [ensureVoiceManager, voiceSelectedDeviceId]
  );

  const handleLeaveVoice = useCallback(() => {
    socketRef.current?.sendVoiceLeave();
    disposeVoiceSession();
  }, [disposeVoiceSession]);

  const handleToggleVoiceMute = useCallback(async () => {
    if (!voiceJoinedRef.current || voiceListenOnlyRef.current) return;
    if (voiceRestrictedRef.current) {
      setVoiceError('Speaking is currently restricted by the host.');
      return;
    }
    const nextMuted = !voiceMutedRef.current;
    if (!nextMuted && voiceManagerRef.current && !voiceManagerRef.current.getHasLocalMicTrack()) {
      try {
        await voiceManagerRef.current.acquireMicrophone(voiceSelectedDeviceId || undefined);
        const devices = await voiceManagerRef.current.listAudioInputs();
        setVoiceAudioDevices(devices);
      } catch (micErr) {
        const mod = await import('../../../lib/board-voice/voice-manager');
        setVoiceError(mod.mapMicrophoneErrorMessage(micErr));
        return;
      }
    }
    voiceManagerRef.current?.setLocalMuted(nextMuted);
    setVoiceMuted(nextMuted);
    socketRef.current?.sendVoiceSetSelfState(nextMuted, false);
  }, [voiceSelectedDeviceId]);

  const handleSwitchToListenOnly = useCallback(() => {
    voiceManagerRef.current?.releaseLocalMicrophone();
    setVoiceListenOnly(true);
    setVoiceMuted(true);
    setVoicePttActive(false);
    socketRef.current?.sendVoiceSetSelfState(true, true);
  }, []);

  const handleSwitchToMicMode = useCallback(async () => {
    const me = currentUserRef.current;
    if (!me) return;
    if (voiceRestrictedRef.current) {
      setVoiceError('Speaking is currently restricted by the host.');
      return;
    }
    setVoiceError(null);
    try {
      const mgr = await ensureVoiceManager(me.id);
      await mgr.acquireMicrophone(voiceSelectedDeviceId || undefined);
      const devices = await mgr.listAudioInputs();
      setVoiceAudioDevices(devices);
      setVoiceListenOnly(false);
      setVoiceMuted(true); // Always starts muted when switching on mic
      socketRef.current?.sendVoiceSetSelfState(true, false);
    } catch (micErr) {
      const mod = await import('../../../lib/board-voice/voice-manager');
      setVoiceError(mod.mapMicrophoneErrorMessage(micErr));
    }
  }, [ensureVoiceManager, voiceSelectedDeviceId]);

  const handlePttStart = useCallback(() => {
    if (!voiceJoinedRef.current || voiceListenOnlyRef.current || voiceRestrictedRef.current || !voicePttEnabledRef.current) {
      return;
    }
    if (!voiceManagerRef.current?.getHasLocalMicTrack()) return;
    voiceManagerRef.current.setLocalMuted(false);
    setVoicePttActive(true);
    setVoiceMuted(false);
    socketRef.current?.sendVoiceSetSelfState(false, false);
  }, []);

  const handlePttEnd = useCallback(() => {
    if (!voicePttActiveRef.current && voiceMutedRef.current) return;
    voiceManagerRef.current?.setLocalMuted(true);
    setVoicePttActive(false);
    setVoiceMuted(true);
    socketRef.current?.sendVoiceSetSelfState(true);
  }, []);

  const handleToggleVoicePtt = useCallback((enabled: boolean) => {
    setVoicePttEnabled(enabled);
    if (enabled && !voiceMutedRef.current) {
      voiceManagerRef.current?.setLocalMuted(true);
      setVoiceMuted(true);
      setVoicePttActive(false);
      socketRef.current?.sendVoiceSetSelfState(true);
    }
  }, []);

  const handleSelectVoiceDevice = useCallback(
    async (deviceId: string) => {
      setVoiceSelectedDeviceId(deviceId);
      if (voiceJoinedRef.current && !voiceListenOnlyRef.current && voiceManagerRef.current) {
        try {
          await voiceManagerRef.current.acquireMicrophone(deviceId || undefined);
          voiceManagerRef.current.setLocalMuted(voiceMutedRef.current);
        } catch (micErr) {
          const mod = await import('../../../lib/board-voice/voice-manager');
          setVoiceError(mod.mapMicrophoneErrorMessage(micErr));
        }
      }
    },
    []
  );

  // Push-to-talk keyboard shortcut (Alt+V) + automatic safety mute on blur / visibility change
  useEffect(() => {
    const isTypingTarget = (target: EventTarget | null) => {
      if (!(target instanceof HTMLElement)) return false;
      const tag = target.tagName;
      return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (!voicePttEnabledRef.current || !voiceJoinedRef.current || voiceListenOnlyRef.current) return;
      if (e.repeat || !e.altKey || e.key.toLowerCase() !== 'v') return;
      if (isTypingTarget(e.target)) return;
      if (document.querySelector('[role="dialog"]')) return;
      e.preventDefault();
      handlePttStart();
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === 'v' || e.key === 'Alt') {
        if (voicePttActiveRef.current) handlePttEnd();
      }
    };

    const onSafetyMute = () => {
      if (voicePttActiveRef.current) handlePttEnd();
    };

    const onVisibility = () => {
      if (document.hidden && voicePttActiveRef.current) handlePttEnd();
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onSafetyMute);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onSafetyMute);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [handlePttStart, handlePttEnd]);

  // Unified right side panel ('people' | 'share' | 'chat' | 'templates' | null)
  const [activePane, setActivePane] = useState<BoardSidePane | null>(null);
  const lastPaneTriggerRef = useRef<BoardSidePane | null>(null);
  const [chatMessages, setChatMessages] = useState<BoardChatMessage[]>([]);
  const [unreadMessageCount, setUnreadMessageCount] = useState(0);
  const activePaneRef = useRef<BoardSidePane | null>(activePane);
  useEffect(() => {
    activePaneRef.current = activePane;
    if (activePane === 'chat') {
      setUnreadMessageCount(0);
    }
    requestAnimationFrame(() => {
      window.dispatchEvent(new Event('resize'));
    });
  }, [activePane]);

  // Open People sidebar by default on roomy desktop screens, closed on mobile/short landscape
  useEffect(() => {
    if (typeof window !== 'undefined' && window.innerWidth > 820 && window.innerHeight > 500) {
      setActivePane('people');
    }
  }, []);

  const handleTogglePane = useCallback((pane: BoardSidePane) => {
    lastPaneTriggerRef.current = pane;
    setActivePane(prev => {
      const next = prev === pane ? null : pane;
      if (next === 'chat') setUnreadMessageCount(0);
      return next;
    });
  }, []);

  const handleClosePane = useCallback(() => {
    const trigger = lastPaneTriggerRef.current;
    setActivePane(null);
    requestAnimationFrame(() => {
      if (trigger === 'share') {
        document.getElementById('board-share-btn')?.focus();
      } else if (trigger === 'people') {
        document.getElementById('board-people-toggle')?.focus();
      }
    });
  }, []);

  // Raise hand & Reactions state
  const [handRaised, setHandRaised] = useState<boolean>(false);
  const [floatingReactions, setFloatingReactions] = useState<FloatingReactionItem[]>([]);

  // Kicked modal notification
  const [kickedModalReason, setKickedModalReason] = useState<string | null>(null);
  const [pendingTemplate, setPendingTemplate] = useState<BoardTemplate | null>(null);
  const [pendingBoardHandoff, setPendingBoardHandoff] = useState<ResolvedToolHandoff | null>(null);

  useIncomingToolHandoff(BOARD_TARGET, handoff => {
    setPendingBoardHandoff(handoff);
  });

  // Auto-focus on Admin activity (drawings, notes, edits)
  const [autoFocusEnabled, setAutoFocusEnabled] = useState<boolean>(true);
  const [isUserExploring, setIsUserExploring] = useState<boolean>(false);
  const [adminFocusTarget, setAdminFocusTarget] = useState<{ x: number; y: number; timestamp: number } | null>(null);
  const userExploringTimerRef = useRef<NodeJS.Timeout | null>(null);

  // Effective permission: Room Admins (and creator) can always edit. Participants edit when allowed.
  const isAdmin = userRole === 'admin' || isCreator;
  const canEdit = isAdmin || allowParticipantEditing;

  const isAdminRef = useRef(isAdmin);
  useEffect(() => {
    isAdminRef.current = isAdmin;
  }, [isAdmin]);

  // Stable refs to prevent tearing down WebSocket connections when UI state changes
  const isFollowingPresenterRef = useRef(isFollowingPresenter);
  useEffect(() => {
    isFollowingPresenterRef.current = isFollowingPresenter;
  }, [isFollowingPresenter]);

  const currentUserRef = useRef(currentUser);
  useEffect(() => {
    currentUserRef.current = currentUser;
  }, [currentUser]);

  const presenterUserIdRef = useRef(presenterUserId);
  useEffect(() => {
    presenterUserIdRef.current = presenterUserId;
  }, [presenterUserId]);

  const dbSyncTimerRef = useRef<NodeJS.Timeout | null>(null);

  // 1. Initial Room Load via REST
  useEffect(() => {
    if (!roomCode) return;

    if (isUserKickedLocally(roomCode)) {
      setKickedModalReason('You have been removed from this study room by an admin.');
      setLoading(false);
      return;
    }

    let mounted = true;
    setLoading(true);
    setLoadError(null);

    const storedToken = getStoredCreatorToken(roomCode);

    fetchBoardRoom(roomCode, storedToken)
      .then(data => {
        if (!mounted) return;
        if (data.isExpired) {
          setIsExpired(true);
          setLoading(false);
          return;
        }

        setRoom(data);
        if (data.messages && data.messages.length > 0) {
          setChatMessages(data.messages);
        }
        if (data.allowParticipantEditing !== undefined) {
          setAllowParticipantEditing(data.allowParticipantEditing);
        }
        if (data.isCreator || !!storedToken) {
          setIsCreator(true);
          setUserRole('admin');
        }
        const initElems = data.elements || [];
        setElements(initElems);
        setHistory([initElems]);
        setHistoryIndex(0);
        historyIndexRef.current = 0;
        historyRef.current = [initElems];
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (!mounted) return;
        const apiErr = err as { code?: string; message?: string };
        if (apiErr?.code === 'USER_KICKED' || isUserKickedLocally(roomCode)) {
          setKickedModalReason(apiErr.message || 'You have been removed from this study room by an admin.');
          setLoading(false);
          return;
        }
        setLoadError(classifyBoardLoadError(err));
        setLoading(false);
      });

    return () => {
      mounted = false;
    };
  }, [roomCode]);

  // 2. Establish Real-Time WebSocket Connection
  useEffect(() => {
    const storedCreatorToken = getStoredCreatorToken(roomCode);

    const socket = connectBoardSocket(
      roomCode,
      {
        onRoomState: (_roomData, initialElements, users, me, isCreatorFlag, allowEditing, role, presenterId, recentMessages, initialVoiceState) => {
          if (initialVoiceState) {
            setVoiceState(initialVoiceState);
            voiceManagerRef.current?.syncParticipants(initialVoiceState.participants);
          }
          setElements(prev => {
            if (prev.length === 0) return initialElements;
            // Smart reconciliation: never wipe local work if server state is empty or stale on reconnect
            const mergedMap = new Map<string, BoardElement>();
            for (const el of initialElements) mergedMap.set(el.id, el);
            for (const el of prev) {
              const serverEl = mergedMap.get(el.id);
              if (!serverEl || (el.updatedAt && (!serverEl.updatedAt || el.updatedAt >= serverEl.updatedAt))) {
                mergedMap.set(el.id, el);
              }
            }
            const merged = Array.from(mergedMap.values());
            // If local client had unpersisted elements, sync them to server
            if (merged.length > initialElements.length) {
              socketRef.current?.sendElementsUpdate(merged);
              syncBoardElements(roomCode, merged);
            }
            return merged;
          });

          setPeerUsers(users);
          setCurrentUser(me);
          setHistory([initialElements]);
          setHistoryIndex(0);
          historyIndexRef.current = 0;
          historyRef.current = [initialElements];
          if (allowEditing !== undefined) {
            setAllowParticipantEditing(allowEditing);
          }
          const hasLocalToken = Boolean(getStoredCreatorToken(roomCode));
          const effectiveIsCreator = isCreatorFlag || hasLocalToken || Boolean(me?.isOwner);
          setIsCreator(effectiveIsCreator);
          if (effectiveIsCreator) {
            setUserRole('admin');
          } else if (role) {
            setUserRole(role);
          } else if (me?.role === 'admin' || me?.isOwner) {
            setUserRole('admin');
          }
          if (presenterId !== undefined) {
            setPresenterUserId(presenterId);
          }
          if (recentMessages && recentMessages.length > 0) {
            setChatMessages(recentMessages);
          }
          if (me?.handRaised) {
            setHandRaised(true);
          }
        },
      onUserJoined: user => {
        setPeerUsers(prev => {
          if (prev.some(u => u.id === user.id)) return prev;
          return [...prev, user];
        });
        setRecentActivity({
          userName: user.name,
          action: 'joined the study room',
          timestamp: Date.now(),
        });
        if (activityTimerRef.current) clearTimeout(activityTimerRef.current);
        activityTimerRef.current = setTimeout(() => setRecentActivity(null), 4000);
      },
      onUserLeft: userId => {
        setPeerUsers(prev => {
          const departing = prev.find(u => u.id === userId);
          if (departing) {
            setRecentActivity({
              userName: departing.name,
              action: 'left the study room',
              timestamp: Date.now(),
            });
            if (activityTimerRef.current) clearTimeout(activityTimerRef.current);
            activityTimerRef.current = setTimeout(() => setRecentActivity(null), 4000);
          }
          return prev.filter(u => u.id !== userId);
        });
        if (presenterUserIdRef.current === userId) {
          setPresenterUserId(null);
        }
      },
      onUserCursor: (userId, _userName, _userColor, x, y) => {
        setPeerUsers(prev =>
          prev.map(u => {
            if (u.id === userId) {
              return { ...u, cursor: { x, y } };
            }
            return u;
          })
        );
      },
      onElementsSync: nextElements => {
        setElements(nextElements);
        if (!isAdminRef.current && nextElements.length > 0) {
          let latestEl = nextElements[0];
          for (const el of nextElements) {
            if ((el.updatedAt || 0) > (latestEl?.updatedAt || 0)) {
              latestEl = el;
            }
          }
          if (latestEl) {
            const centerX = latestEl.x + (latestEl.width || 120) / 2;
            const centerY = latestEl.y + (latestEl.height || 60) / 2;
            setAdminFocusTarget({ x: centerX, y: centerY, timestamp: Date.now() });
          }
        }
      },
      onElementSync: (element, action) => {
        setElements(prev => {
          if (action === 'delete') {
            return prev.filter(el => el.id !== element.id);
          } else if (action === 'update') {
            return prev.map(el => (el.id === element.id ? element : el));
          } else {
            return [...prev, element];
          }
        });
        if (!isAdminRef.current && action !== 'delete' && element) {
          const centerX = element.x + (element.width || 120) / 2;
          const centerY = element.y + (element.height || 60) / 2;
          setAdminFocusTarget({ x: centerX, y: centerY, timestamp: Date.now() });
        }
      },
      onLiveDrawChunk: chunk => {
        setRemoteLiveStrokes(prev => {
          const next = new Map(prev);
          if (chunk.isFinished) {
            next.delete(chunk.strokeId);
          } else {
            next.set(chunk.strokeId, {
              userId: chunk.userId,
              userName: chunk.userName,
              userColor: '#ff8048',
              strokeId: chunk.strokeId,
              points: chunk.points,
              isHighlighter: Boolean(chunk.isHighlighter),
              color: chunk.color,
              strokeWidth: chunk.strokeWidth,
            });
          }
          return next;
        });

        // Real-time auto-focus on Admin live drawing
        if (!isAdminRef.current && chunk.points && chunk.points.length > 0) {
          const pt = chunk.points[chunk.points.length - 1] || chunk.points[0];
          if (pt) {
            setAdminFocusTarget({ x: pt.x, y: pt.y, timestamp: Date.now() });
          }
        }
      },
      onViewportUpdate: vp => {
        if (!isAdminRef.current) {
          setRemoteViewport({ panX: vp.panX, panY: vp.panY, zoom: vp.zoom });
        }
      },
      onActivityIndicator: act => {
        setRecentActivity({ userName: act.userName, action: act.action, details: act.details, timestamp: act.timestamp });
        if (activityTimerRef.current) clearTimeout(activityTimerRef.current);
        activityTimerRef.current = setTimeout(() => setRecentActivity(null), 4000);
      },
      onPermissionsUpdated: allowed => {
        setAllowParticipantEditing(allowed);
        setRecentActivity({
          userName: 'Admin',
          action: allowed ? 'unlocked participant editing' : 'locked editing to Admins only',
          timestamp: Date.now(),
        });
        if (activityTimerRef.current) clearTimeout(activityTimerRef.current);
        activityTimerRef.current = setTimeout(() => setRecentActivity(null), 4000);
      },
      onRoleUpdated: update => {
        setPeerUsers(prev =>
          prev.map(u => (u.id === update.userId ? { ...u, role: update.role } : u))
        );
        if (currentUserRef.current?.id === update.userId) {
          setUserRole(update.role);
          setCurrentUser(prev => (prev ? { ...prev, role: update.role } : prev));
          setRecentActivity({
            userName: 'System',
            action:
              update.role === 'admin'
                ? 'You were promoted to Room Admin!'
                : 'Your admin privileges were revoked.',
            timestamp: Date.now(),
          });
          if (activityTimerRef.current) clearTimeout(activityTimerRef.current);
          activityTimerRef.current = setTimeout(() => setRecentActivity(null), 5000);
        }
      },
      onChatMessage: msg => {
        setChatMessages(prev => {
          const idIdx = prev.findIndex(m => m.id === msg.id);
          if (idIdx !== -1) {
            const next = [...prev];
            next[idIdx] = { ...msg, status: 'sent' };
            return next;
          }
          const optIdx = prev.findIndex(
            m => m.status === 'sending' && m.userId === msg.userId && m.text === msg.text
          );
          if (optIdx !== -1) {
            const next = [...prev];
            next[optIdx] = { ...msg, status: 'sent' };
            return next;
          }
          return [...prev, { ...msg, status: 'sent' }];
        });
        if (activePaneRef.current !== 'chat') {
          setUnreadMessageCount(c => c + 1);
        }
      },
      onHandState: state => {
        setPeerUsers(prev =>
          prev.map(u => (u.id === state.userId ? { ...u, handRaised: state.handRaised } : u))
        );
        if (currentUserRef.current?.id === state.userId) {
          setHandRaised(state.handRaised);
        }
      },
      onReactionBurst: rx => {
        const xPercent = 15 + Math.floor(Math.random() * 70);
        const item: FloatingReactionItem = {
          id: rx.id,
          emoji: rx.emoji,
          userName: rx.userName,
          xPercent,
        };
        setFloatingReactions(prev => [...prev, item]);
        const reactionTimer = setTimeout(() => {
          reactionTimersRef.current.delete(reactionTimer);
          setFloatingReactions(prev => prev.filter(r => r.id !== rx.id));
        }, 2700);
        reactionTimersRef.current.add(reactionTimer);
      },
      onUserKicked: evt => {
        setPeerUsers(prev => prev.filter(u => u.id !== evt.userId));
        setRecentActivity({
          userName: 'System',
          action: `${evt.userName} was removed from the study room`,
          timestamp: Date.now(),
        });
        if (activityTimerRef.current) clearTimeout(activityTimerRef.current);
        activityTimerRef.current = setTimeout(() => setRecentActivity(null), 5000);
      },
      onKicked: reason => {
        const kickMsg = reason || 'You have been removed from this study session by an admin.';
        disposeVoiceSession();
        setKickedModalReason(kickMsg);
        markUserKicked(roomCode);
        socketRef.current?.disconnect();
      },
      onPresentationState: state => {
        setPresenterUserId(state.presenterUserId);
      },
      onBoardCleared: () => {
        setElements([]);
        setHistory([[]]);
        setHistoryIndex(0);
        historyIndexRef.current = 0;
        historyRef.current = [[]];
      },
      onRoomExpired: () => {
        disposeVoiceSession();
        setIsExpired(true);
      },
      onVoiceState: nextVoice => {
        setVoiceState(nextVoice);
        const meId = currentUserRef.current?.id;
        const selfInVoice = meId ? nextVoice.participants.find(p => p.userId === meId) : undefined;
        if (selfInVoice) {
          voiceRestrictedRef.current = Boolean(selfInVoice.speakRestricted);
          if (selfInVoice.speakRestricted || selfInVoice.muted) {
            voiceManagerRef.current?.setLocalMuted(true);
            setVoiceMuted(true);
            setVoicePttActive(false);
          }
          voiceManagerRef.current?.syncParticipants(nextVoice.participants);
        } else if (voiceJoinedRef.current) {
          disposeVoiceSession();
        }
      },
      onVoiceSignal: sig => {
        void voiceManagerRef.current?.handleSignal(sig.fromUserId, sig.signalType, {
          sdp: sig.sdp,
          candidate: sig.candidate,
        });
      },
      onVoiceRejected: evt => {
        setVoiceError(evt.message);
        if (evt.reason === 'ROOM_FULL' || evt.reason === 'VOICE_DISABLED') {
          disposeVoiceSession();
        } else if (evt.reason === 'RESTRICTED') {
          voiceManagerRef.current?.setLocalMuted(true);
          setVoiceMuted(true);
          setVoicePttActive(false);
        }
      },
      onVoiceRemoved: evt => {
        disposeVoiceSession();
        setVoiceError(evt.reason);
      },
      onVoiceHostMuted: evt => {
        voiceManagerRef.current?.setLocalMuted(true);
        setVoiceMuted(true);
        setVoicePttActive(false);
        showBoardToast(`Muted by ${evt.byUserName}`);
      },
      onHostClaimed: token => {
        if (token) saveCreatorToken(roomCode, token);
        setIsCreator(true);
        setUserRole('admin');
        setRecentActivity({
          userName: 'Host',
          action: 'Host access restored',
          timestamp: Date.now(),
        });
        if (activityTimerRef.current) clearTimeout(activityTimerRef.current);
        activityTimerRef.current = setTimeout(() => setRecentActivity(null), 4000);
      },
      onError: msg => {
        // Only treat as fatal loadError if the room itself is not found and hasn't been loaded via REST
        if (msg === 'Study room not found' && !room) {
          setLoadError({ title: 'Room Not Found', message: msg });
        } else {
          console.warn('[BoardSocket] Non-fatal socket error:', msg);
        }
      },
      onConnectionChange: connected => {
        setIsConnected(connected);
      },
      onConnectionStatusChange: status => {
        setConnectionStatus(status);
        setIsConnected(status === 'CONNECTED');
      },
    },
    undefined,
    storedCreatorToken
  );

    socketRef.current = socket;

    return () => {
      disposeVoiceSession();
      socket.disconnect();
      if (activityTimerRef.current) clearTimeout(activityTimerRef.current);
      if (userExploringTimerRef.current) clearTimeout(userExploringTimerRef.current);
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      reactionTimersRef.current.forEach(t => clearTimeout(t));
      reactionTimersRef.current.clear();
    };
  }, [roomCode, isExpired]);

  // Push history state with deduplication to prevent dead undo clicks
  const handleHistoryPush = useCallback(
    (nextElements: BoardElement[]) => {
      const curIdx = historyIndexRef.current;
      const hist = historyRef.current;
      const current = hist[curIdx];

      // Avoid pushing consecutive identical states
      if (
        current &&
        current.length === nextElements.length &&
        JSON.stringify(current) === JSON.stringify(nextElements)
      ) {
        return;
      }

      const sliced = hist.slice(0, Math.max(0, curIdx + 1));
      const nextHist = [...sliced, nextElements];
      if (nextHist.length > 50) {
        nextHist.shift();
      }
      const nextIdx = nextHist.length - 1;
      historyRef.current = nextHist;
      historyIndexRef.current = nextIdx;
      setHistory(nextHist);
      setHistoryIndex(nextIdx);
    },
    []
  );

  useEffect(() => {
    if (!pendingBoardHandoff || loading || !isConnected) return;
    const handoff = pendingBoardHandoff;
    setPendingBoardHandoff(null);

    if (!room || kickedModalReason || (!isAdmin && !allowParticipantEditing)) {
      showBoardToast('Permission denied: board editing is restricted by host permissions.');
      return;
    }

    if (handoff.meta?.targetRoomCode && handoff.meta.targetRoomCode !== roomCode) {
      showBoardToast('Blocked cross-room asset insertion for another Study Board room.');
      return;
    }

    const applyIncomingAsset = async () => {
      try {
        let newEl: BoardElement | null = null;
        if (handoff.files.length > 0) {
          newEl = await fileToBoundedBoardImageElement(
            handoff.files[0]!,
            { x: 140, y: 120 },
            elements.length + 1,
            { id: currentUser?.id, name: currentUser?.name }
          );
        } else if (handoff.textPayload) {
          newEl = {
            id: `el_hoff_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
            type: 'sticky',
            x: 160,
            y: 140,
            width: 300,
            height: 200,
            color: '#ff8048',
            fillColor: 'rgba(255, 128, 72, 0.14)',
            strokeWidth: 2,
            content: handoff.textPayload.slice(0, 480),
            fontSize: 12,
            zIndex: elements.length + 1,
            authorId: currentUser?.id,
            authorName: currentUser?.name,
            updatedAt: Date.now(),
          };
        }

        if (!newEl) return;
        const nextElements = [...elements, newEl];
        setElements(nextElements);
        handleHistoryPush(nextElements);
        syncBoardElements(roomCode, nextElements);
        socketRef.current?.sendElementsUpdate(nextElements);
        showBoardToast(`Inserted "${handoff.title || 'asset'}" onto Study Board.`);
      } catch (err) {
        showBoardToast(err instanceof Error ? err.message : 'Rejected unsupported board asset.');
      }
    };

    void applyIncomingAsset();
  }, [
    pendingBoardHandoff,
    loading,
    isConnected,
    room,
    kickedModalReason,
    isAdmin,
    allowParticipantEditing,
    roomCode,
    elements,
    currentUser,
    showBoardToast,
    handleHistoryPush,
  ]);

  // Undo
  const handleUndo = useCallback(() => {
    if (!canEdit) return;
    const curIdx = historyIndexRef.current;
    const hist = historyRef.current;
    if (curIdx > 0) {
      const prevIdx = curIdx - 1;
      const target = hist[prevIdx];
      if (target) {
        historyIndexRef.current = prevIdx;
        setHistoryIndex(prevIdx);
        setElements(target);
        socketRef.current?.sendElementsUpdate(target);
        syncBoardElements(roomCode, target);
      }
    }
  }, [roomCode, canEdit]);

  // Redo
  const handleRedo = useCallback(() => {
    if (!canEdit) return;
    const curIdx = historyIndexRef.current;
    const hist = historyRef.current;
    if (curIdx < hist.length - 1) {
      const nextIdx = curIdx + 1;
      const target = hist[nextIdx];
      if (target) {
        historyIndexRef.current = nextIdx;
        setHistoryIndex(nextIdx);
        setElements(target);
        socketRef.current?.sendElementsUpdate(target);
        syncBoardElements(roomCode, target);
      }
    }
  }, [roomCode, canEdit]);

  // Global Keyboard Shortcuts (Ctrl+Z, Ctrl+Y, Ctrl+Shift+Z)
  useEffect(() => {
    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.isContentEditable
      ) {
        return;
      }

      const isMac = typeof navigator !== 'undefined' && /Mac|iPod|iPhone|iPad/.test(navigator.platform);
      const modKey = isMac ? e.metaKey : e.ctrlKey;

      if (modKey && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) {
          handleRedo();
        } else {
          handleUndo();
        }
      } else if (modKey && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedo();
      }
    };

    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => window.removeEventListener('keydown', handleGlobalKeyDown);
  }, [handleUndo, handleRedo]);

  // Canvas change handler (syncs to peers & backup REST)
  const handleElementsChange = useCallback(
    (nextElements: BoardElement[]) => {
      if (!canEdit) return;
      // 1. Instant WebSocket broadcast to connected classroom peers
      socketRef.current?.sendElementsUpdate(nextElements);

      // 2. Debounced REST database persistence (within 800ms) for high durability
      if (dbSyncTimerRef.current) clearTimeout(dbSyncTimerRef.current);
      dbSyncTimerRef.current = setTimeout(() => {
        syncBoardElements(roomCode, nextElements);
      }, 800);
    },
    [canEdit, roomCode]
  );

  // Live drawing chunk streamer
  const handleLiveDrawChunk = useCallback(
    (
      strokeId: string,
      points: { x: number; y: number; pressure?: number }[],
      color: string,
      strokeWidth: number,
      isHighlighter?: boolean,
      isFinished?: boolean
    ) => {
      if (!canEdit) return;
      socketRef.current?.sendLiveDraw(
        strokeId,
        points.map(p => ({ x: p.x, y: p.y })),
        color,
        strokeWidth,
        isHighlighter,
        isFinished
      );
    },
    [canEdit]
  );

  // Viewport change streaming (broadcasts whenever admin or presenter pans or zooms)
  const handleViewportChange = useCallback(
    (pan: { x: number; y: number }, z: number) => {
      if (isAdmin || presenterUserId === currentUser?.id) {
        socketRef.current?.sendViewportSync(pan.x, pan.y, z);
      }
    },
    [isAdmin, presenterUserId, currentUser?.id]
  );

  // User manual exploration / scroll tracking
  const handleUserManualPan = useCallback(() => {
    if (isAdmin) return; // Room admins lead and don't get auto-focused
    setIsUserExploring(prev => (prev ? prev : true));

    if (userExploringTimerRef.current) {
      clearTimeout(userExploringTimerRef.current);
    }

    // After 7 seconds of inactivity (no scrolling/panning), auto-focus gently re-engages
    userExploringTimerRef.current = setTimeout(() => {
      setIsUserExploring(false);
    }, 7000);
  }, [isAdmin]);

  const handleSnapToAdmin = useCallback(() => {
    if (userExploringTimerRef.current) {
      clearTimeout(userExploringTimerRef.current);
    }
    setIsUserExploring(false);
    setAutoFocusEnabled(true);
  }, []);

  // Cursor broadcast
  const handleCursorMove = useCallback((x: number, y: number) => {
    socketRef.current?.sendCursor(x, y);
  }, []);

  // Clear board
  const handleClear = useCallback(() => {
    if (!canEdit) return;
    setElements([]);
    handleHistoryPush([]);
    socketRef.current?.sendClearBoard();
    socketRef.current?.sendActivityBroadcast('cleared the entire board');
    clearBoardElements(roomCode);
  }, [roomCode, handleHistoryPush, canEdit]);

  const applyTemplateNow = useCallback(
    (t: BoardTemplate, mode: 'replace' | 'add-beside' = 'replace') => {
      if (!canEdit) return;
      const templateItems = getTemplateElements(t);
      let nextItems = templateItems;
      if (mode === 'add-beside' && elements.length > 0 && templateItems.length > 0) {
        const maxRight = Math.max(...elements.map(el => el.x + Math.max(0, el.width || 0)));
        const minNewLeft = Math.min(...templateItems.map(el => Math.min(el.x, el.x + (el.width || 0))));
        const offsetX = maxRight - minNewLeft + 120;
        const suffix = Date.now().toString(36);
        nextItems = [
          ...elements,
          ...templateItems.map(el => ({
            ...el,
            id: `${el.id}_${suffix}`,
            x: el.x + offsetX,
            updatedAt: Date.now(),
          })),
        ];
      }
      setElements(nextItems);
      handleHistoryPush(nextItems);
      socketRef.current?.sendElementsUpdate(nextItems);
      socketRef.current?.sendActivityBroadcast(
        mode === 'add-beside' ? `added ${t} template beside drawings` : `applied ${t} template`
      );
      syncBoardElements(roomCode, nextItems);
      setRoom(prev => (prev ? { ...prev, template: t } : null));
      setPendingTemplate(null);
      if (nextItems.length > 0) {
        requestAnimationFrame(() => {
          window.dispatchEvent(new CustomEvent('n1:board-fit-screen'));
        });
      }
    },
    [roomCode, handleHistoryPush, canEdit, elements]
  );

  // Switch / Apply Template safely: protect nonempty boards from accidental replacement
  const handleSelectTemplate = useCallback(
    (t: BoardTemplate) => {
      if (!canEdit) return;
      if (elements.length > 0) {
        setPendingTemplate(t);
        return;
      }
      applyTemplateNow(t, 'replace');
    },
    [canEdit, elements.length, applyTemplateNow]
  );

  // Classroom & Permission controls
  const handleTogglePermissions = useCallback(() => {
    if (!isAdmin) return;
    const next = !allowParticipantEditing;
    setAllowParticipantEditing(next);
    socketRef.current?.sendTogglePermissions(next);
  }, [isAdmin, allowParticipantEditing]);

  const handlePromoteUser = useCallback((userId: string) => {
    socketRef.current?.sendPromoteUser(userId);
  }, []);

  const handleRevokeAdmin = useCallback((userId: string) => {
    socketRef.current?.sendRevokeAdmin(userId);
  }, []);

  const handleKickUser = useCallback((userId: string) => {
    socketRef.current?.sendKickUser(userId);
    setRecentActivity({
      userName: 'Admin',
      action: 'removing participant from room...',
      timestamp: Date.now(),
    });
    if (activityTimerRef.current) clearTimeout(activityTimerRef.current);
    activityTimerRef.current = setTimeout(() => setRecentActivity(null), 4000);
  }, []);

  const handleToggleRaiseHand = useCallback(() => {
    setHandRaised(prev => {
      const next = !prev;
      socketRef.current?.sendRaiseHand(next);
      return next;
    });
  }, []);

  const handleLowerHand = useCallback((userId?: string) => {
    socketRef.current?.sendLowerHand(userId);
    if (!userId || userId === currentUser?.id) {
      setHandRaised(false);
    }
  }, [currentUser?.id]);

  const handleLowerAllHands = useCallback(() => {
    socketRef.current?.sendLowerAllHands();
    setHandRaised(false);
    setRecentActivity({
      userName: 'Host',
      action: 'lowered all hands',
      timestamp: Date.now(),
    });
    if (activityTimerRef.current) clearTimeout(activityTimerRef.current);
    activityTimerRef.current = setTimeout(() => setRecentActivity(null), 4000);
  }, []);

  const handleClaimHost = useCallback(async (token: string): Promise<boolean> => {
    try {
      const success = await claimBoardHost(roomCode, token);
      if (success) {
        socketRef.current?.sendClaimHost(token);
        setIsCreator(true);
        setUserRole('admin');
        return true;
      }
      return false;
    } catch {
      return false;
    }
  }, [roomCode]);

  const handleSendMessage = useCallback((text: string) => {
    const trimmed = text.trim();
    if (!trimmed) return;

    const messageId = `msg_c_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    const optimisticMsg: BoardChatMessage = {
      id: messageId,
      userId: currentUserRef.current?.id || 'me',
      userName: currentUserRef.current?.name || 'You',
      userColor: currentUserRef.current?.color || '#ff8048',
      role: userRole,
      isOwner: isCreator,
      text: trimmed,
      timestamp: Date.now(),
      status: isConnected ? 'sending' : 'failed',
    };

    setChatMessages(prev => [...prev, optimisticMsg]);

    if (!isConnected) {
      return;
    }

    try {
      socketRef.current?.sendChatMessage(trimmed, messageId);
    } catch {
      setChatMessages(prev =>
        prev.map(m => (m.id === messageId ? { ...m, status: 'failed' } : m))
      );
    }
  }, [userRole, isCreator, isConnected]);

  const handleRetrySendMessage = useCallback((failedMsg: BoardChatMessage) => {
    setChatMessages(prev =>
      prev.map(m => (m.id === failedMsg.id ? { ...m, status: 'sending' } : m))
    );
    try {
      socketRef.current?.sendChatMessage(failedMsg.text, failedMsg.id);
    } catch {
      setChatMessages(prev =>
        prev.map(m => (m.id === failedMsg.id ? { ...m, status: 'failed' } : m))
      );
    }
  }, []);

  const handleSendReaction = useCallback((emoji: string) => {
    socketRef.current?.sendReaction(emoji);
  }, []);

  const handleStartPresenting = useCallback(() => {
    socketRef.current?.sendStartPresenting();
  }, []);

  const handleStopPresenting = useCallback(() => {
    socketRef.current?.sendStopPresenting();
  }, []);

  const handleToggleFollowPresenter = useCallback(() => {
    setIsFollowingPresenter(prev => !prev);
  }, []);

  // ── Render Kicked / Removed State ──
  if (kickedModalReason) {
    return (
      <div className="n1-board-surface min-h-screen flex items-center justify-center p-4">
        <div
          className="w-full max-w-md p-8 rounded-2xl text-center space-y-5 shadow-2xl"
          style={{
            backgroundColor: 'var(--n1b-panel)',
            border: '1px solid var(--n1b-line)',
          }}
        >
          <div
            className="w-12 h-12 mx-auto rounded-full flex items-center justify-center"
            style={{
              backgroundColor: 'var(--n1b-ctrl)',
              color: 'var(--n1b-danger)',
            }}
          >
            <BoardIcons.X size={22} />
          </div>

          <div className="space-y-2">
            <h1 className="text-xl font-bold tracking-[-0.03em] m-0" style={{ color: 'var(--n1b-ink)' }}>
              Access denied
            </h1>
            <p className="text-sm leading-relaxed font-medium" style={{ color: 'var(--n1b-danger)' }}>
              {kickedModalReason}
            </p>
            <p className="text-[13px]" style={{ color: 'var(--n1b-dim)' }}>
              You were removed from this board by a host and cannot rejoin while it is open.
            </p>
          </div>

          <div
            className="p-3 rounded-xl font-mono text-xs"
            style={{
              backgroundColor: 'var(--n1b-paper)',
              border: '1px solid var(--n1b-hair)',
              color: 'var(--n1b-dim)',
            }}
          >
            Room code: <span className="font-bold" style={{ color: 'var(--n1b-ink)' }}>{roomCode}</span>
          </div>

          <button
            type="button"
            onClick={() => router.replace('/board')}
            className="n1-board-share-btn w-full min-h-[44px]"
          >
            Return to Study Board hub
          </button>
        </div>
      </div>
    );
  }

  // ── Render Expired State ──
  if (isExpired) {
    return (
      <div className="n1-board-surface min-h-screen flex items-center justify-center p-4">
        <div
          className="w-full max-w-md p-8 rounded-2xl text-center space-y-5 shadow-2xl"
          style={{
            backgroundColor: 'var(--n1b-panel)',
            border: '1px solid var(--n1b-line)',
          }}
        >
          <div className="space-y-2">
            <h1 className="text-xl font-bold tracking-[-0.03em] m-0" style={{ color: 'var(--n1b-ink)' }}>
              This board has expired
            </h1>
            <p className="text-[13.5px] leading-relaxed" style={{ color: 'var(--n1b-dim)' }}>
              Its drawings, notes, and messages are no longer available after the session time ended.
            </p>
          </div>

          <div
            className="p-3 rounded-xl font-mono text-xs"
            style={{
              backgroundColor: 'var(--n1b-paper)',
              border: '1px solid var(--n1b-hair)',
              color: 'var(--n1b-dim)',
            }}
          >
            Room code: <span className="font-bold" style={{ color: 'var(--n1b-ink)' }}>{roomCode}</span>
          </div>

          <button
            type="button"
            onClick={() => router.push('/board')}
            className="n1-board-share-btn w-full min-h-[44px]"
          >
            Create a new Study Board
          </button>
        </div>
      </div>
    );
  }

  // ── Render Loading State ──
  if (loading) {
    return (
      <div className="n1-board-surface min-h-screen flex items-center justify-center">
        <div className="text-center space-y-3">
          <div
            className="w-7 h-7 border-2 rounded-full animate-spin mx-auto"
            style={{
              borderColor: 'var(--n1b-line)',
              borderTopColor: 'var(--n1b-action)',
            }}
          />
          <p className="text-xs font-mono" style={{ color: 'var(--n1b-dim)' }}>
            Connecting to board {roomCode}...
          </p>
        </div>
      </div>
    );
  }

  // ── Render Error State ──
  if (loadError && !room) {
    return (
      <div className="n1-board-surface min-h-screen flex items-center justify-center p-4">
        <div
          className="w-full max-w-md p-8 rounded-2xl text-center space-y-4 shadow-2xl"
          style={{
            backgroundColor: 'var(--n1b-panel)',
            border: '1px solid var(--n1b-line)',
          }}
        >
          <h2 className="text-lg font-bold tracking-[-0.02em] m-0" style={{ color: 'var(--n1b-danger)' }}>
            {loadError.title}
          </h2>
          <p className="text-[13.5px]" style={{ color: 'var(--n1b-dim)' }}>
            {loadError.message}
          </p>
          <div className="flex items-center justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => {
                setLoadError(null);
                setLoading(true);
                window.location.reload();
              }}
              className="n1-board-share-btn min-h-[40px]"
            >
              Try again
            </button>
            <Link
              href="/board"
              className="n1-board-btn px-4 min-h-[40px] border"
              style={{ borderColor: 'var(--n1b-line)' }}
            >
              Back to Study Board
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const connectedCount = Math.max(peerUsers.length, currentUser ? 1 : 0);

  return (
    <div className="n1-board-surface fixed inset-0 z-40 w-full h-[100dvh] overflow-hidden flex flex-col">
      {/* ── Top Header ── */}
      <BoardHeader
        roomCode={roomCode}
        roomTitle={room?.title || 'Study session'}
        expiresAt={room?.expiresAt || ''}
        isExpired={isExpired}
        connectedCount={connectedCount}
        activePane={activePane}
        onTogglePane={handleTogglePane}
        canEdit={canEdit}
        isAdmin={isAdmin}
        unreadMessageCount={unreadMessageCount}
        handRaised={handRaised}
        onToggleRaiseHand={handleToggleRaiseHand}
        voiceCount={voiceState.participants.length}
        voiceMax={voiceState.maxParticipants || MAX_BOARD_VOICE_PARTICIPANTS}
        voiceJoined={voiceJoined}
        voiceMuted={voiceMuted}
        voiceListenOnly={voiceListenOnly}
        onExportPng={async () => {
          const exported = await exportBoardAsPng(elements, room?.title || roomCode);
          if (!exported) showBoardToast('Board is empty. Add drawings or notes before exporting.');
        }}
        onExportSvg={() => {
          const exported = exportBoardAsSvg(elements, room?.title || roomCode);
          if (!exported) showBoardToast('Board is empty. Add drawings or notes before exporting.');
        }}
        onExportJson={() =>
          exportBoardAsJson(elements, {
            code: roomCode,
            title: room?.title || 'Study session',
            template: room?.template || 'blank',
          })
        }
        onSendPngToImageStudio={async () => {
          const blob = await renderBoardToPngBlob(elements, room?.title || roomCode);
          if (!blob) {
            showBoardToast('Board is empty. Add elements before sending to Image Studio.');
            return;
          }
          const file = new File([blob], `n1-board-${roomCode}.png`, { type: 'image/png' });
          const res = await handoffStore.dispatchToTool({
            sourceOwner: `board:${roomCode}`,
            targetSlug: IMAGE_STUDIO_TARGET,
            kind: 'file',
            title: `Board ${roomCode}`,
            files: [file],
            mode: 'standalone',
          });
          if (res.ok) router.push('/studio/image');
        }}
        onSendPngToPdfStudio={async () => {
          const blob = await renderBoardToPngBlob(elements, room?.title || roomCode);
          if (!blob) {
            showBoardToast('Board is empty. Add elements before sending to PDF Studio.');
            return;
          }
          const file = new File([blob], `n1-board-${roomCode}.png`, { type: 'image/png' });
          const res = await handoffStore.dispatchToTool({
            sourceOwner: `board:${roomCode}`,
            targetSlug: PDF_STUDIO_TARGET,
            kind: 'file',
            title: `Board ${roomCode}`,
            files: [file],
            mode: 'standalone',
          });
          if (res.ok) router.push('/studio/pdf');
        }}
        onSharePngViaDrop={async () => {
          const blob = await renderBoardToPngBlob(elements, room?.title || roomCode);
          if (!blob) {
            showBoardToast('Board is empty. Add elements before sharing via Drop.');
            return;
          }
          const file = new File([blob], `n1-board-${roomCode}.png`, { type: 'image/png' });
          const res = await dispatchFilesToDropStaging({
            sourceOwner: `board:${roomCode}`,
            files: [file],
            title: `Study Board ${roomCode}`,
            router,
          });
          if (!res.ok && res.message) showBoardToast(res.message);
        }}
        onClear={handleClear}
      />

      {/* ── Main Workspace Row: Canvas Stage + Unified Right Sidebar ── */}
      <div className="relative flex flex-1 min-h-0 overflow-hidden">
        <div className="relative flex-1 min-w-0 min-h-0 overflow-hidden">
          <BoardCanvas
            elements={elements}
            setElements={setElements}
            activeTool={activeTool}
            setActiveTool={setActiveTool}
            activeColor={activeColor}
            setActiveColor={setActiveColor}
            strokeWidth={strokeWidth}
            activeShape={activeShape}
            zoom={zoom}
            setZoom={setZoom}
            peerUsers={peerUsers.filter(u => u.id !== currentUser?.id)}
            onElementsChange={handleElementsChange}
            onCursorMove={handleCursorMove}
            onHistoryPush={handleHistoryPush}
            canEdit={canEdit}
            isCreator={isAdmin}
            remoteLiveStrokes={remoteLiveStrokes}
            onLiveDrawChunk={handleLiveDrawChunk}
            onViewportChange={handleViewportChange}
            externalViewport={
              !isAdmin && autoFocusEnabled && !isUserExploring && remoteViewport
                ? { pan: { x: remoteViewport.panX, y: remoteViewport.panY }, zoom: remoteViewport.zoom }
                : null
            }
            adminFocusTarget={adminFocusTarget}
            autoFocusEnabled={autoFocusEnabled}
            isUserExploring={isUserExploring}
            onUserManualPan={handleUserManualPan}
          />

          {/* Floating Left Drawing Palette & Bottom History/Zoom Pills */}
          <BoardToolbar
            activeTool={activeTool}
            setActiveTool={setActiveTool}
            activeColor={activeColor}
            setActiveColor={setActiveColor}
            strokeWidth={strokeWidth}
            setStrokeWidth={setStrokeWidth}
            activeShape={activeShape}
            setActiveShape={setActiveShape}
            zoom={zoom}
            setZoom={setZoom}
            resetZoom={() => setZoom(1.0)}
            onFitToScreen={() => window.dispatchEvent(new CustomEvent('n1:board-fit-screen'))}
            canEdit={canEdit}
            canUndo={historyIndex > 0}
            canRedo={historyIndex < history.length - 1}
            onUndo={handleUndo}
            onRedo={handleRedo}
          />

          {/* Subtle Transient Toast */}
          {boardToast && (
            <div
              role="status"
              aria-live="polite"
              className="absolute top-4 right-4 z-40 px-3.5 py-2 rounded-lg text-xs font-medium shadow-xl"
              style={{
                backgroundColor: 'var(--n1b-panel)',
                border: '1px solid var(--n1b-line)',
                color: 'var(--n1b-ink)',
              }}
            >
              {boardToast}
            </div>
          )}

          {/* Subtle Activity Notice (bottom-left above history pill when someone joins/leaves) */}
          {recentActivity && !boardToast && (
            <div
              role="status"
              aria-live="polite"
              className="hidden sm:flex absolute top-4 left-4 z-30 items-center gap-2 px-3 py-1.5 rounded-lg text-xs shadow-lg pointer-events-none"
              style={{
                backgroundColor: 'var(--n1b-bar)',
                border: '1px solid var(--n1b-hair)',
                color: 'var(--n1b-dim)',
              }}
            >
              <span className="font-semibold" style={{ color: 'var(--n1b-ink)' }}>
                {recentActivity.userName}
              </span>
              <span>{recentActivity.action}</span>
            </div>
          )}

          {/* Non-synchronized Connection Warning Banner */}
          {connectionStatus !== 'CONNECTED' && (
            <div
              role="status"
              aria-live="polite"
              className="absolute top-4 left-1/2 -translate-x-1/2 z-40 px-3.5 py-1.5 rounded-full text-xs font-medium flex items-center gap-2 shadow-lg max-w-[90%]"
              style={{
                backgroundColor: 'var(--n1b-bar)',
                border: '1px solid var(--n1b-line)',
                color: 'var(--n1b-warn)',
              }}
            >
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{ backgroundColor: 'var(--n1b-warn)' }}
              />
              <span className="truncate">
                {connectionStatus === 'CONNECTING'
                  ? 'Connecting to board...'
                  : 'Connection lost. Reconnecting...'}
              </span>
            </div>
          )}

          {/* Participant Follow Status Pill */}
          {!isAdmin && connectionStatus === 'CONNECTED' && (
            <div className="hidden sm:flex absolute top-4 left-1/2 -translate-x-1/2 z-30 pointer-events-auto select-none">
              <div
                className="px-3 py-1 rounded-full text-xs flex items-center gap-2 shadow-md"
                style={{
                  backgroundColor: 'var(--n1b-bar)',
                  border: '1px solid var(--n1b-hair)',
                  color: 'var(--n1b-dim)',
                }}
              >
                <span
                  className="w-1.5 h-1.5 rounded-full shrink-0"
                  style={{
                    backgroundColor: isUserExploring || !autoFocusEnabled
                      ? 'var(--n1b-soft)'
                      : 'var(--n1b-action)',
                  }}
                />
                <span>
                  {isUserExploring || !autoFocusEnabled ? 'Exploring freely' : 'Following host'}
                </span>
                {isUserExploring || !autoFocusEnabled ? (
                  <button
                    type="button"
                    onClick={handleSnapToAdmin}
                    className="font-semibold underline cursor-pointer bg-transparent border-0 p-0 text-xs"
                    style={{ color: 'var(--n1b-ink)' }}
                  >
                    Follow host
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setIsUserExploring(true)}
                    className="underline cursor-pointer bg-transparent border-0 p-0 text-xs"
                    style={{ color: 'var(--n1b-dim)' }}
                  >
                    Explore
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Floating Reaction Bursts */}
          <ReactionOverlay reactions={floatingReactions} />
        </div>

        {/* Unified Right Sidebar Panel (People / Share / Chat / Templates) */}
        <BoardSidePanel
          activePane={activePane}
          onClose={handleClosePane}
          onSwitchPane={pane => {
            lastPaneTriggerRef.current = pane;
            setActivePane(pane);
          }}
          roomCode={roomCode}
          roomTitle={room?.title || 'Study session'}
          template={room?.template || 'blank'}
          connectionStatus={connectionStatus}
          connectedUsers={peerUsers}
          currentUser={currentUser}
          isAdmin={isAdmin}
          isCreator={isCreator}
          canEdit={canEdit}
          creatorToken={getStoredCreatorToken(roomCode)}
          allowParticipantEditing={allowParticipantEditing}
          onToggleParticipantEditing={handleTogglePermissions}
          presenterUserId={presenterUserId}
          isFollowingPresenter={isFollowingPresenter}
          onToggleFollowPresenter={handleToggleFollowPresenter}
          onStartPresenting={handleStartPresenting}
          onStopPresenting={handleStopPresenting}
          onPromoteUser={handlePromoteUser}
          onRevokeAdmin={handleRevokeAdmin}
          onKickUser={handleKickUser}
          onLowerHand={handleLowerHand}
          onLowerAllHands={handleLowerAllHands}
          onClaimHost={handleClaimHost}
          messages={chatMessages}
          onSendMessage={handleSendMessage}
          onRetrySendMessage={handleRetrySendMessage}
          onSendReaction={handleSendReaction}
          handRaised={handRaised}
          onToggleRaiseHand={handleToggleRaiseHand}
          onSelectTemplate={handleSelectTemplate}
          voiceProps={{
            voiceState,
            joined: voiceJoined,
            listenOnly: voiceListenOnly,
            muted: voiceMuted,
            pttEnabled: voicePttEnabled,
            pttActive: voicePttActive,
            autoplayBlocked: voiceAutoplayBlocked,
            voiceError,
            peerStates: voicePeerStates,
            speakingUserIds: voiceSpeakingIds,
            peerVolumes: voicePeerVolumes,
            audioDevices: voiceAudioDevices,
            selectedDeviceId: voiceSelectedDeviceId,
            onJoinVoice: lo => void handleJoinVoice(lo),
            onLeaveVoice: handleLeaveVoice,
            onToggleMute: () => void handleToggleVoiceMute(),
            onSwitchToListenOnly: handleSwitchToListenOnly,
            onSwitchToMicMode: () => void handleSwitchToMicMode(),
            onTogglePtt: handleToggleVoicePtt,
            onPttStart: handlePttStart,
            onPttEnd: handlePttEnd,
            onSelectDevice: id => void handleSelectVoiceDevice(id),
            onSetPeerVolume: (peerId, vol) => {
              setVoicePeerVolumes(prev => ({ ...prev, [peerId]: vol }));
              voiceManagerRef.current?.setPeerVolume(peerId, vol);
            },
            onRetryPeer: peerId => voiceManagerRef.current?.retryPeer(peerId),
            onUnlockAudio: () => voiceManagerRef.current?.unlockAudioPlayback(),
            onRequestSpeak: req => socketRef.current?.sendVoiceRequestSpeak(req),
            onHostMute: targetId => socketRef.current?.sendVoiceHostMute(targetId),
            onHostMuteAll: () => socketRef.current?.sendVoiceHostMuteAll(),
            onHostSetRestrict: (targetId, restricted) =>
              socketRef.current?.sendVoiceHostSetRestrict(targetId, restricted),
            onHostRemove: targetId => socketRef.current?.sendVoiceHostRemove(targetId),
            onHostSetEnabled: enabled => socketRef.current?.sendVoiceHostSetEnabled(enabled),
            onClearError: () => setVoiceError(null),
          }}
        />
      </div>

      {/* ── Template Replacement Protection Dialog ── */}
      {pendingTemplate && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="template-replace-title"
          className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-black/55 backdrop-blur-xs"
          onClick={e => {
            if (e.target === e.currentTarget) setPendingTemplate(null);
          }}
        >
          <div
            className="w-full max-w-md p-6 rounded-xl shadow-2xl space-y-4 text-left"
            style={{
              backgroundColor: 'var(--n1b-panel)',
              border: '1px solid var(--n1b-line)',
              color: 'var(--n1b-ink)',
            }}
          >
            <h3 id="template-replace-title" className="text-base font-bold m-0">
              Replace this board with {pendingTemplate}?
            </h3>
            <p className="text-[13.5px] leading-[1.55]" style={{ color: 'var(--n1b-dim)' }}>
              Everyone connected will see the change. This board already has {elements.length} item{elements.length === 1 ? '' : 's'}. You can replace everything (undoable) or add the template beside your current drawings.
            </p>
            <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setPendingTemplate(null)}
                className="n1-board-btn px-4 min-h-[40px] text-sm border"
                style={{ borderColor: 'var(--n1b-line)' }}
              >
                Cancel
              </button>
              {pendingTemplate !== 'blank' && (
                <button
                  type="button"
                  onClick={() => applyTemplateNow(pendingTemplate, 'add-beside')}
                  className="n1-board-btn px-4 min-h-[40px] text-sm border"
                  style={{ borderColor: 'var(--n1b-line)', color: 'var(--n1b-ink)' }}
                >
                  Add beside drawings
                </button>
              )}
              <button
                type="button"
                onClick={() => applyTemplateNow(pendingTemplate, 'replace')}
                className="n1-board-share-btn min-h-[40px] text-sm"
              >
                Replace board
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
