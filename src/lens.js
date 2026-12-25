import * as T from 'three'
import {clamp,smooth,v} from './math.js'
import {turbulence} from './particles.js'

// Read resolved display colors directly on the GPU. The input has already
// been tone mapped, so neither overlay should run it through ACES a second time.
export class FrameGrab {
  offset=new T.Vector2()
  size=new T.Vector2()
  map={value:null}
  copy(renderer,center=null){
    const {x:w,y:h}=renderer.getDrawingBufferSize(this.size)
    const width=center?Math.min(w,Math.ceil(.76*h)):w
    const height=center?Math.ceil(.84*h):h
    const old=this.map.value
    if(!old||old.image.width!==width||old.image.height!==height){
      old?.dispose()
      const texture=new T.FramebufferTexture(width,height)
      texture.magFilter=texture.minFilter=T.LinearFilter
      this.map.value=texture
    }
    if(center){
      this.offset.set(Math.round(clamp((1+center.x)*w*.5-width*.5,0,w-width)),
        Math.round(clamp((1+center.y)*h*.5-height*.5,0,h-height)))
    }
    renderer.copyFramebufferToTexture(this.map.value,this.offset)
  }
  dispose(){
    this.map.value?.dispose()
    this.map.value=null
  }
}

// A short lens pull during the locked rush, then an expanding pressure
// front at the cut. Both are centered on the projected target, even with
// the camera over the shoulder. The HUD is drawn later on its own canvas.
export class StrikeLens {
  screen=new FrameGrab()
  scene=new T.Scene()
  point=v()
  constructor(){
    this.uniforms={
      frame:this.screen.map,noiseMap:{value:turbulence()},aspect:{value:1},
      focus:{value:new T.Vector2()},rush:{value:0},impact:{value:0},phase:{value:0}
    }
    const material=new T.ShaderMaterial({
      uniforms:this.uniforms,depthWrite:false,depthTest:false,toneMapped:false,
      vertexShader:`
        varying vec2 st;
        void main(){
          st=uv;
          gl_Position=vec4(position.xy,0.,1.);
        }`,
      fragmentShader:`
        uniform sampler2D frame,noiseMap;
        uniform vec2 focus;
        uniform float rush,impact,phase,aspect;
        varying vec2 st;
        void main(){
          vec2 delta=st-focus;
          vec2 metric=vec2(aspect,1.);
          float radius=length(delta*metric);
          vec2 dir=delta/max(.001,radius);
          float edge=smoothstep(.095,.65,radius);
          float pull=rush*edge;
          vec2 warp=texture2D(noiseMap,st*metric*1.6+phase*.41).rg-.5;
          float wave=radius-(.042+.73*phase)+.011*warp.x;
          float front=impact*exp(-wave*wave*350.);
          float crest=impact*exp(-wave*wave*10500.);
          float ripple=front*(.008+wave*.52)+.008*crest;
          vec2 src=st-delta*pull*.023+dir*ripple+warp*front*.024/metric;
          // Short radial shutter with a slight red/blue separation at speed.
          vec2 blur=dir*(.023*pull+.005*front);
          vec2 fringe=dir*(.0025*pull+.003*front);
          vec3 a=texture2D(frame,src-fringe).rgb;
          vec3 b=texture2D(frame,src+fringe).rgb;
          vec3 color=vec3(a.r,.5*(a.g+b.g),b.b);
          color=.45*color+.26*texture2D(frame,src-blur*.31).rgb
                +.18*texture2D(frame,src-blur*.65).rgb+.11*texture2D(frame,src-blur).rgb;
          color*=1.-vec3(.18,.105,.03)*pull;
          color+=vec3(.36,.68,.92)*(.12*front+crest*(.24+.21*warp.y));
          gl_FragColor=vec4(color,1.);
        }`
    })
    const quad=new T.Mesh(new T.PlaneGeometry(2,2),material)
    quad.frustumCulled=false
    this.scene.add(quad)
  }
  draw(renderer,cam,combat){
    const {dash,slash}=combat
    const hit=slash?.boosted&&slash.point&&slash.hitAge<.245
    if(!dash&&!hit)return
    const p=this.point.copy(dash?dash.mark.point:slash.point).applyMatrix4(cam.matrixWorldInverse)
    if(p.z>-.12)return
    p.applyMatrix4(cam.projectionMatrix)
    const u=this.uniforms
    u.focus.value.set(.5+.5*p.x,.5+.5*p.y)
    u.aspect.value=cam.aspect
    u.rush.value=dash?smooth(dash.age/.046)*(.78+.22*clamp(1-dash.remaining/24)):0
    u.phase.value=hit?slash.hitAge/.245:0
    u.impact.value=hit?1-smooth(u.phase.value):0
    this.screen.copy(renderer)
    const clear=renderer.autoClear
    renderer.autoClear=false
    try{renderer.render(this.scene,cam)}
    finally{renderer.autoClear=clear}
  }
}
