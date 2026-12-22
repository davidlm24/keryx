// One place of the console that throws while it draws keeps the error to
// itself (DEZ-262; owner 2026-12-22, audit of December, mark 2 = A): a dock
// module, a monitor, a page of THE window, a row of the Biblioteca. What
// holds the keys, the phones, the Autoplay and the song's Fim is above them
// (Console.jsx) and never leaves the screen. It draws again when what it
// shows changes (`resetOn`, compared one by one: what is on air, the Prévia,
// the lists), once per change, so a bad row still there never loops, or when
// the operator asks (`fallback(retry)`, what shows meanwhile: PanelGuard in
// kx.jsx). No JSX here: node --test draws it.
import React from "react";

const changed = (a = [], b = []) => a.length !== b.length || a.some((x, i) => !Object.is(x, b[i]));

export class PanelBoundary extends React.Component {
    state = { failed: false };

    static getDerivedStateFromError() {
        return { failed: true };
    }

    componentDidCatch(error, info) {
        console.error(`[keryx] erro ao desenhar ${this.props.name}:`, error, info?.componentStack);
        this.props.onFail?.();
    }

    componentDidUpdate(prev, was) {
        if (was.failed && this.state.failed && changed(prev.resetOn, this.props.resetOn)) this.retry();
    }

    retry = () => this.setState({ failed: false });

    render() {
        return this.state.failed ? this.props.fallback(this.retry) : this.props.children;
    }
}
