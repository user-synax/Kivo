import mongoose from "mongoose";

// Reaction subdocument: who reacted and with which emoji. The _id is used by the
// client to target a specific reaction when removing it.
const reactionSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    // Unicode emoji (e.g. "👍") or custom "custom:<emojiId>"
    emoji: { type: String, required: true, maxlength: 64 },
  },
  { _id: true, timestamps: true }
);

// Read receipt: who read the message and when.
const readBySchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    readAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

// Saved (bookmark): per-user saves, mirroring reactions. A message is "saved"
// for a user when their userId is present; the savedAt drives the Saved view's
// ordering (newest save first).
const savedBySchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    savedAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

// Poll — lives inside a Message with type "poll". No separate collection.
const pollOptionSchema = new mongoose.Schema(
  {
    id: { type: String, required: true },
    text: { type: String, required: true, trim: true, maxlength: 60 },
    voters: {
      type: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }],
      default: [],
    },
  },
  { _id: false }
);

const pollSchema = new mongoose.Schema(
  {
    question: { type: String, required: true, trim: true, maxlength: 140 },
    options: {
      type: [pollOptionSchema],
      required: true,
      validate: {
        validator(v) {
          return Array.isArray(v) && v.length >= 2 && v.length <= 8;
        },
        message: "Poll needs 2-8 options",
      },
    },
    allowMultiple: { type: Boolean, default: false },
    anonymous: { type: Boolean, default: false },
    expiresAt: { type: Date, default: null },
    isClosed: { type: Boolean, default: false },
    totalVotes: { type: Number, default: 0 },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  },
  { _id: false }
);

// Game card — a thin snapshot of a Kivo Games session (see GameSession.js).
// Live progress is announced over Socket.IO; this snapshot is what the timeline
// card renders on load, refreshed whenever the session transitions state so a
// reload still shows the invite/waiting/result correctly.
const gameCardPlayerSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    displayName: { type: String, default: null },
    status: { type: String, enum: ["invited", "joined", "declined", "left"], default: "joined" },
    place: { type: Number, default: null },
    wpm: { type: Number, default: null },
    accuracy: { type: Number, default: null },
    elapsedMs: { type: Number, default: null },
    score: { type: Number, default: null },
  },
  { _id: false }
);

const gameCardSchema = new mongoose.Schema(
  {
    sessionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "GameSession",
      required: true,
    },
    kind: { type: String, enum: ["typing", "chess", "tictactoe", "quiz"], required: true, default: "typing" },
    // "invite" is the session card created when the game is proposed (it tracks
    // waiting → in progress). "result" is the separate card posted into the chat
    // when the race concludes, so a finished game is shared with a notification.
    role: { type: String, enum: ["invite", "result"], default: "invite" },
    status: {
      type: String,
      enum: ["pending", "active", "finished", "cancelled"],
      default: "pending",
    },
    players: { type: [gameCardPlayerSchema], default: [] },
    winnerId: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    winnerName: { type: String, default: null },
    startedAt: { type: Date, default: null },
    finishedAt: { type: Date, default: null },
    // Rematch series (best-of-3) — lets a chat chip render "Game 2 of 3".
    seriesId: { type: mongoose.Schema.Types.ObjectId, ref: "GameSession", default: null },
    round: { type: Number, default: 1, min: 1 },
  },
  { _id: false }
);

// A single chat message. Messages are stored in their own collection (not
// embedded in the Conversation) and referenced by conversationId so a thread can
// grow without bloating the conversation document.
const messageSchema = new mongoose.Schema(
  {
    conversationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Conversation",
      required: true,
      index: true,
    },
    senderId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    // Plain text for now. File/attachment support is intentionally out of scope
    // for this pass (see spec); the schema leaves room for a media array later.
    // Not `required` here because soft-deleted messages blank it to ""; creation
    // still enforces non-empty content via the zod schema in messages.validation.
    content: { type: String, trim: true, maxlength: 4000 },

    // "text" for normal chat messages; "system" for centered info notices
    // (e.g. a member was removed from a group). System messages render as a
    // non-interactive chip and never bump unread counts.
    // "poll" for interactive voting messages — poll payload holds question/options.
    // "game" for a Kivo Games card pointing at a GameSession (invite + results).
    type: { type: String, enum: ["text", "system", "poll", "game"], default: "text" },

    // Optional reference to the message this one replies to with an inline
    // quote (rendered flat in the main timeline). Distinct from threads.
    replyToMessageId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Message",
      default: null,
    },

    // Threading. When set, this message is a reply inside the thread anchored
    // at the referenced root message and is EXCLUDED from the main timeline
    // (thread conversations render in the thread side panel instead). Root
    // messages have threadId === null. Thread replies don't bump unread counts
    // and only ever produce mention notifications, never category ones.
    threadId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Message",
      default: null,
    },

    reactions: { type: [reactionSchema], default: [] },

    // User ids that have received delivery of this message (per-device delivery
    // could be modelled later; for now an id appears once it's been delivered).
    deliveredTo: {
      type: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }],
      default: [],
    },

    readBy: { type: [readBySchema], default: [] },

    // Per-user saves ("Saved messages"). Not a read/unread signal.
    savedBy: { type: [savedBySchema], default: [] },

    // User ObjectIds resolved from @username mentions in the content.
    mentions: {
      type: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }],
      default: [],
    },

    // File attachments — images, documents, and voice messages uploaded via
    // the attachments endpoint. Audio is stored as-is (no transcoding); the
    // browser plays it back straight from the view URL.
    attachments: {
      type: [
        {
          fileId: { type: String, required: true },
          bucketId: { type: String, required: true },
          fileName: { type: String, required: true },
          mimeType: { type: String, required: true },
          size: { type: Number, required: true },
          kind: {
            type: String,
            enum: ["image", "document", "audio"],
            required: true,
          },
          url: { type: String, required: true },
        },
      ],
      default: [],
    },

    // Voice-message duration in seconds (0-3600). Set by the client at record
    // time so bubbles can render a duration without preloading the audio.
    // Plain messages keep this null.
    audioDuration: { type: Number, min: 0, max: 3600, default: null },
    isEdited: { type: Boolean, default: false },
    editHistory: {
      type: [
        {
          content: String,
          editedAt: Date,
          editedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
        },
      ],
      default: [],
    },
    scheduledAt: { type: Date, default: null, index: true },
    status: { type: String, enum: ["sent", "scheduled"], default: "sent", index: true },
    forwardCount: { type: Number, default: 0 },
    // Soft delete: keep the row (so replies/ordering remain stable) but blank it.
    isDeleted: { type: Boolean, default: false },

    // Forwarding. `forwardedFromId` references the original message and
    // `forwardedFromName` is the original author's display name, denormalized
    // at forward time so the attribution pill renders without cross-conversation
    // joins. Forwarded copies never re-resolve @mentions.
    forwardedFromId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Message",
      default: null,
    },
    forwardedFromName: { type: String, default: null },

    // Pinning. Any member can pin/unpin a message; pinned messages surface in a
    // banner at the top of the conversation. Deleting a message clears its pin.
    pinnedAt: { type: Date, default: null },
    pinnedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },

    // Poll payload — only when type === "poll"
    poll: { type: pollSchema, default: null },

    // Game card payload — only when type === "game"
    game: { type: gameCardSchema, default: null },
  },
  { timestamps: true }
);

// Most common query: "messages for this conversation, newest last".
messageSchema.index({ conversationId: 1, createdAt: -1 });
// Thread replies per root (thread panel feed), oldest first.
messageSchema.index({ conversationId: 1, threadId: 1, createdAt: 1 });
// Pinned messages per conversation (banner feed), newest pin first.
messageSchema.index({ conversationId: 1, pinnedAt: -1 });
// Secondary: "messages sent by a user" (e.g. for moderation/search later).
messageSchema.index({ senderId: 1, createdAt: -1 });
// Saved feed per user: "messages this user saved, newest save first".
messageSchema.index({ "savedBy.userId": 1, "savedBy.savedAt": -1 });

// Poll indexes
messageSchema.index({ type: 1, "poll.expiresAt": 1 });
messageSchema.index({ type: 1, "poll.isClosed": 1 });

messageSchema.index({ status: 1, scheduledAt: 1 });

// Text index for full-text search on message content.
messageSchema.index({ content: "text" }, { weights: { content: 1 } });

export const Message = mongoose.model("Message", messageSchema);
export default Message;
