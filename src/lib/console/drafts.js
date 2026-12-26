// What the operator is writing in the Ferramentas panel and has not sent (the Aviso
// rápido, the Mensagem ao palco, the reply in the Chat, a Novo pedido): kept
// apart from its field, which leaves the page with its tab, with the Bíblia
// or behind another panel (DEZ-366). In this window's memory only: never
// saved, never sent anywhere before the operator's own Enter.
export function createDrafts() {
    const values = new Map();
    const heard = new Map(); // key -> Set of callbacks
    const tell = (key) => { for (const cb of [...(heard.get(key) || [])]) cb(); };
    const get = (key, none) => (values.has(key) ? values.get(key) : none);
    const set = (key, value) => { if (values.has(key) && Object.is(values.get(key), value)) return; values.set(key, value); tell(key); };
    const drop = (key) => { if (values.delete(key)) tell(key); };
    return {
        get, set, drop,
        // It went out: gone, unless something else was written meanwhile.
        sent: (key, value) => { if (Object.is(values.get(key), value)) drop(key); },
        subscribe: (key, cb) => {
            if (!heard.has(key)) heard.set(key, new Set());
            heard.get(key).add(cb);
            return () => heard.get(key)?.delete(cb);
        },
    };
}
