// Verified against: elysia 1.4.33 (2026-12-22)
import { type Static, t } from "elysia";

// ---------------------------------------------------------------------------
// Client → Server Messages
// The player id never travels in a message: the server takes it from the
// session it checked on the WebSocket upgrade.
// One TypeBox schema: the server validates every message with it, and the
// TypeScript type comes from it, so the two cannot drift apart.
// Browser code: `import type { ClientMessage, ServerMessage }` from this file,
// so the client bundle does not pull in elysia.
// ---------------------------------------------------------------------------

export const clientMessage = t.Union([
	t.Object({ type: t.Literal("join_room"), roomId: t.String() }),
	t.Object({ type: t.Literal("leave_room"), roomId: t.String() }),
	// `sequence` numbers a player's actions 1, 2, 3 and so on, never wrapping. A
	// client that predicts sends it and reads `lastProcessedSequence` back. The
	// server ignores a number that is not above the last one it received.
	// Without it the action still runs, with no acknowledgement.
	t.Object({
		type: t.Literal("action"),
		roomId: t.String(),
		sequence: t.Optional(t.Integer({ minimum: 1 })),
		action: t.Object({
			type: t.String(),
			payload: t.Record(t.String(), t.Unknown()),
		}),
	}),
	t.Object({
		type: t.Literal("room_message"),
		roomId: t.String(),
		content: t.String(),
	}),
	// The optional fields are for clock sync (`game-state-sync`, ClockSync).
	t.Object({
		type: t.Literal("ping"),
		sentAt: t.Optional(t.Number()),
		roomId: t.Optional(t.String()),
	}),
]);

export type ClientMessage = Static<typeof clientMessage>;

// ---------------------------------------------------------------------------
// Server → Client Messages
// ---------------------------------------------------------------------------

export type ServerMessage =
	// Connection
	| { type: "connected"; playerId: string; serverTime: number }

	// Room lifecycle
	| {
			type: "room_joined";
			roomId: string;
			playerCount: number;
			gameState: Record<string, unknown>;
			tick: number;
			serverTime: number;
	  }
	| { type: "room_left"; roomId: string }
	| {
			type: "room_closing";
			roomId: string;
			reason: string;
			serverTime: number;
	  }

	// Player presence in rooms
	| {
			type: "player_joined";
			roomId: string;
			playerId: string;
			playerCount: number;
			serverTime: number;
	  }
	| {
			type: "player_left";
			roomId: string;
			playerId: string;
			playerCount: number;
			serverTime: number;
	  }

	// Game state
	// `lastProcessedSequence` is the receiver's own: every action up to it was
	// applied, refused or dropped, so the client stops replaying them. It is
	// absent until the server has processed a numbered action on this socket;
	// keep the last value you had. `state` is empty when only this number moved.
	| {
			type: "state_update";
			roomId: string;
			state: Record<string, unknown>;
			tick: number;
			lastProcessedSequence?: number;
			serverTime: number;
	  }
	| {
			type: "action_result";
			action: string;
			sequence?: number;
			success: boolean;
			data: Record<string, unknown>;
	  }
	| {
			type: "game_event";
			event: string;
			data: Record<string, unknown>;
			tick: number;
	  }

	// Room messages
	| {
			type: "room_message";
			roomId: string;
			playerId: string;
			content: string;
			serverTime: number;
	  }

	// Heartbeat
	// `sentAt` is the client's value sent back. `tick` is the room's tick, present
	// when the ping named a room the player is in.
	| { type: "pong"; serverTime: number; sentAt?: number; tick?: number }

	// Errors
	| { type: "error"; code: string; message: string };

// ---------------------------------------------------------------------------
// Utility: Extract a specific message type
// ---------------------------------------------------------------------------

export type ExtractMessage<
	T extends ClientMessage | ServerMessage,
	K extends T["type"],
> = Extract<T, { type: K }>;

// ---------------------------------------------------------------------------
// Action type helpers (genre-agnostic)
// ---------------------------------------------------------------------------

export interface GameAction {
	type: string;
	payload: Record<string, unknown>;
}

export interface ActionResult {
	success: boolean;
	events?: Array<{ type: string; data: Record<string, unknown> }>;
	error?: string;
}
