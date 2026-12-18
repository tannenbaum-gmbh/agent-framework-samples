import { Component, Suspense, useEffect, useId, useMemo, useRef, useState } from 'react';
import type { ErrorInfo, ReactNode, RefObject } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { CatmullRomCurve3, MathUtils, Quaternion, Vector3 } from 'three';
import type { Mesh } from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { nodes } from './content';
import type { NodeId } from './content';
import type { EndpointMapModel, MapNode, MapNodeId } from './endpointMap';

interface Props {
  active: NodeId[];
  path: NodeId[];
  selected: NodeId | null;
  onSelect: (id: NodeId) => void;
  playing: boolean;
  reduced: boolean;
  explore: boolean;
  flat: boolean;
  reset: number;
  endpoint?: { model: EndpointMapModel; onNodeSelect: (node: MapNode) => void };
}

const links: [NodeId, NodeId, string][] = [
  ['caller', 'endpoint', '#b7c8ff'],
  ['endpoint', 'sandbox', '#b7c8ff'],
  ['sandbox', 'token', '#b9f08a'],
  ['sandbox', 'toolbox', '#86ddd3'],
  ['toolbox', 'data', '#86ddd3'],
  ['sandbox', 'learn', '#edc58e'],
  ['sandbox', 'telemetry', '#d3b1fa'],
  ['sandbox', 'data', '#86ddd3'],
];

const standardNodes: MapNode[] = nodes.map((node) => ({ ...node, kind: node.id, flatPosition: [0, 0], step: 0, active: false, blocked: false }));

function curveBetween(from: MapNodeId, to: MapNodeId, mapNodes: MapNode[]) {
  const first = mapNodes.find((node) => node.id === from)!;
  const last = mapNodes.find((node) => node.id === to)!;
  const start = new Vector3(first.position[0], 0.2, first.position[2]);
  const end = new Vector3(last.position[0], 0.2, last.position[2]);
  const mid = start.clone().lerp(end, 0.5);
  mid.y = 0.5;
  return new CatmullRomCurve3([start, mid, end]);
}

function Building({ id, node, selected, active, blocked = false, onSelect }: { id: NodeId; node: MapNode; selected: boolean; active: boolean; blocked?: boolean; onSelect: () => void }) {
  const color = blocked ? '#f0a282' : active ? node.color : '#49605a';
  return (
    <group position={node.position} onClick={(event) => { event.stopPropagation(); onSelect(); }}
      onPointerOver={() => { document.body.style.cursor = 'pointer'; }}
      onPointerOut={() => { document.body.style.cursor = ''; }}>
      <mesh position={[0, -0.07, 0]} receiveShadow>
        <cylinderGeometry args={[id === 'sandbox' ? 1.5 : 0.85, id === 'sandbox' ? 1.5 : 0.85, 0.12, 6]} />
        <meshStandardMaterial color="#162522" metalness={0.65} roughness={0.45} />
      </mesh>
      <mesh position={[0, 0, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[id === 'sandbox' ? 1.44 : 0.80, id === 'sandbox' ? 1.48 : 0.83, 6]} />
        <meshBasicMaterial color={color} transparent opacity={active ? 0.8 : 0.25} />
      </mesh>
      {selected && <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]}>
        <ringGeometry args={[id === 'sandbox' ? 1.64 : 0.96, id === 'sandbox' ? 1.68 : 1, 48]} />
        <meshBasicMaterial color={node.color} />
      </mesh>}
      {blocked && <group position={[0, 1.65, 0]}>
        {[-Math.PI / 4, Math.PI / 4].map((angle) => <mesh key={angle} rotation={[0, 0, angle]}><boxGeometry args={[0.95, 0.13, 0.13]} /><meshBasicMaterial color="#f0a282" /></mesh>)}
      </group>}
      {id === 'sandbox' ? <group>
        <mesh position={[0, 0.85, 0]}>
          <boxGeometry args={[2.05, 1.7, 1.7]} />
          <meshStandardMaterial color={color} transparent opacity={0.10} depthWrite={false} roughness={0.1} metalness={0.6} />
        </mesh>
        <mesh position={[0, 0.85, 0]}>
          <boxGeometry args={[2.05, 1.7, 1.7]} />
          <meshBasicMaterial color={color} wireframe transparent opacity={0.4} />
        </mesh>
        <mesh position={[0, 0.45, 0]}>
          <boxGeometry args={[1.1, 0.7, 0.9]} />
          <meshStandardMaterial color="#354a37" metalness={0.7} roughness={0.3} />
        </mesh>
        <mesh position={[0, 0.81, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[0.64, 0.5]} />
          <meshBasicMaterial color={color} />
        </mesh>
        {[-0.36, 0, 0.36].map((x) => <mesh key={x} position={[x, 0.4, 0.46]}>
          <boxGeometry args={[0.12, 0.18, 0.02]} /><meshBasicMaterial color={color} />
        </mesh>)}
      </group> : id === 'endpoint' ? <group>
        {[-0.45, 0.45].map((x) => <mesh key={x} position={[x, 0.65, 0]}>
          <boxGeometry args={[0.16, 1.3, 0.3]} /><meshStandardMaterial color={color} metalness={0.65} roughness={0.3} />
        </mesh>)}
        <mesh position={[0, 1.3, 0]}><boxGeometry args={[1.06, 0.16, 0.3]} /><meshStandardMaterial color={color} metalness={0.65} roughness={0.3} /></mesh>
        <mesh position={[0, 0.6, 0]}><planeGeometry args={[0.73, 1.1]} /><meshBasicMaterial color={color} transparent opacity={0.13} side={2} /></mesh>
      </group> : id === 'caller' ? <group>
        <mesh position={[0, 0.87, 0]}><sphereGeometry args={[0.22, 16, 12]} /><meshStandardMaterial color={color} metalness={0.35} roughness={0.3} /></mesh>
        <mesh position={[0, 0.35, 0]}><cylinderGeometry args={[0.2, 0.34, 0.58, 8]} /><meshStandardMaterial color="#566780" metalness={0.35} roughness={0.3} /></mesh>
      </group> : id === 'data' || id === 'token' ? <group>
        {[0.2, 0.5, 0.8].map((y) => <mesh key={y} position={[0, y, 0]}>
          <cylinderGeometry args={[0.48, 0.48, 0.22, id === 'token' ? 6 : 32]} />
          <meshStandardMaterial color={color} emissive={color} emissiveIntensity={active ? 0.1 : 0} metalness={0.65} roughness={0.35} />
        </mesh>)}
      </group> : <group>
        <mesh position={[0, 0.45, 0]}><boxGeometry args={[0.95, 0.85, 0.78]} /><meshStandardMaterial color={active ? '#324644' : '#20302d'} metalness={0.7} roughness={0.3} /></mesh>
        {[0.28, 0.48, 0.68].map((y) => <mesh key={y} position={[0, y, 0.4]}>
          <boxGeometry args={[0.61, 0.045, 0.025]} /><meshBasicMaterial color={color} />
        </mesh>)}
      </group>}
    </group>
  );
}

function Scene({ active, path, selected, onSelect, playing, reduced, explore, reset, labels, endpoint, packetLabel }: Omit<Props, 'flat'> & { labels: RefObject<Map<MapNodeId, HTMLButtonElement>>; packetLabel: RefObject<HTMLDivElement | null> }) {
  const { camera, gl, size, invalidate } = useThree();
  const controls = useRef<OrbitControls | null>(null);
  const packet = useRef<Mesh>(null);
  const elapsed = useRef(0);
  const mapNodes = endpoint?.model.nodes ?? standardNodes;
  const routeIds = endpoint?.model.route ?? path;
  const edges = endpoint?.model.edges ?? links.map(([from, to, color]) => ({ from, to, color, highlighted: path.some((id, i) => i > 0 && ((path[i - 1] === from && id === to) || (path[i - 1] === to && id === from))) }));
  const route = useMemo(() => routeIds.slice(1).map((id, index) => curveBetween(routeIds[index], id, mapNodes)), [routeIds, mapNodes]);
  const geometries = useMemo(() => {
    const connections = endpoint?.model.edges ?? links.map(([from, to]) => ({ from, to }));
    return connections.map(({ from, to }) => curveBetween(from, to, mapNodes));
  }, [mapNodes, endpoint?.model.edges]);
  const arrows = useMemo(() => geometries.map((curve) => ({
    position: curve.getPoint(0.74),
    quaternion: new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), curve.getTangent(0.74).normalize()),
  })), [geometries]);
  const vector = useMemo(() => new Vector3(), []);

  useEffect(() => {
    const orbit = new OrbitControls(camera, gl.domElement);
    controls.current = orbit;
    orbit.enablePan = false;
    orbit.minPolarAngle = Math.PI / 7;
    orbit.maxPolarAngle = Math.PI / 2.8;
    orbit.minZoom = 18;
    orbit.maxZoom = 110;
    const onChange = () => invalidate();
    orbit.addEventListener('change', onChange);
    return () => { orbit.removeEventListener('change', onChange); orbit.dispose(); controls.current = null; };
  }, [camera, gl, invalidate]);
  useEffect(() => {
    if (controls.current) controls.current.enabled = explore;
  }, [explore]);
  useEffect(() => {
    camera.position.set(6, 11, 16);
    camera.lookAt(0, 0, 0.3);
    if ('isOrthographicCamera' in camera) camera.zoom = Math.min(size.width / 13.8, size.height / 7.6);
    camera.updateProjectionMatrix();
    controls.current?.target.set(0, 0, 0.3);
    controls.current?.update();
    invalidate();
  }, [camera, reset, invalidate, size.width, size.height]);
  useEffect(() => { elapsed.current = 0; invalidate(); }, [route, invalidate]);

  useFrame((_, delta) => {
    const zoom = Math.min(size.width / 13.8, size.height / 7.6);
    if ('isOrthographicCamera' in camera && !explore && camera.zoom !== zoom) {
      camera.zoom = zoom;
      camera.updateProjectionMatrix();
    }
    for (const node of mapNodes) {
      vector.set(node.position[0], node.kind === 'sandbox' ? 2.3 : node.blocked ? 2.1 : 1.65, node.position[2]).project(camera);
      const label = labels.current.get(node.id);
      if (label) {
        const x = MathUtils.clamp((vector.x * 0.5 + 0.5) * size.width, label.offsetWidth / 2 + 8, size.width - label.offsetWidth / 2 - 8);
        const y = MathUtils.clamp((-vector.y * 0.5 + 0.5) * size.height, label.offsetHeight + 12, size.height - 6);
        label.style.transform = `translate(-50%, -100%) translate(${x}px,${y}px)`;
      }
    }
    if (packet.current && route.length) {
      if (playing && !reduced && !endpoint?.model.packet.stopped) elapsed.current += Math.min(delta, 0.1) * 0.55;
      const segment = Math.floor(elapsed.current) % route.length;
      const progress = endpoint?.model.packet.stopped ? 1 : endpoint && (!playing || reduced) ? 0.52 : MathUtils.euclideanModulo(elapsed.current, 1);
      packet.current.position.copy(route[segment].getPoint(progress));
      packet.current.position.y += 0.17;
      packet.current.visible = Boolean(endpoint) || (playing && !reduced);
      if (packetLabel.current) {
        vector.copy(packet.current.position).project(camera);
        const label = packetLabel.current;
        const x = MathUtils.clamp((vector.x * 0.5 + 0.5) * size.width, label.offsetWidth / 2 + 8, size.width - label.offsetWidth / 2 - 8);
        const y = MathUtils.clamp((-vector.y * 0.5 + 0.5) * size.height + 16, 12, size.height - label.offsetHeight - 8);
        label.style.transform = `translate(-50%, 0) translate(${x}px,${y}px)`;
      }
    } else if (packet.current) {
      packet.current.visible = false;
    }
    if (playing && !reduced && !endpoint?.model.packet.stopped && route.length) invalidate();
  });

  return <>
    <color attach="background" args={['#101a18']} />
    <ambientLight intensity={1.7} />
    <directionalLight position={[5, 10, 4]} intensity={3} color="#e2f5e1" />
    <pointLight position={[0, 4, 0]} color="#b9f08a" intensity={12} distance={9} />
    <gridHelper args={[34, 34, '#2d443a', '#1d3029']} position={[0, -0.16, 0]} />
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0.6, -0.13, 0.2]}>
      <planeGeometry args={[9.7, 7.8]} /><meshBasicMaterial color="#1b2b24" transparent opacity={0.5} />
    </mesh>
    {endpoint && <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0.5, -0.10, 0.6]}><planeGeometry args={[4.2, 5]} /><meshBasicMaterial color="#40523a" transparent opacity={0.25} wireframe /></mesh>}
    {edges.map(({ from, to, color, highlighted }, index) => {
      if (!endpoint && from === 'sandbox' && to === 'data' && !highlighted) return null;
      return <group key={`${from}-${to}`}><mesh>
        <tubeGeometry args={[geometries[index], 24, highlighted ? 0.028 : 0.016, 6, false]} />
        <meshBasicMaterial color={highlighted ? color : '#385048'} transparent opacity={highlighted ? 0.95 : 0.5} />
      </mesh>{endpoint && highlighted && <mesh position={arrows[index].position} quaternion={arrows[index].quaternion}><coneGeometry args={[0.10, 0.28, 8]} /><meshBasicMaterial color={color} /></mesh>}</group>;
    })}
    {mapNodes.map((node) => <Building key={node.id} id={node.kind} node={node} selected={!endpoint && selected === node.id} active={endpoint ? node.active : active.includes(node.kind)} blocked={node.blocked} onSelect={() => endpoint ? endpoint.onNodeSelect(node) : onSelect(node.kind)} />)}
    <mesh ref={packet} visible={false}>
      {endpoint?.model.packet.kind === 'token' ? <cylinderGeometry args={[0.18, 0.18, 0.08, 12]} /> : endpoint ? <octahedronGeometry args={[0.15]} /> : <sphereGeometry args={[0.095, 12, 8]} />}
      <meshBasicMaterial color={endpoint?.model.packet.color ?? '#e5ffc5'} />
    </mesh>
  </>;
}

class SceneBoundary extends Component<{ children: ReactNode; fallback: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(error: Error, info: ErrorInfo) { console.error('3D rendering failed; the accessible architecture remains available.', error, info); }
  render() { return this.state.failed ? this.props.fallback : this.props.children; }
}

function EndpointFlatMap({ endpoint }: { endpoint: NonNullable<Props['endpoint']> }) {
  const arrowId = useId().replaceAll(':', '');
  const { model } = endpoint;
  const dedicatedEndpointMap = model.nodes.some((node) => node.id === 'entra');
  const start = model.nodes.find((node) => node.id === model.route[0]);
  const end = model.nodes.find((node) => node.id === model.route[1]);
  const progress = model.packet.stopped ? 1 : 0.52;
  const point = start && end ? [MathUtils.lerp(start.flatPosition[0], end.flatPosition[0], progress), MathUtils.lerp(start.flatPosition[1], end.flatPosition[1], progress)] : null;
  return <div className="endpoint-flat-map" role="group" aria-label={dedicatedEndpointMap ? 'Endpoint authorization map' : 'Chapter system map'}>
    <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="endpoint-flat-edges" aria-hidden="true">
      <defs><marker id={arrowId} viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 z" fill="#9bb68a" /></marker></defs>
      {model.edges.map((edge) => {
        const from = model.nodes.find((node) => node.id === edge.from)!.flatPosition;
        const to = model.nodes.find((node) => node.id === edge.to)!.flatPosition;
        return <path key={`${edge.from}-${edge.to}`} data-connection={`${edge.from}-${edge.to}`} data-active={edge.highlighted} d={`M ${from[0]} ${from[1]} L ${to[0]} ${to[1]}`} stroke={edge.color} strokeWidth={edge.highlighted ? 3 : 1.5} vectorEffect="non-scaling-stroke" fill="none" markerEnd={`url(#${arrowId})`} />;
      })}
    </svg>
    {model.nodes.map((node) => <button key={node.id} className={`endpoint-flat-node ${node.active ? 'is-active' : ''} ${node.blocked ? 'is-blocked' : ''}`} onClick={() => endpoint.onNodeSelect(node)} style={{ left: `${node.flatPosition[0]}%`, top: `${node.flatPosition[1]}%`, '--node-color': node.color } as React.CSSProperties} aria-label={dedicatedEndpointMap ? `Inspect ${node.name} on system map` : `${node.name} ${node.role}`} aria-current={node.active && node.step === model.step ? 'step' : undefined}>{node.blocked && <span className="endpoint-flat-stop" aria-hidden="true">×</span>}<strong>{node.name}</strong><small>{node.role}</small>{node.badge && <em>{node.badge}</em>}</button>)}
    {point && <>
      <div className="endpoint-flat-packet" data-kind={model.packet.kind} data-stopped={model.packet.stopped} style={{ left: `${point[0]}%`, top: `${point[1]}%`, background: model.packet.color }} aria-hidden="true" />
      <div className="map-token-label flat" style={{ '--packet-color': model.packet.color } as React.CSSProperties} role="img" aria-label={`${model.packet.label}: ${model.packet.detail}`}><strong>{model.packet.label}</strong><small>{model.packet.detail}</small></div>
    </>}
  </div>;
}

function FlatMap({ active, path, selected, onSelect, endpoint }: Pick<Props, 'active' | 'path' | 'selected' | 'onSelect' | 'endpoint'>) {
  if (endpoint) return <EndpointFlatMap endpoint={endpoint} />;
  return <div className="flat-map">
    <div className="flat-route-label">REQUEST PATH / {path.map((id) => nodes.find((node) => node.id === id)!.name).join(' → ')}</div>
    <div className="flat-nodes">{nodes.map((node) => <button key={node.id}
      className={`flat-node ${active.includes(node.id) ? 'is-active' : ''} ${selected === node.id ? 'is-selected' : ''}`}
      onClick={() => onSelect(node.id)} aria-pressed={selected === node.id}
      style={{ '--node-color': node.color } as React.CSSProperties}>
      <span className="node-dot" /><strong>{node.name}</strong><small>{node.role}</small>
    </button>)}</div>
  </div>;
}

export default function Architecture(props: Props) {
  const labels = useRef(new Map<MapNodeId, HTMLButtonElement>());
  const packetLabel = useRef<HTMLDivElement>(null);
  const [contextLost, setContextLost] = useState(false);
  const mapNodes = props.endpoint?.model.nodes ?? standardNodes;
  const dedicatedEndpointMap = mapNodes.some((node) => node.id === 'entra');
  const fallback = <div className="render-fallback"><p role="status">3D is unavailable. The complete interactive 2D architecture is shown instead.</p><FlatMap {...props} /></div>;
  if (props.flat) return <FlatMap {...props} />;
  if (contextLost) return fallback;
  return <SceneBoundary fallback={fallback}>
    <div className="canvas-wrap" data-testid="architecture-3d">
      <Suspense fallback={<p className="canvas-loading" role="status">Preparing architecture…</p>}>
        <Canvas orthographic camera={{ position: [10, 12, 16], zoom: 38, near: 0.1, far: 100 }}
          dpr={[1, 1.5]} frameloop="demand" fallback={fallback}
          onCreated={({ gl }) => {
            gl.domElement.setAttribute('aria-hidden', 'true');
            gl.domElement.addEventListener('webglcontextlost', () => setContextLost(true), { once: true });
          }}>
          <Scene {...props} labels={labels} packetLabel={packetLabel} />
        </Canvas>
      </Suspense>
      <div className="node-labels">{mapNodes.map((node) => <button
        key={node.id} ref={(element) => { if (element) labels.current.set(node.id, element); else labels.current.delete(node.id); }}
        onClick={() => props.endpoint ? props.endpoint.onNodeSelect(node) : props.onSelect(node.kind)} aria-pressed={props.endpoint ? dedicatedEndpointMap ? undefined : props.selected === node.kind : props.selected === node.id}
        aria-label={props.endpoint ? dedicatedEndpointMap ? `Inspect ${node.name} on system map` : `${node.name} ${node.role}` : undefined}
        aria-current={props.endpoint && node.active && node.step === props.endpoint.model.step ? 'step' : undefined}
        className={`node-label ${props.endpoint ? node.active ? 'is-active' : '' : props.active.includes(node.kind) ? 'is-active' : ''} ${node.blocked ? 'is-blocked' : ''} ${!props.endpoint && props.selected === node.id ? 'is-selected' : ''}`}
        style={{ '--node-color': node.color } as React.CSSProperties}>
        <span className="node-dot" /><span>{node.name}<small>{node.role}</small>{props.endpoint && node.badge && <em>{node.badge}</em>}</span>
      </button>)}</div>
      {props.endpoint && props.endpoint.model.route.length > 0 && <div ref={packetLabel} className="map-token-label" style={{ '--packet-color': props.endpoint.model.packet.color } as React.CSSProperties} role="img" aria-label={`${props.endpoint.model.packet.label}: ${props.endpoint.model.packet.detail}`}><strong>{props.endpoint.model.packet.label}</strong><small>{props.endpoint.model.packet.detail}</small></div>}
    </div>
  </SceneBoundary>;
}
