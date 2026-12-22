import React, { lazy, Suspense } from "react";
import { useLocation } from "react-router-dom";
import { keryx } from "@/api/keryxClient";
import { createScreenGuard, unattended } from "@/lib/screenGuard";

// Main marks an output "Falhou" (and rings the bell for the sound engine);
// a screen on the network says it on its event stream.
const tell = (times) => {
    window.keryxDesktop?.screenFailed?.(times);
    keryx.connection.reopen?.();
};

// The console's own page (Encerrar, Tela preta): a chunk apart, never an
// output's. It fails too, or does not load: the plain page below.
const ConsoleError = lazy(() => import("@/components/console/ConsoleError"));

class Boundary extends React.Component {
    state = { error: null };

    static getDerivedStateFromError(error) {
        return { error };
    }

    componentDidCatch(error, info) {
        console.error("[keryx] erro de renderização:", error, info?.componentStack);
        this.guard?.failed();
    }

    componentDidMount() {
        if (!this.props.isScreen) return;
        this.guard = createScreenGuard({ report: tell, reload: () => window.location.reload() });
        // What threw may be gone with the next item: drawn again at once.
        this.off = keryx.live.subscribe(() => { if (this.state.error) this.setState({ error: null }); });
        if (!this.state.error) this.guard.ok();
    }

    componentDidUpdate(prev, was) {
        if (prev.resetKey !== this.props.resetKey && this.state.error) this.setState({ error: null });
        else if (was.error && !this.state.error) this.guard?.ok();
    }

    componentWillUnmount() {
        this.off?.();
        this.guard?.stop();
    }

    render() {
        if (!this.state.error) return this.props.children;

        // Black; Transmissão transparent (OBS lays it over the camera).
        if (this.props.isScreen) {
            return this.props.resetKey === "/StreamView" ? null : <div className="fixed inset-0 bg-black" />;
        }

        if (this.props.resetKey === "/Console") return <Boundary><Suspense fallback={null}><ConsoleError /></Suspense></Boundary>;

        return (
            <div className="min-h-screen flex items-center justify-center p-6 bg-background text-foreground">
                <div className="max-w-md text-center space-y-4">
                    <h1 className="text-2xl font-heading font-semibold">Algo deu errado</h1>
                    <p className="text-muted-foreground">
                        Esta página encontrou um erro inesperado. Os dados salvos não foram afetados.
                    </p>
                    <div className="flex gap-3 justify-center">
                        <button
                            onClick={() => window.location.reload()}
                            className="px-4 py-2 rounded-lg bg-primary text-primary-foreground font-medium"
                        >
                            Recarregar
                        </button>
                        <a href="/" className="px-4 py-2 rounded-lg border border-border font-medium">
                            Ir para o início
                        </a>
                    </div>
                </div>
            </div>
        );
    }
}

export default function ErrorBoundary({ children }) {
    const { pathname } = useLocation();
    return (
        <Boundary resetKey={pathname} isScreen={unattended(pathname)}>
            {children}
        </Boundary>
    );
}
