import crypto from 'node:crypto';
import {
  DuelCategory,
  DuelDifficulty,
  DuelClientQuestion,
  DuelPlayer,
  DuelRoomSummary,
  DuelMatchResults,
} from '@n1/shared';
import { IDuelRoomDocument } from '../models/duel-room.model.js';
import { DuelRoomRepository, IDuelRoomRepository } from '../repositories/duel-room.repository.js';
import { sampleDuelQuestions } from './duel-question-bank.js';
import { generateDropCode, hashToken } from '../security/tokens.js';

export interface CreateDuelParams {
  category: DuelCategory;
  difficulty: DuelDifficulty;
  questionCount: number;
  hostName?: string;
}

export class DuelRoomService {
  constructor(private readonly roomRepo: IDuelRoomRepository = new DuelRoomRepository()) {}

  /**
   * Verifies a candidate duel player token against a stored SHA-256 hash using timingSafeEqual.
   */
  public verifyPlayerToken(
    candidateToken: string | null | undefined,
    storedTokenHash: string | null | undefined
  ): boolean {
    if (!candidateToken || !storedTokenHash) return false;
    const candidateHash = hashToken(candidateToken);
    const bufA = Buffer.from(candidateHash, 'utf8');
    const bufB = Buffer.from(storedTokenHash, 'utf8');
    if (bufA.length !== bufB.length) return false;
    return crypto.timingSafeEqual(bufA, bufB);
  }

  /**
   * Creates a new multiplayer duel room with strictly separated public IDs and private auth credentials.
   */
  async createRoom(params: CreateDuelParams): Promise<{ room: IDuelRoomDocument; hostToken: string }> {
    let code = generateDropCode();
    let attempts = 0;
    while (await this.roomRepo.findByCode(code)) {
      attempts++;
      if (attempts > 10) {
        throw new Error('Failed to generate unique room code');
      }
      code = generateDropCode();
    }

    const hostPublicId = `host_${crypto.randomBytes(8).toString('hex')}`;
    const hostToken = `dt_${crypto.randomBytes(24).toString('hex')}`;
    const hostTokenHash = hashToken(hostToken);

    const hostPlayer: DuelPlayer = {
      id: hostPublicId,
      name: (params.hostName || 'Challenger').trim().slice(0, 24) || 'Challenger',
      color: '#6366f1', // Indigo
      isHost: true,
      score: 0,
      currentQuestionIndex: 0,
      answers: [],
      isFinished: false,
      connected: true,
    };

    const requestedQuestionCount = params.questionCount ?? 10;
    const questions = sampleDuelQuestions(params.category, params.difficulty, requestedQuestionCount);
    const now = new Date();
    // Duel rooms expire after 2 hours
    const expiresAt = new Date(now.getTime() + 2 * 60 * 60 * 1000);

    const room = await this.roomRepo.create({
      code,
      category: params.category,
      difficulty: params.difficulty,
      questionCount: questions.length,
      ...(questions.length < requestedQuestionCount ? { requestedQuestionCount } : {}),
      status: 'WAITING_FOR_OPPONENT',
      host: hostPlayer,
      opponent: null,
      hostTokenHash,
      opponentTokenHash: null,
      questions,
      matchDurationSeconds: 60,
      createdAt: now,
      expiresAt,
      isExpired: false,
    });

    return { room, hostToken };
  }

  /**
   * Retrieves a room by short code (excluding stored token hashes).
   */
  async getRoom(code: string): Promise<IDuelRoomDocument | null> {
    return this.roomRepo.findByCode(code);
  }

  /**
   * Retrieves a room with stored SHA-256 auth hashes for server-side WebSocket verification only.
   */
  async getRoomWithSecrets(code: string): Promise<IDuelRoomDocument | null> {
    return this.roomRepo.findByCodeWithSecrets(code);
  }

  /**
   * Strips sensitive answer keys from questions for client gameplay.
   */
  getClientQuestions(room: IDuelRoomDocument): DuelClientQuestion[] {
    return room.questions.map(q => ({
      id: q.id,
      category: q.category as DuelCategory,
      difficulty: q.difficulty as 'easy' | 'medium' | 'hard',
      question: q.question,
      codeSnippet: q.codeSnippet,
      options: q.options as [string, string, string, string],
    }));
  }

  /**
   * Formats a room summary for lobby listing and public views (no credentials).
   */
  toRoomSummary(room: IDuelRoomDocument): DuelRoomSummary {
    return {
      code: room.code,
      category: room.category,
      difficulty: room.difficulty,
      questionCount: room.questionCount,
      ...(room.requestedQuestionCount && room.requestedQuestionCount > room.questionCount
        ? { requestedQuestionCount: room.requestedQuestionCount }
        : {}),
      status: room.status,
      hostName: room.host.name,
      opponentName: room.opponent?.name,
      createdAt: room.createdAt.toISOString(),
      expiresAt: room.expiresAt.toISOString(),
    };
  }

  /**
   * Atomically joins an opponent to a waiting room and mints a private bearer credential.
   */
  async joinRoom(
    code: string,
    playerName?: string
  ): Promise<{ room: IDuelRoomDocument; opponent: DuelPlayer; token: string }> {
    const room = await this.roomRepo.findByCode(code);
    if (!room) {
      throw new Error('Room not found');
    }

    if (room.isExpired || room.status === 'EXPIRED') {
      throw new Error('Room has expired');
    }

    if (room.status !== 'WAITING_FOR_OPPONENT' || room.opponent) {
      throw new Error('Room match is already in progress or completed');
    }

    const oppPublicId = `opp_${crypto.randomBytes(8).toString('hex')}`;
    const token = `dt_${crypto.randomBytes(24).toString('hex')}`;
    const opponentTokenHash = hashToken(token);

    const opponent: DuelPlayer = {
      id: oppPublicId,
      name: (playerName || 'Rival').trim().slice(0, 24) || 'Rival',
      color: '#ec4899', // Pink
      isHost: false,
      score: 0,
      currentQuestionIndex: 0,
      answers: [],
      isFinished: false,
      connected: true,
    };

    const updated = await this.roomRepo.setOpponent(code, opponent, opponentTokenHash);
    if (!updated) {
      throw new Error('Room match is already in progress or completed');
    }

    return { room: updated, opponent, token };
  }

  /**
   * Authoritative answer validation and scoring scaled to room.matchDurationSeconds.
   */
  async evaluateAnswer(
    room: IDuelRoomDocument,
    playerId: string,
    questionIndex: number,
    selectedOption: number,
    secondsRemaining: number
  ): Promise<{
    isCorrect: boolean;
    scoreEarned: number;
    totalScore: number;
    nextQuestionIndex: number;
    isFinished: boolean;
    room: IDuelRoomDocument;
  }> {
    const isHost = room.host.id === playerId;
    const player = isHost ? room.host : room.opponent;

    if (!player || player.id !== playerId) {
      throw new Error('Unauthorized player');
    }

    if (questionIndex !== player.currentQuestionIndex) {
      throw new Error('Question index out of sync');
    }

    const question = room.questions[questionIndex];
    if (!question) {
      throw new Error('Invalid question index');
    }

    const duration = Math.max(1, room.matchDurationSeconds || 60);
    const boundedRemaining = Math.max(0, Math.min(duration, secondsRemaining));
    const isCorrect = question.correctOption === selectedOption;
    let scoreEarned = 0;

    if (isCorrect) {
      const basePoints = 100;
      const speedBonus = Math.max(0, Math.floor((boundedRemaining / duration) * 50));
      scoreEarned = basePoints + speedBonus;
    }

    const timeSpent = Math.max(1, duration - boundedRemaining);
    const answerRecord = {
      questionId: question.id,
      selectedOption,
      isCorrect,
      timeSpentSeconds: timeSpent,
      scoreEarned,
    };

    const updatedRoom = await this.roomRepo.recordAnswer(room.code, isHost, answerRecord);
    if (!updatedRoom) {
      throw new Error('Failed to record player answer');
    }

    const updatedPlayer = isHost ? updatedRoom.host : updatedRoom.opponent!;
    const nextQuestionIndex = updatedPlayer.currentQuestionIndex;
    const isFinished = nextQuestionIndex >= updatedRoom.questions.length;

    if (isFinished) {
      await this.roomRepo.setPlayerFinished(room.code, isHost);
      updatedPlayer.isFinished = true;
    }

    return {
      isCorrect,
      scoreEarned,
      totalScore: updatedPlayer.score,
      nextQuestionIndex,
      isFinished,
      room: updatedRoom,
    };
  }

  /**
   * Compiles comprehensive match results with optional authoritative forfeit winner override.
   */
  compileMatchResults(room: IDuelRoomDocument, forfeitWinnerId?: string | null): DuelMatchResults {
    const host = room.host;
    const opponent = room.opponent || {
      id: 'none',
      name: 'Opponent',
      color: '#ec4899',
      isHost: false,
      score: 0,
      currentQuestionIndex: 0,
      answers: [],
      isFinished: true,
      connected: false,
    };

    const hostCorrect = host.answers.filter(a => a.isCorrect).length;
    const oppCorrect = opponent.answers.filter(a => a.isCorrect).length;

    let winnerId: string | null = null;
    let isDraw = false;

    if (forfeitWinnerId && (forfeitWinnerId === host.id || forfeitWinnerId === opponent.id)) {
      winnerId = forfeitWinnerId;
      isDraw = false;
    } else if (host.score > opponent.score) {
      winnerId = host.id;
    } else if (opponent.score > host.score) {
      winnerId = opponent.id;
    } else {
      isDraw = true;
    }

    const review = room.questions.map((q, qIdx) => {
      const hostAns = host.answers.find(a => a.questionId === q.id) || host.answers[qIdx];
      const oppAns = opponent.answers.find(a => a.questionId === q.id) || opponent.answers[qIdx];

      return {
        questionId: q.id,
        question: q.question,
        codeSnippet: q.codeSnippet,
        options: q.options as [string, string, string, string],
        correctOption: q.correctOption,
        explanation: q.explanation,
        hostAnswer: hostAns !== undefined ? hostAns.selectedOption : null,
        opponentAnswer: oppAns !== undefined ? oppAns.selectedOption : null,
      };
    });

    return {
      winnerId,
      isDraw,
      matchDurationSeconds: room.matchDurationSeconds || 60,
      host: {
        id: host.id,
        name: host.name,
        score: host.score,
        correctCount: hostCorrect,
        totalAnswered: host.answers.length,
        accuracy: host.answers.length > 0 ? Math.round((hostCorrect / host.answers.length) * 100) : 0,
      },
      opponent: {
        id: opponent.id,
        name: opponent.name,
        score: opponent.score,
        correctCount: oppCorrect,
        totalAnswered: opponent.answers.length,
        accuracy:
          opponent.answers.length > 0 ? Math.round((oppCorrect / opponent.answers.length) * 100) : 0,
      },
      review,
    };
  }

  /**
   * Creates a synchronized rematch room preserving both authenticated players' names/colors,
   * issuing distinct fresh bearer credentials for host and opponent, and resetting scores/questions.
   */
  async createRematch(
    oldRoom: IDuelRoomDocument,
    hostPlayerName?: string
  ): Promise<{ room: IDuelRoomDocument; hostToken: string; opponentToken: string | null }> {
    let code = generateDropCode();
    let attempts = 0;
    while (await this.roomRepo.findByCode(code)) {
      attempts++;
      if (attempts > 10) {
        throw new Error('Failed to generate unique rematch room code');
      }
      code = generateDropCode();
    }

    const hostPublicId = `host_${crypto.randomBytes(8).toString('hex')}`;
    const hostToken = `dt_${crypto.randomBytes(24).toString('hex')}`;
    const hostTokenHash = hashToken(hostToken);

    const hostPlayer: DuelPlayer = {
      id: hostPublicId,
      name: (hostPlayerName || oldRoom.host.name || 'Challenger').trim().slice(0, 24) || 'Challenger',
      color: oldRoom.host.color || '#6366f1',
      isHost: true,
      score: 0,
      currentQuestionIndex: 0,
      answers: [],
      isFinished: false,
      connected: false,
    };

    let opponentToken: string | null = null;
    let opponentTokenHash: string | null = null;
    let opponentPlayer: DuelPlayer | null = null;

    if (oldRoom.opponent) {
      const oppPublicId = `opp_${crypto.randomBytes(8).toString('hex')}`;
      opponentToken = `dt_${crypto.randomBytes(24).toString('hex')}`;
      opponentTokenHash = hashToken(opponentToken);
      opponentPlayer = {
        id: oppPublicId,
        name: (oldRoom.opponent.name || 'Rival').trim().slice(0, 24) || 'Rival',
        color: oldRoom.opponent.color || '#ec4899',
        isHost: false,
        score: 0,
        currentQuestionIndex: 0,
        answers: [],
        isFinished: false,
        connected: false,
      };
    }

    const targetCount = oldRoom.requestedQuestionCount ?? oldRoom.questionCount ?? 10;
    const questions = sampleDuelQuestions(oldRoom.category, oldRoom.difficulty, targetCount);
    const now = new Date();
    const expiresAt = new Date(now.getTime() + 2 * 60 * 60 * 1000);

    const room = await this.roomRepo.create({
      code,
      category: oldRoom.category,
      difficulty: oldRoom.difficulty,
      questionCount: questions.length,
      ...(questions.length < targetCount ? { requestedQuestionCount: targetCount } : {}),
      status: 'WAITING_FOR_OPPONENT',
      host: hostPlayer,
      opponent: opponentPlayer,
      hostTokenHash,
      opponentTokenHash,
      questions,
      matchDurationSeconds: 60,
      createdAt: now,
      expiresAt,
      isExpired: false,
    });

    return { room, hostToken, opponentToken };
  }
}

export const duelRoomService = new DuelRoomService();
