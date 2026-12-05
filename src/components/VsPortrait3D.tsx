import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { getCharacter, type CharacterId } from '../data/characters';
import { BOSSES } from '../data/grimoire';
import { buildCustomGlbBossRig, loadPrivateBossGltf, type CustomBossRig3D } from '../three/bossLoader';
import { loadCharacterTemplate } from '../three/danceAvatar';
import { RetroShader } from '../three/vfx';

type VsPortrait3DProps =
  | {
      kind: 'mage';
      characterId: CharacterId;
      reduceMotion?: boolean;
      className?: string;
    }
  | {
      kind: 'boss';
      bossIndex: number;
      reduceMotion?: boolean;
      className?: string;
    };

/**
 * 8-bit 像素化 3D VS 進場角色舞台：
 * - 法師端：播放所選法師（頭轉 / 青海搖 / 科目三）的動態招式舞步
 * - 首領端：播放 3D 首領雙手高舉並怒撕獎狀的完整進場動畫
 */
export function VsPortrait3D(props: VsPortrait3DProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);

  const kind = props.kind;
  const characterId = props.kind === 'mage' ? props.characterId : 'headspin';
  const bossIndex = props.kind === 'boss' ? props.bossIndex : 0;
  const reduceMotion = Boolean(props.reduceMotion);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    setReady(false);

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'low-power', alpha: true });
    } catch {
      return;
    }
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.setClearColor(0x000000, 0);
    renderer.domElement.className = 'vs-3d-canvas';
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x000000);

    const isBoss = kind === 'boss';
    const accentColor = isBoss
      ? BOSSES[bossIndex]?.accent || '#ff6a3a'
      : getCharacter(characterId).color;

    const camera = new THREE.PerspectiveCamera(isBoss ? 30 : 28, 1, 0.1, 50);
    if (isBoss) {
      camera.position.set(-0.3, 2.55, 7.6);
      camera.lookAt(0, 2.25, 0);
    } else {
      camera.position.set(0.25, 1.18, 4.9);
      camera.lookAt(0, 0.94, 0);
    }

    scene.add(new THREE.HemisphereLight(isBoss ? 0xffd8d0 : 0xd0e2ff, 0x201520, 1.55));
    const key = new THREE.DirectionalLight(0xfff1d8, 2.4);
    key.position.set(isBoss ? -2.5 : 2.5, 4.5, 3.5);
    scene.add(key);
    const rim = new THREE.DirectionalLight(new THREE.Color(accentColor), 2.1);
    rim.position.set(isBoss ? 3.2 : -3.2, 2.8, -2.5);
    scene.add(rim);

    const ringRadius = isBoss ? 1.55 : 1.05;
    const floor = new THREE.Mesh(
      new THREE.CircleGeometry(ringRadius, 36),
      new THREE.MeshBasicMaterial({ color: isBoss ? 0x2b121a : 0x162238 })
    );
    floor.rotation.x = -Math.PI / 2;
    scene.add(floor);

    const ring = new THREE.Mesh(
      new THREE.RingGeometry(ringRadius - 0.08, ringRadius, 40),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(accentColor) })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.01;
    scene.add(ring);

    const composer = new EffectComposer(renderer);
    composer.addPass(new RenderPass(scene, camera));
    composer.addPass(new OutputPass());
    const retro = new ShaderPass(RetroShader);
    composer.addPass(retro);

    let disposed = false;
    let mageRoot: THREE.Group | null = null;
    let mageMixer: THREE.AnimationMixer | null = null;
    let bossRig: CustomBossRig3D | null = null;

    if (!isBoss) {
      loadCharacterTemplate(characterId)
        .then((gltf) => {
          if (disposed) return;
          const model = cloneSkinned(gltf.scene);
          model.traverse((o) => {
            if ((o as THREE.Mesh).isMesh) o.frustumCulled = false;
          });
          model.updateMatrixWorld(true);
          const box = new THREE.Box3().setFromObject(model);
          const h = box.max.y - box.min.y;
          model.scale.setScalar(1.92 / (h > 0.2 ? h : 1.74));
          const root = new THREE.Group();
          root.rotation.y = 0.28;
          root.add(model);
          const mixer = new THREE.AnimationMixer(model);
          const ch = getCharacter(characterId);
          const clip = gltf.animations.find((a) => a.name === ch.clip) ?? gltf.animations[0];
          if (clip) {
            const act = mixer.clipAction(clip);
            act.timeScale = 1.25;
            act.play();
          }
          mageRoot = root;
          mageMixer = mixer;
          scene.add(root);
          setReady(true);
        })
        .catch(() => {});
    } else {
      loadPrivateBossGltf()
        .then((gltf) => buildCustomGlbBossRig(bossIndex, gltf))
        .then((rig) => {
          if (disposed) return;
          rig.shieldMesh.visible = false;
          rig.telegraphRing.visible = false;
          rig.root.rotation.y = rig.facingOffsetY - 0.22;
          rig.setAwardClipTime(0);
          bossRig = rig;
          scene.add(rig.root);
          setReady(true);
        })
        .catch(() => {});
    }

    const syncSize = () => {
      const w = Math.max(80, host.clientWidth);
      const h = Math.max(80, host.clientHeight);
      const pixelScale = 3;
      const rw = Math.max(32, Math.floor(w / pixelScale));
      const rh = Math.max(32, Math.floor(h / pixelScale));
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(rw, rh, false);
      composer.setSize(rw, rh);
      retro.uniforms.resolution.value.set(rw, rh);
    };
    syncSize();
    const ro = new ResizeObserver(syncSize);
    ro.observe(host);

    let raf = 0;
    const startMs = performance.now();
    let prevMs = startMs;

    const tick = (now: number) => {
      if (disposed) return;
      raf = requestAnimationFrame(tick);
      const dt = Math.min(0.05, (now - prevMs) / 1000);
      prevMs = now;
      const elapsed = (now - startMs) / 1000;

      if (mageMixer && mageRoot) {
        mageMixer.update(dt);
        if (!reduceMotion) {
          mageRoot.rotation.y = 0.26 + Math.sin(elapsed * 2.2) * 0.22;
        }
      }

      if (bossRig) {
        // 同步 3.8 秒怒撕獎狀動畫（略微推進節拍讓撕毀瞬間與吶喊對上）
        const clipSec = Math.min(bossRig.awardDuration, elapsed * (bossRig.awardDuration / 3.45));
        bossRig.setAwardClipTime(clipSec);
        if (!reduceMotion) {
          const shoutPunch = elapsed > 1.75 && elapsed < 2.65 ? Math.sin((elapsed - 1.75) * 28) * 0.06 : 0;
          camera.position.set(-0.3 + shoutPunch, 2.55 - Math.min(0.32, elapsed * 0.1), 7.6 - Math.min(1.15, elapsed * 0.38));
          camera.lookAt(0, 2.25, 0);
        }
      }

      ring.rotation.z = elapsed * 1.4;
      composer.render();
    };
    raf = requestAnimationFrame(tick);

    return () => {
      disposed = true;
      cancelAnimationFrame(raf);
      ro.disconnect();
      mageMixer?.stopAllAction();
      bossRig?.mixer?.stopAllAction();
      composer.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
    };
  }, [kind, characterId, bossIndex, reduceMotion]);

  return (
    <div
      ref={hostRef}
      className={`vs-3d-stage${ready ? ' is-ready' : ''}${props.className ? ` ${props.className}` : ''}`}
      aria-hidden="true"
    />
  );
}
