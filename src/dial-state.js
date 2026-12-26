// Pure helpers for the dial: which input is selected and what the touch strip shows.

/** Moves the selection by `ticks` detents (negative = back) and wraps around at the ends. */
export function moveSelection(index, count, ticks) {
	if (count <= 0) return 0;
	return (((index + ticks) % count) + count) % count;
}

/** Start the selection at the monitor's current input if it is in the list, otherwise at the first entry. */
export function initialSelection(inputs, current) {
	const found = inputs.indexOf(current);
	return found >= 0 ? found : 0;
}
