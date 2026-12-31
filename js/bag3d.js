// Draws the 3D bag with plain WebGL, no library.
// images/3d/bag.bin holds the shape, the pictures next to it hold the colours.
async function loadBag3D(canvas) {
  const gl = canvas.getContext('webgl2', {alpha: true, antialias: true});
  if (!gl) throw new Error('no webgl2');
  const dir = 'images/3d/';

  const picture = async (name, repeat) => {
    const im = new Image();
    im.src = dir + name + '.webp';
    await im.decode();
    const t = gl.createTexture(), wrap = repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE;
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, im);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
    const sharp = gl.getExtension('EXT_texture_filter_anisotropic');
    if (sharp) gl.texParameterf(gl.TEXTURE_2D, sharp.TEXTURE_MAX_ANISOTROPY_EXT, 8);
    return t;
  };
  const get = async name => {
    const r = await fetch(dir + name);
    if (!r.ok) throw new Error(name + ' ' + r.status);
    return r.arrayBuffer();
  };
  const [bin, atlas, fabric, web, zip] = await Promise.all([
    get('bag.bin'), picture('atlas'), picture('fabric', true), picture('web', true), picture('zip', true)]);

  const program = (vs, fs) => {
    const p = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
      const s = gl.createShader(type);
      gl.shaderSource(s, '#version 300 es\nprecision highp float;' + src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      gl.attachShader(p, s);
    }
    gl.linkProgram(p);
    return p;
  };

  // turn the bag, then look at it from a fixed camera
  const place = `
    uniform vec4 turn; uniform float ratio;
    vec3 spin(vec3 p){
      p = vec3(p.x*turn.x + p.z*turn.y, p.y, p.z*turn.x - p.x*turn.y);
      return vec3(p.x, p.y*turn.z - p.z*turn.w, p.z*turn.z + p.y*turn.w);
    }
    vec4 look(vec3 p){
      float d = 4.6 - p.z;
      return vec4(p.x*6.45/ratio, p.y*6.45, (d - 4.6)*1.6, d);
    }`;
  const bag = program(`
    layout(location=0) in vec3 p; layout(location=1) in float shade; layout(location=2) in vec3 n; layout(location=3) in vec2 t;
    uniform float tile; out vec2 uv; out vec3 nn, pp; out float sh;${place}
    void main(){ pp = spin(p*1.31068 - vec3(0,.575,-.03)); nn = spin(n); uv = t*tile; sh = shade; gl_Position = look(pp); }`, `
    in vec2 uv; in vec3 nn, pp; in float sh; uniform sampler2D tex; uniform float shine; out vec4 o;
    void main(){
      vec3 n = normalize(nn), v = normalize(vec3(0,0,4.6) - pp), l = normalize(vec3(-.45,.75,.8));
      vec3 c = texture(tex, uv).rgb;
      float soft = .5 + .5*dot(n, l), fill = max(dot(n, v), 0.);
      float light = (.48 + .48*soft*soft + .30*fill) * mix(.42, 1.08, smoothstep(0., .95, sh));
      float gleam = pow(max(dot(n, normalize(l + v)), 0.), mix(14., 60., step(.3, shine))) * shine;
      c = c*light + gleam*sh + vec3(.10,.14,.26)*pow(1. - fill, 3.)*.35*sh;
      o = vec4(c, 1);
    }`);
  const floor = program(`
    out vec2 q; out float low;${place}
    void main(){ q = vec2(gl_VertexID & 1, gl_VertexID >> 1)*2. - 1.; vec3 p = spin(vec3(q.x*.8, -.578, q.y*.65)); gl_Position = look(p); low = gl_Position.y/gl_Position.w; }`, `
    in vec2 q; in float low; out vec4 o; uniform vec4 turn;
    void main(){
      vec2 d = abs(q*vec2(.8,.65)) - vec2(.33,.17);
      float s = length(max(d, 0.)) + min(max(d.x, d.y), 0.);
      o = vec4(0, 0, 0, .42*(1. - smoothstep(-.10, .20, s))*step(0., turn.w)*smoothstep(-1., -.86, low));
    }`);

  const head = new Uint32Array(bin, 0, 11), looks = [[atlas, 1, .05], [fabric, 32, .05], [web, 32, .04], [zip, 32, .08], [atlas, 1, .5]];
  const groups = [];
  let at = 44;
  for (let g = 0; g < head[0]; g++) {
    const nv = head[1 + g*2], ni = head[2 + g*2], vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Uint8Array(bin, at, nv*16), gl.STATIC_DRAW);
    gl.vertexAttribPointer(0, 3, gl.SHORT, true, 16, 0);
    gl.vertexAttribPointer(1, 1, gl.UNSIGNED_BYTE, true, 16, 6);
    gl.vertexAttribPointer(2, 3, gl.BYTE, true, 16, 8);
    gl.vertexAttribPointer(3, 2, gl.UNSIGNED_SHORT, true, 16, 12);
    for (let k = 0; k < 4; k++) gl.enableVertexAttribArray(k);
    at += nv*16;
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint8Array(bin, at, ni*2), gl.STATIC_DRAW);
    at += Math.ceil(ni*2/4)*4;
    groups.push({vao, ni, tex: looks[g][0], tile: looks[g][1], shine: looks[g][2]});
  }
  gl.bindVertexArray(null);
  const empty = gl.createVertexArray();
  gl.enable(gl.DEPTH_TEST);
  gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

  // yaw and pitch in degrees
  return (yaw, pitch) => {
    const a = yaw*Math.PI/180, b = pitch*Math.PI/180, w = canvas.width, h = canvas.height;
    gl.viewport(0, 0, w, h);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const use = p => {
      gl.useProgram(p);
      gl.uniform4f(gl.getUniformLocation(p, 'turn'), Math.cos(a), Math.sin(a), Math.cos(b), Math.sin(b));
      gl.uniform1f(gl.getUniformLocation(p, 'ratio'), w/h);
    };
    use(floor);
    gl.enable(gl.BLEND); gl.depthMask(false);
    gl.bindVertexArray(empty);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.disable(gl.BLEND); gl.depthMask(true);
    use(bag);
    for (const g of groups) {
      gl.uniform1f(gl.getUniformLocation(bag, 'tile'), g.tile);
      gl.uniform1f(gl.getUniformLocation(bag, 'shine'), g.shine);
      gl.bindTexture(gl.TEXTURE_2D, g.tex);
      gl.bindVertexArray(g.vao);
      gl.drawElements(gl.TRIANGLES, g.ni, gl.UNSIGNED_SHORT, 0);
    }
  };
}
