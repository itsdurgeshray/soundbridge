/* Hero "bridge": luminous strands of signal spanning Host -> Guest, raw WebGL. */
(function () {
  const canvas = document.getElementById('heroGL');
  if (!canvas) return;
  const figma = document.documentElement.classList.contains('figma');
  const gl = canvas.getContext('webgl', { antialias: false, premultipliedAlpha: false, preserveDrawingBuffer: figma });
  if (!gl) { canvas.style.display = 'none'; return; }

  const vs = `attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}`;
  const fs = `
precision highp float;
uniform vec2 R; uniform float T; uniform vec2 A; uniform vec2 B; uniform vec2 M; uniform float L; uniform float S;
float h(float n){return fract(sin(n)*43758.5453);}
float noise(float x){float i=floor(x),f=fract(x);return mix(h(i),h(i+1.),f*f*(3.-2.*f));}
void main(){
  vec2 fc=gl_FragCoord.xy; fc.y=R.y-fc.y;              // top-left origin like DOM
  float sc=R.y/900.;
  vec2 ab=B-A; float len=length(ab); vec2 dir=ab/len; vec2 nrm=vec2(-dir.y,dir.x);
  vec2 rel=fc-A; float t=dot(rel,dir)/len; float d=dot(rel,nrm);
  float env=pow(max(sin(3.14159*clamp(t,0.,1.)),0.),.75);
  float arch=-env*len*.10;                              // gentle bridge arch
  // mouse pull
  vec2 mp=M-A; float mt=dot(mp,dir)/len; float md=dot(mp,nrm);
  float pull=exp(-pow((t-mt)*4.,2.))*clamp(md-arch,-260.*sc,260.*sc)*.35*S;
  float inside=smoothstep(-.02,.04,t)*smoothstep(1.02,.96,t);
  vec3 col=vec3(0.);
  float amp=(70.+L*160.)*sc;
  for(int i=0;i<22;i++){
    float fi=float(i); float k=fi/21.;
    float ph=h(fi*7.13)*6.283; float fr=2.+h(fi*3.1)*5.; float sp=.25+h(fi*1.7)*.6;
    float off=env*(amp*(k-.5)*1.15*sin(t*fr+T*sp+ph)+ (noise(t*6.+T*.5+fi)-.5)*36.*sc*(1.+L*2.))+arch+pull*env;
    float dist=abs(d-off);
    float w=(.75+L*.8)*sc;
    float g=w/(dist+w*.6);
    g=g*g*.9+exp(-dist*dist/(140.*sc*sc))*.05;
    vec3 c=mix(vec3(.447,.149,.761),vec3(.733,.482,1.),k);
    c=mix(c,vec3(.96,.96,1.),.18*h(fi*9.7));
    // travelling signal pulses (lime)
    float pp=fract(T*.16+h(fi*5.3));
    float pulse=exp(-pow((t-pp)*22.,2.))*step(.62,h(fi*2.9));
    c+=vec3(.96,.99,.42)*pulse*2.6;
    col+=c*g*inside*(.55+.45*h(fi*4.4));
  }
  // haze behind the bridge
  vec2 mid=(A+B)*.5+vec2(0.,-len*.06);
  float haze=exp(-length((fc-mid)/vec2(len*.55,len*.22))*1.7);
  col+=vec3(.27,.08,.5)*haze*(.55+L*.6);
  // endpoints glow
  col+=vec3(.6,.35,1.)*(exp(-length(fc-A)/(90.*sc))+exp(-length(fc-B)/(90.*sc)))*.35;
  // grain + vignette
  float gr=h(dot(fc,vec2(12.9898,78.233))+T)*.04;
  vec2 uv=gl_FragCoord.xy/R; float vig=smoothstep(1.25,.35,length(uv-vec2(.5,.62))*1.25);
  col=col*vig+gr;
  col=1.-exp(-col*1.25);
  gl_FragColor=vec4(col,1.);
}`;
  function sh(type, src) { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) console.error(gl.getShaderInfoLog(s)); return s; }
  const pr = gl.createProgram(); gl.attachShader(pr, sh(gl.VERTEX_SHADER, vs)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(pr); gl.useProgram(pr);
  const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(pr, 'p'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  const U = {}; ['R', 'T', 'A', 'B', 'M', 'L', 'S'].forEach(k => U[k] = gl.getUniformLocation(pr, k));

  const host = document.querySelector('.peer--host'), guest = document.querySelector('.peer--guest'), hero = document.getElementById('hero');
  let dpr = 1, W = 0, H = 0, mouse = [-9999, -9999], mS = 0, mT = 0, lvl = 0, visible = true;
  function resize() {
    dpr = figma ? 1.5 : Math.min(window.devicePixelRatio || 1, 1) * (window.innerWidth > 1600 ? .6 : window.innerWidth > 1100 ? .72 : .85);
    W = canvas.clientWidth; H = canvas.clientHeight;
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    gl.viewport(0, 0, canvas.width, canvas.height);
  }
  resize(); addEventListener('resize', resize);
  hero.addEventListener('pointermove', e => { const r = canvas.getBoundingClientRect(); mouse = [e.clientX - r.left, e.clientY - r.top]; mT = 1; });
  hero.addEventListener('pointerleave', () => { mT = 0; });
  new IntersectionObserver(es => { visible = es[0].isIntersecting; }, { threshold: 0 }).observe(hero);

  function centre(el) {
    const r = el.getBoundingClientRect(), c = canvas.getBoundingClientRect();
    return [r.left - c.left + r.width / 2, r.top - c.top + r.height * .45];
  }
  const t0 = performance.now();
  function frame(now) {
    requestAnimationFrame(frame);
    if (!visible && !figma) return;
    const t = (now - t0) / 1000;
    const target = window.SBAudio ? window.SBAudio.level() : 0;
    lvl += (target - lvl) * .15; mS += (mT - mS) * .06;
    window.__sbLevel = lvl;
    const a = centre(host), b = centre(guest);
    gl.uniform2f(U.R, canvas.width, canvas.height);
    gl.uniform1f(U.T, t);
    gl.uniform2f(U.A, a[0] * dpr, a[1] * dpr);
    gl.uniform2f(U.B, b[0] * dpr, b[1] * dpr);
    gl.uniform2f(U.M, mouse[0] * dpr, mouse[1] * dpr);
    gl.uniform1f(U.L, lvl);
    gl.uniform1f(U.S, mS);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  requestAnimationFrame(frame);

  if (figma) {
    setTimeout(() => {
      const img = document.createElement('img');
      img.className = 'hero__glstill'; img.alt = '';
      img.src = canvas.toDataURL('image/jpeg', .9);
      canvas.replaceWith(img);
    }, 900);
  }
})();
