import { useEffect, useRef, useState } from "react";
import type { FormEvent, PointerEvent } from "react";
import type { CompanyInput, CompanyProfile, MediaKind } from "../../shared/types";
import { maskCnpj, maskPhone } from "../../shared/validation";
import { showActionToast } from "../actionToast";

const emptyCompany: CompanyInput = {
  nome_fantasia: "",
  razao_social: "",
  cnpj: "",
  telefone: "",
  logo_path: null,
  assinatura_empresa_path: null,
};

export default function CompanyPage() {
  const [company, setCompany] = useState<CompanyInput>(emptyCompany);
  const [logoPreview, setLogoPreview] = useState<string | null>(null);
  const [signaturePreview, setSignaturePreview] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const hasSignatureDrawing = useRef(false);

  useEffect(() => {
    void window.dpay.getCompany().then(async (profile: CompanyProfile) => {
      setCompany({
        nome_fantasia: profile.nome_fantasia,
        razao_social: profile.razao_social,
        cnpj: profile.cnpj,
        telefone: profile.telefone,
        logo_path: profile.logo_path,
        assinatura_empresa_path: profile.assinatura_empresa_path,
      });
      setLogoPreview(await window.dpay.readMedia(profile.logo_path));
      setSignaturePreview(await window.dpay.readMedia(profile.assinatura_empresa_path));
    }).catch((cause: unknown) => setError(errorMessage(cause)))
      .finally(() => setLoading(false));
  }, []);

  function update<K extends keyof CompanyInput>(key: K, value: CompanyInput[K]) {
    setCompany((current) => ({ ...current, [key]: value }));
  }

  async function chooseImage(kind: MediaKind) {
    setError("");
    try {
      const filePath = await window.dpay.importMedia(kind);
      if (!filePath) return;
      const preview = await window.dpay.readMedia(filePath);
      if (kind === "logo") {
        update("logo_path", filePath);
        setLogoPreview(preview);
      } else {
        update("assinatura_empresa_path", filePath);
        setSignaturePreview(preview);
      }
    } catch (cause) {
      setError(errorMessage(cause));
    }
  }

  function pointOnCanvas(event: PointerEvent<HTMLCanvasElement>) {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    return {
      x: (event.clientX - rect.left) * scaleX,
      y: (event.clientY - rect.top) * scaleY,
    };
  }

  function beginDrawing(event: PointerEvent<HTMLCanvasElement>) {
    const canvas = canvasRef.current;
    const point = pointOnCanvas(event);
    if (!canvas || !point) return;
    canvas.setPointerCapture(event.pointerId);
    const context = canvas.getContext("2d");
    if (!context) return;
    context.strokeStyle = "#13221B";
    context.lineWidth = 3;
    context.lineCap = "round";
    context.lineJoin = "round";
    context.beginPath();
    context.moveTo(point.x, point.y);
    drawing.current = true;
    hasSignatureDrawing.current = true;
  }

  function draw(event: PointerEvent<HTMLCanvasElement>) {
    if (!drawing.current) return;
    const point = pointOnCanvas(event);
    const context = canvasRef.current?.getContext("2d");
    if (!point || !context) return;
    context.lineTo(point.x, point.y);
    context.stroke();
  }

  function clearDrawing() {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;
    context.clearRect(0, 0, canvas.width, canvas.height);
    hasSignatureDrawing.current = false;
  }

  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      let updatedCompany = company;
      if (hasSignatureDrawing.current && canvasRef.current) {
        const dataUrl = canvasRef.current.toDataURL("image/png");
        const path = await window.dpay.saveSignature(dataUrl);
        updatedCompany = { ...company, assinatura_empresa_path: path };
        setCompany(updatedCompany);
        setSignaturePreview(dataUrl);
      }
      await window.dpay.saveCompany(updatedCompany);
      showActionToast("Perfil da empresa salvo.");
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <p className="muted">Carregando perfil da empresa…</p>;

  return (
    <section className="company-page">
      <div className="page-heading company-heading">
        <div>
          <div className="eyebrow">CONFIGURAÇÕES</div>
          <h1>Perfil da empresa</h1>
          <p>Identificação e assinatura usadas nos recibos emitidos.</p>
        </div>
      </div>
      <form className="form-panel company-profile-form" onSubmit={(event) => void saveProfile(event)}>
        <div className="form-section">
          <h2>Identificação</h2>
          <div className="form-grid">
            <label className="field span-two">
              <span>Nome da empresa <b aria-hidden="true">*</b></span>
              <input
                autoComplete="organization"
                required
                maxLength={120}
                value={company.nome_fantasia}
                onChange={(event) => update("nome_fantasia", event.target.value)}
              />
            </label>
            <label className="field span-two">
              <span>Razão social</span>
              <input
                autoComplete="organization"
                maxLength={160}
                value={company.razao_social}
                onChange={(event) => update("razao_social", event.target.value)}
              />
            </label>
            <label className="field">
              <span>CNPJ</span>
              <input
                className="tabular"
                inputMode="numeric"
                autoComplete="off"
                placeholder="00.000.000/0000-00"
                maxLength={18}
                value={company.cnpj}
                onChange={(event) => update("cnpj", maskCnpj(event.target.value))}
              />
            </label>
            <label className="field">
              <span>Telefone</span>
              <input
                className="tabular"
                inputMode="tel"
                autoComplete="tel"
                maxLength={16}
                placeholder="(00) 00000-0000"
                value={company.telefone}
                onChange={(event) => update("telefone", maskPhone(event.target.value))}
              />
            </label>
          </div>
        </div>

        <div className="form-section">
          <h2>Identidade visual</h2>
          <div className="media-grid">
            <div className="media-field">
              <div>
                <h3>Logo</h3>
                <p>PNG, JPG ou WebP · até 5 MB. Sem logo cadastrado, a marca dPay aparece nos recibos.</p>
              </div>
              {logoPreview && <img className="media-preview logo-preview" src={logoPreview} alt="Prévia do logo" />}
              <button type="button" className="button secondary" onClick={() => void chooseImage("logo")}>
                {logoPreview ? "Trocar imagem" : "Escolher imagem"}
              </button>
            </div>
            <div className="media-field">
              <div>
                <h3>Assinatura da empresa</h3>
                <p>Envie uma imagem ou desenhe abaixo.</p>
              </div>
              {signaturePreview && (
                <img className="media-preview signature-preview" src={signaturePreview} alt="Prévia da assinatura" />
              )}
              <button type="button" className="button secondary" onClick={() => void chooseImage("company-signature")}>
                Enviar imagem
              </button>
            </div>
          </div>
          <div className="signature-drawing">
            <div className="signature-heading">
              <label htmlFor="signature-canvas">Desenhar assinatura</label>
              <button type="button" className="text-button" onClick={clearDrawing}>Limpar</button>
            </div>
            <canvas
              ref={canvasRef}
              id="signature-canvas"
              width={720}
              height={160}
              onPointerDown={beginDrawing}
              onPointerMove={draw}
              onPointerUp={() => { drawing.current = false; }}
              onPointerCancel={() => { drawing.current = false; }}
              aria-label="Área para desenhar a assinatura da empresa"
            />
          </div>
        </div>
        {error && <p className="form-message error-message" role="alert">{error}</p>}
        <div className="form-actions">
          <button className="button primary" type="submit" disabled={saving}>
            {saving ? "Salvando…" : "Salvar perfil"}
          </button>
        </div>
      </form>
      <BackupActions onError={setError} />
    </section>
  );
}

function BackupActions({
  onError,
}: {
  onError: (message: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [lastBackup, setLastBackup] = useState<string | null>(null);

  useEffect(() => {
    void window.dpay.getLastBackup()
      .then(setLastBackup)
      .catch((cause: unknown) => onError(errorMessage(cause)));
  }, [onError]);

  const backupAgeDays = lastBackup
    ? Math.floor((Date.now() - new Date(lastBackup).getTime()) / 86_400_000)
    : null;
  const backupNeedsAttention = backupAgeDays === null || backupAgeDays > 30;

  async function run(action: "export" | "restore") {
    setBusy(true);
    onError("");
    try {
      if (action === "export") {
        const destination = await window.dpay.exportBackup();
        if (destination) {
          setLastBackup(await window.dpay.getLastBackup());
          showActionToast("Backup exportado com sucesso.");
        }
      } else if (window.confirm("Restaurar este backup substituirá os dados atuais. Antes da substituição, será criado um backup de segurança. Deseja continuar?")) {
        const restored = await window.dpay.restoreBackup();
        if (restored) {
          showActionToast("Backup restaurado. Atualizando os dados do aplicativo…");
          window.setTimeout(() => window.location.reload(), 1400);
        }
      }
    } catch (cause) {
      onError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="backup-section" aria-labelledby="backup-title">
      <h2 id="backup-title">Backup e restauração</h2>
      <p>O arquivo inclui o banco, as imagens, assinaturas e PDFs salvos.</p>
      <p className={`backup-last-status ${backupNeedsAttention ? "attention" : ""}`}>
        {lastBackup
          ? `Último backup exportado em ${new Date(lastBackup).toLocaleString("pt-BR")}${backupAgeDays !== null && backupAgeDays > 30 ? " · mais de 30 dias" : ""}`
          : "Nenhum backup exportado neste perfil ainda."}
      </p>
      <div className="button-row">
        <button className="button secondary" type="button" disabled={busy} onClick={() => void run("export")}>
          Exportar backup
        </button>
        <button className="button secondary" type="button" disabled={busy} onClick={() => void run("restore")}>
          Restaurar backup
        </button>
      </div>
    </section>
  );
}

function errorMessage(cause: unknown): string {
  return cause instanceof Error ? cause.message : "Não foi possível concluir a operação.";
}
