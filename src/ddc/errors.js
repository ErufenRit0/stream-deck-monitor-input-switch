/** Error with a machine-readable code, so the actions can show a fitting message. */
export class DdcError extends Error {
	/** @param {"unsupported" | "unavailable" | "not-found" | "failed"} code */
	constructor(code, message, options) {
		super(message, options);
		this.name = "DdcError";
		this.code = code;
	}
}
