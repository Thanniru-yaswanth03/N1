import type { BoardElement, DuelMatchResults } from '@n1/shared';

const MAX_BOARD_IMAGE_DATA_URL_LEN = 650_000;
const ALLOWED_BOARD_IMAGE_MIMES = new Set(['image/png', 'image/jpeg', 'image/webp']);

/**
 * Validates and downscales a supported raster image (PNG/JPEG/WebP) into a bounded
 * base64 data URL suitable for real-time Study Board synchronization.
 */
export async function fileToBoundedBoardImageElement(
  file: File,
  position: { x: number; y: number },
  zIndex: number,
  author?: { id?: string; name?: string }
): Promise<BoardElement> {
  const mime = (file.type || '').toLowerCase();
  if (!ALLOWED_BOARD_IMAGE_MIMES.has(mime)) {
    throw new Error('Only PNG, JPEG, and WebP images can be inserted onto Study Board.');
  }

  const bitmap = await createImageBitmap(file);
  try {
    const maxDim = 720;
    const scale = Math.min(1, maxDim / Math.max(bitmap.width, bitmap.height, 1));
    const width = Math.max(64, Math.round(bitmap.width * scale));
    const height = Math.max(64, Math.round(bitmap.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('2D canvas unavailable for board image insertion.');
    ctx.drawImage(bitmap, 0, 0, width, height);

    let dataUrl = canvas.toDataURL('image/webp', 0.85);
    if (!dataUrl.startsWith('data:image/webp')) {
      dataUrl = canvas.toDataURL('image/jpeg', 0.85);
    }
    if (dataUrl.length > MAX_BOARD_IMAGE_DATA_URL_LEN) {
      dataUrl = canvas.toDataURL('image/jpeg', 0.65);
    }
    if (
      dataUrl.length > MAX_BOARD_IMAGE_DATA_URL_LEN ||
      !/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(dataUrl)
    ) {
      throw new Error('Encoded image exceeds Study Board 650 KB element limit.');
    }

    const displayW = Math.min(360, width);
    const displayH = Math.round((displayW / width) * height);

    return {
      id: `el_img_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      type: 'image',
      x: position.x,
      y: position.y,
      width: displayW,
      height: Math.max(64, displayH),
      color: '#38bdf8',
      strokeWidth: 1,
      content: file.name,
      imageDataUrl: dataUrl,
      zIndex,
      authorId: author?.id,
      authorName: author?.name,
      updatedAt: Date.now(),
    };
  } finally {
    bitmap.close();
  }
}

/**
 * Converts a completed Duel question review entry into a structured Study Board sticky note.
 * Never accepts or accesses live in-progress Duel answers.
 */
export function duelReviewToBoardStickyElement(
  item: DuelMatchResults['review'][number],
  index: number,
  position: { x: number; y: number },
  zIndex: number,
  author?: { id?: string; name?: string }
): BoardElement {
  const answerText = item.options[item.correctOption] ?? '';
  const summaryLines = [
    `[Duel Review Q${index + 1}]`,
    item.question.slice(0, 140),
    `Answer: ${answerText.slice(0, 100)}`,
    item.explanation.slice(0, 220),
  ];

  return {
    id: `el_duel_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    type: 'sticky',
    x: position.x,
    y: position.y,
    width: 300,
    height: 210,
    color: '#a855f7',
    fillColor: 'rgba(168, 85, 247, 0.16)',
    strokeWidth: 2,
    content: summaryLines.join('\n').slice(0, 480),
    fontSize: 12,
    zIndex,
    authorId: author?.id,
    authorName: author?.name,
    updatedAt: Date.now(),
  };
}
