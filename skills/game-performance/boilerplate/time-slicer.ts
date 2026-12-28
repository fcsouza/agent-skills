/**
 * Runs queued work under a millisecond budget per frame.
 *
 * Contract: add(step, priority) queues a task. A step does one small piece of
 * work and returns true when the task is finished, false to be called again.
 * Call run(budgetMs) once per frame. Steps are not preempted: a step that
 * takes 8 ms overruns a 2 ms budget, so keep steps small.
 *
 * Order: higher priority first, first in first out inside a priority. So that
 * steady high-priority work cannot starve the rest, each run() gives its second
 * step to the longest-waiting task that has not run for maxWaitFrames frames.
 * run() does these one or two steps whatever the budget. An unfinished task
 * goes to the back of its queue.
 *
 * A step that throws is dropped and the error propagates to the caller of
 * run(); the other tasks stay queued. add() returns a cancel function.
 */

export type Priority = 'high' | 'normal' | 'low';
export type Step = () => boolean;

interface Task {
	step: Step;
	queue: Task[];
	since: number;
}

export interface TimeSlicerOptions {
	/** Frames a task may wait before it jumps the order (this skill's rule). */
	maxWaitFrames?: number;
	/** Clock in milliseconds; replace it in tests. */
	now?: () => number;
}

export class TimeSlicer {
	private readonly high: Task[] = [];
	private readonly normal: Task[] = [];
	private readonly low: Task[] = [];
	private readonly queues: readonly Task[][] = [
		this.high,
		this.normal,
		this.low,
	];
	private readonly maxWaitFrames: number;
	private readonly now: () => number;
	private frame = 0;

	constructor({
		maxWaitFrames = 30,
		now = () => performance.now(),
	}: TimeSlicerOptions = {}) {
		this.maxWaitFrames = maxWaitFrames;
		this.now = now;
	}

	get size(): number {
		return this.high.length + this.normal.length + this.low.length;
	}

	add(step: Step, priority: Priority = 'normal'): () => void {
		const queue = this[priority];
		const task: Task = { step, queue, since: this.frame };
		queue.push(task);
		return () => {
			const index = queue.indexOf(task);
			if (index >= 0) queue.splice(index, 1);
			task.step = () => true;
		};
	}

	/** Returns the number of steps run. */
	run(budgetMs: number): number {
		this.frame += 1;
		const end = this.now() + budgetMs;
		let steps = 0;

		// Normal order first: aged low-priority work must not delay a new high task.
		// Take one at a time: if a step throws, the other task stays queued.
		for (const take of [this.takeNext, this.takeStarved]) {
			const task = take.call(this);
			if (!task) continue;
			this.runStep(task);
			steps += 1;
		}

		while (this.now() < end) {
			const task = this.takeNext();
			if (!task) break;
			this.runStep(task);
			steps += 1;
		}
		return steps;
	}

	private takeStarved(): Task | undefined {
		let oldest: Task | undefined;
		for (const queue of this.queues) {
			const head = queue[0];
			if (!head || this.frame - head.since <= this.maxWaitFrames) continue;
			if (!oldest || head.since < oldest.since) oldest = head;
		}
		return oldest?.queue.shift();
	}

	private takeNext(): Task | undefined {
		for (const queue of this.queues) {
			if (queue.length > 0) return queue.shift();
		}
		return undefined;
	}

	private runStep(task: Task): void {
		const { step } = task;
		const done = step();
		// A step that cancelled itself has been replaced; do not requeue it.
		if (done || task.step !== step) return;
		task.since = this.frame;
		task.queue.push(task);
	}
}
