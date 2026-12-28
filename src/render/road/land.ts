import * as T from 'three';
import { paintMoon } from '../sky';
import { surface, rng, texture, grain, paint, PI, TAU, group, rod, box, mesh, bake } from './lib';

export const LENGTH = 512;
const A = TAU / LENGTH;
function bend(d: number) {
  return 9 * Math.sin(A * 3 * d) + 5 * Math.cos(A * 5 * d) - 4 * Math.sin(A * 6 * d);
}
export function rise(d: number) {
  return 1.1 * Math.cos(d * A * 4) + 0.48 * Math.sin(d * A * 7);
}
export function yaw(d: number) {
  return Math.atan2(bend(d - 0.5) - bend(d + 0.5), 1);
}
export function point(d: number, x = 0, h = 0) {
  const a = yaw(d);
  return new T.Vector3(bend(d) + Math.cos(a) * x, rise(d) + h, -d - Math.sin(a) * x);
}
export function pitch(d: number) {
  return Math.atan((rise(d + 1) - rise(d - 1)) * 0.5);
}
function sky(night: boolean, day = 1) {
  return texture(
    surface(2048, 680, (c, w, h) => {
      const random = rng(878),
        cx = 800,
        cy = 295;
      const g = c.createLinearGradient(0, 0, 0, 465);
      const colors = night
        ? ['#090e22', '#232b49', '#795174', '#f49768']
        : ['#335670', '#a3b2b5', '#ffd08e', '#d19664'];
      [0, 0.38, 0.77, 1].forEach((v, i) => g.addColorStop(v, colors[i]!));
      c.fillStyle = g;
      c.fillRect(0, 0, w, h);
      if (night)
        for (let i = 0; i < 460; i++) {
          c.fillStyle = '#ffefc976';
          c.fillRect(random() * w, random() * 280, 1.3, 1.25);
        }
      for (let i = 0; i < 68; i++) {
        const x = random() * w,
          y = random() * 263 + 26;
        for (let j = 0; j < 20; j++) {
          c.fillStyle = night ? '#1918260b' : '#ffebc216';
          c.beginPath();
          c.ellipse(x + random() * 234, y + random() * 17, 14 + random() * 69, 1 + random() * 13, 0, 0, TAU);
          c.fill();
        }
      }
      const glow = c.createRadialGradient(cx, cy, 7, cx, cy, 310);
      glow.addColorStop(0, night ? '#ffd49698' : '#fff6bd');
      glow.addColorStop(0.31, night ? '#ff8b4628' : '#ffdf95a0');
      glow.addColorStop(1, '#ff994900');
      c.fillStyle = glow;
      c.fillRect(0, 0, w, h);
      if (night) paintMoon(c, cx, cy, 16, day);
      else {
        c.fillStyle = '#fff7d4';
        c.beginPath();
        c.arc(cx, cy, 24, 0, TAU);
        c.fill();
      }
      for (let i = 0; i < 5; i++) {
        c.fillStyle = (
          night
            ? ['#61445e', '#4e354c', '#3a2b41', '#242033', '#191826']
            : ['#b19383', '#907b76', '#826953', '#60554c', '#413f35']
        )[i]!;
        c.beginPath();
        c.moveTo(0, h);
        for (let x = 0; x <= w; x += 2) {
          const t = (x / w) * TAU;
          const y =
            332 +
            22 * i +
            Math.sin(7 * t + i * 2) * 22 +
            Math.sin(t * 15 + i) * 8 +
            Math.cos(3 * t) * 15 +
            Math.sin(41 * t) * 2 +
            random() * (i + 1) * 1.6;
          c.lineTo(x, y);
        }
        c.lineTo(w, h);
        c.fill();
      }
      grain(c, 12);
    }),
  );
}

function asphalt() {
  return texture(
    surface(768, 1536, (c, w, h) => {
      const r = rng(519);
      const g = c.createLinearGradient(0, 0, w, 0);
      ['#956240', '#a47954', '#6e6051', '#827367', '#746557', '#807467', '#6e6051', '#9d7350', '#875634'].forEach(
        (s, i) => g.addColorStop(i / 8, s),
      );
      c.fillStyle = g;
      c.fillRect(0, 0, w, h);
      for (let i = 0; i < 10000; i++) {
        const x = r() * w,
          y = r() * h;
        c.fillStyle = i % 2 ? '#ead8ae0a' : '#22141110';
        c.beginPath();
        c.ellipse(x, y, 1 + r() ** 4 * 54, 1 + r() ** 3 * 40, 0, 0, TAU);
        c.fill();
      }
      for (let i = 0; i < 16; i++) {
        let x = r() * w,
          y = r() * h;
        for (let j = 0; j < 58; j++) {
          const nx = x + r() * 13 - 6,
            ny = y + r() * 12 - 1;
          c.beginPath();
          c.moveTo(x, y);
          c.lineTo(nx, ny);
          c.strokeStyle = '#25171389';
          c.lineWidth = r() * 2;
          c.stroke();
          x = nx;
          y = ny;
        }
      }
      for (const x of [51, 717, 384]) {
        for (let y = 0; y < h; y += 2)
          if (x !== 384 || y % 512 < 206) {
            c.fillStyle = 'rgba(248,225,172,' + (0.34 + r() * 0.45) + ')';
            c.fillRect(x - 5 + r() * 2, y, 9 + r() * 2, 2);
          }
      }
      for (let i = 0; i < 46000; i++) {
        const x = r() * w,
          y = r() * h;
        c.fillStyle = ['#31180e5c', '#fcd6a65a', '#29170f3a'][i % 3]!;
        c.fillRect(x, y, 0.8 + r() * 2, 1 + r() * 3);
      }
      for (let i = 0; i < 4500; i++) {
        const x = r() ** 3 * 155,
          y = r() * h;
        c.fillStyle = ['#f29a3d', '#642d12', '#e0ab53', '#d95614', '#9f4b1f'][i % 5]!;
        c.beginPath();
        c.ellipse(r() < 0.5 ? x : w - x, y, 0.8 + r() * 4, 1 + r() * 6, r() * 6, 0, TAU);
        c.fill();
      }
      grain(c, 33);
    }),
    true,
  );
}
function turf() {
  return texture(
    surface(512, 512, (c, w, h) => {
      const r = rng(832);
      c.fillStyle = '#6d562d';
      c.fillRect(0, 0, w, h);
      for (let i = 0; i < 32000; i++) {
        c.fillStyle = ['#332e1cc7', '#c58b3b97', '#a649179a', '#c5a43a9a', '#4045249c'][i % 5]!;
        c.beginPath();
        c.ellipse(r() * w, r() * h, 1 + r() ** 3 * 8, 1 + r() * 3, r() * 6, 0, TAU);
        c.fill();
      }
      grain(c, 50);
    }),
    true,
  );
}
function shadows() {
  return texture(
    surface(512, 1024, (c, w, h) => {
      const r = rng(99);
      c.fillStyle = 'white';
      c.fillRect(0, 0, w, h);
      for (let j = 0; j < 14; j++) {
        const x = r() * w,
          y = r() * h;
        c.save();
        c.translate(x, y);
        c.rotate(-0.43);
        c.fillStyle = '#28213d77';
        c.fillRect(-560, 0, 560, 5 + r() * 10);
        for (let i = 0; i < 380; i++) {
          c.fillStyle = '#28213d3b';
          c.beginPath();
          c.ellipse((r() + r() - 1) * 200, (r() + r() - 1) * 96, 1 + r() * 17, 2 + r() * 10, r() * 4, 0, TAU);
          c.fill();
        }
        c.restore();
      }
    }),
    true,
  );
}
function roadGeometry(a: number, b: number, span: [number, number, number][]) {
  const data: number[] = [],
    uv = [],
    indices = [];
  for (let d = a; d <= b; d++) {
    const i = data.length / 3;
    for (let j = 0; j < span.length; j++) {
      const [x, y, u] = span[j]!;
      data.push(...point(d, x, y).toArray());
      uv.push(u, d / 16);
      if (d < b && j > 0) {
        const k = i + j,
          n = span.length;
        indices.push(k - 1, k, k + n, k - 1, k + n, k - 1 + n);
      }
    }
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(data, 3));
  geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}
function sign(label: string, distance: string) {
  const map = texture(
    surface(512, 274, (c, w, h) => {
      c.fillStyle = '#201d19';
      c.fillRect(0, 0, w, h);
      c.fillStyle = '#fff1cc';
      c.fillRect(7, 7, w - 14, h - 14);
      c.strokeStyle = '#382923';
      c.lineWidth = 4;
      c.strokeRect(17, 17, w - 34, h - 34);
      c.fillStyle = '#ffbd30';
      c.fillRect(30, 27, 128, 63);
      c.fillStyle = '#211c16';
      c.font = 'bold 46px sans-serif';
      c.fillText('D 43', 41, 76);
      c.textAlign = 'right';
      c.font = 'bold 45px sans-serif';
      c.fillText(distance, 474, 75);
      c.textAlign = 'center';
      c.font = '900 72px sans-serif';
      c.fillText(label, w / 2, 179, 446);
      c.lineWidth = 14;
      c.beginPath();
      c.moveTo(71, 219);
      c.lineTo(425, 219);
      c.moveTo(402, 198);
      c.lineTo(437, 219);
      c.lineTo(402, 240);
      c.stroke();
      grain(c, 27);
    }),
  );
  return paint(0xffffff, map);
}
function roadside(
  p: T.Object3D,
  mat: { metal: T.Material; gray: T.Material; signs: T.Material[] },
  d: number,
  x: number,
) {
  const top = point(d, x, 2.0),
    b = point(d, x, -0.1);
  rod(p, mat.metal, 0.054, b.toArray(), top.toArray());
  const mount = group(p, ...top.toArray());
  mount.rotation.y = yaw(d) - 0.15;
  box(mount, mat.gray, 0, 0, 0, 2.18, 1.17, 0.08);
  mesh(mount, new T.PlaneGeometry(2.16, 1.15), mat.signs[Math.floor(d / 128) % 4]!, 0, 0, 0.048);
}
export function landscape(scene: T.Scene, art: Record<string, HTMLImageElement>) {
  const r = rng(448);
  const uniforms = {
    lamp: { value: new T.Vector3() },
    ahead: { value: new T.Vector3() },
    power: { value: 0 },
    night: { value: 0 },
    shadeMap: { value: shadows() },
  };
  // Road, brush and signposts share the cones cast in world space.
  function light<M extends T.Material>(m: M, floor = false) {
    m.customProgramCacheKey = () => (floor ? 'pavement' : 'trees');
    m.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, uniforms);
      shader.vertexShader =
        'varying vec3 lanePos;\n' +
        shader.vertexShader.replace(
          '#include <project_vertex>',
          `
    vec4 laneVert=vec4(transformed,1.);
    #ifdef USE_INSTANCING
     // A painted silhouette faces the lens, even on an orbit past its edge.
     if(instanceMatrix[2].z<0.)vMapUv.x=1.-vMapUv.x;
     vec3 foot=instanceMatrix[3].xyz;
     vec2 ray=normalize(cameraPosition.xz-(modelMatrix*vec4(foot,1.)).xz);
     laneVert.xyz=foot+vec3(ray.y,0.,-ray.x)*transformed.x*length(instanceMatrix[0].xyz)
       +vec3(0.,transformed.y*length(instanceMatrix[1].xyz),0.);
    #endif
    lanePos=(modelMatrix*laneVert).xyz;
    vec4 mvPosition=viewMatrix*vec4(lanePos,1.);
    gl_Position=projectionMatrix*mvPosition;`,
        );
      shader.fragmentShader =
        'varying vec3 lanePos;uniform vec3 lamp,ahead;uniform float power,night;uniform sampler2D shadeMap;\n' +
        shader.fragmentShader.replace(
          '#include <opaque_fragment>',
          `
   vec3 delta=lanePos-lamp;
   float f=dot(delta,ahead), lateral=abs(delta.x*ahead.z-delta.z*ahead.x);
   float fall=1.-smoothstep(3.,39.,f);
   float beam=(1.-smoothstep(.2,.87,abs(lateral-.63)/(max(f,0.)*.36+.76)))*fall;
   beam*=smoothstep(-.1,1.1,f)*(1.-smoothstep(.35,2.6,delta.y-.027*f));
   ${floor ? 'outgoingLight*=mix(.45+.6*texture2D(shadeMap,lanePos.xz/vec2(12.,28.)).r,1.,night);' : ''}
   outgoingLight+=diffuseColor.rgb*vec3(1.,.76,.39)*power*beam*2.6;
   #include <opaque_fragment>`,
        );
    };
    return m;
  }
  const skyDay = sky(false);
  let skyNight = sky(true),
    skyDayNumber = 1;
  const skyMat = new T.ShaderMaterial({
    depthWrite: false,
    depthTest: false,
    uniforms: { day: { value: skyDay }, dusk: { value: skyNight }, n: uniforms.night, turn: { value: 0 } },
    vertexShader: `varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,1.,1.);}`,
    fragmentShader: `varying vec2 v;uniform sampler2D day,dusk;uniform float n,turn;
 void main(){vec2 coord=vec2(fract(v.x*.57+.11+turn),v.y*1.12-.29);
 gl_FragColor=mix(texture2D(day,coord),texture2D(dusk,coord),n);
 #include <colorspace_fragment>
 }`,
  });
  const skyPlane = mesh(scene, new T.PlaneGeometry(2, 2), skyMat);
  skyPlane.frustumCulled = false;
  skyPlane.renderOrder = -999;
  const materials = {
    metal: light(paint(0x736859)),
    gray: light(paint(0x4b4a43)),
    wood: light(paint(0x68442d)),
    white: light(paint(0xfdeac6)),
    red: light(paint(0xb72d20)),
    asphalt: light(paint(0xffffff, asphalt()), true),
    ground: light(paint(0xffffff, turf()), true),
    signs: [
      sign('LE PONT', '2 km'),
      sign('GARAGE', '400 m'),
      sign('LE PUY', '12 km'),
      sign('LA VALLÉE', '1 km'),
    ].map((m) => light(m)),
  };
  const forest: Record<string, { aspect: number; mat: T.Material }> = {};
  for (const name of ['beech', 'oak', 'birch', 'pine', 'fir', 'shrub', 'rock', 'grass']) {
    const img = art[name]!;
    forest[name] = {
      aspect: img.width / img.height,
      mat: light(paint(0xffffff, texture(img), { alphaTest: 0.39 })),
    };
  }
  const plane = new T.PlaneGeometry(1, 1);
  plane.translate(0, 0.5, 0);
  const chunks: T.Group[] = [];
  // The loop is tiled in 32-metre chunks and uses the same deterministic roadside in both camera views.
  for (let start = 0; start < LENGTH; start += 32) {
    const block = group(scene);
    chunks.push(block);
    const end = start + 32,
      props = group(block),
      data: Record<string, [T.Matrix4, number][]> = {};
    mesh(
      block,
      roadGeometry(start, end, [
        [-3.63, 0.002, 0],
        [3.63, 0.002, 1],
      ]),
      materials.asphalt,
    );
    for (const side of [-1, 1]) {
      const span = [
        [3.63, 0],
        [4.4, -0.08],
        [6, -0.16],
        [12, 0.15],
        [26, 1.8],
      ].map(([x, y]): [number, number, number] => [x! * side, y!, x! / 8]);
      mesh(block, roadGeometry(start, end, side > 0 ? span : span.reverse()), materials.ground);
      const place = (name: string, d: number, x: number, y: number, h: number, angle: number, lum: number) => {
        const entry = forest[name]!,
          q = new T.Object3D();
        q.position.copy(point(d, x * side, y));
        q.rotation.y = yaw(d) + angle;
        if (r() < 0.5) q.rotation.y += PI;
        q.scale.set(h * entry.aspect, h, 1);
        q.updateMatrix();
        (data[name] ??= []).push([q.matrix, lum]);
      };
      for (let j = 0; j < 25; j++) {
        const d = start + r() * 32,
          far = j > 9,
          x = far ? 10 + r() * 11 : 5.7 + r() * 4.6;
        const choices = ['beech', 'birch', 'oak', 'pine', 'fir', 'beech', 'birch', 'pine'];
        const name = choices[Math.floor(r() * choices.length)]!;
        if ((side === -1 && d < 52 && x < 19) || (d > 145 && d < 223 && side === 1 && (x < 15 || r() < 0.92))) continue;
        const size = (name === 'pine' ? 1.4 : 1) * (far ? 7 + r() * 9 : 5 + r() * 6);
        place(name, d, x, -0.25, size, -side * (0.14 + r() * 0.58), far ? 0.43 + r() * 0.42 : 0.73 + r() * 0.53);
      }
      for (let j = 0; j < 37; j++) {
        const name = j < 4 ? 'rock' : j < 14 ? 'shrub' : 'grass',
          h = name === 'shrub' ? 0.64 + r() * 1.23 : name === 'grass' ? 0.33 + r() * 0.54 : 0.4 + r() * 0.9;
        place(
          name,
          start + r() * 32,
          3.8 + r() * (name === 'grass' ? 1.4 : 3.1),
          -0.12,
          h,
          -side * r() * 1.08,
          0.64 + r() * 0.5,
        );
      }
      for (let d = start + 5; d < end; d += 16) {
        const x = side * 3.93;
        rod(props, materials.white, 0.092, point(d, x, -0.1).toArray(), point(d, x, 0.8).toArray());
        rod(props, materials.red, 0.095, point(d, x, 0.52).toArray(), point(d, x, 0.718).toArray());
      }
      if ((side === -1 && start % 128 !== 64) || (side === 1 && start % 128 === 64)) {
        for (let d = start; d < end; d += 4) {
          rod(
            props,
            materials.wood,
            0.083,
            point(d, side * 4.68, -0.18).toArray(),
            point(d, side * 4.68, 1.01).toArray(),
            5,
          );
          for (const y of [0.42, 0.855])
            rod(
              props,
              materials.wood,
              0.054,
              point(d, side * 4.68, y).toArray(),
              point(d + 4, side * 4.68, y).toArray(),
              4,
            );
        }
      }
    }
    if (start % 128 === 0) roadside(props, materials, start + 19, 4.92);
    const post = point(start, 5.17, 0);
    rod(props, materials.wood, 0.127, [post.x, post.y - 0.34, post.z], [post.x, post.y + 6.84, post.z]);
    box(props, materials.wood, post.x, post.y + 6.32, post.z, 1.82, 0.145, 0.16);
    for (const x of [-0.67, 0.67]) {
      const left = point(start, 5.17, 6.53),
        right = point(end, 5.17, 6.53);
      let prev;
      left.x += x;
      right.x += x;
      for (let i = 0; i <= 12; i++) {
        const pos = left.clone().lerp(right, i / 12);
        pos.y -= 0.91 * Math.sin((PI * i) / 12);
        if (prev) rod(props, materials.gray, 0.019, prev.toArray(), pos.toArray(), 4);
        prev = pos;
      }
    }
    bake(props);
    for (const [name, entries] of Object.entries(data)) {
      const batch = new T.InstancedMesh(plane, forest[name]!.mat, entries.length);
      entries.forEach(([matrix, k], i) => {
        batch.setMatrixAt(i, matrix);
        batch.setColorAt(i, new T.Color(k, k, k));
      });
      block.add(batch);
    }
  }
  const sun = new T.DirectionalLight(0xffdb9c, 2.24);
  sun.position.set(-7, 9, 3);
  scene.add(sun);
  const fill = new T.HemisphereLight(0xfff0d7, 0xb08a7f, 1.7);
  scene.add(fill);
  const fog = new T.FogExp2(0xfbd49c, 0.024);
  scene.fog = fog;
  const gold = new T.Color(0xffdfb2),
    blue = new T.Color(0x939adb),
    haze = new T.Color(0xf3cb98),
    dark = new T.Color(0x38334a);
  function update(d: number, turn: number, night: number, lamp: T.Vector3, forward: T.Vector3, on: number, day: number) {
    if (day !== skyDayNumber && night > 0) {
      skyNight.dispose();
      skyDayNumber = day;
      skyNight = sky(true, day);
      skyMat.uniforms.dusk!.value = skyNight;
    }
    skyMat.uniforms.turn!.value = turn / TAU;
    for (let j = 0; j < chunks.length; j++) {
      let delta = j * 32 + 16 - d;
      const cycle = Math.round(-delta / LENGTH);
      delta += cycle * LENGTH;
      const obj = chunks[j]!;
      obj.visible = Math.abs(delta) < 133;
      obj.position.z = -cycle * LENGTH;
    }
    sun.intensity = 2.24 - night * 1.58;
    sun.color.copy(gold).lerp(blue, night);
    fill.intensity = 1.73 - night * 1.45;
    fill.color.copy(gold).lerp(blue, night);
    fog.color.copy(haze).lerp(dark, night);
    fog.density = 0.024 + night * 0.006;
    uniforms.lamp.value.copy(lamp);
    uniforms.ahead.value.copy(forward);
    uniforms.night.value = night;
    uniforms.power.value = on * (0.45 + night * 0.92);
  }
  return { update, shadeMap: uniforms.shadeMap, night: uniforms.night, skyDay, skyDusk: skyMat.uniforms.dusk! };
}
