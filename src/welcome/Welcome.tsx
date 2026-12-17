import { useCallback, useEffect, useState } from "react";
import {
  installStatus,
  logout,
  quitApp,
  runInstall,
  type InstallReport,
  type InstallStatus,
  type InstallStep,
} from "../api";
import { formatShortcuts } from "./shortcuts";
import "./Welcome.css";

const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e));

type StatusLoad =
  | { kind: "loading" }
  | { kind: "error"; message: string }
  | { kind: "ready"; status: InstallStatus };

type Run =
  | { kind: "idle" }
  | { kind: "running" }
  | { kind: "done"; report: InstallReport }
  | { kind: "error"; message: string };

export default function Welcome() {
  const [load, setLoad] = useState<StatusLoad>({ kind: "loading" });
  const [run, setRun] = useState<Run>({ kind: "idle" });
  const [actionError, setActionError] = useState<string | null>(null);

  const fetchStatus = useCallback(async () => {
    setLoad({ kind: "loading" });
    try {
      setLoad({ kind: "ready", status: await installStatus() });
    } catch (e) {
      setLoad({ kind: "error", message: errorText(e) });
    }
  }, []);

  useEffect(() => {
    fetchStatus();
  }, [fetchStatus]);

  const install = async () => {
    setActionError(null);
    setRun({ kind: "running" });
    try {
      setRun({ kind: "done", report: await runInstall() });
    } catch (e) {
      setRun({ kind: "error", message: errorText(e) });
    }
  };

  /** Ações que encerram a janela: se o invoke falhar, a janela continua e mostra o erro. */
  const act = (fn: () => Promise<void>) => async () => {
    setActionError(null);
    try {
      await fn();
    } catch (e) {
      setActionError(errorText(e));
    }
  };
  const quit = act(quitApp);

  let body: React.ReactNode;
  if (load.kind === "loading") {
    body = <p className="jw-muted">Verificando…</p>;
  } else if (load.kind === "error") {
    body = (
      <>
        <p className="jw-error" role="alert">
          Não foi possível verificar a instalação: {load.message}
        </p>
        <div className="jw-actions">
          <button type="button" className="jw-button jw-primary" onClick={fetchStatus} autoFocus>
            Tentar de novo
          </button>
        </div>
      </>
    );
  } else if (run.kind === "done") {
    body = <Result report={run.report} onRetry={install} onQuit={quit} onLogout={act(logout)} />;
  } else {
    body = (
      <Plan
        status={load.status}
        running={run.kind === "running"}
        runError={run.kind === "error" ? run.message : null}
        onInstall={install}
        onQuit={quit}
      />
    );
  }

  return (
    <main className="jw-root">
      <header className="jw-header">
        <h1 className="jw-title">Bem-vindo ao Jimmy Clipboard</h1>
        <p className="jw-subtitle">
          Histórico do clipboard (Super+V) e print com anotação (Shift+Super+S) para o GNOME.
        </p>
      </header>
      {body}
      {actionError && (
        <p className="jw-error" role="alert">
          {actionError}
        </p>
      )}
    </main>
  );
}

function Plan({
  status,
  running,
  runError,
  onInstall,
  onQuit,
}: {
  status: InstallStatus;
  running: boolean;
  runError: string | null;
  onInstall: () => void;
  onQuit: () => void;
}) {
  if (status.state === "same_version") {
    return (
      <>
        <p className="jw-text">O Jimmy Clipboard {status.runningVersion} já está instalado.</p>
        <div className="jw-actions">
          <button type="button" className="jw-button jw-primary" onClick={onQuit} autoFocus>
            Fechar
          </button>
        </div>
      </>
    );
  }

  const unsupported = status.state === "unsupported";
  const update = status.state === "other_version";
  const heading = update
    ? `Atualizar de ${status.installedVersion ?? "?"} para ${status.runningVersion}`
    : "O que vai ser feito";
  const label = update ? "Atualizar" : "Instalar";

  return (
    <>
      {unsupported && (
        <p className="jw-notice" role="alert">
          {status.unsupportedReason ??
            "Sessão não suportada. O Jimmy Clipboard é feito para GNOME 50 no Wayland."}
        </p>
      )}
      <section className="jw-card" aria-labelledby="jw-plan-title">
        <h2 id="jw-plan-title" className="jw-card-title">
          {heading}
        </h2>
        <ul className="jw-plan">
          <li>
            Copiar o app para <code>{status.target}</code>
          </li>
          <li>Instalar a extensão do GNOME Shell</li>
          <li>
            Registrar o app para abrir sozinho quando você copiar algo ou usar um atalho (ativação
            D-Bus)
          </li>
          <li>Criar "Jimmy Clipboard" no menu de aplicativos</li>
          <li>
            <SuperVLine status={status} />
          </li>
        </ul>
        <p className="jw-note">
          {update
            ? "Se a extensão mudou nesta versão, o resultado vai pedir para sair e entrar de novo na sessão."
            : "Depois, saia e entre de novo na sessão para o GNOME carregar a extensão."}
        </p>
      </section>
      {runError && (
        <p className="jw-error" role="alert">
          A instalação não pôde ser feita: {runError}
        </p>
      )}
      <div className="jw-actions">
        <button type="button" className="jw-button" onClick={onQuit} autoFocus={unsupported}>
          {unsupported ? "Fechar" : "Agora não"}
        </button>
        <button
          type="button"
          className="jw-button jw-primary"
          onClick={onInstall}
          disabled={unsupported || running}
          title={unsupported ? "Só dá para instalar numa sessão GNOME 50 no Wayland." : undefined}
          autoFocus={!unsupported}
        >
          {running ? "Instalando…" : runError ? "Tentar de novo" : label}
        </button>
      </div>
    </>
  );
}

function SuperVLine({ status }: { status: InstallStatus }) {
  if (!status.freesSuperV) return <>O Super+V já está livre.</>;
  const isSuperV = (s: string) => formatShortcuts([s]) === "Super+V";
  const rest = status.messageTray.filter((s) => !isSuperV(s));
  return (
    <>
      Tirar o Super+V da bandeja de notificações (hoje: {formatShortcuts(status.messageTray)}).{" "}
      {rest.length > 0
        ? `A bandeja continua em ${formatShortcuts(rest)}; `
        : "A bandeja fica sem atalho; "}
      a desinstalação devolve o atalho.
    </>
  );
}

function Result({
  report,
  onRetry,
  onQuit,
  onLogout,
}: {
  report: InstallReport;
  onRetry: () => void;
  onQuit: () => void;
  onLogout: () => void;
}) {
  return (
    <div className="jw-result" role="status">
      {report.ok ? (
        <p className="jw-text">
          {report.needsRelogin
            ? "Pronto. Saia e entre de novo na sessão para ativar a extensão."
            : "Pronto. Já pode usar o Super+V e o Shift+Super+S."}
        </p>
      ) : (
        <p className="jw-text jw-fail">A instalação não terminou.</p>
      )}
      <ol className="jw-steps">
        {report.steps.map((step, i) => (
          <Step key={i} step={step} />
        ))}
      </ol>
      {report.ok && report.legacyBinary && (
        <p className="jw-note">
          O binário antigo em <code>{report.legacyBinary}</code> deixou de ser usado; pode apagar.
        </p>
      )}
      <div className="jw-actions">
        {!report.ok ? (
          <>
            <button type="button" className="jw-button" onClick={onQuit}>
              Fechar
            </button>
            <button type="button" className="jw-button jw-primary" onClick={onRetry} autoFocus>
              Tentar de novo
            </button>
          </>
        ) : report.needsRelogin ? (
          <>
            <button type="button" className="jw-button" onClick={onQuit}>
              Depois
            </button>
            <button type="button" className="jw-button jw-primary" onClick={onLogout} autoFocus>
              Sair da sessão
            </button>
          </>
        ) : (
          <button type="button" className="jw-button jw-primary" onClick={onQuit} autoFocus>
            Fechar
          </button>
        )}
      </div>
    </div>
  );
}

function Step({ step }: { step: InstallStep }) {
  return (
    <li className={step.ok ? "jw-step" : "jw-step jw-step-failed"}>
      <svg className="jw-step-icon" viewBox="0 0 16 16" aria-hidden="true">
        {step.ok ? (
          <path d="M3 8.5l3 3 7-7" />
        ) : (
          <path d="M4 4l8 8M12 4l-8 8" />
        )}
      </svg>
      <div className="jw-step-body">
        <span className="jw-step-label">
          <span className="jw-sr">{step.ok ? "Feito: " : "Falhou: "}</span>
          {step.label}
        </span>
        {step.detail && <span className="jw-step-detail">{step.detail}</span>}
      </div>
    </li>
  );
}
