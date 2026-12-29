import type { ServerMessage } from "../templates/message-types";
import { GameLoop } from "./game-loop";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type RoomStatus = "created" | "active" | "closing" | "closed";

export interface RoomConfig {
	maxPlayers: number;
	tickRate: number;
	/** Actions one player may run per tick. See DEFAULT_ACTIONS_PER_TICK. */
	actionsPerTick?: number;
	/** Actions one player may have waiting. Default: DEFAULT_QUEUED_TICKS worth. */
	maxQueuedActions?: number;
	metadata?: Record<string, unknown>;
}

// One action per player per tick: a client that sends faster than the tick
// rate does not act faster. Put everything a player does in one tick in one
// action. If you raise this and an action moves the player, charge each move
// to a time budget (`game-anti-cheat`, consumeInputTime), or the limit on
// speed rises with it.
export const DEFAULT_ACTIONS_PER_TICK = 1;

// How many ticks of actions a player's queue holds. Starting value, tune it. A
// longer queue rides out a longer network stall, but each waiting tick is one
// tick of input delay, and the queue only drains on ticks where the player
// sends less than the limit.
export const DEFAULT_QUEUED_TICKS = 4;

export interface QueuedAction {
	playerId: string;
	action: { type: string; payload: Record<string, unknown> };
	sequence?: number;
	timestamp: number;
}

// One player's input on one socket. A new socket starts a new one, so a
// client that reloads can number its actions from 1 again.
export interface PlayerInput {
	socketId: string;
	queue: QueuedAction[];
	/** Highest sequence received. Anything not above it is a repeat. */
	lastReceived: number;
	/** Every sequence up to this one was processed or dropped. 0: none yet. */
	lastProcessed: number;
	/** The `lastProcessed` this player was last told. */
	lastSent: number;
}

// What the room manager needs from a socket. Elysia's `ws` satisfies it;
// `id` is unique per connection, so a reconnect gets a new one.
export interface PlayerSocket {
	readonly id: string;
	send(data: string): number;
	close(code?: number, reason?: string): void;
}

// Bun drops a message once a socket is past `backpressureLimit`, and `send`
// returns 0. The next delta would build on a state the client never got, so
// close: your client must rejoin on 1013, and `room_joined` carries the full
// state. The close is a leave like any other: the last player's room closes with
// it, so give a room a grace period first if its state must outlive that. -1
// means queued behind a backlog, and it still arrives. 0 also comes from a
// socket that is already closed, where closing again does nothing. Bun runs the
// `close` handler inside `close()`, so wait for the current broadcast to end.
export const sendOrClose = (socket: PlayerSocket, data: string) => {
	if (socket.send(data) === 0) queueMicrotask(() => socket.close(1013, "resync"));
};

export interface Room {
	id: string;
	status: RoomStatus;
	players: Map<string, PlayerSocket>;
	maxPlayers: number;
	gameState: Record<string, unknown>;
	previousState: Record<string, unknown>;
	inputs: Map<string, PlayerInput>;
	actionsPerTick: number;
	maxQueuedActions: number;
	gameLoop: GameLoop;
	tick: number;
	createdAt: number;
	metadata: Record<string, unknown>;
}

// ---------------------------------------------------------------------------
// Room Manager
// ---------------------------------------------------------------------------

export class RoomManager {
	private rooms = new Map<string, Room>();
	private playerRooms = new Map<string, Set<string>>();

	createRoom(config: RoomConfig): Room {
		const actionsPerTick = config.actionsPerTick ?? DEFAULT_ACTIONS_PER_TICK;
		const id = crypto.randomUUID();
		const initialState: Record<string, unknown> = {};

		const room: Room = {
			id,
			status: "created",
			players: new Map(),
			maxPlayers: config.maxPlayers,
			gameState: initialState,
			previousState: structuredClone(initialState),
			inputs: new Map(),
			actionsPerTick,
			maxQueuedActions:
				config.maxQueuedActions ?? actionsPerTick * DEFAULT_QUEUED_TICKS,
			// A throw in this room's tick or actions closes this room only.
			gameLoop: new GameLoop(
				config.tickRate,
				(dt) => this.tickRoom(id, dt),
				(error) => {
					console.error(`room ${id}: tick failed, closing the room`, error);
					this.beginCloseRoom(id);
				},
			),
			tick: 0,
			createdAt: Date.now(),
			metadata: config.metadata ?? {},
		};

		this.rooms.set(id, room);
		return room;
	}

	getRoom(roomId: string): Room | undefined {
		return this.rooms.get(roomId);
	}

	listRooms(): Room[] {
		return Array.from(this.rooms.values()).filter((r) => r.status !== "closed");
	}

	joinRoom(roomId: string, playerId: string, ws: PlayerSocket): ServerMessage {
		const room = this.rooms.get(roomId);

		if (!room) {
			return {
				type: "error",
				code: "ROOM_NOT_FOUND",
				message: `Room ${roomId} does not exist.`,
			};
		}

		if (room.status === "closing" || room.status === "closed") {
			return {
				type: "error",
				code: "ROOM_CLOSED",
				message: `Room ${roomId} is no longer accepting players.`,
			};
		}

		if (room.players.size >= room.maxPlayers && !room.players.has(playerId)) {
			return {
				type: "error",
				code: "ROOM_FULL",
				message: `Room ${roomId} is full (${room.maxPlayers} max).`,
			};
		}

		// Add player to room
		room.players.set(playerId, ws);

		// Joining again on the same socket keeps the queue and the numbering.
		if (room.inputs.get(playerId)?.socketId !== ws.id) {
			room.inputs.set(playerId, {
				socketId: ws.id,
				queue: [],
				lastReceived: 0,
				lastProcessed: 0,
				lastSent: 0,
			});
		}

		// Track which rooms this player is in
		if (!this.playerRooms.has(playerId)) {
			this.playerRooms.set(playerId, new Set());
		}
		this.playerRooms.get(playerId)?.add(roomId);

		// Start the game loop if this is the first player and room was just created
		if (room.status === "created") {
			room.status = "active";
			room.gameLoop.start();
		}

		// Notify existing room members
		this.broadcastToRoom(roomId, {
			type: "player_joined",
			roomId,
			playerId,
			playerCount: room.players.size,
			serverTime: Date.now(),
		});

		return {
			type: "room_joined",
			roomId,
			playerCount: room.players.size,
			gameState: room.gameState,
			tick: room.tick,
			serverTime: Date.now(),
		};
	}

	leaveRoom(roomId: string, playerId: string) {
		const room = this.rooms.get(roomId);
		if (!room?.players.has(playerId)) return;

		room.players.delete(playerId);
		// Actions still waiting are discarded with the player.
		room.inputs.delete(playerId);

		// Update player-room tracking
		this.playerRooms.get(playerId)?.delete(roomId);
		if (this.playerRooms.get(playerId)?.size === 0) {
			this.playerRooms.delete(playerId);
		}

		// Notify remaining members
		this.broadcastToRoom(roomId, {
			type: "player_left",
			roomId,
			playerId,
			playerCount: room.players.size,
			serverTime: Date.now(),
		});

		// If room is empty, begin closing
		if (room.players.size === 0 && room.status === "active") {
			this.beginCloseRoom(roomId);
		}
	}

	// Called when `socket` closes. Leaves only the rooms where the player is
	// still on that socket: after a reconnect, the old socket's close must not
	// remove the player from rooms the new socket joined.
	removePlayerFromAllRooms(playerId: string, socket: PlayerSocket) {
		const roomIds = this.playerRooms.get(playerId);
		if (!roomIds) return;

		for (const roomId of [...roomIds]) {
			if (this.rooms.get(roomId)?.players.get(playerId)?.id === socket.id) {
				this.leaveRoom(roomId, playerId);
			}
		}
	}

	// Adds an action to the player's own queue. An action from a socket that a
	// newer one replaced is ignored: its numbers belong to the old count and
	// would block the new socket's. What happens to the excess:
	// - A `sequence` not above the last one received is a repeat or a replay. It
	//   is ignored without an answer.
	// - When the queue is full, the oldest waiting action is dropped to make room,
	//   and the player gets an `action_result` with `success: false` and the
	//   reason `queue_full`. The newest input is the one that still matters.
	// - A dropped action counts as processed in `lastProcessedSequence`. Without
	//   that, a predicting client would replay it on every update and stay ahead
	//   of the server.
	// This bounds what a flood does to the game, not the cost of receiving it:
	// cap messages per connection as well (`game-anti-cheat`, takeMessage).
	queueAction(
		roomId: string,
		playerId: string,
		socket: PlayerSocket,
		action: { type: string; payload: Record<string, unknown> },
		sequence?: number,
	) {
		const room = this.rooms.get(roomId);
		if (!room || room.status !== "active") return;

		const input = room.inputs.get(playerId);
		if (input?.socketId !== socket.id) return;

		if (sequence !== undefined) {
			if (sequence <= input.lastReceived) return;
			input.lastReceived = sequence;
		}

		input.queue.push({ playerId, action, sequence, timestamp: Date.now() });

		if (input.queue.length > room.maxQueuedActions) {
			const dropped = input.queue.shift();
			if (!dropped) return;
			input.lastProcessed = dropped.sequence ?? input.lastProcessed;
			this.sendToPlayer(roomId, playerId, {
				type: "action_result",
				action: dropped.action.type,
				sequence: dropped.sequence,
				success: false,
				data: { reason: "queue_full" },
			});
		}
	}

	broadcastToRoom(roomId: string, message: ServerMessage) {
		const room = this.rooms.get(roomId);
		if (!room) return;

		const serialized = JSON.stringify(message);
		for (const ws of room.players.values()) {
			sendOrClose(ws, serialized);
		}
	}

	sendToPlayer(roomId: string, playerId: string, message: ServerMessage) {
		const room = this.rooms.get(roomId);
		if (!room) return;

		const ws = room.players.get(playerId);
		if (ws) {
			sendOrClose(ws, JSON.stringify(message));
		}
	}

	closeRoom(roomId: string) {
		this.beginCloseRoom(roomId);
	}

	// ---------------------------------------------------------------------------
	// Private
	// ---------------------------------------------------------------------------

	private tickRoom(roomId: string, _dt: number) {
		const room = this.rooms.get(roomId);
		if (!room || room.status !== "active") return;

		// Take at most `actionsPerTick` from each player and leave the rest for
		// later ticks. Run them in order of arrival, so no player always goes
		// first. A player with nothing waiting does nothing this tick; if your game
		// repeats the last held input, do it in the state update below, and have
		// the client send a stop on release.
		const batch: QueuedAction[] = [];
		for (const input of room.inputs.values()) {
			batch.push(...input.queue.splice(0, room.actionsPerTick));
		}
		batch.sort((a, b) => a.timestamp - b.timestamp);
		for (const queued of batch) {
			this.processAction(room, queued);
			// A refused action was processed too.
			const input = room.inputs.get(queued.playerId);
			if (input) input.lastProcessed = queued.sequence ?? input.lastProcessed;
		}

		// Update game state (override this with actual game logic)
		// room.gameState = updateState(room.gameState, dt);

		// Send the delta to everyone, each with their own last processed sequence.
		// When nothing changed, a player whose sequence moved still gets an update
		// with an empty delta, or their client would keep replaying those actions.
		const delta = this.computeDelta(room.previousState, room.gameState);
		const serverTime = Date.now();
		for (const [playerId, input] of room.inputs) {
			if (!delta && input.lastProcessed === input.lastSent) continue;
			input.lastSent = input.lastProcessed;
			this.sendToPlayer(roomId, playerId, {
				type: "state_update",
				roomId,
				state: delta ?? {},
				tick: room.tick,
				lastProcessedSequence: input.lastProcessed || undefined,
				serverTime,
			});
		}

		room.previousState = structuredClone(room.gameState);
		room.tick++;
	}

	private processAction(room: Room, queued: QueuedAction) {
		// Validate and apply action to room.gameState
		// This is where genre-specific game logic hooks in
		//
		// Example:
		// const result = validateAction(room.gameState, queued.playerId, queued.action);
		// if (!result.valid) {
		//   this.sendToPlayer(room.id, queued.playerId, {
		//     type: 'action_result',
		//     action: queued.action.type,
		//     sequence: queued.sequence,
		//     success: false,
		//     data: { reason: result.reason },
		//   });
		//   return;
		// }
		// applyAction(room.gameState, queued.playerId, queued.action);

		this.sendToPlayer(room.id, queued.playerId, {
			type: "action_result",
			action: queued.action.type,
			sequence: queued.sequence,
			success: true,
			data: {},
		});
	}

	private computeDelta(
		previous: Record<string, unknown>,
		current: Record<string, unknown>,
	): Record<string, unknown> | null {
		const delta: Record<string, unknown> = {};
		let hasChanges = false;

		for (const key of Object.keys(current)) {
			if (JSON.stringify(previous[key]) !== JSON.stringify(current[key])) {
				delta[key] = current[key];
				hasChanges = true;
			}
		}

		// Check for removed keys
		for (const key of Object.keys(previous)) {
			if (!(key in current)) {
				delta[key] = null;
				hasChanges = true;
			}
		}

		return hasChanges ? delta : null;
	}

	private beginCloseRoom(roomId: string) {
		const room = this.rooms.get(roomId);
		if (!room || room.status === "closing" || room.status === "closed") return;

		room.status = "closing";
		room.gameLoop.stop();

		// Notify all remaining players
		this.broadcastToRoom(roomId, {
			type: "room_closing",
			roomId,
			reason: "Room is shutting down.",
			serverTime: Date.now(),
		});

		// Persist final state (hook for database writes)
		// await persistRoomState(room);

		// Remove all players
		for (const playerId of room.players.keys()) {
			this.playerRooms.get(playerId)?.delete(roomId);
			if (this.playerRooms.get(playerId)?.size === 0) {
				this.playerRooms.delete(playerId);
			}
		}
		room.players.clear();
		room.inputs.clear();

		room.status = "closed";

		// Clean up after a grace period
		setTimeout(() => {
			this.rooms.delete(roomId);
		}, 5000);
	}
}
