import {EventEmitter} from 'node:events';

/**
 * Lightweight in-process bus. The Discord bot subscribes only when a token is
 * configured, so the core relay stays independent of it.
 */
class LazarusEvents extends EventEmitter {}

export default new LazarusEvents();
