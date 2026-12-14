// A single click can prepare and send the same stage. Both actions wait for
// the same answer, and cancelling leaves the preview and live outputs alone.
const questions = new WeakMap();

export function chooseSongVersion(stage) {
    if (!stage?.versions?.length) return Promise.resolve(stage);
    if (questions.has(stage)) return questions.get(stage);
    const dialog = document.createElement("dialog");
    dialog.className = "kx-version-dialog";
    dialog.setAttribute("aria-label", "Escolher letra sincronizada");
    const title = document.createElement("h2");
    title.textContent = "Escolher letra sincronizada";
    const file = document.createElement("p");
    file.textContent = stage.title;
    dialog.append(title, file);
    const add = (text, value) => {
        const button = document.createElement("button");
        button.className = "kx-btn";
        button.textContent = text;
        button.onclick = () => dialog.close(value);
        dialog.append(button);
    };
    stage.versions.forEach((s, i) => add([s.title, s.meta, s.video ? "Vídeo e letra" : s.playbackKind === "video" ? "Só o som" : "Áudio e letra", `${s.slides.length} slides`].filter(Boolean).join(" · ") || `Versão ${i + 1}`, String(i)));
    add("Cancelar", "");
    const result = new Promise((resolve) => {
        dialog.addEventListener("close", () => {
            const selected = dialog.returnValue && stage.versions[Number(dialog.returnValue)];
            dialog.remove();
            questions.delete(stage);
            resolve(selected ? { ...selected, extra: stage.extra } : null);
        }, { once: true });
    });
    questions.set(stage, result);
    (document.querySelector(".console") || document.body).append(dialog);
    dialog.showModal();
    return result;
}
