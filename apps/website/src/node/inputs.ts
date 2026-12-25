/** What the agent "wrote" for the MCP Apps on the page. The Apps are the published ones, unchanged. */
export const LIGHTHOUSE = `
const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0x0b2230, 9, 26);
const camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 100);
camera.position.set(6.5, 4, 8.5);
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(2, devicePixelRatio));
renderer.setSize(width, height);
renderer.setClearColor(0x0b2230);
const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, 1.5, 0); controls.enableDamping = true; controls.enableZoom = false; controls.autoRotate = true; controls.autoRotateSpeed = .7; controls.maxPolarAngle = 1.5;
const mat = (color, more = {}) => new THREE.MeshStandardMaterial({ color, roughness: .75, ...more });
const add = (geo, m, x, y, z) => { const one = new THREE.Mesh(geo, m); one.position.set(x, y, z); scene.add(one); return one };
const sea = add(new THREE.PlaneGeometry(44, 44, 90, 90), mat(0x2b8b84, { flatShading: true, roughness: .35 }), 0, 0, 0);
sea.rotation.x = -Math.PI / 2;
const at = sea.geometry.attributes.position;
for (let i = 0; i < 16; i++) { const a = i * 2.4, r = .4 + (i % 5) * .32; add(new THREE.DodecahedronGeometry(.55 + (i % 3) * .2), mat(0x4a5560, { flatShading: true }), Math.cos(a) * r, .12, Math.sin(a) * r) }
for (let i = 0; i < 5; i++) add(new THREE.CylinderGeometry(.62 - i * .07, .69 - i * .07, .7, 32), mat(i % 2 ? 0xffffff : 0xff7a59), 0, .9 + i * .7, 0);
add(new THREE.CylinderGeometry(.56, .56, .08, 32), mat(0x1c2a33), 0, 4.1, 0);
add(new THREE.CylinderGeometry(.27, .27, .5, 20), mat(0xfff2c4, { emissive: 0xffd977, emissiveIntensity: 2 }), 0, 4.4, 0);
add(new THREE.ConeGeometry(.46, .45, 32), mat(0xff7a59), 0, 4.88, 0);
const beam = new THREE.Group(); beam.position.y = 4.4; scene.add(beam);
for (const side of [0, Math.PI]) { const cone = new THREE.Mesh(new THREE.ConeGeometry(1.1, 9, 32, 1, true), new THREE.MeshBasicMaterial({ color: 0xffe9a8, transparent: true, opacity: .13, side: THREE.DoubleSide, depthWrite: false })); const arm = new THREE.Group(); cone.rotation.z = Math.PI / 2; cone.position.x = 4.6; arm.rotation.y = side; arm.add(cone); beam.add(arm) }
const buoy = new THREE.Group(); scene.add(buoy); buoy.position.set(3, 0, 2.4);
for (const [geo, color, y] of [[new THREE.SphereGeometry(.3, 24, 16), 0xff7a59, .1], [new THREE.CylinderGeometry(.04, .1, .7, 12), 0xffffff, .6]]) { const one = new THREE.Mesh(geo, mat(color)); one.position.y = y; buoy.add(one) }
scene.add(new THREE.HemisphereLight(0xbfe6ff, 0x16323a, 1.7));
const sun = new THREE.DirectionalLight(0xffd2b0, 2.4); sun.position.set(-6, 7, 5); scene.add(sun);
const wave = (x, y, t) => Math.sin(x * .9 + t) * .13 + Math.cos(y * .8 + t * 1.2) * .11;
function animate(ms) {
  requestAnimationFrame(animate);
  const t = ms / 900;
  for (let i = 0; i < at.count; i++) at.setZ(i, wave(at.getX(i), at.getY(i), t));
  at.needsUpdate = true;
  buoy.position.y = wave(3, -2.4, t); buoy.rotation.z = Math.sin(t) * .16;
  beam.rotation.y = t * .55;
  controls.update(); renderer.render(scene, camera);
}
animate(0);`;
export const SHANTY = `X:1
T:Drunken Sailor
C:Sea shanty, traditional
M:4/4
L:1/8
Q:1/4=132
K:Ddor
"Dm"A2 AA A2 AA | A2 D2 F2 A2 | "C"G2 GG G2 GG | G2 C2 E2 G2 |
"Dm"A2 AA A2 AA | A2 B2 c2 d2 | "C"c2 A2 G2 E2 | "Dm"D4 D4 |
"Dm"A4 A2 A2 | A2 D2 F2 A2 | "C"G4 G2 G2 | G2 C2 E2 G2 |
"Dm"A4 A2 A2 | A2 B2 c2 d2 | "C"c2 A2 G2 E2 | "Dm"D4 D4 |]`;
export const SEA = `float wave(vec2 p){float a=0.,s=1.;for(int i=0;i<6;i++){p=mat2(1.6,1.2,-1.2,1.6)*p;a+=s*abs(sin(p.x+iTime*.5)*cos(p.y*.8-iTime*.35));s*=.52;}return a*.5;}
void mainImage(out vec4 c,in vec2 f){vec2 u=(f-.5*iResolution.xy)/iResolution.y;vec2 m=(iMouse.xy/iResolution.xy-.5)*step(1.,iMouse.x);
float h=.12+m.y*.25;vec3 sky=mix(vec3(1.,.55,.36),vec3(.12,.2,.42),smoothstep(-.05,.6,u.y-h));float d=length(u-vec2(m.x*.8,h+.07));
sky+=vec3(1.,.75,.45)*(smoothstep(.085,.08,d)+.35*exp(-6.*d));
if(u.y<h){float z=.22/(h-u.y+.02);vec2 p=vec2(u.x*z,z)*1.7;float w=wave(p);vec3 sea=mix(vec3(.02,.13,.2),vec3(.13,.5,.5),w);float g=exp(-abs(u.x-m.x*.8)*(6.-3.*(h-u.y)))*pow(w,2.2)*2.2;sea+=vec3(1.,.6,.32)*g;sky=mix(sky,sea,smoothstep(0.,.02,h-u.y));}
c=vec4(sky,1.);}`;
