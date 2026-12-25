import * as T from 'three'
import {clamp,random,v} from './math.js'
import {Mist,turbulence} from './particles.js'
import {FrameGrab} from './lens.js'

const steps=20,interval=1/75
const vertex=`
  varying vec2 st;
  varying float visibility;
  void main(){
    st=uv;
    vec4 eye=viewMatrix*vec4(position,1.);
    visibility=smoothstep(.75,2.,-eye.z);
    gl_Position=projectionMatrix*eye;
  }`
const flow=`
  uniform sampler2D noiseMap;
  uniform float time;
  varying vec2 st;
  varying float visibility;
  vec3 turbulence(){
    vec2 p=vec2(st.x*.3,st.y-time*2.9);
    vec3 coarse=texture2D(noiseMap,p).rgb;
    return .66*coarse+.34*texture2D(noiseMap,p*1.81+.21*coarse.gr+time*.56).rgb-.5;
  }`
const plume=flow+`
  uniform float dash,ignition;
  void main(){
    vec3 noise=turbulence();
    float t=st.y;
    float x=st.x+noise.r*t*.62;
    float wave=cos(t*47.-time*23.);
    float width=.12+.033*wave+.12*t;
    float core=exp(-x*x/(width*width))*(1.-smoothstep(.05,.59,t));
    float gas=exp(-x*x*10.)*max(0.,.85+1.7*noise.b+.23*wave);
    float glow=exp(-st.x*st.x*5.-t*3.9);
    float filament=exp(-95.*pow(abs(abs(x)-.32-.065*noise.g),2.));
    float fade=visibility*(1.-smoothstep(.21,1.,t+.2*noise.g));
    vec3 edge=mix(vec3(.08,.57,1.),vec3(1.,.48,.08),dash);
    vec3 color=edge*(.53*gas+.39*glow+.29*filament)+vec3(.88,1.,1.)*core*1.52;
    gl_FragColor=vec4(color,fade*(.83+.37*ignition));
  }`
const shimmer=flow+`
  uniform sampler2D frame;
  uniform vec2 offset;
  uniform vec2 viewport;
  void main(){
    vec2 dim=vec2(textureSize(frame,0));
    vec2 uv=(gl_FragCoord.xy-offset)/dim;
    vec2 border=min(uv,1.-uv);
    float mask=smoothstep(0.,.04,min(border.x,border.y));
    vec3 noise=turbulence();
    float distortion=(1.-smoothstep(.08,1.,abs(st.x+.2*noise.b)))*
      smoothstep(0.,.15,st.y)*(1.-smoothstep(.5,1.,st.y));
    vec2 shift=(noise.rg+.15*noise.bb)*viewport.y*.022/dim;
    gl_FragColor=vec4(texture2D(frame,uv+shift*distortion).rgb,mask*visibility*distortion);
  }`

// Two swept strips follow the actual nozzle transforms. The wider part of
// each strip refracts the scene around the bright, narrower gas column.
export class Exhaust {
  grab=new FrameGrab()
  center=v()
  direction=v()
  side=v()
  eye=v()
  velocity=v()
  position=v()
  previous=[v(),v()]
  rng=random(5846)
  mode=0
  age=0
  carry=0
  constructor(scene){
    const g=new T.BufferGeometry(),indices=[],uv=[]
    for(let j=0;j<2;j++)for(let i=0;i<=steps;i++){
      const k=(j*(steps+1)+i)*2
      uv.push(-1,i/steps,1,i/steps)
      if(i<steps)indices.push(k,k+1,k+2,k+2,k+1,k+3)
    }
    this.vertices=new T.BufferAttribute(new Float32Array(uv.length/2*3),3).setUsage(T.DynamicDrawUsage)
    g.setIndex(indices)
    g.setAttribute('position',this.vertices)
    g.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
    this.uniforms={
      time:{value:0},ignition:{value:0},dash:{value:0},noiseMap:{value:turbulence()},
      frame:this.grab.map,offset:{value:this.grab.offset},viewport:{value:this.grab.size}
    }
    const layer=(fragmentShader,order,blending)=>{
      const material=new T.ShaderMaterial({uniforms:this.uniforms,vertexShader:vertex,fragmentShader,
        transparent:true,depthWrite:false,side:T.DoubleSide,toneMapped:false,blending})
      material.forceSinglePass=true
      const mesh=new T.Mesh(g,material)
      mesh.frustumCulled=false
      mesh.renderOrder=order
      mesh.visible=false
      scene.add(mesh)
      return mesh
    }
    this.heat=layer(shimmer,20,T.NormalBlending)
    this.heat.onBeforeRender=renderer=>this.grab.copy(renderer,this.center)
    this.flame=layer(plume,21,T.AdditiveBlending)
    this.mist=new Mist(scene,84)
  }
  reset(){
    this.mist.clear()
    this.flame.visible=this.heat.visible=false
    this.mode=this.carry=this.age=0
  }
  update(f,pilot,cam,combat,time,dt,distort){
    if(!f.settings.motion||combat.defeated||!pilot.root.visible){this.reset();return}
    const dash=!!combat.dash
    const mode=dash?3:f.diving?2:f.boosting?1:0
    const start=mode!==this.mode
    this.mode=mode
    this.flame.visible=!!mode
    this.heat.visible=!!mode&&distort&&!dash
    if(!mode){this.mist.update(dt);return}
    if(start){this.age=this.carry=0}
    this.age+=dt
    const ignition=clamp(1-this.age/.145)**2
    const length=(dash?3.35:f.diving?1.85:2.22)+ignition*.54+.07*Math.sin(time*47)
    this.uniforms.time.value=time
    this.uniforms.ignition.value=ignition
    this.uniforms.dash.value=dash?1:0
    const {position:p,direction:dir,side,eye,velocity,vertices,center,rng}=this
    center.set(0,0,0)
    pilot.root.updateMatrixWorld()
    let k=0
    for(let j=0;j<2;j++){
      const origin=p.setFromMatrixPosition(pilot.nozzles[j].matrixWorld)
      const sign=j?1:-1
      if(f.diving)dir.set(0,1,0)
      else dir.copy(f.boostDirection).negate()
      dir.addScaledVector(f.right,sign*(dash?.31:.158)).normalize()
      center.addScaledVector(origin,.5).addScaledVector(dir,.25*length)
      eye.subVectors(cam.position,origin)
      side.crossVectors(dir,eye)
      if(side.lengthSq()<1e-6)side.copy(f.right)
      side.normalize()
      for(let i=0;i<=steps;i++){
        const t=i/steps,r=(.177+.51*t)*(.99+.2*ignition)
        const wave=.051*t*Math.sin(t*13-time*28+3*j)
        for(const s of [-1,1]){
          const d=length*t,w=wave+s*r
          vertices.setXYZ(k++,origin.x+dir.x*d+side.x*w,origin.y+dir.y*d+side.y*w,origin.z+dir.z*d+side.z*w)
        }
      }
      // Interpolate spawn locations across long frames. Released vapor
      // drifts in world space, independent of the pilot's next turn.
      if(start)this.previous[j].copy(origin)
      for(let elapsed=this.carry;elapsed<dt;elapsed+=interval){
        const ago=dt-elapsed
        const puff=this.eye.copy(origin).lerp(this.previous[j],ago/dt).addScaledVector(dir,.44+rng()*.58)
        velocity.copy(dir).multiplyScalar(5+4*rng()).addScaledVector(side,(rng()-.5)*4)
        velocity.y+=.8
        this.mist.add(puff,velocity,.78+rng()*.93,.29+.18*rng(),rng(),-elapsed)
      }
      this.previous[j].copy(origin)
    }
    center.project(cam)
    this.carry=(this.carry-dt%interval+interval)%interval
    vertices.needsUpdate=true
    this.mist.update(dt)
  }
}
