import { useMemo, useRef, useState, type ChangeEvent, type DragEvent } from "react";
import { ExternalLink, FileUp, Lock, LockOpen, RotateCcw, ShoppingBag, Trash2, UploadCloud } from "lucide-react";
import { Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Button } from "@/components/ui/button";
import { createCustomRequest, uploadRequestFile } from "@/lib/requests.functions";
import { ModelViewer3D, type ModelMetrics } from "@/components/model-viewer-3d";
import { useCart } from "@/components/cart-context";
import { formatPrice } from "@/lib/products";
import {
  BED_MAX_CM,
  FILAMENT_COLORS,
  PARTS_MAX_CM,
  PRINT_MATERIALS,
  PRINT_PROFILES,
  calculateQuote3D,
  type ModelUnit,
  type PrintMaterialId,
  type PrintProfileId,
} from "@/lib/quoter-3d";

const ACCEPTED = ".stl,.obj,.3mf,.step,.stp,.zip,image/*";
const MAX_FILES = 3;
const MAX_SIZE = 25 * 1024 * 1024;
const PREVIEWABLE_3D_EXTS = ["stl", "obj", "3mf"];

const formatSize = (bytes: number) =>
  bytes > 1024 * 1024 ? `${(bytes / (1024 * 1024)).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;

const is3DPreviewable = (file: File) =>
  PREVIEWABLE_3D_EXTS.includes(file.name.split(".").pop()?.toLowerCase() ?? "");

export function CustomOrder() {
  const create = useServerFn(createCustomRequest);
  const upload = useServerFn(uploadRequestFile);
  const { addItem } = useCart();

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [sending, setSending] = useState(false);
  const [addingToCart, setAddingToCart] = useState(false);
  const [code, setCode] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [notes, setNotes] = useState("");
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);

  // 3D Viewer + Quoter state
  const [metrics, setMetrics] = useState<ModelMetrics | null>(null);
  const [unitOverride, setUnitOverride] = useState<ModelUnit | null>(null);
  const [sizeCm, setSizeCm] = useState<[number, number, number]>([10, 10, 10]);
  const [lockRatio, setLockRatio] = useState(true);
  const [allowParts, setAllowParts] = useState(false);
  const [profile, setProfile] = useState<PrintProfileId>("standard");
  const [material, setMaterial] = useState<PrintMaterialId>("PLA");
  const [selectedColors, setSelectedColors] = useState<string[]>([FILAMENT_COLORS[0]?.hex ?? "#1a1a1a"]);
  const [multicolor, setMulticolor] = useState(false);
  const [quantity, setQuantity] = useState(1);

  const previewFile = useMemo(() => files.find(is3DPreviewable) ?? null, [files]);

  const handleMetricsLoaded = (m: ModelMetrics) => {
    setMetrics(m);
    setSizeCm(m.originalSizeCm);
  };

  const handleAxisChange = (axisIndex: 0 | 1 | 2, rawValue: number) => {
    const maxAllowed = allowParts ? PARTS_MAX_CM : BED_MAX_CM;
    const clamped = Math.max(0.5, Math.min(maxAllowed, Number(rawValue.toFixed(1)) || 0.5));
    setSizeCm((prev) => {
      if (!lockRatio || prev[axisIndex] <= 0) {
        const next: [number, number, number] = [...prev];
        next[axisIndex] = clamped;
        return next;
      }
      const ratio = clamped / prev[axisIndex];
      return [
        Number(Math.min(maxAllowed, Math.max(0.5, prev[0] * ratio)).toFixed(1)),
        Number(Math.min(maxAllowed, Math.max(0.5, prev[1] * ratio)).toFixed(1)),
        Number(Math.min(maxAllowed, Math.max(0.5, prev[2] * ratio)).toFixed(1)),
      ];
    });
  };

  const resetOriginalSize = () => {
    if (metrics) setSizeCm(metrics.originalSizeCm);
  };

  const toggleColor = (hex: string) => {
    if (!multicolor) {
      setSelectedColors([hex]);
      return;
    }
    setSelectedColors((prev) => {
      if (prev.includes(hex)) {
        return prev.length > 1 ? prev.filter((c) => c !== hex) : prev;
      }
      if (prev.length >= 4) {
        return [...prev.slice(1), hex];
      }
      return [...prev, hex];
    });
  };

  const quote = useMemo(() => {
    if (!metrics) return null;
    const origVol = Math.max(1, metrics.originalVolumeCm3);
    const [ox, oy, oz] = metrics.originalSizeCm;
    const scaleFactor =
      ox > 0 && oy > 0 && oz > 0
        ? (sizeCm[0] / ox) * (sizeCm[1] / oy) * (sizeCm[2] / oz)
        : 1;
    return calculateQuote3D({
      volumeCm3: origVol * scaleFactor,
      sizeCm,
      profile,
      material,
      colorsCount: selectedColors.length,
      quantity,
      allowParts,
    });
  }, [metrics, sizeCm, profile, material, selectedColors.length, quantity, allowParts]);

  const mergeFiles = (incoming: FileList | null) => {
    if (!incoming) return;
    const list = Array.from(incoming);
    const tooBig = list.find((file) => file.size > MAX_SIZE);
    if (tooBig) {
      setError(`"${tooBig.name}" supera los 25 MB. Comprímelo en .zip e inténtalo de nuevo.`);
      return;
    }
    setError(null);
    setUnitOverride(null);
    setMetrics(null);
    setFiles((current) => {
      const next = [...current];
      for (const file of list) {
        if (next.length >= MAX_FILES) break;
        if (!next.some((item) => item.name === file.name && item.size === file.size)) next.push(file);
      }
      return next;
    });
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragging(false);
    mergeFiles(event.dataTransfer.files);
  };

  const handleInput = (event: ChangeEvent<HTMLInputElement>) => {
    mergeFiles(event.target.files);
    event.target.value = "";
  };

  const uploadAllFiles = async () => {
    const uploaded = [];
    for (const file of files) {
      const formData = new FormData();
      formData.append("file", file);
      const res = await upload({ data: formData as any });
      uploaded.push({ name: file.name, path: res.path, size: file.size });
    }
    return uploaded;
  };

  const handleAddQuotedToCart = async () => {
    if (!previewFile || !quote) return;
    setAddingToCart(true);
    setError(null);
    try {
      const uploaded = await uploadAllFiles();
      const sizeLabel = `${sizeCm[0]}×${sizeCm[1]}×${sizeCm[2]} cm (${PRINT_PROFILES[profile].label}, ${material}${quote.partsCount > 1 && allowParts ? `, ${quote.partsCount} partes` : ""})`;
      addItem(
        {
          id: `custom-3d-${Date.now()}`,
          slug: `custom-3d-${previewFile.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
          name: `Impresión 3D: ${previewFile.name}`,
          shortDescription: `Cotización 3D instantánea · ${quote.grams} g aprox.`,
          description: `Cotización 3D instantánea · ${quote.grams} g aprox.`,
          price: Math.round(quote.totalPrice / Math.max(1, quantity)),
          category: "Personalizados",
          material,
          dimensions: `${sizeCm[0]}×${sizeCm[1]}×${sizeCm[2]} cm`,
          image: "/uploads/images/custom.jpg",
          images: ["/uploads/images/custom.jpg"],
          colors: selectedColors,
          sizes: [sizeLabel],
          productionDays: 4,
        },
        quantity,
        {
          color: selectedColors.join(", "),
          size: sizeLabel,
          files: uploaded,
        }
      );
    } catch (e) {
      console.error(e);
      setError("No pudimos subir el archivo para agregarlo al carrito. Inténtalo de nuevo.");
    } finally {
      setAddingToCart(false);
    }
  };

  const submit = async () => {
    if (files.length === 0) return setError("Sube al menos una foto o un archivo 3D para pedir la cotización.");
    if (!name.trim() || !/^\S+@\S+\.\S+$/.test(email.trim())) return setError("Escribe tu nombre y un correo válido.");
    if (!termsAccepted) return setError("Debes aceptar los términos y la política de privacidad para continuar.");
    setSending(true);
    setError(null);
    try {
      const uploaded = await uploadAllFiles();
      const specSummary = quote
        ? `\n[Cotizador 3D] ${sizeCm[0]}x${sizeCm[1]}x${sizeCm[2]} cm | ${material} | ${PRINT_PROFILES[profile].label} | Colores: ${selectedColors.join(", ")} | Cant: ${quantity} | Est: ${formatPrice(quote.totalPrice)}`
        : "";
      const res = await create({
        data: {
          name: name.trim(),
          email: email.trim(),
          notes: `${notes.trim()}${specSummary}`.slice(0, 600),
          files: uploaded,
        },
      });
      setCode(res.code);
      setFiles([]);
      setMetrics(null);
      setNotes("");
    } catch (e) {
      console.error(e);
      setError("No pudimos enviar tu solicitud. Inténtalo de nuevo.");
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="grid gap-8 border border-border bg-card p-6 lg:grid-cols-[1.15fr_1fr] lg:p-10">
      <div>
        <p className="eyebrow mb-4">Serie 000 — A tu medida</p>
        <h3 className="font-display text-4xl font-bold uppercase leading-none md:text-5xl">
          Tu idea,<br /><span className="text-primary">impresa.</span>
        </h3>
        <p className="mt-5 max-w-md text-sm leading-6 text-muted-foreground">
          Sube tu archivo 3D (STL, OBJ, 3MF), visualízalo en escala real junto a una moneda de $500 COP y obtén tu cotización instantánea al momento.
        </p>
        <ul className="mt-6 space-y-2 font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
          <li>01 / Visor 3D en tiempo real hasta 32 × 32 × 32 cm</li>
          <li>02 / Hasta 4 colores y 3 perfiles de calidad</li>
          <li>03 / Descuentos: 10% (10+ uds) · 20% (50+ uds)</li>
        </ul>

        {previewFile && (
          <div className="mt-6 space-y-4">
            <ModelViewer3D
              file={previewFile}
              colorHex={selectedColors[selectedColors.length - 1] ?? "#1a1a1a"}
              targetSizeCm={sizeCm}
              unitOverride={unitOverride}
              onUnitChange={(u) => setUnitOverride(u)}
              onMetricsLoaded={handleMetricsLoaded}
            />

            {metrics && quote && (
              <div className="space-y-4 border border-border bg-background/60 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono text-[11px] uppercase tracking-wider text-foreground">
                    Dimensiones (cm) · {metrics.triangles.toLocaleString("es-CO")} triángulos
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setLockRatio((v) => !v)}
                      className="inline-flex items-center gap-1 border border-border px-2 py-1 font-mono text-[10px] uppercase text-muted-foreground hover:text-foreground"
                    >
                      {lockRatio ? <Lock className="size-3 text-primary" /> : <LockOpen className="size-3" />}
                      {lockRatio ? "Proporción fija" : "Libre"}
                    </button>
                    <button
                      type="button"
                      onClick={resetOriginalSize}
                      className="inline-flex items-center gap-1 border border-border px-2 py-1 font-mono text-[10px] uppercase text-muted-foreground hover:text-foreground"
                    >
                      <RotateCcw className="size-3" /> Original
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  {(["X", "Y", "Z"] as const).map((axis, idx) => (
                    <label key={axis} className="block">
                      <span className="font-mono text-[10px] uppercase text-muted-foreground">Eje {axis} (cm)</span>
                      <input
                        type="number"
                        step="0.5"
                        min="0.5"
                        max={allowParts ? PARTS_MAX_CM : BED_MAX_CM}
                        value={sizeCm[idx as 0 | 1 | 2]}
                        onChange={(e) => handleAxisChange(idx as 0 | 1 | 2, Number(e.target.value))}
                        className="mt-1 w-full border border-border bg-background px-2.5 py-1.5 text-sm outline-none focus:border-primary"
                      />
                    </label>
                  ))}
                </div>

                <label className="flex items-center justify-between border border-border bg-card/60 px-3 py-2 text-xs">
                  <span>
                    <strong>¿Más grande? Por partes</strong>{" "}
                    <span className="text-muted-foreground">(hasta {PARTS_MAX_CM} cm, ensamblado en taller)</span>
                  </span>
                  <input
                    type="checkbox"
                    checked={allowParts}
                    onChange={(e) => setAllowParts(e.target.checked)}
                    className="ml-2 accent-primary"
                  />
                </label>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <span className="font-mono text-[10px] uppercase text-muted-foreground">Material</span>
                    <div className="mt-1.5 flex gap-1.5">
                      {(Object.keys(PRINT_MATERIALS) as PrintMaterialId[]).map((matId) => (
                        <button
                          key={matId}
                          type="button"
                          onClick={() => setMaterial(matId)}
                          className={`flex-1 border px-2 py-1.5 font-mono text-xs transition-colors ${
                            material === matId
                              ? "border-primary bg-primary text-primary-foreground"
                              : "border-border bg-background text-muted-foreground hover:text-foreground"
                          }`}
                        >
                          {matId}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <span className="font-mono text-[10px] uppercase text-muted-foreground">Cantidad</span>
                    <input
                      type="number"
                      min={1}
                      max={200}
                      value={quantity}
                      onChange={(e) => setQuantity(Math.max(1, Number(e.target.value) || 1))}
                      className="mt-1.5 w-full border border-border bg-background px-3 py-1.5 text-sm outline-none focus:border-primary"
                    />
                  </div>
                </div>

                <div>
                  <span className="font-mono text-[10px] uppercase text-muted-foreground">Perfil de calidad</span>
                  <div className="mt-1.5 grid gap-1.5 sm:grid-cols-3">
                    {(Object.keys(PRINT_PROFILES) as PrintProfileId[]).map((profId) => (
                      <button
                        key={profId}
                        type="button"
                        onClick={() => setProfile(profId)}
                        className={`border p-2 text-left transition-colors ${
                          profile === profId
                            ? "border-primary bg-primary/10"
                            : "border-border bg-background hover:border-border/80"
                        }`}
                      >
                        <p className="text-xs font-semibold">{PRINT_PROFILES[profId].label}</p>
                        <p className="text-[10px] text-muted-foreground">{PRINT_PROFILES[profId].detail}</p>
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono text-[10px] uppercase text-muted-foreground">
                      {multicolor ? `Colores (${selectedColors.length}/4 máximo)` : "Color"}
                    </span>
                    <div className="flex items-center gap-3">
                      {multicolor && selectedColors.length > 1 && (
                        <span className="font-mono text-[10px] text-primary">
                          Multicolor +{formatPrice(quote.multicolorFee)}
                        </span>
                      )}
                      <label className="flex cursor-pointer items-center gap-1.5 font-mono text-[10px] uppercase text-muted-foreground hover:text-foreground">
                        <input
                          type="checkbox"
                          checked={multicolor}
                          onChange={(e) => {
                            const on = e.target.checked;
                            setMulticolor(on);
                            if (!on) {
                              setSelectedColors((prev) => [prev[prev.length - 1] ?? "#1a1a1a"]);
                            }
                          }}
                          className="accent-primary"
                        />
                        Multicolor
                      </label>
                    </div>
                  </div>
                  <div className="mt-1.5 flex flex-wrap gap-2">
                    {FILAMENT_COLORS.map((c) => {
                      const active = selectedColors.includes(c.hex);
                      return (
                        <button
                          key={c.hex}
                          type="button"
                          title={c.name}
                          onClick={() => toggleColor(c.hex)}
                          className={`size-6 rounded-full border-2 transition-transform ${
                            active ? "scale-110 border-primary ring-2 ring-primary/40" : "border-white/20"
                          }`}
                          style={{ backgroundColor: c.hex }}
                        />
                      );
                    })}
                  </div>
                </div>

                <div className="border-t border-border pt-3">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <div className="font-mono text-[11px] text-muted-foreground">
                      ~{quote.grams} g · ~{quote.hours} h
                      {quote.discountPercent > 0 && (
                        <span className="ml-2 text-emerald-400">-{quote.discountPercent}% volumen</span>
                      )}
                    </div>
                    <div className="text-right">
                      <span className="font-mono text-[10px] uppercase text-muted-foreground block">
                        Estimado total
                      </span>
                      <span className="font-display text-2xl font-bold text-primary">
                        {formatPrice(quote.totalPrice)}
                      </span>
                    </div>
                  </div>

                  <Button
                    type="button"
                    className="mt-3 w-full"
                    onClick={handleAddQuotedToCart}
                    disabled={addingToCart || (quote.exceedsBed && !allowParts) || quote.exceedsMaxParts}
                  >
                    <ShoppingBag className="size-4" />
                    {addingToCart ? "Subiendo archivo..." : "Agregar pieza cotizada al carrito"}
                  </Button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      <div>
        <div className="mb-4 border border-primary/30 bg-primary/5 p-3.5 text-xs leading-5 text-muted-foreground">
          <p className="font-semibold text-foreground">¿No tienes un archivo 3D todavía?</p>
          <p className="mt-1">
            Explora miles de diseños gratuitos listos para imprimir en{" "}
            <a
              href="https://makerworld.com/es"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-semibold text-primary underline underline-offset-2 hover:opacity-80"
            >
              MakerWorld <ExternalLink className="size-3" />
            </a>{" "}
            o{" "}
            <a
              href="https://www.printables.com/"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-semibold text-primary underline underline-offset-2 hover:opacity-80"
            >
              Printables <ExternalLink className="size-3" />
            </a>
            , descarga el archivo <span className="font-mono text-foreground">.STL</span> o{" "}
            <span className="font-mono text-foreground">.3MF</span> y súbelo aquí abajo para verlo en 3D y cotizarlo al instante.
          </p>
        </div>

        <div
          onDragOver={(event) => { event.preventDefault(); setDragging(true); }}
          onDragLeave={() => setDragging(false)}
          onDrop={handleDrop}
          className={`flex flex-col items-center justify-center border border-dashed px-5 py-10 text-center transition-colors ${dragging ? "border-primary bg-primary/5" : "border-border bg-background/60"}`}
        >
          <UploadCloud className="size-7 text-primary" strokeWidth={1.4} />
          <p className="mt-4 text-sm text-foreground">Arrastra tus fotos o archivos STL aquí</p>
          <p className="mt-1 font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground">STL · OBJ · 3MF · STEP · JPG · PNG</p>
          <Button type="button" variant="outline" className="mt-5" onClick={() => inputRef.current?.click()}>
            <FileUp /> Seleccionar archivos
          </Button>
          <input ref={inputRef} type="file" multiple accept={ACCEPTED} onChange={handleInput} className="sr-only" aria-label="Subir fotos o archivos 3D" />
        </div>

        {files.length > 0 && (
          <ul className="mt-4 divide-y divide-border border border-border">
            {files.map((file) => (
              <li key={`${file.name}-${file.size}`} className="flex items-center justify-between gap-3 px-3 py-2.5">
                <span className="min-w-0 flex-1 truncate text-sm">{file.name}</span>
                <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground">{formatSize(file.size)}</span>
                <button
                  type="button"
                  onClick={() => {
                    setFiles((current) => current.filter((item) => item !== file));
                    if (file === previewFile) setMetrics(null);
                  }}
                  aria-label={`Quitar ${file.name}`}
                  className="text-muted-foreground transition-colors hover:text-primary"
                >
                  <Trash2 className="size-4" />
                </button>
              </li>
            ))}
          </ul>
        )}

        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={100} placeholder="Tu nombre" className="border border-border bg-background/60 px-3 py-2.5 text-sm outline-none placeholder:text-muted-foreground focus:border-primary" />
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} maxLength={255} placeholder="Tu correo" className="border border-border bg-background/60 px-3 py-2.5 text-sm outline-none placeholder:text-muted-foreground focus:border-primary" />
        </div>

        <textarea
          value={notes}
          maxLength={600}
          onChange={(event) => setNotes(event.target.value)}
          rows={4}
          placeholder="Cuéntanos tamaño, color, material o cantidad que necesitas."
          className="mt-4 w-full resize-none border border-border bg-background/60 px-3 py-2.5 text-sm outline-none transition-colors placeholder:text-muted-foreground focus:border-primary"
        />

        <div className="mt-4 flex items-start gap-2 text-sm text-muted-foreground">
          <input
            type="checkbox"
            id="terms-custom"
            checked={termsAccepted}
            onChange={(e) => setTermsAccepted(e.target.checked)}
            className="mt-1 shrink-0 bg-transparent border-white/20 checked:bg-primary"
          />
          <label htmlFor="terms-custom" className="leading-5">
            Acepto que SNAKELAB almacene mis datos para procesar la cotización según la{" "}
            <Link to="/terminos" target="_blank" className="text-primary hover:underline">Ley de Habeas Data y Términos de Servicio</Link>.
          </label>
        </div>

        {error && <p className="mt-3 text-sm text-primary">{error}</p>}

        {code && (
          <div className="mt-4 border border-primary/60 bg-primary/5 p-4 text-sm">
            <p>¡Solicitud enviada! Tu código de seguimiento es <strong className="font-mono text-primary">{code}</strong>.</p>
            <p className="mt-1 text-muted-foreground">Guárdalo: con él y tu correo puedes ver el estado en <Link to="/seguimiento" search={{ code }} className="text-primary underline">Seguimiento</Link>.</p>
          </div>
        )}

        <Button className="mt-4 w-full" onClick={submit} disabled={sending}>{sending ? "Enviando…" : "Pedir cotización / revisión"}</Button>
        <p className="mt-3 font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
          {quote ? "Puedes agregarlo directo al carrito o pedir revisión del taller" : "Precio a confirmar tras revisar los archivos"}
        </p>
      </div>
    </div>
  );
}
