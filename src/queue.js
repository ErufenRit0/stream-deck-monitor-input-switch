/** Runs async jobs one after another, so two key presses never talk to a monitor at the same time. */
export function createQueue() {
	let tail = Promise.resolve();
	return (job) => {
		const result = tail.then(job);
		tail = result.catch(() => {});
		return result;
	};
}
