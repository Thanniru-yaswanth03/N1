'use client';

import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import {
  BoardElement,
  BoardShapeType,
  BoardTemplate,
  ConnectedBoardUser,
  BoardChatMessage,
  getTemplateElements,
} from '@n1/shared';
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
import { ShareModal } from '../../../components/board/ShareModal';
import { BoardChatDrawer } from '../../../components/board/BoardChatDrawer';
import { ReactionOverlay, FloatingReactionItem } from '../../../components/board/ReactionOverlay';
import { Button } from '../../../components/ui/Button';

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
  const [activeColor, setActiveColor] = useState<string>('#00f0ff');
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

  // Modals & Classroom Interactive Panels
  const [shareModalOpen, setShareModalOpen] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [chatMessages, setChatMessages] = useState<BoardChatMessage[]>([]);
  const [unreadMessageCount, setUnreadMessageCount] = useState(0);
  const chatOpenRef = useRef(chatOpen);
  useEffect(() => {
    chatOpenRef.current = chatOpen;
  }, [chatOpen]);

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
        onRoomState: (_roomData, initialElements, users, me, isCreatorFlag, allowEditing, role, presenterId, recentMessages) => {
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
              userColor: '#00f0ff',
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
        if (!chatOpenRef.current) {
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
        setIsExpired(true);
      },
      onHostClaimed: token => {
        if (token) saveCreatorToken(roomCode, token);
        setIsCreator(true);
        setUserRole('admin');
        setRecentActivity({
          userName: 'Host Authority',
          action: 'Host privileges verified and claimed 👑',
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
            color: '#a855f7',
            fillColor: 'rgba(168, 85, 247, 0.16)',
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
      action: 'lowered all student hands ✋',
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
      userColor: currentUserRef.current?.color || '#00f0ff',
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
      <div className="min-h-screen flex items-center justify-center p-4 bg-n1-bg text-n1-text-primary">
        <div className="w-full max-w-md p-8 rounded-panel border border-n1-error-border bg-n1-surface text-center space-y-6 shadow-2xl animate-in zoom-in-95 duration-200">
          <div className="w-16 h-16 mx-auto rounded-2xl bg-n1-error-soft border border-n1-error-border flex items-center justify-center text-n1-error-text text-3xl">
            🚫
          </div>

          <div className="space-y-2">
            <h1 className="text-xl font-bold text-n1-text-primary">Access Denied</h1>
            <p className="text-xs text-n1-error-text leading-relaxed font-semibold">
              {kickedModalReason}
            </p>
            <p className="text-xs text-n1-text-muted">
              You were removed from this room by an admin and cannot re-enter.
            </p>
          </div>

          <div className="p-3 rounded-xl border border-n1-border-subtle bg-n1-surface-recessed font-mono text-xs text-n1-text-muted">
            Room Code: <span className="text-n1-text-primary font-bold">{roomCode}</span>
          </div>

          <Button
            variant="primary"
            size="lg"
            onClick={() => router.replace('/board')}
            className="w-full justify-center font-bold"
          >
            Return to Study Board Hub →
          </Button>
        </div>
      </div>
    );
  }

  // ── Render Expired State ──
  if (isExpired) {
    return (
      <div className="min-h-screen flex items-center justify-center p-4 bg-n1-bg text-n1-text-primary">
        <div className="w-full max-w-md p-8 rounded-panel border border-n1-border-subtle bg-n1-surface text-center space-y-6 shadow-2xl">
          <div className="w-16 h-16 mx-auto rounded-2xl bg-n1-error-soft border border-n1-error-border flex items-center justify-center text-n1-error-text">
            <svg className="w-8 h-8" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
          </div>

          <div className="space-y-2">
            <h1 className="text-xl font-bold text-n1-text-primary">This Study Room Has Expired</h1>
            <p className="text-xs text-n1-text-secondary leading-relaxed">
              All canvas content, diagrams, formulas, and sticky notes have been permanently purged
              according to N1&apos;s zero-retention automated self-destruct policy.
            </p>
          </div>

          <div className="p-3.5 rounded-xl border border-n1-border-subtle bg-n1-surface-raised font-mono text-xs text-n1-text-muted">
            Room Code: <span className="text-n1-text-primary font-bold">{roomCode}</span>
          </div>

          <Button
            variant="primary"
            size="lg"
            onClick={() => router.push('/board')}
            className="w-full justify-center"
          >
            Create a New Study Board →
          </Button>
        </div>
      </div>
    );
  }

  // ── Render Loading State ──
  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-n1-bg text-n1-text-primary">
        <div className="text-center space-y-3">
          <div className="w-8 h-8 border-2 border-n1-board-border border-t-n1-board rounded-full animate-spin mx-auto" />
          <p className="text-xs font-mono text-n1-text-muted">
            Connecting to Study Room {roomCode}...
          </p>
        </div>
      </div>
    );
  }

  // ── Render Error State ──
  if (loadError && !room) {
    return (
      <div className="min-h-screen flex items-center justify-center p-4 bg-n1-bg text-n1-text-primary">
        <div className="w-full max-w-md p-8 rounded-panel border border-n1-error-border bg-n1-surface text-center space-y-4">
          <h2 className="text-lg font-bold text-n1-error-text">{loadError.title}</h2>
          <p className="text-xs text-n1-text-secondary">{loadError.message}</p>
          <div className="flex items-center justify-center gap-3 pt-2">
            <Button
              variant="primary"
              size="md"
              onClick={() => {
                setLoadError(null);
                setLoading(true);
                window.location.reload();
              }}
            >
              Retry Connection
            </Button>
            <Link href="/board">
              <Button variant="secondary" size="md">
                Back to Study Board Hub
              </Button>
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-40 w-full h-[100dvh] overflow-hidden bg-n1-board-canvas text-n1-text-primary flex flex-col">
      {/* ── Top Header ── */}
      <BoardHeader
        roomCode={roomCode}
        roomTitle={room?.title || 'Study Session'}
        template={room?.template || 'blank'}
        expiresAt={room?.expiresAt || ''}
        isExpired={isExpired}
        isConnected={isConnected}
        connectionStatus={connectionStatus}
        connectedUsers={peerUsers}
        currentUser={currentUser}
        isAdmin={isAdmin}
        isCreator={isCreator}
        creatorToken={getStoredCreatorToken(roomCode)}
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
        onToggleChat={() => {
          setChatOpen(prev => !prev);
          setUnreadMessageCount(0);
        }}
        unreadMessageCount={unreadMessageCount}
        handRaised={handRaised}
        onToggleRaiseHand={handleToggleRaiseHand}
        allowParticipantEditing={allowParticipantEditing}
        onToggleParticipantEditing={handleTogglePermissions}
        recentActivity={recentActivity}
        onShare={() => setShareModalOpen(true)}
        onExportPng={async () => {
          const exported = await exportBoardAsPng(elements, room?.title || roomCode);
          if (!exported) showBoardToast('Canvas is empty. Add elements before exporting.');
        }}
        onExportSvg={() => {
          const exported = exportBoardAsSvg(elements, room?.title || roomCode);
          if (!exported) showBoardToast('Canvas is empty. Add elements before exporting.');
        }}
        onExportJson={() =>
          exportBoardAsJson(elements, {
            code: roomCode,
            title: room?.title || 'Study Session',
            template: room?.template || 'blank',
          })
        }
        onSendPngToImageStudio={async () => {
          const blob = await renderBoardToPngBlob(elements, room?.title || roomCode);
          if (!blob) {
            showBoardToast('Canvas is empty. Add elements before sending to Image Studio.');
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
            showBoardToast('Canvas is empty. Add elements before sending to PDF Studio.');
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
            showBoardToast('Canvas is empty. Add elements before sharing via Drop.');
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
        onSelectTemplate={handleSelectTemplate}
      />

      {boardToast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed top-[calc(4.25rem+env(safe-area-inset-top,0px))] right-4 z-50 px-3.5 py-2 rounded-xl border border-n1-warning-border bg-n1-surface-overlay text-n1-warning-text text-xs font-medium shadow-2xl"
        >
          {boardToast}
        </div>
      )}

      {/* Non-synchronized Connection Warning Banner */}
      {connectionStatus !== 'CONNECTED' && (
        <div
          role="status"
          aria-live="polite"
          className="fixed top-[calc(4rem+env(safe-area-inset-top,0px))] left-1/2 -translate-x-1/2 z-30 px-3.5 py-1.5 rounded-full bg-n1-warning-soft border border-n1-warning-border text-n1-warning-text text-xs font-semibold flex items-center gap-2 backdrop-blur-md shadow-xl animate-fadeIn max-w-[90vw] text-center"
        >
          <span className="w-2 h-2 rounded-full bg-n1-warning animate-pulse" />
          <span>
            {connectionStatus === 'CONNECTING'
              ? 'Connecting to real-time session...'
              : connectionStatus === 'RECONNECTING'
              ? 'Connection lost. Reconnecting canvas...'
              : 'Disconnected from real-time sync. Reconnecting...'}
          </span>
        </div>
      )}

      {/* ── Canvas Stage Container (outer RootLayout provides single <main> landmark) ── */}
      <div className="flex-1 w-full h-full pt-[calc(3.5rem+env(safe-area-inset-top,0px))]">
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
      </div>

      {/* ── Participant Auto-Focus & Free Scroll Status Pill (Top HUD, Never Collides with Toolbar) ── */}
      {!isAdmin && (
        <div
          className={`fixed ${
            connectionStatus !== 'CONNECTED'
              ? 'top-[calc(6.5rem+env(safe-area-inset-top,0px))]'
              : 'top-[calc(4.25rem+env(safe-area-inset-top,0px))]'
          } left-1/2 -translate-x-1/2 z-30 pointer-events-auto animate-in fade-in slide-in-from-top-2 duration-200 select-none max-w-[94vw]`}
        >
          {isUserExploring ? (
            <div className="px-3.5 py-1.5 rounded-full bg-n1-nav-bg border border-n1-accent-border text-n1-accent-text text-xs font-medium backdrop-blur-xl flex items-center gap-2 shadow-2xl">
              <span className="flex items-center gap-1.5 text-n1-text-secondary shrink-0">
                <span className="w-2 h-2 rounded-full bg-n1-warning" />
                <span className="text-[11px] sm:text-xs">Exploring freely</span>
              </span>
              <span className="text-n1-border-strong">|</span>
              <button
                type="button"
                onClick={handleSnapToAdmin}
                className="px-2.5 py-0.5 rounded-full bg-n1-accent-soft hover:bg-n1-accent/25 text-n1-accent-text hover:text-n1-text-primary text-[11px] sm:text-xs font-semibold transition-all flex items-center gap-1 cursor-pointer shrink-0"
                title="Jump back to the host's view"
              >
                <span>Follow host again</span>
              </button>
            </div>
          ) : autoFocusEnabled ? (
            <div className="px-3.5 py-1 rounded-full bg-n1-nav-bg border border-n1-success-border text-n1-success-text text-xs font-medium backdrop-blur-md flex items-center gap-2 shadow-lg">
              <span className="w-2 h-2 rounded-full bg-n1-success animate-pulse" />
              <span className="text-[11px] sm:text-xs">Following the host</span>
              <button
                type="button"
                onClick={() => setIsUserExploring(true)}
                className="text-n1-text-muted hover:text-n1-text-primary text-[10px] sm:text-[11px] underline ml-1 cursor-pointer"
                title="Look around on your own"
              >
                Explore
              </button>
            </div>
          ) : (
            <div className="px-3 py-1 rounded-full bg-n1-nav-bg border border-n1-border text-n1-text-secondary text-xs font-medium backdrop-blur-md flex items-center gap-2 shadow-lg">
              <span className="text-[11px] sm:text-xs">Exploring freely</span>
              <button
                type="button"
                onClick={handleSnapToAdmin}
                className="text-n1-board hover:underline text-xs font-semibold ml-1 cursor-pointer"
              >
                Follow host again
              </button>
            </div>
          )}
        </div>
      )}

      {/* ── Bottom Floating Toolbar ── */}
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

      {/* ── Share Modal ── */}
      <ShareModal
        isOpen={shareModalOpen}
        onClose={() => setShareModalOpen(false)}
        roomCode={roomCode}
        roomTitle={room?.title || 'Study Session'}
        isCreator={isCreator}
        creatorToken={getStoredCreatorToken(roomCode)}
      />

      {/* ── Classroom Chat & Q&A Drawer ── */}
      <BoardChatDrawer
        isOpen={chatOpen}
        onClose={() => setChatOpen(false)}
        messages={chatMessages}
        currentUser={currentUser}
        onSendMessage={handleSendMessage}
        onRetrySendMessage={handleRetrySendMessage}
        onSendReaction={handleSendReaction}
        handRaised={handRaised}
        onToggleRaiseHand={handleToggleRaiseHand}
        isAdmin={isAdmin}
        onKickUser={handleKickUser}
      />

      {/* ── Template Replacement Protection Dialog ── */}
      {pendingTemplate && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="template-replace-title"
          className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-n1-backdrop backdrop-blur-md"
          onClick={e => {
            if (e.target === e.currentTarget) setPendingTemplate(null);
          }}
        >
          <div className="w-full max-w-md p-5 sm:p-6 rounded-panel border border-n1-board-border bg-n1-surface shadow-2xl space-y-4 text-left">
            <h3 id="template-replace-title" className="text-base font-bold text-n1-text-primary">
              Replace this board with {pendingTemplate}? Everyone will see the change.
            </h3>
            <p className="text-xs text-n1-text-secondary leading-relaxed">
              This board already has {elements.length} item{elements.length === 1 ? '' : 's'}. You can replace everything (one undoable step) or place the template beside your current drawings.
            </p>
            <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setPendingTemplate(null)}
                className="px-3.5 py-2 min-h-[40px] rounded-xl text-xs font-medium text-n1-text-secondary hover:text-n1-text-primary bg-n1-surface-raised border border-n1-border"
              >
                Cancel
              </button>
              {pendingTemplate !== 'blank' && (
                <button
                  type="button"
                  onClick={() => applyTemplateNow(pendingTemplate, 'add-beside')}
                  className="px-3.5 py-2 min-h-[40px] rounded-xl text-xs font-semibold text-n1-board bg-n1-board-soft border border-n1-board-border hover:bg-n1-board/20"
                >
                  Add beside drawings
                </button>
              )}
              <button
                type="button"
                onClick={() => applyTemplateNow(pendingTemplate, 'replace')}
                className="px-4 py-2 min-h-[40px] rounded-xl text-xs font-bold text-n1-accent-fg bg-n1-accent hover:bg-n1-accent-hover"
              >
                Replace board
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Floating Reaction Bursts ── */}
      <ReactionOverlay reactions={floatingReactions} />
    </div>
  );
}
