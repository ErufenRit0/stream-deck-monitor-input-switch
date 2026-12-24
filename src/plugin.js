// Entry point: runs inside the Stream Deck app (Node.js).
import { loadDdc } from "./ddc/index.js";
import { start } from "./start.js";

await start({ ddc: await loadDdc() });
