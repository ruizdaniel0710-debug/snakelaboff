import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { STLLoader } from "three/examples/jsm/loaders/STLLoader.js";
import { OBJLoader } from "three/examples/jsm/loaders/OBJLoader.js";
import { ThreeMFLoader } from "three/examples/jsm/loaders/3MFLoader.js";
import { RotateCw, Maximize2, Coins } from "lucide-react";
import { BED_MAX_CM, type ModelUnit } from "@/lib/quoter-3d";

export interface ModelMetrics {
  originalSizeCm: [number, number, number];
  originalVolumeCm3: number;
  triangles: number;
  unit: ModelUnit;
}

interface ModelViewer3DProps {
  file: File;
  colorHex: string;
  targetSizeCm: [number, number, number] | null;
  unitOverride: ModelUnit | null;
  onUnitChange: (unit: ModelUnit) => void;
  onMetricsLoaded: (metrics: ModelMetrics) => void;
}

function computeGeometryVolume(geometry: THREE.BufferGeometry): number {
  const pos = geometry.attributes["position"];
  if (!pos) return 0;
  const index = geometry.index;
  let volume = 0;
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  const cross = new THREE.Vector3();

  if (index) {
    for (let i = 0; i < index.count; i += 3) {
      a.fromBufferAttribute(pos, index.getX(i));
      b.fromBufferAttribute(pos, index.getX(i + 1));
      c.fromBufferAttribute(pos, index.getX(i + 2));
      cross.crossVectors(b, c);
      volume += a.dot(cross) / 6;
    }
  } else {
    for (let i = 0; i < pos.count; i += 3) {
      a.fromBufferAttribute(pos, i);
      b.fromBufferAttribute(pos, i + 1);
      c.fromBufferAttribute(pos, i + 2);
      cross.crossVectors(b, c);
      volume += a.dot(cross) / 6;
    }
  }
  return Math.abs(volume);
}

function computeObjectStats(obj: THREE.Object3D): {
  rawSize: [number, number, number];
  rawVolume: number;
  triangles: number;
} {
  obj.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(obj);
  const size = new THREE.Vector3();
  box.getSize(size);

  let rawVolume = 0;
  let triangles = 0;
  obj.traverse((child) => {
    if ((child as THREE.Mesh).isMesh) {
      const mesh = child as THREE.Mesh;
      const geom = mesh.geometry;
      if (geom) {
        rawVolume += computeGeometryVolume(geom);
        const pos = geom.attributes["position"];
        if (pos) {
          triangles += geom.index ? geom.index.count / 3 : pos.count / 3;
        }
      }
    }
  });

  return {
    rawSize: [size.x, size.y, size.z],
    rawVolume,
    triangles: Math.round(triangles),
  };
}

function unitToCmFactor(unit: ModelUnit): number {
  if (unit === "mm") return 0.1;
  if (unit === "m") return 100;
  return 1;
}

function detectUnit(rawSize: [number, number, number]): ModelUnit {
  const maxDim = Math.max(...rawSize);
  if (maxDim > 60) return "mm";
  if (maxDim < 0.8) return "m";
  return "cm";
}

function createCop500Coin(): THREE.Group {
  const coin = new THREE.Group();
  // 500 COP coin: 2.37 cm diameter (radius 1.185 cm), 0.22 cm thick
  const outer = new THREE.Mesh(
    new THREE.CylinderGeometry(1.185, 1.185, 0.22, 40),
    new THREE.MeshStandardMaterial({ color: "#d4af37", metalness: 0.75, roughness: 0.3 })
  );
  const inner = new THREE.Mesh(
    new THREE.CylinderGeometry(0.75, 0.75, 0.23, 32),
    new THREE.MeshStandardMaterial({ color: "#d4d4d8", metalness: 0.8, roughness: 0.25 })
  );
  outer.castShadow = true;
  inner.castShadow = true;
  coin.add(outer, inner);
  coin.position.y = 0.11;
  return coin;
}

export function ModelViewer3D({
  file,
  colorHex,
  targetSizeCm,
  unitOverride,
  onUnitChange,
  onMetricsLoaded,
}: ModelViewer3DProps) {
  const mountRef = useRef<HTMLDivElement>(null);
  const modelGroupRef = useRef<THREE.Group | null>(null);
  const materialRef = useRef<THREE.MeshStandardMaterial | null>(null);
  const coinRef = useRef<THREE.Group | null>(null);
  const rawStatsRef = useRef<{ rawSize: [number, number, number]; rawVolume: number; triangles: number } | null>(null);
  const baseUnitRef = useRef<ModelUnit>("mm");

  const [loading, setLoading] = useState(true);
  const [parseError, setParseError] = useState<string | null>(null);
  const [showCoin, setShowCoin] = useState(true);
  const [activeUnit, setActiveUnit] = useState<ModelUnit>("mm");

  // Update material color reactively
  useEffect(() => {
    if (materialRef.current) {
      materialRef.current.color.set(colorHex);
    }
  }, [colorHex]);

  // Toggle $500 COP coin visibility
  useEffect(() => {
    if (coinRef.current) {
      coinRef.current.visible = showCoin;
    }
  }, [showCoin]);

  // Apply target scale and keep model seated on Y=0
  const alignModelToBed = (group: THREE.Group, desiredSizeCm?: [number, number, number] | null) => {
    group.scale.set(1, 1, 1);
    group.position.set(0, 0, 0);
    group.updateMatrixWorld(true);

    const box = new THREE.Box3().setFromObject(group);
    const currentSize = new THREE.Vector3();
    box.getSize(currentSize);

    const factor = unitToCmFactor(baseUnitRef.current);
    if (desiredSizeCm && currentSize.x > 0 && currentSize.y > 0 && currentSize.z > 0) {
      group.scale.set(
        desiredSizeCm[0] / currentSize.x,
        desiredSizeCm[1] / currentSize.y,
        desiredSizeCm[2] / currentSize.z
      );
    } else {
      group.scale.setScalar(factor);
    }

    group.updateMatrixWorld(true);
    const scaledBox = new THREE.Box3().setFromObject(group);
    const center = new THREE.Vector3();
    scaledBox.getCenter(center);

    group.position.x -= center.x;
    group.position.z -= center.z;
    group.position.y -= scaledBox.min.y;

    // Place coin beside the model
    if (coinRef.current) {
      const scaledSize = new THREE.Vector3();
      scaledBox.getSize(scaledSize);
      coinRef.current.position.set(scaledSize.x / 2 + 2.4, 0.11, scaledSize.z / 2 + 0.8);
    }
  };

  // Re-apply scale when targetSizeCm or unitOverride changes
  useEffect(() => {
    const group = modelGroupRef.current;
    const raw = rawStatsRef.current;
    if (!group || !raw) return;

    if (unitOverride && unitOverride !== baseUnitRef.current) {
      baseUnitRef.current = unitOverride;
      setActiveUnit(unitOverride);
      const factor = unitToCmFactor(unitOverride);
      const origSize: [number, number, number] = [
        Number((raw.rawSize[0] * factor).toFixed(1)),
        Number((raw.rawSize[1] * factor).toFixed(1)),
        Number((raw.rawSize[2] * factor).toFixed(1)),
      ];
      const origVol = raw.rawVolume * Math.pow(factor, 3);
      alignModelToBed(group, null);
      onMetricsLoaded({
        originalSizeCm: origSize,
        originalVolumeCm3: origVol,
        triangles: raw.triangles,
        unit: unitOverride,
      });
      return;
    }

    alignModelToBed(group, targetSizeCm);
  }, [targetSizeCm, unitOverride]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    setLoading(true);
    setParseError(null);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#0c0c0f");

    const width = container.clientWidth || 500;
    const height = container.clientHeight || 340;
    const camera = new THREE.PerspectiveCamera(35, width / height, 0.1, 1000);
    camera.position.set(18, 16, 22);

    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.innerHTML = "";
    container.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.maxPolarAngle = Math.PI / 2 - 0.02;

    // Studio lighting
    scene.add(new THREE.HemisphereLight(0xffffff, 0x27272a, 0.9));
    const dirLight = new THREE.DirectionalLight(0xffffff, 1.1);
    dirLight.position.set(18, 28, 18);
    dirLight.castShadow = true;
    dirLight.shadow.mapSize.set(1024, 1024);
    scene.add(dirLight);
    const rimLight = new THREE.DirectionalLight(0xe62e2d, 0.35);
    rimLight.position.set(-16, 10, -14);
    scene.add(rimLight);

    // 32x32 cm build plate
    const bedGeo = new THREE.PlaneGeometry(BED_MAX_CM, BED_MAX_CM);
    const bedMat = new THREE.MeshStandardMaterial({ color: "#15151a", roughness: 0.9 });
    const bed = new THREE.Mesh(bedGeo, bedMat);
    bed.rotation.x = -Math.PI / 2;
    bed.receiveShadow = true;
    scene.add(bed);

    const grid = new THREE.GridHelper(BED_MAX_CM, BED_MAX_CM, 0x3f3f46, 0x27272a);
    grid.position.y = 0.01;
    scene.add(grid);

    const coin = createCop500Coin();
    coin.visible = showCoin;
    coinRef.current = coin;
    scene.add(coin);

    const mat = new THREE.MeshStandardMaterial({
      color: colorHex,
      roughness: 0.45,
      metalness: 0.08,
    });
    materialRef.current = mat;

    let animId = 0;
    const animate = () => {
      animId = requestAnimationFrame(animate);
      controls.update();
      renderer.render(scene, camera);
    };
    animate();

    const resizeObserver = new ResizeObserver(() => {
      if (!container) return;
      const w = container.clientWidth || 500;
      const h = container.clientHeight || 340;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    resizeObserver.observe(container);

    // Load 3D file
    const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
    let cancelled = false;

    file.arrayBuffer().then((buffer) => {
      if (cancelled) return;
      try {
        let rootObj: THREE.Object3D;

        if (ext === "stl") {
          const geom = new STLLoader().parse(buffer);
          geom.computeVertexNormals();
          const mesh = new THREE.Mesh(geom, mat);
          mesh.castShadow = true;
          mesh.receiveShadow = true;
          rootObj = mesh;
        } else if (ext === "obj") {
          const text = new TextDecoder().decode(buffer);
          rootObj = new OBJLoader().parse(text);
          rootObj.traverse((c) => {
            if ((c as THREE.Mesh).isMesh) {
              (c as THREE.Mesh).material = mat;
              c.castShadow = true;
              c.receiveShadow = true;
            }
          });
        } else if (ext === "3mf") {
          rootObj = new ThreeMFLoader().parse(buffer);
          rootObj.traverse((c) => {
            if ((c as THREE.Mesh).isMesh) {
              (c as THREE.Mesh).material = mat;
              c.castShadow = true;
              c.receiveShadow = true;
            }
          });
        } else {
          setParseError("Vista previa 3D disponible para archivos .STL, .OBJ y .3MF.");
          setLoading(false);
          return;
        }

        const wrapper = new THREE.Group();
        wrapper.add(rootObj);
        modelGroupRef.current = wrapper;
        scene.add(wrapper);

        const stats = computeObjectStats(wrapper);
        rawStatsRef.current = stats;

        const detected = unitOverride ?? detectUnit(stats.rawSize);
        baseUnitRef.current = detected;
        setActiveUnit(detected);

        const factor = unitToCmFactor(detected);
        const origSize: [number, number, number] = [
          Number((stats.rawSize[0] * factor).toFixed(1)),
          Number((stats.rawSize[1] * factor).toFixed(1)),
          Number((stats.rawSize[2] * factor).toFixed(1)),
        ];
        const origVol = stats.rawVolume * Math.pow(factor, 3);

        alignModelToBed(wrapper, null);

        // Fit camera to object
        const maxCm = Math.max(...origSize, 5);
        const dist = Math.min(80, Math.max(14, maxCm * 2.1));
        camera.position.set(dist * 0.85, dist * 0.7, dist);
        controls.target.set(0, Math.max(1, origSize[1] * 0.35), 0);
        controls.update();

        onMetricsLoaded({
          originalSizeCm: origSize,
          originalVolumeCm3: origVol,
          triangles: stats.triangles,
          unit: detected,
        });
        setLoading(false);
      } catch (err) {
        console.error("3D parse error:", err);
        setParseError("No pudimos leer este archivo 3D. Verifica que no esté corrupto.");
        setLoading(false);
      }
    });

    return () => {
      cancelled = true;
      cancelAnimationFrame(animId);
      resizeObserver.disconnect();
      controls.dispose();
      renderer.dispose();
    };
  }, [file]);

  const rotateModel = (axis: "x" | "y") => {
    const group = modelGroupRef.current;
    if (!group || !group.children[0]) return;
    if (axis === "x") group.children[0].rotation.x += Math.PI / 2;
    else group.children[0].rotation.y += Math.PI / 2;

    group.updateMatrixWorld(true);
    const stats = computeObjectStats(group.children[0]);
    rawStatsRef.current = stats;
    const factor = unitToCmFactor(baseUnitRef.current);
    const newSize: [number, number, number] = [
      Number((stats.rawSize[0] * factor).toFixed(1)),
      Number((stats.rawSize[1] * factor).toFixed(1)),
      Number((stats.rawSize[2] * factor).toFixed(1)),
    ];
    alignModelToBed(group, targetSizeCm);
    onMetricsLoaded({
      originalSizeCm: newSize,
      originalVolumeCm3: stats.rawVolume * Math.pow(factor, 3),
      triangles: stats.triangles,
      unit: baseUnitRef.current,
    });
  };

  return (
    <div className="relative overflow-hidden border border-border bg-[#0c0c0f]">
      <div ref={mountRef} className="h-[320px] w-full sm:h-[360px]" />

      {loading && (
        <div className="absolute inset-0 flex items-center justify-center bg-background/80 font-mono text-xs uppercase tracking-widest text-muted-foreground">
          Cargando modelo 3D...
        </div>
      )}

      {parseError && (
        <div className="absolute inset-0 flex items-center justify-center bg-background/90 px-6 text-center text-sm text-muted-foreground">
          {parseError}
        </div>
      )}

      {!loading && !parseError && (
        <>
          <div className="pointer-events-none absolute left-3 top-3 flex flex-wrap gap-2">
            <span className="border border-white/10 bg-black/70 px-2.5 py-1 font-mono text-[10px] uppercase tracking-wider text-white/80 backdrop-blur-sm">
              Cama {BED_MAX_CM}×{BED_MAX_CM} cm
            </span>
            {showCoin && (
              <span className="border border-amber-500/30 bg-black/70 px-2.5 py-1 font-mono text-[10px] uppercase tracking-wider text-amber-300 backdrop-blur-sm">
                Moneda $500 COP (2.37 cm)
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border bg-card/90 px-3 py-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => rotateModel("x")}
                className="inline-flex items-center gap-1.5 border border-border bg-background px-2.5 py-1 font-mono text-[10px] uppercase tracking-wider text-foreground transition-colors hover:border-primary"
              >
                <RotateCw className="size-3" /> Acostar 90° X
              </button>
              <button
                type="button"
                onClick={() => rotateModel("y")}
                className="inline-flex items-center gap-1.5 border border-border bg-background px-2.5 py-1 font-mono text-[10px] uppercase tracking-wider text-foreground transition-colors hover:border-primary"
              >
                <Maximize2 className="size-3" /> Girar 90° Y
              </button>
              <button
                type="button"
                onClick={() => setShowCoin((v) => !v)}
                className={`inline-flex items-center gap-1.5 border px-2.5 py-1 font-mono text-[10px] uppercase tracking-wider transition-colors ${
                  showCoin ? "border-amber-500/50 bg-amber-500/10 text-amber-300" : "border-border bg-background text-muted-foreground"
                }`}
              >
                <Coins className="size-3" /> Moneda $500
              </button>
            </div>

            <div className="flex items-center gap-1">
              <span className="mr-1 font-mono text-[10px] uppercase text-muted-foreground">Unidad:</span>
              {(["mm", "cm", "m"] as ModelUnit[]).map((u) => (
                <button
                  key={u}
                  type="button"
                  onClick={() => onUnitChange(u)}
                  className={`border px-2 py-0.5 font-mono text-[10px] uppercase transition-colors ${
                    activeUnit === u
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border bg-background text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {u}
                </button>
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
