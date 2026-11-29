import { useEffect, useRef } from 'react';

/**
 * A full-screen liquid nebula: domain-warped noise that flows like ink in water,
 * swirls around the pointer, ripples outward on every step change and shifts
 * hue as the member moves through onboarding. Plain WebGL, no libraries.
 * Without WebGL, or with reduced motion, a still gradient stands in.
 */

const VERT = `attribute vec2 p; void main(){ gl_Position = vec4(p, 0., 1.); }`;

const FRAG = `
precision highp float;
uniform vec2 uRes;
uniform float uTime;
uniform vec2 uMouse;
uniform float uPulse;
uniform float uHue;

float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float starHash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p){
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1., 0.)), u.x), mix(hash(i + vec2(0., 1.)), hash(i + vec2(1., 1.)), u.x), u.y);
}
float fbm(vec2 p){
  float v = 0., a = .5;
  mat2 m = mat2(1.6, 1.2, -1.2, 1.6);
  for (int i = 0; i < 6; i++) { v += a * noise(p); p = m * p; a *= .5; }
  return v;
}
// violet -> magenta -> gold -> teal, rotated by uHue per step
vec3 pal(float t){
  vec3 a = vec3(.56, .42, .62), b = vec3(.46, .38, .42), c = vec3(1.), d = vec3(.0, .33, .67) + uHue;
  return a + b * cos(6.28318 * (c * t + d));
}

void main(){
  vec2 uv = (gl_FragCoord.xy - .5 * uRes) / uRes.y;
  vec2 m = (uMouse - .5 * uRes) / uRes.y;
  float t = uTime * .055;

  vec2 d = uv - m;
  float r = length(d);
  float ang = .75 * exp(-r * 2.2) * (1. + uPulse * 2.5);
  uv = m + mat2(cos(ang), -sin(ang), sin(ang), cos(ang)) * d;

  vec2 q = vec2(fbm(uv * 1.5 + t), fbm(uv * 1.5 - t + 4.2));
  vec2 w = vec2(fbm(uv * 1.3 + 2.3 * q + vec2(1.7, 9.2) + t * 1.3), fbm(uv * 1.3 + 2.3 * q + vec2(8.3, 2.8) - t));
  float f = fbm(uv * 1.15 + 2.7 * w);

  vec3 col = pal(f * 1.35 + length(w) * .55 + t * .6);
  col = mix(vec3(.018, .012, .045), col * 1.25, smoothstep(.18, .95, f * 1.12));
  col += vec3(1., .82, .45) * pow(smoothstep(.55, 1., f), 3.) * .55;

  float ring = smoothstep(.06, .0, abs(r - uPulse * 1.1));
  col += pal(t + .35) * uPulse * ring * .9;

  vec2 cell = floor(gl_FragCoord.xy / 3.);
  float s = starHash(cell);
  col += vec3(1., .96, .9) * step(.9965, s) * (.55 + .45 * sin(uTime * 2.2 + s * 50.));

  float vig = smoothstep(1.5, .25, length((gl_FragCoord.xy - .5 * uRes) / uRes.y));
  gl_FragColor = vec4(col * vig, 1.);
}`;

export function NebulaField({ step, animate }: { step: number; animate: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const pulse = useRef({ value: 0, hue: 0 });
  const animateRef = useRef(animate);
  animateRef.current = animate;

  useEffect(() => {
    pulse.current.value = 1;
    pulse.current.hue = step * 0.11;
  }, [step]);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const gl = canvas.getContext('webgl', { antialias: false, alpha: false, powerPreference: 'high-performance' });
    if (!gl) {
      canvas.dataset.fallback = 'true';
      return;
    }
    const compile = (type: number, src: string) => {
      const sh = gl.createShader(type)!;
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      return sh;
    };
    const prog = gl.createProgram()!;
    gl.attachShader(prog, compile(gl.VERTEX_SHADER, VERT));
    gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      canvas.dataset.fallback = 'true';
      return;
    }
    gl.useProgram(prog);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, 'p');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    const u = (n: string) => gl.getUniformLocation(prog, n);
    const uRes = u('uRes'), uTime = u('uTime'), uMouse = u('uMouse'), uPulse = u('uPulse'), uHue = u('uHue');

    let dpr = 1;
    const mouse = { x: 0, y: 0, tx: 0, ty: 0 };
    const resize = () => {
      dpr = Math.min(window.devicePixelRatio || 1, window.innerWidth < 800 ? 1 : 0.85);
      canvas.width = Math.floor(window.innerWidth * dpr);
      canvas.height = Math.floor(window.innerHeight * dpr);
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform2f(uRes, canvas.width, canvas.height);
      if (!mouse.x) {
        mouse.x = mouse.tx = canvas.width * 0.62;
        mouse.y = mouse.ty = canvas.height * 0.45;
      }
    };
    resize();
    const onMove = (e: PointerEvent) => {
      mouse.tx = e.clientX * dpr;
      mouse.ty = (window.innerHeight - e.clientY) * dpr;
    };
    window.addEventListener('resize', resize);
    window.addEventListener('pointermove', onMove);
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
    const start = performance.now();
    let raf = 0;
    let hue = pulse.current.hue;
    const draw = (now: number) => {
      const still = !animateRef.current || reduce.matches;
      const t = still ? 42 : (now - start) / 1000 + 20;
      mouse.x += (mouse.tx - mouse.x) * 0.04;
      mouse.y += (mouse.ty - mouse.y) * 0.04;
      pulse.current.value *= 0.965;
      hue += (pulse.current.hue - hue) * 0.03;
      gl.uniform1f(uTime, t);
      gl.uniform2f(uMouse, mouse.x, mouse.y);
      gl.uniform1f(uPulse, still ? 0 : pulse.current.value);
      gl.uniform1f(uHue, hue);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
      window.removeEventListener('pointermove', onMove);
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    };
  }, []);

  return <canvas ref={ref} className="ob-nebula" aria-hidden="true" />;
}
