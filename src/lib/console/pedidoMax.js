// How long the fields of a pedido (Novo pedido) and a message of the Chat may
// be. The console's own numbers: the operator's fields stay whatever the
// phones' contract (shared/remoteProtocol.json) has, and this file imports
// nothing, for the phone's page reads it too.
export const PEDIDO_MAX = { singer: 60, song: 80, note: 200, link: 200, chat: 280 };
