// What SQLite refused, by its result code (node:sqlite: err.errcode, the low
// byte is the kind; the text is English and changes between versions). The
// store uses it to tell the disk's fault from one bad row (store.cjs
// applyRemote), data-ipc.cjs to say it to the operator.

const KINDS = { 8: "readonly", 10: "io", 13: "full" };

// -> "full" | "readonly" | "io", or null (not the disk's doing).
const dbProblem = (err) => (err && err.code === "ERR_SQLITE_ERROR" ? KINDS[err.errcode & 0xff] || null : null);

// This computer's disk has nothing left: Windows says so, or SQLite does.
const diskIsFull = (err) => err?.code === "ENOSPC" || dbProblem(err) === "full";

// -> { message, status } for the window that asked.
function dbMessage(err) {
    const kind = dbProblem(err);
    if (kind === "full") return { message: "Falta espaço no disco dos dados do KERYX. Libere espaço e tente de novo.", status: 507 };
    if (kind === "readonly") return { message: "A pasta de dados do KERYX está só para leitura. Confira a permissão dela no Windows e tente de novo.", status: 500 };
    return { message: `Erro na base de dados local: ${err && err.message}`, status: 500 };
}

module.exports = { dbProblem, diskIsFull, dbMessage };
