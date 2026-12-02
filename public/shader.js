// The moving background from the portfolio, in plain WebGL: blue lines in light mode, rainbow glow in dark mode.
const FRAG = `precision highp float;uniform vec2 resolution;uniform float time;uniform float dark;
void main(){vec2 uv=(gl_FragCoord.xy*2.-resolution.xy)/min(resolution.x,resolution.y);float t=time*.05;vec3 c=vec3(0.);
for(int j=0;j<3;j++){float s=0.;for(int i=0;i<5;i++){float k=t-.01*float(j)+float(i)*.01,q=length(uv)-mod(uv.x+uv.y,.2);s+=.002*float(i*i)*(1./abs(fract(k)*2.4-q)+1./abs(fract(k+.5)*2.4-q));}
if(j==0)c.r=s;else if(j==1)c.g=s;else c.b=s;}
if(dark>.5){vec3 k=clamp(c,0.,1.);float a=smoothstep(.08,.6,max(k.r,max(k.g,k.b)));gl_FragColor=vec4(k*a,a);}
else{vec3 w=clamp(c*2.5,0.,1.);float s=smoothstep(.25,1.,max(w.r,max(w.g,w.b)));
vec3 l=(vec3(.055,.647,.914)*w.r+vec3(.145,.388,.922)*w.g+vec3(.545,.361,.965)*w.b)/max(w.r+w.g+w.b,.0001);gl_FragColor=vec4(l*s,s);}}`;
export function start(canvas, isDark) {
  const gl = canvas.getContext('webgl', { alpha: true, antialias: true }); if (!gl) return;
  const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
  const p = gl.createProgram(); gl.attachShader(p, sh(gl.VERTEX_SHADER, 'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}')); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, FRAG)); gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) return;
  gl.useProgram(p); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.bindAttribLocation(p, 0, 'a');
  gl.vertexAttribPointer(gl.getAttribLocation(p, 'a'), 2, gl.FLOAT, false, 0, 0);
  const u = n => gl.getUniformLocation(p, n), R = u('resolution'), T = u('time'), D = u('dark');
  const still = matchMedia('(prefers-reduced-motion: reduce)'); let t = 8, seen = true, last = 0, queued = false;
  const draw = now => { queued = false; t += Math.min(now - last, 50) * 0.003; last = now; gl.uniform2f(R, canvas.width, canvas.height); gl.uniform1f(T, t); gl.uniform1f(D, isDark() ? 1 : 0); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.drawArrays(gl.TRIANGLES, 0, 3); if (seen && !still.matches) ask(); };
  const ask = () => { if (!queued) { queued = true; requestAnimationFrame(draw); } };
  new ResizeObserver(() => { const r = Math.min(devicePixelRatio, 2); canvas.width = canvas.clientWidth * r; canvas.height = canvas.clientHeight * r; gl.viewport(0, 0, canvas.width, canvas.height); ask(); }).observe(canvas);
  new IntersectionObserver(e => { seen = e[0].isIntersecting; if (seen) ask(); }).observe(canvas);
  return ask;
}
