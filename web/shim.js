// The Stellar SDK expects Node's Buffer to exist.
import { Buffer } from 'buffer';
globalThis.Buffer ??= Buffer;
