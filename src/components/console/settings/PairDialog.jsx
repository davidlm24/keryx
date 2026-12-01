import React, { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import QRCode from "react-qr-code";
import { Btn, Seg } from "../kx";
import Icon from "../Icon";
import { useDialogFocus } from "../useDialogFocus";
import { countdown, inviteText, whatsappUrl } from "@/lib/console/phoneDevices";

// Conectar um aparelho… (owner 2026-11-08, mockup board 2, marks M1–M5 = A):
// a QR that pairs one phone, for 5 minutes. Main makes the ticket
// (network op pairStart, electron/phoneDevices.cjs); the address in front is
// the section's (info.urls, never window.location). Asked every second what
// became of it: waiting, done ("Celular do João conectado"), expired. Closing
// while it waits cancels it. Esc closes it first (a capture listener: the
// window under it would close too); Windows order, the action then Fechar.
// The Controle's card also pairs a Púlpito (owner 2026-11-30, quadro 4 = C):
// the preacher's phone, no code of its own — it sees the slide on air and the
// next and passes the slides of that item, nothing else (lan.cjs, the
// contract's pulpit: true). Picking it makes a new QR for that role.
const DOOR_NAME = { control: "Controle", team: "Equipe", pulpit: "Púlpito" };
const KIND_WORDS = {
    control: "Muda o que está no ar: slides, Tela preta, Logo e a setlist.",
    pulpit: "Para quem prega: vê o slide no ar e o próximo, e passa os slides. Não envia nada.",
};

export default function PairDialog({ role: door, url, network, onClose, onPaired, say }) {
    const [role, setRole] = useState(door);
    const [ticket, setTicket] = useState(null); // { ticket, path, expires }
    const [status, setStatus] = useState({ state: "starting" });
    const [now, setNow] = useState(Date.now());
    const boxRef = useRef(null);
    useDialogFocus(boxRef, true);

    // The parent redraws every few seconds (the section polls info()): its
    // callbacks ride in a ref, so a redraw never makes a new QR.
    const cb = useRef({ onClose, onPaired, say });
    cb.current = { onClose, onPaired, say };
    const start = useCallback(async () => {
        setStatus({ state: "starting" });
        try {
            const res = await network.call("pairStart", { role });
            if (res?.error) { cb.current.say?.(res.error.message); cb.current.onClose(); return; }
            setTicket(res.data);
            setNow(Date.now());
            setStatus({ state: "waiting" });
        } catch (err) { cb.current.say?.(err?.message || "Não foi possível gerar o QR."); cb.current.onClose(); }
    }, [network, role]);
    // Once, when the dialog opens (Gerar outro / Conectar outro call start again).
    const started = useRef(false);
    useEffect(() => { if (started.current) return; started.current = true; start(); }, [start]);
    // Controle | Púlpito: the QR waiting is cancelled and one for the other made.
    const asked = useRef(role);
    useEffect(() => { if (asked.current === role) return; asked.current = role; start(); }, [role, start]);
    const pick = (next) => {
        if (next === role) return;
        if (status.state === "waiting" && ticket) network.call("pairCancel", { ticket: ticket.ticket }).catch(() => {});
        setTicket(null);
        setRole(next);
    };

    // What became of the QR, every second, while it waits.
    const waiting = status.state === "waiting" && ticket;
    useEffect(() => {
        if (!waiting) return undefined;
        let alive = true;
        const tick = async () => {
            setNow(Date.now());
            try {
                const res = await network.call("pairStatus", { ticket: ticket.ticket });
                const s = res?.data;
                if (!alive || !s || s.state === "waiting") return;
                setStatus(s);
                if (s.state === "done") cb.current.onPaired?.(s.device);
            } catch { /* the next tick asks again */ }
        };
        const t = setInterval(tick, 1000);
        return () => { alive = false; clearInterval(t); };
    }, [waiting, ticket, network]);

    const close = useCallback(() => {
        if (status.state === "waiting" && ticket) network.call("pairCancel", { ticket: ticket.ticket }).catch(() => {});
        cb.current.onClose();
    }, [status.state, ticket, network]);
    useEffect(() => {
        const onKey = (e) => {
            if (e.key !== "Escape") return;
            e.preventDefault();
            e.stopImmediatePropagation();
            close();
        };
        window.addEventListener("keydown", onKey, true);
        return () => window.removeEventListener("keydown", onKey, true);
    }, [close]);
    useEffect(() => { setTimeout(() => boxRef.current?.querySelector(".pair-acts .kx-btn")?.focus(), 0); }, [status.state]);

    const name = DOOR_NAME[role] || "Controle";
    const link = ticket && url ? `${url}${ticket.path}` : "";
    // A new invite for each click (one per person): its message to WhatsApp
    // (the system's browser) or to the clipboard. Main keeps only its hash.
    const [inviting, setInviting] = useState(false);
    const invite = async (how) => {
        setInviting(true);
        try {
            const res = await network.call("pairStart", { role, invite: true });
            if (res?.error) { cb.current.say?.(res.error.message); return; }
            const text = inviteText({ role, link: `${url}${res.data.path}`, expires: res.data.expires });
            if (how === "whatsapp") {
                window.open(whatsappUrl(text), "_blank", "noopener");
                cb.current.say?.("Convite aberto no WhatsApp: escolha para quem mandar.");
            } else {
                await navigator.clipboard.writeText(text);
                cb.current.say?.("Convite copiado: cole no WhatsApp ou numa mensagem. Vale 24 horas, um celular.");
            }
        } catch (err) {
            cb.current.say?.(err?.message || "Não foi possível fazer o convite.");
        } finally { setInviting(false); }
    };
    const expired = status.state === "expired";
    const done = status.state === "done";
    const dialog = (
        <>
            <div className="scrim is-dim confirm-scrim" onClick={close} />
            <div ref={boxRef} className="dialog confirm-dialog pair-dialog" role="dialog" aria-modal="true" aria-label={`Conectar um aparelho · ${name}`}>
                <div className="rp-head"><Icon name="qr" /><span>Conectar um aparelho · {name}</span></div>
                {door === "control" && !done && (
                    <div className="pair-kind">
                        <Seg value={role} label="Este aparelho é" onChange={pick} options={[["control", "Controle"], ["pulpit", "Púlpito"]]} />
                        <span className="kx-meta">{KIND_WORDS[role]}</span>
                    </div>
                )}
                {done ? (
                    <div className="pair-done" role="status">
                        <span className="pair-ok"><Icon name="check" /></span>
                        <b>{status.device?.name || "Aparelho"} conectado</b>
                        <span className="kx-meta">{name} · aparece em Aparelhos</span>
                    </div>
                ) : (
                    <div className="pair-body">
                        <div className={`pair-qr ${expired ? "is-expired" : ""}`} aria-hidden={expired ? "true" : undefined}>
                            {link ? <QRCode value={link} size={196} /> : <span className="pair-qr-wait" />}
                        </div>
                        {expired ? (
                            <>
                                <b>O QR expirou</b>
                                <span className="kx-warn">Gere outro para conectar</span>
                            </>
                        ) : (
                            <>
                                <b>Escaneie com a câmera do celular</b>
                                <span className="kx-meta pair-count" aria-live="off">{ticket ? `Aguardando o celular… ${countdown(ticket.expires, now)} · vale uma vez` : "Gerando o QR…"}</span>
                            </>
                        )}
                    </div>
                )}
                {/* Convite (N9 = A): a link that lasts 24 h, one phone, so nobody walks to the sound booth. */}
                {url && (
                    <div className="pair-invite">
                        <span className="pair-or">ou mande um convite</span>
                        <div className="pair-invite-acts">
                            <Btn kind="brand" disabled={inviting} onClick={() => invite("whatsapp")}>Enviar pelo WhatsApp</Btn>
                            <Btn disabled={inviting} onClick={() => invite("copy")}><Icon name="copy" />Copiar link</Btn>
                        </div>
                        <span className="kx-meta">O link vale 24 horas e conecta um celular. Precisa estar no Wi-Fi da igreja ao abrir.</span>
                    </div>
                )}
                <div className="acts pair-acts">
                    {done ? <Btn kind="outline" onClick={start}>Conectar outro</Btn> : <Btn kind="outline" disabled={status.state === "starting"} onClick={start}>Gerar outro</Btn>}
                    <Btn onClick={close}>{status.state === "waiting" ? "Cancelar" : "Fechar"}</Btn>
                </div>
            </div>
        </>
    );
    // Over the whole console (its scrim and dialog styles are the console's).
    return createPortal(dialog, document.querySelector(".console") || document.body);
}
