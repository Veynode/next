export type Painter = {
  /** Draws it, and closes it when it is not needed any more. */
  paint: (picture: VideoFrame | ImageBitmap) => void
  /** What it has drawn last, as a JPEG. */
  copy: () => Promise<Blob | undefined>
  close: () => void
}

const lasts = new WeakMap<HTMLCanvasElement, VideoFrame | ImageBitmap>()
/** What a painter has drawn last on this canvas: it cannot be read from there, WebGL keeps nothing after a frame. */
export const lastOn = (canvas: HTMLCanvasElement) => lasts.get(canvas)

const CORNERS = `#version 300 es
out vec2 at;
void main() {
  at = vec2(gl_VertexID & 1, gl_VertexID >> 1);
  gl_Position = vec4(at * vec2(2, -2) + vec2(-1, 1), 0, 1);
}`
// With less precision it misses px of a screen that is wider than 2048.
const COLOR = `#version 300 es
precision highp float;
uniform sampler2D picture;
in vec2 at;
out vec4 color;
void main() {
  color = vec4(texture(picture, at).rgb, 1);
}`

/** What draws the texture that is bound on all of the canvas. */
function prepare(gl: WebGL2RenderingContext) {
  const program = gl.createProgram()
  for (const [type, source] of [
    [gl.VERTEX_SHADER, CORNERS],
    [gl.FRAGMENT_SHADER, COLOR],
  ] as const) {
    const shader = gl.createShader(type)
    if (!shader) continue
    gl.shaderSource(shader, source)
    gl.compileShader(shader)
    gl.attachShader(program, shader)
    gl.deleteShader(shader)
  }
  gl.linkProgram(program)
  gl.useProgram(program)
  const texture = gl.createTexture()
  gl.bindTexture(gl.TEXTURE_2D, texture)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
  return () => {
    gl.deleteProgram(program)
    gl.deleteTexture(texture)
  }
}

const sizeOf = (picture: VideoFrame | ImageBitmap) =>
  "displayWidth" in picture ? { width: picture.displayWidth, height: picture.displayHeight } : picture

/** A phone takes the context from a page that is not seen, and gives it back only to one that says this. */
const wantsBack = (lost: Event) => lost.preventDefault()

/**
 * Draws the pictures of a screen on a canvas, which gets their size. With WebGL and not `drawImage`: Safari turns all of
 * a picture into another form for that, which holds up everything else on a phone, the pointer too, each time.
 */
export function painterOn(canvas: HTMLCanvasElement): Painter {
  const gl = canvas.getContext("webgl2", { alpha: false, antialias: false, depth: false })
  let last: VideoFrame | ImageBitmap | undefined
  let forget = gl ? prepare(gl) : undefined

  const draw = () => {
    if (!last) return
    if (!gl) return canvas.getContext("2d", { alpha: false })?.drawImage(last, 0, 0)
    gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, last)
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
  }
  // A screen on which nothing changes sends no other picture.
  const restored = () => {
    forget = gl ? prepare(gl) : undefined
    draw()
  }
  canvas.addEventListener("webglcontextlost", wantsBack)
  canvas.addEventListener("webglcontextrestored", restored)
  return {
    paint: (picture) => {
      const { width, height } = sizeOf(picture)
      if (canvas.width !== width || canvas.height !== height) Object.assign(canvas, { width, height })
      last?.close()
      last = picture
      lasts.set(canvas, picture)
      draw()
    },
    copy: async () => {
      if (!last) return undefined
      // Not from the canvas itself: WebGL keeps nothing there after a frame.
      const { width, height } = sizeOf(last)
      const copy = new OffscreenCanvas(width, height)
      copy.getContext("2d")?.drawImage(last, 0, 0)
      return await copy.convertToBlob({ type: "image/jpeg", quality: 0.9 })
    },
    close: () => {
      canvas.removeEventListener("webglcontextrestored", restored)
      last?.close()
      last = undefined
      lasts.delete(canvas)
      forget?.()
    },
  }
}
